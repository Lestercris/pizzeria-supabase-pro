// ============================================================
// Centro TPV · Inventario
// ============================================================

(function () {
  'use strict';

  if (typeof AuthGuard === 'undefined') return;

  let productosGlobal = [];
  let inventarioGlobal = {};
  let cargando = false;

  function esc(valor) {
    return String(valor == null ? '' : valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function aviso(texto, tipo) {
    if (typeof window.mostrarAlertaTPV === 'function') window.mostrarAlertaTPV(texto, tipo);
  }

  function sesionCaducada() {
    AuthGuard.clearSession();
    window.location.replace('admin.html');
  }

  async function fetchTabla(ruta) {
    const res = await AuthGuard.fetchWithAuth(SUPABASE_URL + ruta);
    if (res.status === 401) { sesionCaducada(); throw new Error('SESION_CADUCADA'); }
    if (!res.ok) {
      let datos = {};
      try { datos = await res.json(); } catch (e) { /* sin cuerpo */ }
      throw new Error(datos.message || datos.error || ('Error ' + res.status));
    }
    return res.json();
  }

  async function ajustarStock(payload) {
    const res = await AuthGuard.fetchWithAuth(SUPABASE_URL + '/rest/v1/rpc/tpv_ajustar_stock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.status === 401) { sesionCaducada(); throw new Error('SESION_CADUCADA'); }
    if (!res.ok) {
      let datos = {};
      try { datos = await res.json(); } catch (e) { /* sin cuerpo */ }
      throw new Error(datos.message || datos.error || ('Error ' + res.status));
    }
    const texto = await res.text();
    return texto ? JSON.parse(texto) : null;
  }

  async function cargarInventario() {
    if (cargando) return;
    const lista = document.getElementById('inventario-lista');
    if (!lista) return;
    cargando = true;
    lista.innerHTML = '<p class="inventario-vacio">Cargando inventario...</p>';

    try {
      const [productos, inventario] = await Promise.all([
        fetchTabla('/rest/v1/productos?select=id,nombre,categoria,disponible&order=nombre.asc'),
        fetchTabla('/rest/v1/tpv_inventario?select=*')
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
      if (detalle !== 'SESION_CADUCADA') aviso('Error al cargar el inventario: ' + detalle, 'error');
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
      aviso('Escribe una cantidad de stock antes de guardar.', 'error');
      if (inputStock) inputStock.focus();
      return;
    }

    const stock = Number(stockTexto);
    const minimo = minimoTexto === '' ? 0 : Number(minimoTexto);
    if (!Number.isInteger(stock) || stock < 0) {
      aviso('El stock debe ser un número entero mayor o igual que 0.', 'error');
      return;
    }
    if (!Number.isInteger(minimo) || minimo < 0) {
      aviso('El mínimo debe ser un número entero mayor o igual que 0.', 'error');
      return;
    }

    const id = boton.getAttribute('data-inv-guardar');
    const textoOriginal = boton.textContent;
    boton.disabled = true;
    boton.textContent = 'Guardando...';

    try {
      await ajustarStock({
        p_producto_id: id,
        p_stock: stock,
        p_minimo: minimo,
        p_motivo: 'Ajuste desde inventario'
      });
      aviso('Stock actualizado.', 'ok');
      await cargarInventario();
    } catch (error) {
      boton.disabled = false;
      boton.textContent = textoOriginal;
      if (error && error.message !== 'SESION_CADUCADA') {
        aviso('Error: ' + (error.message || 'No se pudo guardar.'), 'error');
      }
    }
  }

  const refrescar = document.getElementById('btn-refrescar-inventario');
  if (refrescar) refrescar.addEventListener('click', function () { cargarInventario(); });

  const buscar = document.getElementById('inventario-buscar');
  if (buscar) buscar.addEventListener('input', filtrarInventario);

  const lista = document.getElementById('inventario-lista');
  if (lista) {
    lista.addEventListener('click', function (evento) {
      const boton = evento.target.closest('[data-inv-guardar]');
      if (boton) guardarStock(boton);
    });
  }

  window.cargarInventario = cargarInventario;

  // Cargar al entrar en el Centro TPV. La sección de inventario es la inicial.
  const sesion = AuthGuard.getSession();
  if (sesion && (sesion.rol === 'admin' || sesion.rol === 'super_admin')) {
    cargarInventario();
  }
})();
