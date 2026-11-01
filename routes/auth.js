// Qupo · Autenticación del profesional (docs/api.md, sección 3)
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/pool');
const requireAuth = require('../middleware/requireAuth');
const rateLimit = require('../middleware/rateLimit');
const notifications = require('../services/notifications');
const { HttpError } = require('../utils/http-error');
const { createToken, hashToken } = require('../utils/tokens');
const { text, isEmail, isValidPassword, isValidSlug, isReservedSlug, check } = require('../middleware/validate');

const router = express.Router();

const BCRYPT_ROUNDS = 10;
const PASSWORD_RULE = 'Usa al menos 8 caracteres, con letras y números.';
// Hash de una contraseña cualquiera: se compara cuando el correo no existe,
// para que el login tarde lo mismo y no revele qué correos están registrados.
const DUMMY_HASH = bcrypt.hashSync('contraseña-que-nadie-usa-123', BCRYPT_ROUNDS);

/* ---------- Límites de intentos ---------- */
const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

// Login: 5 intentos por correo y por conexión cada 15 minutos (un login correcto los perdona)
const loginLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  max: 5,
  key: (req) => `${req.ip}|${text(req.body?.email).toLowerCase()}`,
  message: 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.',
});

// Pedir enlace de recuperación: 5 por conexión cada hora
const forgotLimiter = rateLimit({
  windowMs: ONE_HOUR,
  max: 5,
  message: 'Ya pediste varios enlaces. Espera una hora antes de pedir otro.',
});

// Usar el enlace: 10 intentos por conexión cada 15 minutos
const resetLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  max: 10,
  message: 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.',
});

// Lo que la API muestra del profesional (nunca el hash de la contraseña)
function toPublic(row) {
  return { id: row.id, businessName: row.business_name, service: row.service, email: row.email, slug: row.slug };
}

// Inicia la sesión. regenerate() crea un id de sesión nuevo al iniciar sesión,
// así nadie puede reutilizar un id que conocía de antes (fijación de sesión).
function startSession(req, professionalId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.professionalId = professionalId;
      req.session.save((saveError) => (saveError ? reject(saveError) : resolve()));
    });
  });
}

