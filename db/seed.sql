-- =========================================================
-- Qupo · Datos de prueba
-- =========================================================
-- Ejecutar DESPUÉS de schema.sql. Las fechas se calculan desde HOY,
-- así que los datos sirven igual aunque lo ejecutes en un mes más.
--
-- Cuenta de prueba (la misma de la API simulada):
--   demo@qupo.cl / demo1234   ·   enlace: estudio-ejemplo
--
-- Enlaces de cliente de prueba (el token se guarda como hash SHA-256):
--   cita.html?t=demo-diego     (confirmada, en 4 días)
--   cita.html?t=demo-joaquin   (asistencia confirmada, mañana)
--   cita.html?t=demo-pablo     (sin reagendamientos disponibles)

-- El archivo está en UTF-8 (tildes y ñ). Evita errores de codificación en Windows.
SET client_encoding = 'UTF8';

BEGIN;

SET client_min_messages = warning;

-- Solo para generar el hash bcrypt de la contraseña de prueba
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Las fechas "de hoy" se calculan en hora de Chile
SET LOCAL TIME ZONE 'America/Santiago';

-- Instante a "days" días de hoy, a la hora "time" de Chile
CREATE FUNCTION pg_temp.at_day(days INTEGER, t TIME) RETURNS TIMESTAMPTZ AS $$
  SELECT (current_date + days + t) AT TIME ZONE 'America/Santiago';
$$ LANGUAGE sql STABLE;


/* ---------- Profesional ---------- */
INSERT INTO professionals (business_name, service, email, password_hash, slug)
VALUES ('Estudio de ejemplo', 'Tatuajes', 'demo@qupo.cl', crypt('demo1234', gen_salt('bf', 10)), 'estudio-ejemplo');


/* ---------- Política ---------- */
INSERT INTO policies (
  professional_id, requires_deposit, deposit_amount, reschedules, reschedule_days,
  cancel_limit_hours, confirm_hours, reminders, address, instructions, form_guide,
  followup_enabled, followup_text, followup_delay_hours, followup_review_url, followup_rebook
)
SELECT id, true, 15000, 1, 14,
       24, 24, '{72,24}', 'Av. Providencia 1234, oficina 5, Santiago',
       'Toca el timbre 5. Llega 10 minutos antes.',
       'Ej.: Tatuaje de mariposa en color negro, en el antebrazo, de 5 cm.',
       true,
       '¡Gracias por venir! Te dejamos los cuidados posteriores y, si te gustó la experiencia, nos ayuda mucho tu reseña.',
       24, 'https://g.page/estudio-ejemplo', true
FROM professionals WHERE slug = 'estudio-ejemplo';


/* ---------- Disponibilidad ---------- */
INSERT INTO availability_settings (professional_id, slot_minutes)
SELECT id, 60 FROM professionals WHERE slug = 'estudio-ejemplo';

-- Lunes a viernes 10 a 18, sábado 10 a 14, domingo cerrado
INSERT INTO weekly_template (professional_id, day_of_week, is_open, start_time, end_time)
SELECT p.id, d.dow, d.is_open, d.start_time, d.end_time
FROM professionals p,
     (VALUES (1, true, TIME '10:00', TIME '18:00'), (2, true, '10:00', '18:00'),
             (3, true, '10:00', '18:00'), (4, true, '10:00', '18:00'),
             (5, true, '10:00', '18:00'), (6, true, '10:00', '14:00'),
             (7, false, '10:00', '14:00')) AS d(dow, is_open, start_time, end_time)
WHERE p.slug = 'estudio-ejemplo';

-- Mes actual y el siguiente abiertos; el subsiguiente, solo para reagendar
INSERT INTO availability_months (professional_id, month, kind)
SELECT p.id, (date_trunc('month', current_date) + make_interval(months => m.n))::date, m.kind
FROM professionals p,
     (VALUES (0, 'open'), (1, 'open'), (2, 'reschedule_only')) AS m(n, kind)
WHERE p.slug = 'estudio-ejemplo';

-- Días con horario desde mañana hasta el fin de esos 3 meses, según el horario base
INSERT INTO availability_days (professional_id, date, start_time, end_time)
SELECT p.id, d::date, w.start_time, w.end_time
FROM professionals p
CROSS JOIN generate_series(
  current_date + 1,
  (date_trunc('month', current_date) + INTERVAL '3 months' - INTERVAL '1 day')::date,
  INTERVAL '1 day') AS d
JOIN weekly_template w
  ON w.professional_id = p.id AND w.day_of_week = EXTRACT(ISODOW FROM d) AND w.is_open
WHERE p.slug = 'estudio-ejemplo';


