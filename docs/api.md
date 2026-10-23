# Qupo · Contrato de la API

Este documento describe qué datos intercambian el frontend (Cinthya) y el backend. Es la referencia para construir las rutas de `routes/` y para conectar después las pantallas con `public/js/api.js`.

Si algo cambia, se actualiza aquí **antes** de tocar el código, por Pull Request, para que los dos lo vean.

---

## 1. Convenciones

| Tema | Regla |
|---|---|
| Formato | JSON (`Content-Type: application/json`). Solo los envíos con imagen usan `multipart/form-data`. |
| Prefijo | Todas las rutas empiezan con `/api`. |
| Nombres de campos | En inglés y en `camelCase`. Los textos que ve el usuario están en español. |
| Dinero | Número entero en pesos chilenos (CLP). Ejemplo: `15000`. Nunca decimales. |
| Fechas y horas de una **cita** | ISO 8601 en UTC. Ejemplo: `"2026-11-05T14:30:00Z"` (son las 11:30 en Chile). Se guarda en UTC y el frontend la muestra en `America/Santiago`. |
| Horarios de **disponibilidad** | Texto `"HH:MM"` en hora local de Chile. Ejemplo: `"10:00"`. Son horas "de reloj" del profesional, no instantes. |
| Fecha de un día | `"2026-11-05"` (año-mes-día). |
| Mes | `"2026-11"`. |
| WhatsApp | Siempre normalizado: `+56` + 9 dígitos. Ejemplo: `"+56912345678"`. |
| Día de la semana | Número del 1 al 7: **1 = lunes … 7 = domingo**. |
| Identificadores | Números enteros (`id`), salvo los tokens de enlaces únicos (texto aleatorio). |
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

`fields` es opcional y trae un mensaje por campo, con el mismo nombre que usa el formulario. El frontend lo muestra bajo cada campo.

| Código HTTP | Cuándo | `code` |
|---|---|---|
| 400 | Datos inválidos | `VALIDATION` |
| 401 | Sin sesión o credenciales incorrectas | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| 403 | Intenta tocar algo que no es suyo | `FORBIDDEN` |
| 404 | No existe | `NOT_FOUND` |
| 409 | Conflicto | `EMAIL_TAKEN`, `SLUG_TAKEN`, `SLOT_TAKEN`, `INVALID_STATE` |
| 410 | Enlace ya usado o vencido | `LINK_USED`, `LINK_EXPIRED` |
| 429 | Demasiados intentos | `RATE_LIMITED` |

---

## 2. Objetos compartidos

### Cita (`appointment`)

```json
{
  "id": 12,
  "start": "2026-11-05T14:30:00Z",
  "status": "awaiting",
  "customer": {
    "fullName": "Ana Pérez",
    "whatsapp": "+56912345678",
    "email": "ana.perez@correo.cl",
    "instagram": "@anaperez",
    "channel": "whatsapp"
  },
  "detail": "Tatuaje de mariposa en color negro, en el antebrazo, de 5 centímetros.",
  "referenceUrl": null,
  "paidAt": "2026-11-03T12:10:00Z",
  "confirmDeadline": "2026-11-04T12:10:00Z",
  "reschedulesLeft": 1,
  "deposit": {
    "amount": 15000,
    "status": "active",
    "refundedAt": null,
    "refundReason": ""
  },
  "history": { "total": 4, "noShows": 1, "cancellations": 1 }
}
```

- `instagram` es opcional (cadena vacía si no lo escribió).
- `channel`: `"whatsapp"` o `"email"`.
- `referenceUrl`: dirección de la imagen de referencia, o `null`. La imagen **no** debe quedar en una carpeta pública sin control: solo el profesional dueño de la cita puede verla.
- `history`: lo calcula el servidor, contando las citas de ese profesional con ese número de WhatsApp. `cancellations` cuenta solo las cancelaciones hechas por el cliente.

### Estados de la cita (`status`)

| Valor | Significado |
|---|---|
| `pending_payment` | Eligió hora, pero aún no paga. La hora está bloqueada unos minutos. |
| `awaiting` | Pagó y espera que el profesional confirme. |
| `confirmed` | El profesional confirmó. |
| `attended` | El cliente confirmó asistencia desde el recordatorio. |
| `rescheduled` | El cliente reagendó (sigue siendo una cita abierta). |
| `done` | Realizada. |
| `no_show` | No asistió. |
| `cancelled_client` | Cancelada por el cliente. |
| `cancelled_pro` | Cancelada o rechazada por el profesional. |

