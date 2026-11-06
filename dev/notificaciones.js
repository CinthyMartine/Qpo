// Simulador de notificaciones (solo desarrollo)
// Muestra los avisos guardados en la tabla notifications. Todo se escribe con
// textContent (nunca innerHTML), porque los textos vienen de la base de datos.

const TYPE_LABELS = {
  booking_received: 'Reserva recibida',
  new_booking: 'Nueva reserva (al profesional)',
  confirmation: 'Confirmación',
  reminder: 'Recordatorio',
  reschedule: 'Reagendamiento',
  cancellation: 'Cancelación',
  rejection: 'Rechazo',
  refund: 'Devolución del abono',
  followup: 'Seguimiento',
  close_reminder: 'Cerrar cita (al profesional)',
  password_reset: 'Recuperar contraseña',
  test: 'Prueba',
};
const CHANNEL_LABELS = { email: 'Correo', whatsapp: 'WhatsApp' };
  const STATUS_LABELS = {
    sent: ['badge badge--ok', 'Enviado'],
    pending: ['badge badge--pending', 'Enviando…'],
    failed: ['badge badge--warn', 'Falló'],
    simulated: ['badge', 'Simulado'],
  };
const NO_APPOINTMENT = 'none';

const els = {
  appointment: document.getElementById('filter-appointment'),
  type: document.getElementById('filter-type'),
  channel: document.getElementById('filter-channel'),
  auto: document.getElementById('auto-refresh'),
  refresh: document.getElementById('refresh-button'),
  test: document.getElementById('test-button'),
  tasks: document.getElementById('tasks-button'),
  clear: document.getElementById('clear-button'),
  error: document.getElementById('page-error'),
  count: document.getElementById('count'),
  groups: document.getElementById('groups'),
};

let all = [];

/* ---------- Utilidades ---------- */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function formatChile(iso) {
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(iso));
}

