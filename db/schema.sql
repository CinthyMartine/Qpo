-- =========================================================
-- Qpo · Esquema de la base de datos (PostgreSQL 14 o superior)
-- =========================================================
-- Sigue docs/especificacion.md y docs/api.md.
--
-- Convenciones:
--   - Nombres de tablas y columnas en inglés y snake_case.
--     La API los convierte a camelCase (business_name -> businessName).
--   - Instantes (citas, pagos, vencimientos): TIMESTAMPTZ, que se guarda en UTC.
--   - Horarios de disponibilidad: DATE + TIME en hora "de reloj" de Chile.
--   - Dinero: INTEGER en pesos chilenos (CLP), nunca decimales.
--   - Tokens (enlaces, recuperación de contraseña): se guarda solo su hash.
--
-- Este archivo BORRA y vuelve a crear todo. Úsalo solo en desarrollo.

-- El archivo está en UTF-8 (tildes y ñ). Evita errores de codificación en Windows.
SET client_encoding = 'UTF8';

BEGIN;

-- Oculta los avisos "no existe, se omite" de la primera vez
SET client_min_messages = warning;

DROP TABLE IF EXISTS scheduled_jobs, notifications, appointment_links, deposits,
  appointments, slot_holds, availability_days, availability_months, weekly_template,
  availability_settings, policies, mercadopago_accounts, password_resets, sessions,
  professionals CASCADE;

-- Permite combinar "=" con rangos de tiempo en la restricción que impide
-- dos citas superpuestas (tabla appointments).
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Mantiene updated_at al día en cada UPDATE.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;


/* =========================================================
   1. Profesionales y su acceso
   ========================================================= */

CREATE TABLE professionals (
  id             SERIAL PRIMARY KEY,
  business_name  VARCHAR(60)  NOT NULL CHECK (char_length(business_name) BETWEEN 2 AND 60),
  service        VARCHAR(40)  CHECK (service IS NULL OR char_length(service) BETWEEN 3 AND 40),
  email          VARCHAR(254) NOT NULL,
  password_hash  TEXT         NOT NULL,              -- bcrypt, nunca la contraseña
  slug           VARCHAR(40)  NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) >= 3),
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- El correo es único sin importar mayúsculas: Ana@x.cl = ana@x.cl
CREATE UNIQUE INDEX professionals_email_key ON professionals (lower(email));
CREATE UNIQUE INDEX professionals_slug_key  ON professionals (slug);

