// Qpo · Envío real de correos con Nodemailer y Gmail
// Usa GMAIL_USER y GMAIL_APP_PASSWORD del .env. Si faltan, isConfigured() devuelve false
// y notifications.js sigue simulando, así nadie del equipo necesita Gmail para trabajar.
const nodemailer = require('nodemailer');

let transporter = null;

function isConfigured() {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    });
  }
  return transporter;
}

// Evita que un texto escrito por una persona se interprete como HTML
function escapeHtml(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (char) => map[char]);
}

// Versión en texto plano: el mensaje y debajo cada enlace
function buildText(body, links = []) {
  return [body, ...links.map((link) => `${link.label}: ${link.url}`)].join('\n\n');
}

// Versión HTML: el mensaje con saltos de línea y los enlaces como botones
function buildHtml(body, links = []) {
  const text = escapeHtml(body).split('\n').join('<br>');
  const buttons = links
    .map((link) => `<a href="${escapeHtml(link.url)}" style="display:inline-block;margin:4px 8px 4px 0;padding:10px 16px;background:#1f2937;color:#ffffff;text-decoration:none;border-radius:6px;">${escapeHtml(link.label)}</a>`)
    .join('');
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#222;">`
    + `<p>${text}</p>${buttons ? `<p>${buttons}</p>` : ''}</div>`;
}

// Envía el correo y devuelve el id que entrega Gmail
async function sendEmail({ to, subject, body, links = [] }) {
  const info = await getTransporter().sendMail({
    from: `"Qpo" <${process.env.GMAIL_USER}>`,
    to,
    subject,
    text: buildText(body, links),
    html: buildHtml(body, links),
  });
  return info.messageId;
}

module.exports = { isConfigured, sendEmail, buildText, buildHtml };