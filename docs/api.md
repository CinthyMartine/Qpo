# Qpo · Contrato de la API

Este documento describe qué datos intercambian el frontend y el backend. Es la referencia para construir las rutas de `routes/` y la que ya usa el frontend a través de `public/js/api.js`.

Si algo cambia, se actualiza aquí **antes** de tocar el código, por Pull Request, para que todo el equipo lo vea.

---

## 1. Convenciones

| Tema | Regla |
|---|---|
| Formato | JSON (`Content-Type: application/json`). Solo los envíos con imagen usan `multipart/form-data`. |
| Prefijo | Todas las rutas empiezan con `/api`. |
| Nombres de campos | En inglés y en `camelCase`. Los textos que ve el usuario están en español. |
| Dinero | Número entero en pesos chilenos (CLP). Ejemplo: `15000`. Nunca decimales. |
| Fechas y horas de una **cita** | ISO 8601 en UTC. Ejemplo: `"2026-11-05T14:30:00Z"` (son las 11:30 en Chile). Se guarda en UTC y el frontend la muestra en `America/Santiago` con `toChileDate()`. |
| Horarios de **disponibilidad** | Texto `"HH:MM"` en hora local de Chile. Ejemplo: `"10:00"`. Son horas "de reloj" del profesional, no instantes. |
| Fecha de un día | `"2026-11-05"` (año-mes-día). |
| Mes | `"2026-11"`. |
| RUT | Siempre normalizado, sin puntos y con guion: `"12345678-5"`. El dígito verificador se valida (módulo 11); la `K` va en mayúscula. |
| WhatsApp | Siempre normalizado: `+56` + 9 dígitos. Ejemplo: `"+56912345678"`. |
| Día de la semana | Número del 1 al 7: **1 = lunes … 7 = domingo**. |
| Identificadores | Números enteros (`id`), salvo los tokens de enlaces, los bloqueos y el código de reserva (texto). |
| Sesión | Cookie de sesión (`express-session`) con `httpOnly`, `secure` en producción y `sameSite=lax`. |

### Formato de errores

Toda respuesta de error usa esta forma:

```json
{
  "error": {
    "code": "VALIDATION",
    "message": "Revisa los datos ingresados.",
    "fields": { "email": "Escribe un correo válido." }
  }
}
```

`fields` es opcional y trae un mensaje por campo, con el mismo nombre que usa el formulario. El frontend lo muestra bajo cada campo; si no calza con ningún campo, muestra `message` en un aviso general.

| Código HTTP | Cuándo | `code` |
|---|---|---|
| 400 | Datos inválidos | `VALIDATION` |
| 401 | Sin sesión o credenciales incorrectas | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| 403 | Intenta tocar algo que no es suyo | `FORBIDDEN` |
| 404 | No existe | `NOT_FOUND` |
| 409 | Conflicto | `EMAIL_TAKEN`, `SLUG_TAKEN`, `SLOT_TAKEN`, `INVALID_STATE`, `LIMIT_PASSED`, `PAYMENTS_NOT_READY` |
| 410 | Enlace o bloqueo usado o vencido | `LINK_USED`, `LINK_EXPIRED`, `HOLD_EXPIRED` |
| 429 | Demasiados intentos | `RATE_LIMITED` |

- Con `401 UNAUTHENTICATED`, las pantallas del profesional llevan al login con `?next=` para volver después.
- `INVALID_CREDENTIALS` no lleva `fields`: un solo mensaje general, para no revelar qué correos existen.

---

## 2. Objetos compartidos

### Cita (`appointment`)

```json
{
  "id": 12,
  "reference": "QP-M2X9K-4F7A",
  "start": "2026-11-05T14:30:00Z",
  "status": "awaiting",
  "customer": {
    "fullName": "Ana Pérez",
    "rut": "12345678-5",
    "whatsapp": "+56912345678",
    "email": "ana.perez@correo.cl",
    "instagram": "@anaperez",
    "channel": "whatsapp"
  },
  "detail": "Tatuaje de mariposa en color negro, en el antebrazo, de 5 centímetros.",
  "referenceUrl": null,
  "paidAt": "2026-11-03T12:10:00Z",
  "confirmDeadline": "2026-11-04T12:10:00Z",
  "reschedulesUsed": 0,
  "reschedulesLeft": 1,
  "lateCancellation": false,
  "dataErased": false,
  "deposit": {
    "amount": 15000,
    "status": "active",
    "refundedAt": null,
    "refundReason": ""
  },
  "history": { "total": 4, "noShows": 1, "cancellations": 0, "lateCancellations": 1 }
}
```

