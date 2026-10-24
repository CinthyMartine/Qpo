// Qupo · Política de reserva del profesional
import { formatMoney, policyLines, showFieldErrors, formatLead, describeReminders } from '../ui.js';

const $ = (id) => document.getElementById(id);
const form = $('policy-form');
const fields = form.elements;

const SLUG = 'estudio-luna';          // simulado: viene de la cuenta (Fase 3)
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const TEMPLATE = '¡Gracias por venir! Esperamos que hayas quedado feliz con el resultado. Te dejamos los cuidados posteriores y, si tienes cualquier duda, escríbenos. Si te gustó la experiencia, nos ayuda mucho que dejes una reseña.';

let imageUrl = null;

/* ---------- Lectura del formulario ---------- */
function readNumber(element) {
  return element.value === '' ? null : Number(element.value);
}

function readDeposit() {
  const digits = fields.deposit.value.replace(/\D/g, '');
  return digits === '' ? null : Number(digits);
}

function readPolicy() {
  return {
    requiresDeposit: fields.requiresDeposit.checked,
deposit: fields.requiresDeposit.checked ? readDeposit() : null,
rescheduleDays: readNumber(fields.rescheduleDays),
    reschedules: readNumber(fields.reschedules),
    confirmHours: readNumber(fields.confirmHours),
    reminders: readReminders(),
    address: fields.address.value.trim(),
    followup: {
      enabled: fields.followupEnabled.checked,
      text: fields.followupText.value.trim(),
      delay: readNumber(fields.followupDelay),
      reviewUrl: fields.reviewUrl.value.trim(),
    },
  };
}

/* ---------- Vista previa para el cliente ---------- */
function renderPreview() {
  const policy = readPolicy();
    const reminderText = describeReminders(policy.reminders);
  $('reminders-hint').textContent = reminderText
    ? `Tu cliente recibirá un aviso ${reminderText} antes de su cita.` : '';
  $('preview-deposit-box').hidden = !policy.requiresDeposit;
$('preview-lead').textContent = policy.requiresDeposit
  ? 'Antes de pagar, el cliente ve el abono y acepta esta política.'
  : 'El cliente reserva sin pagar y acepta esta política.';
$('preview-deposit').textContent = policy.deposit ? formatMoney(policy.deposit) : '—';

  const items = policyLines(policy).map((text) => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  });
  $('preview-list').replaceChildren(...items);
}

/* ---------- Validación ---------- */
function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function validate() {
  const policy = readPolicy();
  const errors = {};

 if (policy.requiresDeposit) {
  if (policy.deposit === null) errors.deposit = 'Define el monto del abono.';
  else if (policy.deposit < 1000 || policy.deposit > 500000) errors.deposit = 'El abono debe estar entre $1.000 y $500.000.';
}

if (policy.reschedules === null) errors.reschedules = 'Elige cuántos reagendamientos permites.';
else if (policy.reschedules > 0 && policy.rescheduleDays === null) errors.rescheduleDays = 'Elige el plazo para reagendar.';
  if (policy.confirmHours === null) errors.confirmHours = 'Elige tu plazo de confirmación (máximo 24 horas).';
    if (policy.reminders.some((hours) => hours === null)) {
    errors.reminders = 'Elige cuándo enviar cada recordatorio, o quita el que sobre.';
  } else if (new Set(policy.reminders).size !== policy.reminders.length) {
    errors.reminders = 'Hay dos recordatorios iguales. Cambia uno o quítalo.';
  }
  if (policy.address.length < 5) errors.address = 'Escribe la dirección donde atiendes.';

  if (policy.followup.enabled) {
    if (policy.followup.text.length < 10) errors.followupText = 'Escribe el mensaje que recibirá tu cliente.';
    if (policy.followup.delay === null) errors.followupDelay = 'Elige cuándo se envía el mensaje.';
    if (policy.followup.reviewUrl && !isHttpsUrl(policy.followup.reviewUrl)) {
      errors.reviewUrl = 'Escribe un enlace completo que empiece con https://';
    }

    const file = fields.followupImage.files[0];
    if (file && !file.type.startsWith('image/')) errors.followupImage = 'El archivo debe ser una imagen.';
    else if (file && file.size > MAX_IMAGE_BYTES) errors.followupImage = 'La imagen pesa más de 2 MB.';
  }

  return errors;
}

