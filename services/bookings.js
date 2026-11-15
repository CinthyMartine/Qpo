// Qpo · Reglas de las reservas (las usan las rutas públicas y, en el paso 18, los enlaces del cliente)
const db = require('../db/pool');
const notifications = require('./notifications');
const messages = require('./messages');
const { HttpError } = require('../utils/http-error');

const HOLD_MINUTES = 10;         // bloqueo mientras el cliente completa sus datos
const UNPAID_MINUTES = 10;       // una reserva sin pagar vence a los 10 minutos
const LEAD_MARGIN_HOURS = 2;     // anticipación mínima = confirmHours + 2

// Estados que OCUPAN la hora (los demás la dejan libre).
// Es la misma lista de la restricción appointments_no_overlap de schema.sql.
const ACTIVE_STATUSES = ['pending_payment', 'awaiting', 'confirmed', 'attended', 'done', 'no_show'];

const minLeadHours = (confirmHours) => confirmHours + LEAD_MARGIN_HOURS;

// Profesional publicado (con política) buscado por su enlace, o 404
async function findPublished(slug, client = db) {
  const { rows } = await client.query(
    `SELECT p.id, p.business_name, p.service, p.email, p.slug,
            pol.requires_deposit, pol.deposit_amount, pol.reschedules, pol.reschedule_days,
            pol.reschedule_from, pol.reschedule_before_days,
            pol.cancel_limit_hours, pol.confirm_hours, pol.reminders, pol.address,
            pol.instructions, pol.form_guide,
            coalesce(s.slot_minutes, 60) AS slot_minutes
     FROM professionals p
     JOIN policies pol ON pol.professional_id = p.id
     LEFT JOIN availability_settings s ON s.professional_id = p.id
     WHERE p.slug = $1`,
    [typeof slug === 'string' ? slug.toLowerCase() : '']
  );
  if (!rows[0]) throw new HttpError(404, 'NOT_FOUND', 'Esta página de reservas no existe o aún no está publicada.');
  return rows[0];
}

// Las reservas que siguen sin pagar después de 10 minutos pasan a "expired" y liberan la hora.
// Se llama antes de mostrar horas o crear reservas (y en el paso 18 también lo hará el scheduler).
async function expireUnpaid(client = db) {
  await client.query(
    `WITH expired AS (
       UPDATE appointments SET status = 'expired'
       WHERE status = 'pending_payment' AND created_at < now() - make_interval(mins => $1)
       RETURNING id
     )
     UPDATE deposits SET status = 'expired'
     WHERE appointment_id IN (SELECT id FROM expired) AND payment_status <> 'approved'`,
    [UNPAID_MINUTES]
  );
}

/**
 * Turnos de un mes ("2026-11"), generados a partir de los días con horario.
 * Los turnos NO se guardan: se calculan en cada consulta.
 *   kinds:  ['open'] para el público; ['open', 'reschedule_only'] para reagendar (paso 18)
 *   from:   no se ofrecen turnos que empiecen antes de este instante
 *   until:  opcional, último día ("2026-11-20") que se ofrece
 *   date, time: opcional, para buscar un solo turno
 * Devuelve filas { date, time, starts_at, ends_at, available }.
 */
