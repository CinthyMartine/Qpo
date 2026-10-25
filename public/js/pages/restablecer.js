// Qupo · Crear una contraseña nueva (enlace del correo de recuperación)
import { auth } from '../api.js';
import { showFieldErrors, showApiError, setBusy, setupPasswordToggles } from '../ui.js';

setupPasswordToggles();

const $ = (id) => document.getElementById(id);
const form = $('reset-form');
const formError = $('form-error');

// El enlace del correo trae el token: restablecer.html?token=...
const token = new URLSearchParams(window.location.search).get('token') || '';

function showExpired() {
  $('reset-panel').hidden = true;
  $('reset-expired').hidden = false;
}

function validate() {
  const password = form.elements.password.value;
  const errors = {};
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Usa al menos 8 caracteres, con letras y números.';
  }
  if (form.elements.passwordConfirm.value !== password) errors.passwordConfirm = 'Las contraseñas no coinciden.';
  return errors;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  formError.hidden = true;

  const errors = validate();
  showFieldErrors(form, errors);
  if (Object.keys(errors).length > 0) return;

  const button = $('reset-button');
  setBusy(button, true, 'Guardando…');

  try {
    await auth.resetPassword({ token, password: form.elements.password.value });
    $('reset-panel').hidden = true;
    $('reset-done').hidden = false;
  } catch (error) {
    if (error.status === 410) showExpired();
    else showApiError(form, error, formError);
  } finally {
    setBusy(button, false);
  }
});

// Sin token no hay nada que hacer
if (!token) showExpired();