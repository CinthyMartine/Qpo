// Qupo · Mi cuenta del profesional
import { account } from '../api.js';
import { isEmail, showFieldErrors, showApiError, setBusy, setupPasswordToggles, publicUrl } from '../ui.js';
import { setupProfessionalPage } from '../session.js';

setupPasswordToggles();

const $ = (id) => document.getElementById(id);
const pageError = $('page-error');
const businessForm = $('business-form');
const emailForm = $('email-form');
const passwordForm = $('password-form');

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

let slug = '';
let currentEmail = '';

/* ---------- Avisos ---------- */
function showPageError(error) {
  showApiError(null, error, pageError);
  pageError.scrollIntoView({ behavior: 'smooth', block: 'center' });
  pageError.focus({ preventScroll: true });
}

// Si el error trae campos del formulario, van bajo cada campo; si no, arriba de la página
function showFormError(form, error) {
  if (Object.keys(error.fields || {}).length > 0) showApiError(form, error, pageError);
  else showPageError(error);
}

function showSaved(id) {
  const box = $(id);
  box.hidden = false;
  setTimeout(() => { box.hidden = true; }, 5000);
}

/* ---------- Datos de la cuenta ---------- */
function fillAccount({ professional, mercadoPago }) {
  businessForm.elements.businessName.value = professional.businessName;
  businessForm.elements.service.value = professional.service || '';
  $('service-missing').hidden = Boolean(professional.service);

  currentEmail = professional.email;
  emailForm.elements.email.value = professional.email;

  slug = professional.slug;
    $('public-link').textContent = publicUrl(slug);

  if (mercadoPago) renderMercadoPago(mercadoPago);
}

/* ---------- Mercado Pago ---------- */
function renderMercadoPago({ connected, accountEmail }) {
  const status = $('mp-status');
  status.className = connected ? 'badge badge--ok' : 'badge badge--pending';
  status.textContent = connected ? 'Conectado' : 'No conectado';
  $('mp-detail').textContent = connected
    ? (accountEmail ? `Cuenta: ${accountEmail}` : '')
    : 'Sin una cuenta conectada no puedes cobrar abonos.';
  $('mp-connect').hidden = connected;
  $('mp-disconnect').hidden = !connected;
}

function showMpMessage(text, tone = '') {
  const box = $('mp-message');
  box.className = tone ? `alert alert--${tone}` : 'alert';
  box.textContent = text;
  box.hidden = false;
}

/* ---------- Tu negocio ---------- */
businessForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  pageError.hidden = true;
  $('business-saved').hidden = true;

  const businessName = businessForm.elements.businessName.value.trim();
  const service = businessForm.elements.service.value.trim();
  const errors = {};
  if (businessName.length < 2 || businessName.length > 60) errors.businessName = 'Escribe el nombre de tu negocio (máximo 60 caracteres).';
  if (service.length < 3) errors.service = 'Escribe tu rubro, por ejemplo "Tatuajes" o "Peluquería".';
  else if (service.length > 40) errors.service = 'Usa un nombre más corto (máximo 40 caracteres).';
  showFieldErrors(businessForm, errors);
  if (Object.keys(errors).length > 0) return;

  const button = $('business-button');
  setBusy(button, true, 'Guardando…');
  try {
    const result = await account.update({ businessName, service });
    fillAccount(result);
    // El nombre del encabezado también cambia
    const headerName = $('session-name');
    if (headerName) headerName.textContent = result.professional.businessName;
    showSaved('business-saved');
  } catch (error) {
    showFormError(businessForm, error);
  } finally {
    setBusy(button, false);
  }
});

$('copy-link').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText(publicUrl(slug));
    button.textContent = 'Copiado';
  } catch {
    button.textContent = 'No se pudo copiar';
  }
  setTimeout(() => { button.textContent = 'Copiar enlace'; }, 2000);
});