CREATE TRIGGER professionals_updated_at BEFORE UPDATE ON professionals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Enlaces para crear una contraseña nueva (vencen en 1 hora, un solo uso)
CREATE TABLE password_resets (
  id               SERIAL PRIMARY KEY,
  professional_id  INTEGER     NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  token_hash       TEXT        NOT NULL UNIQUE,
  expires_at       TIMESTAMPTZ NOT NULL,
  used_at          TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Sesiones iniciadas (las usa express-session a través de db/session-store.js)
CREATE TABLE sessions (
  sid         VARCHAR(255) PRIMARY KEY,               -- id de la sesión (va firmado en la cookie)
  sess        JSONB        NOT NULL,                  -- datos de la sesión, ej. { "professionalId": 1 }
  expires_at  TIMESTAMPTZ  NOT NULL
);

CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- Cuenta de Mercado Pago conectada por OAuth (una por profesional).
-- Los tokens se guardan CIFRADOS por la aplicación y nunca se envían al frontend.
CREATE TABLE mercadopago_accounts (
  professional_id          INTEGER PRIMARY KEY REFERENCES professionals(id) ON DELETE CASCADE,
  mp_user_id               BIGINT      NOT NULL,
  account_email            VARCHAR(254),
  access_token_encrypted   TEXT        NOT NULL,
  refresh_token_encrypted  TEXT        NOT NULL,
  token_expires_at         TIMESTAMPTZ NOT NULL,     -- el access_token dura 180 días
  connected_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER mercadopago_accounts_updated_at BEFORE UPDATE ON mercadopago_accounts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


/* =========================================================
   2. Política de reserva (una por profesional)
   ========================================================= */

CREATE TABLE policies (
  professional_id      INTEGER PRIMARY KEY REFERENCES professionals(id) ON DELETE CASCADE,

  requires_deposit     BOOLEAN  NOT NULL,
  deposit_amount       INTEGER  CHECK (deposit_amount BETWEEN 1000 AND 500000),
  reschedules          SMALLINT NOT NULL CHECK (reschedules BETWEEN 0 AND 3),
  reschedule_days      SMALLINT CHECK (reschedule_days IN (7, 14, 30)),
  cancel_limit_hours   SMALLINT NOT NULL DEFAULT 24 CHECK (cancel_limit_hours IN (12, 24, 48, 72)),
  confirm_hours        SMALLINT NOT NULL CHECK (confirm_hours IN (1, 2, 3, 6, 12, 24)),
  reminders            SMALLINT[] NOT NULL,          -- horas antes de la cita, ej. {72,24}

  address              VARCHAR(200) NOT NULL CHECK (char_length(address) >= 5),
  instructions         TEXT NOT NULL DEFAULT '',
  form_guide           TEXT NOT NULL DEFAULT '',

  followup_enabled     BOOLEAN  NOT NULL DEFAULT false,
  followup_text        TEXT     NOT NULL DEFAULT '',
  followup_delay_hours SMALLINT CHECK (followup_delay_hours IN (2, 6, 24, 48)),
  followup_review_url  TEXT     NOT NULL DEFAULT '' CHECK (followup_review_url = '' OR followup_review_url LIKE 'https://%'),
  followup_rebook      BOOLEAN  NOT NULL DEFAULT false,
  followup_image_path  TEXT,                         -- archivo en uploads/, fuera de public/

  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Con abono, el monto es obligatorio; sin abono, no hay monto
  CONSTRAINT policies_deposit_required
    CHECK ((requires_deposit AND deposit_amount IS NOT NULL) OR (NOT requires_deposit AND deposit_amount IS NULL)),
  -- Si permite reagendar, el plazo es obligatorio
  CONSTRAINT policies_reschedule_days_required
    CHECK (reschedules = 0 OR reschedule_days IS NOT NULL),
  -- Entre 1 y 3 recordatorios, todos de la lista permitida
  CONSTRAINT policies_reminders_valid
    CHECK (cardinality(reminders) BETWEEN 1 AND 3
           AND reminders <@ ARRAY[1, 2, 3, 6, 12, 24, 48, 72, 168]::SMALLINT[]),
  -- Con seguimiento activo, texto y plazo son obligatorios
  CONSTRAINT policies_followup_required
    CHECK (NOT followup_enabled OR (char_length(followup_text) >= 10 AND followup_delay_hours IS NOT NULL))
);

CREATE TRIGGER policies_updated_at BEFORE UPDATE ON policies
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


/* =========================================================
   3. Disponibilidad
   ========================================================= */

-- Duración única del turno
CREATE TABLE availability_settings (
  professional_id  INTEGER PRIMARY KEY REFERENCES professionals(id) ON DELETE CASCADE,
  slot_minutes     SMALLINT NOT NULL CHECK (slot_minutes IN (30, 45, 60, 90, 120, 180, 240)),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER availability_settings_updated_at BEFORE UPDATE ON availability_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Horario base de la semana (solo lo usa la pantalla para llenar meses)
CREATE TABLE weekly_template (
  professional_id  INTEGER  NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  day_of_week      SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),  -- 1 = lunes … 7 = domingo
  is_open          BOOLEAN  NOT NULL,
  start_time       TIME     NOT NULL,
  end_time         TIME     NOT NULL,
  PRIMARY KEY (professional_id, day_of_week)
);

-- Meses configurados: abiertos al público o solo para reagendar.
-- Un mes no puede estar en las dos listas: la clave primaria lo impide.
CREATE TABLE availability_months (
  professional_id  INTEGER     NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  month            DATE        NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),  -- primer día del mes
  kind             VARCHAR(20) NOT NULL CHECK (kind IN ('open', 'reschedule_only')),
  PRIMARY KEY (professional_id, month)
);

-- Días abiertos con su horario. Los turnos no se guardan: se calculan.
CREATE TABLE availability_days (
  professional_id  INTEGER NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  date             DATE    NOT NULL,
  start_time       TIME    NOT NULL,
  end_time         TIME    NOT NULL CHECK (end_time > start_time),
  PRIMARY KEY (professional_id, date)
);


/* =========================================================
   4. Bloqueos de hora (10 minutos mientras el cliente reserva)
   ========================================================= */

CREATE TABLE slot_holds (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),   -- holdId de la API
  professional_id  INTEGER     NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  starts_at        TIMESTAMPTZ NOT NULL,
  ends_at          TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at),
    expires_at       TIMESTAMPTZ NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Dos bloqueos no pueden cruzarse para el mismo profesional, aunque lleguen a la vez.
  -- Los vencidos se borran antes de crear uno nuevo (services/bookings.js).
  CONSTRAINT slot_holds_no_overlap EXCLUDE USING gist (
    professional_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  )
);

