/* Respuestas, cuerpo JSON y sesión del admin (cookie httpOnly firmada). */
'use strict';

const crypto = require('crypto');

const COOKIE = 'dbr_admin';
const DURACION = 12 * 60 * 60; /* 12 h */

function responder(res, codigo, datos) {
  res.statusCode = codigo;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(datos));
}

/* Error con mensaje para mostrar tal cual en el panel */
class Aviso extends Error {
  constructor(mensaje, codigo) { super(mensaje); this.codigo = codigo || 400; }
}

async function cuerpo(req) {
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let txt = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : null;
  if (txt === null) {
    const trozos = [];
    for await (const t of req) trozos.push(t);
    txt = Buffer.concat(trozos).toString('utf8');
  }
  if (!txt) return {};
  try { return JSON.parse(txt); } catch (e) { throw new Aviso('Datos inválidos'); }
}

function query(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  const u = new URL(req.url, 'http://x');
  return Object.fromEntries(u.searchParams);
}

/* ---------- Sesión ---------- */
function secreto() {
  const base = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD;
  if (!base) throw new Aviso('El panel todavía no está configurado (falta ADMIN_PASSWORD).', 500);
  return crypto.createHash('sha256').update('dbr-sesion:' + base).digest();
}
function firmar(texto) {
  return crypto.createHmac('sha256', secreto()).update(texto).digest('base64url');
}
function crearToken() {
  const vence = String(Math.floor(Date.now() / 1000) + DURACION);
  return vence + '.' + firmar(vence);
}
function tokenValido(tok) {
  if (!tok || tok.indexOf('.') < 0) return false;
  const [vence, firma] = tok.split('.');
  if (!/^\d+$/.test(vence) || +vence < Date.now() / 1000) return false;
  const a = Buffer.from(firma || ''), b = Buffer.from(firmar(vence));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function leerCookie(req) {
  const c = req.headers.cookie || '';
  const m = c.split(/;\s*/).find((x) => x.startsWith(COOKIE + '='));
  return m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : '';
}
function esSeguro(req) {
  return req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL === '1';
}
function ponerCookie(req, res, valor, maxAge) {
  res.setHeader('Set-Cookie', COOKIE + '=' + encodeURIComponent(valor) + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + (esSeguro(req) ? '; Secure' : ''));
}
function logueado(req) {
  try { return tokenValido(leerCookie(req)); } catch (e) { return false; }
}
function contraseñaOk(intento) {
  const real = process.env.ADMIN_PASSWORD;
  if (!real) throw new Aviso('El panel todavía no está configurado (falta ADMIN_PASSWORD).', 500);
  const a = crypto.createHash('sha256').update(String(intento || '')).digest();
  const b = crypto.createHash('sha256').update(real).digest();
  return crypto.timingSafeEqual(a, b);
}

/* Envuelve un handler: exige sesión, JSON en escrituras y traduce errores
   a mensajes simples. */
function protegido(handler) {
  return async (req, res) => {
    try {
      if (!logueado(req)) return responder(res, 401, { error: 'Tu sesión terminó. Volvé a entrar.' });
      if (req.method !== 'GET' && req.method !== 'DELETE' && !/application\/json/.test(req.headers['content-type'] || '')) {
        return responder(res, 415, { error: 'Datos inválidos' });
      }
      await handler(req, res);
    } catch (e) {
      if (e instanceof Aviso) return responder(res, e.codigo, { error: e.message });
      console.error(e);
      responder(res, 500, { error: 'No se pudo guardar. Probá de nuevo en un rato.' });
    }
  };
}

module.exports = { responder, Aviso, cuerpo, query, protegido, crearToken, ponerCookie, logueado, contraseñaOk, DURACION };
