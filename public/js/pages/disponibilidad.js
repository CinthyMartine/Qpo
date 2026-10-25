// Qupo · Disponibilidad del profesional
import { availability as availabilityApi } from '../api.js';
import { WEEKDAYS, buildMonth, monthName, weekdayName, formatLong, toKey, fromKey, buildSlots, timeToMinutes } from '../calendar.js';
import { formatDuration, setBusy } from '../ui.js';
import { setupProfessionalPage } from '../session.js';

const $ = (id) => document.getElementById(id);

// Crea un elemento. El texto siempre va como textContent (nunca como HTML).
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/* ---------- Configuración ---------- */
const MONTHS_AHEAD = 6;          // se puede abrir el mes actual y los 5 siguientes
const DEFAULT_OPEN_MONTHS = 3;

// Horario base de la semana (1 = lunes ... 7 = domingo). Valores iniciales de ejemplo.
const TEMPLATE_DAYS = [
  { id: 1, name: 'Lunes', open: true, start: '10:00', end: '18:00' },
  { id: 2, name: 'Martes', open: true, start: '10:00', end: '18:00' },
  { id: 3, name: 'Miércoles', open: true, start: '10:00', end: '18:00' },
  { id: 4, name: 'Jueves', open: true, start: '10:00', end: '18:00' },
  { id: 5, name: 'Viernes', open: true, start: '10:00', end: '18:00' },
  { id: 6, name: 'Sábado', open: true, start: '10:00', end: '14:00' },
  { id: 7, name: 'Domingo', open: false, start: '10:00', end: '14:00' },
];

// Tus clientes reservan desde mañana: hoy y los días pasados no se editan.
const today = new Date();
today.setHours(0, 0, 0, 0);

/* ---------- Estado ---------- */
const state = {
  duration: 60,
  months: new Set(),            // meses abiertos al público: "2026-11"
  rescheduleMonths: new Set(),  // meses solo para reagendamiento (el público no los ve)
  days: new Map(),              // días con horario: "2026-11-05" -> { start, end }
  view: null,                   // mes que se está editando
  previewDay: null,             // día elegido en el calendario pequeño
  rescheduleUntil: null,        // "2026-12-14": hasta dónde pueden reagendar las citas vigentes (lo calcula la API)
};

/* ---------- Utilidades de fechas ---------- */
function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthParts(key) {
  const [year, month] = key.split('-').map(Number);
  return { year, month: month - 1 };
}

function monthLabel(key) {
  const { year, month } = monthParts(key);
  return `${monthName(year, month)} ${year}`;
}

const MONTH_OPTIONS = Array.from({ length: MONTHS_AHEAD }, (_, index) =>
  monthKey(new Date(today.getFullYear(), today.getMonth() + index, 1)));

const isEditable = (date) => date > today;
const isoWeekday = (date) => ((date.getDay() + 6) % 7) + 1;
const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function datesOf(key) {
  const { year, month } = monthParts(key);
  return buildMonth(year, month).filter(Boolean);
}

/* ---------- Meses ---------- */
// Abiertos: el público reserva en ellos (y también sirven para reagendar)
function openMonths() {
  return MONTH_OPTIONS.filter((key) => state.months.has(key));
}

// Solo para reagendar: el público no los ve
function rescheduleOnlyMonths() {
  return MONTH_OPTIONS.filter((key) => state.rescheduleMonths.has(key));
}

// Todos los meses con horario (abiertos o solo para reagendar)
function configuredMonths() {
  return MONTH_OPTIONS.filter((key) => state.months.has(key) || state.rescheduleMonths.has(key));
}

const isRescheduleOnly = (key) => state.rescheduleMonths.has(key);

function viewLabel(key) {
  return isRescheduleOnly(key) ? `${monthLabel(key)} · solo reagendar` : monthLabel(key);
}

/* ---------- Turnos de un día ---------- */
function slotsOf(entry) {
  return entry ? buildSlots(entry.start, entry.end, state.duration) : [];
}

