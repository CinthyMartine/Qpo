// Qupo · Sesiones guardadas en PostgreSQL
// express-session necesita un "store": un lugar donde guardar las sesiones.
// El que trae por defecto las guarda en memoria y se borran al reiniciar el servidor,
// así que usamos la tabla sessions.
const session = require('express-session');
const db = require('./pool');

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

class PgSessionStore extends session.Store {
  constructor({ pruneEveryMs = 15 * 60 * 1000 } = {}) {
    super();
    // Cada cierto tiempo borra las sesiones vencidas. unref() evita que este
    // temporizador mantenga vivo el proceso cuando el servidor se detiene.
    this.pruneTimer = setInterval(() => this.prune(), pruneEveryMs);
    this.pruneTimer.unref();
  }

  // Fecha en que vence la sesión (la misma que la cookie)
  static expiresAt(sess) {
    const expires = sess?.cookie?.expires;
    return expires ? new Date(expires) : new Date(Date.now() + ONE_DAY_MS);
  }

  get(sid, callback) {
    db.query('SELECT sess FROM sessions WHERE sid = $1 AND expires_at > now()', [sid])
      .then(({ rows }) => callback(null, rows[0] ? rows[0].sess : null))
      .catch(callback);
  }

  set(sid, sess, callback = () => {}) {
    db.query(
      `INSERT INTO sessions (sid, sess, expires_at) VALUES ($1, $2, $3)
       ON CONFLICT (sid) DO UPDATE SET sess = EXCLUDED.sess, expires_at = EXCLUDED.expires_at`,
      [sid, sess, PgSessionStore.expiresAt(sess)]
    ).then(() => callback(null), callback);
  }

  destroy(sid, callback = () => {}) {
    db.query('DELETE FROM sessions WHERE sid = $1', [sid]).then(() => callback(null), callback);
  }

  // Extiende el vencimiento cuando el usuario sigue usando la app
  touch(sid, sess, callback = () => {}) {
    db.query('UPDATE sessions SET expires_at = $2 WHERE sid = $1', [sid, PgSessionStore.expiresAt(sess)])
      .then(() => callback(null), callback);
  }

  prune() {
    db.query('DELETE FROM sessions WHERE expires_at <= now()')
      .catch((error) => console.error('No se pudieron borrar las sesiones vencidas:', error.message));
  }
}

module.exports = PgSessionStore;