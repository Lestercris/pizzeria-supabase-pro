// ============================================================
// Inventario · Panel admin
// Archivo independiente: inyecta su pestaña y su sección.
// ============================================================

(function () {
  'use strict';

  if (typeof fetchSupabase === 'undefined' || typeof AuthGuard === 'undefined') return;

  let productosGlobal = [];
  let inventarioGlobal = {};
  let cargando = false;

  /* ---------- Botón lateral ---------- */
  const sidebar = document.getElementById('sidebar');
  if (sidebar) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'admin-only';
    boton.id = 'btn-inventario';
    boton.style.display = 'none';
    boton.textContent = '📦 Inventario';
    boton.addEventListener('click', function (evento) {
      window.mostrarSeccion('inventario', evento);
    });

    const salir = sidebar.querySelector('.logout');
    sidebar.insertBefore(boton, salir || null);
  }

  /* ---------- Sección ---------- */
  const mainPanel = document.getElementById('main-panel');
  if (mainPanel) {
    const seccion = document.createElement('div');
    seccion.id = 'seccion-inventario';
    seccion.style.display = 'none';
    seccion.innerHTML =
      '<div class="seccion-card">' +
        '<div class="inventario-cabecera">' +
          '<div>' +
            '<h2>Inventario</h2>' +
            '<p>Stock por producto. Los productos sin fila de inventario no descuentan stock; escribe una cantidad y guarda para activar el control.</p>' +
          '</div>' +
          '<button type="button" class="btn" id="btn-refrescar-inventario" style="width:auto; background:#3498db;">🔄 Actualizar</button>' +
        '</div>' +
        '<p class="inventario-aviso">Las ventas del TPV descuentan automáticamente el stock de los productos que tengan una fila aquí. Si el stock llega a cero o baja, se muestra como aviso; no se bloquea la venta.</p>' +
        '<div class="inventario-filtros">' +
          '<input id="inventario-buscar" type="search" placeholder="Buscar producto..." autocomplete="off">' +
        '</div>' +
        '<div id="inventario-lista" class="inventario-lista"><p class="inventario-vacio">Cargando inventario...</p></div>' +
      '</div>';

    const referencia = document.getElementById('seccion-mensajes') || document.getElementById('seccion-pedidos');
    if (referencia && referencia.parentNode) {
      referencia.parentNode.insertBefore(seccion, referencia.nextSibling);
    } else {
      mainPanel.appendChild(seccion);
    }

    const refrescar = document.getElementById('btn-refrescar-inventario');
    if (refrescar) refrescar.addEventListener('click', function () { cargarInventario(); });

    const buscar = document.getElementById('inventario-buscar');
    if (buscar) {
      buscar.addEventListener('input', filtrarInventario);
    }

    const lista = document.getElementById('inventario-lista');
    if (lista) {
      lista.addEventListener('click', function (evento) {
        const boton = evento.target.closest('[data-inv-guardar]');
        if (!boton) return;
        guardarStock(boton);
      });
    }
  }

  // Cargar el inventario al abrir la pestaña.
  const mostrarOriginal = window.mostrarSeccion;
  if (typeof mostrarOriginal === 'function') {
    window.mostrarSeccion = function (id, evento) {
      const resultado = mostrarOriginal(id, evento);
      if (id === 'inventario') cargarInventario();
      return resultado;
    };
  }

  function esc(valor) {
    return String(valor == null ? '' : valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function cargarInventario() {
    if (cargando) return;
    const lista = document.getElementById('inventario-lista');
    if (!lista) return;
    cargando = true;
    lista.innerHTML = '<p class="inventario-vacio">Cargando inventario...</p>';

    try {
      const [productos, inventario] = await Promise.all([
        fetchSupabase('/rest/v1/productos?select=id,nombre,categoria,disponible&order=nombre.asc'),
        fetchSupabase('/rest/v1/tpv_inventario?select=*')
      ]);

      productosGlobal = Array.isArray(productos) ? productos : [];
      inventarioGlobal = {};
      (Array.isArray(inventario) ? inventario : []).forEach(function (fila) {
        inventarioGlobal[String(fila.producto_id)] = fila;
      });

      renderizarInventario();
    } catch (error) {
      const detalle = error && error.message ? error.message : 'Error desconocido';
      lista.innerHTML = '<p class="inventario-vacio">No se pudo cargar el inventario.<br><small>' +
        esc(detalle) +
        '</small><br>Comprueba que has ejecutado <strong>supabase/tpv-fase2-stock.sql</strong>.</p>';
    } finally {
      cargando = false;
    }
  }

  function renderizarInventario() {
    const lista = document.getElementById('inventario-lista');
    if (!lista) return;

    if (!productosGlobal.length) {
      lista.innerHTML = '<p class="inventario-vacio">No hay productos.</p>';
      return;
    }

    lista.innerHTML = productosGlobal.map(function (p) {
      const id = String(p.id);
      const inv = inventarioGlobal[id];
      const controlado = !!inv;
      const stock = controlado ? inv.stock : '';
      const minimo = controlado ? inv.stock_minimo : 0;
      const estado = !controlado
        ? '<span class="inventario-estado sin">Sin control</span>'
        : (Number(inv.stock) <= Number(inv.stock_minimo)
          ? '<span class="inventario-estado bajo">Stock bajo</span>'
          : '<span class="inventario-estado ok">OK</span>');

      return '<div class="inventario-item" data-nombre="' + esc(String(p.nombre || '').toLowerCase()) + '">' +
        '<div class="inventario-producto">' +
          '<strong>' + esc(p.nombre) + '</strong>' +
          '<small>' + esc(p.categoria || 'Sin categoría') + (p.disponible === false ? ' · No disponible en web' : '') + '</small>' +
        '</div>' +
        '<div class="inventario-campos">' +
          '<label>Stock<input type="number" min="0" step="1" inputmode="numeric" data-inv-campo="stock" value="' + esc(stock) + '" placeholder="—"></label>' +
          '<label>Mínimo<input type="number" min="0" step="1" inputmode="numeric" data-inv-campo="minimo" value="' + esc(minimo) + '"></label>' +
        '</div>' +
        '<div class="inventario-acciones">' +
          estado +
          '<button type="button" class="inventario-guardar" data-inv-guardar="' + esc(id) + '">Guardar</button>' +
        '</div>' +
      '</div>';
    }).join('');

    filtrarInventario();
  }

  function filtrarInventario() {
    const buscador = document.getElementById('inventario-buscar');
    const texto = buscador ? buscador.value.trim().toLowerCase() : '';
    document.querySelectorAll('#inventario-lista .inventario-item').forEach(function (item) {
      const nombre = item.getAttribute('data-nombre') || '';
      item.style.display = (!texto || nombre.indexOf(texto) !== -1) ? '' : 'none';
    });
  }

  async function guardarStock(boton) {
    const item = boton.closest('.inventario-item');
    if (!item) return;

    const inputStock = item.querySelector('[data-inv-campo="stock"]');
    const inputMinimo = item.querySelector('[data-inv-campo="minimo"]');
    const stockTexto = inputStock ? inputStock.value.trim() : '';
    const minimoTexto = inputMinimo ? inputMinimo.value.trim() : '';

    if (stockTexto === '') {
      if (typeof mostrarAlerta === 'function') mostrarAlerta('Escribe una cantidad de stock antes de guardar.', 'error');
      if (inputStock) inputStock.focus();
      return;
    }

    const stock = Number(stockTexto);
    const minimo = minimoTexto === '' ? 0 : Number(minimoTexto);

    if (!Number.isInteger(stock) || stock < 0) {
      if (typeof mostrarAlerta === 'function') mostrarAlerta('El stock debe ser un número entero mayor o igual que 0.', 'error');
      return;
    }
    if (!Number.isInteger(minimo) || minimo < 0) {
      if (typeof mostrarAlerta === 'function') mostrarAlerta('El mínimo debe ser un número entero mayor o igual que 0.', 'error');
      return;
    }

    const id = boton.getAttribute('data-inv-guardar');
    const textoOriginal = boton.textContent;
    boton.disabled = true;
    boton.textContent = 'Guardando...';

    try {
      await fetchSupabase('/rest/v1/rpc/tpv_ajustar_stock', {
        method: 'POST',
        body: JSON.stringify({
          p_producto_id: id,
          p_stock: stock,
          p_minimo: minimo,
          p_motivo: 'Ajuste desde inventario'
        })
      });
      if (typeof mostrarAlerta === 'function') mostrarAlerta('Stock actualizado.');
      await cargarInventario();
    } catch (error) {
      boton.disabled = false;
      boton.textContent = textoOriginal;
      if (typeof mostrarAlerta === 'function') mostrarAlerta('Error: ' + (error && error.message ? error.message : 'No se pudo guardar.'), 'error');
    }
  }
})();
