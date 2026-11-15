// Qpo · Página pública de reservas
import { booking } from '../api.js';
import { WEEKDAYS, buildMonth, monthName, weekdayName, formatLong, toKey, fromKey, nowInChile } from '../calendar.js';
import { formatMoney, formatLead, normalizeWhatsapp, normalizeRut, formatRut, isEmail, renderSummary, policyLines, showApiError, setBusy } from '../ui.js';

const MAX_MONTHS_AHEAD = 5;                 // el mes actual y los 5 siguientes
const MAX_REFERENCE_BYTES = 5 * 1024 * 1024;

/* ---------- Elementos ---------- */
const $ = (id) => document.getElementById(id);
const grid = $('calendar-grid');
const prevButton = $('prev-month');
const nextButton = $('next-month');
const modal = $('booking-modal');
const detailsForm = $('step-details');
const paymentForm = $('step-payment');
const pageError = $('page-error');
const bookingError = $('booking-error');

// Crea un elemento. El texto siempre va como textContent (nunca como HTML).
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/* ---------- Enlace del profesional ---------- */
// La dirección pública será qpo.cl/{slug}.
// Mientras el servidor no tenga esa ruta, la página se abre con reservar.html?slug=...
function readSlug() {
  const fromQuery = new URLSearchParams(window.location.search).get('slug');
  if (fromQuery) return fromQuery;
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '');
  return path && path !== 'reservar.html' ? path : '';
}

/* ---------- Estado ---------- */
const slug = readSlug();
let professional = null;          // datos públicos del profesional (incluye su política)
const monthCache = new Map();     // "2026-11" -> Map("2026-11-05" -> [{ time, available }])
let selected = null;              // { date, time, holdId, expiresAt }
let customer = null;              // datos del formulario

const today = nowInChile();
const view = { year: today.getFullYear(), month: today.getMonth() };

const monthKey = () => `${view.year}-${String(view.month + 1).padStart(2, '0')}`;
const monthsFromNow = () => (view.year - today.getFullYear()) * 12 + view.month - today.getMonth();

