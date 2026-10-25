// Qupo · Sesión del profesional
// Se usa en las pantallas del área del profesional (panel, política y disponibilidad):
// revisa la sesión, muestra el nombre del negocio, avisa lo que falta configurar
// y maneja el botón "Cerrar sesión".
import { auth } from './api.js';
import { setBusy } from './ui.js';

let sessionPromise = null;

// Pide la sesión una sola vez por página, aunque varias partes la usen
export function getSession() {
  if (!sessionPromise) sessionPromise = auth.me();
  return sessionPromise;
}

// Aviso arriba de la página si falta algo para recibir reservas
function showSetupNotice({ hasPolicy, hasAvailability }) {
  const page = window.location.pathname;
  let notice = null;

  if (!hasPolicy && !page.endsWith('/politica.html')) {
    notice = ['Tu enlace de reservas aún no está publicado.', '/profesional/politica.html', 'Define tu política'];
  } else if (hasPolicy && !hasAvailability && !page.endsWith('/disponibilidad.html')) {
    notice = ['Tus clientes todavía no ven horas para reservar.', '/profesional/disponibilidad.html', 'Configura tu disponibilidad'];
  }
  if (!notice) return;

  const [text, href, label] = notice;
  const box = document.createElement('p');
  box.className = 'alert';
  box.setAttribute('role', 'status');

  const link = document.createElement('a');
  link.className = 'link';
  link.href = href;
  link.textContent = label;

  box.append(`${text} `, link);
  document.querySelector('main')?.prepend(box);
}

async function logout(button) {
  setBusy(button, true, 'Cerrando…');
  try {
    await auth.logout();
    window.location.replace('/profesional/login.html');
  } catch {
    setBusy(button, false);
    button.title = 'No se pudo cerrar la sesión. Inténtalo de nuevo.';
  }
}

// Llamar una vez al cargar cada pantalla del profesional
export async function setupProfessionalPage() {
  const button = document.getElementById('logout-button');
  button?.addEventListener('click', () => logout(button));

  try {
    const session = await getSession();
    const name = document.getElementById('session-name');
    if (name) name.textContent = session.professional.businessName;
    showSetupNotice(session);
  } catch {
    // Sesión vencida: api.js ya lleva al login. Otros errores los muestra cada pantalla.
  }
}