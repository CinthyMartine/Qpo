// Qpo · Conexión con Mercado Pago (API de Orders, Checkout Pro)
// Si MP_ACCESS_TOKEN no está en el .env, Mercado Pago queda apagado y se usa la pasarela simulada.
// Documentación: https://www.mercadopago.cl/developers (Checkout Pro → API de Orders)
const crypto = require('node:crypto');
const { appUrl } = require('./notifications');

const API_URL = 'https://api.mercadopago.com';

function enabled() {
  return Boolean(process.env.MP_ACCESS_TOKEN);
}

// Llama a la API de Mercado Pago y devuelve la respuesta. Si algo falla, lanza un error con el motivo.
async function request(method, path, body) {
  const headers = {
    Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
    'Content-Type': 'application/json',
  };
  // Evita que Mercado Pago cree dos veces lo mismo si la petición se repite
  if (method !== 'GET') headers['X-Idempotency-Key'] = crypto.randomUUID();

    const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000), // si Mercado Pago no responde en 15 s, se corta y se reintenta después
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data.message || data.error || JSON.stringify(data).slice(0, 300);
    throw new Error(`Mercado Pago respondió ${response.status}: ${detail}`);
  }
  return data;
}

/**
 * Crea el cobro del abono en Mercado Pago (una "order" de Checkout Pro).
 * Devuelve { orderId, checkoutUrl }: checkoutUrl es la página de pago a la que se envía al cliente.
 * Al terminar, Mercado Pago devuelve al cliente a pago.html?r={código de la reserva}.
 */
async function createCheckout({ reference, amount, title }) {
  const returnUrl = appUrl(`/pago.html?r=${encodeURIComponent(reference)}`);
  const order = await request('POST', '/v1/orders', {
    type: 'online',
    processing_mode: 'manual',
    capture_mode: 'automatic',
    total_amount: String(amount),   // pesos chilenos, sin decimales
    external_reference: reference,  // así se reconoce la reserva en Mercado Pago
    description: title,
    config: {
      online: { success_url: returnUrl, pending_url: returnUrl, failure_url: returnUrl },
    },
    items: [{ title, quantity: 1, unit_price: String(amount) }],
  });
  return { orderId: order.id, checkoutUrl: order.checkout_url };
}

// Consulta una order y la traduce a los 3 resultados de Qpo: approved, rejected o pending.
// Un pago rechazado dentro de la order NO cuenta como rechazo: el cliente puede reintentar
// con otra tarjeta en la misma página. Solo se rechaza si la order completa terminó mal.
async function getPaymentResult(orderId) {
  const order = await request('GET', `/v1/orders/${encodeURIComponent(orderId)}`);
  const payments = order.transactions?.payments || [];
  const paid = order.status === 'processed'
    || payments.some((payment) => payment.status === 'processed' || payment.status_detail === 'accredited');
  if (paid) return 'approved';
  if (['failed', 'canceled', 'expired'].includes(order.status)) return 'rejected';
  return 'pending';
}

/**
 * Devuelve el abono completo de una order. Si Mercado Pago responde con un error, revisa la order:
 * si ya estaba devuelta (por ejemplo, desde el panel de Mercado Pago), se considera listo.
 */
async function refundOrder(orderId) {
  try {
    await request('POST', `/v1/orders/${encodeURIComponent(orderId)}/refund`);
  } catch (error) {
    const order = await request('GET', `/v1/orders/${encodeURIComponent(orderId)}`);
    if (order.status !== 'refunded') throw error;
  }
}

module.exports = { enabled, createCheckout, getPaymentResult, refundOrder };