/* ---------- Citas ---------- */
-- Ana (con RUT) tiene historial: 1 realizada, 1 inasistencia, 1 cancelación tardía
INSERT INTO appointments (
  reference, professional_id, starts_at, ends_at, original_starts_at, status,
  customer_full_name, customer_rut, customer_whatsapp, customer_email, customer_instagram, customer_channel,
  detail, policy_snapshot, paid_at, confirm_deadline, reschedules_used, reschedules_left,
  late_cancellation, status_reason, closed_at
)
SELECT c.reference, p.id, pg_temp.at_day(c.days, c.t), pg_temp.at_day(c.days, c.t) + INTERVAL '60 minutes',
       c.original_starts_at, c.status,
       c.full_name, c.rut, c.whatsapp, c.email, c.instagram, c.channel,
       c.detail,
       jsonb_build_object('requiresDeposit', true, 'deposit', 15000, 'reschedules', 1, 'rescheduleDays', 14,
                          'cancelLimitHours', 24, 'confirmHours', 24, 'reminders', jsonb_build_array(72, 24),
                          'address', 'Av. Providencia 1234, oficina 5, Santiago'),
       c.paid_at, c.paid_at + INTERVAL '24 hours', c.used, c.left_, c.late, c.reason,
       CASE WHEN c.status IN ('done', 'no_show') THEN pg_temp.at_day(c.days, c.t) + INTERVAL '2 hours' END
FROM professionals p,
  (VALUES
    ('QP-DEMO-0001', -40, TIME '11:30', NULL::timestamptz, 'done',
     'Ana Pérez', '11111111-1', '+56912345678', 'ana.perez@correo.cl', '@anaperez', 'whatsapp',
     'Tatuaje pequeño de luna en la muñeca.', pg_temp.at_day(-45, '12:00'), 0, 1, false, NULL),
    ('QP-DEMO-0002', -20, '15:30', NULL, 'no_show',
     'Ana Pérez', '11111111-1', '+56912345678', 'ana.perez@correo.cl', '@anaperez', 'whatsapp',
     'Retoque de la luna en la muñeca.', pg_temp.at_day(-25, '12:00'), 0, 1, false, NULL),
    ('QP-DEMO-0003', -10, '10:00', NULL, 'cancelled_client',
     'Ana Pérez', '11111111-1', '+56912345678', 'ana.perez@correo.cl', '@anaperez', 'whatsapp',
     'Sesión de color en el antebrazo.', pg_temp.at_day(-15, '12:00'), 0, 1, true, NULL),
    ('QP-DEMO-0004', 2, '11:30', NULL, 'awaiting',
     'Ana Pérez', '11111111-1', '+56912345678', 'ana.perez@correo.cl', '@anaperez', 'whatsapp',
     'Tatuaje de mariposa en color negro, en el antebrazo, de 5 centímetros.', now() - INTERVAL '2 hours', 0, 1, false, NULL),
    -- Camila no tiene RUT chileno: se identifica por su WhatsApp
    ('QP-DEMO-0005', 1, '15:30', NULL, 'awaiting',
     'Camila Rojas', NULL, '+56987654321', 'camila.rojas@correo.cl', '', 'whatsapp',
     'Frase pequeña en la costilla, letra cursiva.', now() - INTERVAL '20 hours', 0, 1, false, NULL),
    ('QP-DEMO-0006', 4, '14:00', NULL, 'confirmed',
     'Diego Soto', '22222222-2', '+56955512345', 'diego.soto@correo.cl', '@diegosoto', 'email',
     'Cover de un tatuaje antiguo en el hombro, estilo tradicional.', now() - INTERVAL '3 days', 0, 1, false, NULL),
    -- Ya pasó y sigue confirmada: aparece "por cerrar" en el panel
    ('QP-DEMO-0007', -1, '17:00', NULL, 'confirmed',
     'Valentina Muñoz', '33333333-3', '+56944433221', 'vale.munoz@correo.cl', '@valemunoz', 'whatsapp',
     'Línea fina de flores en el costado.', pg_temp.at_day(-6, '12:00'), 0, 1, false, NULL),
    ('QP-DEMO-0008', 1, '10:00', NULL, 'attended',
     'Joaquín Díaz', '44444444-4', '+56933322110', 'joaquin.diaz@correo.cl', '', 'whatsapp',
     'Tatuaje de brújula en el pecho, de 8 centímetros.', now() - INTERVAL '5 days', 0, 1, false, NULL),
    ('QP-DEMO-0009', -9, '17:00', NULL, 'cancelled_pro',
     'Fernanda Lagos', '55555555-5', '+56988877665', 'fer.lagos@correo.cl', '@ferlagos', 'whatsapp',
     'Tatuaje de ola en la muñeca.', pg_temp.at_day(-14, '12:00'), 0, 1, false, 'Imprevisto del estudio.'),
    -- Pablo ya reagendó una vez (estaba en 3 días, ahora en 6)
    ('QP-DEMO-0010', 6, '11:30', pg_temp.at_day(3, '11:30'), 'confirmed',
     'Pablo Araya', '66666666-6', '+56977766554', 'pablo.araya@correo.cl', '', 'whatsapp',
     'Sol minimalista en el codo.', now() - INTERVAL '4 days', 1, 0, false, NULL)
  ) AS c(reference, days, t, original_starts_at, status,
         full_name, rut, whatsapp, email, instagram, channel,
         detail, paid_at, used, left_, late, reason)
