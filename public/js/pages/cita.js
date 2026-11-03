// Qpo · Página de la cita (enlace único del recordatorio)
import { links } from '../api.js';
import { formatLong, toChileDate, fromKey, googleCalendarUrl } from '../calendar.js';
import { formatMoney, renderSummary, setBusy } from '../ui.js';

const STATUS_BADGE = {
  confirmed: ['badge badge--info', 'Confirmada'],
  attended: ['badge badge--ok', 'Asistencia confirmada'],
  cancelled_client: ['badge badge--warn', 'Cancelada'],
};
const OPEN_STATUSES = ['confirmed', 'attended'];

// Pantallas para cuando el enlace no se puede usar
const UNAVAILABLE = {
  LINK_USED: ['Este enlace ya fue usado', 'Por seguridad, cada enlace sirve para un solo cambio.'],
  LINK_EXPIRED: ['Este enlace ya venció', 'La fecha de la cita ya pasó o la cita ya no está activa.'],
  NOT_FOUND: ['Este enlace no es válido', 'Revisa que el enlace esté completo, tal como te llegó en el mensaje.'],
};

/* ---------- Elementos y utilidades ---------- */
const $ = (id) => document.getElementById(id);
const cancelModal = $('cancel-modal');
const pageError = $('page-error');

// Crea un elemento. El texto siempre va como textContent (nunca como HTML).
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function timeText(date) {
  return date.toTimeString().slice(0, 5);
}

/* ---------- Estado ---------- */
const params = new URLSearchParams(window.location.search);
const token = params.get('t') || '';
const action = params.get('accion'); // botón que presionó en el mensaje: asistir, reagendar o cancelar
let detail = null;      // { appointment, professional, depositAmount } (lo envía la API)
let linkUsed = false;   // cancelar o reagendar gastan el enlace
let newSlot = null;     // { date: "2026-11-05", time: "10:00" } al reagendar

const hasDeposit = () => detail.depositAmount !== null && detail.depositAmount !== undefined;
const startDate = () => toChileDate(detail.appointment.start); // hora de Chile
const changeDeadline = () => toChileDate(detail.appointment.changeDeadline);
const isLimitPassed = () => new Date() > new Date(detail.appointment.changeDeadline);

function whenText(date = startDate()) {
  return `${formatLong(date)} a las ${timeText(date)}`;
}

/* ---------- Errores ---------- */
function showUnavailable(code) {
  const [title, text] = UNAVAILABLE[code] || UNAVAILABLE.NOT_FOUND;
  $('unavailable-title').textContent = title;
  $('unavailable-text').textContent = text;
  $('appointment').hidden = true;
  $('reschedule-panel').hidden = true;
  $('state-unavailable').hidden = false;
}

function showPageError(error) {
  pageError.textContent = error.message;
  pageError.hidden = false;
  pageError.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function handleError(error) {
  if (error.status === 404 || error.status === 410) showUnavailable(error.code);
  else showPageError(error);
}

/* ---------- Detalle de la cita ---------- */
function renderAppointment() {
  const { appointment, professional } = detail;

  const [className, label] = STATUS_BADGE[appointment.status] || ['badge', 'Cita'];
  const badge = $('status-badge');
  badge.className = className;
  badge.textContent = label;

  renderSummary($('appointment-summary'), [
    ['Profesional', professional.businessName],
    ...(professional.service ? [['Servicio', professional.service]] : []),
    ['Fecha y hora', whenText()],
    ['Dirección', professional.address],
    ...(professional.instructions ? [['Indicaciones', professional.instructions]] : []),
    ...(hasDeposit() ? [['Abono pagado', formatMoney(detail.depositAmount)]] : []),
  ]);

  $('resched-note').textContent = hasDeposit()
    ? 'No pagas de nuevo. Solo se muestran las horas libres dentro del plazo para reagendar.'
    : 'Solo se muestran las horas libres dentro del plazo para reagendar.';

  // Después de "Asistiré" se puede seguir cancelando o reagendando
  const canAct = OPEN_STATUSES.includes(appointment.status) && !linkUsed;
  $('actions').hidden = !canAct;
  $('btn-attend').hidden = appointment.status === 'attended';
  $('appointment').querySelector('.appt__ask').textContent = appointment.status === 'attended'
    ? '¿Necesitas cambiar algo?'
    : '¿Podrás asistir?';

    const left = appointment.reschedulesLeft;
  const limitPassed = isLimitPassed();
  $('btn-reschedule').disabled = left <= 0 || limitPassed;

  let hint;
  if (limitPassed) {
    hint = `El plazo para reagendar terminó el ${whenText(changeDeadline())}.`;
  } else if (left <= 0) {
    hint = `Ya usaste todos tus reagendamientos. Puedes cancelar a tiempo hasta el ${whenText(changeDeadline())}.`;
  } else {
    hint = `Te ${left === 1 ? 'queda 1 reagendamiento' : `quedan ${left} reagendamientos`}. ` +
      `Puedes reagendar o cancelar hasta el ${whenText(changeDeadline())}.`;
  }
  $('reschedule-hint').textContent = hint;
}

/* ---------- Resultado de una acción ---------- */
function calendarLink() {
  const { appointment, professional } = detail;
  const link = el('a', 'btn btn--primary', 'Agregar a Google Calendar');
  link.target = '_blank';
  link.rel = 'noopener';
  link.href = googleCalendarUrl({
    title: `${professional.service || 'Cita'} en ${professional.businessName}`,
    start: startDate(),
    durationMinutes: appointment.durationMinutes,
    location: professional.address,
    details: 'Reserva hecha con Qpo.',
  });
  return link;
}

function showResult(kind) {
  const messages = {
    attended: ['alert alert--ok', `¡Listo! Confirmaste tu asistencia. Te esperamos el ${whenText()}.`],
    cancelled: ['alert alert--warn', hasDeposit()
      ? 'Tu cita quedó cancelada y el abono no se devuelve, según la política de reserva.'
      : 'Tu cita quedó cancelada.'],
    rescheduled: ['alert alert--ok', `Tu cita se movió al ${whenText()}.` +
      (hasDeposit() ? ' No pagaste de nuevo.' : '') +
      ' Este enlace ya no se puede volver a usar.'],
  };

  const [className, text] = messages[kind];
  const box = $('result');
  box.replaceChildren(el('p', className, text));

  if (kind === 'rescheduled') {
    box.append(el('p', 'appt__hint', 'Si ya habías agregado la cita a tu calendario, borra el evento anterior y agrega el nuevo.'));
  }
  if (kind !== 'cancelled') box.append(calendarLink());

  box.hidden = false;
  box.focus();
}

/* ---------- Asistiré ---------- */
$('btn-attend').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  pageError.hidden = true;
  setBusy(button, true, 'Confirmando…');
  try {
    detail = await links.attend(token);
    renderAppointment();
    showResult('attended');
  } catch (error) {
    handleError(error);
  } finally {
    setBusy(button, false);
  }
});

