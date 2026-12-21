/* /api/categorias
   GET    -> { categorias }
   POST   { categoria: { id?, nombre, filtros: [{ campo?, etiqueta, opciones }] },
            renombres?: { campo: { "Opción vieja": "Opción nueva" } } }
          Crea o edita una categoría. Los productos que la usan se actualizan
          en el mismo guardado (nombre nuevo, opciones renombradas o borradas).
   DELETE ?id=x   Borra una categoría sin productos. */
'use strict';

const { responder, Aviso, cuerpo, query, protegido } = require('./_lib/http');
const repo = require('./_lib/repo');
const C = require('./_lib/catalogo');

module.exports = protegido(async (req, res) => {
  if (req.method === 'GET') {
    const doc = C.leerCategorias(await repo.leerSolo(C.RUTA_CATEGORIAS));
    return responder(res, 200, { categorias: doc.categorias });
  }

  if (req.method === 'POST') {
    const body = await cuerpo(req);
    const r = await repo.transaccion(async (leer) => {
      const docC = C.leerCategorias(await leer(C.RUTA_CATEGORIAS));
      const docP = C.leerProductos(await leer(C.RUTA_PRODUCTOS));
      const { previa, categoria } = C.validarCategoria(body.categoria, docC.categorias);
      const renombres = body.renombres && typeof body.renombres === 'object' ? body.renombres : {};

      if (previa) docC.categorias[docC.categorias.indexOf(previa)] = categoria;
      else docC.categorias.push(categoria);
      const tocados = C.cascada(docP.productos, previa, categoria, renombres);

      const cambios = [{ ruta: C.RUTA_CATEGORIAS, contenido: C.formatearCategorias(docC) }];
      if (tocados) cambios.push({ ruta: C.RUTA_PRODUCTOS, contenido: C.formatearProductos(docP) });
      /* los banners de la portada filtran por nombre de categoría */
      if (previa && previa.nombre !== categoria.nombre) {
        const cfg = await leer(C.RUTA_CONFIG);
        const viejo = '"filtro": ' + JSON.stringify(previa.nombre);
        if (cfg && cfg.indexOf(viejo) !== -1) cambios.push({ ruta: C.RUTA_CONFIG, contenido: cfg.split(viejo).join('"filtro": ' + JSON.stringify(categoria.nombre)) });
      }
      return {
        mensaje: 'Admin: ' + (previa ? 'edita' : 'crea') + ' la categoría ' + categoria.nombre + (tocados ? ' (actualiza ' + tocados + ' productos)' : ''),
        cambios,
        resultado: { categoria, categorias: docC.categorias, productos: docP.productos, tocados }
      };
    });
    return responder(res, 200, r);
  }

  if (req.method === 'DELETE') {
    const id = String(query(req).id || '');
    const r = await repo.transaccion(async (leer) => {
      const docC = C.leerCategorias(await leer(C.RUTA_CATEGORIAS));
      const docP = C.leerProductos(await leer(C.RUTA_PRODUCTOS));
      const cat = docC.categorias.find((c) => c.id === id);
      if (!cat) throw new Aviso('Esa categoría ya no existe.', 404);
      const usan = docP.productos.filter((p) => p.cat === cat.nombre).length;
      if (usan) throw new Aviso('Hay ' + usan + (usan === 1 ? ' producto' : ' productos') + ' en ' + cat.nombre + '. Primero cambialos de categoría o borralos.', 409);
      docC.categorias = docC.categorias.filter((c) => c !== cat);
      return {
        mensaje: 'Admin: borra la categoría ' + cat.nombre,
        cambios: [{ ruta: C.RUTA_CATEGORIAS, contenido: C.formatearCategorias(docC) }],
        resultado: { categorias: docC.categorias }
      };
    });
    return responder(res, 200, r);
  }

  responder(res, 405, { error: 'Método no permitido' });
});
