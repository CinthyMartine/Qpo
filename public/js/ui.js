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