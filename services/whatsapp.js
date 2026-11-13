// Qpo · Envío real de WhatsApp con la API de WhatsApp Cloud (Meta), en modo de pruebas
// Usa WHATSAPP_TOKEN y WHATSAPP_PHONE_ID del .env. Si faltan, isConfigured() devuelve false
// y notifications.js sigue simulando los WhatsApp, así nadie del equipo necesita Meta para trabajar.
// Regla de WhatsApp: el texto libre solo llega si la persona le escribió al número de Qpo
// en las últimas 24 horas. Fuera de esa ventana se necesitan plantillas aprobadas por Meta.

const API_VERSION = process.env.WHATSAPP_API_VERSION || 'v23.0';

function isConfigured() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);
}

// Un texto de WhatsApp no tiene botones: cada enlace va al final, en su propia línea
function toText(body, links = []) {
  return [body, ...links.map((link) => `${link.label}: ${link.url}`)].join('\n\n');
}

// Envía el mensaje y devuelve el id que entrega WhatsApp (empieza con "wamid.")
async function sendWhatsapp({ to, body, links = [] }) {
  const url = `https://graph.facebook.com/${API_VERSION}/${process.env.WHATSAPP_PHONE_ID}/messages`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: String(to).replace(/\D/g, ''), // +56912345678 → 56912345678
      type: 'text',
      text: { preview_url: false, body: toText(body, links).slice(0, 4096) }, // máximo de WhatsApp
    }),
    signal: AbortSignal.timeout(15000), // si Meta no responde en 15 s, se corta y se reintenta después
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = data.error || {};
    throw new Error(`WhatsApp respondió ${response.status} (código ${error.code ?? '?'}): ${error.message || 'sin detalle'}`);
  }
  return data.messages?.[0]?.id || null;
}

module.exports = { isConfigured, sendWhatsapp, toText };