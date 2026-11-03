// Qpo · API simulada
// Imita las respuestas de docs/api.md mientras no existe el backend.
// Guarda los datos en el navegador (localStorage) para que se mantengan al cambiar de página.
// Cuando el backend esté listo, este archivo deja de usarse (USE_MOCK = false en api.js).
//
// Para borrar los datos de prueba, escribe en la consola del navegador:
//   localStorage.removeItem('qpo-mock')
import { toKey, toChileDate, buildSlots } from './calendar.js';
import { minLeadHours, normalizeRut } from './ui.js';
const STORAGE_KEY = 'qpo-mock';
const DELAY_MS = 600; // espera simulada de cada respuesta

// Palabras que chocan con rutas del sitio (docs/api.md, sección 3)
const RESERVED_SLUGS = ['api', 'admin', 'qupo', 'qpo', 'profesional', 'css', 'js', 'img', 'cita', 'reservar', 'index', 'design-system'];

/* ---------- Datos iniciales ---------- */
// Cuenta de prueba: demo@qpo.cl / demo1234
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
        email: 'demo@qpo.cl',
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
export async function register({ businessName, service, email, password, slug }) {
  await wait();
  const data = load();
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanService = String(service || '').trim();
  if (cleanService.length < 3 || cleanService.length > 40) {
    fail(400, 'VALIDATION', 'Revisa los datos ingresados.', {
      service: 'Escribe tu rubro, por ejemplo "Tatuajes" o "Peluquería".',
    });
  }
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
        service: cleanService,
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
    hasAvailability: Boolean(professional.availability),
    published: Boolean(professional.policy),
  };
}

// Siempre responde lo mismo, exista o no el correo (no revela qué correos están registrados).
// Simulación: como no hay correo, el enlace se muestra en la consola del navegador.
const RESET_MINUTES = 60;

export async function forgotPassword(email) {
  await wait();
  const data = load();
  const professional = data.professionals.find((item) => item.email === String(email).trim().toLowerCase());

  if (professional) {
    const token = `reset-${professional.id}-${Date.now()}`;
    data.resetTokens = data.resetTokens || {};
    data.resetTokens[token] = {
      professionalId: professional.id,
      expiresAt: new Date(Date.now() + RESET_MINUTES * 60000).toISOString(),
      used: false,
    };
    save();
    console.info(`[Simulación] Enlace del correo: ${window.location.origin}/profesional/restablecer.html?token=${token}`);
  }
  return { ok: true };
}

