// Qpo · Pagos con Mercado Pago (ambiente de pruebas)
// Usa MP_ACCESS_TOKEN (y MP_WEBHOOK_SECRET para validar los avisos) del .env.
// Si MP_ACCESS_TOKEN no está, isConfigured() devuelve false y Qpo sigue con la pasarela simulada.
const crypto = require('node:crypto');

const API_URL = 'https://api.mercadopago.com';

function isConfigured() {
  return Boolean(process.env.MP_ACCESS_TOKEN);
}

// Llama a la API de Mercado Pago. Si responde con error, lanza un Error con el motivo.
async function request(path, options = {}) {
  const response = await fetch(API_URL + path, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Mercado Pago respondió ${response.status}: ${data.message || 'sin detalle'}`);
  }
  return data;
}

/**
 * Crea el enlace de pago de un abono.
 *   reference: código de la reserva (vuelve en el aviso para saber a qué reserva corresponde)
 *   amount: monto en pesos chilenos
 * Mercado Pago solo acepta direcciones HTTPS públicas para volver y para avisar,
 * así que en localhost esas dos se omiten (el pago funciona, pero no vuelve solo ni avisa).
 */
async function createPreference({ reference, title, amount, returnUrl, notificationUrl }) {
  const body = {
    items: [{ title, quantity: 1, unit_price: Number(amount), currency_id: 'CLP' }],
    external_reference: reference,
  };
  if (returnUrl) {
    body.back_urls = { success: returnUrl, failure: returnUrl, pending: returnUrl };
    if (returnUrl.startsWith('https://')) body.auto_return = 'approved';
  }
  if (notificationUrl && notificationUrl.startsWith('https://')) {
    body.notification_url = notificationUrl;
  }

  const data = await request('/checkout/preferences', { method: 'POST', body: JSON.stringify(body) });
  return { id: data.id, url: data.init_point };
}

// Consulta un pago por su id (así no se confía en lo que diga el aviso, solo en Mercado Pago)
function getPayment(paymentId) {
  return request(`/v1/payments/${encodeURIComponent(paymentId)}`);
}

// Estados de Mercado Pago → los 3 resultados que entiende Qpo (services/payments.js)
function toResult(status) {
  if (status === 'approved') return 'approved';
  if (status === 'rejected' || status === 'cancelled') return 'rejected';
  return 'pending';
}

/**
 * Revisa la firma del aviso (cabeceras x-signature y x-request-id).
 * Mercado Pago firma "id:{id};request-id:{x-request-id};ts:{ts};" con la clave secreta
 * de tu aplicación (MP_WEBHOOK_SECRET). Si la firma no coincide, el aviso no es de Mercado Pago.
 */
function isValidSignature({ signature, requestId, dataId }) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret || !signature || !dataId) return false;

  const parts = Object.fromEntries(
    String(signature).split(',').map((part) => part.trim().split('=')).filter((pair) => pair.length === 2)
  );
  if (!parts.ts || !parts.v1) return false;

  const id = /^[a-z0-9]+$/i.test(String(dataId)) ? String(dataId).toLowerCase() : String(dataId);
  const manifest = `id:${id};request-id:${requestId || ''};ts:${parts.ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { isConfigured, createPreference, getPayment, toResult, isValidSignature };