CREATE INDEX slot_holds_lookup_idx ON slot_holds (professional_id, expires_at);


/* =========================================================
   5. Citas
   ========================================================= */

CREATE TABLE appointments (
  id                    SERIAL PRIMARY KEY,
  reference             VARCHAR(20) NOT NULL UNIQUE,   -- código que ve el cliente: QP-M2X9K-4F7A
  professional_id       INTEGER     NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,

  starts_at             TIMESTAMPTZ NOT NULL,
  ends_at               TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at),
  original_starts_at    TIMESTAMPTZ,                   -- fecha antes del primer reagendamiento
  status                VARCHAR(20) NOT NULL CHECK (status IN (
                          'pending_payment', 'expired', 'awaiting', 'confirmed', 'attended',
                          'done', 'no_show', 'cancelled_client', 'cancelled_pro', 'rejected')),

  -- Datos del cliente (no tiene cuenta). El historial se cuenta por RUT o, sin RUT, por WhatsApp.
  customer_full_name    VARCHAR(100) NOT NULL,
  customer_rut          VARCHAR(10)  CHECK (customer_rut ~ '^[0-9]{7,8}-[0-9K]$'),   -- 12345678-5
  customer_whatsapp     VARCHAR(12)  NOT NULL CHECK (customer_whatsapp ~ '^\+569[0-9]{8}$'),
  customer_email        VARCHAR(254) NOT NULL,
  customer_instagram    VARCHAR(60)  NOT NULL DEFAULT '',
  customer_channel      VARCHAR(10)  NOT NULL CHECK (customer_channel IN ('whatsapp', 'email')),
  detail                TEXT         NOT NULL CHECK (char_length(detail) >= 10),
  reference_image_path  TEXT,                          -- archivo en uploads/, fuera de public/

  policy_snapshot       JSONB        NOT NULL,         -- política vigente al reservar
  paid_at               TIMESTAMPTZ,
  confirm_deadline      TIMESTAMPTZ,
  reschedules_used      SMALLINT     NOT NULL DEFAULT 0 CHECK (reschedules_used >= 0),
  reschedules_left      SMALLINT     NOT NULL CHECK (reschedules_left >= 0),
  late_cancellation     BOOLEAN      NOT NULL DEFAULT false,
  status_reason         TEXT,                          -- motivo al rechazar o cancelar
  closed_at             TIMESTAMPTZ,                   -- cuándo se marcó realizada / no asistió
  personal_data_erased  BOOLEAN      NOT NULL DEFAULT false,   -- "Cliente eliminado" (Ley 21.719)

  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),

  -- Nunca dos citas activas que se superpongan para el mismo profesional,
  -- aunque dos personas reserven en el mismo instante (docs/api.md, sección 5).
  CONSTRAINT appointments_no_overlap EXCLUDE USING gist (
    professional_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status IN ('pending_payment', 'awaiting', 'confirmed', 'attended', 'done', 'no_show'))
);

CREATE INDEX appointments_calendar_idx ON appointments (professional_id, starts_at);
CREATE INDEX appointments_status_idx   ON appointments (professional_id, status);
-- Para contar el historial de un cliente rápido
CREATE INDEX appointments_rut_idx      ON appointments (professional_id, customer_rut) WHERE customer_rut IS NOT NULL;
CREATE INDEX appointments_whatsapp_idx ON appointments (professional_id, customer_whatsapp);

CREATE TRIGGER appointments_updated_at BEFORE UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


/* =========================================================
   6. Abonos y pagos (solo citas con abono)
   ========================================================= */

