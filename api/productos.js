/* /api/productos
   GET    -> { productos }
   POST   { producto: { id?, nombre, cat, <campo de cada filtro>, precio, stock, desc, destacado, badge, fotos: [ruta] },
            nuevas?: { ruta: { sha, sha480 } } }   (fotos recién subidas con /api/fotos)
          Crea o edita. Valida la categoría y las opciones contra data/categorias.json.
   DELETE ?id=x   Borra el producto (y sus fotos subidas desde el panel). */
'use strict';

const { responder, Aviso, cuerpo, query, protegido } = require('./_lib/http');
const repo = require('./_lib/repo');
const C = require('./_lib/catalogo');

/* Cambios para sumar las fotos nuevas y borrar las que quedaron sin usar */
function cambiosFotos(nuevas, usadasAhora, huerfanas) {
  const cambios = [];
  Object.keys(nuevas || {}).forEach((ruta) => {
    const n = nuevas[ruta];
    if (usadasAhora.indexOf(ruta) === -1 || !n || !n.sha || !n.sha480) return;
    if (!ruta.startsWith(C.CARPETA_FOTOS) || !/^[a-z0-9/_.-]+\.webp$/i.test(ruta)) throw new Aviso('Hay una foto inválida. Sacala y volvé a subirla.');
    cambios.push({ ruta, sha: String(n.sha) }, { ruta: C.chica(ruta), sha: String(n.sha480) });
  });
  huerfanas.forEach((r) => cambios.push({ ruta: r, borrar: true }, { ruta: C.chica(r), borrar: true }));
  return cambios;
}

module.exports = protegido(async (req, res) => {
  if (req.method === 'GET') {
    const doc = C.leerProductos(await repo.leerSolo(C.RUTA_PRODUCTOS));
    return responder(res, 200, { productos: doc.productos });
  }

  if (req.method === 'POST') {
    const body = await cuerpo(req);
    const nuevas = body.nuevas && typeof body.nuevas === 'object' ? body.nuevas : {};
    const r = await repo.transaccion(async (leer) => {
      const docC = C.leerCategorias(await leer(C.RUTA_CATEGORIAS));
      const docP = C.leerProductos(await leer(C.RUTA_PRODUCTOS));
      const { previo, producto } = C.validarProducto(body.producto, docC.categorias, docP.productos);
      /* una foto nueva tiene que venir con su archivo; una vieja tiene que existir */
      for (const f of producto.fotos) {
        if (nuevas[f]) continue;
        if (!docP.productos.some((p) => (p.fotos || []).indexOf(f) !== -1) && (await leer(f)) === null) {
          throw new Aviso('Una de las fotos no se terminó de subir. Sacala y volvé a subirla.');
        }
      }
      const fotosAntes = previo ? previo.fotos || [] : [];
      if (previo) docP.productos[docP.productos.indexOf(previo)] = producto;
      else docP.productos.push(producto);
      const huerfanas = C.fotosHuerfanas(fotosAntes, docP.productos, await leer(C.RUTA_CONFIG));
      return {
        mensaje: 'Admin: ' + (previo ? 'edita' : 'crea') + ' el producto ' + producto.nombre,
        cambios: [{ ruta: C.RUTA_PRODUCTOS, contenido: C.formatearProductos(docP) }].concat(cambiosFotos(nuevas, producto.fotos, huerfanas)),
        resultado: { producto, productos: docP.productos }
      };
    });
    return responder(res, 200, r);
  }

  if (req.method === 'DELETE') {
    const id = String(query(req).id || '');
    const r = await repo.transaccion(async (leer) => {
      const docP = C.leerProductos(await leer(C.RUTA_PRODUCTOS));
      const p = docP.productos.find((x) => x.id === id);
      if (!p) throw new Aviso('Ese producto ya no existe.', 404);
      docP.productos = docP.productos.filter((x) => x !== p);
      const huerfanas = C.fotosHuerfanas(p.fotos || [], docP.productos, await leer(C.RUTA_CONFIG));
      return {
        mensaje: 'Admin: borra el producto ' + p.nombre,
        cambios: [{ ruta: C.RUTA_PRODUCTOS, contenido: C.formatearProductos(docP) }].concat(cambiosFotos({}, [], huerfanas)),
        resultado: { productos: docP.productos }
      };
    });
    return responder(res, 200, r);
  }

  responder(res, 405, { error: 'Método no permitido' });
});
