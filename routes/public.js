// Qpo · Página pública de reservas (docs/api.md, sección 5). No requiere sesión.
const express = require('express');
const db = require('../db/pool');
const bookings = require('../services/bookings');
const payments = require('../services/payments');
const mercadopago = require('../services/mercadopago');
const rateLimit = require('../middleware/rateLimit');
const { HttpError } = require('../utils/http-error');
const { createReference } = require('../utils/tokens');
const { readForm, saveImage, deleteImage } = require('../utils/images');
const {
  text, isMonth, isDate, isTime, isEmail, normalizeRut, normalizeWhatsapp, check,
} = require('../middleware/validate');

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
      rescheduleFrom: p.reschedule_from,
      rescheduleBeforeDays: p.reschedule_before_days,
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

/* ---------- GET /api/public/bookings/:reference → estado del pago (para pago.html) ---------- */
// Solo datos que el cliente ya conoce: nada de RUT, teléfono ni correo.
router.get('/bookings/:reference', async (req, res) => {
  const reference = String(req.params.reference).toUpperCase();
  const notFound = () => new HttpError(404, 'NOT_FOUND', 'No encontramos esa reserva.');
  if (!/^QP-[A-Z0-9]{4,10}-[A-Z0-9]{4}$/.test(reference)) throw notFound();
// "Qpo pregunta": si el abono se cobra con Mercado Pago, se consulta si ya se pagó
  try {
    await payments.checkPayment(reference);
  } catch (error) {
    console.error(`[mercadopago] No se pudo revisar el pago de ${reference}: ${error.message}`);
  }
  await bookings.expireUnpaid();
  const { rows } = await db.query(
    `SELECT a.reference, a.status, a.starts_at, a.customer_channel,
            (a.policy_snapshot ->> 'confirmHours')::int AS confirm_hours,
            p.business_name, p.slug, d.amount AS deposit_amount, d.payment_status
     FROM appointments a
     JOIN professionals p ON p.id = a.professional_id
     LEFT JOIN deposits d ON d.appointment_id = a.id
     WHERE a.reference = $1`,
    [reference]
  );
  const a = rows[0];
  if (!a) throw notFound();

  let status = 'approved';
  if (a.status === 'pending_payment') status = 'pending';
  else if (a.status === 'expired' && a.payment_status === 'rejected') status = 'rejected';
  else if (a.status === 'expired') status = 'expired';

  res.json({
    status,
    reference: a.reference,
    start: a.starts_at,
    businessName: a.business_name,
    slug: a.slug,
    depositAmount: a.deposit_amount,
    confirmHours: a.confirm_hours,
    channel: a.customer_channel,
  });
});

/* ---------- Límites de intentos (rutas públicas) ---------- */
const holdLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Elegiste muchas horas seguidas. Espera unos minutos e inténtalo de nuevo.',
});
const bookingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Demasiadas reservas seguidas. Espera unos minutos e inténtalo de nuevo.',
});

const slotTaken = () => new HttpError(409, 'SLOT_TAKEN', 'Esa hora ya no está disponible. Elige otra.');

/* ---------- POST /api/public/:slug/holds → bloquea la hora 10 minutos ---------- */
router.post('/:slug/holds', holdLimiter, async (req, res) => {
  const date = text(req.body?.date);
  const time = text(req.body?.time);
  if (!isDate(date) || !isTime(time)) throw new HttpError(400, 'VALIDATION', 'Elige una fecha y una hora válidas.');

  const hold = await db.transaction(async (client) => {
    const professional = await bookings.findPublished(req.params.slug, client);

    // Bloquea la fila del profesional: las reservas de un mismo profesional se atienden
    // de a una, así dos personas no pueden revisar y tomar la misma hora al mismo tiempo.
    await client.query('SELECT id FROM professionals WHERE id = $1 FOR UPDATE', [professional.id]);
    await bookings.expireUnpaid(client);
    await client.query('DELETE FROM slot_holds WHERE professional_id = $1 AND expires_at <= now()', [professional.id]);

    const from = new Date(Date.now() + bookings.minLeadHours(professional.confirm_hours) * 3600 * 1000);
    const [slot] = await bookings.listSlots(professional, date.slice(0, 7), { kinds: ['open'], from, date, time }, client);
    if (!slot || !slot.available) throw slotTaken();

    try {
      const { rows } = await client.query(
        `INSERT INTO slot_holds (professional_id, starts_at, ends_at, expires_at)
         VALUES ($1, $2, $3, now() + make_interval(mins => $4))
         RETURNING id, expires_at`,
        [professional.id, slot.starts_at, slot.ends_at, bookings.HOLD_MINUTES]
      );
      return rows[0];
    } catch (error) {
      if (error.code === '23P01') throw slotTaken(); // la restricción slot_holds_no_overlap
      throw error;
    }
  });

  res.status(201).json({ holdId: hold.id, expiresAt: hold.expires_at });
});

