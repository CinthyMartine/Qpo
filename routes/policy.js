// Qpo · Política de reserva (docs/api.md, secciones 2, 4.1 y 4.3)
const express = require('express');
const db = require('../db/pool');
const requireAuth = require('../middleware/requireAuth');
const notifications = require('../services/notifications');
const { HttpError } = require('../utils/http-error');
const { readImage, saveImage, deleteImage } = require('../utils/images');
const { text, isOneOf, isHttpsUrl, check } = require('../middleware/validate');

const router = express.Router();
router.use(requireAuth);

const IMAGE_FOLDER = 'followup';
const RESCHEDULE_DAYS = [7, 14, 30];
const RESCHEDULE_FROM = ['any', 'before', 'after'];
const RESCHEDULE_BEFORE_DAYS = [1, 2, 3, 4, 5, 7];
const CANCEL_LIMIT_HOURS = [12, 24, 48, 72];
const CONFIRM_HOURS = [1, 2, 3, 6, 12, 24];
const REMINDER_HOURS = [1, 2, 3, 6, 12, 24, 48, 72, 168];
const FOLLOWUP_DELAYS = [2, 6, 24, 48];

// Dirección pública de la imagen de seguimiento (la sirve routes/files.js)
function followupImageUrl(name) {
  return name ? `/api/files/followup/${name}` : null;
}

// Fila de la tabla policies → objeto policy de la API
function toPolicy(row) {
  return {
    requiresDeposit: row.requires_deposit,
    deposit: row.deposit_amount,
    reschedules: row.reschedules,
    rescheduleDays: row.reschedule_days,
    rescheduleFrom: row.reschedule_from,
    rescheduleBeforeDays: row.reschedule_before_days,
    cancelLimitHours: row.cancel_limit_hours,
    confirmHours: row.confirm_hours,
    reminders: row.reminders,
    address: row.address,
    instructions: row.instructions,
    formGuide: row.form_guide,
    followup: {
      enabled: row.followup_enabled,
      text: row.followup_text,
      delay: row.followup_delay_hours,
      reviewUrl: row.followup_review_url,
      rebook: row.followup_rebook,
      imageUrl: followupImageUrl(row.followup_image_path),
    },
  };
}

async function findPolicy(professionalId) {
  const { rows } = await db.query('SELECT * FROM policies WHERE professional_id = $1', [professionalId]);
  return rows[0] || null;
}

// Revisa la política que llega del formulario y la devuelve limpia, o lanza 400 VALIDATION.
// Los nombres de fields son los de los campos del formulario (politica.html).
function validatePolicy(body) {
  const input = body || {};
  const followup = input.followup || {};
  const fields = {};

  const requiresDeposit = input.requiresDeposit === true;
  const deposit = requiresDeposit ? input.deposit : null;
  if (requiresDeposit && !(Number.isInteger(deposit) && deposit >= 1000 && deposit <= 500000)) {
    fields.deposit = 'El abono debe estar entre $1.000 y $500.000.';
  }

  const { reschedules } = input;
  if (!(Number.isInteger(reschedules) && reschedules >= 0 && reschedules <= 3)) {
    fields.reschedules = 'Elige cuántos reagendamientos permites.';
  }
  const rescheduleDays = isOneOf(input.rescheduleDays, RESCHEDULE_DAYS) ? input.rescheduleDays : null;
  if (reschedules > 0 && rescheduleDays === null) fields.rescheduleDays = 'Elige el plazo para reagendar.';

  // Desde cuándo puede ser la nueva hora (si no llega, se usa "desde mañana", como antes)
  const rescheduleFrom = input.rescheduleFrom === undefined ? 'any' : input.rescheduleFrom;
  if (!RESCHEDULE_FROM.includes(rescheduleFrom)) fields.rescheduleFrom = 'Elige desde cuándo puede ser la nueva hora.';
  const rescheduleBeforeDays = rescheduleFrom === 'before' && isOneOf(input.rescheduleBeforeDays, RESCHEDULE_BEFORE_DAYS)
    ? input.rescheduleBeforeDays : null;
  if (rescheduleFrom === 'before' && rescheduleBeforeDays === null) {
    fields.rescheduleBeforeDays = 'Elige cuántos días antes de la cita puede ser la nueva hora.';
  }

  if (!isOneOf(input.cancelLimitHours, CANCEL_LIMIT_HOURS)) {
    fields.cancelLimitHours = 'Elige hasta cuándo pueden cancelar o reagendar.';
  }
  if (!isOneOf(input.confirmHours, CONFIRM_HOURS)) {
    fields.confirmHours = 'Elige tu plazo de confirmación (máximo 24 horas).';
  }

  const reminders = Array.isArray(input.reminders) ? input.reminders : [];
  if (reminders.length < 1 || reminders.length > 3 || !reminders.every((h) => isOneOf(h, REMINDER_HOURS))) {
    fields.reminders = 'Elige entre 1 y 3 recordatorios.';
  } else if (new Set(reminders).size !== reminders.length) {
    fields.reminders = 'Hay dos recordatorios iguales. Cambia uno o quítalo.';
  }

  const address = text(input.address);
  if (address.length < 5 || address.length > 200) fields.address = 'Escribe la dirección donde atiendes.';
  const instructions = text(input.instructions);
  const formGuide = text(input.formGuide);
  if (instructions.length > 1000) fields.instructions = 'Usa como máximo 1.000 caracteres.';
  if (formGuide.length > 500) fields.formGuide = 'Usa como máximo 500 caracteres.';

  const followupEnabled = followup.enabled === true;
  const followupText = text(followup.text);
  const followupDelay = isOneOf(followup.delay, FOLLOWUP_DELAYS) ? followup.delay : null;
  const reviewUrl = text(followup.reviewUrl);
  if (followupEnabled) {
    if (followupText.length < 10) fields.followupText = 'Escribe el mensaje que recibirá tu cliente.';
    if (followupDelay === null) fields.followupDelay = 'Elige cuándo se envía el mensaje.';
  }
  if (followupText.length > 1000) fields.followupText = 'Usa como máximo 1.000 caracteres.';
  if (reviewUrl && !isHttpsUrl(reviewUrl)) fields.reviewUrl = 'Escribe un enlace completo que empiece con https://';

  check(fields);

  return {
    requiresDeposit, deposit, reschedules, rescheduleDays, rescheduleFrom, rescheduleBeforeDays,
    cancelLimitHours: input.cancelLimitHours, confirmHours: input.confirmHours,
    reminders: [...reminders].sort((a, b) => b - a), // del más lejano al más cercano
    address, instructions, formGuide,
    followup: { enabled: followupEnabled, text: followupText, delay: followupDelay, reviewUrl, rebook: followup.rebook === true },
  };
}