// Devuelve el motivo si el horario no sirve, o '' si está bien.
function entryProblem(entry) {
  if (!entry.start || !entry.end) return 'Define la hora de inicio y la de término.';
  const length = timeToMinutes(entry.end) - timeToMinutes(entry.start);
  if (length <= 0) return 'La hora de término debe ser después de la de inicio.';
  if (length < state.duration) return `Cada turno dura ${formatDuration(state.duration)}: amplía el horario o acorta el turno.`;
  return '';
}

function monthStats(key) {
  let days = 0;
  let slots = 0;
  datesOf(key).forEach((date) => {
    const count = slotsOf(state.days.get(toKey(date))).length;
    if (count > 0) {
      days += 1;
      slots += count;
    }
  });
  return { days, slots };
}

function statsText(key) {
  const { days, slots } = monthStats(key);
  const text = `${plural(days, 'día abierto', 'días abiertos')} · ${plural(slots, 'turno', 'turnos')}`;
  return isRescheduleOnly(key) ? `${text} · solo para reagendar` : text;
}

/* =========================================================
   Horario base de la semana
   ========================================================= */
const templateBox = $('template-days');

templateBox.innerHTML = TEMPLATE_DAYS.map((day) => `
  <div class="day" data-day="${day.id}">
    <label class="switch">
      <input class="switch__input" type="checkbox" data-role="open"${day.open ? ' checked' : ''}>
      <span class="switch__track" aria-hidden="true"></span>
      <span>${day.name}</span>
    </label>
    <div class="day__times" data-role="times">
      <input class="field__input" type="time" data-role="start" value="${day.start}" aria-label="${day.name}: hora de inicio">
      <span aria-hidden="true">a</span>
      <input class="field__input" type="time" data-role="end" value="${day.end}" aria-label="${day.name}: hora de término">
    </div>
    <p class="day__summary" data-role="summary"></p>
  </div>`).join('');

function readTemplate() {
  return [...templateBox.querySelectorAll('.day')].map((row) => {
    const id = Number(row.dataset.day);
    return {
      id,
      name: TEMPLATE_DAYS.find((day) => day.id === id).name,
      open: row.querySelector('[data-role="open"]').checked,
      start: row.querySelector('[data-role="start"]').value,
      end: row.querySelector('[data-role="end"]').value,
    };
  });
}

// Pone en pantalla un horario base guardado
function fillTemplate(weekly) {
  weekly.forEach(({ dayOfWeek, isOpen, startTime, endTime }) => {
    const row = templateBox.querySelector(`.day[data-day="${dayOfWeek}"]`);
    if (!row) return;
    row.querySelector('[data-role="open"]').checked = isOpen;
    row.querySelector('[data-role="start"]').value = startTime;
    row.querySelector('[data-role="end"]').value = endTime;
  });
}

function templateProblem() {
  for (const day of readTemplate()) {
    if (!day.open) continue;
    const problem = entryProblem(day);
    if (problem) return `${day.name}: ${problem}`;
  }
  return '';
}

function updateTemplateRows() {
  templateBox.querySelectorAll('.day').forEach((row) => {
    const open = row.querySelector('[data-role="open"]').checked;
    const start = row.querySelector('[data-role="start"]').value;
    const end = row.querySelector('[data-role="end"]').value;
    row.querySelector('[data-role="times"]').hidden = !open;

    const summary = row.querySelector('[data-role="summary"]');
    if (!open) {
      summary.textContent = 'Cerrado';
      return;
    }
    if (entryProblem({ start, end })) {
      summary.textContent = '';
      return;
    }
    const count = buildSlots(start, end, state.duration).length;
    const leftover = (timeToMinutes(end) - timeToMinutes(start)) % state.duration;
    summary.textContent = plural(count, 'turno', 'turnos') +
      (leftover > 0 ? ` · sobran ${formatDuration(leftover)} al final` : '');
  });
}

// Aplica el horario base a los días editables de un mes (reemplaza lo que había).
function applyTemplate(key) {
  const template = readTemplate();
  datesOf(key).filter(isEditable).forEach((date) => {
    const day = template.find((item) => item.id === isoWeekday(date));
    const dayKey = toKey(date);
    if (day.open) state.days.set(dayKey, { start: day.start, end: day.end });
    else state.days.delete(dayKey);
  });
}

