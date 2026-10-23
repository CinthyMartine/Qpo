// Qupo · Disponibilidad del profesional
import { buildSlots, timeToMinutes } from '../calendar.js';
import { formatDuration, showFieldErrors } from '../ui.js';

const $ = (id) => document.getElementById(id);
const form = $('avail-form');
const daysBox = $('days');

// Día 1 = lunes ... 7 = domingo. Valores iniciales de ejemplo.
const DAYS = [
  { id: 1, name: 'Lunes', open: true, start: '10:00', end: '18:00' },
  { id: 2, name: 'Martes', open: true, start: '10:00', end: '18:00' },
  { id: 3, name: 'Miércoles', open: true, start: '10:00', end: '18:00' },
  { id: 4, name: 'Jueves', open: true, start: '10:00', end: '18:00' },
  { id: 5, name: 'Viernes', open: true, start: '10:00', end: '18:00' },
  { id: 6, name: 'Sábado', open: true, start: '10:00', end: '14:00' },
  { id: 7, name: 'Domingo', open: false, start: '10:00', end: '14:00' },
];

/* ---------- Construcción de las filas ---------- */
function dayRow(day) {
  return `
    <div class="day" data-field="day-${day.id}" data-day="${day.id}">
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
      <p class="field__error"></p>
    </div>`;
}

daysBox.innerHTML = DAYS.map(dayRow).join('');

/* ---------- Lectura del formulario ---------- */
function getDuration() {
  return Number(form.elements.duration.value);
}

function readRow(row) {
  return {
    id: Number(row.dataset.day),
    name: DAYS.find((day) => day.id === Number(row.dataset.day)).name,
    open: row.querySelector('[data-role="open"]').checked,
    start: row.querySelector('[data-role="start"]').value,
    end: row.querySelector('[data-role="end"]').value,
  };
}

function readDays() {
  return [...daysBox.querySelectorAll('.day')].map(readRow);
}

function slotsOf(day) {
  if (!day.open || !day.start || !day.end) return [];
  return buildSlots(day.start, day.end, getDuration());
}

/* ---------- Resumen de cada fila ---------- */
function updateRow(row) {
  const day = readRow(row);
  row.querySelector('[data-role="times"]').hidden = !day.open;

  const summary = row.querySelector('[data-role="summary"]');
  if (!day.open) {
    summary.textContent = 'Cerrado';
    return;
  }
  if (!day.start || !day.end || timeToMinutes(day.end) <= timeToMinutes(day.start)) {
    summary.textContent = '';
    return;
  }

  const count = slotsOf(day).length;
  const leftover = (timeToMinutes(day.end) - timeToMinutes(day.start)) % getDuration();
  if (count === 0) {
    summary.textContent = 'Sin turnos con esta duración';
    return;
  }
  summary.textContent = `${count} ${count === 1 ? 'turno' : 'turnos'}` +
    (leftover > 0 ? ` · sobran ${formatDuration(leftover)} al final` : '');
}

/* ---------- Vista previa ---------- */
function renderPreview() {
  const select = $('preview-day');
  const open = readDays().filter((day) => day.open);
  const previous = select.value;

  select.replaceChildren(...open.map((day) => {
    const option = document.createElement('option');
    option.value = String(day.id);
    option.textContent = day.name;
    return option;
  }));

  if (open.some((day) => String(day.id) === previous)) select.value = previous;
  select.disabled = open.length === 0;

  const day = open.find((item) => String(item.id) === select.value);
  const container = $('preview-slots');
  const empty = $('preview-empty');

  if (!day) {
    container.replaceChildren();
    empty.textContent = 'Activa al menos un día para ver sus turnos.';
    empty.hidden = false;
    return;
  }

  const slots = slotsOf(day);
  container.replaceChildren(...slots.map((time) => {
    const ticket = document.createElement('div');
    ticket.className = 'ticket';
    const label = document.createElement('span');
    label.className = 'ticket__time';
    label.textContent = time;
    const meta = document.createElement('span');
    meta.className = 'ticket__meta';
    meta.textContent = formatDuration(getDuration());
    ticket.append(label, meta);
    return ticket;
  }));

  empty.textContent = slots.length === 0
    ? 'Con este horario y esta duración no sale ningún turno.'
    : '';
  empty.hidden = slots.length > 0;
}

function refresh() {
  daysBox.querySelectorAll('.day').forEach(updateRow);
  renderPreview();
  $('saved').hidden = true;
}

/* ---------- Validación ---------- */
function validate() {
  const errors = {};
  const duration = getDuration();
  const days = readDays();
  const open = days.filter((day) => day.open);

  open.forEach((day) => {
    if (!day.start || !day.end) {
      errors[`day-${day.id}`] = 'Define la hora de inicio y la de término.';
    } else if (timeToMinutes(day.end) <= timeToMinutes(day.start)) {
      errors[`day-${day.id}`] = 'La hora de término debe ser después de la de inicio.';
    } else if (timeToMinutes(day.end) - timeToMinutes(day.start) < duration) {
      errors[`day-${day.id}`] = `Cada turno dura ${formatDuration(duration)}: amplía el horario o acorta el turno.`;
    }
  });

  return { errors, noDays: open.length === 0 };
}

/* ---------- Eventos ---------- */
daysBox.addEventListener('input', refresh);
daysBox.addEventListener('change', refresh);
form.elements.duration.addEventListener('change', refresh);
$('preview-day').addEventListener('change', renderPreview);

$('copy-monday').addEventListener('click', () => {
  const monday = readRow(daysBox.querySelector('[data-day="1"]'));
  [2, 3, 4, 5].forEach((id) => {
    const row = daysBox.querySelector(`[data-day="${id}"]`);
    row.querySelector('[data-role="open"]').checked = monday.open;
    row.querySelector('[data-role="start"]').value = monday.start;
    row.querySelector('[data-role="end"]').value = monday.end;
  });
  refresh();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const { errors, noDays } = validate();

  const daysError = $('days-error');
  daysError.textContent = noDays ? 'Activa al menos un día para que tus clientes puedan reservar.' : '';
  daysError.hidden = !noDays;

  showFieldErrors(form, errors);
  if (noDays) daysBox.querySelector('[data-role="open"]').focus();
  if (noDays || Object.keys(errors).length > 0) return;

  const button = $('save-button');
  button.disabled = true;
  button.textContent = 'Guardando…';
  await new Promise((resolve) => setTimeout(resolve, 800)); // simula la API (Fase 3)

  button.disabled = false;
  button.textContent = 'Guardar disponibilidad';
  $('saved').hidden = false;
  $('saved').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

/* ---------- Inicio ---------- */
refresh();
$('saved').hidden = true;