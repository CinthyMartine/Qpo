# Qpo · Modelo de la base de datos

Base de datos: **PostgreSQL 14 o superior**. El esquema está en [`db/schema.sql`](../db/schema.sql) y los datos de prueba en [`db/seed.sql`](../db/seed.sql).

## Diagrama

```mermaid
erDiagram
  professionals ||--o| policies : "tiene"
  professionals ||--o| availability_settings : "tiene"
  professionals ||--o{ weekly_template : "horario base"
  professionals ||--o{ availability_months : "abre"
  professionals ||--o{ availability_days : "atiende"
  professionals ||--o| mercadopago_accounts : "conecta"
  professionals ||--o{ password_resets : "pide"
  professionals ||--o{ slot_holds : "bloqueos"
  professionals ||--o{ appointments : "recibe"
  appointments ||--o| deposits : "abono"
  appointments ||--o{ appointment_links : "enlaces"
  appointments ||--o{ notifications : "avisos"

  professionals {
    int id PK
    varchar business_name
    varchar service
    varchar email UK
    text password_hash
    varchar slug UK
  }
  policies {
    int professional_id PK,FK
    bool requires_deposit
    int deposit_amount
    smallint reschedules
    smallint reschedule_days
    smallint cancel_limit_hours
    smallint confirm_hours
    smallint_array reminders
    varchar address
  }
  availability_months {
    int professional_id PK,FK
    date month PK
    varchar kind "open | reschedule_only"
  }
  availability_days {
    int professional_id PK,FK
    date date PK
    time start_time
    time end_time
  }
  appointments {
    int id PK
    varchar reference UK
    int professional_id FK
    timestamptz starts_at
    timestamptz ends_at
    varchar status
    varchar customer_rut
    varchar customer_whatsapp
    jsonb policy_snapshot
  }
  deposits {
    int appointment_id PK,FK
    int amount
    varchar status
    varchar payment_status
    text mp_preference_id
    bigint mp_payment_id UK
    timestamptz mp_refunded_at
  }
  appointment_links {
    int id PK
    int appointment_id FK
    text token_hash UK
    timestamptz expires_at
    timestamptz used_at
  }
  notifications {
    int id PK
    int appointment_id FK
    varchar type
    varchar channel
    varchar status
  }
```

## Tablas

| Grupo | Tabla | Qué guarda |
|---|---|---|
| Profesional | `professionals` | Cuenta: nombre del negocio, rubro, correo, contraseña (bcrypt) y enlace (`slug`). |
| | `password_resets` | Enlaces para crear una contraseña nueva (hash del token, vence en 1 hora). |
| | `mercadopago_accounts` | Cuenta de Mercado Pago conectada por OAuth, con los tokens cifrados. En el prototipo la conexión es simulada. |
| Política | `policies` | Una por profesional: abono, plazos, límites, recordatorios, dirección y seguimiento. |
| Disponibilidad | `availability_settings` | Duración única del turno. |
| | `weekly_template` | Horario base por día de la semana (1 = lunes … 7 = domingo). |
| | `availability_months` | Meses configurados: `open` (público) o `reschedule_only` (solo reagendar). |
| | `availability_days` | Días abiertos con su horario. Los turnos no se guardan: se calculan. |
| Reservas | `slot_holds` | Bloqueos de 10 minutos mientras el cliente reserva. |
| | `appointments` | Citas, con los datos del cliente y una copia de la política vigente al reservar. |
| Abonos | `deposits` | Abono de la cita y su pago en Mercado Pago (solo citas con abono). `mp_preference_id` guarda el número de la *order* de Mercado Pago y `mp_refunded_at`, cuándo se hizo la devolución real. |
| Avisos | `appointment_links` | Enlaces únicos de `cita.html` (hash del token). |
| | `notifications` | Cada correo o WhatsApp: destinatario, asunto, texto, botones y estado: `pending` (por enviar), `sent` (con el id del proveedor), `failed` (con el motivo) o `simulated` (sin claves en `.env`). |

