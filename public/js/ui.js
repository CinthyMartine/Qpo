// Qupo · Utilidades de interfaz y validación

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

// Texto de la política que acepta el cliente antes de pagar.
// Acepta valores incompletos para poder mostrar una vista previa mientras se escribe.
export function policyLines({ reschedules, depositDays, confirmHours }) {
  const lines = ['Si no avisas, cancelas definitivamente o dejas vencer el abono, lo pierdes.'];

  if (Number.isInteger(reschedules)) {
    lines.push(
      reschedules === 0
        ? 'Esta reserva no permite reagendar.'
        : `Puedes reagendar ${reschedules} ${reschedules === 1 ? 'vez' : 'veces'} sin pagar de nuevo` +
          (depositDays ? `, dentro de ${depositDays} días desde la fecha de tu cita.` : '.')
    );
  }

  if (confirmHours) {
    lines.push(`Si el profesional no confirma en ${confirmHours} ${confirmHours === 1 ? 'hora' : 'horas'}, el abono se devuelve automáticamente.`);
  }

  lines.push('Registramos si asistes a tus citas. Solo el profesional puede ver ese historial.');
  return lines;
}

// 90 -> "1 h 30 min", 60 -> "1 h", 45 -> "45 min"
export function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}