// Pruebas de "desde cuándo puede ser la nueva hora" al reagendar (texto de la política, public/js/ui.js)
// ui.js usa "export" (módulo del navegador): se carga igual que en ui.test.mjs, sin modificarlo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const code = await readFile(new URL('../public/js/ui.js', import.meta.url), 'utf8');
const ui = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

const base = { requiresDeposit: true, reschedules: 1, rescheduleDays: 14, cancelLimitHours: 24 };

test('reagendar solo después de la cita: lo dice la política', () => {
  const lines = ui.policyLines({ ...base, rescheduleFrom: 'after' });
  assert.ok(lines.includes('La nueva hora debe ser desde el día siguiente a tu cita original.'));
});

test('reagendar hasta unos días antes: indica cuántos días', () => {
  assert.ok(ui.policyLines({ ...base, rescheduleFrom: 'before', rescheduleBeforeDays: 5 })
    .includes('La nueva hora puede ser desde 5 días antes de tu cita original.'));
  assert.ok(ui.policyLines({ ...base, rescheduleFrom: 'before', rescheduleBeforeDays: 1 })
    .includes('La nueva hora puede ser desde 1 día antes de tu cita original.'));
});

test('reagendar desde mañana: puede adelantar la cita', () => {
  assert.ok(ui.policyLines({ ...base, rescheduleFrom: 'any' })
    .includes('La nueva hora puede ser antes o después de tu cita original.'));
});

test('sin reagendamientos o con citas antiguas (sin la regla) no se agrega la línea nueva', () => {
  const sinReagendar = ui.policyLines({ ...base, reschedules: 0, rescheduleFrom: 'after' });
  assert.ok(!sinReagendar.some((line) => line.startsWith('La nueva hora')));
  const antigua = ui.policyLines(base); // políticas guardadas antes de este ajuste
  assert.ok(!antigua.some((line) => line.startsWith('La nueva hora')));
});

test('la frase del plazo no cambia (la revisan las pruebas de ui.test.mjs)', () => {
  const lines = ui.policyLines({ ...base, reschedules: 2, rescheduleFrom: 'after' });
  assert.ok(lines.includes('Puedes reagendar 2 veces sin pagar de nuevo, dentro de 14 días desde la fecha de tu cita.'));
});