/* ---------- Imagen adjunta ---------- */
function clearImage() {
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = null;
  fields.followupImage.value = '';
  $('image-preview').hidden = true;
}

fields.followupImage.addEventListener('change', () => {
  const file = fields.followupImage.files[0];
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = null;

  if (file && file.type.startsWith('image/')) {
    imageUrl = URL.createObjectURL(file);
    $('image-thumb').src = imageUrl;
  }
  $('image-preview').hidden = !imageUrl;
});

$('remove-image').addEventListener('click', clearImage);

/* ---------- Eventos del formulario ---------- */
fields.deposit.addEventListener('blur', () => {
  const amount = readDeposit();
  if (amount !== null) fields.deposit.value = new Intl.NumberFormat('es-CL').format(amount);
});

fields.followupEnabled.addEventListener('change', () => {
  $('followup-fields').hidden = !fields.followupEnabled.checked;
});

$('use-template').addEventListener('click', () => {
  fields.followupText.value = TEMPLATE;
  fields.followupText.focus();
});

fields.requiresDeposit.addEventListener('change', () => {
  $('deposit-fields').hidden = !fields.requiresDeposit.checked;
});

form.addEventListener('input', renderPreview);
form.addEventListener('change', renderPreview);

/* ---------- Guardar y publicar ---------- */
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const errors = validate();
  showFieldErrors(form, errors);
  if (Object.keys(errors).length > 0) return;

  const button = $('save-button');
  button.disabled = true;
  button.textContent = 'Guardando…';
  await new Promise((resolve) => setTimeout(resolve, 800)); // simula la API (Fase 3)

  const badge = $('status-badge');
  badge.className = 'badge badge--ok';
  badge.textContent = 'Enlace publicado';

  $('publish-link').textContent = `qupo.cl/${SLUG}`;
  $('publish-card').hidden = false;
  $('publish-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('publish-card').focus({ preventScroll: true });

  button.disabled = false;
  button.textContent = 'Guardar cambios';
});

$('copy-link').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText(`https://qupo.cl/${SLUG}`);
    button.textContent = 'Copiado';
  } catch {
    button.textContent = 'No se pudo copiar';
  }
  setTimeout(() => { button.textContent = 'Copiar enlace'; }, 2000);
});

/* ---------- Inicio ---------- */
/* ---------- Recordatorios ---------- */
const MAX_REMINDERS = 3;
const REMINDER_HOURS = [168, 72, 48, 24, 12, 6, 3, 2, 1]; // horas antes de la cita
const remindersList = $('reminders-list');

function reminderRow() {
  const row = document.createElement('li');
  row.className = 'reminder';

  const number = document.createElement('span');
  number.className = 'reminder__num';

  const select = document.createElement('select');
  select.className = 'field__input';

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Elige una opción';
  placeholder.disabled = true;
  placeholder.selected = true;
  select.append(placeholder);

  REMINDER_HOURS.forEach((hours) => {
    const option = document.createElement('option');
    option.value = String(hours);
    option.textContent = `${formatLead(hours)} antes`;
    select.append(option);
  });

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'btn btn--sm';
  remove.dataset.removeReminder = 'true';
  remove.textContent = 'Quitar';

  row.append(number, select, remove);
  return row;
}

function updateReminderRows() {
  const rows = [...remindersList.children];
  rows.forEach((row, index) => {
    row.querySelector('.reminder__num').textContent = `Recordatorio ${index + 1}`;
    row.querySelector('select').setAttribute('aria-label', `Recordatorio ${index + 1}`);
    row.querySelector('[data-remove-reminder]').hidden = rows.length === 1;
  });
  $('add-reminder').hidden = rows.length >= MAX_REMINDERS;
}

function readReminders() {
  return [...remindersList.querySelectorAll('select')]
    .map((select) => (select.value === '' ? null : Number(select.value)));
}

$('add-reminder').addEventListener('click', () => {
  remindersList.append(reminderRow());
  updateReminderRows();
  renderPreview();
  remindersList.lastElementChild.querySelector('select').focus();
});

remindersList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove-reminder]');
  if (!button) return;
  button.closest('.reminder').remove();
  updateReminderRows();
  renderPreview();
});

/* ---------- Inicio ---------- */
remindersList.append(reminderRow());
updateReminderRows();
renderPreview();