// Qupo · Límite de intentos (docs/api.md, sección 9)
// Cuenta cuántas veces se usa una ruta en una ventana de tiempo. Si se pasa del
// máximo, responde 429 RATE_LIMITED hasta que la ventana termine.
// Los contadores viven en memoria: se reinician si se reinicia el servidor.
const { HttpError } = require('../utils/http-error');

function rateLimit({ windowMs, max, message, key = (req) => req.ip }) {
  const hits = new Map(); // clave → { count, resetAt }

  // Limpia de vez en cuando los contadores vencidos
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [k, entry] of hits) if (entry.resetAt <= now) hits.delete(k);
  }, windowMs);
  cleanup.unref();

  return function limiter(req, res, next) {
    const now = Date.now();
    const k = key(req);
    let entry = hits.get(k);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(k, entry);
    }
    entry.count += 1;

    // La ruta puede "perdonar" los intentos, por ejemplo después de un login correcto
    req.resetRateLimit = () => hits.delete(k);

    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return next(new HttpError(429, 'RATE_LIMITED', message));
    }
    next();
  };
}

module.exports = rateLimit;