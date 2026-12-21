/* Reglas del catálogo: validar productos y categorías contra
   data/categorias.json y escribir los JSON con el mismo formato
   legible de siempre (un producto por línea). */
'use strict';

const { Aviso } = require('./http');

const RUTA_PRODUCTOS = 'data/productos.json';
const RUTA_CATEGORIAS = 'data/categorias.json';
const RUTA_CONFIG = 'data/config.json';
const CARPETA_FOTOS = 'img/productos/';

/* Campos fijos de un producto: un filtro no puede usar estos nombres */
const RESERVADOS = ['id', 'nombre', 'cat', 'precio', 'stock', 'desc', 'fotos', 'badge', 'destacado', 'lista', 'materiales', '_ayuda'];

function slug(t) {
  return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
/* "Material de la tapa" -> "materialDeLaTapa" */
function campoDe(etiqueta) {
  const p = slug(etiqueta).split('-').filter(Boolean);
  return p.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x)).join('') || 'filtro';
}
function texto(v, max) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
}

/* ---------- Leer ---------- */
function parsear(txt, def) {
  if (!txt) return def;
  try { return JSON.parse(txt); } catch (e) { throw new Aviso('Un archivo de datos está dañado. Avisale al equipo.', 500); }
}
function leerProductos(txt) {
  const d = parsear(txt, { productos: [] });
  if (!Array.isArray(d.productos)) d.productos = [];
  return d;
}
function leerCategorias(txt) {
  const d = parsear(txt, { categorias: [] });
  if (!Array.isArray(d.categorias)) d.categorias = [];
  return d;
}

/* Valores de un filtro en un producto: string o array (joyas que se venden
   en más de un material). Acepta los valores viejos ("acero-dorado", "sol")
   y el campo viejo "materiales". */
function valoresDe(p, campo) {
  let v = p[campo];
  if (campo === 'material' && Array.isArray(p.materiales) && p.materiales.length) v = p.materiales;
  if (v == null || v === '') return [];
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : [String(v)];
}
function opcionDe(filtro, valor) {
  const s = slug(valor);
  return filtro.opciones.find((o) => o === valor) ||
    filtro.opciones.find((o) => slug(o) === s) ||
    filtro.opciones.find((o) => slug(o).endsWith('-' + s)) || null;
}

/* ---------- Escribir (formato legible, un producto por línea) ---------- */
function linea(obj) {
  return '{ ' + Object.keys(obj).map((k) => {
    const v = obj[k];
    const val = Array.isArray(v) ? '[ ' + v.map((x) => JSON.stringify(x)).join(', ') + ' ]' : JSON.stringify(v);
    return JSON.stringify(k) + ': ' + val;
  }).join(', ') + ' }';
}
function formatearProductos(doc) {
  const otros = Object.keys(doc).filter((k) => k !== 'productos');
  return '{\n' + otros.map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(doc[k]) + ',\n').join('') +
    '  "productos": [\n' + doc.productos.map((p) => '    ' + linea(p)).join(',\n') + '\n  ]\n}\n';
}
function formatearCategorias(doc) {
  const otros = Object.keys(doc).filter((k) => k !== 'categorias');
  return '{\n' + otros.map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(doc[k]) + ',\n').join('') +
    '  "categorias": [\n' + doc.categorias.map((c) =>
      '    { "id": ' + JSON.stringify(c.id) + ', "nombre": ' + JSON.stringify(c.nombre) + ', "filtros": [\n' +
      c.filtros.map((f) => '        ' + linea({ campo: f.campo, etiqueta: f.etiqueta, opciones: f.opciones })).join(',\n') +
      '\n    ]}').join(',\n') + '\n  ]\n}\n';
}