## Reglas que cumple la propia base de datos

- **Sin citas superpuestas:** la restricción `appointments_no_overlap` impide dos citas activas que se crucen para el mismo profesional, aunque dos personas reserven en el mismo instante. Las citas canceladas, rechazadas o expiradas no ocupan la hora.
- **Correo único sin importar mayúsculas** y **enlace (`slug`) único**.
- **Política válida:** con abono, el monto es obligatorio; con reagendamientos, el plazo es obligatorio; de 1 a 3 recordatorios de la lista permitida; con seguimiento, texto y plazo obligatorios.
- **Un mes no puede ser abierto y solo para reagendar a la vez** (clave primaria de `availability_months`).
- **RUT y WhatsApp normalizados:** `12345678-5` y `+56912345678`.
- **Un pago de Mercado Pago se procesa una sola vez** (`mp_payment_id` único).
- **Un aviso no se envía dos veces** (`idempotency_key` único en `notifications`).

## Decisiones

- **Nombres en inglés y `snake_case`.** La API los convierte a `camelCase` (`business_name` → `businessName`).
- **Instantes en `TIMESTAMPTZ`** (se guardan en UTC). **Horarios de disponibilidad en `DATE` + `TIME`**, en hora "de reloj" de Chile.
- **El cliente no tiene tabla propia:** sus datos van en la cita, y el historial se cuenta agrupando por RUT o, sin RUT, por WhatsApp:

  ```sql
  SELECT count(*)                                                        AS total,
         count(*) FILTER (WHERE status = 'no_show')                      AS no_shows,
         count(*) FILTER (WHERE status = 'cancelled_client' AND late_cancellation) AS late_cancellations
  FROM appointments
  WHERE professional_id = $1
    AND coalesce(customer_rut, customer_whatsapp) = $2
    AND status NOT IN ('pending_payment', 'expired');
  ```

- **Los tokens nunca se guardan tal cual**, solo su hash SHA-256 (enlaces) o bcrypt (contraseñas).
- **Eliminar datos personales (Ley 21.719):** el cliente lo pide a privacidad.qpo@gmail.com y el equipo de Qpo ejecuta `npm run eliminar-datos -- <RUT o WhatsApp>` (`scripts/eliminar-datos.js`). En todas las citas de ese cliente, con cualquier profesional, se borran nombre, RUT, WhatsApp, correo, Instagram, detalle e imagen, y se marca `personal_data_erased`. También se borra el texto de sus avisos (`notifications`) y se anulan sus enlaces. Las citas se conservan como "Cliente eliminado", así el resumen de cada profesional no cambia. Si el cliente tiene una cita vigente o sin cerrar, no se borra nada. Por eso `customer_whatsapp` y `customer_email` aceptan `NULL`, solo cuando `personal_data_erased` es verdadero (restricción `appointments_contact_required`). Para una base ya creada: `db/eliminar-datos.sql`.
- **Las tareas programadas no tienen tabla propia.** `services/scheduler.js` las calcula cada minuto desde las fechas de las citas y los avisos ya enviados. Así no se pierden si el servidor se reinicia y se recalculan solas al reagendar.

## Datos de prueba (`seed.sql`)

| Qué | Valor |
|---|---|
| Cuenta | `demo@qpo.cl` / `demo1234` · enlace `estudio-ejemplo` |
| Meses | El actual y el siguiente abiertos; el subsiguiente, solo para reagendar |
| Citas | 10, de todos los estados. Ana (RUT `11111111-1`) tiene historial con inasistencia y cancelación tardía |
| Enlaces de cliente | `cita.html?t=demo-diego`, `demo-joaquin`, `demo-pablo` |

Las fechas se calculan desde el día en que se ejecuta, así que los datos nunca quedan "en el pasado".