/* ---------- POST /api/public/:slug/appointments → crea la reserva ---------- */
// Llega como multipart/form-data porque puede traer una imagen de referencia (máx. 5 MB).
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFERENCES_FOLDER = 'references';

router.post(
  '/:slug/appointments',
  bookingLimiter,
  readForm({ fileField: 'reference', formField: 'reference', maxBytes: 5 * 1024 * 1024 }),
  async (req, res) => {
    const field = (name) => text(req.form.get(name));

    // 1. Revisar los datos del cliente
    const fullName = field('fullName');
    const noRut = field('noRut') === 'true';
    const rut = noRut ? null : normalizeRut(field('rut'));
    const whatsapp = normalizeWhatsapp(field('whatsapp'));
    const email = field('email').toLowerCase();
    const instagram = field('instagram');
    const channel = field('channel');
    const detail = field('detail');

    const fields = {};
    if (fullName.length < 3 || fullName.length > 100) fields.fullName = 'Escribe tu nombre completo.';
    if (!noRut && !rut) fields.rut = 'Revisa tu RUT: el dígito verificador no coincide.';
    if (!whatsapp) fields.whatsapp = 'Escribe un WhatsApp chileno, por ejemplo 9 1234 5678.';
    if (!isEmail(email)) fields.email = 'Escribe un correo válido.';
    if (instagram.length > 60) fields.instagram = 'Usa como máximo 60 caracteres.';
    if (!['whatsapp', 'email'].includes(channel)) fields.channel = 'Elige por dónde quieres recibir los avisos.';
    if (detail.length < 10 || detail.length > 2000) fields.detail = 'Cuéntanos qué necesitas (mínimo 10 caracteres).';
    check(fields);
    if (field('acceptedPolicy') !== 'true') {
      throw new HttpError(400, 'VALIDATION', 'Debes aceptar la política para continuar.');
    }

    const holdId = field('holdId');
    const holdExpired = () => new HttpError(410, 'HOLD_EXPIRED',
      'Se acabó el tiempo para reservar esta hora. Elige una hora de nuevo.');
    if (!UUID_PATTERN.test(holdId)) throw holdExpired();

    // 2. Guardar la imagen (si hay). Si la reserva falla después, se borra.
    const imageName = req.image ? await saveImage(REFERENCES_FOLDER, req.image) : null;

    try {
      const result = await db.transaction(async (client) => {
        const p = await bookings.findPublished(req.params.slug, client);
        await client.query('SELECT id FROM professionals WHERE id = $1 FOR UPDATE', [p.id]);

        // Con abono, el profesional necesita Mercado Pago conectado para recibir el pago
        if (p.requires_deposit) {
          const mp = await client.query('SELECT 1 FROM mercadopago_accounts WHERE professional_id = $1', [p.id]);
          if (!mp.rows[0]) {
            throw new HttpError(409, 'PAYMENTS_NOT_READY', 'Este profesional aún no puede recibir abonos.');
          }
        }

        // 3. El bloqueo debe existir, ser de este profesional y estar vigente. Se consume.
        const { rows: holds } = await client.query(
          `DELETE FROM slot_holds
           WHERE id = $1 AND professional_id = $2 AND expires_at > now()
           RETURNING starts_at, ends_at`,
          [holdId, p.id]
        );
        if (!holds[0]) throw holdExpired();

        // 4. Copia de la política vigente: si el profesional la cambia después, esta reserva no cambia
        const snapshot = {
          requiresDeposit: p.requires_deposit,
          deposit: p.deposit_amount,
          reschedules: p.reschedules,
          rescheduleDays: p.reschedule_days,
          rescheduleFrom: p.reschedule_from,
          rescheduleBeforeDays: p.reschedule_before_days,
          cancelLimitHours: p.cancel_limit_hours,
          confirmHours: p.confirm_hours,
          reminders: p.reminders,
          address: p.address,
          instructions: p.instructions,
        };

        // 5. Crear la cita. El monto del abono sale de la política, NUNCA del formulario.
        //    Sin abono queda "awaiting" de inmediato; con abono, "pending_payment" hasta que se pague.
        const reference = createReference();
        const { rows } = await client.query(
          `INSERT INTO appointments (
             reference, professional_id, starts_at, ends_at, status,
             customer_full_name, customer_rut, customer_whatsapp, customer_email, customer_instagram,
             customer_channel, detail, reference_image_path, policy_snapshot, reschedules_left,
             paid_at, confirm_deadline)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
             CASE WHEN $16 THEN now() END,
             CASE WHEN $16 THEN now() + make_interval(hours => $17) END)
           RETURNING id, reference`,
          [reference, p.id, holds[0].starts_at, holds[0].ends_at,
            p.requires_deposit ? 'pending_payment' : 'awaiting',
            fullName, rut, whatsapp, email, instagram, channel, detail, imageName, snapshot, p.reschedules,
            !p.requires_deposit, p.confirm_hours]
        );
        const appointment = rows[0];

        if (p.requires_deposit) {
          await client.query('INSERT INTO deposits (appointment_id, amount) VALUES ($1, $2)',
            [appointment.id, p.deposit_amount]);
        } else {
          await bookings.notifyNewBooking(appointment.id, client);
        }

          return {
          appointment, requiresDeposit: p.requires_deposit,
          depositAmount: p.deposit_amount, businessName: p.business_name,
        };
      });

      // 6. Con abono: a Mercado Pago (o a la pasarela simulada si no está configurado).
      //    Sin abono: no hay pago.
      const { appointment } = result;
      let paymentUrl = null;
      if (result.requiresDeposit && mercadopago.enabled()) {
        paymentUrl = await createMercadoPagoCheckout(appointment, result);
      } else if (result.requiresDeposit) {
        paymentUrl = `/dev/pasarela.html?r=${encodeURIComponent(appointment.reference)}`;
      }

      res.status(201).json({
        appointmentId: appointment.id,
        reference: appointment.reference,
        paymentUrl,
      });
    } catch (error) {
      await deleteImage(REFERENCES_FOLDER, imageName);
      throw error;
    }
  }
);