/* ---------- Avisos ---------- */
function showPageError(error) {
  pageError.textContent = error.message;
  pageError.hidden = false;
  pageError.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function showNotFound() {
  $('professional').hidden = true;
  $('calendar-section').hidden = true;
  $('intro-text').hidden = true;
  $('not-found').hidden = false;
}

/* ---------- Calendario ---------- */
function renderCell(date, daySlots) {
  if (!date) return el('div', 'cal__cell cal__cell--empty');

  const key = toKey(date);
  const cell = el('div', 'cal__cell');
  const head = el('div', 'cal__day', `${date.getDate()} `);
  head.append(el('span', 'cal__dayname', weekdayName(date)));

  const slots = daySlots?.get(key) || [];
  if (slots.length === 0) {
    cell.classList.add('cal__cell--off');
    cell.append(head, el('p', 'cal__closed', daySlots ? 'Sin horas' : 'Cargando…'));
    return cell;
  }

  const box = el('div', 'cal__slots');
  slots.forEach((slot) => {
    const isSelected = selected && toKey(selected.date) === key && selected.time === slot.time;
    const state = !slot.available ? ' ticket--busy' : isSelected ? ' ticket--selected' : '';
    const ticket = el('button', `ticket${state}`);
    ticket.type = 'button';
    ticket.dataset.date = key;
    ticket.dataset.time = slot.time;
    ticket.disabled = !slot.available;
    ticket.append(el('span', 'ticket__time', slot.time), el('span', 'ticket__meta', slot.available ? 'Libre' : 'Ocupada'));
    box.append(ticket);
  });

  cell.append(head, box);
  return cell;
}

function renderCalendar() {
  $('calendar-title').replaceChildren(`${monthName(view.year, view.month)} `, el('span', '', String(view.year)));
  const daySlots = monthCache.get(monthKey());
  grid.replaceChildren(...buildMonth(view.year, view.month).map((date) => renderCell(date, daySlots)));
  prevButton.disabled = monthsFromNow() <= 0;
  nextButton.disabled = monthsFromNow() >= MAX_MONTHS_AHEAD;
}

// Pide a la API las horas del mes visible (o usa las que ya tiene)
async function loadMonth({ force = false } = {}) {
  const key = monthKey();
  if (force) monthCache.delete(key);
  renderCalendar();
  if (monthCache.has(key)) return;

  try {
    const { days } = await booking.slots(slug, key);
    monthCache.set(key, new Map(days.map((day) => [day.date, day.slots])));
  } catch (error) {
    showPageError(error);
    return;
  }
  if (key === monthKey()) renderCalendar();
}

function changeMonth(step) {
  view.month += step;
  if (view.month < 0) { view.month = 11; view.year -= 1; }
  if (view.month > 11) { view.month = 0; view.year += 1; }
  loadMonth();
}

/* ---------- Tiempo del bloqueo de la hora ---------- */
const WARNING_SECONDS = 120; // en los últimos 2 minutos el aviso se pone rojo
let holdTimer = null;
let holdExpired = false;

function stopHoldTimer() {
  clearInterval(holdTimer);
  holdTimer = null;
}

function expireHold() {
  stopHoldTimer();
  holdExpired = true;
  $('hold-timer').hidden = true;
  showStep('step-expired');
  $('expired-close').focus();
}

// Se calcula desde expiresAt (lo envía la API), no contando segundos,
// así sigue siendo exacto aunque la pestaña quede en segundo plano
function updateHoldTimer() {
  const left = Math.max(0, Math.round((new Date(selected.expiresAt) - Date.now()) / 1000));
  const timer = $('hold-timer');
  timer.textContent = `Tu hora está reservada por ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} min`;
  timer.classList.toggle('hold-timer--low', left <= WARNING_SECONDS);

  if (left > 0) return;
  // Si justo se está pagando, se espera la respuesta de la API
  if ($('pay-button').disabled) {
    stopHoldTimer();
    return;
  }
  expireHold();
}

function startHoldTimer() {
  stopHoldTimer();
  holdExpired = false;
  $('hold-timer').hidden = false;
  updateHoldTimer();
  holdTimer = setInterval(updateHoldTimer, 1000);
}

/* ---------- Ventana de reserva ---------- */
function showStep(id) {
    ['step-details', 'step-payment', 'step-done', 'step-expired'].forEach((step) => {
    $(step).hidden = step !== id;
  });
}

function whenText() {
  return `${formatLong(selected.date)} a las ${selected.time}`;
}

function openModal() {
  document.querySelectorAll('[data-when]').forEach((node) => { node.textContent = whenText(); });
  detailsForm.reset();
  $('rut-field').hidden = false;
  $('no-rut-hint').hidden = true;
  showErrors({});
  bookingError.hidden = true;
  showStep('step-details');
  startHoldTimer();
  modal.hidden = false;
  document.body.classList.add('is-locked');
  $('fullName').focus();
}

function closeModal() {
  // Si se reservó o se acabó el tiempo, el mes cambió: se vuelve a pedir
  const mustRefresh = !$('step-done').hidden || holdExpired;
  stopHoldTimer();
  $('hold-timer').hidden = true;
  modal.hidden = true;
  document.body.classList.remove('is-locked');
  selected = null;
  customer = null;
  holdExpired = false;
  loadMonth({ force: mustRefresh });
  $('calendar-title').focus();
}

/* ---------- Paso 1: datos del cliente ---------- */
function validateDetails() {
  const form = detailsForm.elements;
  const errors = {};
  const whatsapp = normalizeWhatsapp(form.whatsapp.value);
  const noRut = form.noRut.checked;
  const rut = noRut ? null : normalizeRut(form.rut.value);
  const reference = form.reference.files[0];

  if (form.fullName.value.trim().length < 3) errors.fullName = 'Escribe tu nombre y apellido.';
  if (!noRut) {
    if (form.rut.value.trim() === '') errors.rut = 'Escribe tu RUT, o marca "No tengo RUT chileno".';
    else if (!rut) errors.rut = 'Revisa tu RUT: el dígito verificador no coincide.';
  }
  if (!whatsapp) errors.whatsapp = 'Escribe un número válido, por ejemplo +56 9 1234 5678.';
  if (!isEmail(form.email.value)) errors.email = 'Escribe un correo válido.';
  if (form.detail.value.trim().length < 10) errors.detail = 'Cuéntanos un poco más sobre lo que quieres.';
  if (reference && !reference.type.startsWith('image/')) errors.reference = 'El archivo debe ser una imagen.';
  else if (reference && reference.size > MAX_REFERENCE_BYTES) errors.reference = 'La imagen pesa más de 5 MB.';

  return { errors, whatsapp, rut, noRut };
}

function showErrors(errors) {
  detailsForm.querySelectorAll('[data-field]').forEach((field) => {
    const message = errors[field.dataset.field];
    field.classList.toggle('field--error', Boolean(message));
    field.querySelector('.field__error').textContent = message || '';
    field.querySelector('.field__input').setAttribute('aria-invalid', String(Boolean(message)));
  });
}

detailsForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const { errors, whatsapp, rut, noRut } = validateDetails();
  showErrors(errors);
  if (Object.keys(errors).length > 0) {
    detailsForm.querySelector('.field--error .field__input').focus();
    return;
  }

  const data = new FormData(detailsForm);
  const reference = detailsForm.elements.reference.files[0];
  customer = {
    fullName: data.get('fullName').trim(),
    rut,
    noRut,
    whatsapp,
    email: data.get('email').trim(),
    instagram: data.get('instagram').trim(),
    channel: data.get('channel'),
    detail: data.get('detail').trim(),
    reference: reference && reference.size > 0 ? reference : null,
  };
  renderPayment();
  showStep('step-payment');
});

