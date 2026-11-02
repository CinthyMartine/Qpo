// Qupo · Mi cuenta (docs/api.md, sección 4.6)
// Todas las rutas exigen sesión y solo tocan la cuenta del profesional conectado.
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/pool');
const requireAuth = require('../middleware/requireAuth');
const rateLimit = require('../middleware/rateLimit');
const { HttpError } = require('../utils/http-error');
const { loadAccount } = require('../utils/professional');
const { text, isEmail, isValidPassword, check } = require('../middleware/validate');

const router = express.Router();
router.use(requireAuth); // todas las rutas de este archivo piden sesión

const BCRYPT_ROUNDS = 10;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Probar contraseñas desde una sesión robada también se limita: 10 intentos cada 15 minutos
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  key: (req) => `account:${req.professionalId}`,
  message: 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.',
});

// Cuenta actual, o 401 si ya no existe
async function accountOr401(professionalId) {
  const account = await loadAccount(professionalId);
  if (!account) throw new HttpError(401, 'UNAUTHENTICATED', 'Tu sesión expiró. Vuelve a iniciar sesión.');
  return account;
}

// Revisa la contraseña actual. Responde 400 (no 401) para no cerrar la sesión por un error de tipeo.
async function requireCurrentPassword(professionalId, currentPassword) {
  const { rows } = await db.query('SELECT password_hash FROM professionals WHERE id = $1', [professionalId]);
  const ok = rows[0] && typeof currentPassword === 'string'
    && await bcrypt.compare(currentPassword, rows[0].password_hash);
  if (!ok) {
    throw new HttpError(400, 'VALIDATION', 'Revisa los datos ingresados.', {
      currentPassword: 'La contraseña actual no es correcta.',
    });
  }
}

/* ---------- GET /api/account ---------- */
router.get('/', async (req, res) => {
  res.json(await accountOr401(req.professionalId));
});

/* ---------- PATCH /api/account → nombre del negocio y rubro ---------- */
// El slug NO se cambia: dejarían de funcionar los enlaces que el profesional ya compartió.
router.patch('/', async (req, res) => {
  const businessName = text(req.body?.businessName);
  const service = text(req.body?.service);

  const fields = {};
  if (businessName.length < 2 || businessName.length > 60) {
    fields.businessName = 'Escribe el nombre de tu negocio (entre 2 y 60 caracteres).';
  }
  if (service.length < 3 || service.length > 40) {
    fields.service = 'Escribe tu rubro, por ejemplo "Tatuajes" o "Peluquería".';
  }
  check(fields);

  await db.query('UPDATE professionals SET business_name = $1, service = $2 WHERE id = $3',
    [businessName, service, req.professionalId]);
  res.json(await accountOr401(req.professionalId));
});

/* ---------- PUT /api/account/email ---------- */
router.put('/email', passwordLimiter, async (req, res) => {
  await requireCurrentPassword(req.professionalId, req.body?.currentPassword);

  const email = text(req.body?.email).toLowerCase();
  if (!isEmail(email)) {
    throw new HttpError(400, 'VALIDATION', 'Revisa los datos ingresados.', { email: 'Escribe un correo válido.' });
  }

  try {
    await db.query('UPDATE professionals SET email = $1 WHERE id = $2', [email, req.professionalId]);
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'professionals_email_key') {
      throw new HttpError(409, 'EMAIL_TAKEN', 'Ese correo ya tiene una cuenta.', {
        email: 'Ese correo ya tiene una cuenta.',
      });
    }
    throw error;
  }
  res.json(await accountOr401(req.professionalId));
});

/* ---------- PUT /api/account/password ---------- */
router.put('/password', passwordLimiter, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  await requireCurrentPassword(req.professionalId, currentPassword);

  if (!isValidPassword(newPassword)) {
    throw new HttpError(400, 'VALIDATION', 'Revisa los datos ingresados.', {
      newPassword: 'Usa al menos 8 caracteres, con letras y números.',
    });
  }
  if (newPassword === currentPassword) {
    throw new HttpError(400, 'VALIDATION', 'Revisa los datos ingresados.', {
      newPassword: 'La contraseña nueva debe ser distinta de la actual.',
    });
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await db.transaction(async (client) => {
    await client.query('UPDATE professionals SET password_hash = $1 WHERE id = $2', [passwordHash, req.professionalId]);
    // Se cierran las OTRAS sesiones de la cuenta; la actual sigue abierta
    await client.query(
      "DELETE FROM sessions WHERE (sess ->> 'professionalId')::int = $1 AND sid <> $2",
      [req.professionalId, req.sessionID]
    );
  });
  res.json({ ok: true });
});

/* ---------- Mercado Pago ---------- */
// La conexión real (OAuth) llega en una fase posterior. Mientras tanto, en desarrollo
// se SIMULA: se guarda una cuenta de prueba y se vuelve a cuenta.html?mp=conectado.

// POST /api/account/mercadopago/connect
router.post('/mercadopago/connect', async (req, res) => {
  if (IS_PRODUCTION) {
    throw new HttpError(501, 'NOT_IMPLEMENTED', 'La conexión con Mercado Pago estará disponible pronto.');
  }

  const { rows } = await db.query('SELECT email FROM professionals WHERE id = $1', [req.professionalId]);
  await db.query(
    `INSERT INTO mercadopago_accounts
       (professional_id, mp_user_id, account_email, access_token_encrypted, refresh_token_encrypted, token_expires_at)
     VALUES ($1, 0, $2, 'simulado', 'simulado', now() + interval '180 days')
     ON CONFLICT (professional_id) DO UPDATE
       SET account_email = EXCLUDED.account_email, connected_at = now(),
           token_expires_at = EXCLUDED.token_expires_at`,
    [req.professionalId, rows[0]?.email || null]
  );
  console.log(`[simulador] Mercado Pago conectado (simulado) para el profesional #${req.professionalId}`);
  res.json({ authUrl: '/profesional/cuenta.html?mp=conectado' });
});

// DELETE /api/account/mercadopago
router.delete('/mercadopago', async (req, res) => {
  await db.query('DELETE FROM mercadopago_accounts WHERE professional_id = $1', [req.professionalId]);
  res.json(await accountOr401(req.professionalId));
});

module.exports = router;