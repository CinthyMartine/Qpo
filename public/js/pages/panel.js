// Qupo · Panel del profesional
import { WEEKDAYS, buildMonth, monthName, formatLong, toKey, fromKey } from '../calendar.js';
import { formatMoney, showFieldErrors } from '../ui.js';

/* ---------- Datos de ejemplo (se reemplazan por la API en la Fase 3) ---------- */
// Para probar el caso sin abono, cambia requiresDeposit a false
const POLICY = { requiresDeposit: true, confirmHours: 24, followupEnabled: true, followupDelayHours: 24 };
const DEPOSIT = 15000;

function at(days, time) {
  const date = new Date();
  const [hours, minutes] = time.split(':').map(Number);
  date.setDate(date.getDate() + days);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

function hoursAgo(hours) {
  return new Date(Date.now() - hours * 3600000);
}

function appt(id, start, status, customer, detail, depositStatus, extra = {}) {
  const item = {
    id,
    start,
    status,
    customer,
    detail,
    hasReference: false,
    paidAt: hoursAgo(3),
    deposit: { amount: DEPOSIT, status: depositStatus, refundedAt: null, refundReason: '' },
    ...extra,
  };
  // Sin abono: la cita no tiene abono (en la API real llegará deposit: null)
  if (!POLICY.requiresDeposit) item.deposit = null;
  return item;
}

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

const appointments = [
  appt(1, at(-40, '11:30'), 'done', ANA, 'Tatuaje pequeño de luna en la muñeca.', 'used'),
  appt(2, at(-20, '15:30'), 'no_show', ANA, 'Retoque de la luna.', 'lost'),
  appt(3, at(-10, '10:00'), 'cancelled_client', ANA, 'Sesión de color en el antebrazo.', 'lost'),
  appt(4, at(2, '11:30'), 'awaiting', ANA, 'Tatuaje de mariposa en color negro, en el antebrazo, de 5 centímetros. Adjunto imagen de referencia.', 'active', { hasReference: true, paidAt: hoursAgo(2) }),
  appt(5, at(1, '15:30'), 'awaiting', CAMILA, 'Frase pequeña en la costilla, letra cursiva: "ahora o nunca".', 'active', { paidAt: hoursAgo(20) }),
  appt(6, at(4, '14:00'), 'confirmed', DIEGO, 'Cover de un tatuaje antiguo en el hombro, estilo tradicional.', 'active', { hasReference: true }),
  appt(7, at(-60, '14:00'), 'done', DIEGO, 'Primer tatuaje: ancla en el tobillo.', 'used'),
  appt(8, at(-30, '14:00'), 'done', DIEGO, 'Retoque del ancla.', 'used'),
  appt(9, at(-1, '17:00'), 'confirmed', VALENTINA, 'Línea fina de flores en el costado.', 'active'),
  appt(10, at(-50, '12:00'), 'done', VALENTINA, 'Pequeña estrella detrás de la oreja.', 'used'),
  appt(11, at(1, '10:00'), 'attended', JOAQUIN, 'Tatuaje de brújula en el pecho, de 8 centímetros.', 'active'),
  appt(12, at(-3, '11:30'), 'confirmed', SOFIA, 'Letras pequeñas en el dedo.', 'active'),
  appt(13, at(-5, '10:00'), 'done', MATIAS, 'Geométrico en el antebrazo.', 'used'),
  appt(14, at(-7, '14:00'), 'no_show', ISIDORA, 'Tatuaje de gato en la pierna.', 'lost'),
  appt(15, at(-2, '15:30'), 'cancelled_client', TOMAS, 'Dragón pequeño en el hombro.', 'lost'),
  appt(16, at(-9, '17:00'), 'cancelled_pro', FERNANDA, 'Tatuaje de ola en la muñeca.', 'refunded', {
    deposit: { amount: DEPOSIT, status: 'refunded', refundedAt: at(-9, '12:00'), refundReason: 'Imprevisto del estudio.' },
  }),
  appt(17, at(6, '11:30'), 'rescheduled', PABLO, 'Sol minimalista en el codo.', 'active'),
  appt(18, at(-12, '10:00'), 'done', RENATA, 'Rama de olivo en el antebrazo.', 'used'),
];

/* ---------- Textos y estilos de cada estado ---------- */
const STATUS = {
  awaiting: ['badge badge--pending', 'En espera de confirmación'],
  confirmed: ['badge badge--info', 'Confirmada'],
  attended: ['badge badge--info', 'Asistencia confirmada'],
  rescheduled: ['badge badge--info', 'Reagendada'],
  done: ['badge badge--ok', 'Realizada'],
  no_show: ['badge badge--warn', 'No asistió'],
  cancelled_client: ['badge', 'Cancelada por el cliente'],
  cancelled_pro: ['badge', 'Cancelada por ti'],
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
  rescheduled: 'info',
  done: 'ok',
  no_show: 'warn',
  cancelled_client: 'muted',
  cancelled_pro: 'muted',
};

const OPEN_STATUSES = ['confirmed', 'attended', 'rescheduled'];
const CLOSED_STATUSES = ['done', 'no_show', 'cancelled_client', 'cancelled_pro'];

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

function isPast(a) {
  return a.start < new Date();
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

/* ---------- Estado ---------- */
const today = new Date();
const view = { year: today.getFullYear(), month: today.getMonth() };
let filter = 'all';
let selectedDay = null; // "2026-11-05"
let pending = null;     // acción esperando confirmación en la ventana

function monthAppointments() {
  return appointments.filter((a) => a.start.getFullYear() === view.year && a.start.getMonth() === view.month);
}

function visibleAppointments() {
  const base = GLOBAL_FILTERS.includes(filter) ? appointments : monthAppointments();
  return sortByStart(base.filter(MATCH[filter]).filter((a) => !selectedDay || toKey(a.start) === selectedDay));
}

/* ---------- Historial del cliente ---------- */
// Se cuenta por número de WhatsApp (el mismo número = el mismo cliente).
function historyBadge(a) {
  const own = appointments.filter((item) => item.customer.whatsapp === a.customer.whatsapp);
  const noShows = own.filter((item) => item.status === 'no_show').length;
  const cancels = own.filter((item) => item.status === 'cancelled_client').length;

  if (own.length === 1 && noShows === 0 && cancels === 0) {
    return el('span', 'badge badge--info', 'Cliente nuevo');
  }

  const parts = [plural(own.length, 'cita', 'citas')];
  if (noShows) parts.push(plural(noShows, 'inasistencia', 'inasistencias'));
  if (cancels) parts.push(plural(cancels, 'cancelación', 'cancelaciones'));

  const badge = el('span', noShows || cancels ? 'badge badge--warn' : 'badge', parts.join(' · '));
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
  const month = monthAppointments();
  const count = (status) => month.filter((a) => a.status === status).length;
  const total = (items) => items.reduce((sum, a) => sum + (a.deposit?.amount ?? 0), 0);
  const byDeposit = (status) => month.filter((a) => a.deposit?.status === status);

  const stats = [
    ['Citas realizadas', count('done')],
    ['Inasistencias', count('no_show')],
    ['Cancelaciones', count('cancelled_client') + count('cancelled_pro')],
    ...(POLICY.requiresDeposit ? [
      ['Abonos cobrados', formatMoney(total(month))],
      ['Abonos perdidos', formatMoney(total(byDeposit('lost')))],
      ['Abonos devueltos', formatMoney(total(byDeposit('refunded')))],
    ] : []),
  ];

  // Nota que explica los abonos (opcional: solo si le pusiste id="stats-note" en panel.html)
  const note = $('stats-note');
  if (note) note.hidden = !POLICY.requiresDeposit;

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

  $('cal-grid').replaceChildren(...buildMonth(view.year, view.month).map((date) => {
    if (!date) return el('div', 'pcal__cell pcal__cell--empty');

    const key = toKey(date);
    const items = sortByStart(byDay.get(key) || []);
    const cell = el('button', 'pcal__cell');
    cell.type = 'button';
    cell.dataset.date = key;
    cell.setAttribute('aria-pressed', String(key === selectedDay));
    cell.setAttribute('aria-label', `${formatLong(date)}: ${items.length === 0 ? 'sin citas' : plural(items.length, 'cita', 'citas')}`);
    if (key === toKey(new Date())) cell.classList.add('pcal__cell--today');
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
  if (a.deposit) head.append(el('span', ...DEPOSIT_STATUS[a.deposit.status]));
  head.append(historyBadge(a));

  const contact = [a.customer.whatsapp, a.customer.email];
  if (a.customer.instagram) contact.push(a.customer.instagram);
  contact.push(`Avisos por ${a.customer.channel === 'whatsapp' ? 'WhatsApp' : 'correo'}`);

  const body = el('div', 'appt-item__body');
  body.append(head, el('p', 'appt-item__meta', contact.join(' · ')), el('p', 'appt-item__detail', a.detail));

  if (a.hasReference) body.append(el('p', 'appt-item__note', 'Incluye imagen de referencia.'));

  if (a.status === 'awaiting') {
    const deadline = new Date(a.paidAt.getTime() + POLICY.confirmHours * 3600000);
    body.append(el('p', 'appt-item__note', `Confirma antes del ${formatLong(deadline)} a las ${timeText(deadline)}. Si no, ${a.deposit ? 'el abono se devuelve solo.' : 'la reserva se cancela sola.'}`));
  }
  if (needsClosing(a)) {
    body.append(el('p', 'appt-item__note', 'Esta cita ya pasó: márcala como realizada o como no asistió.'));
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

/* ---------- Aviso emergente ---------- */
let toastTimer;
function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
}

/* ---------- Acciones sobre una cita ---------- */
function cancelByProfessional(a, reason) {
  a.status = 'cancelled_pro';
  if (a.deposit) {
    a.deposit.status = 'refunded';
    a.deposit.refundedAt = new Date();
    a.deposit.refundReason = reason;
  }
}

const ACTIONS = {
  reject: (a) => ({
    title: 'Rechazar reserva',
    text: a.deposit
      ? 'El abono se devuelve al cliente y le avisamos por su canal preferido.'
      : 'Le avisamos al cliente por su canal preferido.',
    reason: true,
    label: 'Rechazar reserva',
    danger: true,
    apply: (reason) => {
      cancelByProfessional(a, reason);
      return a.deposit
        ? `Reserva rechazada. Abono devuelto a ${firstName(a)}.`
        : `Reserva rechazada. Avisamos a ${firstName(a)}.`;
    },
  }),
  cancel: (a) => ({
    title: 'Cancelar cita',
    text: a.deposit
      ? 'Tu cliente recibe el aviso de cancelación y el abono se le devuelve.'
      : 'Tu cliente recibe el aviso de cancelación.',
    reason: true,
    label: 'Cancelar cita',
    danger: true,
    apply: (reason) => {
      cancelByProfessional(a, reason);
      return a.deposit
        ? `Cita cancelada. Abono devuelto a ${firstName(a)}.`
        : `Cita cancelada. Avisamos a ${firstName(a)}.`;
    },
  }),
  done: (a) => ({
    title: 'Marcar como realizada',
    text: POLICY.followupEnabled
      ? `${a.deposit ? 'El abono pasa a “usado” y se' : 'Se'} enviará el mensaje de seguimiento ${POLICY.followupDelayHours} horas después.`
      : (a.deposit ? 'El abono pasa a “usado”.' : 'La cita queda como realizada.'),
    reason: false,
    label: 'Sí, fue realizada',
    danger: false,
    apply: () => {
      a.status = 'done';
      if (a.deposit) a.deposit.status = 'used';
      return POLICY.followupEnabled ? 'Cita realizada. Mensaje de seguimiento programado.' : 'Cita marcada como realizada.';
    },
  }),
  noshow: (a) => ({
    title: 'Marcar como “No asistió”',
    text: `${a.deposit ? 'El cliente pierde el abono y la inasistencia' : 'La inasistencia'} queda en su historial. No se enviará el mensaje de seguimiento.`,
    reason: false,
    label: 'Sí, no asistió',
    danger: true,
    apply: () => {
      a.status = 'no_show';
      if (a.deposit) a.deposit.status = 'lost';
      return `Inasistencia registrada para ${firstName(a)}.`;
    },
  }),
  refund: (a) => ({
    title: 'Devolver abono',
    text: 'Decides devolver el abono que el cliente perdió. Registramos la fecha y el motivo.',
    reason: true,
    label: 'Devolver abono',
    danger: false,
    apply: (reason) => {
      a.deposit.status = 'refunded';
      a.deposit.refundedAt = new Date();
      a.deposit.refundReason = reason;
      return `Abono devuelto a ${firstName(a)}. Quedó registrado el motivo.`;
    },
  }),
};

function confirmAppointment(a) {
  a.status = 'confirmed';
  render();
  showToast(`Reserva confirmada. Le avisamos a ${firstName(a)} por WhatsApp y correo.`);
}

/* ---------- Ventana de acción ---------- */
const modal = $('action-modal');
const actionForm = $('action-form');

function openAction(type, a) {
  const config = ACTIONS[type](a);
  pending = config;

  $('action-title').textContent = config.title;
  $('action-who').textContent = `${a.customer.fullName} · ${formatLong(a.start)} a las ${timeText(a.start)}`;
  $('action-text').textContent = config.text;
  $('reason-field').hidden = !config.reason;
  actionForm.reset();
  showFieldErrors(actionForm, {});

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

actionForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!pending) return;

  const reason = actionForm.elements.reason.value.trim();
  if (pending.reason && reason.length < 3) {
    showFieldErrors(actionForm, { reason: 'Escribe el motivo.' });
    return;
  }

  const message = pending.apply(reason);
  closeAction();
  render();
  showToast(message);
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

  const appointment = appointments.find((item) => item.id === Number(button.dataset.id));
  if (!appointment) return;

  if (button.dataset.action === 'confirm') confirmAppointment(appointment);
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

function changeMonth(step) {
  view.month += step;
  if (view.month < 0) { view.month = 11; view.year -= 1; }
  if (view.month > 11) { view.month = 0; view.year += 1; }
  selectedDay = null;
  if (GLOBAL_FILTERS.includes(filter)) filter = 'all';
  render();
}

$('prev-month').addEventListener('click', () => changeMonth(-1));
$('next-month').addEventListener('click', () => changeMonth(1));

/* ---------- Inicio ---------- */
$('cal-weekdays').innerHTML = WEEKDAYS.map((day) => `<div>${day}</div>`).join('');
render();