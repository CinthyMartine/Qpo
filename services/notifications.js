// Qupo · Envío de avisos (correo y WhatsApp)
// Por ahora todo es SIMULADO: el aviso se guarda en la tabla notifications
// y se puede ver en http://localhost:3000/dev/notificaciones.html
// Cuando se integre el envío real, solo cambia este archivo.
const db = require('../db/pool');

const CHANNELS = ['email', 'whatsapp'];

// Arma un enlace absoluto a una página de Qupo, ej. appUrl('/cita.html?t=abc')
function appUrl(path) {
  const base = process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`;
  return new URL(path, base).toString();
}

/**
 * Envía (simula) un aviso.
 *   await notifications.send({
 *     professionalId: 1,
 *     appointmentId: 12,               // opcional: null si no es de una cita
 *     type: 'confirmation',            // ver la lista en db/schema.sql
 *     channel: 'email',                // 'email' o 'whatsapp'
 *     to: 'ana@correo.cl',
 *     subject: 'Tu cita está confirmada', // obligatorio en correos
 *     body: 'Hola Ana…',
 *     links: [{ label: 'Ver mi cita', url: appUrl('/cita.html?t=…') }],
 *     idempotencyKey: 'confirmation:12', // opcional: evita enviar dos veces lo mismo
 *   }, client);                        // opcional: dentro de una transacción
 * Devuelve el aviso guardado, o null si ya se había enviado (misma idempotencyKey).
 */
async function send(message, client = db) {
  const {
    professionalId, appointmentId = null, type, channel, to,
    subject = null, body, links = [], idempotencyKey = null,
  } = message;

  if (!CHANNELS.includes(channel)) throw new Error(`Canal de aviso no válido: ${channel}`);
  if (!to || !body) throw new Error('El aviso necesita destinatario (to) y texto (body).');

  const { rows } = await client.query(
    `INSERT INTO notifications
       (professional_id, appointment_id, type, channel, recipient, subject, body, links,
        status, idempotency_key, sent_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'simulated', $9, now())
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING id, type, channel, recipient`,
    [professionalId, appointmentId, type, channel, to, subject, body, JSON.stringify(links), idempotencyKey]
  );

  const saved = rows[0] || null;
  if (saved) {
    console.log(`[simulador] ${saved.channel} → ${saved.recipient} · ${saved.type} (aviso #${saved.id})`);
  }
  return saved;
}

module.exports = { send, appUrl };