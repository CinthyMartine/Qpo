// Pruebas de las reglas de reserva y de los avisos al cliente
// Estas funciones no consultan la base de datos, pero sus archivos cargan la conexión:
// por eso se define una DATABASE_URL de prueba (nunca se llega a conectar).
process.env.DATABASE_URL ||= 'postgresql://localhost/prueba';

const test = require('node:test');
const assert = require('node:assert/strict');
const { minLeadHours } = require('../services/bookings');
const { canReschedule } = require('../services/links');
const messages = require('../services/messages');

const HOUR = 3600 * 1000;

test('Anticipación mínima de una reserva nueva = horas para confirmar + 2', () => {
  assert.equal(minLeadHours(1), 3);
  assert.equal(minLeadHours(6), 8);
  assert.equal(minLeadHours(24), 26);
});

// Cita de ejemplo: en 48 horas, límite de 24 h para cambios, 1 reagendamiento
function appointment(overrides = {}) {
  const now = new Date('2026-11-06T12:00:00Z');
  return {
    now,
    a: {
      id: 1,
      starts_at: new Date(now.getTime() + 48 * HOUR),
      reschedules_left: 1,
      policy_snapshot: { cancelLimitHours: 24 },
      ...overrides,
    },
  };
}

test('Reagendar: permitido antes del límite y con reagendamientos disponibles', () => {
  const { a, now } = appointment();
  assert.equal(canReschedule(a, now), true);
});

test('Reagendar: no permitido después del límite para cambios', () => {
  const { a, now } = appointment();
  const later = new Date(now.getTime() + 30 * HOUR); // faltan 18 h y el límite es 24 h
  assert.equal(canReschedule(a, later), false);
});

test('Reagendar: no permitido si ya no quedan reagendamientos', () => {
  const { a, now } = appointment({ reschedules_left: 0 });
  assert.equal(canReschedule(a, now), false);
});

// Datos mínimos que necesitan los textos de los avisos
const citaEjemplo = {
  business_name: 'Cinthy Tattoo',
  customer_full_name: 'Ana Pérez',
  starts_at: '2026-11-10T13:30:00Z',
  policy_snapshot: { address: 'Av. Providencia 1234', instructions: '' },
  reference: 'QP-TEST-0001',
};
const link = (action) => ({ label: action, url: `http://localhost:3000/cita.html?t=abc&accion=${action}` });

test('Recordatorio: con "Reagendar" el texto ofrece las tres opciones', () => {
  const links = [link('asistir'), link('reagendar'), link('cancelar')];
  const message = messages.reminder(citaEjemplo, links);
  assert.match(message.body, /asistencia, reagendar o cancelar/);
  assert.equal(message.links.length, 3);
});

test('Recordatorio: sin "Reagendar" el texto solo ofrece asistir o cancelar', () => {
  const links = [link('asistir'), link('cancelar')];
  const message = messages.reminder(citaEjemplo, links);
  assert.match(message.body, /asistencia o cancelar/);
  assert.doesNotMatch(message.body, /reagendar/);
});

test('Recordatorio: saluda al cliente por su primer nombre', () => {
  const message = messages.reminder(citaEjemplo, [link('asistir'), link('cancelar')]);
  assert.match(message.body, /^Hola Ana:/);
  assert.match(message.subject, /Cinthy Tattoo/);
});