/* ---------- GET /api/policy ---------- */
router.get('/', async (req, res) => {
  const row = await findPolicy(req.professionalId);
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Aún no defines tu política.');
  res.json({ policy: toPolicy(row) });
});

/* ---------- PUT /api/policy ---------- */
// Crea o reemplaza la política. La imagen de seguimiento NO se toca: tiene su propia ruta.
router.put('/', async (req, res) => {
  const p = validatePolicy(req.body);

  const { rows } = await db.query(
    `INSERT INTO policies (
       professional_id, requires_deposit, deposit_amount, reschedules, reschedule_days,
       cancel_limit_hours, confirm_hours, reminders, address, instructions, form_guide,
       followup_enabled, followup_text, followup_delay_hours, followup_review_url, followup_rebook,
       reschedule_from, reschedule_before_days)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
     ON CONFLICT (professional_id) DO UPDATE SET
       requires_deposit = EXCLUDED.requires_deposit, deposit_amount = EXCLUDED.deposit_amount,
       reschedules = EXCLUDED.reschedules, reschedule_days = EXCLUDED.reschedule_days,
       cancel_limit_hours = EXCLUDED.cancel_limit_hours, confirm_hours = EXCLUDED.confirm_hours,
       reminders = EXCLUDED.reminders, address = EXCLUDED.address,
       instructions = EXCLUDED.instructions, form_guide = EXCLUDED.form_guide,
       followup_enabled = EXCLUDED.followup_enabled, followup_text = EXCLUDED.followup_text,
       followup_delay_hours = EXCLUDED.followup_delay_hours,
       followup_review_url = EXCLUDED.followup_review_url, followup_rebook = EXCLUDED.followup_rebook,
       reschedule_from = EXCLUDED.reschedule_from, reschedule_before_days = EXCLUDED.reschedule_before_days
     RETURNING *`,
    [req.professionalId, p.requiresDeposit, p.deposit, p.reschedules, p.rescheduleDays,
      p.cancelLimitHours, p.confirmHours, p.reminders, p.address, p.instructions, p.formGuide,
      p.followup.enabled, p.followup.text, p.followup.delay, p.followup.reviewUrl, p.followup.rebook,
      p.rescheduleFrom, p.rescheduleBeforeDays]
  );

  const { rows: pro } = await db.query('SELECT slug FROM professionals WHERE id = $1', [req.professionalId]);
  res.json({
    policy: toPolicy(rows[0]),
    published: true, // guardar la política publica el enlace de reservas
    publicUrl: notifications.appUrl(`/${pro[0].slug}`),
  });
});

/* ---------- POST /api/policy/followup-image ---------- */
router.post(
  '/followup-image',
  readImage({ field: 'image', formField: 'followupImage', maxBytes: 2 * 1024 * 1024 }),
  async (req, res) => {
    const row = await findPolicy(req.professionalId);
    if (!row) throw new HttpError(404, 'NOT_FOUND', 'Guarda tu política antes de subir la imagen.');

    const name = await saveImage(IMAGE_FOLDER, req.image);
    await db.query('UPDATE policies SET followup_image_path = $1 WHERE professional_id = $2', [name, req.professionalId]);
    await deleteImage(IMAGE_FOLDER, row.followup_image_path); // la anterior ya no se usa

    res.json({ followupImageUrl: followupImageUrl(name) });
  }
);

/* ---------- DELETE /api/policy/followup-image ---------- */
router.delete('/followup-image', async (req, res) => {
  const row = await findPolicy(req.professionalId);
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Aún no defines tu política.');

  await db.query('UPDATE policies SET followup_image_path = NULL WHERE professional_id = $1', [req.professionalId]);
  await deleteImage(IMAGE_FOLDER, row.followup_image_path);
  res.status(204).end();
});

module.exports = router;