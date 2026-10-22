// Qupo · Página pública de reservas
import { WEEKDAYS, buildMonth, monthName, weekdayName, formatLong, toKey, fromKey } from '../calendar.js';
import { formatMoney, normalizeWhatsapp, isEmail } from '../ui.js';

/* ---------- Datos de ejemplo (se reemplazan por la API en la Fase 3) ---------- */
const PROFESSIONAL = {
  name: 'Estudio de ejemplo',
  service: 'Tatuaje',
  address: 'Av. Providencia 1234, Santiago',
  deposit: 15000,
  policy: { reschedules: 1, depositDays: 14, confirmHours: 24 },
};
const SLOT_TIMES = ['10:00', '11:30', '14:00', '15:30', '17:00'];
const MAX_MONTHS_AHEAD = 2;
const booked = new Set(); // horas "reservadas" durante esta sesión de prueba

/* ---------- Estado ---------- */
const now = new Date();
const view = { year: now.getFullYear(), month: now.getMonth() };
let selected = null; // { date, time }
let customer = null; // datos del formulario

/* ---------- Elementos ---------- */
const $ = (id) => document.getElementById(id);
const grid = $('calendar-grid');
const prevButton = $('prev-month');
const nextButton = $('next-month');
const modal = $('booking-modal');
const detailsForm = $('step-details');
const paymentForm = $('step-payment');

/* ---------- Horas disponibles de un día ---------- */
// Devuelve null si el día no tiene horas (pasado o domingo).
function getSlots(date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (date <= today || date.getDay() === 0) return null;

  return SLOT_TIMES.map((time, index) => ({
    time,
    busy: (date.getDate() + index) % 4 === 0 || booked.has(`${toKey(date)} ${time}`),
  }));
}

/* ---------- Calendario ---------- */
function renderCell(date) {
  if (!date) return '<div class="cal__cell cal__cell--empty"></div>';

  const head = `<div class="cal__day">${date.getDate()} <span class="cal__dayname">${weekdayName(date)}</span></div>`;
  const slots = getSlots(date);
  if (!slots) {
    return `<div class="cal__cell cal__cell--off">${head}<p class="cal__closed">Sin horas</p></div>`;
  }

  const key = toKey(date);
  const tickets = slots.map((slot) => {
    const isSelected = selected && toKey(selected.date) === key && selected.time === slot.time;
    const state = slot.busy ? ' ticket--busy' : isSelected ? ' ticket--selected' : '';
    return `<button type="button" class="ticket${state}" data-date="${key}" data-time="${slot.time}"${slot.busy ? ' disabled' : ''}>
      <span class="ticket__time">${slot.time}</span>
      <span class="ticket__meta">${slot.busy ? 'Ocupada' : 'Libre'}</span>
    </button>`;
  }).join('');

  return `<div class="cal__cell">${head}<div class="cal__slots">${tickets}</div></div>`;
}

function monthsFromNow() {
  return (view.year - now.getFullYear()) * 12 + view.month - now.getMonth();
}

function renderCalendar() {
  $('calendar-title').innerHTML = `${monthName(view.year, view.month)} <span>${view.year}</span>`;
  grid.innerHTML = buildMonth(view.year, view.month).map(renderCell).join('');
  prevButton.disabled = monthsFromNow() <= 0;
  nextButton.disabled = monthsFromNow() >= MAX_MONTHS_AHEAD;
}

function changeMonth(step) {
  view.month += step;
  if (view.month < 0) { view.month = 11; view.year -= 1; }
  if (view.month > 11) { view.month = 0; view.year += 1; }
  renderCalendar();
}

/* ---------- Ventana de reserva ---------- */
function showStep(id) {
  ['step-details', 'step-payment', 'step-done'].forEach((step) => {
    $(step).hidden = step !== id;
  });
}

function whenText() {
  return `${formatLong(selected.date)} a las ${selected.time}`;
}

function openModal() {
  document.querySelectorAll('[data-when]').forEach((el) => { el.textContent = whenText(); });
  detailsForm.reset();
  showErrors({});
  showStep('step-details');
  modal.hidden = false;
  document.body.classList.add('is-locked');
  $('fullName').focus();
}

function closeModal() {
  modal.hidden = true;
  document.body.classList.remove('is-locked');
  selected = null;
  renderCalendar();
  $('calendar-title').focus();
}