/* ---------- Paso 2: abono y política ---------- */
function renderPayment() {
  const { policy } = professional;
  $('payment-title').textContent = policy.requiresDeposit ? 'Revisa y paga tu abono' : 'Revisa y confirma tu reserva';
  $('deposit-box').hidden = !policy.requiresDeposit;
  $('pay-button').textContent = policy.requiresDeposit ? 'Pagar abono' : 'Reservar hora';
  $('deposit-amount').textContent = policy.deposit ? formatMoney(policy.deposit) : '';
  $('policy-list').replaceChildren(...policyLines(policy).map((text) => el('li', '', text)));
  $('policy-accept').checked = false;
  $('policy-error').textContent = '';
  bookingError.hidden = true;
}

paymentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!$('policy-accept').checked) {
    $('policy-error').textContent = 'Debes aceptar la política para continuar.';
    return;
  }
  $('policy-error').textContent = '';
  bookingError.hidden = true;

  // Los datos se envían como formulario porque pueden incluir una imagen
  const body = new FormData();
  body.append('holdId', selected.holdId);
  body.append('fullName', customer.fullName);
  if (customer.rut) body.append('rut', customer.rut);
  else body.append('noRut', 'true');
  body.append('whatsapp', customer.whatsapp);
  body.append('email', customer.email);
  body.append('instagram', customer.instagram);
  body.append('channel', customer.channel);
  body.append('detail', customer.detail);
  if (customer.reference) body.append('reference', customer.reference);
  body.append('acceptedPolicy', 'true');

  const { requiresDeposit } = professional.policy;
  const payButton = $('pay-button');
  setBusy(payButton, true, requiresDeposit ? 'Procesando pago…' : 'Reservando…');

  try {
    const { paymentUrl } = await booking.create(slug, body);
    if (paymentUrl) {
      // Con el backend real: se va a la pasarela, que luego vuelve a la pantalla de retorno
      window.location.href = paymentUrl;
      return;
    }
    stopHoldTimer();
    $('hold-timer').hidden = true;
    renderDone();
    showStep('step-done');
    } catch (error) {
    if (error.code === 'HOLD_EXPIRED') expireHold();
    else showApiError(null, error, bookingError);
  } finally {
    setBusy(payButton, false);
  }
});

$('back-button').addEventListener('click', () => showStep('step-details'));