export async function resetPassword({ token, password }) {
  await wait();
  const data = load();
  const entry = data.resetTokens?.[token];

  if (!entry || entry.used || new Date(entry.expiresAt) < new Date()) {
    fail(410, 'LINK_EXPIRED', 'Este enlace ya no es válido. Pide uno nuevo.');
  }
  if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    fail(400, 'VALIDATION', 'Revisa los datos ingresados.', {
      password: 'Usa al menos 8 caracteres, con letras y números.',
    });
  }

  const professional = data.professionals.find((item) => item.id === entry.professionalId);
  professional.password = password; // el servidor real la guardará con bcrypt
  entry.used = true;
  save();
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
    if (![12, 24, 48, 72].includes(policy.cancelLimitHours)) {
    fields.cancelLimitHours = 'Elige hasta cuándo pueden cancelar o reagendar.';
  }
  if (Object.keys(fields).length > 0) fail(400, 'VALIDATION', 'Revisa los datos ingresados.', fields);

  // La imagen se gestiona con su propia ruta: se conserva la que ya había
  const imageUrl = professional.policy?.followup?.imageUrl ?? null;
  professional.policy = { ...policy, followup: { ...policy.followup, imageUrl } };
  save();

  return {
    policy: professional.policy,
    published: true,
    publicUrl: `https://qpo.cl/${professional.slug}`,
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

// Último día hasta el que pueden reagendar las citas vigentes ("2026-12-09"), o null.
// Sirve para avisar al profesional qué meses necesita configurar para reagendamientos.
function rescheduleUntil(professional) {
  const policy = professional.policy || {};
  let last = null;

  appointmentsOf(professional)
    .filter((item) => OPEN_STATUSES.includes(item.status) && !isPastIso(item.start) && item.reschedulesLeft > 0)
    .forEach((item) => {
      const days = (item.policySnapshot || policy).rescheduleDays || 0;
      const end = toChileDate(item.originalStart || item.start);
      end.setDate(end.getDate() + days);
      const key = toKey(end);
      if (!last || key > last) last = key;
    });

  return last;
}

export async function getAvailability() {
  await wait();
  const professional = currentProfessional();
  if (!professional.availability) fail(404, 'NOT_FOUND', 'Aún no defines tu disponibilidad.');
  return { ...professional.availability, rescheduleUntil: rescheduleUntil(professional) };
}

export async function saveAvailability(availability) {
  await wait();
  const professional = currentProfessional();
  const rescheduleOnly = availability.rescheduleOnlyMonths || [];

  // El servidor real valida todo; aquí solo lo principal
  if (!SLOT_MINUTES.includes(availability.slotMinutes)) {
    fail(400, 'VALIDATION', 'Elige una duración de turno válida.');
  }
  if (!availability.months || availability.months.length === 0) {
    fail(400, 'VALIDATION', 'Abre al menos un mes para recibir reservas.');
  }
  if (rescheduleOnly.some((key) => availability.months.includes(key))) {
    fail(400, 'VALIDATION', 'Un mes no puede estar abierto y solo para reagendar a la vez.');
  }
  if (!availability.days || availability.days.length === 0) {
    fail(400, 'VALIDATION', 'Abre al menos un día con horario para que tus clientes puedan reservar.');
  }

  professional.availability = { ...availability, rescheduleOnlyMonths: rescheduleOnly };
  save();
  return { ...professional.availability, rescheduleUntil: rescheduleUntil(professional) };
}

/* =========================================================
   Citas del panel (docs/api.md, secciones 4.4 y 4.5)
   ========================================================= */
const OPEN_STATUSES = ['confirmed', 'attended'];
const HIDDEN_STATUSES = ['pending_payment', 'expired']; // no se muestran en el panel
const DEMO_DEPOSIT = 15000;

const clone = (value) => JSON.parse(JSON.stringify(value));
const isPastIso = (iso) => new Date(iso) < new Date();
const chileMonth = (iso) => toKey(toChileDate(iso)).slice(0, 7);

// Fecha a "days" días de hoy, a la hora "HH:MM", como texto ISO en UTC
function isoAt(days, time) {
  const date = new Date();
  const [hours, minutes] = time.split(':').map(Number);
  date.setDate(date.getDate() + days);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

const isoHoursAgo = (hours) => new Date(Date.now() - hours * 3600000).toISOString();

// Citas de ejemplo de la cuenta demo
function demoAppointments() {
  const ANA = { fullName: 'Ana Pérez', whatsapp: '+56912345678', email: 'ana.perez@correo.cl', instagram: '@anaperez', channel: 'whatsapp' };
  const CAMILA = { fullName: 'Camila Rojas', whatsapp: '+56987654321', email: 'camila.rojas@correo.cl', instagram: '', channel: 'whatsapp' };
  const DIEGO = { fullName: 'Diego Soto', whatsapp: '+56955512345', email: 'diego.soto@correo.cl', instagram: '@diegosoto', channel: 'email' };
  const VALENTINA = { fullName: 'Valentina Muñoz', whatsapp: '+56944433221', email: 'vale.munoz@correo.cl', instagram: '@valemunoz', channel: 'whatsapp' };
  const JOAQUIN = { fullName: 'Joaquín Díaz', whatsapp: '+56933322110', email: 'joaquin.diaz@correo.cl', instagram: '', channel: 'whatsapp' };
  const SOFIA = { fullName: 'Sofía Núñez', whatsapp: '+56922211009', email: 'sofia.nunez@correo.cl', instagram: '@sofinunez', channel: 'email' };
  const MATIAS = { fullName: 'Matías Vega', whatsapp: '+56911100998', email: 'matias.vega@correo.cl', instagram: '', channel: 'whatsapp' };
  const ISIDORA = { fullName: 'Isidora Paz', whatsapp: '+56900099887', email: 'isidora.paz@correo.cl', instagram: '@isipaz', channel: 'whatsapp' };
  const TOMAS = { fullName: 'Tomás Fuentes', whatsapp: '+56999988776', email: 'tomas.fuentes@correo.cl', instagram: '', channel: 'email' };
  const FERNANDA = { fullName: 'Fernanda Lagos', whatsapp: '+56988877665', email: 'fer.lagos@correo.cl', instagram: '@ferlagos', channel: 'whatsapp' };
  const PABLO = { fullName: 'Pablo Araya', whatsapp: '+56977766554', email: 'pablo.araya@correo.cl', instagram: '', channel: 'whatsapp' };
  const RENATA = { fullName: 'Renata Silva', whatsapp: '+56966655443', email: 'renata.silva@correo.cl', instagram: '@renatasilva', channel: 'whatsapp' };

  let id = 0;
  function make(days, time, status, customer, detail, depositStatus, extra = {}) {
    id += 1;
    const paidAt = extra.paidAt ?? isoHoursAgo(3);
    return {
      id,
      start: isoAt(days, time),
      status,
      customer,
      detail,
      referenceUrl: null,
      paidAt,
      confirmDeadline: new Date(new Date(paidAt).getTime() + 24 * 3600000).toISOString(),
      reschedulesUsed: 0,
      reschedulesLeft: 1,
      deposit: { amount: DEMO_DEPOSIT, status: depositStatus, refundedAt: null, refundReason: '' },
      ...extra,
    };
  }

  const REFERENCE = 'https://placehold.co/600x400?text=Imagen+de+referencia';

  return [
    make(-40, '11:30', 'done', ANA, 'Tatuaje pequeño de luna en la muñeca.', 'used'),
    make(-20, '15:30', 'no_show', ANA, 'Retoque de la luna.', 'lost'),
    make(-10, '10:00', 'cancelled_client', ANA, 'Sesión de color en el antebrazo.', 'lost'),
    make(2, '11:30', 'awaiting', ANA, 'Tatuaje de mariposa en color negro, en el antebrazo, de 5 centímetros. Adjunto imagen de referencia.', 'active', { referenceUrl: REFERENCE, paidAt: isoHoursAgo(2) }),
    make(1, '15:30', 'awaiting', CAMILA, 'Frase pequeña en la costilla, letra cursiva: "ahora o nunca".', 'active', { paidAt: isoHoursAgo(20) }),
    make(4, '14:00', 'confirmed', DIEGO, 'Cover de un tatuaje antiguo en el hombro, estilo tradicional.', 'active', { referenceUrl: REFERENCE }),
    make(-60, '14:00', 'done', DIEGO, 'Primer tatuaje: ancla en el tobillo.', 'used'),
    make(-30, '14:00', 'done', DIEGO, 'Retoque del ancla.', 'used'),
    make(-1, '17:00', 'confirmed', VALENTINA, 'Línea fina de flores en el costado.', 'active'),
    make(-50, '12:00', 'done', VALENTINA, 'Pequeña estrella detrás de la oreja.', 'used'),
    make(1, '10:00', 'attended', JOAQUIN, 'Tatuaje de brújula en el pecho, de 8 centímetros.', 'active'),
    make(-3, '11:30', 'confirmed', SOFIA, 'Letras pequeñas en el dedo.', 'active'),
    make(-5, '10:00', 'done', MATIAS, 'Geométrico en el antebrazo.', 'used'),
    make(-7, '14:00', 'no_show', ISIDORA, 'Tatuaje de gato en la pierna.', 'lost'),
    make(-2, '15:30', 'cancelled_client', TOMAS, 'Dragón pequeño en el hombro.', 'lost'),
    make(-9, '17:00', 'cancelled_pro', FERNANDA, 'Tatuaje de ola en la muñeca.', 'refunded', {
      deposit: { amount: DEMO_DEPOSIT, status: 'refunded', refundedAt: isoAt(-9, '12:00'), refundReason: 'Imprevisto del estudio.' },
    }),
    make(6, '11:30', 'confirmed', PABLO, 'Sol minimalista en el codo.', 'active', { reschedulesUsed: 1, reschedulesLeft: 0 }),
    make(-12, '10:00', 'done', RENATA, 'Rama de olivo en el antebrazo.', 'used'),
  ];
}

// Citas del profesional. La cuenta demo parte con citas de ejemplo; las cuentas nuevas, vacías.
function appointmentsOf(professional) {
  if (!professional.appointments) {
    professional.appointments = professional.id === 1 ? demoAppointments() : [];
    save();
  }
  return professional.appointments;
}

// El cliente se identifica por su RUT; si no tiene, por su WhatsApp
function clientKey(customer) {
  return customer.rut ? `rut:${customer.rut}` : `whatsapp:${customer.whatsapp}`;
}

// Agrega el historial del cliente con este profesional
function withHistory(list, appointment) {
  const key = clientKey(appointment.customer);
  const own = list.filter((item) => clientKey(item.customer) === key && !HIDDEN_STATUSES.includes(item.status));
  const cancelled = own.filter((item) => item.status === 'cancelled_client');
  return {
    ...appointment,
    history: {
      total: own.length,
      noShows: own.filter((item) => item.status === 'no_show').length,
      cancellations: cancelled.filter((item) => !item.lateCancellation).length,
      lateCancellations: cancelled.filter((item) => item.lateCancellation).length,
    },
  };
}

export async function listAppointments({ month, filter } = {}) {
  await wait();
  const list = appointmentsOf(currentProfessional()).filter((item) => !HIDDEN_STATUSES.includes(item.status));

  const result = filter === 'pending'
    ? list.filter((item) => item.status === 'awaiting' || (OPEN_STATUSES.includes(item.status) && isPastIso(item.start)))
    : list.filter((item) => chileMonth(item.start) === month);

  return { appointments: clone(result.map((item) => withHistory(list, item))) };
}

export async function appointmentsSummary(month) {
  await wait();
  const list = appointmentsOf(currentProfessional())
    .filter((item) => !HIDDEN_STATUSES.includes(item.status) && chileMonth(item.start) === month);

  const count = (...statuses) => list.filter((item) => statuses.includes(item.status)).length;
  const withDeposit = list.filter((item) => item.deposit);
  const sum = (items) => items.reduce((total, item) => total + item.deposit.amount, 0);

  return {
    month,
    done: count('done'),
    noShow: count('no_show'),
    cancelled: count('cancelled_client', 'cancelled_pro'),
    rejected: count('rejected'),
    depositsCollected: sum(withDeposit),
    depositsLost: sum(withDeposit.filter((item) => item.deposit.status === 'lost')),
    depositsRefunded: sum(withDeposit.filter((item) => item.deposit.status === 'refunded')),
  };
}

/* ---------- Acciones sobre una cita ---------- */
function findOwnAppointment(id) {
  const list = appointmentsOf(currentProfessional());
  const appointment = list.find((item) => item.id === Number(id));
  if (!appointment) fail(404, 'NOT_FOUND', 'No encontramos esa cita.');
  return { list, appointment };
}

function requireState(appointment, allowed) {
  if (!allowed.includes(appointment.status)) {
    fail(409, 'INVALID_STATE', 'Esta cita ya cambió de estado. Recarga la página.');
  }
}

function requireReason(reason) {
  if (!reason || reason.trim().length < 3) {
    fail(400, 'VALIDATION', 'Escribe el motivo.', { reason: 'Escribe el motivo.' });
  }
}

function refundDeposit(appointment, reason) {
  if (!appointment.deposit) return;
  appointment.deposit.status = 'refunded';
  appointment.deposit.refundedAt = new Date().toISOString();
  appointment.deposit.refundReason = reason.trim();
}

function respond(list, appointment) {
  save();
  return { appointment: clone(withHistory(list, appointment)) };
}

export async function confirmAppointment(id) {
  await wait();
  const { list, appointment } = findOwnAppointment(id);
  requireState(appointment, ['awaiting']);
  appointment.status = 'confirmed';
  return respond(list, appointment);
}

export async function rejectAppointment(id, reason) {
  await wait();
  requireReason(reason);
  const { list, appointment } = findOwnAppointment(id);
  requireState(appointment, ['awaiting']);
  appointment.status = 'rejected';
  refundDeposit(appointment, reason);
  return respond(list, appointment);
}

export async function cancelAppointment(id, reason) {
  await wait();
  requireReason(reason);
  const { list, appointment } = findOwnAppointment(id);
  requireState(appointment, OPEN_STATUSES);
  if (isPastIso(appointment.start)) {
    fail(409, 'INVALID_STATE', 'Esta cita ya pasó: márcala como realizada o como no asistió.');
  }
  appointment.status = 'cancelled_pro';
  refundDeposit(appointment, reason);
  return respond(list, appointment);
}

export async function completeAppointment(id) {
  await wait();
  const { list, appointment } = findOwnAppointment(id);
  requireState(appointment, OPEN_STATUSES);
  if (!isPastIso(appointment.start)) fail(409, 'INVALID_STATE', 'Solo puedes cerrar una cita después de su hora.');
  appointment.status = 'done';
  if (appointment.deposit) appointment.deposit.status = 'used';
  return respond(list, appointment);
}

export async function noShowAppointment(id) {
  await wait();
  const { list, appointment } = findOwnAppointment(id);
  requireState(appointment, OPEN_STATUSES);
  if (!isPastIso(appointment.start)) fail(409, 'INVALID_STATE', 'Solo puedes cerrar una cita después de su hora.');
  appointment.status = 'no_show';
  if (appointment.deposit) appointment.deposit.status = 'lost';
  return respond(list, appointment);
}

export async function refundAppointment(id, reason) {
  await wait();
  requireReason(reason);
  const { list, appointment } = findOwnAppointment(id);
  requireState(appointment, ['no_show', 'cancelled_client']);
  if (appointment.deposit?.status !== 'lost') fail(409, 'INVALID_STATE', 'Este abono no se puede devolver.');
  refundDeposit(appointment, reason);
  return respond(list, appointment);
}

/* =========================================================
   Página pública de reservas (docs/api.md, sección 5)
   ========================================================= */
const HOLD_MINUTES = 10;
const FREE_STATUSES = ['cancelled_client', 'cancelled_pro', 'rejected', 'expired']; // dejan la hora libre
const MAX_REFERENCE_BYTES = 5 * 1024 * 1024;
const MAX_STORED_REFERENCE_BYTES = 1024 * 1024; // límite de la simulación (el navegador guarda poco)

// Profesional publicado (con política), buscado por su enlace
function findPublished(slug) {
  const professional = load().professionals.find((item) => item.slug === slug);
  if (!professional || !professional.policy) {
    fail(404, 'NOT_FOUND', 'Esta página de reservas no existe o aún no está publicada.');
  }
  return professional;
}

// Horas ocupadas: citas activas y bloqueos vigentes. Formato "2026-11-05 10:00"
function busySlots(professional) {
  expireUnpaid(professional);
  const data = load();
  data.holds = (data.holds || []).filter((hold) => new Date(hold.expiresAt) > new Date());

  const busy = new Set();
  appointmentsOf(professional)
    .filter((item) => !FREE_STATUSES.includes(item.status))
    .forEach((item) => {
      const start = toChileDate(item.start);
      busy.add(`${toKey(start)} ${start.toTimeString().slice(0, 5)}`);
    });
  data.holds
    .filter((hold) => hold.professionalId === professional.id)
    .forEach((hold) => busy.add(`${hold.date} ${hold.time}`));
  return busy;
}

// Fecha y hora de un turno ("2026-11-05", "10:00").
// Simulación: se interpreta en la zona del navegador (Chile).
function slotDate(date, time) {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes);
}

// Turnos de un mes: solo días abiertos, y solo horas que respetan la anticipación mínima
function slotsFor(professional, month) {
  const availability = professional.availability;
  if (!availability || !availability.months.includes(month)) return [];

  const earliest = new Date(Date.now() + minLeadHours(professional.policy.confirmHours) * 3600000);
  const todayKey = toKey(toChileDate(new Date()));
  const busy = busySlots(professional);

  return availability.days
    .filter((day) => day.date.startsWith(month) && day.date >= todayKey)
    .map((day) => ({
      date: day.date,
      slots: buildSlots(day.startTime, day.endTime, availability.slotMinutes)
        .filter((time) => slotDate(day.date, time) >= earliest)
        .map((time) => ({ time, available: !busy.has(`${day.date} ${time}`) })),
    }))
    .filter((day) => day.slots.length > 0);
}

export async function getPublicProfessional(slug) {
  await wait();
  const professional = findPublished(slug);
  const { policy } = professional;

  // Solo datos públicos: nada de correo, contraseña ni datos internos
  return {
    businessName: professional.businessName,
    service: professional.service,
    slotMinutes: professional.availability?.slotMinutes ?? 60,
    minLeadHours: minLeadHours(policy.confirmHours),
    policy: {
      requiresDeposit: policy.requiresDeposit,
      deposit: policy.deposit,
      reschedules: policy.reschedules,
      rescheduleDays: policy.rescheduleDays,
      confirmHours: policy.confirmHours,
      cancelLimitHours: policy.cancelLimitHours ?? 24,
      reminders: policy.reminders,
      address: policy.address,
      formGuide: policy.formGuide,
    },
  };
}

export async function getPublicSlots(slug, month) {
  await wait();
  return { month, days: slotsFor(findPublished(slug), month) };
}

export async function createHold(slug, { date, time }) {
  await wait();
  const professional = findPublished(slug);
  const data = load();

  // En la simulación hay un solo visitante: elegir otra hora libera la anterior
  data.holds = [];

  const slot = slotsFor(professional, date.slice(0, 7))
    .find((day) => day.date === date)?.slots
    .find((item) => item.time === time);
  if (!slot || !slot.available) fail(409, 'SLOT_TAKEN', 'Esa hora ya no está disponible. Elige otra.');

  const hold = {
    id: `hold-${Date.now()}`,
    professionalId: professional.id,
    date,
    time,
    expiresAt: new Date(Date.now() + HOLD_MINUTES * 60000).toISOString(),
  };
  data.holds.push(hold);
  save();
  return { holdId: hold.id, expiresAt: hold.expiresAt };
}

export async function createAppointment(slug, formData) {
  await wait();
  const professional = findPublished(slug);
  const { policy } = professional;
  const data = load();
  const text = (name) => String(formData.get(name) || '').trim();

  const hold = (data.holds || []).find((item) => item.id === text('holdId') && item.professionalId === professional.id);
  if (!hold || new Date(hold.expiresAt) < new Date()) {
    fail(410, 'HOLD_EXPIRED', 'Se acabó el tiempo para reservar esta hora. Elige una hora de nuevo.');
  }
  if (text('acceptedPolicy') !== 'true') fail(400, 'VALIDATION', 'Debes aceptar la política para continuar.');
    const rut = text('noRut') === 'true' ? null : normalizeRut(text('rut'));
  if (text('noRut') !== 'true' && !rut) {
    fail(400, 'VALIDATION', 'Revisa los datos ingresados.', { rut: 'Revisa tu RUT: el dígito verificador no coincide.' });
  }

  const reference = formData.get('reference');
  let referenceUrl = null;
  if (reference instanceof File && reference.size > 0) {
    if (!reference.type.startsWith('image/') || reference.size > MAX_REFERENCE_BYTES) {
      fail(400, 'VALIDATION', 'La imagen debe ser una foto de máximo 5 MB.');
    }
    // Las imágenes grandes no caben en el navegador: en la simulación se reemplazan por una de ejemplo
    referenceUrl = reference.size <= MAX_STORED_REFERENCE_BYTES
      ? await readAsDataUrl(reference)
      : 'https://placehold.co/600x400?text=Imagen+adjunta';
  }

  // Simulación: la hora se interpreta en la zona del navegador (Chile).
  // El servidor real la convertirá desde America/Santiago a UTC.
  const [year, month, day] = hold.date.split('-').map(Number);
  const [hours, minutes] = hold.time.split(':').map(Number);
  const start = new Date(year, month - 1, day, hours, minutes).toISOString();
  const now = new Date();

  const list = appointmentsOf(professional);
  const appointment = {
    id: list.reduce((max, item) => Math.max(max, item.id), 0) + 1,
    start,
        status: policy.requiresDeposit ? 'pending_payment' : 'awaiting', // con abono, espera la pasarela
    customer: {
      fullName: text('fullName'),
      rut,
      whatsapp: text('whatsapp'),
      email: text('email'),
      instagram: text('instagram'),
      channel: text('channel') === 'email' ? 'email' : 'whatsapp',
    },
    detail: text('detail'),
    referenceUrl,
    paidAt: policy.requiresDeposit ? null : now.toISOString(),
    confirmDeadline: policy.requiresDeposit ? null : new Date(now.getTime() + policy.confirmHours * 3600000).toISOString(),
    reschedulesUsed: 0,
    reschedulesLeft: policy.reschedules,
    deposit: policy.requiresDeposit
      ? { amount: policy.deposit, status: 'active', refundedAt: null, refundReason: '' }
      : null,
    policySnapshot: clone(policy), // la política vigente al reservar
    reference: newReference(),
    createdAt: now.toISOString(),
    paymentStatus: policy.requiresDeposit ? 'pending' : null,
  };

  list.push(appointment);
  data.holds = data.holds.filter((item) => item.id !== hold.id);
  save();

    // Con abono: se va a la pasarela (aquí, la simulada). Sin abono: no hay pago.
  return {
    appointmentId: appointment.id,
    reference: appointment.reference,
    paymentUrl: policy.requiresDeposit
      ? `/pasarela-simulada.html?r=${encodeURIComponent(appointment.reference)}`
      : null,
  };
}

/* =========================================================
   Enlaces únicos del cliente (docs/api.md, sección 6)
   ========================================================= */
// En la simulación el token es "cita-{idProfesional}-{idCita}", por ejemplo "cita-1-6".
// El servidor real usará un token aleatorio de al menos 32 bytes, guardado como hash.
// Además, el real enviará un enlace nuevo con cada recordatorio; aquí hay uno solo por cita.
function findByToken(token) {
  const match = /^cita-(\d+)-(\d+)$/.exec(String(token));
  const professional = match && load().professionals.find((item) => item.id === Number(match[1]));
  const appointment = professional && appointmentsOf(professional).find((item) => item.id === Number(match[2]));

  if (!appointment) fail(404, 'NOT_FOUND', 'Este enlace no es válido.');
  if (appointment.linkUsedAt) fail(410, 'LINK_USED', 'Este enlace ya fue usado.');
  if (!OPEN_STATUSES.includes(appointment.status) || isPastIso(appointment.start)) {
    fail(410, 'LINK_EXPIRED', 'Este enlace ya venció.');
  }
  return { professional, appointment };
}
// Hasta cuándo se puede reagendar o cancelar a tiempo: la hora de la cita menos el límite
function changeDeadline(professional, appointment) {
  const policy = appointment.policySnapshot || professional.policy || {};
  const hours = policy.cancelLimitHours ?? 24;
  return new Date(new Date(appointment.start).getTime() - hours * 3600000);
}

const limitPassed = (professional, appointment) => new Date() > changeDeadline(professional, appointment);

// Lo que ve el cliente en cita.html
function linkDetail(professional, appointment) {
  const policy = appointment.policySnapshot || professional.policy || {};
  return clone({
    appointment: {
      start: appointment.start,
      status: appointment.status,
      reschedulesLeft: appointment.reschedulesLeft,
      reschedulesUsed: appointment.reschedulesUsed || 0,
      durationMinutes: professional.availability?.slotMinutes ?? 60,
      changeDeadline: changeDeadline(professional, appointment).toISOString(),
    },
    professional: {
      businessName: professional.businessName,
      service: professional.service,
      address: policy.address || '',
      instructions: policy.instructions || '',
    },
    depositAmount: appointment.deposit ? appointment.deposit.amount : null,
  });
}

// Horas libres para reagendar: desde mañana hasta que venza el plazo,
// contado desde la fecha ORIGINAL de la cita
function rescheduleSlots(professional, appointment) {
  const availability = professional.availability;
  if (!availability) return [];

  const policy = appointment.policySnapshot || professional.policy || {};
  const last = toChileDate(appointment.originalStart || appointment.start);
  last.setDate(last.getDate() + (policy.rescheduleDays || 0));

  const todayKey = toKey(toChileDate(new Date()));
  const lastKey = toKey(last);
  const busy = busySlots(professional);

  return availability.days
    .filter((day) => day.date > todayKey && day.date <= lastKey)
    .map((day) => ({
      date: day.date,
      slots: buildSlots(day.startTime, day.endTime, availability.slotMinutes)
        .map((time) => ({ time, available: !busy.has(`${day.date} ${time}`) })),
    }))
    .filter((day) => day.slots.some((slot) => slot.available));
}

export async function getLink(token) {
  await wait();
  const { professional, appointment } = findByToken(token);
  return linkDetail(professional, appointment);
}

// "Asistiré" no gasta el enlace: después se puede cancelar o reagendar
export async function attendLink(token) {
  await wait();
  const { professional, appointment } = findByToken(token);
  appointment.status = 'attended';
  save();
  return linkDetail(professional, appointment);
}

export async function cancelLink(token) {
  await wait();
  const { professional, appointment } = findByToken(token);
  appointment.status = 'cancelled_client';
  appointment.lateCancellation = limitPassed(professional, appointment);
  if (appointment.deposit) appointment.deposit.status = 'lost';
  appointment.linkUsedAt = new Date().toISOString();
  save();
  return linkDetail(professional, appointment);
}

export async function getLinkSlots(token) {
  await wait();
  const { professional, appointment } = findByToken(token);
  if (appointment.reschedulesLeft <= 0) fail(409, 'INVALID_STATE', 'Ya usaste todos tus reagendamientos.');
  if (limitPassed(professional, appointment)) fail(409, 'LIMIT_PASSED', 'Ya pasó el plazo para reagendar esta cita.');
  return { days: rescheduleSlots(professional, appointment) };
}

export async function rescheduleLink(token, { date, time }) {
  await wait();
  const { professional, appointment } = findByToken(token);
  if (appointment.reschedulesLeft <= 0) fail(409, 'INVALID_STATE', 'Ya usaste todos tus reagendamientos.');
  if (limitPassed(professional, appointment)) fail(409, 'LIMIT_PASSED', 'Ya pasó el plazo para reagendar esta cita.');

  const slot = rescheduleSlots(professional, appointment)
    .find((day) => day.date === date)?.slots
    .find((item) => item.time === time);
  if (!slot || !slot.available) fail(409, 'SLOT_TAKEN', 'Esa hora ya no está disponible. Elige otra.');

  // Simulación: la hora se interpreta en la zona del navegador (Chile)
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);

  appointment.originalStart = appointment.originalStart || appointment.start;
  appointment.start = new Date(year, month - 1, day, hours, minutes).toISOString();
  appointment.status = 'confirmed'; // la asistencia confirmada era para la fecha anterior
  appointment.reschedulesUsed = (appointment.reschedulesUsed || 0) + 1;
  appointment.reschedulesLeft -= 1;
  appointment.linkUsedAt = new Date().toISOString();
  save();
  return linkDetail(professional, appointment);
}

