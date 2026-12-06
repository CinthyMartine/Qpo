// Qpo · Utilidades de interfaz y validación

export function formatMoney(amount) {
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(amount);
}

// Acepta "+56 9 1234 5678", "56912345678" o "912345678" y devuelve "+56912345678".
// Si no es un celular chileno válido, devuelve null.
export function normalizeWhatsapp(value) {
  const digits = value.replace(/\D/g, '');
  const local = digits.startsWith('56') ? digits.slice(2) : digits;
  return /^9\d{8}$/.test(local) ? `+56${local}` : null;
}

export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

// Dibuja una lista de datos (término / descripción) usando textContent,
// para que lo que escriba una persona nunca se interprete como HTML.
export function renderSummary(target, rows) {
  target.replaceChildren();
  rows.forEach(([label, value]) => {
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    target.append(term, description);
  });
}

// Convierte "Estudio Luna Tattoo" en "estudio-luna-tattoo"
export function slugify(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Muestra u oculta los errores de los campos marcados con data-field
// y lleva el foco al primero que tenga error.
export function showFieldErrors(form, errors) {
  form.querySelectorAll('[data-field]').forEach((field) => {
    const message = errors[field.dataset.field];
    field.classList.toggle('field--error', Boolean(message));
    field.querySelector('.field__error').textContent = message || '';
    field.querySelector('.field__input').setAttribute('aria-invalid', String(Boolean(message)));
  });
  form.querySelector('.field--error .field__input')?.focus();
}

// Botones "Mostrar / Ocultar" de los campos de contraseña
export function setupPasswordToggles() {
  document.querySelectorAll('[data-toggle-password]').forEach((button) => {
    const input = document.getElementById(button.dataset.togglePassword);
    button.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.textContent = show ? 'Ocultar' : 'Mostrar';
    });
  });
}

// 24 -> "1 día", 72 -> "3 días", 3 -> "3 horas"
export function formatLead(hours) {
  if (hours % 24 === 0) {
    const days = hours / 24;
    return `${days} ${days === 1 ? 'día' : 'días'}`;
  }
  return `${hours} ${hours === 1 ? 'hora' : 'horas'}`;
}

