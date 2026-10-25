// Qupo · Inicio de sesión del profesional
import { auth } from '../api.js';
import { isEmail, showFieldErrors, showApiError, setBusy, setupPasswordToggles } from '../ui.js';

setupPasswordToggles();

const $ = (id) => document.getElementById(id);
const form = $('login-form');
const formError = $('form-error');
const modal = $('recovery-modal');
const recoveryForm = $('recovery-form');
const recoveryError = $('recovery-error');

// Página a la que se vuelve después de entrar.
// Solo se aceptan páginas del área del profesional, para no redirigir a sitios externos.
function nextPage() {
  const next = new URLSearchParams(window.location.search).get('next');
  const isProPage = /^\/profesional\/[a-z-]+\.html$/.test(next || '');
    const isAuthPage = /\/(login|registro|restablecer)\.html$/.test(next || '');
  return isProPage && !isAuthPage ? next : '/profesional/panel.html';
}

/* ---------- Iniciar sesión ---------- */
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  formError.hidden = true;

  const errors = {};
  if (!isEmail(form.elements.email.value)) errors.email = 'Escribe un correo válido.';
  if (form.elements.password.value === '') errors.password = 'Escribe tu contraseña.';
  showFieldErrors(form, errors);
  if (Object.keys(errors).length > 0) return;

  const button = $('login-button');
  setBusy(button, true, 'Entrando…');

  try {
    await auth.login({
      email: form.elements.email.value.trim(),
      password: form.elements.password.value,
    });
    window.location.replace(nextPage());
  } catch (error) {
    // Correo o contraseña incorrectos: un solo mensaje general (no revela qué correos existen)
    showApiError(null, error, formError);
    setBusy(button, false);
  }
});

/* ---------- Recuperar contraseña ---------- */
function openModal() {
  recoveryForm.reset();
  showFieldErrors(recoveryForm, {});
  recoveryError.hidden = true;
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

recoveryForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  recoveryError.hidden = true;

  const email = recoveryForm.elements.recoveryEmail.value;
  const errors = {};
  if (!isEmail(email)) errors.recoveryEmail = 'Escribe un correo válido.';
  showFieldErrors(recoveryForm, errors);
  if (Object.keys(errors).length > 0) return;

  const button = $('recovery-button');
  setBusy(button, true, 'Enviando…');

  try {
    // La respuesta es la misma exista o no la cuenta (así no se filtran correos registrados)
    await auth.forgotPassword(email.trim());
    recoveryForm.hidden = true;
    $('recovery-done').hidden = false;
  } catch (error) {
    showApiError(null, error, recoveryError);
  } finally {
    setBusy(button, false);
  }
});