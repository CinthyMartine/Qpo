// Qpo · Retorno de la pasarela de pago
// La pasarela devuelve al cliente a pago.html?r={código de la reserva}.
// La página no confía en la dirección: le pregunta a la API cómo quedó el pago.
import { booking } from '../api.js';
import { formatLong, toChileDate } from '../calendar.js';
import { formatMoney, renderSummary, setBusy } from '../ui.js';

const STATES = ['loading', 'approved', 'pending', 'rejected', 'expired', 'notfound'];
const CHECK_EVERY_MS = 5000; // con el pago pendiente, se revisa cada 5 segundos...
const MAX_CHECKS = 12;       // ...durante un minuto como máximo

const $ = (id) => document.getElementById(id);
const reference = new URLSearchParams(window.location.search).get('r') || '';
let checks = 0;
let timer = null;

// Crea un elemento. El texto siempre va como textContent (nunca como HTML).
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function show(name) {
  STATES.forEach((state) => { $(`state-${state}`).hidden = state !== name; });
}

function bookingUrl(slug) {
  return `/reservar.html?slug=${encodeURIComponent(slug)}`;
}

function whenText(iso) {
  const date = toChileDate(iso);
  return `${formatLong(date)} a las ${date.toTimeString().slice(0, 5)}`;
}

function renderApproved(result) {
  renderSummary($('approved-summary'), [
    ['Profesional', result.businessName],
    ['Fecha y hora', whenText(result.start)],
    ...(result.depositAmount ? [['Abono pagado', formatMoney(result.depositAmount)]] : []),
    ['Código de reserva', result.reference],
  ]);

  const channel = result.channel === 'email' ? 'por correo' : 'por WhatsApp y correo';
  $('approved-steps').replaceChildren(...[
    `El profesional confirma tu hora en un máximo de ${result.confirmHours} ${result.confirmHours === 1 ? 'hora' : 'horas'}.`,
    `Cuando la confirme, te avisaremos ${channel} con los detalles y un botón para agregarla a tu calendario.`,
    'Si no la confirma a tiempo, te devolvemos el abono automáticamente.',
  ].map((text) => el('li', '', text)));
}

async function check() {
  clearTimeout(timer);
  checks += 1;

  let result;
  try {
    result = await booking.status(reference);
  } catch (error) {
    if (error.status === 404) {
      show('notfound');
    } else {
      $('page-error').textContent = error.message;
      $('page-error').hidden = false;
    }
    return;
  }

  switch (result.status) {
    case 'approved':
      renderApproved(result);
      show('approved');
      break;
    case 'rejected':
      $('rejected-link').href = bookingUrl(result.slug);
      show('rejected');
      break;
    case 'expired':
      $('expired-link').href = bookingUrl(result.slug);
      show('expired');
      break;
    default: // pendiente
      show('pending');
      if (checks < MAX_CHECKS) {
        timer = setTimeout(check, CHECK_EVERY_MS);
      } else {
        $('pending-note').textContent = 'El pago sigue en revisión. Apenas la pasarela lo confirme, te avisaremos por los medios que elegiste. Puedes cerrar esta página.';
      }
  }
}

$('btn-refresh').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  setBusy(button, true, 'Revisando…');
  checks = 0;
  await check();
  setBusy(button, false);
});

if (reference) check();
else show('notfound');