CREATE TABLE deposits (
  appointment_id        INTEGER PRIMARY KEY REFERENCES appointments(id) ON DELETE CASCADE,
  amount                INTEGER     NOT NULL CHECK (amount BETWEEN 1000 AND 500000),
  status                VARCHAR(10) NOT NULL DEFAULT 'active'
                          CHECK (status IN ('active', 'used', 'expired', 'lost', 'refunded')),
  payment_status        VARCHAR(10) NOT NULL DEFAULT 'pending'
                          CHECK (payment_status IN ('pending', 'approved', 'rejected')),
  mp_preference_id      TEXT,                          -- pago creado en Mercado Pago
  mp_payment_id         BIGINT UNIQUE,                 -- llega por el webhook (evita procesarlo dos veces)
  refunded_at           TIMESTAMPTZ,
  refund_reason         TEXT,
  mp_refunded_at        TIMESTAMPTZ,                   -- cuándo se devolvió de verdad en Mercado Pago
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT deposits_refund_date_required CHECK (status <> 'refunded' OR refunded_at IS NOT NULL)
);

CREATE TRIGGER deposits_updated_at BEFORE UPDATE ON deposits
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


/* =========================================================
   7. Enlaces únicos del cliente (cita.html?t=...)
   ========================================================= */

CREATE TABLE appointment_links (
  id              SERIAL PRIMARY KEY,
  appointment_id  INTEGER     NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  token_hash      TEXT        NOT NULL UNIQUE,         -- hash del token (mínimo 32 bytes aleatorios)
  purpose         VARCHAR(20) NOT NULL CHECK (purpose IN ('confirmation', 'reminder')),
  expires_at      TIMESTAMPTZ NOT NULL,                -- la fecha de la cita
  used_at         TIMESTAMPTZ,                         -- se llena al cancelar o reagendar
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX appointment_links_appointment_idx ON appointment_links (appointment_id);


/* =========================================================
   8. Notificaciones enviadas (registro)
   ========================================================= */

CREATE TABLE notifications (
  id               SERIAL PRIMARY KEY,
  professional_id  INTEGER     NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  appointment_id   INTEGER     REFERENCES appointments(id) ON DELETE CASCADE,
  type             VARCHAR(30) NOT NULL CHECK (type IN (
                     'booking_received', 'new_booking', 'confirmation', 'reminder', 'reschedule',
                     'cancellation', 'rejection', 'refund', 'followup', 'close_reminder',
                     'password_reset', 'test')),
  channel          VARCHAR(10) NOT NULL CHECK (channel IN ('whatsapp', 'email')),
  recipient        VARCHAR(254) NOT NULL,
  subject          VARCHAR(200),                       -- asunto (solo correo)
  body             TEXT        NOT NULL,               -- texto del mensaje
  links            JSONB       NOT NULL DEFAULT '[]',  -- botones: [{ "label": "Ver mi cita", "url": "…" }]
  status           VARCHAR(10) NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'sent', 'failed', 'simulated')),
  idempotency_key  TEXT UNIQUE,                        -- evita enviar dos veces el mismo aviso
  provider_id      TEXT,                               -- id del mensaje en WhatsApp o en el correo
  error            TEXT,
  sent_at          TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT notifications_email_subject_required CHECK (channel <> 'email' OR subject IS NOT NULL)
);


/* =========================================================
   9. Tareas programadas (las lee services/scheduler.js)
   ========================================================= */
-- Se guardan aquí para no perderlas si el servidor se reinicia.
-- La clave única evita programar dos veces la misma tarea (idempotencia).

CREATE TABLE scheduled_jobs (
  id              SERIAL PRIMARY KEY,
  type            VARCHAR(30) NOT NULL CHECK (type IN (
                    'reminder', 'confirm_deadline', 'deposit_expiry', 'followup',
                    'expire_unpaid', 'close_reminder', 'refresh_mp_token')),
  appointment_id  INTEGER     REFERENCES appointments(id) ON DELETE CASCADE,
  professional_id INTEGER     REFERENCES professionals(id) ON DELETE CASCADE,
  run_at          TIMESTAMPTZ NOT NULL,
  payload         JSONB       NOT NULL DEFAULT '{}',   -- ej. { "hoursBefore": 24 }
  status          VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed', 'cancelled')),
  attempts        SMALLINT    NOT NULL DEFAULT 0,
  last_error      TEXT,
  done_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (type, appointment_id, run_at)
);

CREATE INDEX scheduled_jobs_due_idx ON scheduled_jobs (run_at) WHERE status = 'pending';

COMMIT;