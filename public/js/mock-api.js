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

/* =========================================================
   Política (docs/api.md, secciones 4.1 y 4.3)
   ========================================================= */
const MAX_FOLLOWUP_IMAGE_BYTES = 2 * 1024 * 1024;

export async function getPolicy() {
  await wait();
  const professional = currentProfessional();
  if (!professional.policy) fail(404, 'NOT_FOUND', 'Aún no defines tu política.');
  return { policy: professional.policy };
}

export async function savePolicy(policy) {
  await wait();
  const professional = currentProfessional();

  // El servidor real valida todo; aquí solo lo principal
  const fields = {};
  if (policy.requiresDeposit && !(policy.deposit >= 1000 && policy.deposit <= 500000)) {
    fields.deposit = 'El abono debe estar entre $1.000 y $500.000.';
  }
  if (![1, 2, 3, 6, 12, 24].includes(policy.confirmHours)) {
    fields.confirmHours = 'Elige un plazo de hasta 24 horas.';
  }
  if (!policy.address || policy.address.length < 5) {
    fields.address = 'Escribe la dirección donde atiendes.';
  }
  if (Object.keys(fields).length > 0) fail(400, 'VALIDATION', 'Revisa los datos ingresados.', fields);

  // La imagen se gestiona con su propia ruta: se conserva la que ya había
  const imageUrl = professional.policy?.followup?.imageUrl ?? null;
  professional.policy = { ...policy, followup: { ...policy.followup, imageUrl } };
  save();

  return {
    policy: professional.policy,
    published: true,
    publicUrl: `https://qupo.cl/${professional.slug}`,
  };
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function uploadFollowupImage(file) {
  await wait();
  const professional = currentProfessional();

  if (!file || !file.type.startsWith('image/')) {
    fail(400, 'VALIDATION', 'El archivo debe ser una imagen.', { followupImage: 'El archivo debe ser una imagen.' });
  }
  if (file.size > MAX_FOLLOWUP_IMAGE_BYTES) {
    fail(400, 'VALIDATION', 'La imagen pesa más de 2 MB.', { followupImage: 'La imagen pesa más de 2 MB.' });
  }
  if (!professional.policy) {
    fail(404, 'NOT_FOUND', 'Guarda tu política antes de subir la imagen.');
  }

  // En la simulación la imagen se guarda como texto dentro del navegador.
  // El servidor real la guardará como archivo y devolverá su dirección.
  const url = await readAsDataUrl(file);
  professional.policy.followup.imageUrl = url;
  save();
  return { followupImageUrl: url };
}

export async function deleteFollowupImage() {
  await wait();
  const professional = currentProfessional();
  if (professional.policy) professional.policy.followup.imageUrl = null;
  save();
  return null;
}

/* =========================================================
   Disponibilidad (docs/api.md, sección 4.2)
   ========================================================= */
const SLOT_MINUTES = [30, 45, 60, 90, 120, 180, 240];

export async function getAvailability() {
  await wait();
  const professional = currentProfessional();
  if (!professional.availability) fail(404, 'NOT_FOUND', 'Aún no defines tu disponibilidad.');
  return professional.availability;
}

export async function saveAvailability(availability) {
  await wait();
  const professional = currentProfessional();

  // El servidor real valida todo; aquí solo lo principal
  if (!SLOT_MINUTES.includes(availability.slotMinutes)) {
    fail(400, 'VALIDATION', 'Elige una duración de turno válida.');
  }
  if (!availability.months || availability.months.length === 0) {
    fail(400, 'VALIDATION', 'Abre al menos un mes para recibir reservas.');
  }
  if (!availability.days || availability.days.length === 0) {
    fail(400, 'VALIDATION', 'Abre al menos un día con horario para que tus clientes puedan reservar.');
  }

  professional.availability = availability;
  save();
  return availability;
}