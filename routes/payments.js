// Qpo · Webhook de Mercado Pago (docs/api.md, sección 7)
// Mercado Pago avisa aquí cuando cambia una order (type=order), por ejemplo cuando se paga.
// Qpo NO confía en el contenido del aviso: solo toma el número de la order y le pregunta a
// Mercado Pago cómo quedó (payments.checkPayment), igual que "Qpo pregunta".
// En localhost no llega (Mercado Pago no puede ver tu computador): funcionará al publicar la app.
const crypto = require('node:crypto');
const express = require('express');
const db = require('../db/pool');
const payments = require('../services/payments');

const router = express.Router();

/**
 * Revisa la firma del aviso (cabecera x-signature), según la documentación de Mercado Pago:
 *   manifest = "id:{data.id en minúsculas};request-id:{x-request-id};ts:{ts};"
 *   firma    = HMAC-SHA256 del manifest con la clave secreta → debe ser igual a v1
 * Si MP_WEBHOOK_SECRET no está en el .env, el aviso se rechaza (no se puede comprobar quién lo envía).
 */
function validSignature(req, dataId) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return false; // sin clave secreta no se puede comprobar quién envía el aviso

  // "ts=1742505638683,v1=ced36ab6..." → { ts: '1742505638683', v1: 'ced36ab6...' }
  const parts = Object.fromEntries(
    String(req.get('x-signature') || '').split(',').map((part) => part.trim().split('='))
  );
  if (!parts.ts || !parts.v1) return false;

  let manifest = '';
  if (dataId) manifest += `id:${String(dataId).toLowerCase()};`;
  if (req.get('x-request-id')) manifest += `request-id:${req.get('x-request-id')};`;
  manifest += `ts:${parts.ts};`;

  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  return expected.length === parts.v1.length
    && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1));
}

/* ---------- POST /api/payments/webhook ---------- */
router.post('/webhook', async (req, res) => {
  const type = req.query.type || req.body?.type;
  const orderId = req.query['data.id'] || req.body?.data?.id;

  // Avisos que no son de una order: se responde OK y se ignoran
  if (type !== 'order' || !orderId) return res.sendStatus(200);
  if (!validSignature(req, req.query['data.id'] || orderId)) return res.sendStatus(401);

  // Se responde al tiro (Mercado Pago espera como máximo 22 s) y después se revisa el pago
  res.sendStatus(200);

  try {
    const { rows } = await db.query(
      `SELECT a.reference FROM deposits d JOIN appointments a ON a.id = d.appointment_id
       WHERE d.mp_preference_id = $1`,
      [orderId]
    );
    if (rows[0]) await payments.checkPayment(rows[0].reference);
  } catch (error) {
    console.error(`[mercadopago] Error al procesar el aviso de la order ${orderId}: ${error.message}`);
  }
});

module.exports = router;