/* POST: entra con la contraseña (ADMIN_PASSWORD) y deja una cookie httpOnly.
   GET: dice si la sesión sigue activa. DELETE: sale. */
'use strict';

const { responder, Aviso, cuerpo, crearToken, ponerCookie, logueado, contraseñaOk, DURACION } = require('./_lib/http');

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') return responder(res, 200, { ok: logueado(req) });
    if (req.method === 'DELETE') { ponerCookie(req, res, '', 0); return responder(res, 200, { ok: true }); }
    if (req.method !== 'POST') return responder(res, 405, { error: 'Método no permitido' });
    const { password } = await cuerpo(req);
    if (!contraseñaOk(password)) {
      await new Promise((ok) => setTimeout(ok, 800)); /* frena los intentos a ciegas */
      return responder(res, 401, { error: 'Contraseña incorrecta.' });
    }
    ponerCookie(req, res, crearToken(), DURACION);
    responder(res, 200, { ok: true });
  } catch (e) {
    if (e instanceof Aviso) return responder(res, e.codigo, { error: e.message });
    console.error(e);
    responder(res, 500, { error: 'No se pudo entrar. Probá de nuevo.' });
  }
};
