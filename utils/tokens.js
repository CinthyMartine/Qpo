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

module.exports = { createToken, hashToken };