// Qupo · Comunicación con el backend
// Es la única puerta entre las pantallas y la API. Las rutas y los datos siguen docs/api.md.
//
// Mientras USE_MOCK sea true, las respuestas vienen de mock-api.js (datos de prueba).
// Cuando el backend esté listo, se cambia a false y las pantallas no se tocan.
import * as mock from './mock-api.js';

const USE_MOCK = true;
const BASE_URL = '/api';

/* ---------- Error de la API ---------- */
// Todos los errores llegan a las pantallas con esta forma:
// error.status (código HTTP), error.code ("VALIDATION", "SLOT_TAKEN"...),
// error.message (texto para el usuario) y error.fields (mensaje por campo).
export class ApiError extends Error {
  constructor(status, { code = 'UNKNOWN', message, fields = {} } = {}) {
    super(message || 'Ocurrió un error inesperado. Inténtalo de nuevo.');
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/* ---------- Petición real al servidor ---------- */
async function request(method, path, body) {
  const options = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };

  if (body instanceof FormData) {
    options.body = body; // el navegador pone el Content-Type con la imagen
  } else if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, options);
  } catch {
    throw new ApiError(0, {
      code: 'NETWORK',
      message: 'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.',
    });
  }

  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.error);
  return data;
}

/* ---------- Petición simulada ---------- */
function requestMock(name, args) {
  const handler = mock[name];
  if (typeof handler !== 'function') {
    return Promise.reject({
      status: 501,
      error: { code: 'NOT_IMPLEMENTED', message: `Falta simular "${name}" en mock-api.js.` },
    });
  }
  return handler(...args);
}

/* ---------- Sesión vencida ---------- */
// En las pantallas del profesional, un 401 lleva al login y luego de vuelta.
function goToLogin() {
  const here = window.location.pathname;
  const isProArea = here.startsWith('/profesional/');
    const isAuthPage = /\/(login|registro|restablecer)\.html$/.test(here);
  if (isProArea && !isAuthPage) {
    window.location.href = `/profesional/login.html?next=${encodeURIComponent(here)}`;
  }
}

/* ---------- Ejecuta una llamada y unifica los errores ---------- */
async function call(mockName, mockArgs, method, path, body) {
  try {
    return await (USE_MOCK ? requestMock(mockName, mockArgs) : request(method, path, body));
  } catch (problem) {
    let error;
    if (problem instanceof ApiError) {
      error = problem;
    } else if (problem instanceof Error) {
      console.error(problem); // error de programación: se muestra en la consola
      error = new ApiError(0);
    } else {
      error = new ApiError(problem?.status ?? 0, problem?.error);
    }

    if (error.status === 401 && error.code === 'UNAUTHENTICATED') goToLogin();
    throw error;
  }
}

const query = (params) => new URLSearchParams(params).toString();
const enc = encodeURIComponent;

/* =========================================================
   Rutas (docs/api.md)
   ========================================================= */

// Sección 3: autenticación del profesional
export const auth = {
  register: (data) => call('register', [data], 'POST', '/auth/register', data),
  login: (data) => call('login', [data], 'POST', '/auth/login', data),
  logout: () => call('logout', [], 'POST', '/auth/logout'),
  me: () => call('me', [], 'GET', '/auth/me'),
  forgotPassword: (email) => call('forgotPassword', [email], 'POST', '/auth/forgot-password', { email }),
  resetPassword: (data) => call('resetPassword', [data], 'POST', '/auth/reset-password', data),
};

// Sección 4.1 y 4.3: política del profesional
export const policy = {
  get: () => call('getPolicy', [], 'GET', '/policy'),
  save: (data) => call('savePolicy', [data], 'PUT', '/policy', data),
  uploadFollowupImage: (file) => {
    const body = new FormData();
    body.append('image', file);
    return call('uploadFollowupImage', [file], 'POST', '/policy/followup-image', body);
  },
  deleteFollowupImage: () => call('deleteFollowupImage', [], 'DELETE', '/policy/followup-image'),
};

// Sección 4.2: disponibilidad
export const availability = {
  get: () => call('getAvailability', [], 'GET', '/availability'),
  save: (data) => call('saveAvailability', [data], 'PUT', '/availability', data),
};

// Secciones 4.4 y 4.5: citas del panel
export const appointments = {
  list: (params) => call('listAppointments', [params], 'GET', `/appointments?${query(params)}`),
  summary: (month) => call('appointmentsSummary', [month], 'GET', `/appointments/summary?${query({ month })}`),
  confirm: (id) => call('confirmAppointment', [id], 'POST', `/appointments/${id}/confirm`),
  reject: (id, reason) => call('rejectAppointment', [id, reason], 'POST', `/appointments/${id}/reject`, { reason }),
  cancel: (id, reason) => call('cancelAppointment', [id, reason], 'POST', `/appointments/${id}/cancel`, { reason }),
  complete: (id) => call('completeAppointment', [id], 'POST', `/appointments/${id}/complete`),
  noShow: (id) => call('noShowAppointment', [id], 'POST', `/appointments/${id}/no-show`),
  refund: (id, reason) => call('refundAppointment', [id, reason], 'POST', `/appointments/${id}/refund`, { reason }),
};

// Sección 5: página pública de reservas
export const booking = {
  professional: (slug) => call('getPublicProfessional', [slug], 'GET', `/public/${enc(slug)}`),
  slots: (slug, month) => call('getPublicSlots', [slug, month], 'GET', `/public/${enc(slug)}/slots?${query({ month })}`),
  hold: (slug, data) => call('createHold', [slug, data], 'POST', `/public/${enc(slug)}/holds`, data),
  create: (slug, formData) => call('createAppointment', [slug, formData], 'POST', `/public/${enc(slug)}/appointments`, formData),
    status: (reference) => call('getBookingStatus', [reference], 'GET', `/public/bookings/${enc(reference)}`),
};

// Sección 6: enlaces únicos del cliente
export const links = {
  get: (token) => call('getLink', [token], 'GET', `/links/${enc(token)}`),
  attend: (token) => call('attendLink', [token], 'POST', `/links/${enc(token)}/attend`),
  cancel: (token) => call('cancelLink', [token], 'POST', `/links/${enc(token)}/cancel`),
  slots: (token) => call('getLinkSlots', [token], 'GET', `/links/${enc(token)}/slots`),
  reschedule: (token, data) => call('rescheduleLink', [token, data], 'POST', `/links/${enc(token)}/reschedule`, data),
};


// Sección 4.6: Mi cuenta
export const account = {
  get: () => call('getAccount', [], 'GET', '/account'),
  update: (data) => call('updateAccount', [data], 'PATCH', '/account', data),
  changeEmail: (data) => call('changeEmail', [data], 'PUT', '/account/email', data),
  changePassword: (data) => call('changePassword', [data], 'PUT', '/account/password', data),
  connectMercadoPago: () => call('connectMercadoPago', [], 'POST', '/account/mercadopago/connect'),
  disconnectMercadoPago: () => call('disconnectMercadoPago', [], 'DELETE', '/account/mercadopago'),
};