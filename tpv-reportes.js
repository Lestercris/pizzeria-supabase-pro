// ============================================================
// Centro TPV · Ventas y cierres
// ============================================================

(function () {
  'use strict';

  if (typeof AuthGuard === 'undefined') return;

  const METODO = {
    efectivo: 'Efectivo',
    tarjeta: 'Tarjeta',
    bizum: 'Bizum',
    transferencia: 'Transferencia',
    vale: 'Vale',
    invitacion: 'Invitación',
    otro: 'Otro'
  };
  const SERVICIO = { barra: 'Barra', recoger: 'Recoger', mesa: 'Mesa', reparto: 'Reparto' };

  let sesiones = [];
  let ventas = [];
  let pagos = [];
  let items = [];
  let movimientos = [];
  let cargando = false;
  let ultimoInforme = { ventas: [], sesiones: [] };

  function $(id) { return document.getElementById(id); }
  function esc(valor) {
    return String(valor == null ? '' : valor)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function eur(valor) {
    const n = Number(valor);
    return (isFinite(n) ? n : 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  }
  function redondear(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
  function fechaLocal(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
    } catch (e) { return iso; }
  }
  function fechaInput(d) {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + dd;
  }
  function limites(desde, hasta) {
    const d = desde ? new Date(desde + 'T00:00:00') : new Date();
    const h = hasta ? new Date(hasta + 'T23:59:59.999') : new Date();
    return { desde: d.getTime(), hasta: h.getTime() };
  }
  function enRango(iso, limitesRango) {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    if (!isFinite(t)) return false;
    return t >= limitesRango.desde && t <= limitesRango.hasta;
  }
  function sesionLabel(s) {
    return (s.estado === 'abierta' ? 'Abierta · ' : 'Cerrada · ') + fechaLocal(s.abierta_at);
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

  async function cargarReportes() {
    if (cargando) return;
    cargando = true;

    try {
      const [s, v, p, i, m] = await Promise.all([
        fetchTabla('/rest/v1/tpv_sesiones?select=*&order=abierta_at.desc&limit=200'),
        fetchTabla('/rest/v1/tpv_ventas?select=*&order=fecha.desc&limit=1000'),
        fetchTabla('/rest/v1/tpv_pagos?select=*&limit=5000'),
        fetchTabla('/rest/v1/tpv_venta_items?select=*&limit=5000'),
        fetchTabla('/rest/v1/tpv_movimientos_caja?select=*&limit=5000')
      ]);
      sesiones = Array.isArray(s) ? s : [];
      ventas = Array.isArray(v) ? v : [];
      pagos = Array.isArray(p) ? p : [];
      items = Array.isArray(i) ? i : [];
      movimientos = Array.isArray(m) ? m : [];

      const hoy = new Date();
      const hace = new Date(); hace.setDate(hoy.getDate() - 6);
      if (!$('rep-desde').value) $('rep-desde').value = fechaInput(hace);
      if (!$('rep-hasta').value) $('rep-hasta').value = fechaInput(hoy);

      aplicarFiltros();
    } catch (error) {
      const detalle = error && error.message ? error.message : 'No se pudieron cargar los informes.';
      if ($('rep-resumen')) $('rep-resumen').innerHTML = '<p class="rep-vacio">' + esc(detalle) + '</p>';
      if (typeof window.mostrarAlertaTPV === 'function' && detalle !== 'SESION_CADUCADA') {
        window.mostrarAlertaTPV('Error al cargar los informes: ' + detalle, 'error');
      }
    } finally {
      cargando = false;
    }
  }

  function actualizarSelectSesiones(lista) {
    const select = $('rep-sesion');
    if (!select) return;
    const actual = select.value;
    select.innerHTML = '<option value="">Todas las sesiones</option>' + lista.map(function (s) {
      return '<option value="' + esc(s.id) + '">' + esc(sesionLabel(s)) + '</option>';
    }).join('');
    if (actual && lista.some(function (s) { return String(s.id) === String(actual); })) {
      select.value = actual;
    } else {
      select.value = '';
    }
  }

  function aplicarFiltros() {
    const rango = limites($('rep-desde').value, $('rep-hasta').value);
    const ventasRango = ventas.filter(function (v) { return enRango(v.fecha, rango); });
    const sesionesConVentas = new Set(ventasRango.map(function (v) { return String(v.sesion_id); }));
    const sesionesRango = sesiones.filter(function (s) {
      return s.estado === 'abierta' || enRango(s.abierta_at, rango) || sesionesConVentas.has(String(s.id));
    });

    actualizarSelectSesiones(sesionesRango);
    const sesionId = $('rep-sesion').value;
    const sesionesMostrar = sesionId
      ? sesionesRango.filter(function (s) { return String(s.id) === String(sesionId); })
      : sesionesRango;
    const ventasMostrar = ventasRango.filter(function (v) {
      return !sesionId || String(v.sesion_id) === String(sesionId);
    }).sort(function (a, b) { return new Date(b.fecha).getTime() - new Date(a.fecha).getTime(); });

    ultimoInforme = { ventas: ventasMostrar, sesiones: sesionesMostrar };
    renderizarResumen(ventasMostrar);
    renderizarSesiones(sesionesMostrar);
    renderizarMetodos(ventasMostrar);
    renderizarProductos(ventasMostrar);
    renderizarVentas(ventasMostrar);
  }

  function pagosDeVenta(ventaId) {
    return pagos.filter(function (p) { return String(p.venta_id) === String(ventaId); });
  }

  function renderizarResumen(lista) {
    const pagadas = lista.filter(function (v) { return v.estado === 'pagada'; });
    const total = redondear(pagadas.reduce(function (suma, v) { return suma + Number(v.total || 0); }, 0));
    const porMetodo = {};
    pagadas.forEach(function (v) {
      pagosDeVenta(v.id).forEach(function (p) {
        porMetodo[p.metodo] = redondear((porMetodo[p.metodo] || 0) + Number(p.importe || 0));
      });
    });
    const efectivo = porMetodo.efectivo || 0;
    const tarjeta = porMetodo.tarjeta || 0;
    const otros = redondear(Object.keys(porMetodo).filter(function (k) { return k !== 'efectivo' && k !== 'tarjeta'; }).reduce(function (s, k) { return s + porMetodo[k]; }, 0));

    $('rep-resumen').innerHTML =
      '<div class="rep-dato"><span>Total ventas</span><strong>' + eur(total) + '</strong></div>' +
      '<div class="rep-dato"><span>Nº de tickets</span><strong>' + pagadas.length + '</strong></div>' +
      '<div class="rep-dato verde"><span>Efectivo</span><strong>' + eur(efectivo) + '</strong></div>' +
      '<div class="rep-dato"><span>Tarjeta</span><strong>' + eur(tarjeta) + '</strong></div>' +
      '<div class="rep-dato"><span>Otros métodos</span><strong>' + eur(otros) + '</strong></div>';
  }

  function resumenSesion(s) {
    const ventasSesion = ventas.filter(function (v) {
      return String(v.sesion_id) === String(s.id) && v.estado === 'pagada';
    });
    const total = redondear(ventasSesion.reduce(function (suma, v) { return suma + Number(v.total || 0); }, 0));
    const ids = new Set(ventasSesion.map(function (v) { return String(v.id); }));
    let efectivo = 0;
    pagos.forEach(function (p) {
      if (ids.has(String(p.venta_id)) && p.metodo === 'efectivo') efectivo += Number(p.importe || 0);
    });
    const neto = movimientos.filter(function (m) { return String(m.sesion_id) === String(s.id); })
      .reduce(function (suma, m) { return suma + (m.tipo === 'retiro' ? -Number(m.importe || 0) : Number(m.importe || 0)); }, 0);
    const esperado = s.efectivo_esperado != null
      ? Number(s.efectivo_esperado)
      : redondear(Number(s.fondo_inicial || 0) + efectivo + neto);
    return {
      total: total,
      numero: ventasSesion.length,
      esperado: esperado,
      contado: s.efectivo_contado != null ? Number(s.efectivo_contado) : null,
      diferencia: s.diferencia != null ? Number(s.diferencia) : null
    };
  }

  function renderizarSesiones(lista) {
    const cont = $('rep-sesiones');
    const seleccionada = $('rep-sesion').value;
    if (!lista.length) {
      cont.innerHTML = '<p class="rep-vacio">No hay cierres en este periodo.</p>';
      return;
    }
    cont.innerHTML = lista.map(function (s) {
      const r = resumenSesion(s);
      const activa = seleccionada && String(seleccionada) === String(s.id);
      const clase = s.estado === 'abierta' ? 'abierta' : 'cerrada';
      const dif = r.diferencia == null ? 'Abierta' : eur(r.diferencia);
      return '<button type="button" class="rep-sesion' + (activa ? ' activa' : '') + '" data-sesion="' + esc(s.id) + '">' +
        '<div class="rep-sesion-top"><strong>' + esc(fechaLocal(s.abierta_at)) + '</strong>' +
        '<span class="rep-sesion-estado ' + clase + '">' + (s.estado === 'abierta' ? 'Abierta' : 'Cerrada') + '</span></div>' +
        '<div class="rep-sesion-datos">Ventas: <strong>' + r.numero + '</strong> · <strong>' + eur(r.total) + '</strong><br>' +
        'Efectivo esperado: <strong>' + eur(r.esperado) + '</strong>' +
        (r.contado != null ? ' · Contado: <strong>' + eur(r.contado) + '</strong>' : '') +
        ' · Diferencia: <strong>' + esc(dif) + '</strong></div>' +
      '</button>';
    }).join('');
  }

  function renderizarMetodos(lista) {
    const suma = {};
    lista.filter(function (v) { return v.estado === 'pagada'; }).forEach(function (v) {
      pagosDeVenta(v.id).forEach(function (p) {
        suma[p.metodo] = redondear((suma[p.metodo] || 0) + Number(p.importe || 0));
      });
    });
    const metodos = Object.keys(suma).sort(function (a, b) { return suma[b] - suma[a]; });
    $('rep-metodos').innerHTML = metodos.length
      ? metodos.map(function (m) {
        return '<div class="rep-metodo"><span>' + esc(METODO[m] || m) + '</span><strong>' + eur(suma[m]) + '</strong></div>';
      }).join('')
      : '<p class="rep-vacio">Sin pagos en el periodo.</p>';
  }

  function renderizarProductos(lista) {
    const ids = new Set(lista.filter(function (v) { return v.estado === 'pagada'; }).map(function (v) { return String(v.id); }));
    const mapa = {};
    items.forEach(function (i) {
      if (!ids.has(String(i.venta_id))) return;
      const key = String(i.producto_id || i.producto_nombre);
      if (!mapa[key]) mapa[key] = { nombre: i.producto_nombre || 'Producto', cantidad: 0, total: 0 };
      mapa[key].cantidad += Number(i.cantidad || 0);
      mapa[key].total = redondear(mapa[key].total + Number(i.subtotal || 0));
    });
    const productos = Object.keys(mapa).map(function (k) { return mapa[k]; })
      .sort(function (a, b) { return b.total - a.total; }).slice(0, 12);
    $('rep-productos').innerHTML = productos.length
      ? productos.map(function (p) {
        return '<div class="rep-producto"><span>' + esc(p.nombre) + ' · ' + p.cantidad + ' uds.</span><strong>' + eur(p.total) + '</strong></div>';
      }).join('')
      : '<p class="rep-vacio">Sin productos vendidos en el periodo.</p>';
  }

  function renderizarVentas(lista) {
    const cont = $('rep-ventas');
    if (!lista.length) {
      cont.innerHTML = '<p class="rep-vacio">No hay ventas en el periodo.</p>';
      return;
    }
    const filas = lista.map(function (v) {
      const metodos = pagosDeVenta(v.id).map(function (p) { return METODO[p.metodo] || p.metodo; });
      const sesion = sesiones.find(function (s) { return String(s.id) === String(v.sesion_id); });
      return '<tr>' +
        '<td>#' + esc(String(v.numero || '').padStart(6, '0')) + '</td>' +
        '<td>' + esc(fechaLocal(v.fecha)) + '</td>' +
        '<td>' + esc(sesion ? fechaLocal(sesion.abierta_at) : '—') + '</td>' +
        '<td>' + esc(SERVICIO[v.servicio] || v.servicio || '') + '</td>' +
        '<td>' + esc(metodos.join(' + ') || '—') + '</td>' +
        '<td class="num">' + eur(v.total) + '</td>' +
        '<td' + (v.estado === 'anulada' ? ' class="estado-anulada"' : '') + '>' + esc(v.estado === 'anulada' ? 'Anulada' : 'Pagada') + '</td>' +
      '</tr>';
    }).join('');

    cont.innerHTML = '<table class="rep-tabla"><thead><tr>' +
      '<th>Ticket</th><th>Fecha</th><th>Sesión</th><th>Servicio</th><th>Pago</th><th>Total</th><th>Estado</th>' +
      '</tr></thead><tbody>' + filas + '</tbody></table>';
  }

  function exportarCSV() {
    const lista = ultimoInforme.ventas || [];
    const lineas = ['Ticket;Fecha;Sesión;Servicio;Pago;Total;Estado'];
    lista.forEach(function (v) {
      const metodos = pagosDeVenta(v.id).map(function (p) { return METODO[p.metodo] || p.metodo; }).join(' + ');
      const sesion = sesiones.find(function (s) { return String(s.id) === String(v.sesion_id); });
      const campos = [
        '#' + String(v.numero || '').padStart(6, '0'),
        fechaLocal(v.fecha),
        sesion ? fechaLocal(sesion.abierta_at) : '',
        SERVICIO[v.servicio] || v.servicio || '',
        metodos,
        String(Number(v.total || 0).toFixed(2)).replace('.', ','),
        v.estado === 'anulada' ? 'Anulada' : 'Pagada'
      ];
      lineas.push(campos.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(';'));
    });
    const blob = new Blob(['\ufeff' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tpv-ventas-' + fechaInput(new Date()) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const btnActualizar = $('rep-actualizar');
  if (btnActualizar) btnActualizar.addEventListener('click', cargarReportes);
  const btnAplicar = $('rep-aplicar');
  if (btnAplicar) btnAplicar.addEventListener('click', aplicarFiltros);
  const selectSesion = $('rep-sesion');
  if (selectSesion) selectSesion.addEventListener('change', aplicarFiltros);
  const btnCsv = $('rep-csv');
  if (btnCsv) btnCsv.addEventListener('click', exportarCSV);
  const btnImprimir = $('rep-imprimir');
  if (btnImprimir) btnImprimir.addEventListener('click', function () { window.print(); });

  const sesionesCont = $('rep-sesiones');
  if (sesionesCont) {
    sesionesCont.addEventListener('click', function (evento) {
      const boton = evento.target.closest('[data-sesion]');
      if (!boton) return;
      const select = $('rep-sesion');
      if (select) {
        select.value = boton.getAttribute('data-sesion');
        aplicarFiltros();
      }
    });
  }

  window.cargarReportes = cargarReportes;
})();
