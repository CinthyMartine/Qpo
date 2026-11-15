// Qpo · Enlaces únicos del cliente: cita.html?t=... (docs/api.md, sección 6). No requieren sesión.
// El token del enlace ES el permiso: quien lo tiene puede ver y cambiar esa cita (y solo esa).
const express = require('express');
const db = require('../db/pool');
const bookings = require('../services/bookings');
const messages = require('../services/messages');
const rateLimit = require('../middleware/rateLimit');
const { createActionLinks, useAllLinks } = require('../services/links');
const { HttpError } = require('../utils/http-error');
const { hashToken } = require('../utils/tokens');
const { text, isDate, isTime } = require('../middleware/validate');
const { addMonths } = require('../utils/dates');

const router = express.Router();

// Probar tokens al azar no sirve (son de 256 bits), pero igual se limita
router.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
}));

const OPEN_STATUSES = ['confirmed', 'attended'];

/**
 * Busca la cita del enlace y la bloquea (FOR UPDATE) dentro de la transacción.
 * Respuestas genéricas: con un token inválido no se revela nada de ninguna cita.
 *   404 NOT_FOUND     el token no existe
 *   410 LINK_USED     el enlace ya se usó para cancelar o reagendar
 *   410 LINK_EXPIRED  la cita ya pasó o ya no está vigente
 */
