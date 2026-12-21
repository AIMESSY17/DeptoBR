/* =========================================================
   DeptoBR · Panel /admin
   Productos y categorías. Guarda vía /api/* (que escribe en el
   repo de GitHub y Vercel publica solo en 1-2 minutos).
   ========================================================= */
(function () {
  'use strict';

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var MSG_GUARDADO = 'Guardado — el sitio se actualiza solo en 1-2 minutos';
  var MSG_BORRADO = 'Eliminado — el sitio se actualiza solo en 1-2 minutos';

  var estado = { productos: [], categorias: [], tab: 'productos', busqueda: '' };
  var ed = null;          /* lo que se está editando en la hoja */
  var foto = 0;           /* contador para claves de fotos */

  /* ---------- Utilidades ---------- */
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function sinTildes(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function slug(t) { return sinTildes(t).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
  var numero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
  function precio(n) { return typeof n === 'number' ? '$' + numero.format(n) : 'Sin precio'; }
  function chica(src) { return '/' + src.replace(/(-1600)?\.webp$/, '-480.webp'); }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }

  function categoriaDe(nombre) { return estado.categorias.filter(function (c) { return c.nombre === nombre; })[0] || null; }
  /* Valores del producto en un filtro (string o array; acepta valores viejos) */
  function valoresDe(p, f) {
    var v = p[f.campo];
    if (f.campo === 'material' && Array.isArray(p.materiales) && p.materiales.length) v = p.materiales;
    var lista = v == null || v === '' ? [] : Array.isArray(v) ? v : [v];
    return lista.map(function (x) {
      var s = slug(x);
      return f.opciones.filter(function (o) { return o === x; })[0] ||
        f.opciones.filter(function (o) { return slug(o) === s; })[0] ||
        f.opciones.filter(function (o) { return slug(o).slice(-s.length - 1) === '-' + s; })[0] || x;
    });
  }
  function productosDe(cat) { return estado.productos.filter(function (p) { return p.cat === cat.nombre; }); }
  function usanOpcion(cat, f, opcion) {
    return productosDe(cat).filter(function (p) { return valoresDe(p, f).indexOf(opcion) !== -1; }).length;
  }

  /* ---------- Avisos ---------- */
  var tToast = null;
  function toast(texto, error) {
    var t = $('#toast');
    clearTimeout(tToast);
    t.textContent = texto;
    t.classList.toggle('toast--error', !!error);
    t.hidden = false;
    tToast = setTimeout(function () { t.hidden = true; }, error ? 5000 : 3500);
  }
  /* Pregunta tipo iPhone. Devuelve una promesa con true / false. */
  function preguntar(titulo, texto, si, opciones) {
    opciones = opciones || {};
    var a = $('#alerta');
    $('#alerta-titulo').textContent = titulo;
    $('#alerta-texto').textContent = texto || '';
    $('#alerta-texto').hidden = !texto;
    $('#alerta-si').textContent = si || 'Aceptar';
    $('#alerta-no').hidden = !!opciones.soloAceptar;
    $('.alerta__botones').classList.toggle('alerta__botones--uno', !!opciones.soloAceptar);
    a.classList.toggle('alerta--peligro', !!opciones.peligro);
    var antes = document.activeElement;
    a.hidden = false;
    $('#alerta-si').focus();
    return new Promise(function (ok) {
      function cerrar(v) {
        a.hidden = true;
        $('#alerta-si').onclick = $('#alerta-no').onclick = null;
        document.removeEventListener('keydown', tecla, true);
        if (antes && document.contains(antes)) antes.focus();
        ok(v);
      }
      function tecla(e) { if (e.key === 'Escape') { e.stopPropagation(); cerrar(false); } }
      document.addEventListener('keydown', tecla, true);
      $('#alerta-si').onclick = function () { cerrar(true); };
      $('#alerta-no').onclick = function () { cerrar(false); };
    });
  }

  /* ---------- API ---------- */
  function api(metodo, url, datos) {
    var op = { method: metodo, credentials: 'same-origin', headers: {} };
    if (datos !== undefined) { op.headers['Content-Type'] = 'application/json'; op.body = JSON.stringify(datos); }
    return fetch(url, op).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && url.indexOf('admin-login') === -1) { mostrarLogin(); throw new Error(j.error || 'Tu sesión terminó. Volvé a entrar.'); }
        if (r.status === 413) throw new Error('La foto es demasiado pesada. Probá con otra.');
        if (!r.ok) throw new Error(j.error || 'No se pudo guardar. Probá de nuevo en un rato.');
        return j;
      });
    }, function () { throw new Error('Sin conexión. Revisá internet y probá de nuevo.'); });
  }

  /* =========================================================
     Entrar / salir
     ========================================================= */
  function mostrarLogin() {
    cerrarHoja(true);
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#login-clave').value = '';
    $('#login-clave').focus();
  }
  function mostrarApp() {
    $('#login').hidden = true;
    $('#app').hidden = false;
    cargar();
  }
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('#login-btn'), err = $('#login-error');
    btn.disabled = true; err.hidden = true;
    api('POST', '/api/admin-login', { password: $('#login-clave').value }).then(mostrarApp, function (e) {
      err.textContent = e.message; err.hidden = false;
      $('#login-clave').select();
    }).then(function () { btn.disabled = false; });
  });
  $('#salir').addEventListener('click', function () {
    api('DELETE', '/api/admin-login').catch(function () {}).then(mostrarLogin);
  });

  function cargar() {
    $('#lista-productos').innerHTML = '<li class="vacio">Cargando…</li>';
    $('#lista-categorias').innerHTML = '<p class="vacio">Cargando…</p>';
    Promise.all([api('GET', '/api/productos'), api('GET', '/api/categorias')]).then(function (r) {
      estado.productos = r[0].productos || [];
      estado.categorias = r[1].categorias || [];
      pintar();
    }, function (e) {
      $('#lista-productos').innerHTML = '<li class="vacio">' + esc(e.message) + '</li>';
      $('#lista-categorias').innerHTML = '';
    });
  }

  /* =========================================================
     Tabs
     ========================================================= */
  function irTab(t) {
    estado.tab = t;
    ['productos', 'categorias'].forEach(function (x) {
      $('#tab-' + x).setAttribute('aria-selected', String(x === t));
      $('#sec-' + x).hidden = x !== t;
    });
  }
  $('#tab-productos').addEventListener('click', function () { irTab('productos'); });
  $('#tab-categorias').addEventListener('click', function () { irTab('categorias'); });
  $('.tabs').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    var t = estado.tab === 'productos' ? 'categorias' : 'productos';
    irTab(t); $('#tab-' + t).focus();
  });

  function pintar() { pintarProductos(); pintarCategorias(); }

  /* =========================================================
     Lista de productos
     ========================================================= */
  function pintarProductos() {
    var q = sinTildes(estado.busqueda.trim());
    var lista = estado.productos.filter(function (p) { return !q || sinTildes(p.nombre).indexOf(q) !== -1; });
    $('#lista-productos').innerHTML = lista.length ? lista.map(function (p) {
      var sub = [p.cat, p.lista === 'gift' ? precio(p.precio) : precio(p.precio), typeof p.stock === 'number' ? (p.stock > 0 ? 'Stock ' + p.stock : 'Agotado') : 'Sin límite'];
      return '<li class="fila">' +
        '<img class="fila__foto" src="' + esc(chica(p.fotos[0] || '')) + '" alt="" loading="lazy" width="56" height="70">' +
        '<div class="fila__datos">' +
          '<span class="fila__nombre">' + esc(p.nombre) + '</span>' +
          '<span class="fila__sub">' + esc(sub.join(' · ')) + (p.destacado ? '<span class="etq">DESTACADO</span>' : '') + (p.badge ? '<span class="etq">' + esc(p.badge) + '</span>' : '') + '</span>' +
        '</div>' +
        '<div class="fila__acciones">' +
          '<button class="link" type="button" data-editar="' + esc(p.id) + '" aria-label="Editar ' + esc(p.nombre) + '">Editar</button>' +
          '<button class="link link--rojo" type="button" data-borrar="' + esc(p.id) + '" aria-label="Eliminar ' + esc(p.nombre) + '">Eliminar</button>' +
        '</div>' +
      '</li>';
    }).join('') : '<li class="vacio">' + (q ? 'No hay productos con ese nombre.' : 'Todavía no hay productos.') + '</li>';
  }
  $('#buscar').addEventListener('input', function (e) { estado.busqueda = e.target.value; pintarProductos(); });
  $('#lista-productos').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var p = estado.productos.filter(function (x) { return x.id === (b.getAttribute('data-editar') || b.getAttribute('data-borrar')); })[0];
    if (!p) return;
    if (b.hasAttribute('data-editar')) editarProducto(p);
    else borrarProducto(p);
  });

  function borrarProducto(p) {
    preguntar('¿Eliminar “' + p.nombre + '”?', 'Deja de verse en el sitio. No se puede deshacer.', 'Eliminar', { peligro: true }).then(function (si) {
      if (!si) return;
      api('DELETE', '/api/productos?id=' + encodeURIComponent(p.id)).then(function (r) {
        estado.productos = r.productos;
        pintar();
        toast(MSG_BORRADO);
      }, function (e) { toast(e.message, true); });
    });
  }

  /* =========================================================
     Lista de categorías
     ========================================================= */
  function pintarCategorias() {
    $('#lista-categorias').innerHTML = estado.categorias.length ? estado.categorias.map(function (c) {
      var n = productosDe(c).length;
      return '<article class="cat">' +
        '<div class="cat__cabeza"><h3 class="cat__nombre">' + esc(c.nombre) + '</h3><span class="cat__n">' + plural(n, 'producto', 'productos') + '</span></div>' +
        c.filtros.map(function (f) {
          return '<div class="cat__filtro"><span class="cat__etiqueta">' + esc(f.etiqueta) + '</span>' +
            '<div class="cat__ops">' + f.opciones.map(function (o) {
              var u = usanOpcion(c, f, o);
              return '<span class="op">' + esc(o) + (u ? ' <span class="op__n">' + u + '</span>' : '') + '</span>';
            }).join('') + '</div></div>';
        }).join('') +
        '<div class="cat__acciones">' +
          '<button class="link" type="button" data-editar-cat="' + esc(c.id) + '" aria-label="Editar ' + esc(c.nombre) + '">Editar filtros y opciones</button>' +
          '<button class="link link--rojo" type="button" data-borrar-cat="' + esc(c.id) + '" aria-label="Eliminar ' + esc(c.nombre) + '">Eliminar</button>' +
        '</div>' +
      '</article>';
    }).join('') : '<p class="vacio">Todavía no hay categorías.</p>';
  }
  $('#lista-categorias').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var id = b.getAttribute('data-editar-cat') || b.getAttribute('data-borrar-cat');
    var c = estado.categorias.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    if (b.hasAttribute('data-editar-cat')) editarCategoria(c);
    else borrarCategoria(c);
  });

  function borrarCategoria(c) {
    var n = productosDe(c).length;
    if (n) {
      preguntar('No se puede eliminar ' + c.nombre, 'Tiene ' + plural(n, 'producto', 'productos') + '. Primero cambialos de categoría o eliminalos.', 'Entendido', { soloAceptar: true });
      return;
    }
    preguntar('¿Eliminar la categoría “' + c.nombre + '”?', 'No tiene productos. No se puede deshacer.', 'Eliminar', { peligro: true }).then(function (si) {
      if (!si) return;
      api('DELETE', '/api/categorias?id=' + encodeURIComponent(c.id)).then(function (r) {
        estado.categorias = r.categorias;
        pintar();
        toast(MSG_BORRADO);
      }, function (e) { toast(e.message, true); });
    });
  }

  /* =========================================================
     Hoja de edición
     ========================================================= */
  var hoja = $('#hoja'), form = $('#hoja-form'), origenFoco = null, snapshot = '';
  function abrirHoja(titulo) {
    $('#hoja-titulo').textContent = titulo;
    origenFoco = document.activeElement;
    $('#velo').hidden = false;
    hoja.hidden = false;
    form.scrollTop = 0;
    document.documentElement.classList.add('bloqueado');
    snapshot = JSON.stringify(leerEd());
    var primero = form.querySelector('input, select, textarea');
    if (primero) primero.focus({ preventScroll: true });
  }
  function cerrarHoja(sinPreguntar) {
    if (hoja.hidden) return Promise.resolve();
    var cambio = ed && JSON.stringify(leerEd()) !== snapshot;
    var seguir = sinPreguntar || !cambio ? Promise.resolve(true) : preguntar('¿Salir sin guardar?', 'Los cambios se pierden.', 'Salir', { peligro: true });
    return seguir.then(function (si) {
      if (!si) return;
      hoja.hidden = true;
      $('#velo').hidden = true;
      document.documentElement.classList.remove('bloqueado');
      if (ed && ed.fotos) ed.fotos.forEach(function (f) { if (f.preview && f.preview.indexOf('blob:') === 0) URL.revokeObjectURL(f.preview); });
      ed = null;
      form.innerHTML = '';
      if (origenFoco && document.contains(origenFoco)) origenFoco.focus();
    });
  }
  function leerEd() {
    if (!ed) return null;
    if (ed.tipo === 'producto') leerFormProducto();
    var copia = JSON.parse(JSON.stringify(ed));
    if (copia.fotos) copia.fotos = copia.fotos.map(function (f) { return f.ruta || f.clave; });
    return copia;
  }
  $('#hoja-cancelar').addEventListener('click', function () { cerrarHoja(); });
  $('#velo').addEventListener('click', function () { cerrarHoja(); });
  $('#hoja-guardar').addEventListener('click', function () { guardar(); });
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  document.addEventListener('keydown', function (e) {
    if (hoja.hidden || !$('#alerta').hidden) return;
    if (e.key === 'Escape') { cerrarHoja(); return; }
    if (e.key !== 'Tab') return;
    var f = $$('button:not([disabled]), input:not([type="file"]), select, textarea, [tabindex="0"]', hoja).filter(function (el) { return el.offsetParent !== null; });
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });

  function guardar() {
    if (!ed) return;
    if (ed.tipo === 'producto') guardarProducto();
    else guardarCategoria();
  }
  function ocupado(si) {
    var b = $('#hoja-guardar');
    b.disabled = si;
    b.textContent = si ? 'Guardando…' : 'Guardar';
  }

  /* =========================================================
     Editor de producto
     ========================================================= */
  $('#nuevo-producto').addEventListener('click', function () { editarProducto(null); });

  function editarProducto(p) {
    if (!p && !estado.categorias.length) {
      preguntar('Primero creá una categoría', 'Los productos van dentro de una categoría (ej. Joyas).', 'Entendido', { soloAceptar: true });
      return;
    }
    var cat = p ? p.cat : estado.categorias[0].nombre;
    var c = categoriaDe(cat);
    var valores = {};
    if (c && p) c.filtros.forEach(function (f) { valores[f.campo] = valoresDe(p, f).filter(function (v) { return f.opciones.indexOf(v) !== -1; }); });
    ed = {
      tipo: 'producto',
      id: p ? p.id : null,
      esGift: !!(p && p.lista === 'gift'),
      nombre: p ? p.nombre : '',
      cat: cat,
      valores: valores,
      precio: p && typeof p.precio === 'number' ? String(p.precio) : '',
      stock: p && typeof p.stock === 'number' ? String(p.stock) : '',
      desc: p ? p.desc || '' : '',
      destacado: p ? !!p.destacado : false,
      badge: p ? p.badge || '' : '',
      fotos: (p ? p.fotos : []).map(function (r) { return { clave: 'f' + (++foto), ruta: r, preview: chica(r), estado: 'ok' }; })
    };
    form.innerHTML =
      '<div class="campo"><label class="campo__label" for="p-nombre">Nombre</label>' +
        '<input class="campo__input" id="p-nombre" maxlength="80" autocomplete="off" value="' + esc(ed.nombre) + '"></div>' +
      '<div class="campo"><label class="campo__label" for="p-cat">Categoría</label>' +
        (ed.esGift
          ? '<input class="campo__input" id="p-cat" value="' + esc(ed.cat) + '" disabled>'
          : '<select class="campo__input" id="p-cat">' + estado.categorias.map(function (x) {
              return '<option value="' + esc(x.nombre) + '"' + (x.nombre === ed.cat ? ' selected' : '') + '>' + esc(x.nombre) + '</option>';
            }).join('') + '</select>') +
      '</div>' +
      '<div id="p-filtros" class="campo" style="gap:20px"></div>' +
      '<div class="campo--doble">' +
        '<div class="campo"><label class="campo__label" for="p-precio">Precio</label>' +
          '<input class="campo__input" id="p-precio" inputmode="numeric" placeholder="Ej. 15000" value="' + esc(ed.precio) + '"></div>' +
        '<div class="campo"><label class="campo__label" for="p-stock">Stock</label>' +
          '<input class="campo__input" id="p-stock" inputmode="numeric" placeholder="' + (ed.esGift ? 'Sin límite' : 'Ej. 5') + '" value="' + esc(ed.stock) + '"></div>' +
      '</div>' +
      '<p class="campo__ayuda" style="margin-top:-12px">Sin precio se muestra “$ [precio]”. Stock 0 = AGOTADO.</p>' +
      '<div class="campo"><label class="campo__label" for="p-desc">Descripción</label>' +
        '<textarea class="campo__input" id="p-desc" maxlength="500" rows="3">' + esc(ed.desc) + '</textarea></div>' +
      '<label class="switch"><span>Destacado en la portada</span><input type="checkbox" id="p-destacado"' + (ed.destacado ? ' checked' : '') + '><span class="switch__pista" aria-hidden="true"></span></label>' +
      '<div class="campo"><span class="campo__label" id="t-badge">Etiqueta</span>' +
        '<div class="chips" role="group" aria-labelledby="t-badge">' +
          [['', 'Ninguna'], ['NUEVO', 'NUEVO']].map(function (b) {
            return '<button type="button" class="chip" data-badge="' + b[0] + '" aria-pressed="' + (ed.badge === b[0]) + '">' + b[1] + '</button>';
          }).join('') +
        '</div></div>' +
      '<div class="campo"><span class="campo__label">Fotos</span>' +
        '<label class="drop" id="p-drop" tabindex="0">' +
          '<span class="drop__texto">Arrastrá las fotos acá</span>' +
          '<span class="drop__sub">o tocá para elegirlas · tal cual salen del celu</span>' +
          '<input type="file" id="p-archivos" accept="image/*" multiple hidden>' +
        '</label>' +
        '<ul class="fotos" id="p-fotos"></ul>' +
        '<p class="campo__ayuda" id="p-fotos-ayuda"></p>' +
      '</div>';
    pintarFiltrosProducto();
    pintarFotos();
    abrirHoja(p ? 'Editar producto' : 'Nuevo producto');
  }

  function leerFormProducto() {
    if (!ed || ed.tipo !== 'producto' || !$('#p-nombre')) return;
    ed.nombre = $('#p-nombre').value;
    ed.precio = $('#p-precio').value;
    ed.stock = $('#p-stock').value;
    ed.desc = $('#p-desc').value;
    ed.destacado = $('#p-destacado').checked;
  }

  function pintarFiltrosProducto() {
    var caja = $('#p-filtros');
    var c = ed.esGift ? null : categoriaDe(ed.cat);
    caja.hidden = !c;
    if (!c) { caja.innerHTML = ''; return; }
    caja.innerHTML = c.filtros.map(function (f) {
      var sel = ed.valores[f.campo] || [];
      return '<div class="campo"><span class="campo__label" id="t-f-' + esc(f.campo) + '">' + esc(f.etiqueta) + '</span>' +
        '<div class="chips" role="group" aria-labelledby="t-f-' + esc(f.campo) + '">' + f.opciones.map(function (o) {
          return '<button type="button" class="chip" data-campo="' + esc(f.campo) + '" data-opcion="' + esc(o) + '" aria-pressed="' + (sel.indexOf(o) !== -1) + '">' + esc(o) + '</button>';
        }).join('') + '</div></div>';
    }).join('') + '<p class="campo__ayuda" style="margin-top:-12px">Tocá una opción por filtro. Si se vende en varias (ej. dorado y plateado), tocá todas: en el sitio se elige al comprar.</p>';
  }

  form.addEventListener('change', function (e) {
    if (!ed || ed.tipo !== 'producto') return;
    if (e.target.id === 'p-cat') {
      ed.cat = e.target.value;
      ed.valores = {};
      pintarFiltrosProducto();
    }
    if (e.target.id === 'p-archivos') { subirFotos(e.target.files); e.target.value = ''; }
  });
  form.addEventListener('click', function (e) {
    if (!ed) return;
    var b = e.target.closest('button');
    if (!b) return;
    if (ed.tipo === 'producto') {
      if (b.hasAttribute('data-opcion')) {
        var campo = b.getAttribute('data-campo'), o = b.getAttribute('data-opcion');
        var sel = ed.valores[campo] = ed.valores[campo] || [];
        var i = sel.indexOf(o);
        if (i === -1) sel.push(o); else sel.splice(i, 1);
        b.setAttribute('aria-pressed', String(i === -1));
        return;
      }
      if (b.hasAttribute('data-badge')) {
        ed.badge = b.getAttribute('data-badge');
        $$('[data-badge]', form).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        return;
      }
      if (b.hasAttribute('data-quitar-foto')) {
        var k = b.getAttribute('data-quitar-foto');
        ed.fotos = ed.fotos.filter(function (f) { return f.clave !== k; });
        pintarFotos();
        return;
      }
    } else {
      clickCategoria(b);
    }
  });

  /* ---------- Fotos: soltar, elegir, subir, ordenar ---------- */
  form.addEventListener('dragover', function (e) {
    var d = e.target.closest && e.target.closest('#p-drop');
    if (!d || !e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') === -1) return;
    e.preventDefault();
    d.classList.add('drop--sobre');
  });
  form.addEventListener('dragleave', function (e) {
    var d = e.target.closest && e.target.closest('#p-drop');
    if (d && !d.contains(e.relatedTarget)) d.classList.remove('drop--sobre');
  });
  form.addEventListener('drop', function (e) {
    var d = e.target.closest && e.target.closest('#p-drop');
    if (!d) return;
    e.preventDefault();
    d.classList.remove('drop--sobre');
    subirFotos(e.dataTransfer.files);
  });
  /* que soltar una foto fuera de la caja no abra la imagen en el navegador */
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });
  form.addEventListener('keydown', function (e) {
    if (e.target.id === 'p-drop' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('#p-archivos').click(); }
  });

  function pintarFotos() {
    var ul = $('#p-fotos');
    if (!ul) return;
    ul.innerHTML = ed.fotos.map(function (f, i) {
      return '<li class="foto" data-clave="' + f.clave + '">' +
        '<img src="' + esc(f.preview) + '" alt="Foto ' + (i + 1) + '">' +
        (i === 0 ? '<span class="foto__principal">PRINCIPAL</span>' : '') +
        (f.estado === 'subiendo' ? '<span class="foto__estado">Subiendo…</span>' : '') +
        (f.estado === 'error' ? '<span class="foto__estado foto__estado--error">' + esc(f.error) + '</span>' : '') +
        '<button type="button" class="foto__quitar" data-quitar-foto="' + f.clave + '" aria-label="Sacar foto ' + (i + 1) + '">×</button>' +
      '</li>';
    }).join('');
    $('#p-fotos-ayuda').textContent = ed.fotos.length > 1 ? 'Arrastrá una foto para cambiar el orden. La primera es la principal.' : '';
  }

  /* Achica en el celu solo si la foto es muy pesada para mandarla (límite de 4 MB
     del servidor). El resize y el WebP final los hace el servidor. */
  function prepararFoto(file) {
    var leer = function (blob) {
      return new Promise(function (ok, mal) {
        var r = new FileReader();
        r.onload = function () { ok(r.result); };
        r.onerror = mal;
        r.readAsDataURL(blob);
      });
    };
    if (file.size <= 2.8 * 1024 * 1024 || !window.createImageBitmap) return leer(file);
    return createImageBitmap(file).then(function (bmp) {
      var max = 2400, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      var cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      return new Promise(function (ok) { cv.toBlob(ok, 'image/jpeg', 0.9); });
    }).then(leer, function () { return leer(file); });
  }

  function subirFotos(files) {
    if (!ed || ed.tipo !== 'producto') return;
    Array.prototype.forEach.call(files || [], function (file) {
      if (!/^image\//.test(file.type) && !/\.(heic|heif|jpe?g|png|webp)$/i.test(file.name)) {
        toast('“' + file.name + '” no es una foto.', true);
        return;
      }
      var f = { clave: 'f' + (++foto), ruta: null, preview: URL.createObjectURL(file), estado: 'subiendo' };
      var edActual = ed;
      ed.fotos.push(f);
      pintarFotos();
      prepararFoto(file).then(function (data) {
        leerFormProducto();
        return api('POST', '/api/fotos', { nombre: ed && ed.nombre, data: data });
      }).then(function (r) {
        f.ruta = r.ruta; f.sha = r.sha; f.sha480 = r.sha480; f.estado = 'ok';
      }, function (e) {
        f.estado = 'error'; f.error = e.message;
      }).then(function () { if (ed === edActual) pintarFotos(); });
    });
  }

  /* Reordenar arrastrando (mouse y dedo) */
  var arrastre = null;
  form.addEventListener('pointerdown', function (e) {
    var li = e.target.closest('.foto');
    if (!li || e.target.closest('button') || e.button > 0) return;
    arrastre = { li: li, x: e.clientX, y: e.clientY, activo: false, id: e.pointerId };
    li.setPointerCapture(e.pointerId);
  });
  form.addEventListener('pointermove', function (e) {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    if (!arrastre.activo) {
      if (Math.abs(e.clientX - arrastre.x) + Math.abs(e.clientY - arrastre.y) < 8) return;
      arrastre.activo = true;
      arrastre.li.classList.add('foto--arrastrando');
    }
    var bajo = document.elementFromPoint(e.clientX, e.clientY);
    var otro = bajo && bajo.closest('.foto');
    if (!otro || otro === arrastre.li) return;
    var ul = otro.parentNode, hijos = Array.prototype.slice.call(ul.children);
    var antes = hijos.indexOf(arrastre.li) > hijos.indexOf(otro);
    ul.insertBefore(arrastre.li, antes ? otro : otro.nextSibling);
  });
  function soltar(e) {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    var activo = arrastre.activo;
    arrastre.li.classList.remove('foto--arrastrando');
    arrastre = null;
    if (!activo) return;
    var orden = $$('#p-fotos .foto').map(function (li) { return li.getAttribute('data-clave'); });
    ed.fotos.sort(function (a, b) { return orden.indexOf(a.clave) - orden.indexOf(b.clave); });
    pintarFotos();
  }
  form.addEventListener('pointerup', soltar);
  form.addEventListener('pointercancel', soltar);

  function guardarProducto() {
    leerFormProducto();
    var falta = !ed.nombre.trim() ? 'Poné un nombre para el producto.'
      : ed.fotos.some(function (f) { return f.estado === 'subiendo'; }) ? 'Esperá a que terminen de subir las fotos.'
      : ed.fotos.some(function (f) { return f.estado === 'error'; }) ? 'Sacá las fotos que no se pudieron subir.'
      : !ed.fotos.length ? 'Agregá al menos una foto.' : '';
    if (falta) { toast(falta, true); return; }
    var producto = {
      id: ed.id || undefined,
      nombre: ed.nombre,
      cat: ed.cat,
      precio: ed.precio,
      stock: ed.stock,
      desc: ed.desc,
      destacado: ed.destacado,
      badge: ed.badge,
      fotos: ed.fotos.map(function (f) { return f.ruta; })
    };
    Object.keys(ed.valores).forEach(function (k) { producto[k] = ed.valores[k]; });
    var nuevas = {};
    ed.fotos.forEach(function (f) { if (f.sha) nuevas[f.ruta] = { sha: f.sha, sha480: f.sha480 }; });
    ocupado(true);
    api('POST', '/api/productos', { producto: producto, nuevas: nuevas }).then(function (r) {
      estado.productos = r.productos;
      pintar();
      cerrarHoja(true);
      toast(MSG_GUARDADO);
    }, function (e) { toast(e.message, true); }).then(function () { ocupado(false); });
  }

  /* =========================================================
     Editor de categoría
     ========================================================= */
  $('#nueva-categoria').addEventListener('click', function () { editarCategoria(null); });

  function editarCategoria(c) {
    ed = {
      tipo: 'categoria',
      id: c ? c.id : null,
      original: c,
      nombre: c ? c.nombre : '',
      filtros: c ? c.filtros.map(function (f) {
        return { campo: f.campo, etiqueta: f.etiqueta, opciones: f.opciones.map(function (o) { return { valor: o, orig: o }; }) };
      }) : [{ campo: null, etiqueta: 'Tipo', opciones: [] }]
    };
    pintarFormCategoria();
    abrirHoja(c ? 'Editar categoría' : 'Nueva categoría');
  }

  function pintarFormCategoria(foco) {
    form.innerHTML =
      '<div class="campo"><label class="campo__label" for="c-nombre">Nombre de la categoría</label>' +
        '<input class="campo__input" id="c-nombre" maxlength="40" placeholder="Ej. Carteras" autocomplete="off" value="' + esc(ed.nombre) + '"></div>' +
      '<div class="campo"><span class="campo__label">Filtros</span>' +
        '<p class="campo__ayuda">Con qué se filtra en el sitio (ej. Tipo, Material) y sus opciones.</p></div>' +
      ed.filtros.map(function (f, i) {
        return '<fieldset class="filtro" style="margin:0">' +
          '<div class="campo"><label class="campo__label" for="c-f-' + i + '">Nombre del filtro</label>' +
            '<input class="campo__input" id="c-f-' + i + '" data-f="' + i + '" maxlength="30" placeholder="Ej. Tipo" autocomplete="off" value="' + esc(f.etiqueta) + '"></div>' +
          '<div class="campo"><span class="campo__label">Opciones</span>' +
            '<ul class="filtro__ops">' + f.opciones.map(function (o, j) {
              return '<li class="filtro__op">' +
                '<input class="campo__input" data-f="' + i + '" data-o="' + j + '" maxlength="40" aria-label="Opción ' + (j + 1) + ' de ' + esc(f.etiqueta) + '" value="' + esc(o.valor) + '">' +
                '<button type="button" class="cuadrado" data-quitar-op="' + i + '-' + j + '" aria-label="Eliminar opción ' + esc(o.valor) + '">×</button>' +
              '</li>';
            }).join('') +
              '<li class="filtro__op">' +
                '<input class="campo__input" id="c-nueva-' + i + '" data-nueva="' + i + '" maxlength="40" placeholder="Nueva opción" aria-label="Nueva opción para ' + esc(f.etiqueta) + '" enterkeyhint="done">' +
                '<button type="button" class="cuadrado cuadrado--pri" data-sumar-op="' + i + '" aria-label="Agregar opción">+</button>' +
              '</li>' +
            '</ul></div>' +
          '<div class="filtro__pie"><button type="button" class="link link--rojo" data-quitar-filtro="' + i + '">Eliminar filtro</button></div>' +
        '</fieldset>';
      }).join('') +
      '<button type="button" class="btn btn--sec btn--ancho" data-sumar-filtro>+ AGREGAR FILTRO</button>';
    if (foco) { var el = $(foco, form); if (el) el.focus(); }
  }

  form.addEventListener('input', function (e) {
    if (!ed || ed.tipo !== 'categoria') return;
    var t = e.target;
    if (t.id === 'c-nombre') ed.nombre = t.value;
    else if (t.hasAttribute('data-o')) ed.filtros[+t.getAttribute('data-f')].opciones[+t.getAttribute('data-o')].valor = t.value;
    else if (t.hasAttribute('data-f')) ed.filtros[+t.getAttribute('data-f')].etiqueta = t.value;
  });
  form.addEventListener('keydown', function (e) {
    if (ed && ed.tipo === 'categoria' && e.key === 'Enter' && e.target.hasAttribute('data-nueva')) {
      e.preventDefault();
      sumarOpcion(+e.target.getAttribute('data-nueva'));
    }
  });

  function sumarOpcion(i) {
    var input = $('#c-nueva-' + i), v = input.value.trim();
    if (!v) { input.focus(); return; }
    var f = ed.filtros[i];
    if (f.opciones.some(function (o) { return slug(o.valor) === slug(v); })) { toast('“' + v + '” ya está en ' + (f.etiqueta || 'este filtro') + '.', true); return; }
    f.opciones.push({ valor: v, orig: null });
    pintarFormCategoria('#c-nueva-' + i);
  }

  /* Cuántos productos de esta categoría usan una opción (por su valor original) */
  function usosOriginal(campo, orig) {
    var c = ed.original;
    if (!c || !campo || !orig) return 0;
    var f = c.filtros.filter(function (x) { return x.campo === campo; })[0];
    return f ? usanOpcion(c, f, orig) : 0;
  }

  function clickCategoria(b) {
    if (b.hasAttribute('data-sumar-op')) { sumarOpcion(+b.getAttribute('data-sumar-op')); return; }
    if (b.hasAttribute('data-sumar-filtro')) {
      ed.filtros.push({ campo: null, etiqueta: '', opciones: [] });
      pintarFormCategoria('#c-f-' + (ed.filtros.length - 1));
      return;
    }
    if (b.hasAttribute('data-quitar-op')) {
      var ij = b.getAttribute('data-quitar-op').split('-'), f = ed.filtros[+ij[0]], o = f.opciones[+ij[1]];
      var n = usosOriginal(f.campo, o.orig);
      var quitar = function () { f.opciones.splice(+ij[1], 1); pintarFormCategoria('#c-nueva-' + ij[0]); };
      if (!n) { quitar(); return; }
      preguntar('“' + o.orig + '” se usa en ' + plural(n, 'producto', 'productos'),
        'Si la eliminás, ' + (n === 1 ? 'ese producto queda' : 'esos productos quedan') + ' sin ' + (f.etiqueta || 'este filtro').toLowerCase() + ' (' + (n === 1 ? 'sigue' : 'siguen') + ' en el sitio).',
        'Eliminar igual', { peligro: true }).then(function (si) { if (si) quitar(); });
      return;
    }
    if (b.hasAttribute('data-quitar-filtro')) {
      var i = +b.getAttribute('data-quitar-filtro'), fl = ed.filtros[i];
      if (ed.filtros.length === 1) { toast('La categoría necesita al menos un filtro.', true); return; }
      var usan = ed.original && fl.campo ? productosDe(ed.original).filter(function (p) {
        var fo = ed.original.filtros.filter(function (x) { return x.campo === fl.campo; })[0];
        return fo && valoresDe(p, fo).length;
      }).length : 0;
      var sacar = function () { ed.filtros.splice(i, 1); pintarFormCategoria(); };
      preguntar('¿Eliminar el filtro “' + (fl.etiqueta || 'sin nombre') + '”?',
        usan ? plural(usan, 'producto queda', 'productos quedan') + ' sin ese dato (' + (usan === 1 ? 'sigue' : 'siguen') + ' en el sitio).' : '',
        'Eliminar', { peligro: true }).then(function (si) { if (si) sacar(); });
    }
  }

  function guardarCategoria() {
    /* si quedó escrita una opción nueva sin tocar +, se suma */
    ed.filtros.forEach(function (f, i) {
      var inp = $('#c-nueva-' + i);
      if (inp && inp.value.trim() && !f.opciones.some(function (o) { return slug(o.valor) === slug(inp.value); })) f.opciones.push({ valor: inp.value.trim(), orig: null });
    });
    var falta = !ed.nombre.trim() ? 'Poné un nombre para la categoría.'
      : ed.filtros.some(function (f) { return !f.etiqueta.trim(); }) ? 'Hay un filtro sin nombre.'
      : ed.filtros.filter(function (f) { return !f.opciones.some(function (o) { return o.valor.trim(); }); }).map(function (f) { return 'Agregá al menos una opción a “' + f.etiqueta + '”.'; })[0] || '';
    if (falta) { toast(falta, true); return; }
    var renombres = {};
    var categoria = {
      id: ed.id || undefined,
      nombre: ed.nombre,
      filtros: ed.filtros.map(function (f) {
        if (f.campo) {
          f.opciones.forEach(function (o) {
            if (o.orig && o.valor.trim() && o.valor.trim() !== o.orig) (renombres[f.campo] = renombres[f.campo] || {})[o.orig] = o.valor.trim();
          });
        }
        return { campo: f.campo || undefined, etiqueta: f.etiqueta, opciones: f.opciones.map(function (o) { return o.valor; }).filter(function (v) { return v.trim(); }) };
      })
    };
    ocupado(true);
    api('POST', '/api/categorias', { categoria: categoria, renombres: renombres }).then(function (r) {
      estado.categorias = r.categorias;
      if (r.productos) estado.productos = r.productos;
      pintar();
      cerrarHoja(true);
      toast(MSG_GUARDADO);
    }, function (e) { toast(e.message, true); }).then(function () { ocupado(false); });
  }

  /* ---------- Inicio ---------- */
  api('GET', '/api/admin-login').then(function (r) { if (r.ok) mostrarApp(); else mostrarLogin(); }, mostrarLogin);
})();
