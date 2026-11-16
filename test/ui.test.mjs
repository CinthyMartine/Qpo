// Pruebas de los textos de la política y utilidades del frontend (public/js/ui.js)
// ui.js usa "export" (módulo del navegador) y el proyecto es CommonJS,
// así que lo leemos y lo cargamos como módulo sin modificar el archivo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const code = await readFile(new URL('../public/js/ui.js', import.meta.url), 'utf8');
const ui = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

// Para comparar frontend y backend
const require = createRequire(import.meta.url);
process.env.DATABASE_URL ||= 'postgresql://pruebas@localhost:5432/pruebas';
const validate = require('../middleware/validate.js');
const bookings = require('../services/bookings.js');

test('formatLead: convierte horas en texto', () => {
  assert.equal(ui.formatLead(1), '1 hora');
  assert.equal(ui.formatLead(3), '3 horas');
  assert.equal(ui.formatLead(24), '1 día');
  assert.equal(ui.formatLead(72), '3 días');
});

test('describeReminders: ordena, quita repetidos y une con "y"', () => {
  assert.equal(ui.describeReminders([3, 72]), '3 días y 3 horas');
  assert.equal(ui.describeReminders([24, 24, 2]), '1 día y 2 horas');
  assert.equal(ui.describeReminders([2, 168, 24]), '7 días, 1 día y 2 horas');
  assert.equal(ui.describeReminders([24, null]), '1 día');
  assert.equal(ui.describeReminders([]), '');
});

test('policyLines: con abono y reagendamientos', () => {
  const lines = ui.policyLines({
    requiresDeposit: true, reschedules: 2, rescheduleDays: 14, cancelLimitHours: 24,
  });
  assert.ok(lines.includes('El abono se descuenta del precio total que acordaste con el profesional.'));
  assert.ok(lines.includes('Puedes reagendar 2 veces sin pagar de nuevo, dentro de 14 días desde la fecha de tu cita.'));
  assert.match(lines.join(' '), /hasta 1 día antes de tu cita/);
});

test('policyLines: sin abono y sin reagendamientos', () => {
  const lines = ui.policyLines({ requiresDeposit: false, reschedules: 0 });
  assert.ok(lines.includes('Si no puedes asistir, avísale al profesional con anticipación.'));
  assert.ok(lines.includes('Esta reserva no permite reagendar.'));
});

test('frontend y backend calculan igual la anticipación mínima', () => {
  for (const hours of [12, 24, 48, 72]) {
    assert.equal(ui.minLeadHours(hours), bookings.minLeadHours(hours));
  }
});

test('frontend y backend aceptan y rechazan los mismos RUT', () => {
  const ruts = ['12.345.678-5', '10.000.013-k', '7.654.321-6', '12.345.678-6', '123-4', ''];
  for (const rut of ruts) {
    assert.equal(Boolean(ui.normalizeRut(rut)), Boolean(validate.normalizeRut(rut)), `RUT ${rut}`);
  }
});