# Qpo · Especificación del proyecto

Última actualización: 13 de noviembre de 2026.

*Sistema de agendamiento con abono, recordatorios automáticos y seguimiento posterior a la cita para emprendedores que venden por Instagram y WhatsApp.*

## 1. Resumen

Qpo es una aplicación web para profesionales y emprendedores que cotizan y coordinan por Instagram y WhatsApp. El cliente elige una hora en un calendario, paga un abono (si el profesional lo exige) y el profesional confirma. El sistema avisa por correo y WhatsApp que la hora fue confirmada y permite agregar la cita a Google Calendar.

Cuando la cita está cerca, envía un recordatorio por WhatsApp y correo, y el cliente puede confirmar asistencia, cancelar o reagendar desde el mismo mensaje. Cada profesional define sus propias reglas de abono, plazos y reagendamiento.

Además, el sistema envía un mensaje de seguimiento después de la cita y mantiene un historial interno de asistencia por cliente. No solo agenda: ayuda a prevenir inasistencias.

## 2. Problema

Muchos emprendedores (tatuadores, peluqueras, barberos, dentistas) cotizan y coordinan por Instagram y WhatsApp, y agendan a mano. Envían horas desde un texto guardado en notas, piden comprobantes de transferencia, anotan las citas en un calendario y después buscan en la conversación qué quería el cliente. Esto implica:

- Muchos pasos manuales por cada reserva.
- Riesgo de ofrecer horas ya ocupadas.
- Información dispersa en mensajes.
- Ausencia de recordatorios, que se traduce en inasistencias.
- Ninguna forma de saber qué clientes han faltado antes, ni de mantener el contacto después de la cita.

### Caso real: proceso actual de una tatuadora (9 pasos manuales)

Este proceso es la línea base contra la que se medirán los resultados (sección 12).

1. *(Pendiente: completar)*
2. *(Pendiente: completar)*
3. *(Pendiente: completar)*
4. *(Pendiente: completar)*
5. *(Pendiente: completar)*
6. *(Pendiente: completar)*
7. *(Pendiente: completar)*
8. *(Pendiente: completar)*
9. *(Pendiente: completar)*

Junto con los pasos, registrar cuántas inasistencias tiene hoy la tatuadora por mes, para comparar después.

## 3. Usuarios

- **Profesional o emprendedor:** administra su agenda, su política y sus reservas desde un panel con cuenta propia.
- **Cliente:** reserva mediante un enlace, sin crear cuenta.

## 4. Solución

La cotización y el acuerdo de precio siguen en Instagram o WhatsApp, porque cada trabajo vale distinto y el cliente debe aceptarlo. La app se encarga de lo que viene después: complementa a Instagram y WhatsApp, no los reemplaza.

### Flujo principal

1. El profesional acuerda el trabajo por Instagram o WhatsApp y envía su enlace de reservas.
2. El cliente ve el calendario con las horas libres. Todos los turnos del profesional duran lo mismo. Solo se muestran horas que respetan la anticipación mínima de reserva.
3. Elige una hora. La hora queda bloqueada 10 minutos mientras completa la reserva, con una cuenta regresiva visible. Si el tiempo se acaba, la hora se libera y puede elegir otra.
4. Completa el formulario: nombre, RUT, usuario de Instagram, WhatsApp, correo y un campo de texto libre con el detalle del servicio. El profesional define el texto guía (por ejemplo, para un tatuaje: descripción, zona, tamaño e imagen de referencia; para una peluquería: servicio, estilo, tintura). Puede adjuntar una imagen opcional.
5. Lee y acepta la política del profesional, que incluye el registro de su asistencia y, si hay abono, que este se descuenta del precio total acordado.
6. Si el profesional exige abono, ve el monto (no editable) y lo paga en la pasarela. Al terminar, la pasarela lo devuelve a Qpo, que muestra si el pago fue aprobado, rechazado o sigue pendiente, junto con un código de reserva. Si no hay abono, este paso se omite.
7. La reserva queda en espera de confirmación.
8. El profesional confirma o rechaza desde su panel. Si rechaza, o si no confirma dentro de su plazo, la reserva se anula y el abono se devuelve automáticamente.
9. Al confirmarse, el cliente recibe la confirmación por WhatsApp y correo, con un botón "Agregar a Google Calendar".
10. Antes de la cita recibe un recordatorio con tres opciones: Asistiré, Cancelar y Reagendar.
11. Después de la cita, el profesional la marca como "Realizada" o "No asistió". Si fue realizada, el cliente recibe un mensaje de seguimiento (cuidados, reseña, volver a reservar).

