// Qupo · Validaciones reutilizables
// Validar SIEMPRE en el servidor: lo que valida el navegador es solo comodidad.
const { HttpError } = require('../utils/http-error');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Enlaces que chocan con rutas del sitio (docs/api.md, sección 3)
const RESERVED_SLUGS = [
  'api', 'admin', 'qupo', 'profesional', 'css', 'js', 'img', 'cita', 'reservar',
  'pago', 'index', 'design-system', 'dev', 'uploads',
];

// Texto limpio: si no es texto, devuelve '' (así nunca falla un .trim())
function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isEmail(value) {
  return value.length <= 254 && EMAIL_PATTERN.test(value);
}

// Mínimo 8 caracteres, con letras y números. Máximo 72: bcrypt ignora lo que sigue.
function isValidPassword(value) {
  return typeof value === 'string'
    && value.length >= 8 && value.length <= 72
    && /[A-Za-z]/.test(value) && /\d/.test(value);
}

function isValidSlug(value) {
  return value.length >= 3 && value.length <= 40 && SLUG_PATTERN.test(value);
}

function isReservedSlug(value) {
  return RESERVED_SLUGS.includes(value);
}

// Si hay errores, corta la petición con 400 VALIDATION y un mensaje por campo
function check(fields) {
  if (Object.keys(fields).length > 0) {
    throw new HttpError(400, 'VALIDATION', 'Revisa los datos ingresados.', fields);
  }
}

module.exports = { text, isEmail, isValidPassword, isValidSlug, isReservedSlug, check };