WHERE p.slug = 'estudio-ejemplo';


/* ---------- Abonos ---------- */
INSERT INTO deposits (appointment_id, amount, status, payment_status, refunded_at, refund_reason)
SELECT a.id, 15000,
       CASE a.status
         WHEN 'done' THEN 'used'
         WHEN 'no_show' THEN 'lost'
         WHEN 'cancelled_client' THEN 'lost'
         WHEN 'cancelled_pro' THEN 'refunded'
         ELSE 'active'
       END,
       'approved',
       CASE WHEN a.status = 'cancelled_pro' THEN a.starts_at - INTERVAL '1 day' END,
       a.status_reason
FROM appointments a;


/* ---------- Enlaces únicos de prueba ---------- */
INSERT INTO appointment_links (appointment_id, token_hash, purpose, expires_at)
SELECT a.id, encode(sha256(convert_to(l.token, 'UTF8')), 'hex'), 'confirmation', a.starts_at
FROM appointments a
JOIN (VALUES ('QP-DEMO-0006', 'demo-diego'),
             ('QP-DEMO-0008', 'demo-joaquin'),
             ('QP-DEMO-0010', 'demo-pablo')) AS l(reference, token)
  ON l.reference = a.reference;

/* ---------- Avisos de ejemplo (se ven en /dev/notificaciones.html) ---------- */
INSERT INTO notifications (professional_id, appointment_id, type, channel, recipient, subject, body, links, status, sent_at, created_at)
SELECT a.professional_id, a.id, n.type, n.channel, n.recipient, n.subject, n.body, n.links::jsonb,
       'simulated', now() - n.ago, now() - n.ago
FROM appointments a
JOIN (VALUES
  ('QP-DEMO-0006', 'confirmation', 'email', 'diego.soto@correo.cl',
   'Tu cita en Estudio de ejemplo está confirmada',
   E'Hola Diego:\n\nTu cita quedó confirmada. Te esperamos en Av. Providencia 1234, oficina 5, Santiago.\nToca el timbre 5. Llega 10 minutos antes.\n\nCódigo de reserva: QP-DEMO-0006',
   '[{"label": "Ver mi cita", "url": "/cita.html?t=demo-diego"}]', INTERVAL '3 days'),
  ('QP-DEMO-0004', 'new_booking', 'email', 'demo@qupo.cl',
   'Nueva reserva: Ana Pérez',
   E'Ana Pérez reservó una hora y pagó el abono de $15.000.\nTienes 24 horas para confirmarla o rechazarla.',
   '[{"label": "Ir al panel", "url": "/profesional/panel.html"}]', INTERVAL '2 hours'),
  ('QP-DEMO-0008', 'reminder', 'whatsapp', '+56933322110', NULL,
   E'Hola Joaquín 👋 Te recordamos tu cita de mañana en Estudio de ejemplo.\nAv. Providencia 1234, oficina 5, Santiago.',
   '[{"label": "Asistiré", "url": "/cita.html?t=demo-joaquin"}]', INTERVAL '1 hour'),
  ('QP-DEMO-0010', 'reschedule', 'whatsapp', '+56977766554', NULL,
   E'Hola Pablo, tu cita en Estudio de ejemplo se reagendó. Ya no te quedan reagendamientos disponibles.',
   '[{"label": "Ver mi cita", "url": "/cita.html?t=demo-pablo"}]', INTERVAL '4 days')
) AS n(reference, type, channel, recipient, subject, body, links, ago)
  ON n.reference = a.reference;

 /* ---------- Mercado Pago conectado (simulado) ---------- */
-- La política del demo exige abono, y sin Mercado Pago no se pueden recibir reservas con abono
INSERT INTO mercadopago_accounts
  (professional_id, mp_user_id, account_email, access_token_encrypted, refresh_token_encrypted, token_expires_at)
SELECT id, 0, 'demo@qupo.cl', 'simulado', 'simulado', now() + INTERVAL '180 days'
FROM professionals WHERE slug = 'estudio-ejemplo';

/* ---------- Recordatorios programados de las citas futuras ---------- */
INSERT INTO scheduled_jobs (type, appointment_id, professional_id, run_at, payload)
SELECT 'reminder', a.id, a.professional_id, a.starts_at - make_interval(hours => r.h), jsonb_build_object('hoursBefore', r.h)
FROM appointments a
CROSS JOIN (VALUES (72), (24)) AS r(h)
WHERE a.status IN ('confirmed', 'attended')
  AND a.starts_at - make_interval(hours => r.h) > now();

COMMIT;