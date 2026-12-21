/* Servidor para probar el sitio y el panel /admin en la compu, sin Vercel.
   Sirve los archivos y las funciones de /api.

   Uso (PowerShell):
     $env:ADMIN_PASSWORD="prueba"; npm run dev
   Por defecto guarda los cambios EN GITHUB (necesita GITHUB_TOKEN).
   Para probar sin tocar GitHub, guardando en una carpeta (ej. una copia del proyecto):
     $env:REPO_LOCAL="C:\ruta\copia"; $env:ADMIN_PASSWORD="prueba"; npm run dev
   Puerto: PORT (3000). */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const RAIZ_CODIGO = path.resolve(__dirname, '..');
const RAIZ = path.resolve(process.env.REPO_LOCAL || RAIZ_CODIGO);
const PUERTO = +process.env.PORT || 3000;

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.ico': 'image/x-icon' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const ruta = decodeURIComponent(url.pathname);

  const api = ruta.match(/^\/api\/([a-z-]+)$/);
  if (api) {
    const archivo = path.join(RAIZ_CODIGO, 'api', api[1] + '.js');
    if (!fs.existsSync(archivo)) { res.statusCode = 404; return res.end('No existe'); }
    req.query = Object.fromEntries(url.searchParams);
    try { return await require(archivo)(req, res); } catch (e) { console.error(e); res.statusCode = 500; return res.end('Error'); }
  }

  let abs = path.join(RAIZ, ruta);
  if (!abs.startsWith(RAIZ)) { res.statusCode = 403; return res.end(); }
  try { if (fs.statSync(abs).isDirectory()) abs = path.join(abs, 'index.html'); } catch (e) { /* sigue */ }
  fs.readFile(abs, (err, buf) => {
    if (err) { res.statusCode = 404; return res.end('No encontrado'); }
    res.setHeader('Content-Type', TIPOS[path.extname(abs).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(buf);
  });
}).listen(PUERTO, () => {
  console.log('Sitio:  http://localhost:' + PUERTO + '/');
  console.log('Panel:  http://localhost:' + PUERTO + '/admin/');
  console.log(process.env.REPO_LOCAL ? 'Guardando en ' + RAIZ + ' (sin GitHub)' : 'Guardando en GitHub (' + (process.env.GITHUB_REPO || 'AIMESSY17/DeptoBR') + ')');
});
