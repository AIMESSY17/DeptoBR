/* /api/fotos  POST { nombre, data: base64 de la foto tal cual }
   La pasa a WebP en dos tamaños (~1600 px y 480 px) con sharp y la deja
   subida (sin commit). El commit lo hace /api/productos al guardar.
   -> { ruta, sha, sha480 } */
'use strict';

const crypto = require('crypto');
const sharp = require('sharp');
const { responder, Aviso, cuerpo, protegido } = require('./_lib/http');
const repo = require('./_lib/repo');
const C = require('./_lib/catalogo');

module.exports = protegido(async (req, res) => {
  if (req.method !== 'POST') return responder(res, 405, { error: 'Método no permitido' });
  const body = await cuerpo(req);
  const data = String(body.data || '').replace(/^data:[^,]*,/, '');
  if (!data) throw new Aviso('No llegó la foto.');
  const entrada = Buffer.from(data, 'base64');
  if (entrada.length > 15 * 1024 * 1024) throw new Aviso('La foto es demasiado pesada.');

  let grande, chica;
  try {
    const base = sharp(entrada, { failOn: 'none' }).rotate(); /* respeta la orientación del celular */
    grande = await base.clone().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    chica = await base.clone().resize({ width: 480, height: 600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  } catch (e) {
    throw new Aviso('Ese archivo no parece una foto. Probá con un JPG o PNG.');
  }

  const nombre = (C.slug(body.nombre) || 'producto').slice(0, 40);
  const ruta = C.CARPETA_FOTOS + nombre + '-' + crypto.randomBytes(3).toString('hex') + '.webp';
  const [sha, sha480] = await Promise.all([repo.crearBlob(grande), repo.crearBlob(chica)]);
  responder(res, 200, { ruta, sha, sha480 });
});
