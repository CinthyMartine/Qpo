// Qpo · Resultado de los pagos de abonos (docs/api.md, sección 7)
// Hoy lo llama la pasarela SIMULADA (/dev/pasarela.html). Cuando se integre Mercado Pago,
// su webhook llamará a esta misma función: el resto de Qpo no cambia.
const db = require('../db/pool');
const bookings = require('./bookings');
const messages = require('./messages');
const { HttpError } = require('../utils/http-error');
const mercadopago = require('./mercadopago');

const RESULTS = ['approved', 'rejected', 'pending'];
const LATE_PAYMENT_REASON = 'El pago llegó cuando la reserva ya había vencido.';

/**
 * Aplica el resultado de un pago a una reserva. Es idempotente: si llega dos veces
 * el mismo resultado (los webhooks a veces se repiten), la segunda vez no hace nada.
 *   approved: pending_payment → awaiting (se guardan paidAt y confirmDeadline, y se avisa)
 *   rejected: pending_payment → expired (la hora se libera)
 *   pending:  no cambia nada
 * Si se aprueba un pago de una reserva que ya venció, el abono se devuelve.
 */
async function applyPaymentResult(reference, result, { paymentId = null } = {}) {
  if (!RESULTS.includes(result)) throw new HttpError(400, 'VALIDATION', 'Resultado de pago no válido.');

  return db.transaction(async (client) => {
    await bookings.expireUnpaid(client); // si ya pasaron los 10 minutos, primero vence

    // FOR UPDATE: si llegan dos avisos de pago a la vez, se procesan de a uno
    const { rows } = await client.query(
      `SELECT a.id, a.status, (a.policy_snapshot ->> 'confirmHours')::int AS confirm_hours,
              d.payment_status
       FROM appointments a
       JOIN deposits d ON d.appointment_id = a.id
       WHERE a.reference = $1
       FOR UPDATE OF a, d`,
      [reference]
    );
    const row = rows[0];
    if (!row) throw new HttpError(404, 'NOT_FOUND', 'No encontramos esa reserva.');

    // Ya se procesó un resultado final: no se repite nada
    if (result === 'pending' || row.payment_status !== 'pending') return { status: row.status };

    if (row.status === 'pending_payment' && result === 'approved') {
      await client.query(
        `UPDATE appointments
         SET status = 'awaiting', paid_at = now(), confirm_deadline = now() + make_interval(hours => $2)
         WHERE id = $1`,
        [row.id, row.confirm_hours]
      );
      await client.query(
        "UPDATE deposits SET payment_status = 'approved', mp_payment_id = $2 WHERE appointment_id = $1",
        [row.id, paymentId]
      );
      await bookings.notifyNewBooking(row.id, client);
      return { status: 'awaiting' };
    }

    if (row.status === 'pending_payment' && result === 'rejected') {
      await client.query("UPDATE appointments SET status = 'expired' WHERE id = $1", [row.id]);
      await client.query(
        "UPDATE deposits SET payment_status = 'rejected', status = 'expired' WHERE appointment_id = $1",
        [row.id]
      );
      return { status: 'expired' };
    }

    if (result === 'approved') {
      // Pagó tarde: la reserva ya no está activa, así que se devuelve el abono
      await client.query(
        `UPDATE deposits
         SET payment_status = 'approved', mp_payment_id = $2,
             status = 'refunded', refunded_at = now(), refund_reason = $3
         WHERE appointment_id = $1`,
        [row.id, paymentId, LATE_PAYMENT_REASON]
      );
      const a = await bookings.loadForMessages(row.id, client);
            await bookings.notifyCustomer(a, 'refund', messages.depositRefunded(a, LATE_PAYMENT_REASON),
        `refund:${a.id}`, client);
      return { status: row.status, refunded: true };
    }

    // Rechazo de una reserva que ya no esperaba pago: solo se anota
    await client.query("UPDATE deposits SET payment_status = 'rejected' WHERE appointment_id = $1", [row.id]);
    return { status: row.status };
  });
}

