# Qpo · Especificación del proyecto

*Sistema de agendamiento con abono, recordatorios automáticos y seguimiento posterior a la cita para emprendedores que venden por Instagram y WhatsApp.*

## 1. Resumen

Qpo es una aplicación web para profesionales y emprendedores que cotizan y coordinan por Instagram y WhatsApp. El cliente elige una hora en un calendario, paga un abono (si el profesional lo exige) y el profesional confirma. El sistema avisa por correo y WhatsApp que la hora fue confirmada y permite agregar la cita a Google Calendar.

Cuando la cita está cerca, envía un recordatorio por WhatsApp y correo, y el cliente puede confirmar asistencia, cancelar o reagendar desde el mismo mensaje. Cada profesional define sus propias reglas de abono, plazos y reagendamiento.

Además, el sistema envía un mensaje de seguimiento después de la cita y mantiene un historial interno de asistencia por cliente. No solo agenda: ayuda a prevenir inasistencias.

## 2. Problema

Muchos emprendedores (tatuadores, peluqueras, barberos, manicuristas, etc) cotizan y coordinan por Instagram y WhatsApp, y agendan a mano. Envían horas desde un texto guardado en notas, piden comprobantes de transferencia, anotan las citas en un calendario y después buscan en la conversación qué quería el cliente. Esto implica:

- Muchos pasos manuales por cada reserva.
- Riesgo de ofrecer horas ya ocupadas.
- Información dispersa en mensajes.
- Ausencia de recordatorios, que se traduce en inasistencias.
- Ninguna forma de saber qué clientes han faltado antes, ni de mantener el contacto después de la cita.
- Las inasistencias no se registran: ocurren, pero no hay dónde llevar la cuenta.

### Caso real: proceso actual de una tatuadora (9 pasos manuales)

Este proceso es la línea base contra la que se medirán los resultados (sección 12).

1. Se concreta con el cliente el precio final del servicio.
2. El cliente lo acepta y pregunta por los días disponibles.
3. Copio y pego el texto escrito en notas del celular donde aparecen los horarios que tengo disponibles.
4. El cliente elige un día que le acomoda.
5. Se le pide al cliente un abono para agendar la hora y que envíe el comprobante.
6. Se le envían dos fotos guardadas en la galería: una con la política del abono y otra con los datos de la cuenta.
7. Una vez que el cliente envía el comprobante del abono, se anota la cita en Google Calendar y se borra de la app de notas la hora que el cliente eligió.
8. Un día antes de la cita se le escribe al cliente para confirmar la hora.
9. Una vez entregado el servicio, se le envía una foto con los cuidados.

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
| Desde cuándo puede ser la nueva hora | Cualquier hora libre desde mañana (puede adelantar la cita); hasta 1, 2, 3, 4, 5 o 7 días antes de la cita original; o solo después de la cita original, desde el día siguiente. Nunca antes de mañana ni dentro del límite para cancelar o reagendar. |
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

- Si presiona Reagendar antes del límite, el sistema le muestra las horas libres dentro de la vigencia: desde lo que permita la política (desde mañana, desde unos días antes de la cita original o desde el día siguiente a ella) hasta que vence el plazo para reagendar. La regla queda guardada con la cita, así que si el profesional cambia su política, las citas ya agendadas no cambian.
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

## 10. Tecnologías

| Área | Elección | Nota |
| --- | --- | --- |
| Frontend | HTML, CSS y JavaScript |  |
| Backend | Node.js con Express |  |
| Base de datos | PostgreSQL | Restricción para evitar citas superpuestas. |
| Pagos | Mercado Pago (Checkout Pro con la API de Orders), en ambiente de pruebas | Qpo consulta el resultado del pago (al volver el cliente y cada minuto) y además acepta el webhook con firma; devoluciones reales por API. En el prototipo, una cuenta de prueba de la plataforma; en la versión real, cada profesional conecta la suya (OAuth). |
| WhatsApp | WhatsApp Cloud API de Meta, con el número de prueba | Mensajes de texto dentro de la ventana de 24 horas. En la versión real, plantillas de categoría "Utilidad" aprobadas por Meta. |
| Correo | Nodemailer con una cuenta de Gmail | Gratis y ya instalado en el proyecto. |
| Imágenes | Carpeta uploads/ del servidor, fuera de public/ | Solo imágenes: máximo 5 MB (referencia) y 2 MB (seguimiento). |
| Calendario | Enlace de Google Calendar, sin API |  |
| Tareas programadas | node-cron cada minuto (`services/scheduler.js`) | Las tareas se calculan desde los datos: nada se pierde si el servidor se reinicia y nada se envía dos veces. |
| Hosting | Demostración en localhost; hosting por investigar (inc.cl u otra plataforma) | No debe dormir la app, o las tareas programadas fallan. |
| Control de versiones | Git y GitHub |  |

**Frontend y backend conectados.** Todas las pantallas piden y envían sus datos por un solo archivo, `api.js`, siguiendo el contrato de `docs/api.md`. Mientras se construía el servidor usaron una API simulada (`mock-api.js`); al terminarlo se cambió una sola línea (`USE_MOCK = false`) y las pantallas no se tocaron. La simulación se conserva como respaldo para mostrar las pantallas sin servidor.

## 11. Alcance, limitaciones y mejoras futuras