- `reference`: código de la reserva que ve el cliente. Es aleatorio y no revela el `id`.
- `customer.rut`: `null` si el cliente marcó "No tengo RUT chileno".
- `instagram` es opcional (cadena vacía si no lo escribió).
- `channel`: `"whatsapp"` (el cliente recibe los avisos por WhatsApp **y** por correo) o `"email"` (solo por correo). El correo es obligatorio en la reserva, así que siempre existe.
- `referenceUrl`: dirección de la imagen de referencia, o `null`. La imagen **no** debe quedar en una carpeta pública sin control: solo el profesional dueño de la cita puede verla.
- `paidAt`: cuándo se aprobó el pago del abono, o cuándo se hizo la reserva si no hay abono. `null` mientras está `pending_payment`.
- `confirmDeadline`: hasta cuándo puede confirmar el profesional. Se calcula con `confirmHours` desde `paidAt`.
- `reschedulesUsed` y `reschedulesLeft`: reagendamientos usados y disponibles. Si `reschedulesUsed > 0`, el panel muestra la etiqueta "Reagendada".
- `lateCancellation`: `true` si el cliente canceló después del límite de la política (`cancelLimitHours`).
- `dataErased`: `true` si el cliente pidió eliminar sus datos personales. Entonces `fullName` es "Cliente eliminado", `rut`, `whatsapp` y `email` son `null`, `instagram` es `""` y `referenceUrl` es `null`. El panel muestra la etiqueta "Datos eliminados".
- `deposit`: es `null` si la política no exige abono.
- `history`: lo calcula el servidor con las citas de **ese profesional** y **ese cliente**. El cliente se identifica por su **RUT** o, si no tiene, por su **WhatsApp**. No incluye citas `pending_payment` ni `expired`.
  - `cancellations`: cancelaciones del cliente dentro del plazo.
  - `lateCancellations`: cancelaciones del cliente después del límite. El panel solo destaca estas y las inasistencias.

### Estados de la cita (`status`)

| Valor | Significado |
|---|---|
| `pending_payment` | Eligió hora y fue a pagar el abono. No se muestra en el panel. |
| `expired` | No pagó a tiempo o la pasarela rechazó el pago; la hora se liberó. No se muestra en el panel. |
| `awaiting` | Pagó (o reservó sin abono) y espera que el profesional confirme. |
| `confirmed` | El profesional confirmó. |
| `attended` | El cliente confirmó asistencia desde el recordatorio. |
| `done` | Realizada. |
| `no_show` | No asistió. |
| `cancelled_client` | Cancelada por el cliente. |
| `cancelled_pro` | Cancelada por el profesional. |
| `rejected` | El profesional rechazó la reserva, o no la confirmó a tiempo. |

**Reagendar no es un estado:** la cita sigue `confirmed`, cambia `start`, guarda la fecha original y suma un reagendamiento.

### Estados del abono (`deposit.status`)

| Valor | Significado |
|---|---|
| `active` | Vigente. |
| `used` | Usado (la cita fue realizada). |
| `expired` | Venció sin usarse (no eligió nueva hora dentro del plazo). |
| `lost` | Perdido (no asistió o canceló). |
| `refunded` | Devuelto. |

### Política (`policy`)

```json
{
  "requiresDeposit": true,
  "deposit": 15000,
  "reschedules": 1,
  "rescheduleDays": 14,
  "rescheduleFrom": "after",
  "rescheduleBeforeDays": null,
  "cancelLimitHours": 24,
  "confirmHours": 24,
  "reminders": [72, 24],
  "address": "Av. Providencia 1234, oficina 5, Santiago",
  "instructions": "Toca el timbre 5. Llega 10 minutos antes.",
  "formGuide": "Ej.: Tatuaje de mariposa en color negro, en el antebrazo, de 5 cm.",
  "followup": {
    "enabled": true,
    "text": "¡Gracias por venir! ...",
    "delay": 24,
    "reviewUrl": "https://g.page/estudio-luna",
    "rebook": true,
    "imageUrl": null
  }
}
```

| Campo | Regla |
|---|---|
| `requiresDeposit` | Booleano. Si es `false`, no hay abono: `deposit` es `null` y las citas llevan `deposit: null`. |
| `deposit` | Si `requiresDeposit` es `true`: entero entre 1.000 y 500.000. Se descuenta del precio total acordado. |
| `reschedules` | Obligatorio, entero de 0 a 3. |
| `rescheduleDays` | 7, 14 o 30. Obligatorio si `reschedules > 0`. Se cuenta desde la **fecha de la cita original**. Con abono, es también su vigencia. |
| `rescheduleFrom` | Desde cuándo puede ser la nueva hora: `"any"` (desde mañana; valor por defecto), `"before"` (hasta `rescheduleBeforeDays` días antes de la cita original) o `"after"` (desde el día siguiente a la cita original). |
| `rescheduleBeforeDays` | 1, 2, 3, 4, 5 o 7. Obligatorio si `rescheduleFrom` es `"before"`; si no, `null`. |
| `cancelLimitHours` | Obligatorio: 12, 24, 48 o 72 horas antes de la cita. Después de ese límite ya no se puede reagendar, y una cancelación del cliente queda como **tardía**. |
| `confirmHours` | Obligatorio: 1, 2, 3, 6, 12 o 24. **Nunca más de 24.** |
| `reminders` | Lista de 1 a 3 valores distintos, en horas antes de la cita: 1, 2, 3, 6, 12, 24, 48, 72 o 168. Un recordatorio que llega después de `cancelLimitHours` solo ofrece "Asistiré" y "Cancelar". |
| `address` | Obligatorio, mínimo 5 caracteres. |
| `instructions`, `formGuide` | Opcionales (cadena vacía si no hay). |
| `followup.enabled` | Booleano. Si es `true`, `text` (mínimo 10 caracteres) y `delay` son obligatorios. |
| `followup.delay` | 2, 6, 24 o 48 (horas después de marcar la cita como realizada). |
| `followup.reviewUrl` | Opcional. Si viene, debe ser una URL `https`. |
| `followup.rebook` | Booleano: incluir el enlace para reservar de nuevo. |
| `followup.imageUrl` | Solo lectura en `PUT /api/policy`: se gestiona con su propia ruta (ver 4.3). |

**Anticipación mínima de reserva** (no se guarda, se calcula): `minLeadHours = confirmHours + 2`. Solo se ofrecen turnos que empiecen al menos esas horas después del momento de la consulta, para que el profesional siempre alcance a confirmar.

