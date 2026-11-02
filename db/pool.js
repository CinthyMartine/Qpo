// Qupo · Conexión con PostgreSQL
// Un solo "pool" de conexiones para todo el servidor: cada consulta toma una
// conexión libre y la devuelve al terminar. Las rutas lo usan así:
//   const db = require('../db/pool');
//   const { rows } = await db.query('SELECT * FROM professionals WHERE id = $1', [id]);
const { Pool, types } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error('Falta DATABASE_URL en el archivo .env (ver .env.example).');
}

// Las columnas DATE (ej. availability_days.date) llegan como texto "2026-11-05".
// Si no, pg las convierte en Date con la zona del computador y el día puede correrse.
const DATE_OID = 1082;
types.setTypeParser(DATE_OID, (value) => value);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,                        // conexiones abiertas como máximo
  idleTimeoutMillis: 30000,       // cierra las que llevan 30 s sin usarse
  connectionTimeoutMillis: 5000,  // si la base no responde en 5 s, da error
});

// Un error en una conexión inactiva (por ejemplo, si se reinicia PostgreSQL)
// no debe botar el servidor: se registra y el pool abre otra conexión.
pool.on('error', (error) => {
  console.error('Error en una conexión inactiva de PostgreSQL:', error.message);
});

// Ejecuta una consulta. Usa siempre parámetros ($1, $2…), nunca texto pegado.
function query(text, params) {
  return pool.query(text, params);
}

// Ejecuta varias consultas como una sola transacción: o se guardan todas o ninguna.
//   await db.transaction(async (client) => {
//     await client.query('INSERT INTO appointments ...', [...]);
//     await client.query('INSERT INTO deposits ...', [...]);
//   });
async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Comprueba que la base responde y que el esquema está cargado
async function checkConnection() {
  const { rows } = await pool.query(`
    SELECT current_database() AS database,
           now() AS server_time,
           to_regclass('public.professionals') IS NOT NULL AS has_schema
  `);
  return rows[0];
}

module.exports = { pool, query, transaction, checkConnection };