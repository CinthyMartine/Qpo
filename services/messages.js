// Qupo · Textos de los avisos (correo y WhatsApp)
// Cada función recibe los datos de la cita y devuelve { subject, body, links } listo para
// notifications.send(). Así los textos están en un solo lugar y son fáciles de revisar.
const { formatChile } = require('../utils/dates');
const { appUrl } = require('./notifications');

const money = (amount) => `$${Number(amount).toLocaleString('es-CL')}`;
const firstName = (fullName) => String(fullName).trim().split(/\s+/)[0];

// Al cliente: recibimos tu reserva (sin abono, o con el abono ya pagado)
function bookingReceived(a) {
  const paid = a.deposit_amount ? `Recibimos tu abono de ${money(a.deposit_amount)}.\n` : '';
  return {
    subject: `Recibimos tu reserva en ${a.business_name}`,
    body: `Hola ${firstName(a.customer_full_name)}:\n\n`
      + `${paid}Tu reserva para el ${formatChile(a.starts_at)} en ${a.business_name} está esperando confirmación.\n`
      + `${a.business_name} tiene hasta ${a.confirm_hours} horas para confirmarla; te avisaremos por este medio.\n\n`
      + `Código de reserva: ${a.reference}`,
    links: [],
  };
}

// Al profesional: tienes una reserva nueva por confirmar
function newBooking(a) {
  const paid = a.deposit_amount ? ` y pagó el abono de ${money(a.deposit_amount)}` : '';
  return {
    subject: `Nueva reserva: ${a.customer_full_name}`,
    body: `${a.customer_full_name} reservó para el ${formatChile(a.starts_at)}${paid}.\n`
      + `Tienes hasta el ${formatChile(a.confirm_deadline)} para confirmarla o rechazarla.\n\n`
      + `Detalle: ${a.detail}`,
    links: [{ label: 'Ir al panel', url: appUrl('/profesional/panel.html') }],
  };
}

module.exports = { money, firstName, bookingReceived, newBooking };