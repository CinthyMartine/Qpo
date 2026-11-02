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

module.exports = { TIME_ZONE, chileToday, chileCurrentMonth, addMonths };
