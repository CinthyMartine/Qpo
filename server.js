require('dotenv').config({ quiet: true });
const express = require('express');
const path = require('path');
const db = require('./db/pool');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const healthRoutes = require('./routes/health');
const devRoutes = require('./routes/dev');

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

app.disable('x-powered-by'); // no anunciar que el servidor usa Express

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

/* ---------- Rutas de la API ---------- */
app.use('/api', healthRoutes);

// Aquí se irán sumando: auth, policy, availability, appointments, public…

/* ---------- Solo en desarrollo: simulador de notificaciones ---------- */
if (!IS_PRODUCTION) {
  app.use('/api/dev', devRoutes);
  app.use('/dev', express.static(path.join(__dirname, 'dev')));
}

/* ---------- Errores (siempre al final) ---------- */
app.use('/api', notFound);
app.use(errorHandler);

app.listen(PORT, async (error) => {
  // Si el servidor no pudo arrancar, Express 5 entrega el error aquí
  if (error) {
    if (error.code === 'EADDRINUSE') {
      console.error(`El puerto ${PORT} ya está en uso: probablemente Qupo ya está corriendo en otra terminal.`);
    } else {
      console.error('No se pudo iniciar el servidor:', error.message);
    }
    process.exit(1);
  }

  console.log(`Qupo corriendo en http://localhost:${PORT}`);
  try {
    const info = await db.checkConnection();
    console.log(`Base de datos conectada: ${info.database}${info.has_schema ? '' : ' (sin tablas: ejecuta db/schema.sql)'}`);
  } catch (dbError) {
    console.error(`No se pudo conectar con la base de datos: ${dbError.message}`);
  }
});