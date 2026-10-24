// Qupo · API simulada
// Imita las respuestas de docs/api.md mientras no existe el backend.
// Guarda los datos en el navegador (localStorage) para que se mantengan al cambiar de página.
// Cuando el backend esté listo, este archivo deja de usarse (USE_MOCK = false en api.js).
//
// Para borrar los datos de prueba, escribe en la consola del navegador:
//   localStorage.removeItem('qupo-mock')

const STORAGE_KEY = 'qupo-mock';
const DELAY_MS = 600; // espera simulada de cada respuesta

// Palabras que chocan con rutas del sitio (docs/api.md, sección 3)
const RESERVED_SLUGS = ['api', 'admin', 'qupo', 'profesional', 'css', 'js', 'img', 'cita', 'reservar', 'index', 'design-system'];

/* ---------- Datos iniciales ---------- */
// Cuenta de prueba: demo@qupo.cl / demo1234
// OJO: la contraseña se guarda tal cual SOLO porque es una simulación.
// El servidor real la guardará con bcrypt.
function initialData() {
  return {
    nextId: 2,
    sessionId: null,
    professionals: [
      {
        id: 1,
        businessName: 'Estudio de ejemplo',
        service: 'Tatuaje',
        email: 'demo@qupo.cl',
        password: 'demo1234',
        slug: 'estudio-ejemplo',
        policy: null,
        availability: null,
      },
    ],
  };
}

/* ---------- Almacenamiento ---------- */
let memory = null;

function load() {
  if (memory) return memory;
  try {
    memory = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    memory = null;
  }
  if (!memory) memory = initialData();
  return memory;
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // Sin almacenamiento disponible: los datos quedan solo en memoria
  }
}

/* ---------- Utilidades ---------- */
const wait = () => new Promise((resolve) => setTimeout(resolve, DELAY_MS));

// Lanza un error con la misma forma que usará el servidor
function fail(status, code, message, fields) {
  throw { status, error: { code, message, ...(fields ? { fields } : {}) } };
}

// Lo que se puede mostrar del profesional (nunca la contraseña)
function toPublic({ id, businessName, service, email, slug }) {
  return { id, businessName, service, email, slug };
}

// Profesional con sesión iniciada, o error 401
export function currentProfessional() {
  const data = load();
  const professional = data.professionals.find((item) => item.id === data.sessionId);
  if (!professional) fail(401, 'UNAUTHENTICATED', 'Tu sesión expiró. Vuelve a iniciar sesión.');
  return professional;
}

/* =========================================================
   Autenticación (docs/api.md, sección 3)
   ========================================================= */
export async function register({ businessName, email, password, slug }) {
  await wait();
  const data = load();
  const cleanEmail = String(email).trim().toLowerCase();

  if (data.professionals.some((item) => item.email === cleanEmail)) {
    fail(409, 'EMAIL_TAKEN', 'Ese correo ya tiene una cuenta.', {
      email: 'Ese correo ya tiene una cuenta. Inicia sesión o usa otro.',
    });
  }
  if (RESERVED_SLUGS.includes(slug) || data.professionals.some((item) => item.slug === slug)) {
    fail(409, 'SLUG_TAKEN', 'Ese enlace ya está en uso.', {
      slug: 'Ese enlace ya está en uso. Prueba con otro.',
    });
  }

  const professional = {
    id: data.nextId++,
    businessName: String(businessName).trim(),
    service: '',
    email: cleanEmail,
    password,
    slug,
    policy: null,
    availability: null,
  };
  data.professionals.push(professional);
  data.sessionId = professional.id;
  save();
  return { professional: toPublic(professional) };
}

export async function login({ email, password }) {
  await wait();
  const data = load();
  const cleanEmail = String(email).trim().toLowerCase();
  const professional = data.professionals.find((item) => item.email === cleanEmail && item.password === password);

  if (!professional) {
    fail(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos. Revisa tus datos e inténtalo de nuevo.');
  }
  data.sessionId = professional.id;
  save();
  return { professional: toPublic(professional) };
}

export async function logout() {
  await wait();
  load().sessionId = null;
  save();
  return null;
}

export async function me() {
  await wait();
  const professional = currentProfessional();
  return {
    professional: toPublic(professional),
    hasPolicy: Boolean(professional.policy),
    published: Boolean(professional.policy),
  };
}

// Siempre responde lo mismo, exista o no el correo
export async function forgotPassword() {
  await wait();
  return { ok: true };
}

export async function resetPassword({ token, password }) {
  await wait();
  if (!token) fail(410, 'LINK_EXPIRED', 'Este enlace ya no es válido. Pide uno nuevo.');
  if (!password) fail(400, 'VALIDATION', 'Revisa los datos ingresados.', { password: 'Escribe tu nueva contraseña.' });
  return { ok: true };
}