/* ---------- Paso 1: validar datos ---------- */
function validateDetails() {
  const form = detailsForm.elements;
  const errors = {};
  const whatsapp = normalizeWhatsapp(form.whatsapp.value);

  if (form.fullName.value.trim().length < 3) errors.fullName = 'Escribe tu nombre y apellido.';
  if (!whatsapp) errors.whatsapp = 'Escribe un número válido, por ejemplo +56 9 1234 5678.';
  if (!isEmail(form.email.value)) errors.email = 'Escribe un correo válido.';
  if (form.detail.value.trim().length < 10) errors.detail = 'Cuéntanos un poco más sobre lo que quieres.';

  return { errors, whatsapp };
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
  const { errors, whatsapp } = validateDetails();
  showErrors(errors);
  if (Object.keys(errors).length > 0) {
    detailsForm.querySelector('.field--error .field__input').focus();
    return;
  }

  const data = new FormData(detailsForm);
  customer = {
    fullName: data.get('fullName').trim(),
    whatsapp,
    email: data.get('email').trim(),
    channel: data.get('channel'),
  };
  renderPayment();
  showStep('step-payment');
});

/* ---------- Paso 2: abono y política ---------- */
function renderPayment() {
  const { reschedules, depositDays, confirmHours } = PROFESSIONAL.policy;
  $('deposit-amount').textContent = formatMoney(PROFESSIONAL.deposit);
  $('policy-list').innerHTML = [
    'Si no avisas, cancelas definitivamente o dejas vencer el abono, lo pierdes.',
    `Puedes reagendar ${reschedules} ${reschedules === 1 ? 'vez' : 'veces'} sin pagar de nuevo, dentro de ${depositDays} días desde la fecha de tu cita.`,
    `Si el profesional no confirma en ${confirmHours} horas, el abono se devuelve automáticamente.`,
    'Registramos si asistes a tus citas. Solo el profesional puede ver ese historial.',
  ].map((text) => `<li>${text}</li>`).join('');
  $('policy-accept').checked = false;
  $('policy-error').textContent = '';
}

paymentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!$('policy-accept').checked) {
    $('policy-error').textContent = 'Debes aceptar la política para continuar.';
    return;
  }

  const payButton = $('pay-button');
  payButton.disabled = true;
  payButton.textContent = 'Procesando pago…';
  await new Promise((resolve) => setTimeout(resolve, 900)); // simula la pasarela (Fase 4)

  booked.add(`${toKey(selected.date)} ${selected.time}`);
  renderDone();
  showStep('step-done');
  payButton.disabled = false;
  payButton.textContent = 'Pagar abono';
});

$('back-button').addEventListener('click', () => showStep('step-details'));

/* ---------- Paso 3: confirmación ---------- */
// Los datos del cliente se insertan con textContent para evitar inyección de HTML.
function renderSummary(target, rows) {
  target.replaceChildren();
  rows.forEach(([label, value]) => {
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    target.append(term, description);
  });
}

function renderDone() {
  renderSummary($('done-summary'), [
    ['Fecha y hora', whenText()],
    ['A nombre de', customer.fullName],
    ['Avisos por', customer.channel === 'whatsapp' ? `WhatsApp (${customer.whatsapp})` : `Correo (${customer.email})`],
    ['Abono pagado', formatMoney(PROFESSIONAL.deposit)],
  ]);
  $('next-steps').innerHTML = [
    `El profesional confirma tu hora en un máximo de ${PROFESSIONAL.policy.confirmHours} horas.`,
    'Cuando la confirme, recibirás los detalles de la cita y un botón para agregarla a tu calendario.',
    'Si no la confirma a tiempo, te devolvemos el abono automáticamente.',
  ].map((text) => `<li>${text}</li>`).join('');
}

/* ---------- Eventos ---------- */
grid.addEventListener('click', (event) => {
  const button = event.target.closest('.ticket');
  if (!button || button.disabled) return;
  selected = { date: fromKey(button.dataset.date), time: button.dataset.time };
  renderCalendar();
  openModal();
});

prevButton.addEventListener('click', () => changeMonth(-1));
nextButton.addEventListener('click', () => changeMonth(1));

modal.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeModal));
modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !modal.hidden) closeModal();
});

/* ---------- Inicio ---------- */
$('professional').innerHTML = `
  <span class="pro__name">${PROFESSIONAL.name}</span>
  <span class="pro__meta">${PROFESSIONAL.service}</span>
  <span class="pro__meta">${PROFESSIONAL.address}</span>`;
$('calendar-weekdays').innerHTML = WEEKDAYS.map((day) => `<div>${day}</div>`).join('');
renderCalendar();