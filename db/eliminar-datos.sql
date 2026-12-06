-- Qpo · Actualiza una base de datos YA CREADA para poder eliminar datos de clientes (Ley 21.719).
-- No borra nada: solo permite que una cita sin WhatsApp ni correo exista si se eliminaron sus datos.
-- Úsalo si no quieres volver a ejecutar schema.sql (que borra todo):
--   psql -U postgres -d qupo -f db/eliminar-datos.sql
-- Las bases nuevas no lo necesitan: schema.sql ya trae este cambio.

ALTER TABLE appointments
  ALTER COLUMN customer_whatsapp DROP NOT NULL,
  ALTER COLUMN customer_email    DROP NOT NULL;

ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_contact_required;
ALTER TABLE appointments ADD CONSTRAINT appointments_contact_required CHECK (
  personal_data_erased OR (customer_whatsapp IS NOT NULL AND customer_email IS NOT NULL)
);