/* =========================================================
   Pagos (docs/api.md, secciones 5 y 7)
   ========================================================= */
// Código de la reserva que ve el cliente, por ejemplo "QP-M2X9K-4F7A"
function newReference() {
  const time = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `QP-${time}-${random}`;
}

function findByReference(reference) {
  for (const professional of load().professionals) {
    const appointment = appointmentsOf(professional).find((item) => item.reference === reference);
    if (appointment) return { professional, appointment };
  }
  return fail(404, 'NOT_FOUND', 'No encontramos esta reserva.');
}

// Reservas que no se pagaron a tiempo: se liberan
function expireUnpaid(professional) {
  let changed = false;
  appointmentsOf(professional).forEach((item) => {
    if (item.status === 'pending_payment' && Date.now() - new Date(item.createdAt) > HOLD_MINUTES * 60000) {
      item.status = 'expired';
      changed = true;
    }
  });
  if (changed) save();
}

// Estado del pago para pago.html (solo datos que el cliente ya conoce)
export async function getBookingStatus(reference) {
  await wait();
  const { professional, appointment } = findByReference(reference);
  expireUnpaid(professional);
  const policy = appointment.policySnapshot || professional.policy || {};

  let status = 'approved';
  if (appointment.status === 'pending_payment') status = 'pending';
  else if (appointment.paymentStatus === 'rejected') status = 'rejected';
  else if (appointment.status === 'expired') status = 'expired';

  return {
    status,
    reference,
    start: appointment.start,
    businessName: professional.businessName,
    slug: professional.slug,
    depositAmount: appointment.deposit ? appointment.deposit.amount : null,
    confirmHours: policy.confirmHours,
    channel: appointment.customer.channel,
  };
}