/* =========================================================
   "Qpo pregunta": consultar en Mercado Pago si se pagó
   ========================================================= */
// Mercado Pago no puede avisarle a localhost (webhook), así que Qpo le pregunta:
//   - cuando el cliente vuelve a pago.html (checkPayment)
//   - cada minuto, por si el cliente cerró la pestaña (checkPendingPayments)

// Revisa una reserva. Si Mercado Pago dice que se pagó, aplica el resultado como siempre.
async function checkPayment(reference) {
  if (!mercadopago.enabled()) return;
  const { rows } = await db.query(
    `SELECT d.mp_preference_id AS order_id
     FROM appointments a JOIN deposits d ON d.appointment_id = a.id
     WHERE a.reference = $1 AND d.payment_status = 'pending' AND d.mp_preference_id IS NOT NULL`,
    [reference]
  );
  if (!rows[0]) return; // no usa Mercado Pago o ya tiene un resultado final

  const result = await mercadopago.getPaymentResult(rows[0].order_id);
  if (result === 'approved') await applyPaymentResult(reference, 'approved');
}

// Revisa todos los abonos esperando pago de los últimos 2 días (tarea de cada minuto).
// Incluye reservas ya vencidas: si pagaron tarde, applyPaymentResult devuelve el abono.
async function checkPendingPayments() {
  if (!mercadopago.enabled()) return 0;
  const { rows } = await db.query(
    `SELECT a.reference
     FROM appointments a JOIN deposits d ON d.appointment_id = a.id
     WHERE d.payment_status = 'pending' AND d.mp_preference_id IS NOT NULL
       AND d.created_at > now() - interval '2 days'`
  );
  for (const { reference } of rows) {
    try {
      await checkPayment(reference);
    } catch (error) {
      console.error(`[mercadopago] No se pudo revisar el pago de ${reference}: ${error.message}`);
    }
  }
  return rows.length;
}

/* =========================================================
   Devoluciones reales en Mercado Pago
   ========================================================= */
// En Qpo, el abono se marca como devuelto (deposits.status = 'refunded') en varios lugares:
// al rechazar una reserva, si no se confirma a tiempo, si se paga tarde, al cancelar el profesional
// o al devolverlo desde el panel. Esta tarea (cada minuto) hace la devolución DE VERDAD en
// Mercado Pago para todos esos casos, y anota cuándo se hizo en mp_refunded_at.
// Si Mercado Pago falla, se vuelve a intentar en el minuto siguiente.
let refunding = false; // evita devolver dos veces si dos tareas se cruzan
async function processRefunds() {
  if (refunding || !mercadopago.enabled()) return 0;
  refunding = true;
  try {
    const { rows } = await db.query(
      `SELECT d.appointment_id, d.mp_preference_id AS order_id, a.reference
       FROM deposits d JOIN appointments a ON a.id = d.appointment_id
       WHERE d.status = 'refunded' AND d.payment_status = 'approved'
         AND d.mp_preference_id IS NOT NULL AND d.mp_refunded_at IS NULL
         AND d.refunded_at > now() - interval '30 days'
       ORDER BY d.refunded_at LIMIT 20`
    );
    for (const row of rows) {
      try {
        await mercadopago.refundOrder(row.order_id);
        await db.query('UPDATE deposits SET mp_refunded_at = now() WHERE appointment_id = $1',
          [row.appointment_id]);
        console.log(`[mercadopago] Abono devuelto en Mercado Pago: ${row.reference}`);
      } catch (error) {
        console.error(`[mercadopago] No se pudo devolver el abono de ${row.reference}: ${error.message}`);
      }
    }
    return rows.length;
  } finally {
    refunding = false;
  }
}

module.exports = { applyPaymentResult, checkPayment, checkPendingPayments, processRefunds };