function showTemplateError(message) {
  const box = $('template-error');
  box.textContent = message;
  box.hidden = !message;
}

function applyTemplateTo(keys) {
  const problem = templateProblem();
  showTemplateError(problem);
  if (problem) return;
  keys.forEach(applyTemplate);
  refresh();
}

/* =========================================================
   Meses abiertos y meses solo para reagendar
   ========================================================= */
function hasConfiguredDays(key) {
  return datesOf(key).some((date) => state.days.has(toKey(date)));
}

// Un mes que se configura por primera vez parte con el horario base
function prepareMonth(key) {
  if (!hasConfiguredDays(key) && !templateProblem()) applyTemplate(key);
}

function setMonthOpen(key, open) {
  if (open) {
    state.rescheduleMonths.delete(key); // abierto ya sirve para reagendar
    state.months.add(key);
    prepareMonth(key);
  } else {
    state.months.delete(key);
  }
  fixView();
}

function setMonthReschedule(key, on) {
  if (on) {
    state.months.delete(key);
    state.rescheduleMonths.add(key);
    prepareMonth(key);
  } else {
    state.rescheduleMonths.delete(key);
  }
  fixView();
}

function fixView() {
  const configured = configuredMonths();
  if (!configured.includes(state.view)) state.view = configured[0] ?? null;
  ensurePreviewDay();
}

function ensurePreviewDay() {
  const valid = (key) => Boolean(key && state.view && key.startsWith(state.view) &&
    slotsOf(state.days.get(key)).length > 0);

  if (valid(state.previewDay)) return;
  state.previewDay = null;
  if (!state.view) return;

  const first = datesOf(state.view).find((date) => isEditable(date) && valid(toKey(date)));
  state.previewDay = first ? toKey(first) : null;
}

function renderMonthPicker() {
  $('month-picker').replaceChildren(...MONTH_OPTIONS.map((key) => {
    const chip = el('button', 'chip', monthLabel(key));
    chip.type = 'button';
    chip.dataset.month = key;
    chip.setAttribute('aria-pressed', String(state.months.has(key)));
    return chip;
  }));
}

function renderReschedulePicker() {
  $('resched-picker').replaceChildren(...MONTH_OPTIONS.map((key) => {
    const isOpen = state.months.has(key);
    const chip = el('button', 'chip chip--resched', monthLabel(key));
    chip.type = 'button';
    chip.dataset.reschedMonth = key;
    chip.disabled = isOpen;
    chip.title = isOpen ? 'Este mes ya está abierto: también sirve para reagendar.' : '';
    chip.setAttribute('aria-pressed', String(state.rescheduleMonths.has(key)));
    return chip;
  }));
}

// Meses dentro del plazo de reagendamiento que no tienen horario
function rescheduleGaps() {
  if (!state.rescheduleUntil) return [];
  const lastMonth = state.rescheduleUntil.slice(0, 7);
  return MONTH_OPTIONS.filter((key) => key <= lastMonth && !state.months.has(key) && !state.rescheduleMonths.has(key));
}

function renderRescheduleNotice() {
  const box = $('resched-notice');
  box.replaceChildren();
  if (!state.rescheduleUntil) {
    box.hidden = true;
    return;
  }

  const gaps = rescheduleGaps();
  box.className = gaps.length > 0 ? 'alert alert--warn resched-notice' : 'alert resched-notice';
  box.append(el('p', '', `Tienes citas que pueden reagendarse hasta el ${formatLong(fromKey(state.rescheduleUntil))}.`));

  if (gaps.length > 0) {
    const names = gaps.map(monthLabel).join(', ');
    box.append(el('p', '', gaps.length === 1
      ? `${names} no tiene horario: si un cliente quiere reagendar para esas fechas, no verá horas.`
      : `${names} no tienen horario: si un cliente quiere reagendar para esas fechas, no verá horas.`));

    const button = el('button', 'btn btn--sm', gaps.length === 1
      ? `Configurar ${monthLabel(gaps[0]).toLowerCase()} solo para reagendar`
      : 'Configurar esos meses solo para reagendar');
    button.type = 'button';
    button.id = 'resched-fix';
    box.append(button);
  } else {
    box.append(el('p', '', 'Todas esas fechas tienen horario configurado.'));
  }
  box.hidden = false;
}