### Disponibilidad (`availability`)

```json
{
  "slotMinutes": 60,
  "weeklyTemplate": [
    { "dayOfWeek": 1, "isOpen": true, "startTime": "10:00", "endTime": "18:00" },
    { "dayOfWeek": 7, "isOpen": false, "startTime": "10:00", "endTime": "14:00" }
  ],
  "months": ["2026-11"],
  "rescheduleOnlyMonths": ["2026-12"],
  "days": [
    { "date": "2026-11-05", "startTime": "10:00", "endTime": "18:00" },
    { "date": "2026-12-02", "startTime": "10:00", "endTime": "18:00" }
  ]
}
```

| Campo | Regla |
|---|---|
| `slotMinutes` | 30, 45, 60, 90, 120, 180 o 240. Una sola duración por profesional. |
| `weeklyTemplate` | Los 7 días de la semana. Es solo el horario base que usa la pantalla para llenar meses: **no** genera turnos por sí solo. |
| `months` | Meses **abiertos al público**. Al menos uno. Desde el mes actual hasta 5 meses después. |
| `rescheduleOnlyMonths` | Meses **solo para reagendar**: tienen horario, pero el público no los ve. Solo los ofrecen los enlaces de reagendamiento (sección 6). Un mes no puede estar en las dos listas. Puede ser una lista vacía. |
| `days` | Solo los días **abiertos** de los meses de ambas listas, ordenados por fecha. Al menos uno. En cada día cabe al menos un turno (`endTime - startTime >= slotMinutes`). Los días que no aparecen están cerrados. |

- **Los turnos no se guardan:** se generan al consultar. Parten en `startTime` y avanzan de a `slotMinutes` sin pasarse de `endTime`.
- Cambiar la disponibilidad **no modifica** citas ya agendadas.

---

## 3. Autenticación del profesional

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /api/auth/register` | `businessName`, `service`, `email`, `password`, `slug` | `201` con `{ "professional": { "id", "businessName", "service", "email", "slug" } }` y sesión iniciada |
| `POST /api/auth/login` | `email`, `password` | `200` con `{ "professional": {...} }` y sesión iniciada |
| `POST /api/auth/logout` | — | `204` |
| `GET /api/auth/me` | — | `200` con `{ "professional": {...}, "hasPolicy": true, "hasAvailability": true, "published": true }` |
| `POST /api/auth/forgot-password` | `email` | **Siempre** `200` con `{ "ok": true }`, exista o no el correo |
| `POST /api/auth/reset-password` | `token`, `password` | `200` con `{ "ok": true }` |

Reglas del servidor:

- **Contraseña:** mínimo 8 caracteres, con letras y números. Se guarda con `bcrypt` (nunca en texto plano).
- **Correo:** formato válido y único (`409 EMAIL_TAKEN`, con `fields.email`).
- **`service`:** rubro o servicio del profesional (por ejemplo, "Tatuajes"). Obligatorio, entre 3 y 40 caracteres (`fields.service`). Se muestra en la página de reservas, en la de la cita y en el evento de Google Calendar.
- **`slug`:** entre 3 y 40 caracteres, solo minúsculas, números y guiones, único (`409 SLUG_TAKEN`, con `fields.slug`). Debe rechazar las **palabras reservadas** que chocan con rutas del sitio: `api`, `admin`, `qupo`, `qpo`, `profesional`, `css`, `js`, `img`, `cita`, `reservar`, `pago`, `index`, `design-system`, `dev`, `uploads`.
- **Login:** un solo mensaje para error de correo o de contraseña (`INVALID_CREDENTIALS`).
- **Límite de intentos** en `login` y `forgot-password` (`429`).
- `hasAvailability` permite al frontend avisar "Tus clientes todavía no ven horas para reservar".

### Recuperar la contraseña

1. `forgot-password` envía un correo con el enlace `https://qpo.cl/profesional/restablecer.html?token={token}`.
2. El token se guarda como **hash**, vence en **1 hora** y sirve **una sola vez**.
3. `reset-password` responde:
   - `410 LINK_EXPIRED` si el token no existe, venció o ya se usó (la pantalla muestra "Este enlace ya no es válido");
   - `400 VALIDATION` con `fields.password` si la contraseña nueva no cumple la regla.

---

## 4. Zona del profesional (requiere sesión)

Todas estas rutas responden `401 UNAUTHENTICATED` sin sesión y solo operan sobre datos del profesional logueado.

### 4.1 Política

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/policy` | — | `200` con `{ "policy": {...} }`, o `404` si aún no la define |
| `PUT /api/policy` | La política completa (sección 2), sin `followup.imageUrl` | `200` con `{ "policy": {...}, "published": true, "publicUrl": "https://qpo.cl/estudio-luna" }` |

- **Sin política guardada no se puede publicar el enlace de reservas.** El primer `PUT` válido lo publica.
- Cambiar la política **no afecta** a las reservas ya hechas: cada cita guarda una copia de la política vigente al momento de reservar.
- El `PUT` conserva la `followup.imageUrl` que ya existía.

### 4.2 Disponibilidad

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/availability` | — | `200` con la disponibilidad (sección 2) más `rescheduleUntil`, o `404` si aún no la define |
| `PUT /api/availability` | La disponibilidad completa, sin `rescheduleUntil` | `200` con la disponibilidad guardada más `rescheduleUntil` |

