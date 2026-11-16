require('dotenv').config({ quiet: true });
const express = require('express');
const session = require('express-session');
const path = require('path');
const db = require('./db/pool');
const PgSessionStore = require('./db/session-store');
const scheduler = require('./services/scheduler');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const healthRoutes = require('./routes/health');
const devRoutes = require('./routes/dev');
const authRoutes = require('./routes/auth');
const accountRoutes = require('./routes/account');
const policyRoutes = require('./routes/policy');
const availabilityRoutes = require('./routes/availability');
const fileRoutes = require('./routes/files');
const publicRoutes = require('./routes/public');
const appointmentRoutes = require('./routes/appointments');
const linkRoutes = require('./routes/links');
const paymentRoutes = require('./routes/payments');

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

if (!process.env.SESSION_SECRET) {
  throw new Error('Falta SESSION_SECRET en el archivo .env (ver .env.example).');
}

app.disable('x-powered-by'); // no anunciar que el servidor usa Express

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

/* ---------- Sesiones (después de los archivos estáticos: las imágenes y el CSS no las necesitan) ---------- */
if (IS_PRODUCTION) app.set('trust proxy', 1); // detrás de un proxy con HTTPS
app.use(session({
  name: 'qpo.sid',
  secret: process.env.SESSION_SECRET,
  store: new PgSessionStore(),
  resave: false,               // no guardar si la sesión no cambió
  saveUninitialized: false,    // no crear sesiones vacías (solo al iniciar sesión)
  rolling: true,               // cada visita renueva el vencimiento
  cookie: {
    httpOnly: true,            // el JavaScript del navegador no puede leerla
    sameSite: 'lax',           // no se envía en formularios de otros sitios
    secure: IS_PRODUCTION,     // en producción, solo por HTTPS
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 días
  },
}));

/* ---------- Rutas de la API ---------- */
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/policy', policyRoutes);
app.use('/api/availability', availabilityRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/links', linkRoutes);
app.use('/api/payments', paymentRoutes);
// Aquí se irán sumando: auth, policy, availability, appointments, public…

/* ---------- Solo en desarrollo: simulador de notificaciones ---------- */
if (!IS_PRODUCTION) {
  app.use('/api/dev', devRoutes);
  app.use('/dev', express.static(path.join(__dirname, 'dev')));
}

/* ---------- Página pública de reservas: qpo.cl/{slug} ---------- */
// Cualquier dirección con forma de enlace (ej. /estudio-ejemplo) entrega reservar.html;
// la página lee el slug de la dirección y pide los datos a /api/public/:slug.
app.get('/:slug', (req, res, next) => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(req.params.slug)) return next();
  res.sendFile(path.join(__dirname, 'public', 'reservar.html'));
});

/* ---------- Errores (siempre al final) ---------- */
app.use('/api', notFound);
app.use(errorHandler);

app.listen(PORT, async (error) => {
  // Si el servidor no pudo arrancar, Express 5 entrega el error aquí
  if (error) {
    if (error.code === 'EADDRINUSE') {
      console.error(`El puerto ${PORT} ya está en uso: probablemente Qpo ya está corriendo en otra terminal.`);
    } else {
      console.error('No se pudo iniciar el servidor:', error.message);
    }
    process.exit(1);
  }

  console.log(`Qpo corriendo en http://localhost:${PORT}`);
  try {
    const info = await db.checkConnection();
    console.log(`Base de datos conectada: ${info.database}${info.has_schema ? '' : ' (sin tablas: ejecuta db/schema.sql)'}`);
    if (info.has_schema) scheduler.start();
  } catch (dbError) {
    console.error(`No se pudo conectar con la base de datos: ${dbError.message}`);
  }
});