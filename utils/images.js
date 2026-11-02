// Qupo · Imágenes subidas por los usuarios
// Se guardan en la carpeta uploads/, FUERA de public/: no se pueden abrir con una
// dirección cualquiera, solo a través de las rutas que deciden quién puede verlas.
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const express = require('express');
const { HttpError } = require('./http-error');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

// Tipo REAL del archivo según sus primeros bytes ("firma"), no según su nombre.
// Así nadie puede subir un programa renombrado como foto.jpg.
function detectImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'))) return 'gif';
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF'
    && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

/**
 * Middleware que lee un formulario multipart/form-data (el que se usa para enviar archivos).
 * Deja en req.form los campos de texto (un FormData: req.form.get('fullName'))
 * y en req.image la imagen del campo fileField, ya revisada: { buffer, type } o null.
 * Usa el lector de formularios que ya trae Node (no hace falta instalar multer).
 */
function readForm({ fileField, formField, maxBytes, required = false }) {
  const mb = maxBytes / 1024 / 1024;
  const tooBig = () => new HttpError(400, 'VALIDATION', `La imagen pesa más de ${mb} MB.`,
    { [formField]: `La imagen pesa más de ${mb} MB.` });
  const notImage = () => new HttpError(400, 'VALIDATION', 'El archivo debe ser una imagen.',
    { [formField]: 'El archivo debe ser una imagen (JPG, PNG, GIF o WEBP).' });

  // Acepta un poco más que maxBytes: el formulario trae, además, los otros campos y sus separadores
  const readBody = express.raw({ type: 'multipart/form-data', limit: maxBytes + 64 * 1024 });

  return (req, res, next) => {
    readBody(req, res, async (error) => {
      try {
        if (error?.type === 'entity.too.large') throw tooBig();
        if (error) throw error;
        if (!Buffer.isBuffer(req.body)) throw notImage(); // no venía como multipart

        const form = await new Response(req.body, {
          headers: { 'content-type': req.headers['content-type'] },
        }).formData();
        req.form = form;
        req.image = null;

        const file = form.get(fileField);
        const hasFile = file && typeof file !== 'string' && file.size > 0;
        if (!hasFile) {
          if (required) throw notImage();
          return next();
        }

        const buffer = Buffer.from(await file.arrayBuffer());
        if (buffer.length > maxBytes) throw tooBig();
        const type = detectImageType(buffer);
        if (!type) throw notImage();

        req.image = { buffer, type };
        next();
      } catch (readError) {
        // Un formulario mal armado también es "no es una imagen"
        next(readError instanceof HttpError ? readError : notImage());
      }
    });
  };
}

// Atajo para las rutas que solo reciben una imagen obligatoria (ej. la de seguimiento)
function readImage({ field, formField, maxBytes }) {
  return readForm({ fileField: field, formField, maxBytes, required: true });
}

// Guarda la imagen con un nombre aleatorio (imposible de adivinar) y devuelve ese nombre
async function saveImage(folder, { buffer, type }) {
  const dir = path.join(UPLOADS_DIR, folder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${crypto.randomBytes(16).toString('hex')}.${type}`;
  await fs.writeFile(path.join(dir, name), buffer);
  return name;
}

async function deleteImage(folder, name) {
  if (!name) return;
  await fs.rm(path.join(UPLOADS_DIR, folder, name), { force: true });
}

// Nombre válido: solo lo que genera saveImage (evita rutas como "../../.env")
function isImageName(name) {
  return /^[a-f0-9]{32}\.(jpg|png|gif|webp)$/.test(name);
}

module.exports = { UPLOADS_DIR, detectImageType, readForm, readImage, saveImage, deleteImage, isImageName };