### Estados del abono (`deposit.status`)

| Valor | Significado |
|---|---|
| `active` | Vigente. |
| `used` | Usado (la cita fue realizada). |
| `expired` | Venció sin usarse. |
| `lost` | Perdido (no asistió, canceló definitivamente o lo dejó vencer). |
| `refunded` | Devuelto. |

### Política (`policy`)

```json
{
  "deposit": 15000,
  "depositDays": 14,
  "reschedules": 1,
  "confirmHours": 24,
  "reminderHours": 24,
  "address": "Av. Providencia 1234, oficina 5, Santiago",
  "instructions": "Toca el timbre 5. Llega 10 minutos antes.",
  "formGuide": "Ej.: Tatuaje de mariposa en color negro, en el antebrazo, de 5 cm.",
  "followupEnabled": true,
  "followupText": "¡Gracias por venir! ...",
  "followupDelay": 24,
  "reviewUrl": "https://g.page/estudio-luna",
  "followupRebook": true,
  "followupImageUrl": null
}
```

| Campo | Regla |
|---|---|
| `deposit` | Obligatorio, entero entre 1.000 y 500.000. |
| `depositDays` | Obligatorio: 7, 14 o 30. |
| `reschedules` | Obligatorio, entero de 0 a 3. |
| `confirmHours` | Obligatorio, entero de 1 a 24. **Nunca más de 24.** |
| `reminderHours` | Obligatorio: 2, 6, 12, 24 o 48 (horas antes de la cita). |
| `address` | Obligatorio, mínimo 5 caracteres. |
| `instructions`, `formGuide` | Opcionales. |
| `followupEnabled` | Booleano. Si es `true`, `followupText` (mínimo 10 caracteres) y `followupDelay` son obligatorios. |
| `followupDelay` | 2, 6, 24 o 48 (horas después de la cita). |
| `reviewUrl` | Opcional. Si viene, debe ser una URL `https`. |
| `followupRebook` | Booleano: incluir el enlace para reservar de nuevo. |
| `followupImageUrl` | Se gestiona con su propia ruta (ver 4.3). |

---

## 3. Autenticación del profesional

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /api/auth/register` | `businessName`, `email`, `password`, `slug` | `201` con `{ "professional": { "id", "businessName", "email", "slug" } }` y sesión iniciada |
| `POST /api/auth/login` | `email`, `password` | `200` con `{ "professional": {...} }` y sesión iniciada |
| `POST /api/auth/logout` | — | `204` |
| `GET /api/auth/me` | — | `200` con `{ "professional": {...}, "hasPolicy": true, "published": true }` |
| `POST /api/auth/forgot-password` | `email` | **Siempre** `200` con `{ "ok": true }`, exista o no el correo |
| `POST /api/auth/reset-password` | `token`, `password` | `200` con `{ "ok": true }` (pantalla pendiente de diseñar) |

Reglas del servidor:

- **Contraseña:** mínimo 8 caracteres, con letras y números. Se guarda con `bcrypt` (nunca en texto plano).
- **Correo:** formato válido y único (`409 EMAIL_TAKEN`).
- **`slug`:** entre 3 y 40 caracteres, solo minúsculas, números y guiones, único (`409 SLUG_TAKEN`). Debe rechazar las **palabras reservadas** que chocan con rutas del sitio: `api`, `admin`, `qupo`, `profesional`, `css`, `js`, `img`, `cita`, `reservar`, `index`, `design-system`.
- **Login:** un solo mensaje para error de correo o de contraseña (`INVALID_CREDENTIALS`), para no revelar qué correos existen.
- **Límite de intentos** en `login` y `forgot-password` (`429`).
- El token de recuperación se guarda como hash, vence (por ejemplo, en 1 hora) y se usa una sola vez.

---

## 4. Zona del profesional (requiere sesión)

Todas estas rutas responden `401` sin sesión y solo operan sobre datos del profesional logueado.

### 4.1 Política

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/policy` | — | `200` con `{ "policy": {...} }`, o `404` si aún no la define |
| `PUT /api/policy` | La política completa (ver sección 2) | `200` con `{ "policy": {...}, "published": true, "publicUrl": "https://qupo.cl/estudio-luna" }` |

