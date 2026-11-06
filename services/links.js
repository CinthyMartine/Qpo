// Qpo · Enlaces únicos del cliente (cita.html?t=...) (docs/api.md, sección 6)
// Cada mensaje al cliente (confirmación, recordatorio, reagendamiento) lleva un enlace NUEVO.
// En la base se guarda solo el hash del token; el token solo viaja dentro del mensaje.
const db = require('../db/pool');
const { createToken } = require('../utils/tokens');
const { appUrl } = require('./notifications');

// Crea un enlace para la cita y devuelve su dirección completa. Vence en la fecha de la cita.
async function createLink(appointmentId, purpose, client = db) {
  const { token, hash } = createToken();
  await client.query(
    `INSERT INTO appointment_links (appointment_id, token_hash, purpose, expires_at)
     SELECT id, $2, $3, starts_at FROM appointments WHERE id = $1`,
    [appointmentId, hash, purpose]
  );
  return appUrl(`/cita.html?t=${token}`);
}

// Cancelar o reagendar "gastan" los enlaces que la cita ya tenía
async function useAllLinks(appointmentId, client = db) {
  await client.query(
    'UPDATE appointment_links SET used_at = now() WHERE appointment_id = $1 AND used_at IS NULL',
    [appointmentId]
  );
}

// ¿Puede reagendar? Le quedan reagendamientos y aún no pasa el límite para cambios
// (la hora de la cita menos cancelLimitHours de la política). docs/especificacion.md, sección 6.7.
function canReschedule(a, now = new Date()) {
  const limitHours = Number(a.policy_snapshot.cancelLimitHours) || 0;
  const changeDeadline = new Date(new Date(a.starts_at).getTime() - limitHours * 3600 * 1000);
  return a.reschedules_left > 0 && now <= changeDeadline;
}

// Botones del cliente: un enlace único por cada opción (docs/especificacion.md, sección 6.7).
// "Reagendar" solo aparece si canReschedule(a) lo permite.
// Devuelve la lista lista para usar en "links" de un mensaje.
async function createActionLinks(a, purpose, client = db) {
  const actions = [
    ['Asistiré', 'asistir'],
    ...(canReschedule(a) ? [['Reagendar', 'reagendar']] : []),
    ['Cancelar', 'cancelar'],
  ];

  const links = [];
  for (const [label, action] of actions) {
    const url = await createLink(a.id, purpose, client); // cada botón con su propio token
    links.push({ label, url: `${url}&accion=${action}` });
  }
  return links;
}

module.exports = { createLink, createActionLinks, canReschedule, useAllLinks };