// [3, 72] -> "3 días y 3 horas"; ignora los valores vacíos y repetidos
export function describeReminders(reminders = []) {
  const parts = [...new Set(reminders.filter(Number.isInteger))]
    .sort((a, b) => b - a)
    .map(formatLead);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

// Texto de la política que acepta el client antes de pagar.
// Acepta valores incompletos para poder mostrar una vista previa mientras se escribe.
export function policyLines({
  requiresDeposit, reschedules, rescheduleDays, rescheduleFrom, rescheduleBeforeDays, confirmHours, cancelLimitHours, reminders = [],
}) {
  const lines = [];

  if (requiresDeposit) {
    lines.push('El abono se descuenta del precio total que acordaste con el profesional.');
    lines.push('Si no asistes, cancelas o dejas vencer el plazo para reagendar, pierdes el abono.');
  } else {
    lines.push('Si no puedes asistir, avísale al profesional con anticipación.');
  }

  if (Number.isInteger(reschedules)) {
    lines.push(
      reschedules === 0
        ? 'Esta reserva no permite reagendar.'
        : `Puedes reagendar ${reschedules} ${reschedules === 1 ? 'vez' : 'veces'}` +
          (requiresDeposit ? ' sin pagar de nuevo' : '') +
          (rescheduleDays ? `, dentro de ${rescheduleDays} días desde la fecha de tu cita.` : '.')
    );
    // Desde cuándo puede ser la nueva hora (en una línea aparte)
    if (reschedules > 0) {
      if (rescheduleFrom === 'after') {
        lines.push('La nueva hora debe ser desde el día siguiente a tu cita original.');
      } else if (rescheduleFrom === 'before' && rescheduleBeforeDays) {
        lines.push(`La nueva hora puede ser desde ${rescheduleBeforeDays} ${rescheduleBeforeDays === 1 ? 'día' : 'días'} antes de tu cita original.`);
      } else if (rescheduleFrom === 'any') {
        lines.push('La nueva hora puede ser antes o después de tu cita original.');
      }
    }
  }

  if (Number.isInteger(cancelLimitHours)) {
    const limit = formatLead(cancelLimitHours);
    lines.push(
      reschedules > 0
        ? `Puedes reagendar o cancelar hasta ${limit} antes de tu cita. Después ya no puedes reagendar, y si cancelas queda registrado como cancelación tardía.`
        : `Si cancelas con menos de ${limit} de anticipación, queda registrado como cancelación tardía.`
    );
  }

  if (confirmHours) {
    const unit = confirmHours === 1 ? 'hora' : 'horas';
    lines.push(`Si el profesional no confirma en ${confirmHours} ${unit}, ` +
      (requiresDeposit ? 'el abono se devuelve automáticamente.' : 'la reserva se cancela automáticamente.'));
  }

  const reminderText = describeReminders(reminders);
  if (reminderText) {
    const noun = new Set(reminders.filter(Number.isInteger)).size === 1 ? 'un recordatorio' : 'recordatorios';
    lines.push(`Te enviaremos ${noun} ${reminderText} antes de tu cita.`);
  }

  lines.push('Registramos si asistes a tus citas. Solo el profesional puede ver ese historial.');
  lines.push('Para ver o eliminar tus datos personales, escribe a privacidad.qpo@gmail.com indicando tu RUT o WhatsApp.');
  return lines;
}

// 90 -> "1 h 30 min", 60 -> "1 h", 45 -> "45 min"
export function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

// Muestra un error de la API en un formulario.
// Si el error trae mensajes por campo que existen en el formulario, se muestran bajo cada campo.
// Si no, se muestra el mensaje general en la caja indicada (box).
export function showApiError(form, error, box) {
  const fields = error?.fields || {};
  const matchesForm = form
    ? [...form.querySelectorAll('[data-field]')].some((field) => fields[field.dataset.field])
    : false;

  if (form) showFieldErrors(form, matchesForm ? fields : {});
  if (box) {
    box.textContent = matchesForm ? '' : (error?.message || 'Ocurrió un error inesperado. Inténtalo de nuevo.');
    box.hidden = matchesForm;
  }
}

// Desactiva un botón mientras se espera la respuesta y luego le devuelve su texto.
export function setBusy(button, busy, busyText = 'Guardando…') {
  if (busy) {
    button.dataset.idleText = button.textContent;
    button.textContent = busyText;
  } else if (button.dataset.idleText) {
    button.textContent = button.dataset.idleText;
  }
  button.disabled = busy;
}

// Anticipación mínima de reserva: el plazo de confirmación más este margen,
// para que el profesional siempre alcance a confirmar antes de la cita.
export const LEAD_MARGIN_HOURS = 2;

export function minLeadHours(confirmHours) {
  return confirmHours + LEAD_MARGIN_HOURS;
}

// Valida un RUT chileno con su dígito verificador (módulo 11).
// Acepta "12.345.678-5", "12345678-5" o "123456785" y devuelve "12345678-5".
// Si no es válido, devuelve null.
export function normalizeRut(value) {
  const clean = String(value).replace(/[^0-9kK]/g, '').toUpperCase();
  const body = clean.slice(0, -1);
  const digit = clean.slice(-1);
  if (!/^\d{7,8}$/.test(body)) return null;

  let sum = 0;
  let factor = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const rest = 11 - (sum % 11);
  const expected = rest === 11 ? '0' : rest === 10 ? 'K' : String(rest);

  return digit === expected ? `${body}-${digit}` : null;
}

// "12345678-5" -> "12.345.678-5"
export function formatRut(rut) {
  const [body, digit] = rut.split('-');
  return `${Number(body).toLocaleString('es-CL')}-${digit}`;
}

// Enlace público de reservas de un profesional, ej. http://localhost:3000/cinthytattoo
// Usa la dirección donde está abierta la app: hoy localhost, con dominio será el dominio.
export function publicUrl(slug) {
  return `${window.location.origin}/${slug}`;
}