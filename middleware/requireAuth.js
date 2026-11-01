// Protege las rutas del profesional: si no hay sesión, responde 401.
// Uso: router.get('/policy', requireAuth, async (req, res) => { ... req.professionalId ... })
const { HttpError } = require('../utils/http-error');

function requireAuth(req, res, next) {
  const professionalId = req.session?.professionalId;
  if (!professionalId) {
    return next(new HttpError(401, 'UNAUTHENTICATED', 'Tu sesión expiró. Vuelve a iniciar sesión.'));
  }
  req.professionalId = professionalId;
  next();
}

module.exports = requireAuth;