- **Sin política guardada no se puede publicar el enlace de reservas.** El primer `PUT` válido lo publica.
- Cambiar la política **no afecta** a las reservas ya pagadas: cada abono guarda una copia de la política vigente al momento de pagar.

### 4.2 Disponibilidad

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/availability` | — | `200` con la disponibilidad |
| `PUT /api/availability` | La disponibilidad completa | `200` con la disponibilidad guardada |

```json
{
  "slotMinutes": 60,
  "days": [
    { "dayOfWeek": 1, "isOpen": true,  "startTime": "10:00", "endTime": "18:00" },
    { "dayOfWeek": 2, "isOpen": true,  "startTime": "10:00", "endTime": "18:00" },
    { "dayOfWeek": 7, "isOpen": false, "startTime": "10:00", "endTime": "14:00" }
  ]
}
```

- `slotMinutes`: 30, 45, 60, 90, 120, 180 o 240.
- Siempre vienen los 7 días. Si `isOpen` es `true`: `startTime` y `endTime` son obligatorios, el término es posterior al inicio y cabe al menos un turno.
- Debe haber **al menos un día abierto**.
- **Los turnos no se guardan:** se generan al consultar. Parten en `startTime` y avanzan de a `slotMinutes` sin pasarse de `endTime`. Se descartan los ya reservados o bloqueados durante un pago.
- Cambiar la disponibilidad **no modifica** citas ya agendadas.

### 4.3 Imagen del mensaje de seguimiento

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /api/policy/followup-image` | `multipart/form-data` con el campo `image` | `200` con `{ "followupImageUrl": "..." }` |
| `DELETE /api/policy/followup-image` | — | `204` |

Máximo 2 MB. Validar el **tipo real** del archivo (no solo la extensión) y aceptar solo imágenes.

### 4.4 Citas del panel

| Método y ruta | Qué devuelve |
|---|---|
| `GET /api/appointments?month=2026-11` | `{ "appointments": [ ... ] }` con las citas de ese mes |
| `GET /api/appointments?filter=pending` | Las citas `awaiting` y las "por cerrar" de **cualquier mes** |
| `GET /api/appointments/summary?month=2026-11` | El resumen mensual (abajo) |

"Por cerrar" significa: estado `confirmed`, `attended` o `rescheduled` y fecha de inicio ya pasada.

```json
{
  "month": "2026-11",
  "done": 5,
  "noShow": 1,
  "cancelled": 2,
  "depositsCollected": 150000,
  "depositsLost": 15000,
  "depositsRefunded": 30000
}
```

`depositsCollected` es el total de abonos pagados por las citas del mes (incluye los perdidos y devueltos, que se informan aparte).

### 4.5 Acciones sobre una cita

Todas devuelven `200` con `{ "appointment": {...} }` actualizada.

| Ruta | Cuerpo | Estado antes → después | Abono |
|---|---|---|---|
| `POST /api/appointments/:id/confirm` | — | `awaiting` → `confirmed` | sigue `active` |
| `POST /api/appointments/:id/reject` | `reason` | `awaiting` → `cancelled_pro` | `refunded` |
| `POST /api/appointments/:id/cancel` | `reason` | `confirmed`, `attended` o `rescheduled` (futura) → `cancelled_pro` | `refunded` |
| `POST /api/appointments/:id/complete` | — | `confirmed`, `attended` o `rescheduled` (**ya pasada**) → `done` | `used` |
| `POST /api/appointments/:id/no-show` | — | `confirmed`, `attended` o `rescheduled` (**ya pasada**) → `no_show` | `lost` |
| `POST /api/appointments/:id/refund` | `reason` | `no_show` o `cancelled_client` con abono `lost` | `refunded` |

Reglas del servidor:

- Una transición fuera de la tabla responde `409 INVALID_STATE`.
- **`complete` y `no-show` solo valen si la fecha de la cita ya pasó.**
- `reason` es obligatorio (mínimo 3 caracteres) en `reject`, `cancel` y `refund`. Se guarda con la fecha.
- Las acciones son **idempotentes**: repetirlas no debe duplicar efectos (por ejemplo, el mensaje de seguimiento se programa **una sola vez** por cita).
- `complete` programa el mensaje de seguimiento (si está activado) con el plazo de la política. `no-show` nunca lo envía.
- Un profesional solo puede actuar sobre sus propias citas (`403` o `404` si no es suya).

