// Qpo · Envío de avisos (correo y WhatsApp)
// Cada aviso se guarda PRIMERO en la tabla notifications (así queda el registro) y después se envía:
//   - Correo: de verdad con Nodemailer, si MAIL_USER y MAIL_PASSWORD están en el .env.
//     Sin esos datos, el correo queda "simulado", como antes.
//   - WhatsApp: de verdad con WhatsApp Cloud (Meta), si WHATSAPP_TOKEN y WHATSAPP_PHONE_ID
//     están en el .env (services/whatsapp.js). Sin esos datos, queda "simulado".
// Todos los avisos se pueden revisar en http://localhost:3000/dev/notificaciones.html
const nodemailer = require('nodemailer');
const db = require('../db/pool');
const whatsapp = require('./whatsapp');

const CHANNELS = ['email', 'whatsapp'];

// Arma un enlace absoluto a una página de Qpo, ej. appUrl('/cita.html?t=abc')
function appUrl(path) {
  const base = process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`;
  return new URL(path, base).toString();
}

/* =========================================================
   Correo con Nodemailer
   ========================================================= */
function mailEnabled() {
  return Boolean(process.env.MAIL_USER && process.env.MAIL_PASSWORD);
}

// ¿Este canal se envía de verdad? (tiene sus claves en el .env)
function channelEnabled(channel) {
  return channel === 'email' ? mailEnabled() : whatsapp.isConfigured();
}

// La conexión con el servidor de correo se crea una sola vez y se reutiliza
let transporter = null;
function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.MAIL_PORT) || 465;
    transporter = nodemailer.createTransport({
      host: process.env.MAIL_HOST || 'smtp.gmail.com',
      port,
      secure: port === 465, // 465 usa conexión segura desde el inicio
      auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASSWORD },
    });
  }
  return transporter;
}

// Los textos vienen de la base de datos: se escapan antes de ponerlos en el HTML
function escapeHtml(text) {
  const chars = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(text).replace(/[&<>"']/g, (char) => chars[char]);
}

// Versión HTML del correo: el texto y los botones (Asistiré, Reagendar, Cancelar…)
function toHtml(body, links) {
  const text = escapeHtml(body).replace(/\n/g, '<br>');
  const buttons = links.map((link) => `<a href="${escapeHtml(link.url)}" style="display:inline-block;`
    + 'margin:0 8px 8px 0;padding:12px 22px;border-radius:999px;background:#4338ca;color:#ffffff;'
    + `font-weight:bold;text-decoration:none">${escapeHtml(link.label)}</a>`).join('');
  return '<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1e1b4b;max-width:560px">'
    + `<p>${text}</p>`
    + (buttons ? `<p style="margin-top:24px">${buttons}</p>` : '')
    + '<p style="margin-top:32px;font-size:13px;color:#6b7280">Este mensaje lo envió Qpo.</p></div>';
}

// Versión de solo texto (para programas de correo que no muestran HTML)
function toText(body, links) {
  return [body, ...links.map((link) => `${link.label}: ${link.url}`)].join('\n\n');
}

async function sendEmail(notification) {
  const { recipient, subject, body, links } = notification;
  const info = await getTransporter().sendMail({
    from: `"${process.env.MAIL_FROM_NAME || 'Qpo'}" <${process.env.MAIL_USER}>`,
    to: recipient,
    subject,
    text: toText(body, links),
    html: toHtml(body, links),
  });
  return info.messageId;
}

/* =========================================================
   Guardar un aviso
   ========================================================= */
/**
 * Guarda un aviso y, si es un correo y el correo está configurado, lo deja listo para enviarse.
 *   await notifications.send({
 *     professionalId: 1,
 *     appointmentId: 12,               // opcional: null si no es de una cita
 *     type: 'confirmation',            // ver la lista en db/schema.sql
 *     channel: 'email',                // 'email' o 'whatsapp'
 *     to: 'ana@correo.cl',
 *     subject: 'Tu cita está confirmada', // obligatorio en correos
 *     body: 'Hola Ana…',
 *     links: [{ label: 'Asistiré', url: appUrl('/cita.html?t=…') }],
 *     idempotencyKey: 'confirmation:12', // opcional: evita enviar dos veces lo mismo
 *   }, client);                        // opcional: dentro de una transacción
 * Devuelve el aviso guardado, o null si ya se había guardado (misma idempotencyKey).
 */
async function send(message, client = db) {
  const {
    professionalId, appointmentId = null, type, channel, to,
    subject = null, body, links = [], idempotencyKey = null,
  } = message;

  if (!CHANNELS.includes(channel)) throw new Error(`Canal de aviso no válido: ${channel}`);
  if (!to || !body) throw new Error('El aviso necesita destinatario (to) y texto (body).');

  // pending = se enviará de verdad · simulated = solo queda guardado
  const status = channelEnabled(channel) ? 'pending' : 'simulated';

  const { rows } = await client.query(
    `INSERT INTO notifications
       (professional_id, appointment_id, type, channel, recipient, subject, body, links,
        status, idempotency_key, sent_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING id, type, channel, recipient, status`,
    [professionalId, appointmentId, type, channel, to, subject, body, JSON.stringify(links),
      status, idempotencyKey, status === 'simulated' ? new Date() : null] // sent_at: el simulado "se envía" al guardarlo
  );

  const saved = rows[0] || null;
  if (saved?.status === 'simulated') {
    console.log(`[simulador] ${saved.channel} → ${saved.recipient} · ${saved.type} (aviso #${saved.id})`);
  }
  if (saved?.status === 'pending') deliverSoon();
  return saved;
}

/* =========================================================
   Enviar los correos pendientes
   ========================================================= */
// El correo se envía DESPUÉS de guardarlo. Muchos avisos se guardan dentro de una transacción
// (ej. al confirmar una cita) y solo existen cuando esta termina; por eso se espera 1 segundo.
// Si algo queda pendiente (ej. el servidor se reinició), la tarea de cada minuto lo envía.
let timer = null;
function deliverSoon() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    deliverPending().catch((error) => console.error('[correo] Error al enviar pendientes:', error.message));
  }, 1000);
}

let running = false; // evita enviar el mismo aviso dos veces si dos envíos se cruzan
async function deliverPending() {
  const channels = CHANNELS.filter(channelEnabled); // solo los canales con claves en el .env
  if (running || channels.length === 0) return 0;
  running = true;
  try {
    const { rows } = await db.query(
      `SELECT id, channel, recipient, subject, body, links FROM notifications
       WHERE status = 'pending' AND channel = ANY($1)
       ORDER BY id LIMIT 20`,
      [channels]
    );
    for (const notification of rows) {
      try {
        const providerId = notification.channel === 'email'
          ? await sendEmail(notification)
          : await whatsapp.sendWhatsapp({
            to: notification.recipient, body: notification.body, links: notification.links,
          });
        await db.query(
          "UPDATE notifications SET status = 'sent', sent_at = now(), provider_id = $2, error = NULL WHERE id = $1",
          [notification.id, providerId]
        );
        console.log(`[${notification.channel}] enviado → ${notification.recipient} (aviso #${notification.id})`);
      } catch (error) {
        await db.query(
          "UPDATE notifications SET status = 'failed', error = $2 WHERE id = $1",
          [notification.id, String(error.message).slice(0, 500)]
        );
        console.error(`[${notification.channel}] falló el aviso #${notification.id}: ${error.message}`);
      }
    }
    return rows.length;
  } finally {
    running = false;
  }
}

module.exports = { send, appUrl, deliverPending };