## 5. Valor agregado del proyecto

Además del flujo de reserva con abono, el proyecto incorpora dos funcionalidades que lo diferencian de una agenda convencional. Ambas reutilizan la misma base técnica (bloqueo temporal de horas, enlaces de un solo uso, notificaciones y tareas programadas), por lo que no aumentan de forma significativa la complejidad.

### 5.1 Mensaje de seguimiento posterior a la cita

Mantiene el contacto con el cliente después del servicio y favorece que vuelva a reservar.

**Cómo funciona:**

1. El profesional marca la cita como "Realizada" desde su panel.
2. El sistema programa el mensaje según el plazo que el profesional eligió (por ejemplo, 2 o 24 horas después).
3. El cliente lo recibe por WhatsApp y correo.

**Configuración del profesional (dentro de su política):**

- Activar o desactivar el mensaje.
- Texto editable, con una plantilla de ejemplo (cuidados posteriores, agradecimiento, etc.).
- Enlace de reseña externo (por ejemplo, Google Maps o Instagram).
- Opción de incluir el enlace para reservar nuevamente.

**Reglas:**

- Solo se envía si la cita quedó como "Realizada"; nunca en "No asistió" ni en citas canceladas.
- Se envía una sola vez por cita.
- Queda registrado en el log de notificaciones.

### 5.2 Historial interno de asistencia por cliente

Ayuda al profesional a tomar decisiones informadas sobre clientes que han faltado antes.

**Cómo funciona:**

1. El profesional marca "No asistió" cuando corresponde.
2. En el panel, cada reserva muestra una etiqueta con el historial de ese cliente con ese profesional. Por ejemplo: "4 citas · 1 inasistencia · 1 cancelación tardía".

**Definiciones de la etiqueta:**

- **Citas:** reservas confirmadas de ese cliente con ese profesional.
- **Inasistencia:** cita marcada como "No asistió".
- **Cancelación tardía:** cita cancelada por el cliente después del límite de cancelación definido en la política.

**Reglas:**

- El cliente se identifica por su RUT, que se pide en el formulario de reserva, se valida con su dígito verificador y se guarda normalizado (formato 12345678-5).
- Clientes sin RUT (extranjeros): se identifican por su número de WhatsApp normalizado en formato internacional.
- El historial se obtiene como un conteo de citas por profesional e identificador del cliente, sin una tabla adicional.
- Es solo informativo: no cambia el abono ni bloquea reservas.
- Cada profesional ve únicamente el historial de sus propios clientes.
- El cliente es informado: la política que acepta antes de reservar indica que se registra su asistencia.

## 6. Reglas de negocio

### 6.1 Política configurable por profesional

Al crear su cuenta, el profesional debe definir su política; sin ella no puede publicar su enlace. Incluye:

| Parámetro | Regla |
| --- | --- |
| Exigir abono | Sí o no. Si exige abono, el monto es obligatorio y el cliente no puede modificarlo. |
| Monto del abono | Definido por el profesional, entre $1.000 y $500.000. Se descuenta del precio total acordado. |
| Reagendamientos permitidos | 0, 1, 2 o 3. |
| Plazo para reagendar | 7, 14 o 30 días, contados siempre desde la fecha de la cita original, aunque se reagende varias veces. Con abono, es también la vigencia del abono. |
| Límite para cancelar o reagendar | 12, 24, 48 o 72 horas antes de la cita (sugerido: 24). Después, la cita ya no se puede reagendar y una cancelación cuenta como tardía. |
| Plazo de confirmación | 1, 2, 3, 6, 12 o 24 horas. Nunca más de 24. |
| Anticipación mínima de reserva | No se configura: la calcula el sistema como el plazo de confirmación más 2 horas. Con 24 h para confirmar, solo se ofrecen horas que empiecen al menos 26 h después. Así la confirmación siempre llega antes de la cita. |
| Recordatorios | Hasta 3, entre 1 hora y 7 días antes de la cita. Un recordatorio enviado después del límite para cancelar o reagendar solo ofrece "Asistiré" y "Cancelar"; la política lo advierte al profesional. |
| Mensaje posterior a la cita | Activar o desactivar; texto, plazo de envío (2, 6, 24 o 48 h), enlace de reseña, imagen y enlace para reservar nuevamente. |