// Solo deja pasar enlaces http(s) o rutas del mismo sitio
function safeUrl(url) {
  try {
    const parsed = new URL(url, window.location.origin);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

function showError(message) {
  els.error.textContent = message;
  els.error.hidden = !message;
}

async function api(method, path, body) {
  const options = { method, headers: { Accept: 'application/json' } };
  if (body) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await fetch(`/api/dev${path}`, options);
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message || 'No se pudo completar la acción.');
  return data;
}

/* ---------- Filtros ---------- */
function fillSelect(select, options, allLabel) {
  const current = select.value;
  select.replaceChildren(new Option(allLabel, ''));
  for (const [value, label] of options) select.add(new Option(label, value));
  select.value = options.some(([value]) => value === current) ? current : '';
}

function updateFilters() {
  const appointments = new Map();
  let hasNone = false;
  for (const n of all) {
    if (n.appointmentId) appointments.set(String(n.appointmentId), `${n.reference} · ${n.customerFullName}`);
    else hasNone = true;
  }
  const appointmentOptions = [...appointments];
  if (hasNone) appointmentOptions.push([NO_APPOINTMENT, 'Sin cita (cuenta, pruebas)']);
  fillSelect(els.appointment, appointmentOptions, 'Todas');

  const types = [...new Set(all.map((n) => n.type))].map((t) => [t, TYPE_LABELS[t] || t]);
  fillSelect(els.type, types, 'Todos');
}

function filtered() {
  return all.filter((n) => {
    const key = n.appointmentId ? String(n.appointmentId) : NO_APPOINTMENT;
    return (!els.appointment.value || els.appointment.value === key)
      && (!els.type.value || els.type.value === n.type)
      && (!els.channel.value || els.channel.value === n.channel);
  });
}

/* ---------- Dibujo ---------- */
function renderMessage(n) {
  const card = el('article', `sim-msg sim-msg--${n.channel}`);

  const top = el('div', 'sim-msg__top');
  top.append(
    el('span', 'badge badge--info', TYPE_LABELS[n.type] || n.type),
    el('span', null, `${CHANNEL_LABELS[n.channel] || n.channel} → ${n.recipient}`),
    el('span', null, `· ${formatChile(n.createdAt)}`),
  );
    const [statusClass, statusText] = STATUS_LABELS[n.status] || ['badge', n.status];
  top.append(el('span', statusClass, statusText));
  card.append(top);
  if (n.error) card.append(el('p', 'alert alert--warn', `Error: ${n.error}`));

  const content = n.channel === 'whatsapp' ? el('div', 'sim-msg__bubble') : card;
  if (n.subject) content.append(el('h3', 'sim-msg__subject', n.subject));
  content.append(el('p', 'sim-msg__body', n.body));

  const links = el('div', 'sim-msg__links');
  for (const link of n.links || []) {
    const href = safeUrl(link.url);
    if (!href) continue;
    const a = el('a', 'btn btn--sm btn--primary', link.label);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    links.append(a);
  }
  if (links.childElementCount) content.append(links);

  if (content !== card) card.append(content);
  return card;
}

function render() {
  const list = filtered();
  els.count.textContent = `${list.length} ${list.length === 1 ? 'aviso' : 'avisos'}`;

  if (!list.length) {
    const empty = el('section', 'card sim-empty');
    empty.append(el('p', null, all.length
      ? 'Ningún aviso coincide con los filtros.'
      : 'Todavía no hay avisos. Usa la app (o el botón "Mensaje de prueba") y aparecerán aquí.'));
    els.groups.replaceChildren(empty);
    return;
  }

  // Agrupar por cita, manteniendo el orden del más reciente
  const groups = new Map();
  for (const n of list) {
    const key = n.appointmentId ? String(n.appointmentId) : NO_APPOINTMENT;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(n);
  }

  const sections = [];
  for (const [key, messages] of groups) {
    const first = messages[0];
    const section = el('section', 'card sim-group');
    const head = el('div', 'sim-group__head');
    if (key === NO_APPOINTMENT) {
      head.append(el('h2', 'sim-group__title', 'Sin cita'),
        el('span', 'sim-group__meta', 'Avisos de la cuenta y de prueba'));
    } else {
      head.append(el('h2', 'sim-group__title', `${first.reference} · ${first.customerFullName}`),
        el('span', 'sim-group__meta', `Cita: ${formatChile(first.startsAt)} · ${first.businessName}`));
    }
    head.append(el('span', 'badge', `${messages.length} ${messages.length === 1 ? 'aviso' : 'avisos'}`));

    const items = el('div', 'sim-list');
    items.append(...messages.map(renderMessage));
    section.append(head, items);
    sections.push(section);
  }
  els.groups.replaceChildren(...sections);
}

/* ---------- Acciones ---------- */
async function load() {
  try {
    const data = await api('GET', '/notifications');
    all = data.notifications;
    showError('');
    updateFilters();
    render();
  } catch (error) {
    showError(`No se pudieron cargar los avisos: ${error.message} ¿Está corriendo el servidor?`);
  }
}

els.refresh.addEventListener('click', load);
for (const select of [els.appointment, els.type, els.channel]) select.addEventListener('change', render);

els.test.addEventListener('click', async () => {
  try {
    await api('POST', '/notifications/test', { channel: 'email' });
    await load();
  } catch (error) {
    showError(error.message);
  }
});

// Ejecuta ahora los recordatorios, seguimientos, vencimientos, etc. (sin esperar el minuto)
els.tasks.addEventListener('click', async () => {
  els.tasks.disabled = true;
  try {
    const { done } = await api('POST', '/run-tasks');
    const sent = done.sendReminders + done.sendFollowups + done.sendCloseReminders + done.rejectUnconfirmed;
       showError('');
    if (sent > 0) await load();
    els.count.textContent = `Tareas ejecutadas: ${done.sendReminders} recordatorio(s), ${done.sendFollowups} seguimiento(s), `
      + `${done.sendCloseReminders} aviso(s) de cierre y ${done.rejectUnconfirmed} reserva(s) vencida(s).`;
  } catch (error) {
    showError(error.message);
  } finally {
    els.tasks.disabled = false;
  }
});

els.clear.addEventListener('click', async () => {
  if (!window.confirm('¿Borrar todos los avisos del simulador?')) return;
  try {
    await api('DELETE', '/notifications');
    await load();
  } catch (error) {
    showError(error.message);
  }
});

setInterval(() => {
  if (els.auto.checked && !document.hidden) load();
}, 5000);

load();