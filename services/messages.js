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

// Al cliente: se le devolvió el abono
function depositRefunded(a, reason) {
  return {
    subject: `Te devolvimos el abono de tu reserva en ${a.business_name}`,
    body: `Hola ${firstName(a.customer_full_name)}:\n\n`
      + `Te devolvimos el abono de ${money(a.deposit_amount)} de tu reserva ${a.reference}.\n`
      + `Motivo: ${reason}\n\n`
      + 'La devolución puede tardar algunos días en verse reflejada, según tu medio de pago.',
    links: [{ label: 'Reservar otra hora', url: appUrl(`/${a.slug}`) }],
  };
}

/* ---------- Paso 18: estados de la cita ---------- */

const where = (a) => `${a.business_name}, ${a.policy_snapshot.address}`;
const instructions = (a) => (a.policy_snapshot.instructions ? `\n${a.policy_snapshot.instructions}` : '');

// Al cliente: el profesional confirmó la cita
function appointmentConfirmed(a, linkUrl) {
  return {
    subject: `Tu cita en ${a.business_name} está confirmada`,
    body: `Hola ${firstName(a.customer_full_name)}:\n\n`
      + `Tu cita quedó confirmada para el ${formatChile(a.starts_at)}.\n`
      + `Te esperamos en ${where(a)}.${instructions(a)}\n\n`
      + 'Desde el enlace puedes confirmar tu asistencia, reagendar o cancelar.\n\n'
      + `Código de reserva: ${a.reference}`,
    links: [{ label: 'Ver mi cita', url: linkUrl }],
  };
}

// Al cliente: el profesional rechazó la reserva (o no la confirmó a tiempo)
function appointmentRejected(a, reason, refunded) {
  return {
    subject: `Tu reserva en ${a.business_name} no fue confirmada`,
    body: `Hola ${firstName(a.customer_full_name)}:\n\n`
      + `${a.business_name} no pudo confirmar tu reserva del ${formatChile(a.starts_at)}.\n`
      + `Motivo: ${reason}\n`
      + (refunded ? `\nTe devolvimos el abono de ${money(a.deposit_amount)}.` : ''),
    links: [{ label: 'Elegir otra hora', url: appUrl(`/${a.slug}`) }],
  };
}

// Al cliente: el profesional canceló la cita
function appointmentCancelledByPro(a, reason, refunded) {
  return {
    subject: `${a.business_name} canceló tu cita`,
    body: `Hola ${firstName(a.customer_full_name)}:\n\n`
      + `${a.business_name} tuvo que cancelar tu cita del ${formatChile(a.starts_at)}.\n`
      + `Motivo: ${reason}\n`
      + (refunded ? `\nTe devolvimos el abono de ${money(a.deposit_amount)}.` : ''),
    links: [{ label: 'Elegir otra hora', url: appUrl(`/${a.slug}`) }],
  };
}

// Al cliente: recordatorio de la cita. Si ya pasó el límite, solo puede confirmar o cancelar.
function reminder(a, linkUrl, canChange) {
  const options = canChange
    ? 'Desde el enlace puedes confirmar tu asistencia, reagendar o cancelar.'
    : 'Desde el enlace puedes confirmar tu asistencia o cancelar.';
  return {
    subject: `Recordatorio: tu cita en ${a.business_name}`,
    body: `Hola ${firstName(a.customer_full_name)}:\n\n`
      + `Te recordamos tu cita del ${formatChile(a.starts_at)} en ${where(a)}.${instructions(a)}\n\n`
      + options,
    links: [{ label: 'Ver mi cita', url: linkUrl }],
  };
}

// Al cliente: reagendaste tu cita
function rescheduledToCustomer(a, linkUrl) {
  return {
    subject: `Reagendaste tu cita en ${a.business_name}`,
    body: `Hola ${firstName(a.customer_full_name)}:\n\n`
      + `Tu cita quedó para el ${formatChile(a.starts_at)} en ${where(a)}.\n`
      + (a.reschedules_left > 0
        ? `Te queda${a.reschedules_left === 1 ? '' : 'n'} ${a.reschedules_left} reagendamiento${a.reschedules_left === 1 ? '' : 's'}.`
        : 'Ya no te quedan reagendamientos disponibles.'),
    links: [{ label: 'Ver mi cita', url: linkUrl }],
  };
}

// Al profesional: el cliente reagendó
function rescheduledToPro(a, previousStart) {
  return {
    subject: `${a.customer_full_name} reagendó su cita`,
    body: `${a.customer_full_name} cambió su cita del ${formatChile(previousStart)} `
      + `al ${formatChile(a.starts_at)}.`,
    links: [{ label: 'Ir al panel', url: appUrl('/profesional/panel.html') }],
  };
}

// Al cliente: cancelaste tu cita
function cancelledByCustomer(a) {
  const lost = a.deposit_amount
    ? `\nSegún la política que aceptaste, el abono de ${money(a.deposit_amount)} no se devuelve.` : '';
  return {
    subject: `Cancelaste tu cita en ${a.business_name}`,
    body: `Hola ${firstName(a.customer_full_name)}:\n\n`
      + `Tu cita del ${formatChile(a.starts_at)} quedó cancelada.${lost}`,
    links: [{ label: 'Reservar otra hora', url: appUrl(`/${a.slug}`) }],
  };
}

// Al profesional: el cliente canceló
function cancelledToPro(a) {
  return {
    subject: `${a.customer_full_name} canceló su cita`,
    body: `${a.customer_full_name} canceló su cita del ${formatChile(a.starts_at)}`
      + `${a.late_cancellation ? ' después del límite de la política (cancelación tardía)' : ''}.`,
    links: [{ label: 'Ir al panel', url: appUrl('/profesional/panel.html') }],
  };
}

// Al profesional: tiene una cita sin cerrar hace 3 días
function closeReminder(a) {
  return {
    subject: `Cierra la cita de ${a.customer_full_name}`,
    body: `La cita de ${a.customer_full_name} del ${formatChile(a.starts_at)} sigue abierta.\n`
      + 'Márcala como realizada o como no asistió para mantener al día tu historial.',
    links: [{ label: 'Ir al panel', url: appUrl('/profesional/panel.html') }],
  };
}

// Al cliente: mensaje de seguimiento después de una cita realizada
function followup(a, policy) {
  const links = [];
  if (policy.followup_review_url) links.push({ label: 'Dejar una reseña', url: policy.followup_review_url });
  if (policy.followup_rebook) links.push({ label: 'Reservar otra hora', url: appUrl(`/${a.slug}`) });
  if (policy.followup_image_path) {
    links.push({ label: 'Ver imagen', url: appUrl(`/api/files/followup/${policy.followup_image_path}`) });
  }
  return {
    subject: `Gracias por tu visita a ${a.business_name}`,
    body: `Hola ${firstName(a.customer_full_name)}:\n\n${policy.followup_text}`,
    links,
  };
}

module.exports = {
  money, firstName, bookingReceived, newBooking, depositRefunded,
  appointmentConfirmed, appointmentRejected, appointmentCancelledByPro, reminder,
  rescheduledToCustomer, rescheduledToPro, cancelledByCustomer, cancelledToPro, closeReminder, followup,
};