// Crea el cobro del abono en Mercado Pago y guarda el número de la order en deposits.
// Si Mercado Pago falla, la reserva se anula al tiro (así la hora queda libre) y se avisa al cliente.
async function createMercadoPagoCheckout(appointment, { depositAmount, businessName }) {
  try {
    const { orderId, checkoutUrl } = await mercadopago.createCheckout({
      reference: appointment.reference,
      amount: depositAmount,
      title: `Abono de reserva · ${businessName}`,
    });
    // mp_preference_id guarda el número de la order de Mercado Pago
    await db.query('UPDATE deposits SET mp_preference_id = $2 WHERE appointment_id = $1',
      [appointment.id, orderId]);
    return checkoutUrl;
  } catch (error) {
    console.error(`[mercadopago] No se pudo crear el pago de ${appointment.reference}: ${error.message}`);
    await db.query("UPDATE appointments SET status = 'expired' WHERE id = $1 AND status = 'pending_payment'",
      [appointment.id]);
    await db.query("UPDATE deposits SET status = 'expired' WHERE appointment_id = $1", [appointment.id]);
    throw new HttpError(502, 'PAYMENT_UNAVAILABLE',
      'No pudimos conectar con Mercado Pago. Intenta reservar de nuevo en unos minutos.');
  }
}

module.exports = router;