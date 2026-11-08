# Qpo

Sistema de agendamiento con abono, recordatorios automáticos y seguimiento posterior a la cita para emprendedores que venden por Instagram y WhatsApp.

Proyecto de título · Técnico en Programación y Análisis de Sistemas · AIEP.

## Documentación

- [Especificación del proyecto](docs/especificacion.md): problema, solución, reglas de negocio, estados y requerimientos.
- [Contrato de la API](docs/api.md): rutas, datos que reciben y respuestas.
- [Modelo de la base de datos](docs/base-de-datos.md): tablas, relaciones y restricciones.

## Tecnologías

HTML, CSS y JavaScript (sin frameworks) · Node.js con Express · PostgreSQL · Nodemailer · Mercado Pago (ambiente de pruebas) · node-cron.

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

## Pruebas automáticas

```bash
npm test
```

## Equipo

Paula Andrade · Gerardo Crisóstomo · Cinthya Martínez