async function findByToken(token, client) {
  const { rows } = await client.query(
    `SELECT l.id AS link_id, l.used_at,
            a.id, a.status, a.starts_at, a.ends_at, a.original_starts_at,
            a.reschedules_used, a.reschedules_left, a.policy_snapshot,
            a.starts_at - make_interval(hours => (a.policy_snapshot ->> 'cancelLimitHours')::int) AS change_deadline,
            p.id AS professional_id, p.business_name, p.service, p.slug,
            coalesce(s.slot_minutes, 60) AS slot_minutes,
            d.amount AS deposit_amount
     FROM appointment_links l
     JOIN appointments a ON a.id = l.appointment_id
     JOIN professionals p ON p.id = a.professional_id
     LEFT JOIN availability_settings s ON s.professional_id = p.id
     LEFT JOIN deposits d ON d.appointment_id = a.id
     WHERE l.token_hash = $1
     FOR UPDATE OF a`,
    [hashToken(String(token))]
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Este enlace no es válido.');
  if (row.used_at) throw new HttpError(410, 'LINK_USED', 'Este enlace ya fue usado.');
  if (!OPEN_STATUSES.includes(row.status) || row.starts_at <= new Date()) {
    throw new HttpError(410, 'LINK_EXPIRED', 'Este enlace ya venció.');
  }
  return row;
}

// Lo que ve el cliente en cita.html
function toDetail(row) {
  return {
    appointment: {
      start: row.starts_at,
      status: row.status,
      reschedulesLeft: row.reschedules_left,
      reschedulesUsed: row.reschedules_used,
      durationMinutes: row.slot_minutes,
      changeDeadline: row.change_deadline,
    },
    professional: {
      businessName: row.business_name,
      service: row.service,
      address: row.policy_snapshot.address || '',
      instructions: row.policy_snapshot.instructions || '',
    },
    depositAmount: row.deposit_amount,
  };
}

// Lee la cita del enlace en una transacción, ejecuta "work" y responde con el detalle actualizado
async function withLink(req, res, work) {
  const detail = await db.transaction(async (client) => {
    const row = await findByToken(req.params.token, client);
    const updated = (await work(client, row)) || row;
    return toDetail(updated);
  });
  res.json(detail);
}

// Reagendar: quedan reagendamientos y todavía no pasa el límite (start - cancelLimitHours)
function requireCanReschedule(row) {
  if (row.reschedules_left <= 0) throw new HttpError(409, 'INVALID_STATE', 'Ya usaste todos tus reagendamientos.');
  if (new Date() > row.change_deadline) {
    throw new HttpError(409, 'LIMIT_PASSED', 'Ya pasó el plazo para reagendar esta cita.');
  }
}

/**
 * Turnos para reagendar:
 *   - Desde: mañana, y al menos cancelLimitHours desde ahora (el límite para cancelar o
 *     reagendar de la política). Así la cita nueva siempre queda dentro del plazo para cambios.
 *     Además, según rescheduleFrom de la política que aceptó el cliente:
 *       any    → sin otro límite (puede adelantar la cita)
 *       before → desde rescheduleBeforeDays días antes de la fecha ORIGINAL
 *       after  → desde el día siguiente a la fecha ORIGINAL
 *     (las citas anteriores a este ajuste no lo tienen y quedan como "any").
 *   - Hasta: que vence el plazo, que se cuenta desde la fecha ORIGINAL de la cita
 *     (rescheduleDays de la política que aceptó el cliente).
 * Incluye los meses abiertos y los "solo para reagendar".
 */
async function rescheduleSlots(row, client, { date = null, time = null } = {}) {
  const { rows } = await client.query(
        `SELECT GREATEST(
              ((now() AT TIME ZONE 'America/Santiago')::date + 1)::timestamp AT TIME ZONE 'America/Santiago',
              now() + make_interval(hours => $4::int),
              CASE $5::text  -- GREATEST ignora el NULL de "any"
                WHEN 'after'  THEN (original.day + 1)::timestamp AT TIME ZONE 'America/Santiago'
                WHEN 'before' THEN (original.day - $6::int)::timestamp AT TIME ZONE 'America/Santiago'
              END
            ) AS from_ts,
            to_char(original.day + $3::int, 'YYYY-MM-DD') AS until
     FROM (SELECT (coalesce($1::timestamptz, $2::timestamptz) AT TIME ZONE 'America/Santiago')::date AS day) AS original`,
    [row.original_starts_at, row.starts_at, Number(row.policy_snapshot.rescheduleDays) || 0,
      Number(row.policy_snapshot.cancelLimitHours) || 0,
      row.policy_snapshot.rescheduleFrom || 'any', Number(row.policy_snapshot.rescheduleBeforeDays) || 0]
  );
  const { from_ts: from, until } = rows[0];
  const professional = { id: row.professional_id, slot_minutes: row.slot_minutes };

  const result = [];
  let month = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(from).slice(0, 7);
  while (month <= until.slice(0, 7)) {
    const slots = await bookings.listSlots(professional, month,
      { kinds: ['open', 'reschedule_only'], from, until, date, time }, client);
    result.push(...slots);
    month = addMonths(month, 1);
  }
  return result;
}

/* ---------- GET /api/links/:token ---------- */
router.get('/:token', async (req, res) => {
  await withLink(req, res, async () => null);
});

/* ---------- POST /api/links/:token/attend → "Asistiré" ---------- */
// No gasta el enlace: después todavía se puede cancelar o reagendar.
router.post('/:token/attend', async (req, res) => {
  await withLink(req, res, async (client, row) => {
    if (row.status === 'attended') return row; // repetirlo no cambia nada
    await client.query("UPDATE appointments SET status = 'attended' WHERE id = $1", [row.id]);
    return { ...row, status: 'attended' };
  });
});

/* ---------- POST /api/links/:token/cancel → cancela la cita (el abono se pierde) ---------- */
router.post('/:token/cancel', async (req, res) => {
  await withLink(req, res, async (client, row) => {
    const late = new Date() > row.change_deadline; // después del límite: cancelación tardía
    await client.query(
      "UPDATE appointments SET status = 'cancelled_client', late_cancellation = $2 WHERE id = $1",
      [row.id, late]
    );
    await client.query("UPDATE deposits SET status = 'lost' WHERE appointment_id = $1 AND status = 'active'", [row.id]);
    await useAllLinks(row.id, client);

    const a = await bookings.loadForMessages(row.id, client);
    await bookings.notifyCustomer(a, 'cancellation', messages.cancelledByCustomer(a), `cancellation:${a.id}`, client);
    await bookings.notifyProfessional(a, 'cancellation', messages.cancelledToPro(a), `cancellation:${a.id}:pro`, client);
    return { ...row, status: 'cancelled_client' };
  });
});

/* ---------- GET /api/links/:token/slots → horas para reagendar ---------- */
router.get('/:token/slots', async (req, res) => {
  const days = await db.transaction(async (client) => {
    const row = await findByToken(req.params.token, client);
    requireCanReschedule(row);
    return bookings.groupByDay(await rescheduleSlots(row, client));
  });
  res.json({ days });
});

/* ---------- POST /api/links/:token/reschedule → cambia la fecha (sin nuevo pago) ---------- */
router.post('/:token/reschedule', async (req, res) => {
  const date = text(req.body?.date);
  const time = text(req.body?.time);
  if (!isDate(date) || !isTime(time)) throw new HttpError(400, 'VALIDATION', 'Elige una fecha y una hora válidas.');

  await withLink(req, res, async (client, row) => {
    requireCanReschedule(row);
    // Un reagendamiento a la vez por profesional (igual que al reservar)
    await client.query('SELECT id FROM professionals WHERE id = $1 FOR UPDATE', [row.professional_id]);

    const [slot] = await rescheduleSlots(row, client, { date, time });
    if (!slot || !slot.available) throw new HttpError(409, 'SLOT_TAKEN', 'Esa hora ya no está disponible. Elige otra.');

    // Guarda la fecha original (solo la primera vez), suma un reagendamiento y vuelve a "confirmed"
    const { rows } = await client.query(
      `UPDATE appointments
       SET original_starts_at = coalesce(original_starts_at, starts_at),
           starts_at = $2, ends_at = $3, status = 'confirmed',
           reschedules_used = reschedules_used + 1, reschedules_left = reschedules_left - 1
       WHERE id = $1
       RETURNING starts_at, ends_at, original_starts_at, status, reschedules_used, reschedules_left,
                 starts_at - make_interval(hours => (policy_snapshot ->> 'cancelLimitHours')::int) AS change_deadline`,
      [row.id, slot.starts_at, slot.ends_at]
    );

    // El enlace usado se gasta; el cliente recibe uno nuevo con la nueva fecha
    await useAllLinks(row.id, client);
    const a = await bookings.loadForMessages(row.id, client);
    const actionLinks = await createActionLinks(a, 'confirmation', client);
    const key = `reschedule:${a.id}:${a.reschedules_used}`;
    await bookings.notifyCustomer(a, 'reschedule', messages.rescheduledToCustomer(a, actionLinks), key, client);
    await bookings.notifyProfessional(a, 'reschedule', messages.rescheduledToPro(a, row.starts_at), `${key}:pro`, client);

    return { ...row, ...rows[0] };
  });
});

module.exports = router;