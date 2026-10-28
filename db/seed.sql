-- Qupo: esquema inicial de desarrollo (PostgreSQL 18+)
-- Ejecutar una vez sobre la base local qupo.

BEGIN;

CREATE TABLE professionals (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email               TEXT NOT NULL UNIQUE,
    password_hash       TEXT NOT NULL,
    full_name           TEXT NOT NULL,
    business_name       TEXT NOT NULL,
    slug                TEXT NOT NULL UNIQUE,
    category            TEXT NOT NULL,
    phone               TEXT,
    timezone             TEXT NOT NULL DEFAULT 'America/Santiago',
    appointment_minutes INTEGER NOT NULL DEFAULT 60
        CHECK (appointment_minutes BETWEEN 30 AND 240),
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE policies (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    professional_id       BIGINT NOT NULL UNIQUE REFERENCES professionals(id) ON DELETE CASCADE,
    requires_deposit      BOOLEAN NOT NULL DEFAULT FALSE,
    deposit_amount        INTEGER,
    reschedules_allowed   SMALLINT NOT NULL DEFAULT 0 CHECK (reschedules_allowed BETWEEN 0 AND 3),
    reschedule_days       SMALLINT,
    cancel_limit_hours    SMALLINT NOT NULL DEFAULT 24 CHECK (cancel_limit_hours IN (12,24,48,72)),
    confirm_hours         SMALLINT NOT NULL DEFAULT 24 CHECK (confirm_hours IN (1,2,3,6,12,24)),
    reminders_hours       SMALLINT[] NOT NULL DEFAULT ARRAY[24]::SMALLINT[],
    address               TEXT NOT NULL DEFAULT '',
    instructions          TEXT NOT NULL DEFAULT '',
    form_guide            TEXT NOT NULL DEFAULT '',
    followup_enabled      BOOLEAN NOT NULL DEFAULT FALSE,
    followup_text         TEXT NOT NULL DEFAULT '',
    followup_delay_hours  SMALLINT,
    followup_review_url   TEXT,
    followup_rebook       BOOLEAN NOT NULL DEFAULT TRUE,
    followup_image_url    TEXT,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((requires_deposit AND deposit_amount IS NOT NULL AND deposit_amount BETWEEN 1000 AND 500000)
        OR (NOT requires_deposit AND deposit_amount IS NULL)),
    CHECK ((reschedules_allowed = 0 AND reschedule_days IS NULL)
        OR (reschedules_allowed > 0 AND reschedule_days IS NOT NULL AND reschedule_days IN (7,14,30))),
    CHECK (followup_enabled = FALSE OR followup_delay_hours IN (2,6,24,48)),
    CHECK (cardinality(reminders_hours) BETWEEN 1 AND 3)
);

-- Horario recurrente: weekday usa ISO (1=lunes ... 7=domingo).
CREATE TABLE availability_rules (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    professional_id  BIGINT NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
    weekday          SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    start_time       TIME NOT NULL,
    end_time         TIME NOT NULL,
    is_available     BOOLEAN NOT NULL DEFAULT TRUE,
    CHECK (end_time > start_time),
    UNIQUE (professional_id, weekday, start_time)
);

-- Excepciones por fecha, incluyendo cierres y horarios especiales.
CREATE TABLE availability_overrides (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    professional_id  BIGINT NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
    service_date     DATE NOT NULL,
    start_time       TIME,
    end_time         TIME,
    is_available     BOOLEAN NOT NULL,
    CHECK ((is_available AND start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)
        OR (NOT is_available AND start_time IS NULL AND end_time IS NULL)),
    UNIQUE (professional_id, service_date, start_time)
);

-- Meses publicados o reservados solo para reagendamientos. month_start siempre es el día 1.
CREATE TABLE agenda_months (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    professional_id  BIGINT NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
    month_start      DATE NOT NULL CHECK (EXTRACT(DAY FROM month_start) = 1),
    is_public        BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (professional_id, month_start)
);

CREATE TABLE appointments (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    professional_id       BIGINT NOT NULL REFERENCES professionals(id) ON DELETE RESTRICT,
    reference             TEXT NOT NULL UNIQUE,
    starts_at             TIMESTAMPTZ NOT NULL,
    ends_at               TIMESTAMPTZ NOT NULL,
    original_starts_at    TIMESTAMPTZ NOT NULL,
    status                TEXT NOT NULL CHECK (status IN (
        'pending_payment','expired','awaiting','confirmed','attended','done',
        'no_show','cancelled_client','cancelled_pro','rejected'
    )),
    customer_name         TEXT NOT NULL,
    customer_rut          TEXT,
    customer_whatsapp     TEXT NOT NULL,
    customer_email        TEXT NOT NULL,
    customer_instagram    TEXT NOT NULL DEFAULT '',
    customer_channel      TEXT NOT NULL CHECK (customer_channel IN ('whatsapp','email')),
    detail                TEXT NOT NULL,
    reference_url         TEXT,
    accepted_policy       JSONB NOT NULL,
    policy_accepted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    payment_deadline      TIMESTAMPTZ,
    paid_at               TIMESTAMPTZ,
    confirm_deadline      TIMESTAMPTZ,
    reschedules_used      SMALLINT NOT NULL DEFAULT 0 CHECK (reschedules_used BETWEEN 0 AND 3),
    late_cancellation     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (ends_at > starts_at),
    CHECK (original_starts_at <= starts_at),
    CHECK (customer_rut IS NULL OR customer_rut ~ '^[0-9]{7,8}-[0-9K]$')
);

CREATE INDEX appointments_professional_start_idx ON appointments(professional_id, starts_at);
CREATE INDEX appointments_customer_rut_idx ON appointments(professional_id, customer_rut) WHERE customer_rut IS NOT NULL;
CREATE INDEX appointments_customer_whatsapp_idx ON appointments(professional_id, customer_whatsapp);
CREATE INDEX appointments_status_deadline_idx ON appointments(status, payment_deadline, confirm_deadline);

-- Serializa cambios por profesional y evita que dos citas activas se superpongan.
CREATE OR REPLACE FUNCTION prevent_appointment_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status IN ('pending_payment', 'awaiting', 'confirmed', 'attended') THEN
        PERFORM pg_advisory_xact_lock(NEW.professional_id);

        IF EXISTS (
            SELECT 1
            FROM appointments existing
            WHERE existing.professional_id = NEW.professional_id
              AND existing.id <> NEW.id
              AND existing.status IN ('pending_payment', 'awaiting', 'confirmed', 'attended')
              AND tstzrange(existing.starts_at, existing.ends_at, '[)')
                  && tstzrange(NEW.starts_at, NEW.ends_at, '[)')
        ) THEN
            RAISE EXCEPTION 'La hora se superpone con otra cita activa del profesional.'
                USING ERRCODE = '23P01';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS appointments_prevent_overlap ON appointments;
CREATE TRIGGER appointments_prevent_overlap
BEFORE INSERT OR UPDATE OF professional_id, starts_at, ends_at, status
ON appointments
FOR EACH ROW
EXECUTE FUNCTION prevent_appointment_overlap();

CREATE TABLE deposits (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    appointment_id    BIGINT NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE RESTRICT,
    amount            INTEGER NOT NULL CHECK (amount BETWEEN 1000 AND 500000),
    status            TEXT NOT NULL CHECK (status IN ('active','used','expired','lost','refunded')),
    provider          TEXT,
    provider_payment_id TEXT UNIQUE,
    paid_at           TIMESTAMPTZ,
    refunded_at       TIMESTAMPTZ,
    refund_reason     TEXT NOT NULL DEFAULT '',
    expires_at        TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE action_tokens (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    appointment_id    BIGINT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    action            TEXT NOT NULL CHECK (action IN ('attend','cancel','reschedule')),
    token_hash        TEXT NOT NULL UNIQUE,
    expires_at        TIMESTAMPTZ NOT NULL,
    used_at           TIMESTAMPTZ,
    invalidated_at    TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE password_reset_tokens (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    professional_id   BIGINT NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
    token_hash        TEXT NOT NULL UNIQUE,
    expires_at        TIMESTAMPTZ NOT NULL,
    used_at           TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    appointment_id    BIGINT REFERENCES appointments(id) ON DELETE SET NULL,
    professional_id   BIGINT NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
    channel           TEXT NOT NULL CHECK (channel IN ('email','whatsapp')),
    notification_type TEXT NOT NULL,
    status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
    scheduled_at      TIMESTAMPTZ,
    sent_at           TIMESTAMPTZ,
    provider_id       TEXT,
    error_message     TEXT,
    idempotency_key   TEXT NOT NULL UNIQUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMIT;
