// Qupo · Página pública de reservas (docs/api.md, sección 5). No requiere sesión.
const express = require('express');
const bookings = require('../services/bookings');
const { HttpError } = require('../utils/http-error');
const { isMonth } = require('../middleware/validate');

const router = express.Router();

/* ---------- GET /api/public/:slug → datos públicos del profesional ---------- */
// Solo lo que el cliente necesita: nada de correo, contraseña ni datos internos.
router.get('/:slug', async (req, res) => {
  const p = await bookings.findPublished(req.params.slug);
  res.json({
    businessName: p.business_name,
    service: p.service,
    slotMinutes: p.slot_minutes,
    minLeadHours: bookings.minLeadHours(p.confirm_hours),
    policy: {
      requiresDeposit: p.requires_deposit,
      deposit: p.deposit_amount,
      reschedules: p.reschedules,
      rescheduleDays: p.reschedule_days,
      cancelLimitHours: p.cancel_limit_hours,
      confirmHours: p.confirm_hours,
      reminders: p.reminders,
      address: p.address,
      formGuide: p.form_guide,
    },
  });
});

/* ---------- GET /api/public/:slug/slots?month=2026-11 → turnos del mes ---------- */
router.get('/:slug/slots', async (req, res) => {
  const { month } = req.query;
  if (!isMonth(month)) throw new HttpError(400, 'VALIDATION', 'Indica un mes válido, por ejemplo 2026-11.');

  const professional = await bookings.findPublished(req.params.slug);
  await bookings.expireUnpaid();

  // Solo turnos que empiezan después de la anticipación mínima (para que alcance a confirmar)
  const from = new Date(Date.now() + bookings.minLeadHours(professional.confirm_hours) * 3600 * 1000);
  const rows = await bookings.listSlots(professional, month, { kinds: ['open'], from });
  res.json({ month, days: bookings.groupByDay(rows) });
});

module.exports = router;