/* ---------- Cancelar ---------- */
function openCancel() {
  $('cancel-warning').hidden = !hasDeposit();
  $('cancel-no-deposit').hidden = hasDeposit();
  $('cancel-late').hidden = !isLimitPassed();
  $('cancel-deposit').textContent = hasDeposit() ? formatMoney(detail.depositAmount) : '';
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

$('btn-confirm-cancel').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  pageError.hidden = true;
  setBusy(button, true, 'Cancelando…');
  try {
    detail = await links.cancel(token);
    linkUsed = true;
    closeCancel();
    $('reschedule-panel').hidden = true;
    renderAppointment();
    showResult('cancelled');
  } catch (error) {
    closeCancel();
    handleError(error);
  } finally {
    setBusy(button, false);
  }
});

/* ---------- Reagendar ---------- */
function renderRescheduleDays(days) {
  const list = days
    .map((day) => ({ ...day, times: day.slots.filter((slot) => slot.available).map((slot) => slot.time) }))
    .filter((day) => day.times.length > 0);

  $('resched-empty').hidden = list.length > 0;
  $('resched-days').replaceChildren(...list.map(({ date, times }) => {
    const box = el('div', 'resched__day');
    box.append(el('h3', 'resched__date', formatLong(fromKey(date))));

    const slots = el('div', 'resched__slots');
    times.forEach((time) => {
      const ticket = el('button', 'ticket');
      ticket.type = 'button';
      ticket.dataset.date = date;
      ticket.dataset.time = time;
      ticket.append(el('span', 'ticket__time', time), el('span', 'ticket__meta', 'Libre'));
      slots.append(ticket);
    });

    box.append(slots);
    return box;
  }));
}

$('btn-reschedule').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  pageError.hidden = true;
  newSlot = null;
  $('resched-chosen').textContent = '';
  $('btn-confirm-resched').disabled = true;

  setBusy(button, true, 'Buscando horas…');
  try {
    const { days } = await links.slots(token);
    renderRescheduleDays(days);
    $('reschedule-panel').hidden = false;
    $('reschedule-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    handleError(error);
  } finally {
    setBusy(button, false);
  }
});

$('resched-days').addEventListener('click', (event) => {
  const button = event.target.closest('.ticket');
  if (!button) return;

  $('resched-days').querySelectorAll('.ticket--selected').forEach((node) => node.classList.remove('ticket--selected'));
  button.classList.add('ticket--selected');

  newSlot = { date: button.dataset.date, time: button.dataset.time };
  const [hours, minutes] = newSlot.time.split(':').map(Number);
  const chosen = fromKey(newSlot.date);
  chosen.setHours(hours, minutes, 0, 0);

  $('resched-chosen').textContent = `Nuevo horario: ${whenText(chosen)}`;
  $('btn-confirm-resched').disabled = false;
});

$('btn-back').addEventListener('click', () => {
  $('reschedule-panel').hidden = true;
});

$('btn-confirm-resched').addEventListener('click', async (event) => {
  if (!newSlot) return;
  const button = event.currentTarget;
  pageError.hidden = true;
  setBusy(button, true, 'Guardando…');
  try {
    detail = await links.reschedule(token, newSlot);
    linkUsed = true;
    $('reschedule-panel').hidden = true;
    renderAppointment();
    showResult('rescheduled');
  } catch (error) {
    handleError(error);
  } finally {
    setBusy(button, false);
  }
});

/* ---------- Botón presionado en el mensaje ---------- */
// Asistiré se registra solo al abrir; Reagendar abre el calendario; Cancelar abre la confirmación.
function runAction() {
  if (!action) return;
  // Se quita "accion" de la dirección: si recarga la página, no se repite
  history.replaceState(null, '', `${window.location.pathname}?t=${encodeURIComponent(token)}`);
  if ($('actions').hidden) return; // la cita ya no admite cambios

  if (action === 'asistir') {
    if (detail.appointment.status === 'attended') showResult('attended');
    else $('btn-attend').click();
  } else if (action === 'reagendar' && !$('btn-reschedule').disabled) {
    $('btn-reschedule').click();
  } else if (action === 'cancelar') {
    openCancel();
  }
}

/* ---------- Inicio ---------- */
async function init() {
  $('actions').hidden = true;
  if (!token) {
    showUnavailable('NOT_FOUND');
    return;
  }
  try {
    detail = await links.get(token);
    renderAppointment();
    runAction();
  } catch (error) {
    handleError(error);
  }
}

init();