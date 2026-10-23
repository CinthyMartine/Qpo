// Enlace para agregar la cita a Google Calendar (sin API)
function toCalendarStamp(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
         `T${pad(date.getHours())}${pad(date.getMinutes())}00`;
}

export function googleCalendarUrl({ title, start, durationMinutes, location, details }) {
  const end = new Date(start.getTime() + durationMinutes * 60000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${toCalendarStamp(start)}/${toCalendarStamp(end)}`,
    ctz: 'America/Santiago',
    location,
    details,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}
// Qupo · Utilidades de calendario y fechas
const LOCALE = 'es-CL';

export const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

// Devuelve las celdas de un mes: null para los huecos iniciales y un Date por cada día.
export function buildMonth(year, month) {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7; // la semana empieza en lunes
  const cells = Array(offset).fill(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(new Date(year, month, day));
  }
  return cells;
}

export function monthName(year, month) {
  const name = new Intl.DateTimeFormat(LOCALE, { month: 'long' }).format(new Date(year, month, 1));
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function weekdayName(date) {
  return new Intl.DateTimeFormat(LOCALE, { weekday: 'long' }).format(date);
}

export function formatLong(date) {
  return new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
}

// "2026-11-05" <-> Date
export function toKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function fromKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

// Horas ("HH:MM") <-> minutos desde la medianoche
export function timeToMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function minutesToTime(total) {
  const hours = String(Math.floor(total / 60)).padStart(2, '0');
  const minutes = String(total % 60).padStart(2, '0');
  return `${hours}:${minutes}`;
}

// Turnos de un día: uno tras otro desde la hora de inicio,
// sin pasarse de la hora de término.
export function buildSlots(start, end, duration) {
  const slots = [];
  for (let t = timeToMinutes(start); t + duration <= timeToMinutes(end); t += duration) {
    slots.push(minutesToTime(t));
  }
  return slots;
}