// Conectar: la API entrega la dirección de autorización de Mercado Pago y se va ahí.
// Al terminar, Mercado Pago vuelve al backend, que guarda el token y redirige a
// cuenta.html?mp=conectado (o cancelado / error).
$('mp-connect').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  $('mp-message').hidden = true;
  setBusy(button, true, 'Conectando…');
  try {
    const { authUrl } = await account.connectMercadoPago();
    window.location.href = authUrl;
  } catch (error) {
    setBusy(button, false);
    if (error.code === 'NOT_IMPLEMENTED') {
      showMpMessage('La conexión con Mercado Pago estará disponible pronto.');
    } else {
      showMpMessage(error.message, 'warn');
    }
  }
});

$('mp-disconnect').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  $('mp-message').hidden = true;
  setBusy(button, true, 'Desconectando…');
  try {
    fillAccount(await account.disconnectMercadoPago());
    showMpMessage('Desconectaste tu cuenta de Mercado Pago. Mientras no conectes otra, no podrás cobrar abonos.');
  } catch (error) {
    showMpMessage(error.message, 'warn');
  } finally {
    setBusy(button, false);
  }
});

// Mensaje al volver de Mercado Pago (?mp=conectado | cancelado | error)
function showMercadoPagoReturn() {
  const result = new URLSearchParams(window.location.search).get('mp');
  const messages = {
    conectado: ['¡Listo! Tu cuenta de Mercado Pago quedó conectada.', 'ok'],
    cancelado: ['No se conectó tu cuenta: cancelaste la autorización en Mercado Pago.', ''],
    error: ['No pudimos conectar tu cuenta de Mercado Pago. Inténtalo de nuevo.', 'warn'],
  };
  if (!messages[result]) return;

  showMpMessage(...messages[result]);
  // Se limpia la dirección para que el mensaje no vuelva a salir al recargar
  window.history.replaceState(null, '', window.location.pathname);
}

/* ---------- Correo ---------- */
emailForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  pageError.hidden = true;
  $('email-saved').hidden = true;

  const email = emailForm.elements.email.value.trim().toLowerCase();
  const currentPassword = emailForm.elements.currentPassword.value;
  const errors = {};
  if (!isEmail(email)) errors.email = 'Escribe un correo válido.';
  else if (email === currentEmail) errors.email = 'Ese ya es tu correo. Escribe el nuevo.';
  if (currentPassword === '') errors.currentPassword = 'Escribe tu contraseña actual.';
  showFieldErrors(emailForm, errors);
  if (Object.keys(errors).length > 0) return;

  const button = $('email-button');
  setBusy(button, true, 'Guardando…');
  try {
    const result = await account.changeEmail({ email, currentPassword });
    fillAccount(result);
    emailForm.elements.currentPassword.value = '';
    showSaved('email-saved');
  } catch (error) {
    showFormError(emailForm, error);
  } finally {
    setBusy(button, false);
  }
});

/* ---------- Contraseña ---------- */
passwordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  pageError.hidden = true;
  $('password-saved').hidden = true;

  const values = passwordForm.elements;
  const currentPassword = values.currentPassword.value;
  const newPassword = values.newPassword.value;
  const errors = {};
  if (currentPassword === '') errors.currentPassword = 'Escribe tu contraseña actual.';
  if (!PASSWORD_RULE.test(newPassword)) errors.newPassword = 'Usa al menos 8 caracteres, con letras y números.';
  else if (newPassword === currentPassword) errors.newPassword = 'La contraseña nueva debe ser distinta de la actual.';
  if (values.newPasswordConfirm.value !== newPassword) errors.newPasswordConfirm = 'Las contraseñas no coinciden.';
  showFieldErrors(passwordForm, errors);
  if (Object.keys(errors).length > 0) return;

  const button = $('password-button');
  setBusy(button, true, 'Guardando…');
  try {
    await account.changePassword({ currentPassword, newPassword });
    passwordForm.reset();
    showSaved('password-saved');
  } catch (error) {
    showFormError(passwordForm, error);
  } finally {
    setBusy(button, false);
  }
});

/* ---------- Inicio ---------- */
async function init() {
  try {
    fillAccount(await account.get());
  } catch (error) {
    showPageError(error);
  }
}

setupProfessionalPage();
showMercadoPagoReturn();
init();