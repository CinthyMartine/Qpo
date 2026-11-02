// Qupo · Citas del panel y acciones del profesional (docs/api.md, secciones 4.4 y 4.5)
const express = require('express');
const path = require('path');
const db = require('../db/pool');
const requireAuth = require('../middleware/requireAuth');
const bookings = require('../services/bookings');
const messages = require('../services/messages');
const { createLink } = require('../services/links');
const { HttpError } = require('../utils/http-error');
const { UPLOADS_DIR, isImageName } = require('../utils/images');
const { text, isMonth } = require('../middleware/validate');

const router = express.Router();
router.use(requireAuth);

const HIDDEN_STATUSES = ['pending_payment', 'expired']; // nunca se muestran en el panel
const OPEN_STATUSES = ['confirmed', 'attended'];        // citas vigentes

/* ---------- La cita en el formato de la API (sección 2) ---------- */

// Consulta base: la cita, su abono y el historial del cliente CON ESTE profesional.
// El cliente se identifica por su RUT o, si no tiene, por su WhatsApp.
const SELECT_APPOINTMENTS = `
  SELECT a.*, d.amount AS deposit_amount, d.status AS deposit_status,
         d.refunded_at, d.refund_reason, h.*
  FROM appointments a
  LEFT JOIN deposits d ON d.appointment_id = a.id
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS history_total,
           count(*) FILTER (WHERE o.status = 'no_show')::int AS history_no_shows,
           count(*) FILTER (WHERE o.status = 'cancelled_client' AND NOT o.late_cancellation)::int AS history_cancellations,
           count(*) FILTER (WHERE o.status = 'cancelled_client' AND o.late_cancellation)::int AS history_late
    FROM appointments o
    WHERE o.professional_id = a.professional_id
      AND coalesce(o.customer_rut, o.customer_whatsapp) = coalesce(a.customer_rut, a.customer_whatsapp)
      AND o.status <> ALL ($2::text[])
  ) h
  WHERE a.professional_id = $1 AND a.status <> ALL ($2::text[])`;

function toAppointment(row) {
  return {
    id: row.id,
    reference: row.reference,
    start: row.starts_at,
    status: row.status,
    customer: {
      fullName: row.customer_full_name,
      rut: row.customer_rut,
      whatsapp: row.customer_whatsapp,
      email: row.customer_email,
      instagram: row.customer_instagram,
      channel: row.customer_channel,
    },
    detail: row.detail,
    referenceUrl: row.reference_image_path ? `/api/appointments/${row.id}/reference-image` : null,
    paidAt: row.paid_at,
    confirmDeadline: row.confirm_deadline,
    reschedulesUsed: row.reschedules_used,
    reschedulesLeft: row.reschedules_left,
    lateCancellation: row.late_cancellation,
    deposit: row.deposit_amount === null ? null : {
      amount: row.deposit_amount,
      status: row.deposit_status,
      refundedAt: row.refunded_at,
      refundReason: row.refund_reason || '',
    },
    history: {
      total: row.history_total,
      noShows: row.history_no_shows,
      cancellations: row.history_cancellations,
      lateCancellations: row.history_late,
    },
  };
}

async function loadAppointment(professionalId, id, client = db) {
  const { rows } = await client.query(`${SELECT_APPOINTMENTS} AND a.id = $3`, [professionalId, HIDDEN_STATUSES, id]);
  return rows[0] ? toAppointment(rows[0]) : null;
}

/* ---------- GET /api/appointments?month=2026-11  |  ?filter=pending ---------- */
router.get('/', async (req, res) => {
  const { month, filter } = req.query;
  let condition;
  let params;

  if (filter === 'pending') {
    // Por confirmar, y "por cerrar" (vigentes cuya hora ya pasó), de cualquier mes
    condition = `AND (a.status = 'awaiting' OR (a.status = ANY($3::text[]) AND a.starts_at < now()))`;
    params = [OPEN_STATUSES];
  } else if (isMonth(month)) {
    condition = `AND to_char(a.starts_at AT TIME ZONE 'America/Santiago', 'YYYY-MM') = $3`;
    params = [month];
  } else {
    throw new HttpError(400, 'VALIDATION', 'Indica un mes (month=2026-11) o filter=pending.');
  }

  const { rows } = await db.query(
    `${SELECT_APPOINTMENTS} ${condition} ORDER BY a.starts_at`,
    [req.professionalId, HIDDEN_STATUSES, ...params]
  );
  res.json({ appointments: rows.map(toAppointment) });
});

/* ---------- GET /api/appointments/summary?month=2026-11 ---------- */
router.get('/summary', async (req, res) => {
  const { month } = req.query;
  if (!isMonth(month)) throw new HttpError(400, 'VALIDATION', 'Indica un mes válido, por ejemplo 2026-11.');

  const { rows } = await db.query(
    `SELECT count(*) FILTER (WHERE a.status = 'done')::int AS done,
            count(*) FILTER (WHERE a.status = 'no_show')::int AS no_show,
            count(*) FILTER (WHERE a.status IN ('cancelled_client', 'cancelled_pro'))::int AS cancelled,
            count(*) FILTER (WHERE a.status = 'rejected')::int AS rejected,
            coalesce(sum(d.amount) FILTER (WHERE d.payment_status = 'approved'), 0)::int AS collected,
            coalesce(sum(d.amount) FILTER (WHERE d.status = 'lost'), 0)::int AS lost,
            coalesce(sum(d.amount) FILTER (WHERE d.status = 'refunded'), 0)::int AS refunded
     FROM appointments a
     LEFT JOIN deposits d ON d.appointment_id = a.id
     WHERE a.professional_id = $1
       AND a.status <> ALL ($2::text[])
       AND to_char(a.starts_at AT TIME ZONE 'America/Santiago', 'YYYY-MM') = $3`,
    [req.professionalId, HIDDEN_STATUSES, month]
  );
  const s = rows[0];
  res.json({
    month,
    done: s.done,
    noShow: s.no_show,
    cancelled: s.cancelled,
    rejected: s.rejected,
    depositsCollected: s.collected,
    depositsLost: s.lost,
    depositsRefunded: s.refunded,
  });
});

/* ---------- GET /api/appointments/:id/reference-image ---------- */
// La imagen de referencia solo la ve el profesional dueño de la cita
router.get('/:id/reference-image', async (req, res, next) => {
  const notFound = () => new HttpError(404, 'NOT_FOUND', 'No encontramos esa imagen.');
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw notFound();

  const { rows } = await db.query(
    'SELECT reference_image_path FROM appointments WHERE id = $1 AND professional_id = $2',
    [id, req.professionalId]
  );
  const name = rows[0]?.reference_image_path;
  if (!name || !isImageName(name)) throw notFound();

  res.sendFile(path.join(UPLOADS_DIR, 'references', name), {
    headers: { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' },
  }, (error) => {
    if (error) next(notFound());
  });
});

module.exports = router;