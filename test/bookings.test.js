// Pruebas de las reglas de reserva (services/bookings.js)
const test = require('node:test');
const assert = require('node:assert/strict');

// bookings.js carga la conexión a la base de datos, que exige DATABASE_URL.
// Estas pruebas no consultan la base, así que basta con un valor de relleno.
process.env.DATABASE_URL ||= 'postgresql://pruebas@localhost:5432/pruebas';

const bookings = require('../services/bookings');

test('minLeadHours: suma 2 horas al plazo de confirmación', () => {
  // Según docs/api.md: minLeadHours = confirmHours + 2
  assert.equal(bookings.minLeadHours(24), 26);
  assert.equal(bookings.minLeadHours(12), 14);
  assert.equal(bookings.minLeadHours(48), 50);
});