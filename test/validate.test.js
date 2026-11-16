// Pruebas de las validaciones (middleware/validate.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeRut, normalizeWhatsapp } = require('../middleware/validate');

test('normalizeRut: acepta RUT válidos y los deja sin puntos', () => {
  assert.equal(normalizeRut('12.345.678-5'), '12345678-5');
  assert.equal(normalizeRut('12345678-5'), '12345678-5');
  assert.equal(normalizeRut('7.654.321-6'), '7654321-6'); // 7 dígitos
});

test('normalizeRut: dígito verificador K y 0', () => {
  assert.equal(normalizeRut('10.000.013-k'), '10000013-K'); // k minúscula → K
  assert.equal(normalizeRut('10.000.004-0'), '10000004-0');
});

test('normalizeRut: rechaza RUT inválidos', () => {
  assert.equal(normalizeRut('12.345.678-6'), null); // dígito verificador incorrecto
  assert.equal(normalizeRut('123-4'), null);        // muy corto
  assert.equal(normalizeRut(''), null);
  assert.equal(normalizeRut(null), null);
});

test('normalizeWhatsapp: normaliza celulares chilenos a +569...', () => {
  assert.equal(normalizeWhatsapp('9 1234 5678'), '+56912345678');
  assert.equal(normalizeWhatsapp('+56 9 1234 5678'), '+56912345678');
});

test('normalizeWhatsapp: rechaza números que no son celular', () => {
  assert.equal(normalizeWhatsapp('2 2123 4567'), null); // teléfono fijo
  assert.equal(normalizeWhatsapp('12345'), null);
  assert.equal(normalizeWhatsapp(''), null);
});