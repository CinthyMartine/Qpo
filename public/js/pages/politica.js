// Qupo · Política de reserva del profesional
import { formatMoney, policyLines, showFieldErrors } from '../ui.js';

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
    deposit: readDeposit(),
    depositDays: readNumber(fields.depositDays),
    reschedules: readNumber(fields.reschedules),
    confirmHours: readNumber(fields.confirmHours),
    reminderHours: readNumber(fields.reminderHours),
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

  if (policy.deposit === null) errors.deposit = 'Define el monto del abono.';
  else if (policy.deposit < 1000 || policy.deposit > 500000) errors.deposit = 'El abono debe estar entre $1.000 y $500.000.';

  if (policy.depositDays === null) errors.depositDays = 'Elige la vigencia del abono.';
  if (policy.reschedules === null) errors.reschedules = 'Elige cuántos reagendamientos permites.';
  if (policy.confirmHours === null) errors.confirmHours = 'Elige tu plazo de confirmación (máximo 24 horas).';
  if (policy.reminderHours === null) errors.reminderHours = 'Elige cuándo enviar el recordatorio.';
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
renderPreview();