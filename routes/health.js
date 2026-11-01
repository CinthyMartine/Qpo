// Rutas para comprobar que el servidor y la base de datos están funcionando
const express = require('express');
const db = require('../db/pool');
const { toCamel } = require('../utils/case');

const router = express.Router();

// GET /api/salud → el servidor responde
router.get('/salud', (req, res) => {
  res.json({ ok: true, app: 'Qupo' });
});

// GET /api/salud/db → el servidor alcanza la base y el esquema está cargado
router.get('/salud/db', async (req, res) => {
  let info;
  try {
    info = await db.checkConnection();
  } catch (error) {
    console.error('No se pudo conectar con la base de datos:', error.message);
    return res.status(503).json({
      ok: false,
      error: { code: 'DB_UNAVAILABLE', message: 'No se pudo conectar con la base de datos.' },
    });
  }

  if (!info.has_schema) {
    return res.status(503).json({
      ok: false,
      error: { code: 'DB_NOT_READY', message: 'La base existe, pero no tiene tablas. Ejecuta db/schema.sql.' },
    });
  }

  const { rows } = await db.query('SELECT count(*)::int AS professionals FROM professionals');
  res.json({ ok: true, ...toCamel(info), professionals: rows[0].professionals });
});

module.exports = router;