- `rescheduleUntil` (solo lectura): el último día (`"2026-12-09"`) hasta el que pueden reagendar las citas vigentes (`confirmed` o `attended`, futuras y con reagendamientos disponibles), o `null` si no hay. La pantalla lo usa para avisar qué meses de ese rango no tienen horario y ofrecer configurarlos solo para reagendar.

### 4.3 Imagen del mensaje de seguimiento

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /api/policy/followup-image` | `multipart/form-data` con el campo `image` | `200` con `{ "followupImageUrl": "..." }` |
| `DELETE /api/policy/followup-image` | — | `204` |

- Máximo 2 MB. Validar el **tipo real** del archivo (no solo la extensión) y aceptar solo imágenes. Error con `fields.followupImage`.
- Requiere una política guardada (`404` si no existe).

### 4.4 Citas del panel

| Método y ruta | Qué devuelve |
|---|---|
| `GET /api/appointments?month=2026-11` | `{ "appointments": [ ... ] }` con las citas de ese mes (según la hora de Chile) |
| `GET /api/appointments?filter=pending` | Las citas `awaiting` y las "por cerrar" de **cualquier mes** |
| `GET /api/appointments/summary?month=2026-11` | El resumen mensual (abajo) |

- No se devuelven citas `pending_payment` ni `expired`.
- "Por cerrar" significa: estado `confirmed` o `attended`, y fecha de inicio ya pasada.

```json
{
  "month": "2026-11",
  "done": 5,
  "noShow": 1,
  "cancelled": 2,
  "rejected": 1,
  "depositsCollected": 150000,
  "depositsLost": 15000,
  "depositsRefunded": 30000
}
```

- `cancelled` suma `cancelled_client` y `cancelled_pro`.
- `depositsCollected` es el total de abonos pagados por las citas del mes. Incluye los perdidos y devueltos, que se informan aparte.

### 4.5 Acciones sobre una cita

Todas devuelven `200` con `{ "appointment": {...} }` actualizada, con su `history`.

| Ruta | Cuerpo | Estado antes → después | Abono |
|---|---|---|---|
| `POST /api/appointments/:id/confirm` | — | `awaiting` → `confirmed` | sigue `active` |
| `POST /api/appointments/:id/reject` | `reason` | `awaiting` → `rejected` | `refunded` |
| `POST /api/appointments/:id/cancel` | `reason` | `confirmed` o `attended` (**futura**) → `cancelled_pro` | `refunded` |
| `POST /api/appointments/:id/complete` | — | `confirmed` o `attended` (**ya pasada**) → `done` | `used` |
| `POST /api/appointments/:id/no-show` | — | `confirmed` o `attended` (**ya pasada**) → `no_show` | `lost` |
| `POST /api/appointments/:id/refund` | `reason` | `no_show` o `cancelled_client` con abono `lost` | `refunded` |

Reglas del servidor:

- Una transición fuera de la tabla responde `409 INVALID_STATE`.
- **`complete` y `no-show` solo valen si la fecha de la cita ya pasó; `cancel`, solo si no ha pasado.**
- `reason` es obligatorio (mínimo 3 caracteres) en `reject`, `cancel` y `refund`, con `fields.reason`. Se guarda con la fecha en `deposit.refundedAt` y `deposit.refundReason`.
- Si la cita no tiene abono, `reject` y `cancel` solo cambian el estado.
- Las acciones son **idempotentes**: repetirlas no debe duplicar efectos (por ejemplo, el mensaje de seguimiento se programa **una sola vez** por cita).
- `confirm` envía la confirmación al cliente con su enlace único (sección 6).
- `complete` programa el mensaje de seguimiento (si está activado) con el plazo de la política. `no-show` nunca lo envía.
- Un profesional solo puede actuar sobre sus propias citas (`403` o `404` si no es suya).

---

### 4.6 Mi cuenta

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/account` | — | `200` con la cuenta (abajo) |
| `PATCH /api/account` | `businessName`, `service` | `200` con la cuenta actualizada |
| `PUT /api/account/email` | `email`, `currentPassword` | `200` con la cuenta actualizada |
| `PUT /api/account/password` | `currentPassword`, `newPassword` | `200` con `{ "ok": true }` |
| `POST /api/account/mercadopago/connect` | — | `200` con `{ "authUrl": "..." }`. **En el prototipo es simulada:** guarda una cuenta de prueba y `authUrl` es `/profesional/cuenta.html?mp=conectado`. En la versión real será la dirección de autorización de Mercado Pago (OAuth) |
| `GET /api/account/mercadopago/callback` | — (la llama Mercado Pago, con `code` y `state`) | **Versión real (no implementada en el prototipo).** Redirige a `/profesional/cuenta.html?mp=conectado`, `?mp=cancelado` o `?mp=error` |
| `DELETE /api/account/mercadopago` | — | `200` con la cuenta actualizada (`connected: false`) |

**Cuenta:**

```json
{
  "professional": { "id": 1, "businessName": "Estudio Luna", "service": "Tatuajes", "email": "luna@correo.cl", "slug": "estudio-luna" },
  "mercadoPago": { "connected": true, "accountEmail": "pagos@estudioluna.cl", "connectedAt": "2026-10-25T22:00:00Z" }
}
```

Reglas del servidor:

- `businessName`: entre 2 y 60 caracteres. `service`: entre 3 y 40 caracteres.
- **El `slug` no se puede cambiar:** si cambiara, dejarían de funcionar los enlaces que el profesional ya compartió.
- Cambiar el correo o la contraseña exige `currentPassword`. Si es incorrecta, responde `400 VALIDATION` con `fields.currentPassword` (no `401`, para no cerrar la sesión por un error de tipeo).
- El correo nuevo debe ser válido y no estar en uso (`409 EMAIL_TAKEN`, con `fields.email`).
- La contraseña nueva cumple la misma regla del registro y debe ser distinta de la actual (`fields.newPassword`).

