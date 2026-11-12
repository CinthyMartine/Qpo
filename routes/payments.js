// Qpo · Aviso de pagos de Mercado Pago (docs/api.md, sección 7)
// Mercado Pago llama a POST /api/payments/webhook cada vez que cambia un pago.
// Aquí solo se valida el aviso y se consulta el pago; el resto lo hace services/payments.js.
const express = require('express');
const mercadopago = require('../services/mercadopago');
const payments = require('../services/payments');

const router = express.Router();

// POST /api/payments/webhook
router.post('/webhook', async (req, res) => {
  // Sin credenciales (pasarela simulada) este aviso no se usa
  if (!mercadopago.isConfigured()) return res.sendStatus(404);

  // 1. ¿Lo mandó de verdad Mercado Pago? La firma se calcula con el id de la dirección (?data.id=...)
  const dataId = req.query['data.id'];
  const valid = mercadopago.isValidSignature({
    signature: req.get('x-signature'),
    requestId: req.get('x-request-id'),
    dataId,
  });
  if (!valid) return res.sendStatus(401);

  // 2. Solo interesan los avisos de pagos; los demás se aceptan y se ignoran
  const type = req.query.type || req.body?.type;
  if (type !== 'payment') return res.sendStatus(200);

  // 3. Se consulta el pago a Mercado Pago (no se confía en lo que diga el aviso)
  const payment = await mercadopago.getPayment(dataId);
  if (!payment.external_reference) return res.sendStatus(200);

  // 4. Se aplica el resultado a la reserva (es idempotente: si el aviso se repite, no pasa nada)
  await payments.applyPaymentResult(
    payment.external_reference,
    mercadopago.toResult(payment.status),
    { paymentId: String(payment.id) }
  );
  res.sendStatus(200);
});

module.exports = router;