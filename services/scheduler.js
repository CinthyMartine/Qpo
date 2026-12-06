// Qpo · Tareas automáticas (docs/api.md, sección 7)
// Cada minuto revisa qué hay que hacer y lo hace. No guarda una lista de "tareas por hacer":
// todo se calcula desde los datos (fechas de las citas y avisos ya enviados). Así:
//   - si el servidor se reinicia, no se pierde nada: la próxima revisión lo encuentra;
//   - si una cita se reagenda, sus recordatorios se recalculan solos;
//   - nada se envía dos veces: cada aviso tiene su idempotencyKey.
const cron = require('node-cron');
const db = require('../db/pool');
const bookings = require('./bookings');
const messages = require('./messages');
const payments = require('./payments');
const notifications = require('./notifications');
const { createActionLinks } = require('./links');

const CLOSE_REMINDER_DAYS = 3;   // aviso al profesional si no cierra una cita 3 días después
const FOLLOWUP_MAX_AGE_DAYS = 30; // no enviar seguimientos de citas cerradas hace más de 30 días

/* ---------- 1. Reservas sin pagar y bloqueos vencidos ---------- */
async function releaseExpired() {
  await bookings.expireUnpaid();
  const { rowCount } = await db.query('DELETE FROM slot_holds WHERE expires_at <= now()');
  return rowCount;
}

/* ---------- 2. Confirmación vencida: awaiting → rejected, y se devuelve el abono ---------- */
async function rejectUnconfirmed() {
  const reason = 'El profesional no confirmó la reserva a tiempo.';
  const { rows } = await db.query(
    "SELECT id FROM appointments WHERE status = 'awaiting' AND confirm_deadline < now()");

  for (const { id } of rows) {
    await db.transaction(async (client) => {
      // Se vuelve a revisar dentro de la transacción: el profesional pudo confirmar recién
      const { rowCount } = await client.query(
        `UPDATE appointments SET status = 'rejected', status_reason = $2
         WHERE id = $1 AND status = 'awaiting' AND confirm_deadline < now()`, [id, reason]);
      if (rowCount === 0) return;

      const refund = await client.query(
        `UPDATE deposits SET status = 'refunded', refunded_at = now(), refund_reason = $2
         WHERE appointment_id = $1 AND payment_status = 'approved' AND status = 'active'`, [id, reason]);
      const a = await bookings.loadForMessages(id, client);
      await bookings.notifyCustomer(a, 'rejection',
        messages.appointmentRejected(a, reason, refund.rowCount > 0), `rejection:${id}`, client);
    });
  }
  return rows.length;
}

/* ---------- 3. Recordatorios ---------- */
// Uno por cada valor de "reminders" (horas antes de la cita), cada uno con un enlace nuevo.
// Si varios ya tocaban (por ejemplo, la cita se confirmó tarde), se envía solo el más cercano.
async function sendReminders() {
  const { rows } = await db.query(
    `SELECT a.id, a.starts_at, a.policy_snapshot -> 'reminders' AS reminders,
            a.starts_at - make_interval(hours => (a.policy_snapshot ->> 'cancelLimitHours')::int) AS change_deadline
     FROM appointments a
     WHERE a.status IN ('confirmed', 'attended') AND a.starts_at > now()
       AND a.starts_at - make_interval(hours => (
             SELECT max(h::int) FROM jsonb_array_elements_text(a.policy_snapshot -> 'reminders') AS h)) <= now()`
  );

  let sent = 0;
  for (const row of rows) {
    const due = (row.reminders || []).filter((h) => row.starts_at.getTime() - h * 3600 * 1000 <= Date.now());
    if (due.length === 0) continue;
    const hours = Math.min(...due);
    const dueAt = new Date(row.starts_at.getTime() - hours * 3600 * 1000);
    // La clave incluye la fecha de la cita: si se reagenda, los recordatorios vuelven a salir
    const key = `reminder:${row.id}:${hours}:${row.starts_at.getTime()}`;

    // ¿Ya se envió? ¿O la confirmación/reagendamiento llegó después de este momento?
    // (en ese caso el cliente ya tiene la información fresca y no hace falta)
    const { rows: skip } = await db.query(
      `SELECT 1 FROM notifications
       WHERE appointment_id = $1
         AND (idempotency_key = $2 OR (type IN ('confirmation', 'reschedule') AND created_at >= $3))
       LIMIT 1`,
      [row.id, key, dueAt]
    );
    if (skip[0]) continue;

    await db.transaction(async (client) => {
      const a = await bookings.loadForMessages(row.id, client);
      // Después del límite para cambios, createActionLinks no incluye "Reagendar"
      const actionLinks = await createActionLinks(a, 'reminder', client);
      await bookings.notifyCustomer(a, 'reminder', messages.reminder(a, actionLinks), key, client);
    });
    sent += 1;
  }
  return sent;
}

/* ---------- 4. Mensaje de seguimiento (una sola vez, "delay" horas después de cerrar) ---------- */
async function sendFollowups() {
  const { rows } = await db.query(
    `SELECT a.id, pol.followup_text, pol.followup_review_url, pol.followup_rebook, pol.followup_image_path
     FROM appointments a
     JOIN policies pol ON pol.professional_id = a.professional_id
     WHERE a.status = 'done' AND pol.followup_enabled
       AND NOT a.personal_data_erased                  -- cliente que pidió eliminar sus datos
       AND a.closed_at + make_interval(hours => pol.followup_delay_hours) <= now()
       AND a.closed_at > now() - make_interval(days => $1)
       AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.idempotency_key = 'followup:' || a.id)`,
    [FOLLOWUP_MAX_AGE_DAYS]
  );

  for (const policy of rows) {
    const a = await bookings.loadForMessages(policy.id);
    await bookings.notifyCustomer(a, 'followup', messages.followup(a, policy), `followup:${a.id}`);
  }
  return rows.length;
}

/* ---------- 5. Citas por cerrar: aviso al profesional 3 días después ---------- */
async function sendCloseReminders() {
  const { rows } = await db.query(
    `SELECT a.id FROM appointments a
     WHERE a.status IN ('confirmed', 'attended') AND a.starts_at < now() - make_interval(days => $1)
       AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.idempotency_key = 'close_reminder:' || a.id)`,
    [CLOSE_REMINDER_DAYS]
  );

  for (const { id } of rows) {
    const a = await bookings.loadForMessages(id);
    await bookings.notifyProfessional(a, 'close_reminder', messages.closeReminder(a), `close_reminder:${id}`);
  }
  return rows.length;
}

/**
 * Ejecuta todas las tareas una vez y devuelve cuántas cosas hizo cada una.
 * Si una tarea falla, se anota el error y las demás siguen.
 */
async function runAll() {
    const tasks = {
    releaseExpired, rejectUnconfirmed, sendReminders, sendFollowups, sendCloseReminders,
    deliverEmails: notifications.deliverPending, // correos que quedaron pendientes
    checkPayments: payments.checkPendingPayments, // "Qpo pregunta" a Mercado Pago
    refundPayments: payments.processRefunds,      // devoluciones reales en Mercado Pago
  };
  const summary = {};
  for (const [name, task] of Object.entries(tasks)) {
    try {
      summary[name] = await task();
    } catch (error) {
      console.error(`[scheduler] Falló la tarea ${name}:`, error.message);
      summary[name] = 'error';
    }
  }
  return summary;
}

// Programa runAll cada minuto. noOverlap: si una vuelta tarda, la siguiente espera.
function start() {
  cron.schedule('* * * * *', runAll, { noOverlap: true });
  console.log('Tareas automáticas activas (cada minuto)');
}

module.exports = { start, runAll };