### 6.2 Disponibilidad y apertura de la agenda

- El profesional define una sola duración de turno (30 min a 4 h), que aplica a todas sus citas.
- Define un horario base por día de la semana y puede ajustar cada día por separado.
- Abre la agenda por mes desde su panel. Solo los meses abiertos aceptan reservas nuevas.
- **Meses solo para reagendamiento:** el profesional puede configurar días y horarios de un mes sin abrirlo al público. Esos días solo los ven los clientes que reagendan dentro de su plazo.
- El panel de disponibilidad indica hasta qué fecha llegan los plazos de reagendamiento de las citas vigentes y qué días de ese rango no tienen horario, para que el profesional los prepare.

### 6.3 Reagendamiento (lo gestiona el cliente)

- Si presiona Reagendar antes del límite, el sistema le muestra las horas libres dentro de la vigencia.
- No hay nuevo pago y el enlace es de un solo uso.
- La cita se actualiza automáticamente, el profesional recibe un aviso y el cliente recibe un nuevo enlace de Google Calendar, con la indicación de borrar el evento anterior.
- Si ya no quedan reagendamientos o pasó el límite, la opción no está disponible.

### 6.4 Cancelación

- **Por el cliente:** muestra una advertencia ("perderás tu abono") y pide confirmación. Puede cancelar incluso después del límite, porque es mejor que avise tarde a que no avise, pero en ese caso se registra como cancelación tardía y la pantalla lo advierte antes.
- **Por el profesional:** el abono se devuelve siempre de forma automática y el cliente recibe un aviso.

### 6.5 Abono perdido

- **Perdido:** el cliente cancela, no asiste o cancela tarde.
- **Vencido:** el cliente presionó Reagendar o tenía reagendamientos disponibles, pero no eligió nueva hora antes de que terminara la vigencia.

### 6.6 Devolución del abono

- **Automática** si el profesional rechaza la reserva, no confirma a tiempo o cancela la cita.
- **Automática** si el pago se confirma después de que expiró el bloqueo de la hora y esta ya fue tomada.
- **Opcional**, a criterio del profesional, en cualquier otro caso, desde el panel y con registro de fecha y motivo.

### 6.7 Enlaces del recordatorio

- Cada enlace (Asistiré, Cancelar, Reagendar) es único y expira en la fecha de la cita.
- "Asistiré" se puede usar una vez y no invalida los demás: el cliente aún puede cancelar o reagendar dentro del límite.
- Usar "Cancelar" o completar un reagendamiento invalida todos los enlaces de esa cita.

### 6.8 Cierre de la cita

- Después de la fecha, el profesional marca la cita como "Realizada" o "No asistió". La marca activa el mensaje de seguimiento (si fue realizada) y actualiza el historial del cliente.
- Si no la cierra en 3 días, recibe un aviso. La cita queda "por cerrar" en el panel hasta que la marque; no se cierra sola para no registrar inasistencias falsas.

### 6.9 Integridad de las reglas

- La política vigente al momento de reservar se guarda con cada cita y abono; los cambios posteriores no la afectan.
- Al elegir una hora, esta se bloquea 10 minutos mientras el cliente completa la reserva y paga; se libera si no termina. Una reserva que no se paga en ese plazo, o cuyo pago es rechazado, pasa a "Expirada" y libera la hora.
- La base de datos impide dos citas activas que se superpongan para el mismo profesional.

