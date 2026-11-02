const { HttpError } = require('../utils/http-error');

// Rutas /api que no existen: 404 en JSON (y no la página HTML de Express)
function notFound(req, res, next) {
  next(new HttpError(404, 'NOT_FOUND', 'No encontramos lo que buscas.'));
}

// Errores de PostgreSQL que significan lo mismo en toda la app
const PG_ERRORS = {
  // Restricción appointments_no_overlap: dos citas en la misma hora
  '23P01': new HttpError(409, 'SLOT_TAKEN', 'Esa hora ya fue tomada. Elige otra.'),
};

// Manejador común: toda respuesta de error sale con la misma forma.
// Express lo reconoce como manejador de errores porque recibe 4 parámetros.
function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  let httpError = error;

  if (error.type === 'entity.parse.failed') {
    httpError = new HttpError(400, 'VALIDATION', 'Los datos enviados no tienen un formato válido.');
  } else if (error.type === 'entity.too.large') {
    httpError = new HttpError(413, 'VALIDATION', 'Los datos enviados son demasiado grandes.');
  } else if (PG_ERRORS[error.code]) {
    httpError = PG_ERRORS[error.code];
  } else if (!(error instanceof HttpError)) {
    // Error no previsto: el detalle va a la terminal, nunca al navegador
    console.error(`Error en ${req.method} ${req.originalUrl}:`, error);
    httpError = new HttpError(500, 'INTERNAL', 'Ocurrió un error inesperado. Inténtalo de nuevo.');
  }

  const body = { error: { code: httpError.code, message: httpError.message } };
  if (httpError.fields) body.error.fields = httpError.fields;
  res.status(httpError.status).json(body);
}

module.exports = { notFound, errorHandler };