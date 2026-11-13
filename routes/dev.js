// Qpo · Rutas solo para desarrollo (no existen en producción)
// Las usa el simulador de notificaciones: /dev/notificaciones.html
const express = require('express');
const db = require('../db/pool');
const notifications = require('../services/notifications');
const payments = require('../services/payments');
const scheduler = require('../services/scheduler');
const { toCamel } = require('../utils/case');
const { HttpError } = require('../utils/http-error');

const router = express.Router();

// GET /api/dev/notifications → los últimos 500 avisos, con los datos de su cita
router.get('/notifications', async (req, res) => {
  const { rows } = await db.query(`
    SELECT n.id, n.type, n.channel, n.recipient, n.subject, n.body, n.links, n.status, n.error, n.created_at,
          a.id AS appointment_id, a.reference, a.customer_full_name, a.starts_at,
          p.business_name
    FROM notifications n
    JOIN professionals p ON p.id = n.professional_id
    LEFT JOIN appointments a ON a.id = n.appointment_id
    ORDER BY n.created_at DESC, n.id DESC
    LIMIT 500
  `);
  res.json({ notifications: toCamel(rows) });
});

// POST /api/dev/notifications/test → crea un aviso de prueba
router.post('/notifications/test', async (req, res) => {
  const { rows } = await db.query('SELECT id, business_name, email FROM professionals ORDER BY id LIMIT 1');
  if (!rows[0]) throw new HttpError(409, 'INVALID_STATE', 'No hay profesionales. Carga db/seed.sql.');

  const professional = rows[0];
  const saved = await notifications.send({
    professionalId: professional.id,
    type: 'test',
    channel: req.body?.channel === 'whatsapp' ? 'whatsapp' : 'email',
    to: req.body?.channel === 'whatsapp' ? (process.env.WHATSAPP_TEST_TO || '+56900000000') : professional.email,
    subject: 'Mensaje de prueba de Qpo',
    body: `Hola ${professional.business_name}:\n\nEste es un mensaje de prueba del simulador de notificaciones.`,
    links: [{ label: 'Ir al panel', url: notifications.appUrl('/profesional/panel.html') }],
  });
  res.status(201).json({ notification: toCamel(saved) });
});

// DELETE /api/dev/notifications → borra todos los avisos
router.delete('/notifications', async (req, res) => {
  await db.query('DELETE FROM notifications');
  res.status(204).end();
});

// POST /api/dev/payments/:reference → simula el resultado del pago (lo usa /dev/pasarela.html)
// Hace lo mismo que hará el webhook de Mercado Pago: aprobado, rechazado o pendiente.
router.post('/payments/:reference', async (req, res) => {
  const result = await payments.applyPaymentResult(String(req.params.reference).toUpperCase(), req.body?.result);
  res.json({ ok: true, ...result });
});

// POST /api/dev/run-tasks → ejecuta ahora las tareas automáticas (sin esperar el minuto)
router.post('/run-tasks', async (req, res) => {
  res.json({ ok: true, done: await scheduler.runAll() });
});

module.exports = router;