async function listSlots(professional, month, { kinds = ['open'], from, until = null, date = null, time = null } = {}, client = db) {
  const { rows } = await client.query(
    `SELECT to_char(d.date, 'YYYY-MM-DD') AS date,
            to_char(g.ts, 'HH24:MI') AS time,
            g.ts AT TIME ZONE 'America/Santiago' AS starts_at,
            (g.ts + make_interval(mins => $2)) AT TIME ZONE 'America/Santiago' AS ends_at,
            NOT EXISTS (
              SELECT 1 FROM appointments a
              WHERE a.professional_id = d.professional_id
                AND a.status = ANY($6::text[])
                AND tstzrange(a.starts_at, a.ends_at)
                    && tstzrange(g.ts AT TIME ZONE 'America/Santiago',
                                 (g.ts + make_interval(mins => $2)) AT TIME ZONE 'America/Santiago')
            ) AND NOT EXISTS (
              SELECT 1 FROM slot_holds h
              WHERE h.professional_id = d.professional_id
                AND h.expires_at > now()
                AND tstzrange(h.starts_at, h.ends_at)
                    && tstzrange(g.ts AT TIME ZONE 'America/Santiago',
                                 (g.ts + make_interval(mins => $2)) AT TIME ZONE 'America/Santiago')
            ) AS available
     FROM availability_days d
     JOIN availability_months m
       ON m.professional_id = d.professional_id
      AND m.month = date_trunc('month', d.date)::date
      AND m.kind = ANY($4::text[])
     -- generate_series arma los turnos: desde el inicio, de a slotMinutes, sin pasarse del cierre
     CROSS JOIN LATERAL generate_series(
       d.date + d.start_time,
       d.date + d.end_time - make_interval(mins => $2),
       make_interval(mins => $2)
     ) AS g(ts)
     WHERE d.professional_id = $1
       AND to_char(d.date, 'YYYY-MM') = $3
       AND g.ts AT TIME ZONE 'America/Santiago' >= $5
       AND ($7::date IS NULL OR d.date = $7::date)
       AND ($8::text IS NULL OR to_char(g.ts, 'HH24:MI') = $8)
       AND ($9::date IS NULL OR d.date <= $9::date)
     ORDER BY d.date, g.ts`,
    [professional.id, professional.slot_minutes, month, kinds, from, ACTIVE_STATUSES, date, time, until]
  );
  return rows;
}

// Agrupa los turnos por día, con el formato de la API: [{ date, slots: [{ time, available }] }]
function groupByDay(rows) {
  const days = [];
  for (const row of rows) {
    let day = days[days.length - 1];
    if (!day || day.date !== row.date) {
      day = { date: row.date, slots: [] };
      days.push(day);
    }
    day.slots.push({ time: row.time, available: row.available });
  }
  return days;
}

// Datos de una cita para armar sus avisos (cita + profesional + abono)
async function loadForMessages(appointmentId, client = db) {
  const { rows } = await client.query(
    `SELECT a.*, p.business_name, p.email AS professional_email, p.slug,
            (a.policy_snapshot ->> 'confirmHours')::int AS confirm_hours,
            d.amount AS deposit_amount
     FROM appointments a
     JOIN professionals p ON p.id = a.professional_id
     LEFT JOIN deposits d ON d.appointment_id = a.id
     WHERE a.id = $1`,
    [appointmentId]
  );
  return rows[0];
}

// Envía un aviso al cliente por el canal que eligió y, si eligió WhatsApp, también por correo:
// así nunca se queda sin avisos (el correo se pide siempre en el formulario).
async function notifyCustomer(a, type, message, idempotencyKey, client = db) {
  const base = { professionalId: a.professional_id, appointmentId: a.id, type, ...message };

  if (a.customer_channel !== 'email') {
    await notifications.send({ ...base, channel: a.customer_channel, to: a.customer_whatsapp, idempotencyKey }, client);
  }
  return notifications.send({
    ...base,
    channel: 'email',
    to: a.customer_email,
    idempotencyKey: a.customer_channel === 'email' ? idempotencyKey : `${idempotencyKey}:email`,
  }, client);
}

// Envía un aviso al profesional (siempre por correo)
function notifyProfessional(a, type, message, idempotencyKey, client = db) {
  return notifications.send({
    professionalId: a.professional_id,
    appointmentId: a.id,
    type,
    channel: 'email',
    to: a.professional_email,
    ...message,
    idempotencyKey,
  }, client);
}

// Avisos de una reserva que ya espera confirmación (awaiting):
// al cliente, por el canal que eligió, y al profesional, por correo.
async function notifyNewBooking(appointmentId, client = db) {
  const a = await loadForMessages(appointmentId, client);
  await notifyCustomer(a, 'booking_received', messages.bookingReceived(a), `booking_received:${a.id}`, client);
  await notifyProfessional(a, 'new_booking', messages.newBooking(a), `new_booking:${a.id}`, client);
}

module.exports = {
  HOLD_MINUTES, UNPAID_MINUTES, ACTIVE_STATUSES,
     minLeadHours, findPublished, expireUnpaid, listSlots, groupByDay,
  loadForMessages, notifyCustomer, notifyProfessional, notifyNewBooking,
};