## 7. Estados

### 7.1 Cita

Flujo normal: pendiente de pago → en espera de confirmación → confirmada → (asistencia confirmada, opcional) → realizada.

| Desde | Hacia | Cuándo |
| --- | --- | --- |
| Pendiente de pago | En espera de confirmación | El pago se aprueba. Sin abono, la reserva entra directo a este estado. |
| Pendiente de pago | Expirada | Vence el plazo para pagar (10 minutos) o la pasarela rechaza el pago. La hora se libera. |
| En espera de confirmación | Confirmada | El profesional confirma dentro del plazo. |
| En espera de confirmación | Rechazada | El profesional rechaza o no confirma a tiempo. Abono devuelto. |
| Confirmada | Asistencia confirmada | El cliente presiona "Asistiré". Es opcional. |
| Confirmada o asistencia confirmada | Confirmada (nueva fecha) | El cliente reagenda. La cita guarda la fecha original y suma un reagendamiento. |
| Confirmada o asistencia confirmada | Cancelada por el cliente | El cliente cancela. Se marca como tardía si fue después del límite. |
| Confirmada o asistencia confirmada | Cancelada por el profesional | El profesional cancela. Abono devuelto. |
| Confirmada o asistencia confirmada | Realizada | Pasada la fecha, el profesional la marca así. |
| Confirmada o asistencia confirmada | No asistió | Pasada la fecha, el profesional la marca así. |

Reagendar no es un estado propio: la cita mantiene su estado, cambia de fecha y descuenta un reagendamiento. El panel y la página de la cita muestran la etiqueta "Reagendada" cuando se movió al menos una vez. Rechazar una reserva deja la cita en "Rechazada", distinto de "Cancelada por el profesional".

### 7.2 Abono

- **Vigente:** pagado y asociado a una cita activa.
- **Usado:** la cita quedó como realizada.
- **Perdido:** cancelación del cliente o inasistencia.
- **Vencido:** terminó la vigencia sin una cita activa.
- **Devuelto:** devolución automática u opcional (sección 6.6).

## 8. Requerimientos funcionales

- Registro (con rubro), inicio de sesión, cierre de sesión y recuperación de contraseña del profesional, con un enlace por correo que vence en una hora y sirve una sola vez.
- Definición del rubro, la duración única del turno, y los días y horarios de atención.
- Apertura de la agenda por mes y configuración de meses solo para reagendamiento.
- Configuración de la política (sección 6.1) y del texto guía del formulario.
- Página pública de reservas con enlace propio por profesional, que solo ofrece horas con la anticipación mínima.
- Formulario de reserva con validaciones (incluido el dígito verificador del RUT) y adjunto opcional de imagen.
- Pago del abono mediante pasarela, cuando el profesional lo exige, con pantalla de retorno (aprobado, rechazado, pendiente o vencido) y código de reserva.
- Bloqueo temporal de horas durante la reserva, con cuenta regresiva.
- Panel del profesional con calendario y lista de citas, y acciones de confirmar, rechazar, cancelar y devolver abono.
- Botón "Agregar a Google Calendar" para el cliente, reenviado al reagendar.
- Notificaciones por WhatsApp y correo: confirmación, recordatorio, reagendamiento, cancelación, rechazo y devolución.
- Opciones Asistiré, Cancelar y Reagendar en los mensajes, con enlaces únicos según la sección 6.7.
- Tareas programadas: recordatorios, vencimiento de confirmaciones y abonos, mensajes de seguimiento y aviso de citas por cerrar.
- Devolución automática en los casos de la sección 6.6.
- Cierre de citas: marcar como "Realizada" o "No asistió".
- Mensaje de seguimiento configurable por WhatsApp y correo después de una cita realizada.
- Historial de asistencia: etiqueta en el panel con citas, inasistencias y cancelaciones tardías de cada cliente con ese profesional.
- Aceptación informada: la política que acepta el cliente incluye el registro de su asistencia.
- Solicitud de datos: el cliente puede pedir ver o eliminar sus datos personales.

