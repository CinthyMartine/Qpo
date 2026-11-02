// Qupo · Datos del profesional que entrega la API
const db = require('../db/pool');

// Lo que la API muestra del profesional (nunca el hash de la contraseña)
function toPublic(row) {
  return { id: row.id, businessName: row.business_name, service: row.service, email: row.email, slug: row.slug };
}

// La cuenta completa para "Mi cuenta" (docs/api.md, sección 4.6), o null si no existe
async function loadAccount(professionalId, client = db) {
  const { rows } = await client.query(
    `SELECT p.id, p.business_name, p.service, p.email, p.slug,
            m.professional_id IS NOT NULL AS mp_connected, m.account_email, m.connected_at
     FROM professionals p
     LEFT JOIN mercadopago_accounts m ON m.professional_id = p.id
     WHERE p.id = $1`,
    [professionalId]
  );
  const row = rows[0];
  if (!row) return null;

  return {
    professional: toPublic(row),
    mercadoPago: {
      connected: row.mp_connected,
      accountEmail: row.account_email,
      connectedAt: row.connected_at,
    },
  };
}

module.exports = { toPublic, loadAccount };