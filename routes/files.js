// Qupo · Archivos subidos (carpeta uploads/, fuera de public/)
// La imagen de seguimiento va dentro de un mensaje al cliente, así que se puede ver
// sin sesión: su nombre es aleatorio (32 caracteres) y no se puede adivinar.
// Las imágenes de referencia de las citas (paso 17) tendrán su propia ruta con sesión.
const express = require('express');
const path = require('path');
const { UPLOADS_DIR, isImageName } = require('../utils/images');
const { HttpError } = require('../utils/http-error');

const router = express.Router();

// GET /api/files/followup/:name
router.get('/followup/:name', (req, res, next) => {
  const { name } = req.params;
  if (!isImageName(name)) return next(new HttpError(404, 'NOT_FOUND', 'No encontramos esa imagen.'));

  res.sendFile(path.join(UPLOADS_DIR, 'followup', name), {
    headers: { 'X-Content-Type-Options': 'nosniff' },
  }, (error) => {
    if (error) next(new HttpError(404, 'NOT_FOUND', 'No encontramos esa imagen.'));
  });
});

module.exports = router;