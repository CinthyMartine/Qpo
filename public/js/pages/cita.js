// Qupo · Página de la cita (enlace único del recordatorio)
import { formatLong, toKey, fromKey, googleCalendarUrl } from '../calendar.js';
import { formatMoney, renderSummary } from '../ui.js';

/* ---------- Datos de ejemplo (se reemplazan por la API en la Fase 3) ---------- */
const PROFESSIONAL = {
  name: 'Estudio de ejemplo',
  service: 'Tatuaje',
  address: 'Av. Providencia 1234, Santiago',
  deposit: 15000,
  policy: { requiresDeposit: true, reschedules: 1, rescheduleDays: 14 },
};
const SLOT_TIMES = ['10:00', '11:30', '14:00', '15:30', '17:00'];
const DURATION_MINUTES = 90;

const params = new URLSearchParams(window.location.search);

function daysFromNow(days, time) {
  const date = new Date();
  const [hours, minutes] = time.split(':').map(Number);
  date.setDate(date.getDate() + days);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

const appointment = {
  start: daysFromNow(5, '11:30'),
  status: 'confirmed', // confirmed | attended | cancelled | rescheduled
  reschedulesLeft: params.get('reagendos') === '0' ? 0 : PROFESSIONAL.policy.reschedules,
};

const STATUS_BADGE = {
  confirmed: ['badge badge--info', 'Confirmada'],
  attended: ['badge badge--ok', 'Asistencia confirmada'],
  cancelled: ['badge badge--warn', 'Cancelada'],
  rescheduled: ['badge badge--info', 'Reagendada'],
};

let newSlot = null; // fecha y hora elegidas al reagendar

/* ---------- Elementos ---------- */
const $ = (id) => document.getElementById(id);
const cancelModal = $('cancel-modal');

/* ---------- Utilidades ---------- */
function timeText(date) {
  return date.toTimeString().slice(0, 5);
}

function whenText(date = appointment.start) {
  return `${formatLong(date)} a las ${timeText(date)}`;
}

/* ---------- Detalle de la cita ---------- */
function renderAppointment() {
  const [className, label] = STATUS_BADGE[appointment.status];
  const badge = $('status-badge');
  badge.className = className;
  badge.textContent = label;

  renderSummary($('appointment-summary'), [
  ['Profesional', PROFESSIONAL.name],
  ['Fecha y hora', whenText()],
  ['Dirección', PROFESSIONAL.address],
  ...(PROFESSIONAL.policy.requiresDeposit ? [['Abono pagado', formatMoney(PROFESSIONAL.deposit)]] : []),
]);
$('resched-note').textContent = PROFESSIONAL.policy.requiresDeposit
  ? 'No pagas de nuevo. Solo se muestran las horas libres dentro del plazo para reagendar.'
  : 'Solo se muestran las horas libres dentro del plazo para reagendar.';

  const canAct = appointment.status === 'confirmed';
  $('actions').hidden = !canAct;

  const left = appointment.reschedulesLeft;
  $('btn-reschedule').disabled = left === 0;
  $('reschedule-hint').textContent = left === 0
    ? 'Ya usaste todos tus reagendamientos.'
    : `Te ${left === 1 ? 'queda 1 reagendamiento' : `quedan ${left} reagendamientos`}.`;
}

/* ---------- Resultado de una acción ---------- */
function showResult(kind) {
  const messages = {
    attended: ['alert alert--ok', `¡Listo! Confirmaste tu asistencia. Te esperamos el ${whenText()}.`],
    cancelled: ['alert alert--warn', PROFESSIONAL.policy.requiresDeposit
  ? 'Tu cita quedó cancelada y el abono no se devuelve, según la política de reserva.'
  : 'Tu cita quedó cancelada.'],
rescheduled: ['alert alert--ok', `Tu cita se movió al ${whenText()}.` +
  (PROFESSIONAL.policy.requiresDeposit ? ' No pagaste de nuevo.' : '') +
   ` Este enlace ya no se puede volver a usar.`],
  };
  const [className, text] = messages[kind];
  const box = $('result');
  box.replaceChildren();

  const alert = document.createElement('p');
  alert.className = className;
  alert.textContent = text;
  box.append(alert);

  if (kind !== 'cancelled') {
    const link = document.createElement('a');
    link.className = 'btn btn--primary';
    link.textContent = 'Agregar a Google Calendar';
    link.target = '_blank';
    link.rel = 'noopener';
    link.href = googleCalendarUrl({
      title: `${PROFESSIONAL.service} en ${PROFESSIONAL.name}`,
      start: appointment.start,
      durationMinutes: DURATION_MINUTES,
      location: PROFESSIONAL.address,
      details: 'Reserva hecha con Qupo.',
    });
    box.append(link);
  }

  box.hidden = false;
  box.focus();
}

/* ---------- Asistiré ---------- */
$('btn-attend').addEventListener('click', () => {
  appointment.status = 'attended';
  renderAppointment();
  showResult('attended');
});

/* ---------- Cancelar ---------- */
function openCancel() {
  $('cancel-warning').hidden = !PROFESSIONAL.policy.requiresDeposit;
  $('cancel-deposit').textContent = formatMoney(PROFESSIONAL.deposit);
  cancelModal.hidden = false;
  document.body.classList.add('is-locked');
  $('btn-confirm-cancel').focus();
}

function closeCancel() {
  cancelModal.hidden = true;
  document.body.classList.remove('is-locked');
}

$('btn-cancel').addEventListener('click', openCancel);
cancelModal.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeCancel));
cancelModal.addEventListener('click', (event) => { if (event.target === cancelModal) closeCancel(); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !cancelModal.hidden) closeCancel();
});