/* ---------- Validar una categoría que llega del panel ---------- */
function validarCategoria(entrada, existentes) {
  if (!entrada || typeof entrada !== 'object') throw new Aviso('Faltan los datos de la categoría.');
  const nombre = texto(entrada.nombre, 40);
  if (!nombre) throw new Aviso('Poné un nombre para la categoría.');
  const previa = entrada.id ? existentes.find((c) => c.id === entrada.id) : null;
  if (entrada.id && !previa) throw new Aviso('Esa categoría ya no existe. Recargá la página.');
  if (slug(nombre) === 'gift-card') throw new Aviso('"Gift card" ya se usa en el sitio. Elegí otro nombre.');
  if (existentes.some((c) => c !== previa && slug(c.nombre) === slug(nombre))) throw new Aviso('Ya hay una categoría con ese nombre.');

  let id = previa ? previa.id : slug(nombre) || 'categoria';
  if (!previa) { const base = id; let n = 2; while (existentes.some((c) => c.id === id)) id = base + '-' + n++; }

  const filtrosIn = Array.isArray(entrada.filtros) ? entrada.filtros : [];
  if (!filtrosIn.length) throw new Aviso('Agregá al menos un filtro (por ejemplo "Tipo").');
  const usados = new Set();
  const filtros = filtrosIn.map((f) => {
    const etiqueta = texto(f && f.etiqueta, 30);
    if (!etiqueta) throw new Aviso('Hay un filtro sin nombre.');
    /* el campo de un filtro que ya existía no cambia (los productos lo usan) */
    const anterior = previa && f.campo ? previa.filtros.find((x) => x.campo === f.campo) : null;
    let campo = anterior ? anterior.campo : campoDe(etiqueta);
    if (!anterior) {
      if (RESERVADOS.indexOf(campo) !== -1) campo = campo + 'Filtro';
      const base = campo; let n = 2;
      while (usados.has(campo)) campo = base + n++;
    }
    if (usados.has(campo)) throw new Aviso('Hay dos filtros repetidos.');
    usados.add(campo);
    const vistos = new Set();
    const opciones = (Array.isArray(f.opciones) ? f.opciones : []).map((o) => texto(o, 40)).filter((o) => {
      if (!o || vistos.has(slug(o))) return false;
      vistos.add(slug(o)); return true;
    });
    if (!opciones.length) throw new Aviso('El filtro "' + etiqueta + '" necesita al menos una opción.');
    return { campo, etiqueta, opciones };
  });
  const etiquetas = new Set();
  filtros.forEach((f) => {
    if (etiquetas.has(slug(f.etiqueta))) throw new Aviso('Hay dos filtros que se llaman "' + f.etiqueta + '".');
    etiquetas.add(slug(f.etiqueta));
  });
  return { previa, categoria: { id, nombre, filtros } };
}

/* Aplica a los productos los cambios de una categoría: nombre nuevo,
   opciones renombradas, opciones o filtros borrados. Devuelve cuántos tocó. */
function cascada(productos, previa, nueva, renombres) {
  if (!previa) return 0;
  let tocados = 0;
  productos.forEach((p) => {
    if (p.cat !== previa.nombre) return;
    const antes = JSON.stringify(p);
    p.cat = nueva.nombre;
    if (Array.isArray(p.materiales) && !p.material) { p.material = p.materiales; }
    delete p.materiales;
    previa.filtros.forEach((fv) => {
      const fn = nueva.filtros.find((x) => x.campo === fv.campo);
      if (!fn) { delete p[fv.campo]; return; }
      const ren = (renombres && renombres[fv.campo]) || {};
      const vals = valoresDe(p, fv.campo).map((v) => {
        const actual = opcionDe(fv, v) || v;
        return Object.prototype.hasOwnProperty.call(ren, actual) ? ren[actual] : actual;
      }).map((v) => (v && fn.opciones.indexOf(v) !== -1 ? v : null)).filter(Boolean);
      const unicos = vals.filter((v, i) => vals.indexOf(v) === i);
      if (!unicos.length) delete p[fv.campo];
      else p[fv.campo] = unicos.length === 1 ? unicos[0] : unicos;
    });
    if (JSON.stringify(p) !== antes) tocados++;
  });
  return tocados;
}