// SOLO SIMULACIÓN: hace lo que haría el webhook de la pasarela (sección 7).
// La usa pasarela-simulada.html; el servidor real no tendrá esta función.
export async function simulatePayment(reference, result) {
  await wait();
  const { professional, appointment } = findByReference(reference);
  expireUnpaid(professional);
  if (appointment.status !== 'pending_payment') fail(409, 'INVALID_STATE', 'Esta reserva ya no espera un pago.');

  const policy = appointment.policySnapshot || professional.policy;
  const now = new Date();

  if (result === 'approved') {
    appointment.status = 'awaiting';
    appointment.paymentStatus = 'approved';
    appointment.paidAt = now.toISOString();
    appointment.confirmDeadline = new Date(now.getTime() + policy.confirmHours * 3600000).toISOString();
  } else if (result === 'rejected') {
    appointment.status = 'expired'; // la hora se libera
    appointment.paymentStatus = 'rejected';
  } else {
    appointment.paymentStatus = 'pending'; // sigue esperando
  }
  save();
  return { ok: true };
}

/* =========================================================
   Mi cuenta (docs/api.md, sección 4.6)
   ========================================================= */
const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

function accountView(professional) {
  return {
    professional: toPublic(professional),
    mercadoPago: {
      connected: Boolean(professional.mercadoPago),
      accountEmail: professional.mercadoPago?.accountEmail ?? null,
      connectedAt: professional.mercadoPago?.connectedAt ?? null,
    },
  };
}