- **Alcance del MVP:** todo lo descrito, con un profesional por cuenta y una sola duración de turno.
- **Alcance del prototipo (demostración en localhost):**
  - **Correo:** envío real con Gmail; es el canal principal del prototipo.
  - **Mercado Pago:** cobros, rechazos y devoluciones reales en ambiente de pruebas, con una cuenta de prueba de la plataforma. Como el webhook no llega a localhost, Qpo consulta el resultado del pago. La conexión de cada profesional con OAuth está simulada en "Mi cuenta" y queda para la versión real.
  - **WhatsApp:** envío real con el número de prueba de Meta, a destinatarios verificados (máximo 5) y dentro de la ventana de 24 horas (el destinatario escribe primero). Las plantillas aprobadas, necesarias para recordatorios fuera de esa ventana, quedan para la versión real.
  - Sin las claves en `.env`, cada servicio se simula, así el sistema se puede mostrar completo sin cuentas externas.
- **Limitaciones:**
  - Pagos y WhatsApp en ambiente de pruebas; la cotización queda fuera de la app.
  - En modo de pruebas, WhatsApp solo envía a unos pocos números verificados y dentro de la ventana de 24 horas, así que las pruebas con clientes reales se apoyan en el correo.
  - Los mensajes de WhatsApp salen del número de la plataforma, no del número de cada profesional.
  - El plan B de enlaces cortos de WhatsApp no es automático: requiere que alguien haga clic para enviar.
- **Mejoras futuras:** pagos con OAuth por profesional y WhatsApp con plantillas aprobadas, en producción; varios servicios con distinta duración, varios profesionales por local, citas recurrentes, reportes de ingresos e inasistencias, y aplicación móvil.

## 12. Resultados esperados y cómo venderlo

- Un sistema funcional, probado con casos reales de una tatuadora.
- Menos pasos manuales por reserva: se compara el flujo actual de 9 pasos (sección 2) con el nuevo.
- Menos inasistencias gracias al abono, los recordatorios y la confirmación del cliente, medidas con el resumen mensual del panel desde que la tatuadora empiece a usar la app.
- Mayor fidelización de clientes gracias al mensaje de seguimiento.
- Mejor información para el profesional, con el historial de asistencia de cada cliente.
- Una solución para cualquier negocio que trabaje por Instagram o WhatsApp, adaptable con configuración y sin tocar código.
- Clientes más protegidos: ven las reglas antes de pagar, y el abono se devuelve si el profesional rechaza, no confirma o cancela.

## 13. Decisiones y pendientes

### Decisiones tomadas

- **Modelo de cobro:** cada profesional conecta su propia cuenta de Mercado Pago desde "Mi cuenta" (OAuth). Qpo crea los pagos a nombre del profesional y el abono llega directo a su cuenta; Qpo no intermedia dinero ni cobra comisión. En el prototipo, la conexión está simulada y los cobros usan una cuenta de prueba de la plataforma (sección 11).
- **Pasarela:** Mercado Pago, en ambiente de pruebas. Las devoluciones salen de la cuenta del profesional, que necesita saldo disponible, y pueden hacerse hasta 180 días después del pago. El costo de la devolución lo asume el profesional; si Mercado Pago reintegra o no la comisión del cobro queda por confirmar.
- **WhatsApp:** WhatsApp Cloud API con el número de prueba de Meta (envía hasta a 5 números verificados). El prototipo envía mensajes de texto, que llegan dentro de la ventana de 24 horas; en la versión real se usarán plantillas de categoría "Utilidad" aprobadas por Meta: confirmación, recordatorio con y sin "Reagendar" y seguimiento. El correo es el canal principal en la prueba. Para usar la API, Meta exigió verificar el negocio del portafolio comercial.
- **Correo:** Nodemailer (ya instalado en el proyecto) con una cuenta de Gmail y una contraseña de aplicación.
- **Imágenes:** carpeta `uploads/` del servidor, fuera de `public/`, servidas solo al profesional dueño de la cita.
- **Datos personales:** la política indica escribir a privacidad.qpo@gmail.com con el RUT o WhatsApp. El equipo de Qpo responde por correo con los datos o los elimina con el comando `npm run eliminar-datos`; las citas pasadas se conservan para el historial del profesional, pero sin nombre, RUT, WhatsApp, correo, detalle ni imágenes ("Cliente eliminado"). En la versión real se agrega: verificar que la solicitud venga del correo con que el cliente reservó, responder dentro de 30 días corridos (prorrogables una vez), llevar un registro de solicitudes y guardar los respaldos por un tiempo limitado.
- **Estrategia de pruebas:** casos de prueba manuales (acción, resultado esperado y obtenido), pruebas automáticas de las funciones con reglas con `node --test` (RUT, anticipación mínima, turnos, textos de la política) y una prueba piloto de 2 a 4 semanas con la tatuadora.

### Pendientes

- [ ] Integrantes y responsabilidades de cada uno.
- [ ] Hosting: confirmar con inc.cl si su Web Hosting permite aplicaciones Node.js, bases de datos PostgreSQL y una app siempre encendida (necesaria para los recordatorios). Si no, usar una plataforma con plan gratuito o de prueba para la demostración.
- [x] Página "Mi cuenta": editar nombre del negocio, rubro, correo y contraseña, y conectar Mercado Pago (conexión simulada en el prototipo).