/* ---------- Validar un producto que llega del panel ---------- */
function validarProducto(entrada, categorias, productos) {
  if (!entrada || typeof entrada !== 'object') throw new Aviso('Faltan los datos del producto.');
  const previo = entrada.id ? productos.find((p) => p.id === entrada.id) : null;
  if (entrada.id && !previo) throw new Aviso('Ese producto ya no existe. Recargá la página.');
  const esGift = previo && previo.lista === 'gift';

  const nombre = texto(entrada.nombre, 80);
  if (!nombre) throw new Aviso('Poné un nombre para el producto.');

  let cat, categoria = null;
  if (esGift) cat = previo.cat;
  else {
    categoria = categorias.find((c) => c.nombre === entrada.cat || c.id === entrada.cat);
    if (!categoria) throw new Aviso('Elegí una categoría.');
    cat = categoria.nombre;
  }

  const num = (v, etiqueta, entero) => {
    if (v === '' || v == null) return null;
    const n = Number(String(v).replace(/\./g, '').replace(',', '.'));
    if (!isFinite(n) || n < 0) throw new Aviso('Revisá el ' + etiqueta + ': tiene que ser un número.');
    return entero ? Math.floor(n) : Math.round(n);
  };
  const precio = num(entrada.precio, 'precio');
  const stock = num(entrada.stock, 'stock', true);
  const desc = texto(entrada.desc, 500);
  const badge = entrada.badge === 'NUEVO' ? 'NUEVO' : '';
  const destacado = !!entrada.destacado;

  const fotos = (Array.isArray(entrada.fotos) ? entrada.fotos : []).map(String);
  if (!fotos.length) throw new Aviso('Agregá al menos una foto.');
  fotos.forEach((f) => { if (!/^img\/[a-z0-9/_.-]+\.webp$/i.test(f) || f.indexOf('..') !== -1) throw new Aviso('Hay una foto inválida. Sacala y volvé a subirla.'); });

  let id = previo ? previo.id : slug(nombre) || 'producto';
  if (!previo) { const base = id; let n = 2; while (productos.some((p) => p.id === id)) id = base + '-' + n++; }

  const p = { id, nombre, cat };
  if (categoria) {
    categoria.filtros.forEach((f) => {
      const vals = (Array.isArray(entrada[f.campo]) ? entrada[f.campo] : entrada[f.campo] ? [entrada[f.campo]] : [])
        .map((v) => {
          const o = opcionDe(f, v);
          if (!o) throw new Aviso('"' + v + '" no es una opción de ' + f.etiqueta + '.');
          return o;
        });
      const unicos = vals.filter((v, i) => vals.indexOf(v) === i);
      if (unicos.length) p[f.campo] = unicos.length === 1 ? unicos[0] : unicos;
    });
  }
  Object.assign(p, { precio, stock, desc, fotos, badge, destacado, lista: esGift ? 'gift' : 'tienda' });
  return { previo, producto: p };
}

/* Fotos subidas desde el panel que ya nadie usa (para borrarlas del repo) */
function fotosHuerfanas(rutas, productos, configTxt) {
  const usadas = new Set();
  productos.forEach((p) => (p.fotos || []).forEach((f) => usadas.add(f)));
  return rutas.filter((r, i) => rutas.indexOf(r) === i && r.startsWith(CARPETA_FOTOS) && !usadas.has(r) && (configTxt || '').indexOf(r) === -1);
}
function chica(ruta) { return ruta.replace(/\.webp$/, '-480.webp'); }

module.exports = {
  RUTA_PRODUCTOS, RUTA_CATEGORIAS, RUTA_CONFIG, CARPETA_FOTOS,
  slug, leerProductos, leerCategorias, formatearProductos, formatearCategorias,
  validarCategoria, validarProducto, cascada, valoresDe, opcionDe, fotosHuerfanas, chica
};