// La contraseña actual se pide para cambiar el correo o la contraseña.
// Se responde 400 (no 401) para no cerrar la sesión por un error de tipeo.
function requireCurrentPassword(professional, currentPassword) {
  if (!currentPassword || currentPassword !== professional.password) {
    fail(400, 'VALIDATION', 'Revisa los datos ingresados.', { currentPassword: 'La contraseña actual no es correcta.' });
  }
}

export async function getAccount() {
  await wait();
  return accountView(currentProfessional());
}

export async function updateAccount({ businessName, service }) {
  await wait();
  const professional = currentProfessional();
  const name = String(businessName || '').trim();
  const cleanService = String(service || '').trim();

  const fields = {};
  if (name.length < 2 || name.length > 60) fields.businessName = 'Escribe el nombre de tu negocio (máximo 60 caracteres).';
  if (cleanService.length < 3 || cleanService.length > 40) fields.service = 'Escribe tu rubro, por ejemplo "Tatuajes" o "Peluquería".';
  if (Object.keys(fields).length > 0) fail(400, 'VALIDATION', 'Revisa los datos ingresados.', fields);

  professional.businessName = name;
  professional.service = cleanService;
  save();
  return accountView(professional);
}

export async function changeEmail({ email, currentPassword }) {
  await wait();
  const professional = currentProfessional();
  requireCurrentPassword(professional, currentPassword);

  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    fail(400, 'VALIDATION', 'Revisa los datos ingresados.', { email: 'Escribe un correo válido.' });
  }
  if (load().professionals.some((item) => item.email === cleanEmail && item.id !== professional.id)) {
    fail(409, 'EMAIL_TAKEN', 'Ese correo ya tiene una cuenta.', { email: 'Ese correo ya tiene una cuenta.' });
  }

  professional.email = cleanEmail;
  save();
  return accountView(professional);
}

export async function changePassword({ currentPassword, newPassword }) {
  await wait();
  const professional = currentProfessional();
  requireCurrentPassword(professional, currentPassword);

  if (!PASSWORD_RULE.test(newPassword || '')) {
    fail(400, 'VALIDATION', 'Revisa los datos ingresados.', { newPassword: 'Usa al menos 8 caracteres, con letras y números.' });
  }
  if (newPassword === currentPassword) {
    fail(400, 'VALIDATION', 'Revisa los datos ingresados.', { newPassword: 'La contraseña nueva debe ser distinta de la actual.' });
  }

  professional.password = newPassword; // el servidor real la guardará con bcrypt
  save();
  return { ok: true };
}