// Qpo · Panel del profesional
import { appointments as appointmentsApi, policy as policyApi } from '../api.js';
import { WEEKDAYS, buildMonth, monthName, formatLong, toKey, fromKey, toChileDate, nowInChile } from '../calendar.js';
import { formatMoney, formatRut, showFieldErrors, showApiError, setBusy } from '../ui.js';
import { setupProfessionalPage } from '../session.js';
/* ---------- Textos y estilos de cada estado ---------- */
const STATUS = {
  awaiting: ['badge badge--pending', 'En espera de confirmación'],
  confirmed: ['badge badge--info', 'Confirmada'],
  attended: ['badge badge--info', 'Asistencia confirmada'],
  done: ['badge badge--ok', 'Realizada'],
  no_show: ['badge badge--warn', 'No asistió'],
  cancelled_client: ['badge', 'Cancelada por el cliente'],
  cancelled_pro: ['badge', 'Cancelada por ti'],
  rejected: ['badge', 'Rechazada'],
};

const DEPOSIT_STATUS = {
  active: ['badge badge--info', 'Abono vigente'],
  used: ['badge badge--ok', 'Abono usado'],
  expired: ['badge', 'Abono vencido'],
  lost: ['badge badge--warn', 'Abono perdido'],
  refunded: ['badge', 'Abono devuelto'],
};

const CHIP_TONE = {
  awaiting: 'pending',
  confirmed: 'info',
  attended: 'info',
  done: 'ok',
  no_show: 'warn',
  cancelled_client: 'muted',
  cancelled_pro: 'muted',
  rejected: 'muted',
};

// Reagendar no es un estado: la cita sigue "confirmed" o "attended" y cambia de fecha
const OPEN_STATUSES = ['confirmed', 'attended'];
const CLOSED_STATUSES = ['done', 'no_show', 'cancelled_client', 'cancelled_pro', 'rejected'];

/* ---------- Utilidades ---------- */
const $ = (id) => document.getElementById(id);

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

