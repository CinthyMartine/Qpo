// Qupo · Enlaces únicos del cliente (cita.html?t=...) (docs/api.md, sección 6)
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

module.exports = { createLink, useAllLinks };