**Conectar Mercado Pago (OAuth):**

1. `connect` arma la dirección de autorización de Mercado Pago con el `client_id` de Qpo, un `state` aleatorio guardado en la sesión (protección contra CSRF) y la `redirect_uri` del `callback`.
2. El profesional inicia sesión en Mercado Pago y autoriza a Qpo.
3. Mercado Pago llama al `callback` con un `code`. El servidor verifica el `state`, cambia el `code` por el `access_token` y el `refresh_token` del profesional, los guarda **cifrados** y redirige a `cuenta.html?mp=conectado`. Si el profesional canceló, a `?mp=cancelado`; si algo falló, a `?mp=error`.
4. Los tokens **nunca** se envían al frontend. El `access_token` dura 180 días y se renueva con el `refresh_token` antes de vencer.
5. Los pagos de abonos (sección 5) se crean con el `access_token` del profesional: el dinero llega directo a su cuenta y Qpo no cobra comisión (`marketplace_fee` en 0).
6. Si la política exige abono y el profesional no tiene Mercado Pago conectado, `POST /api/public/:slug/appointments` responde `409 PAYMENTS_NOT_READY` ("Este profesional aún no puede recibir abonos").

---

## 5. Página pública de reservas (sin sesión)

La dirección pública es `https://qpo.cl/{slug}`: el servidor entrega `reservar.html` para ese `slug`. Mientras esa ruta no exista, el frontend también acepta `reservar.html?slug={slug}`.

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/public/:slug` | — | Datos públicos del profesional (abajo). `404` si no existe o no está publicado |
| `GET /api/public/:slug/slots?month=2026-11` | — | Turnos del mes (abajo) |
| `POST /api/public/:slug/holds` | `date`, `time` | `201` con `{ "holdId": "...", "expiresAt": "..." }` |
| `POST /api/public/:slug/appointments` | Datos del cliente (abajo) | `201` con `{ "appointmentId": 12, "reference": "QP-M2X9K-4F7A", "paymentUrl": "https://..." }` |
| `GET /api/public/bookings/:reference` | — | Estado del pago para `pago.html` (abajo). `404` si no existe |

**Datos públicos del profesional** (nada de correo, contraseña ni datos internos):

```json
{
  "businessName": "Estudio Luna",
  "service": "Tatuajes",
  "slotMinutes": 60,
  "minLeadHours": 26,
  "policy": {
    "requiresDeposit": true,
    "deposit": 15000,
    "reschedules": 1,
    "rescheduleDays": 14,
    "rescheduleFrom": "after",
    "rescheduleBeforeDays": null,
    "cancelLimitHours": 24,
    "confirmHours": 24,
    "reminders": [72, 24],
    "address": "Av. Providencia 1234, oficina 5, Santiago",
    "formGuide": "Ej.: Tatuaje de mariposa en color negro..."
  }
}
```

**Turnos del mes:**

```json
{
  "month": "2026-11",
  "days": [
    {
      "date": "2026-11-05",
      "slots": [
        { "time": "10:00", "available": true },
        { "time": "11:00", "available": false }
      ]
    }
  ]
}
```

- Solo se incluyen días abiertos de los meses de `months` (**nunca** los de `rescheduleOnlyMonths`).
- Solo se incluyen turnos que empiezan al menos `minLeadHours` después del momento de la consulta. Un día sin turnos no aparece y se muestra como "Sin horas".
- Un turno está `available: false` si ya hay una cita activa (no cancelada, rechazada ni expirada; `pending_payment` sí la ocupa) o un bloqueo vigente.

**Bloqueo de la hora (`holds`):** al elegir una hora, se bloquea **10 minutos** mientras el cliente completa los datos y paga. La pantalla muestra la cuenta regresiva desde `expiresAt`. Si no completa, el bloqueo se libera solo. Una restricción **única en la base de datos** debe impedir que dos personas reserven la misma hora, aunque lo intenten a la vez (`409 SLOT_TAKEN`).

**Crear la reserva** (`multipart/form-data`, porque puede incluir una imagen):

| Campo | Regla |
|---|---|
| `holdId` | Obligatorio, un bloqueo vigente de ese profesional. Si venció: `410 HOLD_EXPIRED` |
| `fullName` | Mínimo 3 caracteres |
| `rut` | Obligatorio salvo que venga `noRut`. Se normaliza y se valida su dígito verificador (`fields.rut`) |
| `noRut` | `"true"` si el cliente no tiene RUT chileno: se identifica por su WhatsApp |
| `whatsapp` | Se normaliza a `+56XXXXXXXXX` y se valida (`9` más 8 dígitos) |
| `email` | Formato válido |
| `instagram` | Opcional |
| `channel` | `"whatsapp"` o `"email"` |
| `detail` | Obligatorio, mínimo 10 caracteres |
| `reference` | Opcional: una imagen de máximo 5 MB (tipo real validado) |
| `acceptedPolicy` | Debe ser `"true"`. El servidor guarda una copia de la política vigente junto con la cita |

- **Con abono:** la reserva queda `pending_payment` y `paymentUrl` es la dirección de la pasarela. Al terminar, la pasarela devuelve al cliente a `https://qpo.cl/pago.html?r={reference}`. El estado pasa a `awaiting` cuando Mercado Pago confirma el pago (sección 7), **no** porque el navegador vuelva: Qpo le pregunta a Mercado Pago o recibe el *webhook*. Con `MP_ACCESS_TOKEN` en `.env`, `paymentUrl` es la página de pago de Mercado Pago (ambiente de pruebas); sin esa variable es `/dev/pasarela.html?r={reference}` (pasarela simulada). Si Mercado Pago no responde al crear el pago, la reserva se anula al tiro (la hora queda libre) y la respuesta es `502 PAYMENT_UNAVAILABLE`.
- **Sin abono:** la reserva queda `awaiting` de inmediato y `paymentUrl` es `null`.
- Si la reserva sigue `pending_payment` 10 minutos después de creada, pasa a `expired` y la hora se libera.
- El monto del abono lo define el servidor con la política del profesional. **Nunca** se acepta un monto enviado por el cliente.

