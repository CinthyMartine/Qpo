// Error con la forma que espera el frontend: { error: { code, message, fields } }
// Uso en una ruta:
//   throw new HttpError(404, 'NOT_FOUND', 'No encontramos esa cita.');
//   throw new HttpError(400, 'VALIDATION', 'Revisa los datos.', { email: 'Escribe un correo válido.' });
class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

module.exports = { HttpError };