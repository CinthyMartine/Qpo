// Pruebas del comando para eliminar datos de un cliente (scripts/eliminar-datos.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseIdentifier } = require('../scripts/eliminar-datos');

test('parseIdentifier: reconoce un RUT con o sin puntos', () => {
  assert.deepEqual(parseIdentifier('12.345.678-5'),
    { column: 'customer_rut', value: '12345678-5', label: 'RUT 12345678-5' });
  assert.equal(parseIdentifier('12345678-5').value, '12345678-5');
});

test('parseIdentifier: reconoce un WhatsApp en distintos formatos', () => {
  assert.equal(parseIdentifier('+56 9 1234 5678').column, 'customer_whatsapp');
  assert.equal(parseIdentifier('+56 9 1234 5678').value, '+56912345678');
  assert.equal(parseIdentifier('912345678').value, '+56912345678');
});

test('parseIdentifier: rechaza lo que no es RUT ni WhatsApp', () => {
  assert.equal(parseIdentifier('hola'), null);
  assert.equal(parseIdentifier(''), null);
  assert.equal(parseIdentifier(undefined), null);
  assert.equal(parseIdentifier('12.345.678-9'), null); // dígito verificador incorrecto
});