$('btn-confirm-cancel').addEventListener('click', () => {
  closeCancel();
  appointment.status = 'cancelled';
  renderAppointment();
  showResult('cancelled');
});

/* ---------- Reagendar ---------- */
// Días con horas libres: desde mañana hasta que venza el abono
// (los días de vigencia se cuentan desde la fecha de la cita original).
function getRescheduleDays() {
  const first = new Date();
  first.setHours(0, 0, 0, 0);
  first.setDate(first.getDate() + 1);

  const last = new Date(appointment.start);
  last.setHours(0, 0, 0, 0);
  last.setDate(last.getDate() + PROFESSIONAL.policy.rescheduleDays);

  const currentKey = toKey(appointment.start);
  const currentTime = timeText(appointment.start);
  const days = [];

  for (const day = new Date(first); day <= last; day.setDate(day.getDate() + 1)) {
    if (day.getDay() === 0) continue; // domingo cerrado
    const times = SLOT_TIMES.filter((time, index) => {
      const busy = (day.getDate() + index) % 4 === 0;
      const isCurrent = toKey(day) === currentKey && time === currentTime;
      return !busy && !isCurrent;
    });
    if (times.length > 0) days.push({ date: new Date(day), times });
  }
  return days;
}

function renderRescheduleDays() {
  $('resched-days').innerHTML = getRescheduleDays().map(({ date, times }) => `
    <div class="resched__day">
      <h3 class="resched__date">${formatLong(date)}</h3>
      <div class="resched__slots">
        ${times.map((time) => `
          <button type="button" class="ticket" data-date="${toKey(date)}" data-time="${time}">
            <span class="ticket__time">${time}</span>
            <span class="ticket__meta">Libre</span>
          </button>`).join('')}
      </div>
    </div>`).join('');
}

$('btn-reschedule').addEventListener('click', () => {
  newSlot = null;
  $('resched-chosen').textContent = '';
  $('btn-confirm-resched').disabled = true;
  renderRescheduleDays();
  $('reschedule-panel').hidden = false;
  $('reschedule-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

$('resched-days').addEventListener('click', (event) => {
  const button = event.target.closest('.ticket');
  if (!button) return;

  $('resched-days').querySelectorAll('.ticket--selected').forEach((el) => el.classList.remove('ticket--selected'));
  button.classList.add('ticket--selected');

  const [hours, minutes] = button.dataset.time.split(':').map(Number);
  const date = fromKey(button.dataset.date);
  date.setHours(hours, minutes, 0, 0);
  newSlot = date;

  $('resched-chosen').textContent = `Nuevo horario: ${whenText(date)}`;
  $('btn-confirm-resched').disabled = false;
});

$('btn-back').addEventListener('click', () => {
  $('reschedule-panel').hidden = true;
});

$('btn-confirm-resched').addEventListener('click', () => {
  if (!newSlot) return;
  appointment.start = newSlot;
  appointment.reschedulesLeft -= 1;
  appointment.status = 'rescheduled';
  $('reschedule-panel').hidden = true;
  renderAppointment();
  showResult('rescheduled');
});

/* ---------- Inicio ---------- */
if (params.get('estado') === 'usado') {
  $('appointment').hidden = true;
  $('state-used').hidden = false;
} else {
  renderAppointment();
}