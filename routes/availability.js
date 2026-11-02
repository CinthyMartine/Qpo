// Qupo · Disponibilidad (docs/api.md, secciones 2 y 4.2)
const express = require('express');
const db = require('../db/pool');
const requireAuth = require('../middleware/requireAuth');
const { HttpError } = require('../utils/http-error');
const { chileCurrentMonth, addMonths } = require('../utils/dates');
const { isOneOf, isTime, toMinutes, isDate, isMonth } = require('../middleware/validate');

const router = express.Router();
router.use(requireAuth);

const SLOT_MINUTES = [30, 45, 60, 90, 120, 180, 240];
const MONTHS_AHEAD = 5; // se puede abrir desde el mes actual hasta 5 meses después

// La pantalla muestra estos errores en un aviso general (no hay un campo por día)
function invalid(message) {
  return new HttpError(400, 'VALIDATION', message);
}

const hhmm = (time) => time.slice(0, 5); // "10:00:00" → "10:00"

// Revisa la disponibilidad que llega y la devuelve limpia, o lanza 400 VALIDATION
function validateAvailability(body) {
  const input = body || {};

  if (!isOneOf(input.slotMinutes, SLOT_MINUTES)) throw invalid('Elige una duración de turno válida.');
  const { slotMinutes } = input;

  // Horario base: los 7 días, una vez cada uno
  const template = Array.isArray(input.weeklyTemplate) ? input.weeklyTemplate : [];
  const daysOfWeek = template.map((day) => day?.dayOfWeek);
  const validTemplate = template.length === 7
    && [1, 2, 3, 4, 5, 6, 7].every((n) => daysOfWeek.includes(n))
    && template.every((day) => isTime(day.startTime) && isTime(day.endTime) && typeof day.isOpen === 'boolean'
      && (!day.isOpen || toMinutes(day.endTime) > toMinutes(day.startTime)));
  if (!validTemplate) throw invalid('Revisa el horario base: cada día abierto debe terminar después de empezar.');

  // Meses: desde el actual hasta 5 meses después, sin repetirse entre las dos listas
  const firstMonth = chileCurrentMonth();
  const lastMonth = addMonths(firstMonth, MONTHS_AHEAD);
  const inRange = (month) => isMonth(month) && month >= firstMonth && month <= lastMonth;

  const months = [...new Set(Array.isArray(input.months) ? input.months : [])];
  const rescheduleOnlyMonths = [...new Set(Array.isArray(input.rescheduleOnlyMonths) ? input.rescheduleOnlyMonths : [])];
  if (months.length === 0) throw invalid('Abre al menos un mes para recibir reservas.');
  if (![...months, ...rescheduleOnlyMonths].every(inRange)) {
    throw invalid('Solo puedes abrir desde este mes hasta 5 meses más.');
  }
  if (rescheduleOnlyMonths.some((month) => months.includes(month))) {
    throw invalid('Un mes no puede estar abierto y solo para reagendar a la vez.');
  }

  // Días con horario: solo de esos meses, sin repetirse, y con espacio para al menos un turno
  const days = Array.isArray(input.days) ? input.days : [];
  if (days.length === 0) throw invalid('Abre al menos un día con horario para que tus clientes puedan reservar.');
  const allMonths = new Set([...months, ...rescheduleOnlyMonths]);
  const seen = new Set();
  for (const day of days) {
    if (!isDate(day?.date) || !isTime(day.startTime) || !isTime(day.endTime)) {
      throw invalid('Revisa los días con horario: hay una fecha u hora que no es válida.');
    }
    if (!allMonths.has(day.date.slice(0, 7))) {
      throw invalid(`El día ${day.date} no está en un mes abierto.`);
    }
    if (seen.has(day.date)) throw invalid(`El día ${day.date} está repetido.`);
    seen.add(day.date);
    if (toMinutes(day.endTime) - toMinutes(day.startTime) < slotMinutes) {
      throw invalid(`El ${day.date} no alcanza para un turno de ${slotMinutes} minutos.`);
    }
  }

  return {
    slotMinutes,
    weeklyTemplate: [...template].sort((a, b) => a.dayOfWeek - b.dayOfWeek),
    months: months.sort(),
    rescheduleOnlyMonths: rescheduleOnlyMonths.sort(),
    days: [...days].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

// Último día hasta el que pueden reagendar las citas vigentes, o null.
// Plazo = fecha de la cita ORIGINAL (en Chile) + rescheduleDays de la política que aceptó el cliente.
async function rescheduleUntil(professionalId, client = db) {
  const { rows } = await client.query(
    `SELECT max(
              (coalesce(original_starts_at, starts_at) AT TIME ZONE 'America/Santiago')::date
              + (policy_snapshot ->> 'rescheduleDays')::int
            ) AS until
     FROM appointments
     WHERE professional_id = $1
       AND status IN ('confirmed', 'attended')
       AND starts_at > now()
       AND reschedules_left > 0
       AND policy_snapshot ->> 'rescheduleDays' IS NOT NULL`,
    [professionalId]
  );
  return rows[0].until; // "2026-11-20" o null
}

// Lee todo desde la base, en el formato de la API (o null si no la ha definido)
async function loadAvailability(professionalId, client = db) {
  const settings = await client.query(
    'SELECT slot_minutes FROM availability_settings WHERE professional_id = $1', [professionalId]);
  if (!settings.rows[0]) return null;

  // Una consulta a la vez: dentro de una transacción, el cliente atiende solo una por vez
  const template = await client.query(
    `SELECT day_of_week, is_open, start_time, end_time FROM weekly_template
     WHERE professional_id = $1 ORDER BY day_of_week`, [professionalId]);
  const months = await client.query(
    `SELECT to_char(month, 'YYYY-MM') AS month, kind FROM availability_months
     WHERE professional_id = $1 ORDER BY month`, [professionalId]);
  const days = await client.query(
    `SELECT date, start_time, end_time FROM availability_days
     WHERE professional_id = $1 ORDER BY date`, [professionalId]);

  return {
    slotMinutes: settings.rows[0].slot_minutes,
    weeklyTemplate: template.rows.map((row) => ({
      dayOfWeek: row.day_of_week, isOpen: row.is_open, startTime: hhmm(row.start_time), endTime: hhmm(row.end_time),
    })),
    months: months.rows.filter((row) => row.kind === 'open').map((row) => row.month),
    rescheduleOnlyMonths: months.rows.filter((row) => row.kind === 'reschedule_only').map((row) => row.month),
    days: days.rows.map((row) => ({ date: row.date, startTime: hhmm(row.start_time), endTime: hhmm(row.end_time) })),
    rescheduleUntil: await rescheduleUntil(professionalId, client),
  };
}

/* ---------- GET /api/availability ---------- */
router.get('/', async (req, res) => {
  const availability = await loadAvailability(req.professionalId);
  if (!availability) throw new HttpError(404, 'NOT_FOUND', 'Aún no defines tu disponibilidad.');
  res.json(availability);
});

/* ---------- PUT /api/availability ---------- */
// Reemplaza todo de una vez, dentro de una transacción: o se guarda completo o nada.
// Las citas ya agendadas NO se tocan.
router.put('/', async (req, res) => {
  const a = validateAvailability(req.body);
  const id = req.professionalId;

  const saved = await db.transaction(async (client) => {
    await client.query(
      `INSERT INTO availability_settings (professional_id, slot_minutes) VALUES ($1, $2)
       ON CONFLICT (professional_id) DO UPDATE SET slot_minutes = EXCLUDED.slot_minutes`,
      [id, a.slotMinutes]
    );

    await client.query('DELETE FROM weekly_template WHERE professional_id = $1', [id]);
    await client.query('DELETE FROM availability_months WHERE professional_id = $1', [id]);
    await client.query('DELETE FROM availability_days WHERE professional_id = $1', [id]);

    // unnest() convierte listas en filas: así se insertan todas con una sola consulta
    await client.query(
      `INSERT INTO weekly_template (professional_id, day_of_week, is_open, start_time, end_time)
       SELECT $1, * FROM unnest($2::smallint[], $3::boolean[], $4::time[], $5::time[])`,
      [id, a.weeklyTemplate.map((d) => d.dayOfWeek), a.weeklyTemplate.map((d) => d.isOpen),
        a.weeklyTemplate.map((d) => d.startTime), a.weeklyTemplate.map((d) => d.endTime)]
    );
    await client.query(
      `INSERT INTO availability_months (professional_id, month, kind)
       SELECT $1, (m || '-01')::date, k FROM unnest($2::text[], $3::text[]) AS t(m, k)`,
      [id, [...a.months, ...a.rescheduleOnlyMonths],
        [...a.months.map(() => 'open'), ...a.rescheduleOnlyMonths.map(() => 'reschedule_only')]]
    );
    await client.query(
      `INSERT INTO availability_days (professional_id, date, start_time, end_time)
       SELECT $1, * FROM unnest($2::date[], $3::time[], $4::time[])`,
      [id, a.days.map((d) => d.date), a.days.map((d) => d.startTime), a.days.map((d) => d.endTime)]
    );

    return loadAvailability(id, client);
  });

  res.json(saved);
});

module.exports = router;