/* =========================================================
   Calendario para editar día por día
   ========================================================= */
function renderTabs() {
  const configured = configuredMonths();
  $('calendar-empty').hidden = configured.length > 0;
  $('calendar-wrap').hidden = configured.length === 0;

  $('month-tabs').replaceChildren(...configured.map((key) => {
    const chip = el('button', 'chip', viewLabel(key));
    chip.type = 'button';
    chip.dataset.view = key;
    chip.setAttribute('aria-pressed', String(key === state.view));
    return chip;
  }));
}

function editorCell(date) {
  const key = toKey(date);
  const entry = state.days.get(key);
  const editable = isEditable(date);

  const cell = el('button', 'dcal__cell');
  cell.type = 'button';
  cell.dataset.date = key;
  cell.disabled = !editable;
  cell.append(el('span', 'dcal__num', String(date.getDate())));

  let description = 'cerrado';
  if (!editable) {
    cell.classList.add('dcal__cell--past');
    description = 'no se puede editar';
  } else if (entry) {
    const count = slotsOf(entry).length;
    cell.classList.add(count > 0 ? 'dcal__cell--open' : 'dcal__cell--warn');
    cell.append(
      el('span', 'dcal__text', `${entry.start}–${entry.end}`),
      el('span', 'dcal__meta', count > 0 ? plural(count, 'turno', 'turnos') : 'Sin turnos'),
      el('span', 'dcal__dot'),
    );
    description = count > 0 ? `${entry.start} a ${entry.end}, ${plural(count, 'turno', 'turnos')}` : 'sin turnos, revisa el horario';
  } else {
    cell.append(el('span', 'dcal__meta', 'Cerrado'));
  }

  cell.setAttribute('aria-label', `${formatLong(date)}: ${description}`);
  return cell;
}

function renderEditor() {
  if (!state.view) {
    $('editor-grid').replaceChildren();
    return;
  }
  const { year, month } = monthParts(state.view);
  $('editor-grid').replaceChildren(...buildMonth(year, month).map((date) =>
    date ? editorCell(date) : el('div', 'dcal__cell dcal__cell--empty')));
}

/* =========================================================
   Calendario pequeño y horas del día (lo que ve el cliente)
   ========================================================= */
function renderMini() {
  const configured = configuredMonths();
  const index = configured.indexOf(state.view);

  $('mini-prev').disabled = index <= 0;
  $('mini-next').disabled = index === -1 || index >= configured.length - 1;

  if (!state.view) {
    $('mini-title').textContent = 'Sin meses configurados';
    $('mini-grid').replaceChildren();
    $('mini-stats').textContent = 'Abre al menos un mes para ver tu agenda.';
    return;
  }

  $('mini-title').textContent = viewLabel(state.view);
  $('mini-stats').textContent = statsText(state.view);

  const { year, month } = monthParts(state.view);
  $('mini-grid').replaceChildren(...buildMonth(year, month).map((date) => {
    if (!date) return el('div', 'mini__cell mini__cell--empty');

    const key = toKey(date);
    const count = isEditable(date) ? slotsOf(state.days.get(key)).length : 0;
    const cell = el('button', 'mini__cell', String(date.getDate()));
    cell.type = 'button';
    cell.dataset.date = key;
    cell.disabled = count === 0;
    cell.setAttribute('aria-label', `${formatLong(date)}: ${count > 0 ? plural(count, 'turno disponible', 'turnos disponibles') : 'sin horas'}`);
    if (!isEditable(date)) cell.classList.add('mini__cell--past');
    if (count > 0) cell.classList.add('mini__cell--open');
    if (key === state.previewDay) {
      cell.classList.add('mini__cell--selected');
      cell.setAttribute('aria-pressed', 'true');
    }
    return cell;
  }));
}