**Estado del pago** (`GET /api/public/bookings/:reference`), solo con datos que el cliente ya conoce:

```json
{
  "status": "approved",
  "reference": "QP-M2X9K-4F7A",
  "start": "2026-11-05T14:30:00Z",
  "businessName": "Estudio Luna",
  "slug": "estudio-luna",
  "depositAmount": 15000,
  "confirmHours": 24,
  "channel": "whatsapp"
}
```

| `status` | Cuándo | Qué muestra `pago.html` |
|---|---|---|
| `approved` | El pago se aprobó (la cita ya no está `pending_payment`) | "¡Pago recibido!", con el resumen y qué sigue |
| `pending` | La cita sigue `pending_payment` | "Estamos confirmando tu pago"; se revisa sola cada 5 segundos durante 1 minuto |
| `rejected` | La pasarela rechazó el pago (la cita pasó a `expired`) | "El pago no se completó", con el enlace para elegir otra hora |
| `expired` | Venció el tiempo para pagar | "Esta reserva ya no está activa" |

---

## 6. Enlaces únicos del cliente (sin sesión)

Cada mensaje al cliente (confirmación, recordatorios y reagendamiento) trae los botones **Asistiré**, **Reagendar** y **Cancelar**, cada uno con su propio enlace único: `cita.html?t={token}&accion={asistir|reagendar|cancelar}`. "Reagendar" no aparece si ya no quedan reagendamientos o pasó el límite para cambios. Al abrir el enlace, `cita.html` registra la asistencia sola (Asistiré), abre el calendario (Reagendar) o abre la confirmación (Cancelar), según docs/especificacion.md, sección 6.7.

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/links/:token` | — | `200` con el detalle (abajo) |
| `POST /api/links/:token/attend` | — | `200` con el detalle actualizado (`status: "attended"`) |
| `POST /api/links/:token/cancel` | — | `200` con el detalle actualizado (`status: "cancelled_client"`; el abono pasa a `lost`) |
| `GET /api/links/:token/slots` | — | `{ "days": [...] }` con el mismo formato de turnos de la sección 5, **dentro del plazo para reagendar** |
| `POST /api/links/:token/reschedule` | `date`, `time` | `200` con el detalle actualizado (sigue `confirmed`, con la nueva fecha) |

**Detalle para `cita.html`:**

```json
{
  "appointment": {
    "start": "2026-11-05T14:30:00Z",
    "status": "confirmed",
    "reschedulesLeft": 1,
    "reschedulesUsed": 0,
    "durationMinutes": 60,
    "changeDeadline": "2026-11-04T14:30:00Z"
  },
  "professional": {
    "businessName": "Estudio Luna",
    "service": "Tatuajes",
    "address": "Av. Providencia 1234, Santiago",
    "instructions": "Toca el timbre 5. Llega 10 minutos antes."
  },
  "depositAmount": 15000
}
```

- `depositAmount` es `null` si la cita no tiene abono.
- `durationMinutes` sale de `slotMinutes` y se usa para el evento de Google Calendar.
- `changeDeadline`: hasta cuándo se puede reagendar o cancelar a tiempo (`start` menos `cancelLimitHours`).

Errores:

| Caso | Respuesta |
|---|---|
| Token que no existe | `404 NOT_FOUND` |
| Enlace ya usado (cancelar o reagendar) | `410 LINK_USED` |
| Cita ya pasada o que ya no está activa | `410 LINK_EXPIRED` |
| Sin reagendamientos disponibles | `409 INVALID_STATE` |
| Reagendar después de `changeDeadline` | `409 LIMIT_PASSED` |
| Hora ya tomada al reagendar | `409 SLOT_TAKEN` |

Reglas del servidor:

- El token se guarda como **hash**, es difícil de adivinar (mínimo 32 bytes aleatorios) y vence en la fecha de la cita.
- **"Asistiré" no gasta el enlace:** después, el cliente todavía puede cancelar o reagendar. **Cancelar y reagendar sí lo gastan.**
- Cada mensaje nuevo (por ejemplo, el siguiente recordatorio) genera un token nuevo.
- **Reagendar:**
  - No hay nuevo pago y solo se permite antes de `changeDeadline`.
  - Se ofrecen horas hasta que venza el plazo (`rescheduleDays` contado desde la **fecha de la cita original**, aunque ya se haya reagendado antes), en los días de `months` **y** de `rescheduleOnlyMonths`.
  - El inicio depende de `rescheduleFrom` de la política que aceptó el cliente: `"any"`, desde mañana; `"before"`, desde `rescheduleBeforeDays` días antes de la cita original; `"after"`, desde el día siguiente a la cita original. Nunca antes de mañana ni dentro del límite para cancelar o reagendar. Las citas creadas antes de este ajuste se tratan como `"any"`.
  - Guarda la fecha original, suma `reschedulesUsed`, resta `reschedulesLeft`, deja el estado en `confirmed` y avisa al profesional.
- **Cancelar:**
  - El abono se pierde. La pantalla advierte de esto antes de confirmar.
  - Se puede cancelar después de `changeDeadline`, pero queda `lateCancellation: true` y la pantalla lo advierte antes.
- Respuestas de error genéricas: no revelar datos de la cita con un token inválido.

---

## 7. Pagos y notificaciones (sin pantallas propias)

| Ruta | Quién la llama | Qué hace |
|---|---|---|
| `POST /api/payments/webhook` | Mercado Pago | Avisa que cambió una *order*. Se exige la **firma** (`x-signature`, con `MP_WEBHOOK_SECRET`; sin esa clave el aviso se rechaza). Qpo no confía en el contenido del aviso: consulta la *order* en Mercado Pago y aplica el resultado una sola vez (idempotente). Solo funciona con una dirección pública HTTPS. |

**"Qpo pregunta":** como el webhook no llega a localhost, Qpo consulta la *order* en Mercado Pago cuando el cliente vuelve a `pago.html` (`GET /api/public/bookings/:reference`) y cada minuto, para los abonos pendientes de los últimos 2 días. Una *order* pagada es **aprobado**; una que termina `failed`, `canceled` o `expired` es **rechazado**. Un intento rechazado dentro de la *order* no cuenta como rechazo, porque el cliente puede reintentar con otra tarjeta en la misma página.

Según el resultado:

| Resultado | Qué hace el servidor |
|---|---|
| Aprobado | `pending_payment` → `awaiting`. Se guardan `paidAt` y `confirmDeadline`. |
| Rechazado | `pending_payment` → `expired`, y la hora se libera. `pago.html` lo muestra como "rechazado". |
| Pendiente | La cita sigue `pending_payment` hasta que llegue el resultado final o venza el plazo. |

Si el pago se aprueba cuando la hora ya fue tomada, o después de que la reserva pasó a `expired`, el abono se devuelve automáticamente.

Tareas programadas (`node-cron`, cada minuto, en `services/scheduler.js`). No se guardan en una tabla: cada tarea se calcula desde los datos, así nada se pierde si el servidor se reinicia y todas son idempotentes:

1. **Recordatorios:** uno por cada valor de `reminders`, con un enlace único nuevo (sección 6). Si el recordatorio llega después de `changeDeadline`, no ofrece "Reagendar".
2. **Confirmación vencida:** si el profesional no confirma antes de `confirmDeadline`, la reserva pasa a `rejected` y el abono se devuelve automáticamente.
3. **Abonos vencidos:** pasan a `expired` o `lost`, según corresponda.
4. **Mensaje de seguimiento:** `followup.delay` horas después de marcar la cita como realizada, una sola vez.
5. **Bloqueos y reservas sin pagar vencidos:** se liberan (`pending_payment` → `expired` a los 10 minutos).
6. **Citas por cerrar:** aviso al profesional si no cierra una cita 3 días después de su fecha.
7. **Avisos pendientes:** envía los correos y WhatsApp que quedaron `pending` (por ejemplo, si el servidor se reinició).
8. **Consultar pagos:** "Qpo pregunta" a Mercado Pago por los abonos pendientes.
9. **Devoluciones reales:** cuando un abono se marca como devuelto, la devolución se hace en Mercado Pago y se anota en `mp_refunded_at`. Si falla, se reintenta al minuto siguiente.

Todo aviso (confirmación, recordatorio, reagendamiento, cancelación, rechazo, devolución y seguimiento) se envía por el canal elegido por el cliente. **La confirmación se envía además por correo como respaldo.** Cada envío queda registrado en la tabla de notificaciones. El aviso se guarda primero como `pending` y se envía **después** de que termina la transacción (así nunca se avisa algo que no quedó guardado); queda `sent` con el id del proveedor, o `failed` con el motivo. Sin las claves del canal en `.env`, queda `simulated`. Por WhatsApp se envía texto: los botones van como enlaces al final del mensaje.

---

## 8. Frontend: `api.js` y la simulación

- `public/js/api.js` es la **única puerta** entre las pantallas y la API. Agrupa las rutas en `auth`, `policy`, `availability`, `appointments`, `booking` y `links`.
- Todos los errores llegan a las pantallas como `ApiError`, con `status`, `code`, `message` y `fields`. Si no hay conexión, `code` es `NETWORK`.
- `USE_MOCK = false`: las pantallas usan el servidor real. Con `true` usan `public/js/mock-api.js`, que imita este contrato y guarda los datos en el navegador; sirve para mostrar las pantallas sin servidor. Cuenta de prueba en ambos casos: `demo@qpo.cl` / `demo1234`.
- **Herramientas de desarrollo** (no existen con `NODE_ENV=production`):
  - `/dev/notificaciones.html`: los correos y WhatsApp que Qpo habría enviado, agrupados por cita, con el botón "Ejecutar tareas pendientes ahora".
  - `/dev/pasarela.html`: pasarela de pago simulada. Llama a `POST /api/dev/payments/:reference`, que hace lo mismo que hará el webhook de Mercado Pago.
  - Conectar Mercado Pago en "Mi cuenta" guarda una cuenta simulada.
  - `POST /api/dev/notifications/test` con `{ "channel": "whatsapp" }` envía un aviso de prueba por WhatsApp a `WHATSAPP_TEST_TO` (con `"email"`, al correo del profesional).

### Qué pantalla usa qué

| Pantalla | Rutas |
|---|---|
| `registro.html` | `POST /api/auth/register` |
| `login.html` | `POST /api/auth/login`, `POST /api/auth/forgot-password` |
| `restablecer.html` | `POST /api/auth/reset-password` |
| `panel.html`, `politica.html`, `disponibilidad.html` | `GET /api/auth/me` y `POST /api/auth/logout` (desde `session.js`) |
| `politica.html` | `GET` y `PUT /api/policy`, `POST` y `DELETE /api/policy/followup-image` |
| `disponibilidad.html` | `GET` y `PUT /api/availability` |
| `cuenta.html` | Las rutas de 4.6 |
| `panel.html` | `GET /api/policy`, `GET /api/appointments`, `GET /api/appointments/summary`, las seis acciones de 4.5 |
| `reservar.html` | `GET /api/public/:slug`, `GET .../slots`, `POST .../holds`, `POST .../appointments` |
| `pago.html` | `GET /api/public/bookings/:reference` |
| `cita.html` | Las rutas de `/api/links/:token` |

---

## 9. Seguridad (para todas las rutas)

- **Validar todo en el servidor.** Lo que valida el navegador es solo comodidad para el usuario.
- **Aislar a cada profesional:** cada consulta filtra por el profesional logueado, incluido el historial de asistencia.
- Consultas a PostgreSQL **siempre con parámetros** (nunca armar SQL con texto del usuario).
- **Limitar intentos** en login, recuperación de contraseña y rutas públicas.
- **Protección CSRF** o cabeceras equivalentes en las rutas que modifican datos con sesión.
- No guardar datos de tarjeta ni información sensible. Las claves de la pasarela, de WhatsApp y del correo van solo en `.env`.
- El RUT es un dato personal: solo lo ve el profesional dueño de la cita, y el cliente puede pedir verlo o eliminarlo (Ley 21.719).
- Las imágenes subidas se guardan fuera de `public/` y se sirven con control de acceso.
- En el frontend, los datos que vienen de la API se escriben siempre con `textContent` (nunca con `innerHTML`), y los enlaces se revisan antes de usarlos (`safeUrl`).

---

## 10. Decisiones

### Resueltas

1. **Rechazar o cancelar siempre devuelve el abono.** Rechazar deja la cita en `rejected`; cancelar, en `cancelled_pro`.
2. **Reagendar no es un estado:** la cita sigue `confirmed`, con `reschedulesUsed` y la etiqueta "Reagendada".
3. **Una sola duración de turno** por profesional (`slotMinutes`).
4. **Bloqueo de la hora:** 10 minutos, con cuenta regresiva visible.
5. **Duración en Google Calendar:** sale de `slotMinutes` (`durationMinutes` en el detalle del enlace).
6. **Después de "Asistiré"**, el cliente todavía puede cancelar o reagendar.
7. **Anticipación mínima de reserva:** `confirmHours + 2` horas (`minLeadHours`).
8. **Identificación del cliente:** por RUT, o por WhatsApp si marca "No tengo RUT chileno".
9. **Límite para cancelar o reagendar:** `cancelLimitHours` en la política. Pasado el límite no se reagenda, y cancelar queda como tardía.
10. **Meses solo para reagendar:** `rescheduleOnlyMonths` en la disponibilidad.
11. **Rubro o servicio:** se pide en el registro (`service`).
12. **Pantallas:** restablecer contraseña (`restablecer.html`) y retorno del pago (`pago.html`).
13. **Mi cuenta:** el profesional edita el nombre del negocio, el rubro, el correo y la contraseña, y conecta Mercado Pago por OAuth. El enlace (`slug`) no se puede cambiar.
14. **Sesiones** guardadas en PostgreSQL (tabla `sessions`), con un *store* propio (`db/session-store.js`).
15. **Tareas automáticas** (`services/scheduler.js`, cada minuto): se **calculan desde los datos** (fechas de las citas y avisos ya enviados) en vez de guardarse en una tabla. Ninguna se pierde al reiniciar, los recordatorios se recalculan al reagendar y nada se envía dos veces gracias a `notifications.idempotency_key`.
16. **Recordatorios:** si varios ya vencieron (por ejemplo, la cita se confirmó tarde), se envía solo el más cercano. Se omite si la confirmación o el reagendamiento llegaron después.
17. **Imágenes** en `uploads/`: la de seguimiento se sirve en `/api/files/followup/:nombre` (nombre aleatorio, va en el mensaje al cliente); la de referencia, en `/api/appointments/:id/reference-image`, solo para el profesional dueño de la cita.
18. **Avisos simulados:** cada aviso se guarda en `notifications` (con asunto, texto y botones). El envío real solo cambiará `services/notifications.js`.

### Pendientes

1. **Pasarela de pago:** elegir entre Flow y Mercado Pago, y definir si cada profesional conecta su propia cuenta o el dinero pasa por una cuenta de la plataforma. Define devoluciones, comisiones y responsabilidad legal.
2. **WhatsApp:** plantillas de mensajes a aprobar por Meta (confirmación, recordatorios con y sin "Reagendar", seguimiento).
3. **Solicitud de datos personales:** cómo pide el cliente ver o eliminar sus datos (hoy la política dice que se lo pida al profesional).
4. **Varios servicios con distinta duración:** mejora futura, fuera del MVP.
5. **Abonos vencidos** (sección 7, tarea 3): con el reagendamiento actual el cliente elige la nueva hora en el momento, así que el abono no queda "esperando". Definir si hace falta.
