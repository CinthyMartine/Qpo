// Pruebas de las fechas en hora de Chile (utils/dates.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const { addMonths, formatChile } = require('../utils/dates');

test('addMonths: suma meses y cambia de año cuando corresponde', () => {
  assert.equal(addMonths('2026-11', 1), '2026-12');
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-11', 3), '2027-02');
});

test('formatChile: muestra la hora de Chile en formato de 24 horas', () => {
  // 13:30 en UTC son las 10:30 en Chile (horario de verano, UTC-3)
  const text = formatChile('2026-11-10T13:30:00Z');
  assert.match(text, /martes/);
  assert.match(text, /10 de noviembre de 2026/);
  assert.match(text, /10:30/);
});