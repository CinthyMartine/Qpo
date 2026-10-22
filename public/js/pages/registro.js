// Qupo · Registro del profesional
import { isEmail, slugify, showFieldErrors, setupPasswordToggles } from '../ui.js';

setupPasswordToggles();

const $ = (id) => document.getElementById(id);
const form = $('register-form');
const slugInput = form.elements.slug;

// Enlaces que ya existen (simulado; la verificación real la hará la API)
const TAKEN_SLUGS = ['admin', 'qupo', 'estudio-ejemplo'];

let slugEdited = false;

function updatePreview() {
  $('slug-preview').textContent = slugInput.value || 'tu-negocio';
}

// El enlace se arma solo a partir del nombre, hasta que la persona lo edite
form.elements.businessName.addEventListener('input', () => {
  if (slugEdited) return;
  slugInput.value = slugify(form.elements.businessName.value);
  updatePreview();
});

slugInput.addEventListener('input', () => {
  slugEdited = true;
  slugInput.value = slugInput.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  updatePreview();
});

slugInput.addEventListener('blur', () => {
  slugInput.value = slugify(slugInput.value);
  updatePreview();
});

function validate() {
  const values = form.elements;
  const errors = {};
  const password = values.password.value;
  const slug = slugify(values.slug.value);

  if (values.businessName.value.trim().length < 2) errors.businessName = 'Escribe el nombre de tu negocio.';
  if (!isEmail(values.email.value)) errors.email = 'Escribe un correo válido.';

  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Usa al menos 8 caracteres, con letras y números.';
  }
  if (values.passwordConfirm.value !== password) errors.passwordConfirm = 'Las contraseñas no coinciden.';

  if (slug.length < 3 || slug.length > 40) {
    errors.slug = 'Tu enlace debe tener entre 3 y 40 caracteres.';
  } else if (TAKEN_SLUGS.includes(slug)) {
    errors.slug = 'Ese enlace ya está en uso. Prueba con otro.';
  }

  return errors;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const errors = validate();
  showFieldErrors(form, errors);
  if (Object.keys(errors).length > 0) return;

  const button = $('register-button');
  button.disabled = true;
  button.textContent = 'Creando cuenta…';
  await new Promise((resolve) => setTimeout(resolve, 900)); // simula la API (Fase 3)

  $('register-panel').hidden = true;
  $('register-done').hidden = false;
});