/* ---------- POST /api/auth/register ---------- */
router.post('/register', async (req, res) => {
  const body = req.body || {};
  const businessName = text(body.businessName);
  const service = text(body.service);
  const email = text(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const slug = text(body.slug).toLowerCase();

  const fields = {};
  if (businessName.length < 2 || businessName.length > 60) {
    fields.businessName = 'Escribe el nombre de tu negocio (entre 2 y 60 caracteres).';
  }
  if (service.length < 3 || service.length > 40) {
    fields.service = 'Escribe tu rubro, por ejemplo "Tatuajes" o "Peluquería".';
  }
  if (!isEmail(email)) fields.email = 'Escribe un correo válido.';
  if (!isValidPassword(password)) fields.password = PASSWORD_RULE;
  if (!isValidSlug(slug)) fields.slug = 'Usa entre 3 y 40 caracteres: minúsculas, números y guiones.';
  check(fields);

  if (isReservedSlug(slug)) {
    throw new HttpError(409, 'SLUG_TAKEN', 'Ese enlace ya está en uso.', {
      slug: 'Ese enlace ya está en uso. Prueba con otro.',
    });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  let professional;
  try {
    const { rows } = await db.query(
      `INSERT INTO professionals (business_name, service, email, password_hash, slug)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, business_name, service, email, slug`,
      [businessName, service, email, passwordHash, slug]
    );
    professional = rows[0];
  } catch (error) {
    // 23505 = valor repetido en una columna única. La base decide, así no hay carreras.
    if (error.code === '23505' && error.constraint === 'professionals_email_key') {
      throw new HttpError(409, 'EMAIL_TAKEN', 'Ese correo ya tiene una cuenta.', {
        email: 'Ese correo ya tiene una cuenta. Inicia sesión o usa otro.',
      });
    }
    if (error.code === '23505' && error.constraint === 'professionals_slug_key') {
      throw new HttpError(409, 'SLUG_TAKEN', 'Ese enlace ya está en uso.', {
        slug: 'Ese enlace ya está en uso. Prueba con otro.',
      });
    }
    throw error;
  }

  await startSession(req, professional.id);
  res.status(201).json({ professional: toPublic(professional) });
});

/* ---------- POST /api/auth/login ---------- */
router.post('/login', loginLimiter, async (req, res) => {
  const email = text(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const { rows } = await db.query(
    `SELECT id, business_name, service, email, slug, password_hash
     FROM professionals WHERE lower(email) = $1`,
    [email]
  );
  const professional = rows[0];

  // Siempre se compara un hash (real o de relleno) para que la respuesta tarde lo mismo
  const passwordOk = await bcrypt.compare(password, professional ? professional.password_hash : DUMMY_HASH);
  if (!professional || !passwordOk) {
    throw new HttpError(401, 'INVALID_CREDENTIALS',
      'Correo o contraseña incorrectos. Revisa tus datos e inténtalo de nuevo.');
  }
  req.resetRateLimit();
  await startSession(req, professional.id);
  res.json({ professional: toPublic(professional) });
});

/* ---------- POST /api/auth/logout ---------- */
router.post('/logout', (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('qupo.sid');
    res.status(204).end();
  });
});

/* ---------- GET /api/auth/me ---------- */
router.get('/me', requireAuth, async (req, res) => {
  const { rows } = await db.query(
    `SELECT p.id, p.business_name, p.service, p.email, p.slug,
            EXISTS (SELECT 1 FROM policies WHERE professional_id = p.id) AS has_policy,
            EXISTS (
              SELECT 1
              FROM availability_days d
              JOIN availability_months m
                ON m.professional_id = d.professional_id
               AND m.month = date_trunc('month', d.date)::date
               AND m.kind = 'open'
              WHERE d.professional_id = p.id AND d.date >= current_date
            ) AS has_availability
     FROM professionals p
     WHERE p.id = $1`,
    [req.professionalId]
  );

  const professional = rows[0];
  if (!professional) {
    // La cuenta ya no existe: se cierra la sesión
    req.session.destroy(() => {});
    throw new HttpError(401, 'UNAUTHENTICATED', 'Tu sesión expiró. Vuelve a iniciar sesión.');
  }

  res.json({
    professional: toPublic(professional),
    hasPolicy: professional.has_policy,
    hasAvailability: professional.has_availability,
    published: professional.has_policy,
  });
});

/* ---------- POST /api/auth/forgot-password ---------- */
// Responde SIEMPRE lo mismo, exista o no el correo: así no revela qué correos tienen cuenta.
router.post('/forgot-password', forgotLimiter, async (req, res) => {
  const email = text(req.body?.email).toLowerCase();

  if (isEmail(email)) {
    const { rows } = await db.query(
      'SELECT id, business_name, email FROM professionals WHERE lower(email) = $1',
      [email]
    );
    const professional = rows[0];

    if (professional) {
      const { token, hash } = createToken();

      await db.transaction(async (client) => {
        // Los enlaces anteriores que no se usaron dejan de servir
        await client.query(
          'UPDATE password_resets SET used_at = now() WHERE professional_id = $1 AND used_at IS NULL',
          [professional.id]
        );
        await client.query(
          `INSERT INTO password_resets (professional_id, token_hash, expires_at)
           VALUES ($1, $2, now() + interval '1 hour')`,
          [professional.id, hash]
        );
        await notifications.send({
          professionalId: professional.id,
          type: 'password_reset',
          channel: 'email',
          to: professional.email,
          subject: 'Crea una contraseña nueva para Qupo',
          body: `Hola ${professional.business_name}:\n\n`
            + 'Recibimos una solicitud para cambiar la contraseña de tu cuenta en Qupo.\n'
            + 'El enlace sirve una sola vez y vence en 1 hora.\n\n'
            + 'Si no fuiste tú, ignora este correo: tu contraseña no cambia.',
          links: [{
            label: 'Crear contraseña nueva',
            url: notifications.appUrl(`/profesional/restablecer.html?token=${token}`),
          }],
        }, client);
      });
    }
  }

  res.json({ ok: true });
});

/* ---------- POST /api/auth/reset-password ---------- */
router.post('/reset-password', resetLimiter, async (req, res) => {
  const token = text(req.body?.token);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const linkExpired = () => new HttpError(410, 'LINK_EXPIRED', 'Este enlace ya no es válido. Pide uno nuevo.');

  if (!token) throw linkExpired();

  await db.transaction(async (client) => {
    // FOR UPDATE bloquea la fila: si el enlace se usa dos veces al mismo tiempo, solo una gana
    const { rows } = await client.query(
      `SELECT id, professional_id FROM password_resets
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
       FOR UPDATE`,
      [hashToken(token)]
    );
    const reset = rows[0];
    if (!reset) throw linkExpired();

    if (!isValidPassword(password)) {
      throw new HttpError(400, 'VALIDATION', 'Revisa los datos ingresados.', { password: PASSWORD_RULE });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await client.query('UPDATE professionals SET password_hash = $1 WHERE id = $2', [passwordHash, reset.professional_id]);
    await client.query('UPDATE password_resets SET used_at = now() WHERE id = $1', [reset.id]);
    // Por seguridad, se cierran todas las sesiones abiertas de esa cuenta
    await client.query(
      "DELETE FROM sessions WHERE (sess ->> 'professionalId')::int = $1",
      [reset.professional_id]
    );
  });

  res.json({ ok: true });
});

module.exports = router;