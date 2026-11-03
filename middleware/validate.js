// Qpo · Validaciones reutilizables
// Validar SIEMPRE en el servidor: lo que valida el navegador es solo comodidad.
const { HttpError } = require('../utils/http-error');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Enlaces que chocan con rutas del sitio (docs/api.md, sección 3)
const RESERVED_SLUGS = [
  'api', 'admin', 'qupo', 'qpo', 'profesional', 'css', 'js', 'img', 'cita', 'reservar',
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

// El valor es un entero y está en la lista permitida (ej. 12, 24, 48 o 72)
function isOneOf(value, allowed) {
  return Number.isInteger(value) && allowed.includes(value);
}

// Hora "HH:MM" (00:00 a 23:59)
function isTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// "10:30" → 630 minutos desde la medianoche
function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

// Fecha "YYYY-MM-DD" que existe de verdad (rechaza "2026-02-30")
function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Mes "YYYY-MM"
function isMonth(value) {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

// Enlace https válido
function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

// RUT chileno: acepta "12.345.678-5", "12345678-5" o "123456785" y devuelve "12345678-5".
// Revisa el dígito verificador (módulo 11). Si no es válido, devuelve null.
function normalizeRut(value) {
  const clean = String(value || '').replace(/[^0-9kK]/g, '').toUpperCase();
  const body = clean.slice(0, -1);
  const digit = clean.slice(-1);
  if (!/^\d{7,8}$/.test(body)) return null;

  let sum = 0;
  let factor = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const rest = 11 - (sum % 11);
  const expected = rest === 11 ? '0' : rest === 10 ? 'K' : String(rest);
  return digit === expected ? `${body}-${digit}` : null;
}

// WhatsApp chileno: acepta "9 1234 5678", "+56 9 1234 5678"... y devuelve "+56912345678", o null
function normalizeWhatsapp(value) {
  const digits = String(value || '').replace(/\D/g, '');
  const local = digits.startsWith('56') ? digits.slice(2) : digits;
  return /^9\d{8}$/.test(local) ? `+56${local}` : null;
}

// Si hay errores, corta la petición con 400 VALIDATION y un mensaje por campo
function check(fields) {
  if (Object.keys(fields).length > 0) {
    throw new HttpError(400, 'VALIDATION', 'Revisa los datos ingresados.', fields);
  }
}

module.exports = {
  text, isEmail, isValidPassword, isValidSlug, isReservedSlug,
  isOneOf, isTime, toMinutes, isDate, isMonth, isHttpsUrl, normalizeRut, normalizeWhatsapp, check,
};