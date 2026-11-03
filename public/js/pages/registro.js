// Qpo · Registro del profesional
import { auth } from '../api.js';
import { isEmail, slugify, showFieldErrors, showApiError, setBusy, setupPasswordToggles, publicUrl } from '../ui.js';

setupPasswordToggles();

const $ = (id) => document.getElementById(id);
$('slug-base').textContent = publicUrl('');
const form = $('register-form');
const slugInput = form.elements.slug;
const formError = $('form-error');

// Palabras que chocan con rutas del sitio (docs/api.md, sección 3).
// El servidor también las rechaza; aquí solo se avisa antes de enviar.
const RESERVED_SLUGS = ['api', 'admin', 'qupo', 'qpo', 'profesional', 'css', 'js', 'img', 'cita', 'reservar', 'index', 'design-system'];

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
    const service = values.service.value.trim();
  if (service.length < 3) errors.service = 'Escribe tu rubro, por ejemplo "Tatuajes" o "Peluquería".';
  else if (service.length > 40) errors.service = 'Usa un nombre más corto (máximo 40 caracteres).';
  if (!isEmail(values.email.value)) errors.email = 'Escribe un correo válido.';

  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Usa al menos 8 caracteres, con letras y números.';
  }
  if (values.passwordConfirm.value !== password) errors.passwordConfirm = 'Las contraseñas no coinciden.';

  if (slug.length < 3 || slug.length > 40) {
    errors.slug = 'Tu enlace debe tener entre 3 y 40 caracteres.';
  } else if (RESERVED_SLUGS.includes(slug)) {
    errors.slug = 'Ese enlace no está disponible. Prueba con otro.';
  }

  return errors;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  formError.hidden = true;

  const errors = validate();
  showFieldErrors(form, errors);
  if (Object.keys(errors).length > 0) return;

  const values = form.elements;
  const button = $('register-button');
  setBusy(button, true, 'Creando cuenta…');

  try {
    await auth.register({
      businessName: values.businessName.value.trim(),
            service: values.service.value.trim(),
      email: values.email.value.trim(),
      password: values.password.value,
      slug: slugify(values.slug.value),
    });
    $('register-panel').hidden = true;
    $('register-done').hidden = false;
  } catch (error) {
    showApiError(form, error, formError);
  } finally {
    setBusy(button, false);
  }
});