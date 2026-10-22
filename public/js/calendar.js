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