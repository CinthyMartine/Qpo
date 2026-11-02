// Qupo · Fechas en hora de Chile
// El servidor puede estar en cualquier zona horaria; "hoy" y "este mes" siempre se
// calculan en America/Santiago, que es donde atienden los profesionales.
const TIME_ZONE = 'America/Santiago';

// Hoy en Chile, "2026-11-01" (el formato en-CA ya entrega año-mes-día)
function chileToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());
}

// Mes actual en Chile, "2026-11"
function chileCurrentMonth() {
  return chileToday().slice(0, 7);
}

// Suma meses a "2026-11": addMonths("2026-11", 2) → "2027-01"
function addMonths(month, count) {
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + count, 1));
  return date.toISOString().slice(0, 7);
}

// Fecha y hora para los mensajes, en formato de 24 horas: "jueves, 5 de noviembre de 2026, 11:30"
function formatChile(date) {
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(date));
}

module.exports = { TIME_ZONE, chileToday, chileCurrentMonth, addMonths, formatChile };