function renderPreviewSlots() {
  const container = $('preview-slots');
  const empty = $('preview-empty');

  if (!state.previewDay) {
    $('preview-day-title').textContent = 'Horas de un día';
    container.replaceChildren();
    empty.textContent = 'Cuando tengas días abiertos, elígelos en el calendario para ver sus horas.';
    empty.hidden = false;
    return;
  }

  $('preview-day-title').textContent = upperFirst(formatLong(fromKey(state.previewDay)));
  empty.hidden = true;

  container.replaceChildren(...slotsOf(state.days.get(state.previewDay)).map((time) => {
    const ticket = el('div', 'ticket');
    ticket.append(el('span', 'ticket__time', time), el('span', 'ticket__meta', formatDuration(state.duration)));
    return ticket;
  }));
}

/* =========================================================
   Dibujo general
   ========================================================= */
function refresh() {
  $('saved').hidden = true;
  updateTemplateRows();
  renderMonthPicker();
  renderReschedulePicker();
  renderRescheduleNotice();
  renderTabs();
  renderEditor();
  renderMini();
  renderPreviewSlots();

  let applyLabel = 'Aplicar a este mes';
  if (state.view) {
    const { year, month } = monthParts(state.view);
    applyLabel = `Aplicar a ${monthName(year, month).toLowerCase()}`;
  }
  $('apply-month').textContent = applyLabel;
  $('apply-month').disabled = !state.view;
  $('apply-all').disabled = configuredMonths().length === 0;
  $('clear-month').disabled = !state.view;
}

/* =========================================================
   Ventana para editar un día
   ========================================================= */
const dayModal = $('day-modal');
const dayForm = $('day-form');
let editingKey = null;

function readDayForm() {
  return {
    open: dayForm.elements.open.checked,
    start: dayForm.elements.start.value,
    end: dayForm.elements.end.value,
  };
}

function updateDayForm() {
  const data = readDayForm();
  $('day-times').hidden = !data.open;
  $('day-error').textContent = '';

  const summary = $('day-summary');
  if (!data.open) {
    summary.textContent = 'Este día quedará cerrado: tus clientes no podrán reservar.';
  } else if (entryProblem(data)) {
    summary.textContent = '';
  } else {
    const count = buildSlots(data.start, data.end, state.duration).length;
    summary.textContent = `${plural(count, 'turno', 'turnos')} de ${formatDuration(state.duration)}.`;
  }
}

function openDay(key) {
  editingKey = key;
  const date = fromKey(key);
  const entry = state.days.get(key);
  const base = readTemplate().find((item) => item.id === isoWeekday(date));

  dayForm.elements.open.checked = Boolean(entry);
  dayForm.elements.start.value = entry?.start || base.start || '10:00';
  dayForm.elements.end.value = entry?.end || base.end || '18:00';

  const name = weekdayName(date);
  $('day-title').textContent = upperFirst(formatLong(date));
  $('apply-weekday').textContent = `Aplicar a todos los ${name.endsWith('s') ? name : `${name}s`} de este mes`;

  updateDayForm();
  dayModal.hidden = false;
  document.body.classList.add('is-locked');
  dayForm.elements.open.focus();
}

function closeDay() {
  dayModal.hidden = true;
  document.body.classList.remove('is-locked');
  const key = editingKey;
  editingKey = null;
  return key;
}

function focusDay(key) {
  if (key) document.querySelector(`#editor-grid [data-date="${key}"]`)?.focus();
}

function saveDay(toAllSameWeekday) {
  const data = readDayForm();
  if (data.open) {
    const problem = entryProblem(data);
    if (problem) {
      $('day-error').textContent = problem;
      return;
    }
  }

  const date = fromKey(editingKey);
  const targets = toAllSameWeekday
    ? datesOf(monthKey(date)).filter((item) => isEditable(item) && item.getDay() === date.getDay()).map(toKey)
    : [editingKey];

  targets.forEach((key) => {
    if (data.open) state.days.set(key, { start: data.start, end: data.end });
    else state.days.delete(key);
  });

  state.previewDay = editingKey;
  const key = closeDay();
  ensurePreviewDay();
  refresh();
  focusDay(key);
}

function cancelDay() {
  focusDay(closeDay());
}