## 9. Requerimientos no funcionales

- **Seguridad:** contraseñas encriptadas, validación de datos de entrada, rutas protegidas y enlaces únicos con expiración.
- **Privacidad:** cada profesional accede solo a sus propios clientes y citas, incluido el historial. El sistema guarda únicamente los datos necesarios para agendar, sin datos de tarjeta. Cumple la Ley 21.719 de protección de datos personales.
- **Usabilidad:** diseño responsivo, pensado para reservar desde el celular en pocos pasos.
- **Confiabilidad:** respaldos de la base de datos; registro de pagos y notificaciones; tareas programadas persistentes e idempotentes, que no envían dos veces el mismo mensaje.
- **Fechas y horas:** se guardan en UTC y se muestran en la zona horaria America/Santiago, considerando el cambio de horario.

## 10. Tecnologías preliminares (a acordar en el equipo)

| Área | Elección | Nota |
| --- | --- | --- |
| Frontend | HTML, CSS y JavaScript |  |
| Backend | Node.js con Express |  |
| Base de datos | PostgreSQL | Restricción para evitar citas superpuestas. |
| Pagos | Mercado Pago, en ambiente de pruebas | Cobro real si `MP_ACCESS_TOKEN` está en el `.env`; si no, pasarela simulada. Confirmación por webhook (`/api/payments/webhook`). Devoluciones por API: pendiente. |
| WhatsApp | API de WhatsApp Cloud (Meta), en modo de pruebas | Envío real si `WHATSAPP_TOKEN` y `WHATSAPP_PHONE_ID` están en el `.env`; si no, se simula (`services/whatsapp.js`). Hoy envía texto simple; para avisar fuera de las 24 h se necesitan plantillas aprobadas por Meta. |
| Correo | Nodemailer con Gmail | Envío real si `GMAIL_USER` y `GMAIL_APP_PASSWORD` están en el `.env`; si no, se simula (`services/mailer.js`). |
| Imágenes | Cloudinary, S3 u otro | Por definir, con tamaño y formatos máximos. |
| Calendario | Enlace de Google Calendar, sin API |  |
| Tareas programadas | node-cron cada minuto (`services/scheduler.js`) | Las tareas se calculan desde los datos: nada se pierde si el servidor se reinicia y nada se envía dos veces. |
| Hosting | Por definir | No debe dormir la app, o las tareas programadas fallan. |
| Control de versiones | Git y GitHub |  |

**Frontend y backend conectados.** Todas las pantallas piden y envían sus datos por un solo archivo, `api.js`, siguiendo el contrato de `docs/api.md`. Mientras se construía el servidor usaron una API simulada (`mock-api.js`); al terminarlo se cambió una sola línea (`USE_MOCK = false`) y las pantallas no se tocaron. La simulación se conserva como respaldo para mostrar las pantallas sin servidor.

## 11. Alcance, limitaciones y mejoras futuras

- **Alcance del MVP:** todo lo descrito, con un profesional por cuenta y una sola duración de turno.
- **Limitaciones:**
  - Pagos y WhatsApp en ambiente de pruebas; la cotización queda fuera de la app.
  - En modo de pruebas, WhatsApp solo envía a unos pocos números verificados, así que las pruebas con clientes reales se apoyan en el correo.
  - Los mensajes de WhatsApp salen del número de la plataforma, no del número de cada profesional.
  - El plan B de enlaces cortos de WhatsApp no es automático: requiere que alguien haga clic para enviar.
- **Mejoras futuras:** pagos y WhatsApp en producción, varios servicios con distinta duración, varios profesionales por local, citas recurrentes, reportes de ingresos e inasistencias, y aplicación móvil.

## 12. Resultados esperados y cómo venderlo

