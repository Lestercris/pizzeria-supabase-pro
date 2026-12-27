/* auth.js lee estas variables globales para las peticiones autenticadas. */
window.SUPABASE_URL = 'https://afarkzyxssgcpmnquqdp.supabase.co';
window.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFmYXJrenl4c3NnY3BtbnF1cWRwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMxMzI2NTUsImV4cCI6MjEwODcwODY1NX0.J7gSycaeum0bUzx9tss5OM4WfPUt5BswqxnSEI0RgiY';

/* ============================================================
   TPV · Fase 1
   Caja, catálogo, cobro y ticket. Solo online.
   ============================================================ */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://afarkzyxssgcpmnquqdp.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFmYXJrenl4c3NnY3BtbnF1cWRwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMxMzI2NTUsImV4cCI6MjEwODcwODY1NX0.J7gSycaeum0bUzx9tss5OM4WfPUt5BswqxnSEI0RgiY';
  const ROLES = ['cajero', 'admin', 'super_admin'];
  const SERVICIO_LABEL = { barra: 'Barra', recoger: 'Recoger', mesa: 'Mesa', reparto: 'Reparto' };
  const METODO_LABEL = {
    efectivo: 'Efectivo',
    tarjeta: 'Tarjeta',
    bizum: 'Bizum',
    transferencia: 'Transferencia',
    vale: 'Vale',
    invitacion: 'Invitación',
    otro: 'Otro'
  };

  let sesionApp = null;
  let config = {
    servicios: ['barra', 'recoger', 'mesa', 'reparto'],
    metodos_pago: ['efectivo', 'tarjeta', 'bizum', 'transferencia', 'vale', 'invitacion']
  };
  let productos = [];
  let categoriaActual = 'Todas';
  let servicioActual = 'barra';
  let carrito = {};
  let sesionCaja = null;
  let resumenCaja = null;
  let pagos = [];
  let totalPago = 0;
  let idempotencyKey = null;
  let ultimaVenta = null;
  let ultimoCierre = null;
  let guardandoPago = false;
  let guardandoCierre = false;
  let toastTimer = null;
  let notaProductoId = null;
  let confirmarCallback = null;

  function $(id) { return document.getElementById(id); }

  function esc(valor) {
    return String(valor == null ? '' : valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function eur(valor) {
    const n = Number(valor);
    return (isFinite(n) ? n : 0).toLocaleString('es-ES', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }) + ' €';
  }

  function numero(valor) {
    const n = Number(String(valor == null ? '' : valor).replace(',', '.'));
    return isFinite(n) ? n : 0;
  }

  function redondear(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }

  function nuevoId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'tpv-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  }

  function fechaCorta(iso) {
    try {
      return new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
    } catch (e) { return ''; }
  }

  function toast(texto, tipo) {
    const t = $('tpv-toast');
    if (!t) return;
    t.textContent = texto;
    t.className = 'tpv-toast' + (tipo ? ' ' + tipo : '');
    t.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3200);
  }

  function sesionCaducada() {
    if (sesionApp) AuthGuard.clearSession();
    window.location.replace('admin.html');
  }

  function manejarError(error) {
    const mensaje = (error && error.message) ? error.message : 'Error inesperado';
    if (mensaje === 'SESION_CADUCADA' || (error && error.status === 401)) {
      sesionCaducada();
      return;
    }
    if (/caja abierta/i.test(mensaje)) {
      cargarSesion();
      return;
    }
    toast(mensaje, 'error');
  }

  async function rpc(nombre, payload) {
    const res = await AuthGuard.fetchWithAuth(SUPABASE_URL + '/rest/v1/rpc/' + nombre, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    if (!res.ok) {
      let datos = {};
      try { datos = await res.json(); } catch (e) { /* sin cuerpo */ }
      const error = new Error(datos.message || datos.error || ('Error ' + res.status));
      error.status = res.status;
      throw error;
    }
    const texto = await res.text();
    return texto ? JSON.parse(texto) : null;
  }

  async function leerJson(url) {
    const res = await AuthGuard.fetchWithAuth(url);
    if (!res.ok) {
      let datos = {};
      try { datos = await res.json(); } catch (e) { /* sin cuerpo */ }
      const error = new Error(datos.message || datos.error || ('Error ' + res.status));
      error.status = res.status;
      throw error;
    }
    return res.json();
  }

  function mostrarErrorGlobal(texto) {
    const caja = $('tpv-error-global');
    if (!caja) return;
    caja.innerHTML = '<span>' + esc(texto) + '</span><button type="button">Reintentar</button>';
    caja.hidden = false;
    const boton = caja.querySelector('button');
    if (boton) boton.addEventListener('click', function () { window.location.reload(); });
  }

  function mostrarErrorCatalogo(error) {
    const cont = $('tpv-productos');
    if (!cont) return;
    const detalle = error && error.message ? error.message : 'Error desconocido';
    cont.innerHTML = '<div class="tpv-vacio tpv-error-vacio">No se pudieron cargar los productos.<small>' + esc(detalle) + '</small><button type="button">Reintentar</button></div>';
    const boton = cont.querySelector('button');
    if (boton) boton.addEventListener('click', function () { window.location.reload(); });
  }

  /* ---------- Configuración y catálogo ---------- */

  async function cargarConfig() {
    try {
      const datos = await leerJson(SUPABASE_URL + '/rest/v1/tpv_config?select=clave,valor&clave=eq.general&limit=1');
      const valor = datos && datos[0] ? datos[0].valor : null;
      if (valor && typeof valor === 'object') {
        if (Array.isArray(valor.servicios) && valor.servicios.length) config.servicios = valor.servicios;
        if (Array.isArray(valor.metodos_pago) && valor.metodos_pago.length) config.metodos_pago = valor.metodos_pago;
      }
    } catch (e) {
      // Si la configuración no está creada, se usan los valores por defecto.
      if (e && e.message === 'SESION_CADUCADA') throw e;
    }
  }

  async function cargarProductos() {
    const datos = await leerJson(SUPABASE_URL + '/rest/v1/productos?select=*&disponible=eq.true&order=id.desc');
    productos = (Array.isArray(datos) ? datos : []).map(function (p) {
      let imagen = p.imagen_url || '';
      if (imagen && String(imagen).indexOf(',') !== -1) imagen = String(imagen).split(',')[0].trim();
      return {
        id: String(p.id),
        nombre: p.nombre || 'Producto',
        precio: Number(p.precio) || 0,
        categoria: String(p.categoria || 'Otros').trim() || 'Otros',
        imagen: imagen,
        descripcion: p.descripcion || ''
      };
    }).filter(function (p) { return p.precio > 0; });
    renderCategorias();
    renderProductos();
  }

  function renderCategorias() {
    const cont = $('tpv-categorias');
    if (!cont) return;
    const cats = ['Todas'];
    productos.forEach(function (p) {
      if (cats.indexOf(p.categoria) === -1) cats.push(p.categoria);
    });
    if (cats.indexOf(categoriaActual) === -1) categoriaActual = 'Todas';
    cont.innerHTML = cats.map(function (c) {
      return '<button type="button" class="tpv-categoria' + (c === categoriaActual ? ' activa' : '') + '" data-categoria="' + esc(c) + '">' + esc(c) + '</button>';
    }).join('');
  }

  function renderProductos() {
    const cont = $('tpv-productos');
    if (!cont) return;
    const texto = ($('tpv-buscar') && $('tpv-buscar').value ? $('tpv-buscar').value : '').trim().toLowerCase();
    const filtrados = productos.filter(function (p) {
      if (categoriaActual !== 'Todas' && p.categoria !== categoriaActual) return false;
      if (!texto) return true;
      return (p.nombre + ' ' + p.descripcion + ' ' + p.categoria).toLowerCase().indexOf(texto) !== -1;
    });

    if (!filtrados.length) {
      cont.innerHTML = '<p class="tpv-vacio">No hay productos que coincidan.</p>';
      return;
    }

    cont.innerHTML = filtrados.map(function (p) {
      const esImagenPropia = p.imagen && p.imagen.indexOf(SUPABASE_URL + '/storage/') === 0;
      const foto = p.imagen
        ? '<img src="' + esc(p.imagen) + '" alt="" loading="lazy"' + (esImagenPropia ? ' crossorigin="anonymous"' : '') + '>'
        : '🍕';
      return '<button type="button" class="tpv-producto" data-producto="' + esc(p.id) + '">' +
        '<div class="tpv-producto-foto">' + foto + '</div>' +
        '<div class="tpv-producto-info"><strong>' + esc(p.nombre) + '</strong><span>' + eur(p.precio) + '</span></div>' +
        '</button>';
    }).join('');
    ajustarImagenesProductos();
  }

  // Fotos horizontales de comida: llenan el marco. Fotos verticales,
  // cuadradas, promocionales o con fondo blanco: se ven completas con
  // margen arriba y abajo. La detección es automática al cargar la foto.
  function fondoBlanco(img) {
    try {
      const lienzo = document.createElement('canvas');
      const lado = 40;
      lienzo.width = lado;
      lienzo.height = lado;
      const ctx = lienzo.getContext('2d');
      ctx.drawImage(img, 0, 0, lado, lado);
      const datos = ctx.getImageData(0, 0, lado, lado).data;
      let borde = 0;
      let blanco = 0;
      const margen = Math.floor(lado * 0.15);

      for (let y = 0; y < lado; y++) {
        for (let x = 0; x < lado; x++) {
          if (x >= margen && x < lado - margen && y >= margen && y < lado - margen) continue;
          const i = (y * lado + x) * 4;
          borde++;
          if (datos[i] >= 240 && datos[i + 1] >= 240 && datos[i + 2] >= 240) blanco++;
        }
      }
      return borde > 0 && (blanco / borde) >= 0.65;
    } catch (e) {
      // Si el navegador no permite leer los píxeles, se usa la proporción.
      return false;
    }
  }

  function ajustarImagenProducto(img) {
    if (!img) return;
    const ancho = img.naturalWidth || img.width || 0;
    const alto = img.naturalHeight || img.height || 0;
    if (!ancho || !alto) return;
    const horizontal = (ancho / alto) >= 1.25;
    img.classList.toggle('tpv-img-cover', horizontal && !fondoBlanco(img));
  }

  function ajustarImagenesProductos() {
    const cont = $('tpv-productos');
    if (!cont) return;
    cont.querySelectorAll('.tpv-producto-foto img').forEach(function (img) {
      if (img.complete) {
        ajustarImagenProducto(img);
      } else {
        img.addEventListener('load', function () { ajustarImagenProducto(img); }, { once: true });
      }
    });
  }

  /* ---------- Servicio y campos ---------- */

  function renderServicios() {
    const cont = $('tpv-servicios');
    if (!cont) return;
    const servicios = config.servicios.filter(function (s) { return SERVICIO_LABEL[s]; });
    if (!servicios.length) servicios.push('barra');
    if (servicios.indexOf(servicioActual) === -1) servicioActual = servicios[0];
    cont.innerHTML = servicios.map(function (s) {
      return '<button type="button" class="tpv-servicio' + (s === servicioActual ? ' activo' : '') + '" data-servicio="' + esc(s) + '">' + esc(SERVICIO_LABEL[s]) + '</button>';
    }).join('');
    renderCamposServicio();
  }

  function renderCamposServicio() {
    const cont = $('tpv-campos-servicio');
    if (!cont) return;
    if (servicioActual === 'recoger') {
      cont.innerHTML =
        '<label class="tpv-campo">Nombre del cliente<input id="tpv-cliente-nombre" type="text" maxlength="100" autocomplete="off"></label>' +
        '<label class="tpv-campo">Teléfono<input id="tpv-cliente-telefono" type="tel" maxlength="30" inputmode="tel" autocomplete="off"></label>';
    } else if (servicioActual === 'mesa') {
      cont.innerHTML =
        '<label class="tpv-campo">Mesa<input id="tpv-mesa" type="text" maxlength="20" placeholder="Ej.: 4" autocomplete="off"></label>' +
        '<label class="tpv-campo">Nombre (opcional)<input id="tpv-cliente-nombre" type="text" maxlength="100" autocomplete="off"></label>';
    } else if (servicioActual === 'reparto') {
      cont.innerHTML =
        '<label class="tpv-campo">Nombre del cliente<input id="tpv-cliente-nombre" type="text" maxlength="100" autocomplete="off"></label>' +
        '<label class="tpv-campo">Teléfono<input id="tpv-cliente-telefono" type="tel" maxlength="30" inputmode="tel" autocomplete="off"></label>' +
        '<label class="tpv-campo">Dirección de entrega<input id="tpv-direccion" type="text" maxlength="250" autocomplete="off"></label>';
    } else {
      cont.innerHTML = '';
    }
    actualizarAyuda();
  }

  function seleccionarServicio(servicio) {
    if (!SERVICIO_LABEL[servicio]) return;
    servicioActual = servicio;
    renderServicios();
    actualizarAyuda();
  }

  /* ---------- Carrito ---------- */

  function totalCarrito() {
    return redondear(Object.keys(carrito).reduce(function (total, id) {
      return total + redondear(carrito[id].producto.precio * carrito[id].cantidad);
    }, 0));
  }

  function cantidadCarrito() {
    return Object.keys(carrito).reduce(function (total, id) { return total + carrito[id].cantidad; }, 0);
  }

  function agregarProducto(id) {
    if (!sesionCaja) {
      toast('Abre la caja antes de vender.', 'error');
      abrirModalCaja();
      return;
    }
    const producto = productos.find(function (p) { return p.id === String(id); });
    if (!producto) return;
    if (!carrito[producto.id]) carrito[producto.id] = { producto: producto, cantidad: 0, notas: '' };
    carrito[producto.id].cantidad++;
    renderCarrito();
  }

  function cambiarCantidad(id, delta) {
    if (!carrito[id]) return;
    carrito[id].cantidad += delta;
    if (carrito[id].cantidad <= 0) delete carrito[id];
    renderCarrito();
  }

  function cambiarNota(id) {
    if (!carrito[id]) return;
    notaProductoId = id;
    $('tpv-nota-producto').textContent = carrito[id].producto.nombre;
    $('tpv-nota-texto').value = carrito[id].notas || '';
    $('tpv-modal-nota').hidden = false;
    setTimeout(function () { $('tpv-nota-texto').focus(); }, 0);
  }

  function cerrarNota() {
    const modal = $('tpv-modal-nota');
    if (modal) modal.hidden = true;
    notaProductoId = null;
  }

  function guardarNota() {
    if (notaProductoId && carrito[notaProductoId]) {
      carrito[notaProductoId].notas = $('tpv-nota-texto').value.trim().slice(0, 200);
    }
    cerrarNota();
    renderCarrito();
  }

  function mostrarConfirmacion(titulo, mensaje, textoBoton, accion) {
    $('tpv-confirmar-titulo').textContent = titulo;
    $('tpv-confirmar-texto').textContent = mensaje;
    $('tpv-btn-confirmar-accion').textContent = textoBoton || 'Confirmar';
    confirmarCallback = typeof accion === 'function' ? accion : null;
    $('tpv-modal-confirmar').hidden = false;
  }

  function cerrarConfirmacion() {
    const modal = $('tpv-modal-confirmar');
    if (modal) modal.hidden = true;
    confirmarCallback = null;
  }

  function ejecutarConfirmacion() {
    const accion = confirmarCallback;
    cerrarConfirmacion();
    if (accion) accion();
  }

  function vaciarCarrito() {
    if (!Object.keys(carrito).length) return;
    mostrarConfirmacion('Vaciar ticket', 'Se quitarán todos los productos del ticket actual.', 'Vaciar', function () {
      carrito = {};
      renderCarrito();
    });
  }

  function renderCarrito() {
    const cont = $('tpv-ticket-items');
    if (!cont) return;
    const ids = Object.keys(carrito);

    if (!ids.length) {
      cont.innerHTML = '<p class="tpv-ticket-vacio">Añade productos para empezar.</p>';
    } else {
      cont.innerHTML = ids.map(function (id) {
        const item = carrito[id];
        const subtotal = redondear(item.producto.precio * item.cantidad);
        const nota = item.notas ? '<span class="tpv-nota-texto">Nota: ' + esc(item.notas) + '</span>' : '';
        return '<div class="tpv-ticket-linea">' +
          '<div class="tpv-ticket-linea-top"><span class="tpv-ticket-nombre">' + esc(item.producto.nombre) + '</span><span class="tpv-ticket-linea-total">' + eur(subtotal) + '</span></div>' +
          '<div class="tpv-ticket-linea-bottom">' +
            '<div class="tpv-cantidad">' +
              '<button type="button" data-accion="menos" data-id="' + esc(id) + '" aria-label="Quitar uno">−</button>' +
              '<span>' + item.cantidad + '</span>' +
              '<button type="button" data-accion="mas" data-id="' + esc(id) + '" aria-label="Añadir uno">+</button>' +
            '</div>' +
            '<button type="button" class="tpv-nota-btn" data-accion="nota" data-id="' + esc(id) + '">✎ Nota</button>' +
          '</div>' + nota +
        '</div>';
      }).join('');
    }

    $('tpv-total').textContent = eur(totalCarrito());
    actualizarAyuda();
  }

  function actualizarAyuda() {
    const ayuda = $('tpv-ticket-ayuda');
    if (!ayuda) return;
    if (!sesionCaja) ayuda.textContent = 'Abre la caja para empezar.';
    else if (!Object.keys(carrito).length) ayuda.textContent = 'Elige el servicio y pulsa un producto.';
    else ayuda.textContent = 'Servicio: ' + SERVICIO_LABEL[servicioActual] + ' · ' + cantidadCarrito() + ' producto' + (cantidadCarrito() === 1 ? '' : 's');
    const btn = $('tpv-btn-cobrar');
    if (btn) btn.disabled = !sesionCaja || !Object.keys(carrito).length;
  }

  /* ---------- Caja ---------- */

  function actualizarEstadoCaja() {
    const pill = $('tpv-caja-pill');
    const abrir = !!sesionCaja;
    if (pill) {
      pill.textContent = abrir ? 'Caja abierta' : 'Caja cerrada';
      pill.className = 'tpv-pill ' + (abrir ? 'tpv-pill-abierta' : 'tpv-pill-cerrada');
    }
    $('tpv-btn-abrir').hidden = abrir;
    $('tpv-btn-movimiento').hidden = !abrir;
    $('tpv-btn-cerrar').hidden = !abrir;
    $('tpv-btn-movimiento').disabled = !abrir;
    actualizarAyuda();
  }

  async function cargarSesion() {
    const datos = await leerJson(SUPABASE_URL + '/rest/v1/tpv_sesiones?select=*&caja=eq.principal&estado=eq.abierta&order=abierta_at.desc&limit=1');
    sesionCaja = (Array.isArray(datos) && datos[0]) ? datos[0] : null;
    actualizarEstadoCaja();
    if (sesionCaja) {
      $('tpv-modal-caja').hidden = true;
      await refrescarResumen();
    } else {
      $('tpv-caja-resumen').textContent = '';
      abrirModalCaja();
    }
  }

  async function refrescarResumen() {
    if (!sesionCaja) return;
    try {
      resumenCaja = await rpc('tpv_resumen_sesion', { p_sesion_id: sesionCaja.id });
      const etiqueta = $('tpv-caja-resumen');
      if (etiqueta) {
        etiqueta.textContent = 'Ventas: ' + (resumenCaja.ventas_numero || 0) + ' · ' + eur(resumenCaja.ventas_total);
      }
    } catch (e) {
      manejarError(e);
    }
  }

  function abrirModalCaja() {
    $('tpv-modal-caja').hidden = false;
    $('tpv-caja-error').hidden = true;
    setTimeout(function () { $('tpv-fondo-inicial').focus(); }, 100);
  }

  async function abrirCaja() {
    const fondo = numero($('tpv-fondo-inicial').value);
    const error = $('tpv-caja-error');
    const boton = $('tpv-btn-abrir-caja');
    error.hidden = true;
    if (!isFinite(fondo) || fondo < 0) {
      error.textContent = 'El fondo inicial no es válido.';
      error.hidden = false;
      return;
    }
    boton.disabled = true;
    boton.textContent = 'Abriendo...';
    try {
      const data = await rpc('tpv_abrir_sesion', {
        p_fondo_inicial: redondear(fondo),
        p_notas: $('tpv-notas-caja').value.trim()
      });
      if (data && data.sesion) sesionCaja = data.sesion;
      $('tpv-modal-caja').hidden = true;
      $('tpv-fondo-inicial').value = '0';
      $('tpv-notas-caja').value = '';
      actualizarEstadoCaja();
      toast('Caja abierta.', 'ok');
      await refrescarResumen();
      $('tpv-buscar').focus();
    } catch (e) {
      error.textContent = e.message || 'No se pudo abrir la caja.';
      error.hidden = false;
    } finally {
      boton.disabled = false;
      boton.textContent = 'Abrir caja';
    }
  }

  function htmlResumenCaja(resumen) {
    if (!resumen) return '';
    const movimientos = Number(resumen.movimientos_neto || 0);
    return '<div class="tpv-cierre-resumen">' +
      '<span>Fondo inicial</span><strong>' + eur(resumen.fondo_inicial) + '</strong>' +
      '<span>Ventas en efectivo</span><strong>' + eur(resumen.efectivo_ventas) + '</strong>' +
      '<span>Entradas / salidas</span><strong>' + eur(movimientos) + '</strong>' +
      '<span>Ventas totales</span><strong>' + eur(resumen.ventas_total) + ' (' + (resumen.ventas_numero || 0) + ')</strong>' +
      '<span class="total">Efectivo esperado</span><strong class="total">' + eur(resumen.efectivo_esperado) + '</strong>' +
      '</div>';
  }

  function calculoDiferencia() {
    const input = $('tpv-cierre-contado');
    const salida = $('tpv-cierre-diferencia');
    if (!input || !salida || !resumenCaja) return;
    if (input.value === '') {
      salida.textContent = '—';
      salida.className = '';
      return;
    }
    const diferencia = redondear(numero(input.value) - numero(resumenCaja.efectivo_esperado));
    salida.textContent = eur(diferencia);
    salida.className = diferencia < -0.005 ? 'negativo' : (diferencia > 0.005 ? 'positivo' : '');
  }

  async function abrirCierre() {
    if (!sesionCaja) return;
    try {
      const resumen = await rpc('tpv_resumen_sesion', { p_sesion_id: sesionCaja.id });
      resumenCaja = resumen;
      $('tpv-cierre-cuerpo').innerHTML = htmlResumenCaja(resumen);
      $('tpv-cierre-formulario').hidden = false;
      $('tpv-cierre-resultado').hidden = true;
      $('tpv-cierre-contado').value = '';
      $('tpv-cierre-notas').value = '';
      $('tpv-cierre-error').hidden = true;
      $('tpv-cierre-diferencia').textContent = '—';
      $('tpv-cierre-diferencia').className = '';
      $('tpv-btn-confirmar-cierre').disabled = false;
      $('tpv-btn-confirmar-cierre').textContent = 'Confirmar cierre';
      $('tpv-modal-cierre').hidden = false;
      setTimeout(function () { $('tpv-cierre-contado').focus(); }, 100);
    } catch (e) {
      manejarError(e);
    }
  }

  function htmlCierreGuardado(resultado) {
    const sesion = resultado.sesion || {};
    const resumen = resultado.resumen || {};
    return '<div class="tpv-cierre-resumen">' +
      '<span>Caja cerrada</span><strong>' + esc(fechaCorta(sesion.cerrada_at || new Date().toISOString())) + '</strong>' +
      '<span>Ventas totales</span><strong>' + eur(resumen.ventas_total) + ' (' + (resumen.ventas_numero || 0) + ')</strong>' +
      '<span>Efectivo esperado</span><strong>' + eur(sesion.efectivo_esperado) + '</strong>' +
      '<span>Efectivo contado</span><strong>' + eur(sesion.efectivo_contado) + '</strong>' +
      '<span class="total">Diferencia</span><strong class="total">' + eur(sesion.diferencia) + '</strong>' +
      '</div>';
  }

  async function confirmarCierre() {
    const error = $('tpv-cierre-error');
    const boton = $('tpv-btn-confirmar-cierre');
    error.hidden = true;
    if ($('tpv-cierre-contado').value === '') {
      error.textContent = 'Escribe el efectivo contado antes de cerrar.';
      error.hidden = false;
      return;
    }
    const contado = numero($('tpv-cierre-contado').value);
    if (!isFinite(contado) || contado < 0) {
      error.textContent = 'El efectivo contado no es válido.';
      error.hidden = false;
      return;
    }
    boton.disabled = true;
    boton.textContent = 'Cerrando...';
    try {
      const resultado = await rpc('tpv_cerrar_sesion', {
        p_sesion_id: sesionCaja.id,
        p_efectivo_contado: redondear(contado),
        p_notas: $('tpv-cierre-notas').value.trim()
      });
      ultimoCierre = resultado;
      sesionCaja = null;
      resumenCaja = null;
      $('tpv-cierre-cuerpo').innerHTML = htmlCierreGuardado(resultado);
      $('tpv-cierre-formulario').hidden = true;
      $('tpv-cierre-resultado').hidden = false;
      actualizarEstadoCaja();
      $('tpv-caja-resumen').textContent = '';
      toast('Caja cerrada correctamente.', 'ok');
    } catch (e) {
      error.textContent = e.message || 'No se pudo cerrar la caja.';
      error.hidden = false;
    } finally {
      boton.disabled = false;
      boton.textContent = 'Confirmar cierre';
    }
  }

  /* ---------- Movimientos ---------- */

  function abrirMovimiento() {
    if (!sesionCaja) return;
    $('tpv-movimiento-tipo').value = 'ingreso';
    $('tpv-movimiento-importe').value = '';
    $('tpv-movimiento-motivo').value = '';
    $('tpv-movimiento-error').hidden = true;
    $('tpv-btn-guardar-movimiento').disabled = false;
    $('tpv-modal-movimiento').hidden = false;
    setTimeout(function () { $('tpv-movimiento-importe').focus(); }, 100);
  }

  async function guardarMovimiento() {
    const error = $('tpv-movimiento-error');
    const boton = $('tpv-btn-guardar-movimiento');
    error.hidden = true;
    const importe = numero($('tpv-movimiento-importe').value);
    if (importe <= 0) {
      error.textContent = 'El importe debe ser mayor que 0.';
      error.hidden = false;
      return;
    }
    if (!$('tpv-movimiento-motivo').value.trim()) {
      error.textContent = 'Indica el motivo del movimiento.';
      error.hidden = false;
      return;
    }
    boton.disabled = true;
    boton.textContent = 'Guardando...';
    try {
      await rpc('tpv_registrar_movimiento', {
        p_sesion_id: sesionCaja.id,
        p_tipo: $('tpv-movimiento-tipo').value,
        p_importe: redondear(importe),
        p_motivo: $('tpv-movimiento-motivo').value.trim()
      });
      $('tpv-modal-movimiento').hidden = true;
      toast('Movimiento guardado.', 'ok');
      await refrescarResumen();
    } catch (e) {
      error.textContent = e.message || 'No se pudo guardar el movimiento.';
      error.hidden = false;
    } finally {
      boton.disabled = false;
      boton.textContent = 'Guardar movimiento';
    }
  }

  /* ---------- Cobro ---------- */

  function abrirCobro() {
    if (!sesionCaja) { toast('Abre la caja antes de cobrar.', 'error'); abrirModalCaja(); return; }
    if (!Object.keys(carrito).length) { toast('Añade productos al ticket.', 'error'); return; }
    totalPago = totalCarrito();
    pagos = [];
    idempotencyKey = nuevoId();
    $('tpv-pago-total').textContent = eur(totalPago);
    $('tpv-pago-error').hidden = true;
    renderPagoMetodos();
    renderPagoLineas();
    $('tpv-modal-pago').hidden = false;
  }

  function metodosPagoDisponibles() {
    const metodos = (config.metodos_pago || []).filter(function (m) { return METODO_LABEL[m]; });
    return metodos.length ? metodos : ['efectivo'];
  }

  function renderPagoMetodos() {
    const cont = $('tpv-pago-metodos');
    if (!cont) return;
    const metodos = metodosPagoDisponibles();
    cont.innerHTML = metodos.map(function (m) {
      return '<button type="button" class="tpv-metodo-btn" data-metodo="' + esc(m) + '">' + esc(METODO_LABEL[m]) + '</button>';
    }).join('');
  }

  function sumarPagos() {
    return redondear(pagos.reduce(function (total, p) { return total + numero(p.importe); }, 0));
  }

  function agregarPago(metodo) {
    if (!METODO_LABEL[metodo]) return;
    const restante = redondear(totalPago - sumarPagos());
    if (restante <= 0.005) {
      toast('El total ya está cubierto. Ajusta el importe de un pago para repartirlo o pulsa “Pago mixto”.', 'error');
      return;
    }
    pagos.push({ metodo: metodo, importe: restante, recibido: metodo === 'efectivo' ? restante : 0, referencia: '' });
    renderPagoLineas();
  }

  function agregarPagoMixto() {
    const metodos = metodosPagoDisponibles();
    if (metodos.length < 2) {
      toast('Solo hay un método de pago activo.', 'error');
      return;
    }

    const restante = redondear(totalPago - sumarPagos());

    // Si ya hay un único pago que cubre el total, se parte en dos métodos.
    if (pagos.length === 1 && Math.abs(restante) <= 0.01) {
      const primero = pagos[0];
      const importe = numero(primero.importe);
      if (importe <= 0.01) {
        toast('El importe del pago debe ser mayor que 0.', 'error');
        return;
      }
      const segundoMetodo = metodos.find(function (m) { return m !== primero.metodo; }) || metodos[0];
      const mitad = redondear(importe / 2);
      const resto = redondear(importe - mitad);
      primero.importe = mitad;
      if (primero.metodo === 'efectivo') primero.recibido = mitad;
      pagos.push({
        metodo: segundoMetodo,
        importe: resto,
        recibido: segundoMetodo === 'efectivo' ? resto : 0,
        referencia: ''
      });
      renderPagoLineas();
      return;
    }

    if (restante <= 0.005) {
      toast('El total ya está cubierto. Ajusta los importes para repartirlo.', 'error');
      return;
    }

    // Primer pago mixto: crea dos líneas con mitad y resto.
    if (!pagos.length) {
      const primeroMetodo = metodos[0];
      const segundoMetodo = metodos.find(function (m) { return m !== primeroMetodo; }) || metodos[1];
      const mitad = redondear(restante / 2);
      const resto = redondear(restante - mitad);
      pagos.push({
        metodo: primeroMetodo,
        importe: mitad,
        recibido: primeroMetodo === 'efectivo' ? mitad : 0,
        referencia: ''
      });
      pagos.push({
        metodo: segundoMetodo,
        importe: resto,
        recibido: segundoMetodo === 'efectivo' ? resto : 0,
        referencia: ''
      });
      renderPagoLineas();
      return;
    }

    // Ya hay pagos parciales: añade el resto con el siguiente método.
    const usados = new Set(pagos.map(function (p) { return p.metodo; }));
    const siguiente = metodos.find(function (m) { return !usados.has(m); }) || metodos[0];
    pagos.push({
      metodo: siguiente,
      importe: restante,
      recibido: siguiente === 'efectivo' ? restante : 0,
      referencia: ''
    });
    renderPagoLineas();
  }

  function renderPagoLineas() {
    const cont = $('tpv-pago-lineas');
    if (!cont) return;
    if (!pagos.length) {
      cont.innerHTML = '<p class="tpv-ticket-vacio">Pulsa un método de pago para añadirlo.</p>';
    } else {
      const metodos = metodosPagoDisponibles();
      cont.innerHTML = pagos.map(function (p, i) {
        const efectivo = p.metodo === 'efectivo';
        const opciones = metodos.map(function (m) {
          return '<option value="' + esc(m) + '"' + (m === p.metodo ? ' selected' : '') + '>' + esc(METODO_LABEL[m] || m) + '</option>';
        }).join('');
        return '<div class="tpv-pago-linea">' +
          '<label class="tpv-pago-campo">Método<select data-pago-campo="metodo" data-pago-index="' + i + '">' + opciones + '</select></label>' +
          '<label class="tpv-pago-campo">Importe (€)<input type="number" inputmode="decimal" min="0" step="0.01" data-pago-campo="importe" data-pago-index="' + i + '" value="' + esc(p.importe) + '"></label>' +
          (efectivo
            ? '<label class="tpv-pago-campo">Recibido (€)<input type="number" inputmode="decimal" min="0" step="0.01" data-pago-campo="recibido" data-pago-index="' + i + '" value="' + esc(p.recibido) + '"></label>'
            : '<label class="tpv-pago-campo">Referencia (opcional)<input type="text" maxlength="80" data-pago-campo="referencia" data-pago-index="' + i + '" value="' + esc(p.referencia || '') + '"></label>') +
          '<button type="button" class="tpv-pago-quitar" data-pago-quitar="' + i + '">Quitar</button>' +
        '</div>';
      }).join('');
    }
    actualizarResumenPagos();
  }

  function actualizarResumenPagos() {
    const restante = redondear(totalPago - sumarPagos());
    let cambio = 0;
    let valido = pagos.length > 0 && Math.abs(restante) <= 0.01;

    pagos.forEach(function (p) {
      if (numero(p.importe) <= 0) valido = false;
      if (p.metodo === 'efectivo') {
        const recibido = numero(p.recibido);
        if (recibido < numero(p.importe)) valido = false;
        cambio += Math.max(recibido - numero(p.importe), 0);
      }
    });

    $('tpv-pago-restante').textContent = eur(restante);
    $('tpv-pago-restante').className = restante > 0.01 ? 'negativo' : (restante < -0.01 ? 'negativo' : 'positivo');
    $('tpv-pago-cambio').textContent = eur(redondear(cambio));
    $('tpv-btn-confirmar-pago').disabled = !valido || guardandoPago;
  }

  function leerPagosFormulario() {
    document.querySelectorAll('[data-pago-campo]').forEach(function (input) {
      const i = Number(input.getAttribute('data-pago-index'));
      if (!pagos[i]) return;
      const campo = input.getAttribute('data-pago-campo');
      if (campo === 'metodo') {
        if (!METODO_LABEL[input.value]) return;
        if (pagos[i].metodo !== input.value) {
          pagos[i].metodo = input.value;
          if (input.value === 'efectivo') {
            pagos[i].recibido = numero(pagos[i].recibido) > 0 ? pagos[i].recibido : numero(pagos[i].importe);
          } else {
            pagos[i].recibido = 0;
          }
        }
      } else if (campo === 'referencia') {
        pagos[i].referencia = input.value;
      } else {
        pagos[i][campo] = numero(input.value);
      }
    });
  }

  async function confirmarCobro() {
    leerPagosFormulario();
    const error = $('tpv-pago-error');
    const boton = $('tpv-btn-confirmar-pago');
    error.hidden = true;

    const restante = redondear(totalPago - sumarPagos());
    if (Math.abs(restante) > 0.01) {
      error.textContent = 'Los pagos no cubren el total. Faltan ' + eur(restante) + '.';
      error.hidden = false;
      return;
    }
    for (let i = 0; i < pagos.length; i++) {
      if (numero(pagos[i].importe) <= 0) {
        error.textContent = 'Hay un pago con importe 0.';
        error.hidden = false;
        return;
      }
      if (pagos[i].metodo === 'efectivo' && numero(pagos[i].recibido) < numero(pagos[i].importe)) {
        error.textContent = 'El efectivo recibido es menor que el importe.';
        error.hidden = false;
        return;
      }
    }

    const items = Object.keys(carrito).map(function (id) {
      return { producto_id: carrito[id].producto.id, cantidad: carrito[id].cantidad, notas: carrito[id].notas || '' };
    });
    const pagosEnvio = pagos.map(function (p) {
      return {
        metodo: p.metodo,
        importe: redondear(numero(p.importe)),
        recibido: p.metodo === 'efectivo' ? redondear(numero(p.recibido)) : null,
        referencia: p.referencia || ''
      };
    });

    if (servicioActual === 'mesa' && !($('tpv-mesa') && $('tpv-mesa').value.trim())) {
      error.textContent = 'Indica el número de mesa.';
      error.hidden = false;
      return;
    }
    if (servicioActual === 'reparto' && !($('tpv-direccion') && $('tpv-direccion').value.trim())) {
      error.textContent = 'Indica la dirección de reparto.';
      error.hidden = false;
      return;
    }

    guardandoPago = true;
    boton.disabled = true;
    boton.textContent = 'Guardando...';

    try {
      const data = await rpc('tpv_crear_venta', {
        p_servicio: servicioActual,
        p_items: items,
        p_pagos: pagosEnvio,
        p_cliente_nombre: $('tpv-cliente-nombre') ? $('tpv-cliente-nombre').value.trim() : '',
        p_cliente_telefono: $('tpv-cliente-telefono') ? $('tpv-cliente-telefono').value.trim() : '',
        p_direccion: $('tpv-direccion') ? $('tpv-direccion').value.trim() : '',
        p_mesa: $('tpv-mesa') ? $('tpv-mesa').value.trim() : '',
        p_notas: '',
        p_idempotency_key: idempotencyKey
      });
      ultimaVenta = data;
      $('tpv-modal-pago').hidden = true;
      carrito = {};
      pagos = [];
      idempotencyKey = null;
      renderCarrito();
      renderCamposServicio();
      mostrarTicket(data);
      await refrescarResumen();
    } catch (e) {
      error.textContent = e.message || 'No se pudo guardar la venta.';
      error.hidden = false;
      manejarError(e);
    } finally {
      guardandoPago = false;
      boton.disabled = false;
      boton.textContent = 'Confirmar cobro';
      actualizarResumenPagos();
    }
  }

  /* ---------- Ticket ---------- */

  function htmlTicket(data) {
    if (!data || !data.venta) return '';
    const v = data.venta;
    const items = data.items || [];
    const pagosVenta = data.pagos || [];
    const lineas = items.map(function (i) {
      const nota = i.notas ? '<div class="ticket-nota">Nota: ' + esc(i.notas) + '</div>' : '';
      return '<tr><td>' + esc(i.cantidad) + ' × ' + esc(i.producto_nombre) + nota + '</td><td class="ticket-importe">' + eur(i.subtotal) + '</td></tr>';
    }).join('');
    const pagosHtml = pagosVenta.map(function (p) {
      const extra = p.metodo === 'efectivo'
        ? '<div class="ticket-nota">Recibido ' + eur(p.recibido) + ' · Cambio ' + eur(p.cambio) + '</div>'
        : (p.referencia ? '<div class="ticket-nota">Ref.: ' + esc(p.referencia) + '</div>' : '');
      return '<div class="ticket-pago"><span>' + esc(METODO_LABEL[p.metodo] || p.metodo) + '</span><strong>' + eur(p.importe) + '</strong></div>' + extra;
    }).join('');

    const servicio = SERVICIO_LABEL[v.servicio] || v.servicio || '';
    const extraServicio = [];
    if (v.mesa) extraServicio.push('Mesa ' + esc(v.mesa));
    if (v.cliente_nombre) extraServicio.push(esc(v.cliente_nombre));
    if (v.cliente_telefono) extraServicio.push(esc(v.cliente_telefono));
    if (v.direccion) extraServicio.push(esc(v.direccion));
    const pie = v.notas ? '<div class="ticket-nota">Notas: ' + esc(v.notas) + '</div>' : '';

    return '<div class="ticket">' +
      '<div class="ticket-centro">' +
        '<div class="ticket-marca">🍕</div>' +
        '<div class="ticket-titulo">Pizzería Hermanos Rivas</div>' +
        '<div class="ticket-sub">Calle Colmenarico 1, bajo 4 · Lorca</div>' +
        '<div class="ticket-sub">868 965 965</div>' +
      '</div>' +
      '<div class="ticket-sep"></div>' +
      '<div class="ticket-linea"><span>Ticket</span><strong>#' + esc(String(v.numero || '').padStart(6, '0')) + '</strong></div>' +
      '<div class="ticket-linea"><span>Fecha</span><span>' + esc(fechaCorta(v.fecha)) + '</span></div>' +
      '<div class="ticket-linea"><span>Servicio</span><span>' + esc(servicio) + '</span></div>' +
      (extraServicio.length ? '<div class="ticket-linea"><span>Cliente</span><span>' + extraServicio.join(' · ') + '</span></div>' : '') +
      '<div class="ticket-sep"></div>' +
      '<table class="ticket-tabla">' + lineas + '</table>' +
      '<div class="ticket-sep"></div>' +
      '<div class="ticket-total"><span>TOTAL</span><strong>' + eur(v.total) + '</strong></div>' +
      '<div class="ticket-sep"></div>' +
      pagosHtml +
      pie +
      '<div class="ticket-sep"></div>' +
      '<div class="ticket-centro ticket-gracias">¡Gracias por su pedido!</div>' +
      '</div>';
  }

  function mostrarTicket(data) {
    ultimaVenta = data;
    const preview = $('tpv-ticket-preview');
    preview.innerHTML = htmlTicket(data);
    $('tpv-modal-ticket').hidden = false;
  }

  function imprimirHtml(contenido, titulo) {
    const ventana = window.open('', '_blank', 'width=430,height=720');
    if (!ventana) {
      toast('El navegador ha bloqueado la ventana de impresión. Permite las ventanas emergentes.', 'error');
      return;
    }
    const css = `
      @page { margin: 5mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: "Courier New", Courier, monospace; color: #111; font-size: 12px; line-height: 1.45; }
      .ticket { width: 72mm; max-width: 100%; margin: 0 auto; }
      .ticket-centro { text-align: center; }
      .ticket-marca { font-size: 22px; }
      .ticket-titulo { font-weight: 700; font-size: 14px; }
      .ticket-sub { font-size: 10px; }
      .ticket-sep { border-top: 1px dashed #333; margin: 7px 0; }
      .ticket-linea, .ticket-pago { display: flex; justify-content: space-between; gap: 10px; }
      .ticket-tabla { width: 100%; border-collapse: collapse; }
      .ticket-tabla td { padding: 2px 0; vertical-align: top; }
      .ticket-importe { text-align: right; white-space: nowrap; padding-left: 8px; }
      .ticket-nota { font-size: 10px; font-style: italic; padding-left: 8px; }
      .ticket-total { display: flex; justify-content: space-between; font-weight: 700; font-size: 15px; }
      .ticket-gracias { margin-top: 6px; }
      @media print { .ticket { page-break-inside: avoid; } }
    `;
    ventana.document.open();
    ventana.document.write('<!doctype html><html lang="es"><head><meta charset="UTF-8"><title>' + esc(titulo) + '</title><style>' + css + '</style></head><body>' + contenido +
      '<script>window.onload = function () { setTimeout(function () { window.print(); }, 150); };<\/script></body></html>');
    ventana.document.close();
  }

  function imprimirTicket() {
    if (!ultimaVenta) return;
    imprimirHtml(htmlTicket(ultimaVenta), 'Ticket TPV #' + (ultimaVenta.venta.numero || ''));
  }

  function imprimirCierre() {
    if (!ultimoCierre) return;
    const sesion = ultimoCierre.sesion || {};
    const resumen = ultimoCierre.resumen || {};
    const contenido = '<div class="ticket">' +
      '<div class="ticket-centro"><div class="ticket-marca">🍕</div><div class="ticket-titulo">Pizzería Hermanos Rivas</div><div class="ticket-sub">Cierre de caja</div></div>' +
      '<div class="ticket-sep"></div>' +
      '<div class="ticket-linea"><span>Cerrada</span><span>' + esc(fechaCorta(sesion.cerrada_at)) + '</span></div>' +
      '<div class="ticket-linea"><span>Fondo inicial</span><strong>' + eur(resumen.fondo_inicial) + '</strong></div>' +
      '<div class="ticket-linea"><span>Ventas totales</span><strong>' + eur(resumen.ventas_total) + '</strong></div>' +
      '<div class="ticket-linea"><span>Efectivo esperado</span><strong>' + eur(sesion.efectivo_esperado) + '</strong></div>' +
      '<div class="ticket-linea"><span>Efectivo contado</span><strong>' + eur(sesion.efectivo_contado) + '</strong></div>' +
      '<div class="ticket-total"><span>DIFERENCIA</span><strong>' + eur(sesion.diferencia) + '</strong></div>' +
      '<div class="ticket-sep"></div>' +
      '<div class="ticket-centro">Pizzería Hermanos Rivas · Lorca</div>' +
      '</div>';
    imprimirHtml(contenido, 'Cierre de caja');
  }

  /* ---------- Salida ---------- */

  function salirDelTpv() {
    mostrarConfirmacion('Salir del TPV', 'Se cerrará la sesión actual. ¿Quieres salir?', 'Salir', function () {
      AuthGuard.clearSession();
      localStorage.removeItem('cocina_nombre');
      window.location.replace('admin.html');
    });
  }

  /* ---------- Eventos ---------- */

  function enlazarEventos() {
    $('tpv-productos').addEventListener('click', function (e) {
      const boton = e.target.closest('[data-producto]');
      if (boton) agregarProducto(boton.getAttribute('data-producto'));
    });

    $('tpv-categorias').addEventListener('click', function (e) {
      const boton = e.target.closest('[data-categoria]');
      if (!boton) return;
      categoriaActual = boton.getAttribute('data-categoria');
      renderCategorias();
      renderProductos();
    });

    $('tpv-servicios').addEventListener('click', function (e) {
      const boton = e.target.closest('[data-servicio]');
      if (boton) seleccionarServicio(boton.getAttribute('data-servicio'));
    });

    $('tpv-buscar').addEventListener('input', renderProductos);

    $('tpv-btn-refrescar').addEventListener('click', async function () {
      const boton = this;
      boton.disabled = true;
      boton.textContent = '…';
      try {
        await cargarProductos();
        toast('Catálogo actualizado.', 'ok');
      } catch (e) {
        manejarError(e);
      } finally {
        boton.disabled = false;
        boton.textContent = '🔄';
      }
    });

    $('tpv-ticket-items').addEventListener('click', function (e) {
      const boton = e.target.closest('[data-accion]');
      if (!boton) return;
      const accion = boton.getAttribute('data-accion');
      const id = boton.getAttribute('data-id');
      if (accion === 'menos') cambiarCantidad(id, -1);
      else if (accion === 'mas') cambiarCantidad(id, 1);
      else if (accion === 'nota') cambiarNota(id);
    });

    $('tpv-btn-vaciar').addEventListener('click', vaciarCarrito);
    $('tpv-btn-cobrar').addEventListener('click', abrirCobro);
    $('tpv-btn-abrir-caja').addEventListener('click', abrirCaja);
    $('tpv-btn-abrir').addEventListener('click', abrirModalCaja);

    $('tpv-btn-movimiento').addEventListener('click', abrirMovimiento);
    $('tpv-btn-cerrar').addEventListener('click', abrirCierre);
    $('tpv-btn-salir').addEventListener('click', salirDelTpv);
    $('tpv-salir-caja').addEventListener('click', salirDelTpv);

    $('tpv-btn-guardar-movimiento').addEventListener('click', guardarMovimiento);
    $('tpv-cerrar-movimiento').addEventListener('click', function () { $('tpv-modal-movimiento').hidden = true; });

    $('tpv-btn-confirmar-cierre').addEventListener('click', confirmarCierre);
    $('tpv-cerrar-cierre').addEventListener('click', function () {
      $('tpv-modal-cierre').hidden = true;
      if (!sesionCaja) abrirModalCaja();
    });
    $('tpv-cierre-contado').addEventListener('input', calculoDiferencia);

    $('tpv-btn-nueva-caja').addEventListener('click', function () {
      $('tpv-modal-cierre').hidden = true;
      abrirModalCaja();
    });

    $('tpv-pago-metodos').addEventListener('click', function (e) {
      const boton = e.target.closest('[data-metodo]');
      if (boton) agregarPago(boton.getAttribute('data-metodo'));
    });

    if ($('tpv-btn-pago-mixto')) {
      $('tpv-btn-pago-mixto').addEventListener('click', agregarPagoMixto);
    }

    $('tpv-pago-lineas').addEventListener('input', function (e) {
      const input = e.target.closest('[data-pago-campo]');
      if (input) {
        leerPagosFormulario();
        actualizarResumenPagos();
      }
    });

    $('tpv-pago-lineas').addEventListener('change', function (e) {
      const campo = e.target.closest('[data-pago-campo="metodo"]');
      if (!campo) return;
      leerPagosFormulario();
      renderPagoLineas();
    });

    $('tpv-pago-lineas').addEventListener('click', function (e) {
      const boton = e.target.closest('[data-pago-quitar]');
      if (!boton) return;
      const i = Number(boton.getAttribute('data-pago-quitar'));
      pagos.splice(i, 1);
      renderPagoLineas();
    });

    $('tpv-cerrar-pago').addEventListener('click', function () { $('tpv-modal-pago').hidden = true; });
    $('tpv-btn-confirmar-pago').addEventListener('click', confirmarCobro);

    $('tpv-cerrar-nota').addEventListener('click', cerrarNota);
    $('tpv-btn-cancelar-nota').addEventListener('click', cerrarNota);
    $('tpv-btn-guardar-nota').addEventListener('click', guardarNota);
    $('tpv-cerrar-confirmar').addEventListener('click', cerrarConfirmacion);
    $('tpv-btn-cancelar-confirmar').addEventListener('click', cerrarConfirmacion);
    $('tpv-btn-confirmar-accion').addEventListener('click', ejecutarConfirmacion);

    $('tpv-btn-imprimir-ticket').addEventListener('click', imprimirTicket);
    $('tpv-btn-nueva-venta').addEventListener('click', function () {
      $('tpv-modal-ticket').hidden = true;
      $('tpv-buscar').focus();
    });
    $('tpv-cerrar-ticket').addEventListener('click', function () { $('tpv-modal-ticket').hidden = true; });

    $('tpv-btn-imprimir-cierre').addEventListener('click', imprimirCierre);
  }

  async function iniciar() {
    if (!AuthGuard.protectPage(ROLES)) {
      window.location.replace('admin.html');
      return;
    }
    sesionApp = AuthGuard.getSession();
    if (!sesionApp) {
      window.location.replace('admin.html');
      return;
    }

    $('tpv-usuario').textContent = sesionApp.email + ' · ' + sesionApp.rol;
    $('tpv-cargando').hidden = true;
    $('tpv-app').hidden = false;
    enlazarEventos();
    renderServicios();
    renderCarrito();
    actualizarEstadoCaja();

    try {
      await cargarConfig();
    } catch (e) {
      if (e && (e.message === 'SESION_CADUCADA' || e.status === 401)) {
        manejarError(e);
        return;
      }
    }

    renderServicios();

    try {
      await cargarSesion();
    } catch (e) {
      console.error('TPV · error al cargar la caja:', e);
      if (e && (e.message === 'SESION_CADUCADA' || e.status === 401)) {
        manejarError(e);
        return;
      }
      mostrarErrorGlobal('No se pudo cargar la caja: ' + (e && e.message ? e.message : 'error') + '. Si la sesión es antigua, pulsa Salir y vuelve a entrar.');
    }

    try {
      await cargarProductos();
    } catch (e) {
      console.error('TPV · error al cargar los productos:', e);
      if (e && (e.message === 'SESION_CADUCADA' || e.status === 401)) {
        manejarError(e);
        return;
      }
      mostrarErrorCatalogo(e);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
