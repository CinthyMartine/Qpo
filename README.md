# Qpo

Sistema de agendamiento con abono, recordatorios automáticos y seguimiento posterior a la cita para emprendedores que venden por Instagram y WhatsApp.

Proyecto de especialidad · Técnico en Programación y Análisis de Sistemas · AIEP.

## Documentación

- [Especificación del proyecto](docs/especificacion.md): problema, solución, reglas de negocio, estados y requerimientos.
- [Contrato de la API](docs/api.md): rutas, datos que reciben y respuestas.
- [Modelo de la base de datos](docs/base-de-datos.md): tablas, relaciones y restricciones.

## Tecnologías

HTML, CSS y JavaScript (sin frameworks) · Node.js con Express · PostgreSQL · Nodemailer con Gmail · Mercado Pago (ambiente de pruebas) · WhatsApp Cloud API de Meta (número de prueba) · node-cron.

## Cómo ejecutar el proyecto

Requisitos: Node.js 20 o superior y PostgreSQL 14 o superior.

1. Instalar las dependencias:
   ```bash
   npm install
   ```
2. Copiar `.env.example` a `.env` y completar `DATABASE_URL` (con la contraseña de PostgreSQL) y `SESSION_SECRET` (un texto largo y aleatorio):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Crear la base de datos y cargar el esquema y los datos de prueba:
   ```bash
   createdb -U postgres qupo
   psql -U postgres -d qupo -f db/schema.sql
   psql -U postgres -d qupo -f db/seed.sql
   ```
4. Iniciar el servidor:
   ```bash
   npm run dev
   ```
5. Abrir:
   - `http://localhost:3000`: la página de inicio.
   - `http://localhost:3000/profesional/login.html`: el área del profesional (cuenta de prueba `demo@qpo.cl` / `demo1234`).
   - `http://localhost:3000/estudio-ejemplo`: la página de reservas de la cuenta de prueba.
   - `http://localhost:3000/dev/notificaciones.html`: los avisos que Qpo habría enviado.

Para volver a los datos de prueba, ejecutar de nuevo `schema.sql` y `seed.sql` (borran todo).

## Modos real y simulado

Qpo funciona sin ninguna clave externa: si faltan las variables de un servicio en el `.env`, ese servicio se **simula** (los avisos se guardan en la tabla `notifications` y se ven en `/dev/notificaciones.html`; los pagos usan `/dev/pasarela.html`). Con las variables completas, el servicio funciona de verdad. Cada uno es independiente: puede haber correo real y WhatsApp simulado, por ejemplo.

| Servicio | Variables del `.env` | Si faltan | Archivos |
| --- | --- | --- | --- |
| Correo (Gmail) | `MAIL_USER`, `MAIL_PASSWORD`, `MAIL_FROM_NAME` | Se simula | `services/notifications.js` |
| Pagos (Mercado Pago) | `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` | Pasarela simulada | `services/mercadopago.js`, `services/payments.js`, `routes/payments.js` |
| WhatsApp (Meta) | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEST_TO` | Se simula | `services/whatsapp.js` |

- **Gmail:** requiere verificación en dos pasos y una *contraseña de aplicación* (no la contraseña normal).
- **Mercado Pago:** usar el *Access Token* de prueba. En localhost el webhook no llega (exige HTTPS público), por eso Qpo **pregunta** a Mercado Pago cómo quedó el pago cuando el cliente vuelve a `pago.html` y cada minuto. Tarjetas de prueba: titular `APRO` (aprobado) u `OTHE` (rechazado).
- **WhatsApp:** número de prueba de Meta. Solo envía a números agregados como destinatarios (máximo 5) y, como se envía texto libre, el destinatario debe haberle escrito al número de prueba en las últimas 24 horas. El token temporal vence cada 24 horas.
- Cada aviso queda en la tabla `notifications` con su estado: `simulated`, `pending`, `sent` o `failed` (con el motivo). Si un servicio falla, la reserva sigue normalmente.
- El archivo `.env` nunca se sube a GitHub; solo `.env.example`, sin claves.

Aviso de prueba por WhatsApp (con el servidor corriendo):

```bash
curl -X POST http://localhost:3000/api/dev/notifications/test \
  -H "Content-Type: application/json" -d '{"channel":"whatsapp"}'
```

## Eliminar los datos de un cliente (Ley 21.719)

El cliente lo pide escribiendo a privacidad.qpo@gmail.com con su RUT o WhatsApp. El equipo de Qpo ejecuta:

```bash
npm run eliminar-datos -- 12.345.678-5     # o el WhatsApp: +56912345678
```

El comando muestra las citas del cliente y pide escribir `SI` para confirmar. Borra nombre, RUT, WhatsApp, correo, Instagram, detalle, imagen y el texto de sus avisos en todas sus citas; en el panel quedan como "Cliente eliminado". Si el cliente tiene una cita vigente o sin cerrar, no borra nada.

Si tu base de datos se creó antes de este cambio, actualízala una vez (no borra datos):

```bash
psql -U postgres -d qupo -f db/eliminar-datos.sql
```

## Pruebas automáticas

```bash
npm test
```

## Equipo

Paula Andrade · Gerardo Crisóstomo · Cinthya Martínez