function firstName(a) {
  return a.customer.fullName.split(' ')[0];
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

function sortByStart(list) {
  return [...list].sort((x, y) => x.start - y.start);
}

// Solo se aceptan enlaces web o imágenes incrustadas (nunca "javascript:")
function safeUrl(url) {
  if (!url) return null;
  if (url.startsWith('data:image/')) return url;
  try {
    const parsed = new URL(url, window.location.origin);
    return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

/* ---------- Estado ---------- */
const today = nowInChile();
const view = { year: today.getFullYear(), month: today.getMonth() };
let filter = 'all';
let selectedDay = null; // "2026-11-05"
let pending = null;     // acción esperando confirmación en la ventana

const store = new Map(); // id -> cita (con fechas ya convertidas a hora de Chile)
let appointments = [];   // citas del mes visible + pendientes de cualquier mes
let summary = null;      // resumen del mes visible (lo calcula la API)
let settings = { requiresDeposit: true, followupEnabled: false, followupDelay: 24 };

const monthKey = () => `${view.year}-${String(view.month + 1).padStart(2, '0')}`;

// Las fechas llegan como texto ISO en UTC: se convierten a fecha y hora de Chile
function normalize(a) {
  return {
    ...a,
    start: toChileDate(a.start),
    paidAt: a.paidAt ? toChileDate(a.paidAt) : null,
    confirmDeadline: a.confirmDeadline ? toChileDate(a.confirmDeadline) : null,
    deposit: a.deposit
      ? { ...a.deposit, refundedAt: a.deposit.refundedAt ? toChileDate(a.deposit.refundedAt) : null }
      : null,
  };
}

function addAppointments(list) {
  list.forEach((a) => store.set(a.id, normalize(a)));
  appointments = [...store.values()];
}

function isPast(a) {
  return a.start < nowInChile();
}

function needsClosing(a) {
  return OPEN_STATUSES.includes(a.status) && isPast(a);
}

/* ---------- Filtros ---------- */
const FILTERS = [
  ['all', 'Todas', () => true],
  ['awaiting', 'Por confirmar', (a) => a.status === 'awaiting'],
  ['upcoming', 'Próximas', (a) => OPEN_STATUSES.includes(a.status) && !isPast(a)],
  ['toclose', 'Por cerrar', needsClosing],
  ['closed', 'Cerradas', (a) => CLOSED_STATUSES.includes(a.status)],
];
const MATCH = Object.fromEntries(FILTERS.map(([key, , test]) => [key, test]));
// Estos dos son tareas pendientes: se muestran de todos los meses
const GLOBAL_FILTERS = ['awaiting', 'toclose'];

function monthAppointments() {
  return appointments.filter((a) => a.start.getFullYear() === view.year && a.start.getMonth() === view.month);
}

function visibleAppointments() {
  const base = GLOBAL_FILTERS.includes(filter) ? appointments : monthAppointments();
  return sortByStart(base.filter(MATCH[filter]).filter((a) => !selectedDay || toKey(a.start) === selectedDay));
}

/* ---------- Historial del cliente (lo calcula la API) ---------- */
// Solo se destacan inasistencias y cancelaciones tardías: cancelar a tiempo no es una falta
function historyBadge(a) {
  if (a.dataErased) return el('span', 'badge', 'Datos eliminados');
  const { total = 1, noShows = 0, lateCancellations = 0 } = a.history || {};

  if (total <= 1 && noShows === 0 && lateCancellations === 0) {
    return el('span', 'badge badge--info', 'Cliente nuevo');
  }

  const parts = [plural(total, 'cita', 'citas')];
  if (noShows) parts.push(plural(noShows, 'inasistencia', 'inasistencias'));
  if (lateCancellations) parts.push(plural(lateCancellations, 'cancelación tardía', 'cancelaciones tardías'));

  const badge = el('span', noShows || lateCancellations ? 'badge badge--warn' : 'badge', parts.join(' · '));
  badge.title = 'Historial de este cliente contigo. Es solo informativo.';
  return badge;
}

/* ---------- Acciones disponibles según el estado ---------- */
function actionsFor(a) {
  const actions = [];
  if (a.status === 'awaiting') {
    actions.push(['confirm', 'Confirmar', 'btn btn--sm btn--primary'], ['reject', 'Rechazar', 'btn btn--sm btn--danger']);
  } else if (OPEN_STATUSES.includes(a.status)) {
    if (isPast(a)) {
      actions.push(['done', 'Marcar realizada', 'btn btn--sm btn--primary'], ['noshow', 'No asistió', 'btn btn--sm btn--danger']);
    } else {
      actions.push(['cancel', 'Cancelar cita', 'btn btn--sm']);
    }
  }
  if ((a.status === 'no_show' || a.status === 'cancelled_client') && a.deposit?.status === 'lost') {
    actions.push(['refund', 'Devolver abono', 'btn btn--sm']);
  }
  return actions;
}

/* ---------- Dibujo: pendientes ---------- */
function renderTodo() {
  const box = $('todo');
  const items = [
    ['awaiting', appointments.filter(MATCH.awaiting).length, 'reserva por confirmar', 'reservas por confirmar'],
    ['toclose', appointments.filter(MATCH.toclose).length, 'cita por cerrar', 'citas por cerrar'],
  ].filter(([, count]) => count > 0);

  box.replaceChildren();
  if (items.length === 0) {
    box.append(el('p', 'todo__ok', 'Todo al día: no tienes reservas por confirmar ni citas por cerrar.'));
    return;
  }

  box.append(el('h2', 'todo__title', 'Pendientes'));
  items.forEach(([key, count, one, many]) => {
    const chip = el('button', 'chip chip--alert', plural(count, one, many));
    chip.type = 'button';
    chip.dataset.jump = key;
    box.append(chip);
  });
}

/* ---------- Dibujo: mes y resumen ---------- */
function renderMonth() {
  $('month-title').replaceChildren(`${monthName(view.year, view.month)} `, el('span', '', String(view.year)));
}

function renderStats() {
  const s = summary || { done: 0, noShow: 0, cancelled: 0, depositsCollected: 0, depositsLost: 0, depositsRefunded: 0 };

  const stats = [
    ['Citas realizadas', s.done],
    ['Inasistencias', s.noShow],
    ['Cancelaciones', s.cancelled],
    ...(settings.requiresDeposit ? [
      ['Abonos cobrados', formatMoney(s.depositsCollected)],
      ['Abonos perdidos', formatMoney(s.depositsLost)],
      ['Abonos devueltos', formatMoney(s.depositsRefunded)],
    ] : []),
  ];

  $('stats-note').hidden = !settings.requiresDeposit;
  $('stats').replaceChildren(...stats.map(([label, value]) => {
    const box = el('div', 'stat');
    box.append(el('dt', 'stat__label', label), el('dd', 'stat__value', String(value)));
    return box;
  }));
}

/* ---------- Dibujo: calendario ---------- */
function renderCalendar() {
  const byDay = new Map();
  monthAppointments().forEach((a) => {
    const key = toKey(a.start);
    byDay.set(key, [...(byDay.get(key) || []), a]);
  });
  const todayKey = toKey(nowInChile());

  $('cal-grid').replaceChildren(...buildMonth(view.year, view.month).map((date) => {
    if (!date) return el('div', 'pcal__cell pcal__cell--empty');

    const key = toKey(date);
    const items = sortByStart(byDay.get(key) || []);
    const cell = el('button', 'pcal__cell');
    cell.type = 'button';
    cell.dataset.date = key;
    cell.setAttribute('aria-pressed', String(key === selectedDay));
    cell.setAttribute('aria-label', `${formatLong(date)}: ${items.length === 0 ? 'sin citas' : plural(items.length, 'cita', 'citas')}`);
    if (key === todayKey) cell.classList.add('pcal__cell--today');
    if (key === selectedDay) cell.classList.add('pcal__cell--selected');

    cell.append(el('span', 'pcal__day', String(date.getDate())));
    items.slice(0, 3).forEach((a) => {
      cell.append(el('span', `pcal__chip pcal__chip--${CHIP_TONE[a.status]}`, `${timeText(a.start)} ${firstName(a)}`));
    });
    if (items.length > 3) cell.append(el('span', 'pcal__more', `+${items.length - 3} más`));
    return cell;
  }));
}

/* ---------- Dibujo: filtros y lista ---------- */
function renderFilters() {
  const box = $('filters');
  box.replaceChildren();

  FILTERS.forEach(([key, label]) => {
    const chip = el('button', 'chip', label);
    chip.type = 'button';
    chip.dataset.filter = key;
    chip.setAttribute('aria-pressed', String(filter === key));
    box.append(chip);
  });

  if (selectedDay) {
    const chip = el('button', 'chip', `Día ${fromKey(selectedDay).getDate()} ✕`);
    chip.type = 'button';
    chip.dataset.clearDay = 'true';
    chip.setAttribute('aria-label', 'Quitar el filtro por día');
    box.append(chip);
  }
}

function renderItem(a) {
  const when = el('div', 'appt-item__when');
  when.append(el('span', 'appt-item__date', formatLong(a.start)), el('span', 'appt-item__time', timeText(a.start)));

  const head = el('div', 'appt-item__head');
  head.append(el('h3', 'appt-item__name', a.customer.fullName), el('span', ...STATUS[a.status]));
  if (a.reschedulesUsed > 0) head.append(el('span', 'badge', 'Reagendada'));
  if (a.deposit) head.append(el('span', ...DEPOSIT_STATUS[a.deposit.status]));
  head.append(historyBadge(a));

  const contact = [];
  if (a.dataErased) {
    contact.push('El cliente pidió eliminar sus datos personales (Ley 21.719).');
  } else {
    contact.push(a.customer.rut ? `RUT ${formatRut(a.customer.rut)}` : 'Sin RUT', a.customer.whatsapp, a.customer.email);
    if (a.customer.instagram) contact.push(a.customer.instagram);
    contact.push(`Avisos por ${a.customer.channel === 'whatsapp' ? 'WhatsApp y correo' : 'correo'}`);
  }

  const body = el('div', 'appt-item__body');
  body.append(head, el('p', 'appt-item__meta', contact.join(' · ')), el('p', 'appt-item__detail', a.detail));

  const referenceUrl = safeUrl(a.referenceUrl);
  if (referenceUrl) {
    const link = el('a', 'link', 'Ver imagen de referencia');
    link.href = referenceUrl;
    link.target = '_blank';
    link.rel = 'noopener';
    const note = el('p', 'appt-item__note');
    note.append(link);
    body.append(note);
  }

  if (a.status === 'awaiting' && a.confirmDeadline) {
    const deadline = a.confirmDeadline;
    body.append(el('p', 'appt-item__note', `Confirma antes del ${formatLong(deadline)} a las ${timeText(deadline)}. Si no, ${a.deposit ? 'el abono se devuelve solo.' : 'la reserva se cancela sola.'}`));
  }
  if (needsClosing(a)) {
    body.append(el('p', 'appt-item__note', 'Esta cita ya pasó: márcala como realizada o como no asistió.'));
  }
  if (a.status === 'cancelled_client') {
    body.append(el('p', 'appt-item__note', a.lateCancellation
      ? 'Canceló después de tu límite: cuenta como cancelación tardía.'
      : 'Canceló dentro del plazo.'));
  }
  if (a.deposit?.refundedAt) {
    body.append(el('p', 'appt-item__note', `Abono devuelto el ${formatLong(a.deposit.refundedAt)}. Motivo: ${a.deposit.refundReason}`));
  }

  const actions = actionsFor(a);
  if (actions.length > 0) {
    const row = el('div', 'appt-item__actions');
    actions.forEach(([type, label, className]) => {
      const button = el('button', className, label);
      button.type = 'button';
      button.dataset.action = type;
      button.dataset.id = String(a.id);
      button.setAttribute('aria-label', `${label}: ${a.customer.fullName}`);
      row.append(button);
    });
    body.append(row);
  }

  const card = el('article', 'card appt-item');
  card.append(when, body);
  const item = el('li');
  item.append(card);
  return item;
}

function renderList() {
  $('list-title').textContent = GLOBAL_FILTERS.includes(filter)
    ? 'Citas pendientes'
    : `Citas de ${monthName(view.year, view.month).toLowerCase()}`;

  const list = visibleAppointments();
  if (list.length === 0) {
    const empty = el('li');
    empty.append(el('p', 'appt-empty', 'No hay citas con este filtro.'));
    $('appt-list').replaceChildren(empty);
    return;
  }
  $('appt-list').replaceChildren(...list.map(renderItem));
}

function render() {
  renderTodo();
  renderMonth();
  renderStats();
  renderCalendar();
  renderFilters();
  renderList();
}

/* ---------- Avisos ---------- */
let toastTimer;
function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
}

function showPageError(error) {
  const box = $('page-error');
  box.textContent = error.message;
  box.hidden = false;
}

/* ---------- Acciones sobre una cita ---------- */
const ACTIONS = {
  reject: (a) => ({
    title: 'Rechazar reserva',
    text: a.deposit
      ? 'El abono se devuelve al cliente y le avisamos por su canal preferido.'
      : 'Le avisamos al cliente por su canal preferido.',
    reason: true,
    label: 'Rechazar reserva',
    danger: true,
    run: (reason) => appointmentsApi.reject(a.id, reason),
    message: a.deposit
      ? `Reserva rechazada. Abono devuelto a ${firstName(a)}.`
      : `Reserva rechazada. Avisamos a ${firstName(a)}.`,
  }),
  cancel: (a) => ({
    title: 'Cancelar cita',
    text: a.deposit
      ? 'Tu cliente recibe el aviso de cancelación y el abono se le devuelve.'
      : 'Tu cliente recibe el aviso de cancelación.',
    reason: true,
    label: 'Cancelar cita',
    danger: true,
    run: (reason) => appointmentsApi.cancel(a.id, reason),
    message: a.deposit
      ? `Cita cancelada. Abono devuelto a ${firstName(a)}.`
      : `Cita cancelada. Avisamos a ${firstName(a)}.`,
  }),
  done: (a) => ({
    title: 'Marcar como realizada',
    text: settings.followupEnabled
      ? `${a.deposit ? 'El abono pasa a “usado” y se' : 'Se'} enviará el mensaje de seguimiento ${settings.followupDelay} horas después.`
      : (a.deposit ? 'El abono pasa a “usado”.' : 'La cita queda como realizada.'),
    reason: false,
    label: 'Sí, fue realizada',
    danger: false,
    run: () => appointmentsApi.complete(a.id),
    message: settings.followupEnabled ? 'Cita realizada. Mensaje de seguimiento programado.' : 'Cita marcada como realizada.',
  }),
  noshow: (a) => ({
    title: 'Marcar como “No asistió”',
    text: `${a.deposit ? 'El cliente pierde el abono y la inasistencia' : 'La inasistencia'} queda en su historial. No se enviará el mensaje de seguimiento.`,
    reason: false,
    label: 'Sí, no asistió',
    danger: true,
    run: () => appointmentsApi.noShow(a.id),
    message: `Inasistencia registrada para ${firstName(a)}.`,
  }),
  refund: (a) => ({
    title: 'Devolver abono',
    text: 'Decides devolver el abono que el cliente perdió. Registramos la fecha y el motivo.',
    reason: true,
    label: 'Devolver abono',
    danger: false,
    run: (reason) => appointmentsApi.refund(a.id, reason),
    message: `Abono devuelto a ${firstName(a)}. Quedó registrado el motivo.`,
  }),
};

// Después de una acción, el resumen del mes cambia: se vuelve a pedir
async function refreshSummary() {
  try {
    summary = await appointmentsApi.summary(monthKey());
  } catch (error) {
    console.error(error);
  }
}

async function confirmAppointment(a, button) {
  setBusy(button, true, 'Confirmando…');
  try {
    const { appointment } = await appointmentsApi.confirm(a.id);
    addAppointments([appointment]);
    render();
    showToast(`Reserva confirmada. Le avisamos a ${firstName(a)} por ${a.customer.channel === 'whatsapp' ? 'WhatsApp y correo' : 'correo'}.`);
  } catch (error) {
    setBusy(button, false);
    showToast(error.message);
  }
}

/* ---------- Ventana de acción ---------- */
const modal = $('action-modal');
const actionForm = $('action-form');
const actionError = $('action-error');

function openAction(type, a) {
  const config = ACTIONS[type](a);
  pending = config;

  $('action-title').textContent = config.title;
  $('action-who').textContent = `${a.customer.fullName} · ${formatLong(a.start)} a las ${timeText(a.start)}`;
  $('action-text').textContent = config.text;
  $('reason-field').hidden = !config.reason;
  actionForm.reset();
  showFieldErrors(actionForm, {});
  actionError.hidden = true;

  const confirm = $('action-confirm');
  confirm.textContent = config.label;
  confirm.className = config.danger ? 'btn btn--danger' : 'btn btn--primary';

  modal.hidden = false;
  document.body.classList.add('is-locked');
  (config.reason ? $('reason') : confirm).focus();
}

function closeAction() {
  modal.hidden = true;
  document.body.classList.remove('is-locked');
  pending = null;
  $('list-title').focus();
}

actionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!pending) return;
  actionError.hidden = true;

  const reason = actionForm.elements.reason.value.trim();
  if (pending.reason && reason.length < 3) {
    showFieldErrors(actionForm, { reason: 'Escribe el motivo.' });
    return;
  }

  const action = pending;
  const button = $('action-confirm');
  setBusy(button, true, 'Guardando…');

  try {
    const { appointment } = await action.run(reason);
    addAppointments([appointment]);
    await refreshSummary();
  } catch (error) {
    showApiError(actionForm, error, actionError);
    return;
  } finally {
    setBusy(button, false);
  }

  closeAction();
  render();
  showToast(action.message);
});

