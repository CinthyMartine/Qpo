// Qpo · Política de reserva del profesional
import { policy as policyApi } from '../api.js';
import { getSession, setupProfessionalPage } from '../session.js';
import { formatMoney, policyLines, showFieldErrors, showApiError, setBusy, formatLead, describeReminders, minLeadHours, publicUrl } from '../ui.js';

const $ = (id) => document.getElementById(id);
const form = $('policy-form');
const fields = form.elements;
const pageError = $('page-error');
const saveButton = $('save-button');

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_REMINDERS = 3;
const REMINDER_HOURS = [168, 72, 48, 24, 12, 6, 3, 2, 1]; // horas antes de la cita
const TEMPLATE = '¡Gracias por venir! Esperamos que hayas quedado feliz con el resultado. Te dejamos los cuidados posteriores y, si tienes cualquier duda, escríbenos. Si te gustó la experiencia, nos ayuda mucho que dejes una reseña.';

let slug = '';

// Imagen del mensaje de seguimiento:
// savedUrl = la que ya está guardada, file = la nueva elegida, removed = se pidió quitarla
const image = { savedUrl: null, file: null, removed: false, objectUrl: null };

/* =========================================================
   Recordatorios
   ========================================================= */
const remindersList = $('reminders-list');

function reminderRow(hours = null) {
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

  REMINDER_HOURS.forEach((value) => {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = `${formatLead(value)} antes`;
    select.append(option);
  });
  if (hours) select.value = String(hours);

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

function setReminders(list = []) {
  const values = list.length > 0 ? list : [null];
  remindersList.replaceChildren(...values.map(reminderRow));
  updateReminderRows();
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

/* =========================================================
   Lectura y llenado del formulario
   ========================================================= */
function readNumber(element) {
  return element.value === '' ? null : Number(element.value);
}

function readDeposit() {
  const digits = fields.deposit.value.replace(/\D/g, '');
  return digits === '' ? null : Number(digits);
}

// Esta es la forma de la política que se envía a la API
function readPolicy() {
  const requiresDeposit = fields.requiresDeposit.checked;
  return {
    requiresDeposit,
    deposit: requiresDeposit ? readDeposit() : null,
    reschedules: readNumber(fields.reschedules),
    rescheduleDays: readNumber(fields.rescheduleDays),
    rescheduleFrom: fields.rescheduleFrom.value || 'any',
    rescheduleBeforeDays: fields.rescheduleFrom.value === 'before' ? readNumber(fields.rescheduleBeforeDays) : null,
    confirmHours: readNumber(fields.confirmHours),
    cancelLimitHours: readNumber(fields.cancelLimitHours),
    reminders: readReminders(),
    address: fields.address.value.trim(),
    instructions: fields.instructions.value.trim(),
    formGuide: fields.formGuide.value.trim(),
    followup: {
      enabled: fields.followupEnabled.checked,
      text: fields.followupText.value.trim(),
      delay: readNumber(fields.followupDelay),
      reviewUrl: fields.reviewUrl.value.trim(),
      rebook: fields.followupRebook.checked,
    },
  };
}

const toSelectValue = (value) => (value === null || value === undefined ? '' : String(value));

// Pone en el formulario una política guardada
function fillForm(policy) {
  fields.requiresDeposit.checked = policy.requiresDeposit;
  fields.deposit.value = policy.deposit ? new Intl.NumberFormat('es-CL').format(policy.deposit) : '';
  $('deposit-fields').hidden = !policy.requiresDeposit;

  fields.reschedules.value = toSelectValue(policy.reschedules);
  fields.rescheduleDays.value = toSelectValue(policy.rescheduleDays);
  fields.rescheduleFrom.value = policy.rescheduleFrom || 'any';
  fields.rescheduleBeforeDays.value = toSelectValue(policy.rescheduleBeforeDays);
  $('reschedule-before-field').hidden = fields.rescheduleFrom.value !== 'before';
  fields.confirmHours.value = toSelectValue(policy.confirmHours);
  fields.cancelLimitHours.value = String(policy.cancelLimitHours ?? 24);
  setReminders(policy.reminders);

  fields.address.value = policy.address || '';
  fields.instructions.value = policy.instructions || '';
  fields.formGuide.value = policy.formGuide || '';

  const followup = policy.followup || {};
  fields.followupEnabled.checked = Boolean(followup.enabled);
  $('followup-fields').hidden = !followup.enabled;
  fields.followupText.value = followup.text || '';
  fields.followupDelay.value = toSelectValue(followup.delay);
  fields.reviewUrl.value = followup.reviewUrl || '';
  fields.followupRebook.checked = Boolean(followup.rebook);

  image.savedUrl = followup.imageUrl || null;
  showImage(image.savedUrl);
}

/* =========================================================
   Vista previa para el cliente
   ========================================================= */
function renderPreview() {
  const policy = readPolicy();
   const reminderText = describeReminders(policy.reminders);
  // Recordatorios que llegan después del límite: ya no ofrecen "Reagendar"
  const lateReminders = policy.cancelLimitHours
    ? policy.reminders.filter((hours) => Number.isInteger(hours) && hours < policy.cancelLimitHours)
    : [];
  $('reminders-hint').textContent = [
    reminderText ? `Tu cliente recibirá un aviso ${reminderText} antes de su cita.` : '',
    lateReminders.length > 0
      ? `El aviso de ${describeReminders(lateReminders)} antes llega después de tu límite para reagendar: solo ofrecerá "Asistiré" y "Cancelar".`
      : '',
  ].filter(Boolean).join(' ');

  $('preview-deposit-box').hidden = !policy.requiresDeposit;
  $('preview-lead').textContent = policy.requiresDeposit
    ? 'Antes de pagar, el cliente ve el abono y acepta esta política.'
    : 'El cliente reserva sin pagar y acepta esta política.';
  $('preview-deposit').textContent = policy.deposit ? formatMoney(policy.deposit) : '—';
    $('lead-hint').textContent = policy.confirmHours
    ? `Tus clientes podrán reservar horas que empiecen al menos ${formatLead(minLeadHours(policy.confirmHours))} después de reservar, para que alcances a confirmar.`
    : '';

  const items = policyLines(policy).map((text) => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  });
  $('preview-list').replaceChildren(...items);
}

/* =========================================================
   Validación
   ========================================================= */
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
  if (policy.rescheduleFrom === 'before' && policy.rescheduleBeforeDays === null) {
    errors.rescheduleBeforeDays = 'Elige cuántos días antes de la cita puede ser la nueva hora.';
  }
  if (policy.confirmHours === null) errors.confirmHours = 'Elige tu plazo de confirmación (máximo 24 horas).';
  if (policy.cancelLimitHours === null) errors.cancelLimitHours = 'Elige hasta cuándo pueden cancelar o reagendar.';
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

/* =========================================================
   Imagen del mensaje de seguimiento
   ========================================================= */
function showImage(url) {
  $('image-thumb').src = url || '';
  $('image-preview').hidden = !url;
}

function releaseObjectUrl() {
  if (image.objectUrl) URL.revokeObjectURL(image.objectUrl);
  image.objectUrl = null;
}

fields.followupImage.addEventListener('change', () => {
  const file = fields.followupImage.files[0];
  releaseObjectUrl();
  image.file = null;

  if (file && file.type.startsWith('image/')) {
    image.file = file;
    image.objectUrl = URL.createObjectURL(file);
    showImage(image.objectUrl);
  } else {
    showImage(image.removed ? null : image.savedUrl);
  }
});

$('remove-image').addEventListener('click', () => {
  releaseObjectUrl();
  image.file = null;
  fields.followupImage.value = '';
  if (image.savedUrl) image.removed = true;
  showImage(null);
});

// Sube la imagen nueva o borra la anterior, según lo que se haya hecho
async function saveImage() {
  if (image.file) {
    const { followupImageUrl } = await policyApi.uploadFollowupImage(image.file);
    image.savedUrl = followupImageUrl;
    image.file = null;
    image.removed = false;
    fields.followupImage.value = '';
    releaseObjectUrl();
    showImage(image.savedUrl);
  } else if (image.removed && image.savedUrl) {
    await policyApi.deleteFollowupImage();
    image.savedUrl = null;
    image.removed = false;
  }
}

/* =========================================================
   Estado del enlace publicado
   ========================================================= */
function showPublished(published) {
  const badge = $('status-badge');
  badge.className = published ? 'badge badge--ok' : 'badge badge--pending';
  badge.textContent = published ? 'Enlace publicado' : 'Enlace sin publicar';
  saveButton.textContent = published ? 'Guardar cambios' : 'Guardar y publicar mi enlace';
}

function showPublishCard({ justSaved = false } = {}) {
  // El texto, "Copiar enlace" y "Ver mi página" usan la misma dirección
  const url = publicUrl(slug);
  $('publish-link').textContent = url;
  $('view-page').href = url;

  const card = $('publish-card');
  card.hidden = false;
  // El mensaje "Política guardada" solo aparece justo después de guardar
  $('publish-saved').hidden = !justSaved;

  // Solo después de guardar se baja hasta el cuadro; al entrar a la página, no
  if (justSaved) {
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    card.focus({ preventScroll: true });
  }
}

function showPageError(error) {
  showApiError(null, error, pageError);
  pageError.scrollIntoView({ behavior: 'smooth', block: 'center' });
  pageError.focus({ preventScroll: true });
}

/* =========================================================
   Eventos del formulario
   ========================================================= */
fields.deposit.addEventListener('blur', () => {
  const amount = readDeposit();
  if (amount !== null) fields.deposit.value = new Intl.NumberFormat('es-CL').format(amount);
});

fields.requiresDeposit.addEventListener('change', () => {
  $('deposit-fields').hidden = !fields.requiresDeposit.checked;
});

fields.rescheduleFrom.addEventListener('change', () => {
  $('reschedule-before-field').hidden = fields.rescheduleFrom.value !== 'before';
});

fields.followupEnabled.addEventListener('change', () => {
  $('followup-fields').hidden = !fields.followupEnabled.checked;
});

$('use-template').addEventListener('click', () => {
  fields.followupText.value = TEMPLATE;
  fields.followupText.focus();
});

form.addEventListener('input', renderPreview);
form.addEventListener('change', renderPreview);

/* ---------- Guardar y publicar ---------- */
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  pageError.hidden = true;

  const errors = validate();
  showFieldErrors(form, errors);
  if (Object.keys(errors).length > 0) return;

  setBusy(saveButton, true, 'Guardando…');
  let result = null;

  try {
    result = await policyApi.save(readPolicy());
    await saveImage();
  } catch (error) {
    if (Object.keys(error.fields || {}).length > 0) showApiError(form, error, pageError);
    else showPageError(error);
  } finally {
    setBusy(saveButton, false);
  }

  if (!result) return;
  showPublished(result.published);
  showPublishCard({ justSaved: true });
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

/* =========================================================
   Inicio: carga la cuenta y la política guardada
   ========================================================= */
async function loadPolicy() {
  try {
    const { policy } = await policyApi.get();
    return policy;
  } catch (error) {
    if (error.status === 404) return null; // cuenta nueva: aún no tiene política
    throw error;
  }
}

async function init() {
  setReminders();
  renderPreview();
  saveButton.disabled = true;
  saveButton.textContent = 'Cargando…';

  let published = false;
  try {
        const [session, policy] = await Promise.all([getSession(), loadPolicy()]);
    slug = session.professional.slug;
    published = session.published;
    if (policy) fillForm(policy);
  } catch (error) {
    showPageError(error);
  }

  saveButton.disabled = false;
  showPublished(published);
  if (published) showPublishCard(); // si ya está publicado, el enlace queda siempre a la vista
  renderPreview();
}

setupProfessionalPage();
init();