dayForm.addEventListener('input', updateDayForm);
dayForm.addEventListener('change', updateDayForm);
dayForm.addEventListener('submit', (event) => {
  event.preventDefault();
  saveDay(false);
});
$('apply-weekday').addEventListener('click', () => saveDay(true));
dayModal.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', cancelDay));
dayModal.addEventListener('click', (event) => { if (event.target === dayModal) cancelDay(); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !dayModal.hidden) cancelDay();
});

/* =========================================================
   Eventos de la página
   ========================================================= */
const form = $('avail-form');

form.elements.duration.addEventListener('change', () => {
  state.duration = Number(form.elements.duration.value);
  ensurePreviewDay();
  refresh();
});

templateBox.addEventListener('input', () => { showTemplateError(''); refresh(); });
templateBox.addEventListener('change', () => { showTemplateError(''); refresh(); });

$('month-picker').addEventListener('click', (event) => {
  const chip = event.target.closest('[data-month]');
  if (!chip) return;
  setMonthOpen(chip.dataset.month, !state.months.has(chip.dataset.month));
  refresh();
});

$('resched-picker').addEventListener('click', (event) => {
  const chip = event.target.closest('[data-resched-month]');
  if (!chip || chip.disabled) return;
  const key = chip.dataset.reschedMonth;
  setMonthReschedule(key, !state.rescheduleMonths.has(key));
  refresh();
});

$('resched-notice').addEventListener('click', (event) => {
  if (!event.target.closest('#resched-fix')) return;
  const gaps = rescheduleGaps();
  gaps.forEach((key) => setMonthReschedule(key, true));
  if (gaps.length > 0) state.view = gaps[0];
  ensurePreviewDay();
  refresh();
});

form.querySelectorAll('[data-preset]').forEach((button) => {
  button.addEventListener('click', () => {
    const count = Number(button.dataset.preset);
    MONTH_OPTIONS.forEach((key, index) => setMonthOpen(key, index < count));
    refresh();
  });
});

$('month-tabs').addEventListener('click', (event) => {
  const chip = event.target.closest('[data-view]');
  if (!chip) return;
  state.view = chip.dataset.view;
  ensurePreviewDay();
  refresh();
});

function moveMonth(step) {
  const configured = configuredMonths();
  const next = configured[configured.indexOf(state.view) + step];
  if (!next) return;
  state.view = next;
  ensurePreviewDay();
  refresh();
}

$('mini-prev').addEventListener('click', () => moveMonth(-1));
$('mini-next').addEventListener('click', () => moveMonth(1));

$('mini-grid').addEventListener('click', (event) => {
  const cell = event.target.closest('[data-date]');
  if (!cell || cell.disabled) return;
  state.previewDay = cell.dataset.date;
  renderMini();
  renderPreviewSlots();
});

$('editor-grid').addEventListener('click', (event) => {
  const cell = event.target.closest('[data-date]');
  if (cell && !cell.disabled) openDay(cell.dataset.date);
});

$('apply-month').addEventListener('click', () => applyTemplateTo([state.view]));
$('apply-all').addEventListener('click', () => applyTemplateTo(configuredMonths()));

$('clear-month').addEventListener('click', () => {
  datesOf(state.view).filter(isEditable).forEach((date) => state.days.delete(toKey(date)));
  ensurePreviewDay();
  refresh();
});

/* ---------- Guardar ---------- */
function showError(lines) {
  const box = $('avail-error');
  box.replaceChildren();
  lines.forEach((line) => box.append(el('p', '', line)));
  box.hidden = lines.length === 0;
  if (lines.length > 0) {
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    box.focus({ preventScroll: true });
  }
}

function dayLabel(date) {
  return `${date.getDate()} de ${monthName(date.getFullYear(), date.getMonth()).toLowerCase()}`;
}