// "No tengo RUT chileno": se oculta el campo y se identifica por WhatsApp
detailsForm.elements.noRut.addEventListener('change', () => {
  const noRut = detailsForm.elements.noRut.checked;
  $('rut-field').hidden = noRut;
  $('no-rut-hint').hidden = !noRut;
  if (noRut) showErrors({});
});

// Al salir del campo, el RUT se muestra con puntos y guion
detailsForm.elements.rut.addEventListener('blur', () => {
  const rut = normalizeRut(detailsForm.elements.rut.value);
  if (rut) detailsForm.elements.rut.value = formatRut(rut);
});

/* ---------- Paso 3: confirmación ---------- */
function renderDone() {
  const { requiresDeposit, deposit, confirmHours } = professional.policy;
  renderSummary($('done-summary'), [
    ['Fecha y hora', whenText()],
    ['A nombre de', customer.fullName],
    ...(customer.rut ? [['RUT', formatRut(customer.rut)]] : []),
    ['Avisos por', customer.channel === 'whatsapp'
      ? `WhatsApp (${customer.whatsapp}) y correo (${customer.email})`
      : `Correo (${customer.email})`],
    ...(requiresDeposit ? [['Abono pagado', formatMoney(deposit)]] : []),
  ]);
  $('next-steps').replaceChildren(...[
    `El profesional confirma tu hora en un máximo de ${confirmHours} ${confirmHours === 1 ? 'hora' : 'horas'}.`,
    'Cuando la confirme, recibirás los detalles de la cita y un botón para agregarla a tu calendario.',
    requiresDeposit
      ? 'Si no la confirma a tiempo, te devolvemos el abono automáticamente.'
      : 'Si no la confirma a tiempo, la reserva se cancela y te avisamos.',
  ].map((text) => el('li', '', text)));
}

/* ---------- Eventos ---------- */
// Al elegir una hora, se bloquea unos minutos mientras la persona completa la reserva
grid.addEventListener('click', async (event) => {
  const button = event.target.closest('.ticket');
  if (!button || button.disabled) return;

  pageError.hidden = true;
  grid.querySelectorAll('.ticket').forEach((ticket) => { ticket.disabled = true; });
  button.classList.add('ticket--selected');

  try {
    const { holdId, expiresAt } = await booking.hold(slug, { date: button.dataset.date, time: button.dataset.time });
    selected = { date: fromKey(button.dataset.date), time: button.dataset.time, holdId, expiresAt };
    renderCalendar();
    openModal();
  } catch (error) {
    showPageError(error);
    loadMonth({ force: true }); // la hora pudo ser tomada por otra persona
  }
});

prevButton.addEventListener('click', () => changeMonth(-1));
nextButton.addEventListener('click', () => changeMonth(1));

modal.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeModal));
modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !modal.hidden) closeModal();
});

/* ---------- Inicio ---------- */
function renderProfessional() {
  const box = $('professional');
  box.replaceChildren(el('span', 'pro__name', professional.businessName));
  if (professional.service) box.append(el('span', 'pro__meta', professional.service));
  box.append(el('span', 'pro__meta', professional.policy.address));
}

async function init() {
  $('calendar-weekdays').innerHTML = WEEKDAYS.map((day) => `<div>${day}</div>`).join('');

  if (!slug) {
    showNotFound();
    return;
  }

  try {
    professional = await booking.professional(slug);
  } catch (error) {
    if (error.status === 404) showNotFound();
    else showPageError(error);
    return;
  }

  document.title = `Reserva con ${professional.businessName} · Qpo`;
  renderProfessional();
    const leadText = professional.minLeadHours
    ? ` Se muestran las horas que empiezan al menos ${formatLead(professional.minLeadHours)} después de ahora, para que el profesional alcance a confirmar tu reserva.`
    : '';
  $('intro-text').textContent = (professional.policy.requiresDeposit
    ? 'Elige un día y una hora disponibles. Para asegurar tu hora pagas un abono, que define el profesional.'
    : 'Elige un día y una hora disponibles. Esta reserva no requiere abono.') + leadText;
  if (professional.policy.formGuide) $('detail').placeholder = professional.policy.formGuide;

  loadMonth();
}

init();