---

## 5. Página pública de reservas (sin sesión)

La dirección pública es `https://qupo.cl/{slug}`. El servidor entrega `reservar.html` para ese `slug` y la página pide sus datos a estas rutas.

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/public/:slug` | — | Datos públicos del profesional (abajo). `404` si no existe o no está publicado |
| `GET /api/public/:slug/slots?month=2026-11` | — | Turnos del mes (abajo) |
| `POST /api/public/:slug/holds` | `date`, `time` | `201` con `{ "holdId": "...", "expiresAt": "..." }` |
| `POST /api/public/:slug/appointments` | Datos del cliente (abajo) | `201` con `{ "appointmentId": 12, "paymentUrl": "https://..." }` |

**Datos públicos del profesional** (nada de correo, contraseña ni datos internos):

```json
{
  "businessName": "Estudio Luna",
  "slotMinutes": 60,
  "policy": {
    "deposit": 15000,
    "depositDays": 14,
    "reschedules": 1,
    "confirmHours": 24,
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

- Los días cerrados, los pasados y el día de hoy llevan `slots: []`.
- Un turno está `available: false` si ya hay una cita o un bloqueo vigente.

**Bloqueo de la hora (`holds`):** al elegir una hora, la hora se bloquea unos minutos (sugerido: 10) mientras el cliente completa los datos y paga. Si no completa el pago, el bloqueo se libera solo. Una restricción **única en la base de datos** debe impedir que dos personas reserven la misma hora, aunque lo intenten a la vez (`409 SLOT_TAKEN`).

**Crear la reserva** (`multipart/form-data`, porque puede incluir una imagen):

| Campo | Regla |
|---|---|
| `holdId` | Obligatorio, un bloqueo vigente de ese profesional |
| `fullName` | Mínimo 3 caracteres |
| `whatsapp` | Se normaliza a `+56XXXXXXXXX` y se valida (`9` más 8 dígitos) |
| `email` | Formato válido |
| `instagram` | Opcional |
| `channel` | `"whatsapp"` o `"email"` |
| `detail` | Obligatorio, mínimo 10 caracteres |
| `reference` | Opcional: una imagen (sugerido: máximo 5 MB, tipo real validado) |
| `acceptedPolicy` | Debe ser `true`. El servidor guarda la política vigente junto con el abono |

- La reserva queda `pending_payment`. El estado pasa a `awaiting` cuando la pasarela confirma el pago por el *webhook* (ver sección 7), **no** cuando el navegador vuelve de la pasarela.
- El monto del abono lo define el servidor con la política del profesional. **Nunca** se acepta un monto enviado por el cliente.

---

## 6. Enlaces únicos del cliente (sin sesión)

Cada recordatorio lleva un enlace con un token aleatorio: `https://qupo.cl/cita.html?t={token}`. La página `cita.html` ofrece las tres opciones (Asistiré, Cancelar, Reagendar). **El enlace sirve para una sola acción.**

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/links/:token` | — | `200` con el detalle (abajo), o `410` (`LINK_USED` / `LINK_EXPIRED`) |
| `POST /api/links/:token/attend` | — | `200` con la cita actualizada |
| `POST /api/links/:token/cancel` | — | `200` con la cita actualizada (el abono pasa a `lost`) |
| `GET /api/links/:token/slots` | — | Turnos libres **dentro de la vigencia del abono** |
| `POST /api/links/:token/reschedule` | `date`, `time` | `200` con la cita actualizada (queda `rescheduled`) |

**Detalle para `cita.html`:**

```json
{
  "appointment": {
    "start": "2026-11-05T14:30:00Z",
    "status": "confirmed",
    "reschedulesLeft": 1,
    "durationMinutes": 90
  },
  "professional": {
    "businessName": "Estudio Luna",
    "service": "Tatuaje",
    "address": "Av. Providencia 1234, Santiago"
  },
  "depositAmount": 15000
}
```

Reglas del servidor:

- El token se guarda como **hash**, es difícil de adivinar (mínimo 32 bytes aleatorios), vence y se marca como usado al ejecutar la acción.
- **Reagendar:** no hay nuevo pago. Solo se ofrecen horas desde mañana hasta que venza el abono (los `depositDays` se cuentan desde la **fecha de la cita original**). Descuenta un reagendamiento, avisa al profesional y, si no quedan reagendamientos, responde `409 INVALID_STATE`.
- **Cancelar:** el abono se pierde. La pantalla ya advierte de esto antes de confirmar.
- Cada recordatorio posterior genera un token nuevo.
- Respuestas de error genéricas: no revelar datos de la cita con un token inválido.

---

## 7. Pagos y notificaciones (sin pantallas propias)

| Ruta | Quién la llama | Qué hace |
|---|---|---|
| `POST /api/payments/webhook` | La pasarela de pago | Confirma el pago: `pending_payment` → `awaiting`. Se valida la **firma** de la pasarela y se ignora si ya se procesó (idempotente). |

Tareas programadas (`node-cron`, en `services/scheduler.js`):

1. **Recordatorios:** según `reminderHours`, con los enlaces únicos de la sección 6.
2. **Confirmación vencida:** si el profesional no confirma dentro de `confirmHours`, se cancela la reserva y el abono se devuelve automáticamente.
3. **Abonos vencidos:** pasan a `expired` o `lost` según corresponda.
4. **Mensaje de seguimiento:** `followupDelay` horas después de marcar la cita como realizada, una sola vez.
5. **Bloqueos de hora vencidos:** se liberan.

Todo aviso (confirmación, recordatorio, reagendamiento, cancelación, devolución y seguimiento) se envía por el canal elegido por el cliente. **La confirmación se envía además por correo como respaldo.** Cada envío queda registrado en la tabla de notificaciones.

---

## 8. Qué pantalla usa qué

| Pantalla | Rutas |
|---|---|
| `registro.html` | `POST /api/auth/register` |
| `login.html` | `POST /api/auth/login`, `POST /api/auth/forgot-password` |
| `politica.html` | `GET` y `PUT /api/policy`, `POST` y `DELETE /api/policy/followup-image` |
| `disponibilidad.html` | `GET` y `PUT /api/availability` |
| `panel.html` | `GET /api/appointments`, `GET /api/appointments/summary`, las seis acciones de 4.5 |
| `reservar.html` | `GET /api/public/:slug`, `GET .../slots`, `POST .../holds`, `POST .../appointments` |
| `cita.html` | Las rutas de `/api/links/:token` |

---

## 9. Seguridad (para todas las rutas)

- **Validar todo en el servidor.** Lo que valida el navegador es solo comodidad para el usuario.
- **Aislar a cada profesional:** cada consulta filtra por el profesional logueado, incluido el historial de asistencia.
- Consultas a PostgreSQL **siempre con parámetros** (nunca armar SQL con texto del usuario).
- **Limitar intentos** en login, recuperación de contraseña y rutas públicas.
- **Protección CSRF** o cabeceras equivalentes en las rutas que modifican datos con sesión.
- No guardar datos de tarjeta ni información sensible. Las claves de la pasarela, de WhatsApp y del correo van solo en `.env`.
- Las imágenes subidas se guardan fuera de `public/` y se sirven con control de acceso.

---

## 10. Decisiones abiertas (a definir entre los dos)

1. **¿Rechazar o cancelar siempre devuelve el abono?** El documento original solo lo exige cuando el profesional no confirma a tiempo y lo deja opcional en otros casos. Hoy el contrato lo devuelve siempre en `reject` y `cancel`.
2. **"Cancelación sin aviso".** El sistema no mide el aviso. Hoy se cuentan todas las cancelaciones del cliente. Si quieren "sin aviso" de verdad, hay que definir un plazo (por ejemplo, menos de 24 horas antes de la cita).
3. **Rubro o servicio del profesional** (`service` en `GET /api/links/:token`). `registro.html` todavía no lo pide: hay que agregarlo al registro o quitarlo de `cita.html` y `reservar.html`.
4. **Pantalla de retorno de la pasarela** (pago exitoso o rechazado) y pantalla de **restablecer contraseña**: pendientes de diseñar en el frontend.
5. **Duración de cada cita en `cita.html`:** hoy usa 90 minutos fijos para Google Calendar. Debe salir de `slotMinutes`.
6. **Bloqueo de la hora:** cuántos minutos dura (sugerido: 10).