function findProblems() {
  const open = openMonths();
  if (open.length === 0) return { lines: ['Abre al menos un mes para recibir reservas.'], month: null };

  const bad = [];
  configuredMonths().forEach((key) => {
    datesOf(key).forEach((date) => {
      const entry = state.days.get(toKey(date));
      if (entry && isEditable(date) && slotsOf(entry).length === 0) bad.push(date);
    });
  });

  if (bad.length > 0) {
    const shown = bad.slice(0, 6).map(dayLabel).join(', ');
    const more = bad.length > 6 ? ` y ${bad.length - 6} más` : '';
    return {
      lines: [
        `Con turnos de ${formatDuration(state.duration)}, estos días no tienen espacio para ninguno: ${shown}${more}.`,
        'Amplía su horario, cierra el día o acorta la duración del turno.',
      ],
      month: monthKey(bad[0]),
    };
  }

  const totalSlots = open.reduce((sum, key) => sum + monthStats(key).slots, 0);
  if (totalSlots === 0) {
    return { lines: ['Abre al menos un día con horario para que tus clientes puedan reservar.'], month: null };
  }
  return null;
}

// Esta es la forma de la disponibilidad que se envía a la API
function buildPayload() {
  const configured = configuredMonths();
  return {
    slotMinutes: state.duration,
    weeklyTemplate: readTemplate().map(({ id, open: isOpen, start, end }) => ({
      dayOfWeek: id,
      isOpen,
      startTime: start,
      endTime: end,
    })),
    months: openMonths(),
    rescheduleOnlyMonths: rescheduleOnlyMonths(),
    days: [...state.days.entries()]
      .filter(([key]) => configured.includes(key.slice(0, 7)) && isEditable(fromKey(key)))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, entry]) => ({ date, startTime: entry.start, endTime: entry.end })),
  };
}

// Pone en pantalla una disponibilidad guardada
function applySaved(saved) {
  state.duration = saved.slotMinutes;
  form.elements.duration.value = String(saved.slotMinutes);
  if (saved.weeklyTemplate) fillTemplate(saved.weeklyTemplate);

  // Los meses que ya pasaron no se muestran
  state.months = new Set(saved.months.filter((key) => MONTH_OPTIONS.includes(key)));
  state.rescheduleMonths = new Set((saved.rescheduleOnlyMonths || []).filter((key) => MONTH_OPTIONS.includes(key)));
  state.days = new Map(saved.days.map(({ date, startTime, endTime }) => [date, { start: startTime, end: endTime }]));
  fixView();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showError([]);

  const problems = findProblems();
  if (problems) {
    if (problems.month) {
      state.view = problems.month;
      ensurePreviewDay();
      refresh();
    }
    showError(problems.lines);
    return;
  }

  const button = $('save-button');
  const payload = buildPayload();
  setBusy(button, true, 'Guardando…');

  try {
    await availabilityApi.save(payload);
  } catch (error) {
    showError([error.message]);
    return;
  } finally {
    setBusy(button, false);
  }

  const resched = payload.rescheduleOnlyMonths.length;
  const saved = $('saved');
  saved.textContent = `Agenda guardada: ${plural(payload.months.length, 'mes abierto', 'meses abiertos')}` +
    (resched > 0 ? `, ${plural(resched, 'mes solo para reagendar', 'meses solo para reagendar')}` : '') +
    `, ${plural(payload.days.length, 'día', 'días')} con horario. Las citas que ya tienes no se modifican.`;
  saved.hidden = false;
  saved.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

/* ---------- Inicio: carga la disponibilidad guardada ---------- */
async function loadAvailability() {
  try {
    return await availabilityApi.get();
  } catch (error) {
    if (error.status === 404) return null; // cuenta nueva: aún no tiene disponibilidad
    throw error;
  }
}

async function init() {
  $('editor-weekdays').innerHTML = WEEKDAYS.map((day) => `<div>${day}</div>`).join('');
  $('mini-weekdays').innerHTML = WEEKDAYS.map((day) => `<div>${day.charAt(0)}</div>`).join('');

  const button = $('save-button');
  button.disabled = true;

  try {
    const saved = await loadAvailability();
    if (saved) {
      applySaved(saved);
      state.rescheduleUntil = saved.rescheduleUntil || null;
    } else {
      // Primera vez: se abren los primeros meses con el horario base
      MONTH_OPTIONS.slice(0, DEFAULT_OPEN_MONTHS).forEach((key) => setMonthOpen(key, true));
    }
  } catch (error) {
    showError([error.message]);
  }

  button.disabled = false;
  ensurePreviewDay();
  refresh();
}

setupProfessionalPage();
init();