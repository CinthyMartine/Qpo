// Qpo · Eliminar los datos personales de un cliente (Ley 21.719)
// Lo usa el equipo de Qpo cuando un cliente lo pide a privacidad.qpo@gmail.com.
//
//   npm run eliminar-datos -- 12.345.678-5      (por RUT)
//   npm run eliminar-datos -- +56912345678      (por WhatsApp, si reservó sin RUT)
//
// Borra nombre, RUT, WhatsApp, correo, Instagram, detalle e imagen de TODAS las citas
// del cliente, con cualquier profesional, y el texto de sus avisos. Las citas quedan como
// "Cliente eliminado", así las estadísticas de cada profesional no cambian.
// Si el cliente tiene una cita vigente o sin cerrar, no borra nada.
require('dotenv').config({ quiet: true });
const readline = require('node:readline/promises');
const { normalizeRut, normalizeWhatsapp } = require('../middleware/validate');

const ERASED_NAME = 'Cliente eliminado';
const ERASED_DETAIL = 'Detalle eliminado a solicitud del cliente.';
const ERASED_BODY = 'Contenido eliminado a solicitud del cliente (Ley 21.719).';

// Citas que todavía pueden cambiar: hay que cancelarlas o cerrarlas antes de borrar
const OPEN_STATUSES = ['pending_payment', 'awaiting', 'confirmed', 'attended'];
// Avisos que recibió el profesional: su correo no es un dato del cliente
const PROFESSIONAL_TYPES = ['new_booking', 'close_reminder'];

const STATUS_TEXT = {
  pending_payment: 'esperando el pago', expired: 'vencida', awaiting: 'por confirmar',
  confirmed: 'confirmada', attended: 'asistencia confirmada', done: 'realizada',
  no_show: 'no asistió', cancelled_client: 'cancelada por el cliente',
  cancelled_pro: 'cancelada por el profesional', rejected: 'rechazada',
};

/**
 * Acepta un RUT o un WhatsApp en cualquier formato.
 * Devuelve la columna donde buscar y el valor normalizado, o null si no es ninguno.
 * Si tiene guion, punto o K, se lee primero como RUT.
 */
function parseIdentifier(input) {
  const value = String(input || '').trim();
  const asRut = () => {
    const rut = normalizeRut(value);
    return rut ? { column: 'customer_rut', value: rut, label: `RUT ${rut}` } : null;
  };
  const asWhatsapp = () => {
    const whatsapp = normalizeWhatsapp(value);
    return whatsapp ? { column: 'customer_whatsapp', value: whatsapp, label: `WhatsApp ${whatsapp}` } : null;
  };
  return /[-.kK]/.test(value) ? asRut() || asWhatsapp() : asWhatsapp() || asRut();
}

const dateText = (date) => date.toLocaleString('es-CL', {
  timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'short',
});

async function askConfirmation() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('\nEscribe SI para borrar sus datos (no se puede deshacer): ');
  rl.close();
  return answer.trim().toUpperCase() === 'SI';
}

async function main() {
  const input = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
  const id = parseIdentifier(input);
  if (!id) {
    console.error('Indica el RUT o el WhatsApp del cliente. Ejemplo: npm run eliminar-datos -- 12.345.678-5');
    process.exitCode = 1;
    return;
  }

  // Se cargan aquí para que las pruebas puedan usar parseIdentifier sin base de datos
  const db = require('../db/pool');
  const { deleteImage } = require('../utils/images');

  try {
    // id.column viene de parseIdentifier (solo customer_rut o customer_whatsapp), nunca del usuario
    const { rows } = await db.query(
      `SELECT a.id, a.status, a.starts_at, a.reference_image_path, p.business_name
       FROM appointments a
       JOIN professionals p ON p.id = a.professional_id
       WHERE a.${id.column} = $1 AND NOT a.personal_data_erased
       ORDER BY a.starts_at`,
      [id.value]
    );

    if (rows.length === 0) {
      console.log(`No hay citas con datos de ${id.label}. Puede que ya se hayan eliminado.`);
      return;
    }

    console.log(`\nCitas de ${id.label}:`);
    rows.forEach((row) => {
      console.log(`  - ${dateText(row.starts_at)} · ${row.business_name} · ${STATUS_TEXT[row.status] || row.status}`);
    });

    const open = rows.filter((row) => OPEN_STATUSES.includes(row.status));
    if (open.length > 0) {
      console.log(`\nNo se borró nada: tiene ${open.length} cita(s) vigente(s) o sin cerrar.`);
      console.log('El profesional debe cancelarla(s) o cerrarla(s) primero; luego vuelve a ejecutar este comando.');
      process.exitCode = 1;
      return;
    }

    if (!(await askConfirmation())) {
      console.log('Cancelado: no se borró nada.');
      return;
    }

    const ids = rows.map((row) => row.id);
    await db.transaction(async (client) => {
      // 1. Las citas quedan como "Cliente eliminado"
      await client.query(
        `UPDATE appointments
         SET customer_full_name = $2, customer_rut = NULL, customer_whatsapp = NULL,
             customer_email = NULL, customer_instagram = '', detail = $3,
             reference_image_path = NULL, personal_data_erased = true
         WHERE id = ANY($1::int[])`,
        [ids, ERASED_NAME, ERASED_DETAIL]
      );

      // 2. Los avisos ya no guardan el texto ni a quién se enviaron; los pendientes no se envían
      await client.query(
        `UPDATE notifications
         SET recipient = CASE WHEN type = ANY($3::text[]) THEN recipient ELSE '(eliminado)' END,
             subject   = CASE WHEN subject IS NULL THEN NULL ELSE 'Contenido eliminado' END,
             body      = $2,
             links     = '[]',
             error     = CASE WHEN status = 'pending' THEN 'Datos del cliente eliminados.' ELSE error END,
             status    = CASE WHEN status = 'pending' THEN 'failed' ELSE status END
         WHERE appointment_id = ANY($1::int[])`,
        [ids, ERASED_BODY, PROFESSIONAL_TYPES]
      );

      // 3. Los enlaces de sus mensajes (Asistiré, Cancelar, Reagendar) dejan de funcionar
      await client.query(
        'UPDATE appointment_links SET used_at = now() WHERE appointment_id = ANY($1::int[]) AND used_at IS NULL',
        [ids]
      );
    });

    // 4. Las imágenes de referencia se borran del disco (después de guardar los cambios)
    for (const row of rows) {
      await deleteImage('references', row.reference_image_path);
    }

    const today = new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago' });
    console.log(`\nListo: se eliminaron los datos personales de ${rows.length} cita(s).`);
    console.log('\nRespuesta sugerida para el cliente:');
    console.log(`  Hola, recibimos tu solicitud y el ${today} eliminamos tus datos personales de Qpo`);
    console.log('  (nombre, RUT, WhatsApp, correo, detalle e imágenes). Saludos, equipo Qpo.');
  } finally {
    await db.pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('No se pudieron eliminar los datos:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { parseIdentifier };
