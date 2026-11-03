// Qpo · Citas del panel y acciones del profesional (docs/api.md, secciones 4.4 y 4.5)
const express = require('express');
const path = require('path');
const db = require('../db/pool');
const requireAuth = require('../middleware/requireAuth');
const bookings = require('../services/bookings');
const messages = require('../services/messages');
const { createActionLinks } = require('../services/links');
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

/* =========================================================
   Acciones sobre una cita (sección 4.5)
   ========================================================= */

const invalidState = (message = 'Esta cita ya cambió de estado. Recarga la página.') =>
  new HttpError(409, 'INVALID_STATE', message);

function requireReason(body) {
  const reason = text(body?.reason);
  if (reason.length < 3 || reason.length > 500) {
    throw new HttpError(400, 'VALIDATION', 'Escribe el motivo.', { reason: 'Escribe el motivo (mínimo 3 caracteres).' });
  }
  return reason;
}

/**
 * Ejecuta una acción dentro de una transacción:
 *  1. Busca la cita del profesional y la bloquea (FOR UPDATE), o 404 si no es suya.
 *  2. Revisa que su estado permita la acción, o 409 INVALID_STATE.
 *  3. Ejecuta el cambio (work) y responde con la cita actualizada.
 * Repetir una acción no duplica efectos: la segunda vez el estado ya no calza y responde 409.
 */
async function runAction(req, res, allowedStatuses, work) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(404, 'NOT_FOUND', 'No encontramos esa cita.');

  const appointment = await db.transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT a.id, a.status, a.starts_at < now() AS is_past
       FROM appointments a WHERE a.id = $1 AND a.professional_id = $2 FOR UPDATE`,
      [id, req.professionalId]
    );
    const current = rows[0];
    if (!current || HIDDEN_STATUSES.includes(current.status)) {
      throw new HttpError(404, 'NOT_FOUND', 'No encontramos esa cita.');
    }
    if (!allowedStatuses.includes(current.status)) throw invalidState();

    await work(client, current);
    return loadAppointment(req.professionalId, id, client);
  });

  res.json({ appointment });
}

// Devuelve el abono (si la cita tiene uno vigente o perdido). Devuelve true si devolvió algo.
async function refundDeposit(client, appointmentId, reason) {
  const { rowCount } = await client.query(
    `UPDATE deposits SET status = 'refunded', refunded_at = now(), refund_reason = $2
     WHERE appointment_id = $1 AND payment_status = 'approved' AND status IN ('active', 'lost')`,
    [appointmentId, reason]
  );
  return rowCount > 0;
}

/* ---------- POST /api/appointments/:id/confirm   awaiting → confirmed ---------- */
// Envía la confirmación con el enlace único por el canal del cliente y, además, por correo de respaldo.
router.post('/:id/confirm', async (req, res) => {
  await runAction(req, res, ['awaiting'], async (client, current) => {
    await client.query("UPDATE appointments SET status = 'confirmed' WHERE id = $1", [current.id]);

    const a = await bookings.loadForMessages(current.id, client);
    const actionLinks = await createActionLinks(a, 'confirmation', client);
    const message = messages.appointmentConfirmed(a, actionLinks);
    await bookings.notifyCustomer(a, 'confirmation', message, `confirmation:${a.id}`, client);
    if (a.customer_channel !== 'email') {
      await bookings.notifyCustomer({ ...a, customer_channel: 'email' }, 'confirmation', message,
        `confirmation:${a.id}:email`, client);
    }
  });
});

/* ---------- POST /api/appointments/:id/reject   awaiting → rejected (abono devuelto) ---------- */
router.post('/:id/reject', async (req, res) => {
  const reason = requireReason(req.body);
  await runAction(req, res, ['awaiting'], async (client, current) => {
    await client.query(
      "UPDATE appointments SET status = 'rejected', status_reason = $2 WHERE id = $1", [current.id, reason]);
    const refunded = await refundDeposit(client, current.id, reason);

    const a = await bookings.loadForMessages(current.id, client);
    await bookings.notifyCustomer(a, 'rejection', messages.appointmentRejected(a, reason, refunded),
      `rejection:${a.id}`, client);
  });
});

/* ---------- POST /api/appointments/:id/cancel   confirmed/attended (futura) → cancelled_pro ---------- */
router.post('/:id/cancel', async (req, res) => {
  const reason = requireReason(req.body);
  await runAction(req, res, OPEN_STATUSES, async (client, current) => {
    if (current.is_past) throw invalidState('Esta cita ya pasó: márcala como realizada o como no asistió.');

    await client.query(
      "UPDATE appointments SET status = 'cancelled_pro', status_reason = $2 WHERE id = $1", [current.id, reason]);
    const refunded = await refundDeposit(client, current.id, reason);
    await client.query('UPDATE appointment_links SET used_at = now() WHERE appointment_id = $1 AND used_at IS NULL',
      [current.id]);

    const a = await bookings.loadForMessages(current.id, client);
    await bookings.notifyCustomer(a, 'cancellation', messages.appointmentCancelledByPro(a, reason, refunded),
      `cancellation:${a.id}`, client);
  });
});

/* ---------- POST /api/appointments/:id/complete   confirmed/attended (ya pasada) → done ---------- */
// El mensaje de seguimiento lo envía el scheduler cuando se cumple el plazo (una sola vez).
router.post('/:id/complete', async (req, res) => {
  await runAction(req, res, OPEN_STATUSES, async (client, current) => {
    if (!current.is_past) throw invalidState('Solo puedes cerrar una cita después de su hora.');
    await client.query("UPDATE appointments SET status = 'done', closed_at = now() WHERE id = $1", [current.id]);
    await client.query(
      "UPDATE deposits SET status = 'used' WHERE appointment_id = $1 AND status = 'active'", [current.id]);
  });
});

/* ---------- POST /api/appointments/:id/no-show   confirmed/attended (ya pasada) → no_show ---------- */
router.post('/:id/no-show', async (req, res) => {
  await runAction(req, res, OPEN_STATUSES, async (client, current) => {
    if (!current.is_past) throw invalidState('Solo puedes cerrar una cita después de su hora.');
    await client.query("UPDATE appointments SET status = 'no_show', closed_at = now() WHERE id = $1", [current.id]);
    await client.query(
      "UPDATE deposits SET status = 'lost' WHERE appointment_id = $1 AND status = 'active'", [current.id]);
  });
});

/* ---------- POST /api/appointments/:id/refund   no_show / cancelled_client con abono perdido ---------- */
router.post('/:id/refund', async (req, res) => {
  const reason = requireReason(req.body);
  await runAction(req, res, ['no_show', 'cancelled_client'], async (client, current) => {
    const { rows } = await client.query('SELECT status FROM deposits WHERE appointment_id = $1', [current.id]);
    if (rows[0]?.status !== 'lost') throw invalidState('Este abono no se puede devolver.');
    await refundDeposit(client, current.id, reason);

    const a = await bookings.loadForMessages(current.id, client);
    await bookings.notifyCustomer(a, 'refund', messages.depositRefunded(a, reason), `refund:${a.id}`, client);
  });
});

module.exports = router;