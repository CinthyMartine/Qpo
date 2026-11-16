// Pruebas de las validaciones del servidor (middleware/validate.js)
// Se ejecutan con: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeRut, normalizeWhatsapp, isEmail, isValidPassword,
  isValidSlug, isReservedSlug, isDate, isTime,
} = require('../middleware/validate');

test('RUT: acepta RUT válidos y los deja en formato 12345678-5', () => {
  assert.equal(normalizeRut('11.222.333-9'), '11222333-9');
  assert.equal(normalizeRut('12345678-5'), '12345678-5');
  assert.equal(normalizeRut('123456785'), '12345678-5');
});

test('RUT: rechaza un dígito verificador incorrecto', () => {
  assert.equal(normalizeRut('11.222.333-4'), null); // el correcto es 9
  assert.equal(normalizeRut('12.345.678-9'), null); // el correcto es 5
});

test('RUT: acepta dígito verificador K (mayúscula o minúscula) y 0', () => {
  assert.equal(normalizeRut('10.000.013-k'), '10000013-K');
  assert.equal(normalizeRut('10000013-K'), '10000013-K');
  assert.equal(normalizeRut('10.000.004-0'), '10000004-0');
});

test('RUT: rechaza textos vacíos o con muy pocos números', () => {
  assert.equal(normalizeRut(''), null);
  assert.equal(normalizeRut('123-4'), null);
  assert.equal(normalizeRut(undefined), null);
});

test('WhatsApp: acepta celulares chilenos en distintos formatos', () => {
  assert.equal(normalizeWhatsapp('9 1234 5678'), '+56912345678');
  assert.equal(normalizeWhatsapp('+56 9 1234 5678'), '+56912345678');
  assert.equal(normalizeWhatsapp('912345678'), '+56912345678');
});

test('WhatsApp: rechaza números que no son celulares chilenos', () => {
  assert.equal(normalizeWhatsapp('22 123 4567'), null); // teléfono fijo
  assert.equal(normalizeWhatsapp('9123'), null);
});

test('Correo: distingue correos válidos de inválidos', () => {
  assert.equal(isEmail('ana@correo.cl'), true);
  assert.equal(isEmail('ana@correo'), false);
  assert.equal(isEmail('ana correo.cl'), false);
});

test('Contraseña: mínimo 8 caracteres, con letras y números', () => {
  assert.equal(isValidPassword('clave1234'), true);
  assert.equal(isValidPassword('clave12'), false);    // muy corta
  assert.equal(isValidPassword('soloLetras'), false); // sin números
  assert.equal(isValidPassword('12345678'), false);   // sin letras
});

test('Enlace del negocio: formato válido y palabras reservadas', () => {
  assert.equal(isValidSlug('cinthytattoo'), true);
  assert.equal(isValidSlug('pelu-carla'), true);
  assert.equal(isValidSlug('Pelu Carla'), false); // mayúsculas y espacio
  assert.equal(isValidSlug('ab'), false);         // muy corto
  assert.equal(isReservedSlug('qpo'), true);
  assert.equal(isReservedSlug('admin'), true);
  assert.equal(isReservedSlug('cinthytattoo'), false);
});

test('Fechas y horas: rechaza valores que no existen', () => {
  assert.equal(isDate('2026-11-06'), true);
  assert.equal(isDate('2026-02-30'), false); // febrero no tiene 30
  assert.equal(isTime('10:30'), true);
  assert.equal(isTime('24:00'), false);
});