modal.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeAction));
modal.addEventListener('click', (event) => { if (event.target === modal) closeAction(); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !modal.hidden) closeAction();
});

/* ---------- Eventos ---------- */
$('appt-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;

  const appointment = store.get(Number(button.dataset.id));
  if (!appointment) return;

  if (button.dataset.action === 'confirm') confirmAppointment(appointment, button);
  else openAction(button.dataset.action, appointment);
});

$('todo').addEventListener('click', (event) => {
  const chip = event.target.closest('[data-jump]');
  if (!chip) return;
  filter = chip.dataset.jump;
  selectedDay = null;
  render();
  $('list-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

$('filters').addEventListener('click', (event) => {
  const chip = event.target.closest('button');
  if (!chip) return;
  if (chip.dataset.clearDay) selectedDay = null;
  if (chip.dataset.filter) filter = chip.dataset.filter;
  render();
});

$('cal-grid').addEventListener('click', (event) => {
  const cell = event.target.closest('[data-date]');
  if (!cell) return;
  selectedDay = selectedDay === cell.dataset.date ? null : cell.dataset.date;
  if (GLOBAL_FILTERS.includes(filter)) filter = 'all';
  render();
  if (selectedDay) $('list-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

/* ---------- Cambiar de mes: pide las citas y el resumen de ese mes ---------- */
async function loadMonth() {
  const key = monthKey();
  $('prev-month').disabled = true;
  $('next-month').disabled = true;

  try {
    const [{ appointments: list }, monthSummary] = await Promise.all([
      appointmentsApi.list({ month: key }),
      appointmentsApi.summary(key),
    ]);
    if (key !== monthKey()) return; // ya se cambió a otro mes mientras cargaba
    addAppointments(list);
    summary = monthSummary;
  } catch (error) {
    showPageError(error);
  } finally {
    $('prev-month').disabled = false;
    $('next-month').disabled = false;
  }
  render();
}

function changeMonth(step) {
  view.month += step;
  if (view.month < 0) { view.month = 11; view.year -= 1; }
  if (view.month > 11) { view.month = 0; view.year += 1; }
  selectedDay = null;
  summary = null;
  if (GLOBAL_FILTERS.includes(filter)) filter = 'all';
  render();
  loadMonth();
}

$('prev-month').addEventListener('click', () => changeMonth(-1));
$('next-month').addEventListener('click', () => changeMonth(1));

/* ---------- Inicio ---------- */
async function loadSettings() {
  try {
    const { policy } = await policyApi.get();
    settings = {
      requiresDeposit: policy.requiresDeposit,
      followupEnabled: Boolean(policy.followup?.enabled),
      followupDelay: policy.followup?.delay ?? 24,
    };
  } catch (error) {
    if (error.status !== 404) throw error; // 404: aún no define su política
  }
}

async function init() {
  $('cal-weekdays').innerHTML = WEEKDAYS.map((day) => `<div>${day}</div>`).join('');
  render();

  try {
    const [, pendingResult] = await Promise.all([
      loadSettings(),
      appointmentsApi.list({ filter: 'pending' }),
    ]);
    addAppointments(pendingResult.appointments);
  } catch (error) {
    showPageError(error);
  }
  await loadMonth();
}

setupProfessionalPage();
init();