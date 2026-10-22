// Qupo · Inicio de sesión del profesional
import { isEmail, showFieldErrors, setupPasswordToggles } from '../ui.js';

setupPasswordToggles();

const $ = (id) => document.getElementById(id);
const form = $('login-form');
const formError = $('form-error');
const modal = $('recovery-modal');
const recoveryForm = $('recovery-form');

function showFormError(message) {
  formError.textContent = message;
  formError.hidden = !message;
}

// Para revisar el diseño del error: /profesional/login.html?error=credenciales
if (new URLSearchParams(window.location.search).get('error') === 'credenciales') {
  showFormError('Correo o contraseña incorrectos. Revisa tus datos e inténtalo de nuevo.');
}

/* ---------- Iniciar sesión ---------- */
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showFormError('');

  const errors = {};
  if (!isEmail(form.elements.email.value)) errors.email = 'Escribe un correo válido.';
  if (form.elements.password.value === '') errors.password = 'Escribe tu contraseña.';
  showFieldErrors(form, errors);
  if (Object.keys(errors).length > 0) return;

  const button = $('login-button');
  button.disabled = true;
  button.textContent = 'Entrando…';
  await new Promise((resolve) => setTimeout(resolve, 700)); // simula la API (Fase 3)

  form.hidden = true;
  $('login-done').hidden = false;
});

/* ---------- Recuperar contraseña ---------- */
function openModal() {
  recoveryForm.reset();
  showFieldErrors(recoveryForm, {});
  recoveryForm.hidden = false;
  $('recovery-done').hidden = true;
  modal.hidden = false;
  document.body.classList.add('is-locked');
  $('recoveryEmail').focus();
}

function closeModal() {
  modal.hidden = true;
  document.body.classList.remove('is-locked');
  $('open-recovery').focus();
}

$('open-recovery').addEventListener('click', openModal);
modal.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeModal));
modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !modal.hidden) closeModal();
});

recoveryForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const errors = {};
  if (!isEmail(recoveryForm.elements.recoveryEmail.value)) errors.recoveryEmail = 'Escribe un correo válido.';
  showFieldErrors(recoveryForm, errors);
  if (Object.keys(errors).length > 0) return;

  // La respuesta es la misma exista o no la cuenta (así no se filtran correos registrados)
  recoveryForm.hidden = true;
  $('recovery-done').hidden = false;
});