- Un sistema funcional, probado con casos reales de una tatuadora.
- Menos pasos manuales por reserva: se compara el flujo actual de 9 pasos (sección 2) con el nuevo.
- Menos inasistencias gracias al abono, los recordatorios y la confirmación del cliente, medidas contra la cifra mensual previa.
- Mayor fidelización de clientes gracias al mensaje de seguimiento.
- Mejor información para el profesional, con el historial de asistencia de cada cliente.
- Una solución para cualquier negocio que trabaje por Instagram o WhatsApp, adaptable con configuración y sin tocar código.
- Clientes más protegidos: ven las reglas antes de pagar, y el abono se devuelve si el profesional rechaza, no confirma o cancela.

## 13. Pendiente de definir

- [ ] Integrantes y responsabilidades de cada uno.
- [ ] Modelo de cobro: si cada profesional conecta su propia cuenta de la pasarela o si el dinero pasa por una cuenta de la plataforma. Define devoluciones, comisiones y responsabilidad legal.
- [ ] Quién asume la comisión de Mercado Pago en las devoluciones. La pasarela elegida es Mercado Pago (modo de pruebas); las devoluciones por API todavía no están hechas.
- [ ] Probar un pago real de prueba con credenciales de Mercado Pago (el webhook necesita una URL pública HTTPS) y conectar a cada profesional con su propia cuenta (OAuth, hoy simulado en `routes/account.js`).
- [ ] Probar WhatsApp con un número de prueba de Meta y definir las plantillas a aprobar (confirmación, recordatorios con y sin "Reagendar", seguimiento).
- [ ] Definir la cuenta de Gmail del proyecto (con contraseña de aplicación) para probar el envío real de correos, y el proveedor de almacenamiento de imágenes.
- [ ] Hosting.
- [ ] Página "Mi cuenta" para editar el nombre del negocio, el rubro y el correo.
- [ ] Cómo pide el cliente ver o eliminar sus datos personales (hoy la política indica pedírselo al profesional).
- [ ] Completar los 9 pasos actuales de la tatuadora y su cifra de inasistencias.
- [ ] Ampliar las pruebas automáticas (hoy hay 16, se ejecutan con `npm test`): faltan pruebas de las rutas con base de datos.

## 14. Cómo ejecutar el proyecto (desarrollo)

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

Para volver a los datos de prueba, ejecutar de nuevo `schema.sql` y `seed.sql`.

## 15. Modos real y simulado (correo, pagos y WhatsApp)

Qpo funciona sin ninguna clave externa: si faltan las variables del `.env`, los correos, los pagos y los WhatsApp se **simulan** (se guardan en la tabla `notifications` y se ven en `http://localhost:3000/dev/notificaciones.html`). Cuando las variables están completas, ese servicio pasa a funcionar de verdad.

| Servicio | Variables del `.env` | Si faltan | Archivos |
| --- | --- | --- | --- |
| Correo (Gmail) | `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Se simula | `services/mailer.js` |
| Pagos (Mercado Pago) | `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` | Pasarela simulada (`/dev/pasarela.html`) | `services/mercadopago.js`, `routes/payments.js` |
| WhatsApp (Meta) | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | Se simula | `services/whatsapp.js` |

Notas:

- **Gmail** no acepta la contraseña normal: hay que activar la verificación en dos pasos y crear una *contraseña de aplicación*.
- **Mercado Pago:** usar las credenciales de prueba de la aplicación creada en Mercado Pago Developers. Para recibir el webhook en un computador local hace falta una URL pública con HTTPS (un túnel), que se escribe en `APP_URL`.
- **WhatsApp:** en modo de pruebas solo se puede escribir a números verificados en Meta, y hoy se envía texto simple (los botones salen como enlaces al final del mensaje).
- El archivo `.env` nunca se sube a GitHub; solo `.env.example`, que no tiene claves.
- Cada aviso queda registrado en la tabla `notifications` con su estado: `simulated`, `sent` o `failed` (con el motivo del error).

## 16. Pruebas automáticas

Se ejecutan con `npm test` (en Windows PowerShell, si aparece un error por `npm.ps1`, usar `npm.cmd test`).

Usan `node --test`, el ejecutor de pruebas que trae Node.js, sin instalar nada más. Están en la carpeta `test/`: reservas, validación de RUT y WhatsApp, fechas en horario de Chile y textos de la interfaz.
