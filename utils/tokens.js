// Qupo · Tokens para enlaces (recuperar contraseña, enlaces del cliente)
// El token va en el enlace; en la base se guarda SOLO su hash. Así, aunque alguien
// lea la base de datos, no puede usar los enlaces.
const crypto = require('crypto');

// 32 bytes aleatorios en base64url (seguro para poner en una URL)
function createToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Código de reserva que ve el cliente, ej. "QP-M2X9K-4F7A".
// Es aleatorio (no revela el id) y no usa letras que se confunden (0/O, 1/I/L).
const REFERENCE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
function createReference() {
  const pick = (length) => Array.from({ length }, () => REFERENCE_ALPHABET[crypto.randomInt(REFERENCE_ALPHABET.length)]).join('');
  return `QP-${pick(5)}-${pick(4)}`;
}

module.exports = { createToken, hashToken, createReference };