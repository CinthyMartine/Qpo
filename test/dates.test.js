// Pruebas de las fechas en hora de Chile (utils/dates.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const { addMonths, formatChile, chileToday, chileCurrentMonth } = require('../utils/dates');

test('addMonths: suma meses dentro del mismo año', () => {
  assert.equal(addMonths('2026-05', 0), '2026-05');
  assert.equal(addMonths('2026-03', 2), '2026-05');
});

test('addMonths: cambia de año correctamente', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');  // diciembre → enero
  assert.equal(addMonths('2026-11', 2), '2027-01');  // ejemplo del comentario
  assert.equal(addMonths('2026-11', 12), '2027-11'); // un año completo
  assert.equal(addMonths('2026-01', -1), '2025-12'); // hacia atrás
});

test('formatChile: muestra la hora de Chile según la estación', () => {
  // Noviembre: horario de verano (UTC-3) → 14:30 UTC son las 11:30 en Chile
  const verano = formatChile('2026-11-05T14:30:00Z');
  assert.match(verano, /5 de noviembre de 2026/);
  assert.match(verano, /11:30/);

  // Julio: horario de invierno (UTC-4) → 13:00 UTC son las 09:00 en Chile
  const invierno = formatChile('2026-07-06T13:00:00Z');
  assert.match(invierno, /6 de julio de 2026/);
  assert.match(invierno, /09:00/);
});

test('chileToday y chileCurrentMonth: formato AAAA-MM-DD y AAAA-MM', () => {
  assert.match(chileToday(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(chileCurrentMonth(), chileToday().slice(0, 7));
});