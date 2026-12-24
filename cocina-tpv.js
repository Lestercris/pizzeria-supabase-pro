/* ============================================================
   Cocina · pestaña TPV
   Muestra las comandas del TPV y permite imprimir la comanda
   solo cuando el cocinero pulsa el botón.
   ============================================================ */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://afarkzyxssgcpmnquqdp.supabase.co';
  const SERVICIO_LABEL = { barra: 'Barra', recoger: 'Recoger', mesa: 'Mesa', reparto: 'Reparto' };
  const ESTADO_LABEL = { pendiente: 'Pendiente', en_preparacion: 'En preparación' };

  let panel = null;
  let grid = null;
  let estado = null;
  let ventas = [];
  let intervalo = null;
  let cargando = false;
  let iniciado = false;

  function esc(valor) {
    return String(valor == null ? '' : valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fechaHora(iso) {
    try {
      return new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
    } catch (e) { return iso || ''; }
  }

  function rpc(nombre, payload) {
    return AuthGuard.fetchWithAuth(SUPABASE_URL + '/rest/v1/rpc/' + nombre, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (datos) {
          const error = new Error(datos.message || datos.error || ('Error ' + res.status));
          error.status = res.status;
          throw error;
        });
      }
      return res.text().then(function (texto) { return texto ? JSON.parse(texto) : null; });
    });
  }

  function sesionCaducada() {
    if (typeof window.sesionCaducada === 'function') window.sesionCaducada();
    else window.location.replace('admin.html');
  }

  function montar() {
    if (iniciado) return;
    if (typeof AuthGuard === 'undefined') return;
    const sesion = AuthGuard.getSession();
    if (!sesion || !['cocina', 'admin', 'super_admin'].includes(sesion.rol)) return;
    iniciado = true;

    const header = document.querySelector('header');
    if (!header) return;

    const tabs = document.createElement('div');
    tabs.className = 'cocina-tpv-tabs';
    tabs.innerHTML =
      '<button type="button" data-vista="web" class="activo">🧾 Pedidos web</button>' +
      '<button type="button" data-vista="tpv">🖥️ TPV</button>' +
      '<span id="tpv-cocina-estado">TPV · esperando...</span>';

    header.insertAdjacentElement('afterend', tabs);

    panel = document.createElement('section');
    panel.id = 'tpv-cocina-panel';
    panel.className = 'tpv-cocina-panel';
    panel.hidden = true;
    panel.innerHTML =
      '<div class="tpv-cocina-cabecera">' +
        '<div><h2>Comandas del TPV</h2><p>Se actualiza cada 10 segundos. La comanda solo se imprime si pulsas el botón.</p></div>' +
        '<button type="button" id="tpv-btn-actualizar-cocina" class="btn-accion" style="flex:0 0 auto;padding:10px 14px;background:#3498db;">🔄 Actualizar</button>' +
      '</div>' +
      '<div id="tpv-cocina-error" class="tpv-cocina-error" hidden></div>' +
      '<div id="tpv-cocina-grid" class="tpv-cocina-grid"></div>';

    const empty = document.querySelector('.empty-state');
    if (empty && empty.parentNode) empty.insertAdjacentElement('afterend', panel);
    else document.body.appendChild(panel);

    grid = panel.querySelector('#tpv-cocina-grid');
    estado = tabs.querySelector('#tpv-cocina-estado');

    tabs.addEventListener('click', function (e) {
      const boton = e.target.closest('[data-vista]');
      if (!boton) return;
      mostrarVista(boton.getAttribute('data-vista'));
    });

    panel.querySelector('#tpv-btn-actualizar-cocina').addEventListener('click', function () {
      cargar();
    });

    panel.addEventListener('click', function (e) {
      const boton = e.target.closest('[data-accion]');
      if (!boton) return;
      const id = boton.getAttribute('data-id');
      const accion = boton.getAttribute('data-accion');

      if (accion === 'imprimir') {
        const venta = ventas.find(function (v) { return String(v.id) === String(id); });
        if (venta) imprimirComanda(venta);
        return;
      }
      if (accion === 'estado') {
        cambiarEstado(id, boton.getAttribute('data-estado'), boton);
      }
    });
  }

  function mostrarVista(vista) {
    const esTpv = vista === 'tpv';
    document.body.classList.toggle('modo-tpv', esTpv);
    if (panel) panel.hidden = !esTpv;
    document.querySelectorAll('.cocina-tpv-tabs [data-vista]').forEach(function (b) {
      b.classList.toggle('activo', b.getAttribute('data-vista') === vista);
    });

    if (esTpv) {
      iniciar();
    } else {
      detener();
      if (typeof window.obtenerPedidos === 'function') window.obtenerPedidos();
    }
  }

  function iniciar() {
    if (intervalo) clearInterval(intervalo);
    cargar();
    intervalo = setInterval(cargar, 10000);
  }

  function detener() {
    if (intervalo) { clearInterval(intervalo); intervalo = null; }
  }

  async function cargar() {
    if (cargando) return;
    cargando = true;
    if (estado) estado.textContent = 'TPV · actualizando...';
    const errorBox = panel.querySelector('#tpv-cocina-error');
    errorBox.hidden = true;

    try {
      const datos = await rpc('tpv_cocina_pendientes', {});
      ventas = Array.isArray(datos) ? datos : [];
      renderizar();
      if (estado) estado.textContent = 'TPV · ' + ventas.length + ' comanda' + (ventas.length === 1 ? '' : 's');
    } catch (e) {
      if (e && (e.message === 'SESION_CADUCADA' || e.status === 401)) {
        sesionCaducada();
        return;
      }
      errorBox.textContent = e && e.message ? e.message : 'No se pudieron cargar las comandas del TPV.';
      errorBox.hidden = false;
      if (estado) estado.textContent = 'TPV · error';
      if (!ventas.length) grid.innerHTML = '<p class="tpv-cocina-vacio">No se pudieron cargar las comandas.</p>';
    } finally {
      cargando = false;
    }
  }

  function renderizar() {
    if (!grid) return;
    if (!ventas.length) {
      grid.innerHTML = '<p class="tpv-cocina-vacio">No hay comandas del TPV pendientes.</p>';
      return;
    }

    grid.innerHTML = ventas.map(function (v) {
      const items = (v.items || []).map(function (item) {
        return '<li><span class="cant">' + esc(item.cantidad) + ' ×</span><span>' + esc(item.producto_nombre) +
          (item.notas ? '<span class="nota">Nota: ' + esc(item.notas) + '</span>' : '') + '</span></li>';
      }).join('');

      const meta = [];
      if (v.mesa) meta.push(v.servicio === 'mesa' ? 'Nº ' + esc(v.mesa) : 'Mesa ' + esc(v.mesa));
      if (v.cliente_nombre) meta.push(esc(v.cliente_nombre));
      const servicio = SERVICIO_LABEL[v.servicio] || v.servicio || '';
      const estadoVenta = v.estado_cocina === 'en_preparacion' ? 'en_preparacion' : 'pendiente';
      const botones = [];
      botones.push('<button type="button" class="btn-imprimir" data-accion="imprimir" data-id="' + esc(v.id) + '">🖨️ Imprimir comanda</button>');
      if (estadoVenta === 'pendiente') {
        botones.push('<button type="button" class="btn-empezar" data-accion="estado" data-estado="en_preparacion" data-id="' + esc(v.id) + '">▶️ Empezar</button>');
      }
      botones.push('<button type="button" class="btn-listo" data-accion="estado" data-estado="listo" data-id="' + esc(v.id) + '">✅ Listo</button>');

      return '<article class="tpv-comanda ' + (estadoVenta === 'en_preparacion' ? 'en-preparacion' : '') + '">' +
        '<div class="tpv-comanda-head">' +
          '<div>' +
            '<h3>Ticket #' + esc(String(v.numero || '').padStart(6, '0')) + '</h3>' +
            '<div class="meta">' + esc(servicio) + (meta.length ? ' · ' + meta.join(' · ') : '') + '<br>' + esc(fechaHora(v.fecha)) + '</div>' +
          '</div>' +
          '<span class="tpv-comanda-estado">' + esc(ESTADO_LABEL[estadoVenta] || estadoVenta) + '</span>' +
        '</div>' +
        '<div class="tpv-comanda-body">' +
          '<ul class="tpv-comanda-items">' + (items || '<li>Sin artículos</li>') + '</ul>' +
          (v.notas ? '<div class="tpv-comanda-notas">Nota: ' + esc(v.notas) + '</div>' : '') +
        '</div>' +
        '<div class="tpv-comanda-footer">' + botones.join('') + '</div>' +
      '</article>';
    }).join('');
  }

  async function cambiarEstado(id, nuevoEstado, boton) {
    if (!nuevoEstado || boton) {
      if (boton) { boton.disabled = true; boton.textContent = 'Guardando...'; }
    }
    try {
      await rpc('tpv_cocina_actualizar_estado', { p_venta_id: id, p_estado: nuevoEstado });
      await cargar();
    } catch (e) {
      if (e && (e.message === 'SESION_CADUCADA' || e.status === 401)) {
        sesionCaducada();
        return;
      }
      if (boton) {
        boton.disabled = false;
        boton.textContent = nuevoEstado === 'en_preparacion' ? '▶️ Empezar' : '✅ Listo';
      }
      const errorBox = panel.querySelector('#tpv-cocina-error');
      errorBox.textContent = e && e.message ? e.message : 'No se pudo actualizar la comanda.';
      errorBox.hidden = false;
    }
  }

  function imprimirComanda(v) {
    const items = (v.items || []).map(function (item) {
      const nota = item.notas ? '<div class="comanda-nota">Nota: ' + esc(item.notas) + '</div>' : '';
      return '<tr><td>' + esc(item.cantidad) + ' × ' + esc(item.producto_nombre) + nota + '</td></tr>';
    }).join('');
    const meta = [];
    if (v.mesa) meta.push(v.servicio === 'mesa' ? 'Nº ' + esc(v.mesa) : 'Mesa ' + esc(v.mesa));
    if (v.cliente_nombre) meta.push(esc(v.cliente_nombre));
    const servicio = SERVICIO_LABEL[v.servicio] || v.servicio || '';

    const contenido = '<div class="comanda">' +
      '<div class="comanda-centro"><div class="comanda-marca">🍕</div><div class="comanda-titulo">COMANDA TPV</div></div>' +
      '<div class="comanda-sep"></div>' +
      '<div class="comanda-linea"><span>Ticket</span><strong>#' + esc(String(v.numero || '').padStart(6, '0')) + '</strong></div>' +
      '<div class="comanda-linea"><span>Servicio</span><span>' + esc(servicio) + (meta.length ? ' · ' + meta.join(' · ') : '') + '</span></div>' +
      '<div class="comanda-linea"><span>Hora</span><span>' + esc(fechaHora(v.fecha)) + '</span></div>' +
      '<div class="comanda-sep"></div>' +
      '<table class="comanda-tabla">' + items + '</table>' +
      (v.notas ? '<div class="comanda-sep"></div><div class="comanda-nota-general">Nota: ' + esc(v.notas) + '</div>' : '') +
      '<div class="comanda-sep"></div>' +
      '<div class="comanda-centro comanda-gracias">Cocina TPV</div>' +
      '</div>';

    const ventana = window.open('', '_blank', 'width=430,height=720');
    if (!ventana) {
      alert('El navegador ha bloqueado la ventana de impresión. Permite las ventanas emergentes.');
      return;
    }
    const css = `
      @page { margin: 5mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: "Courier New", Courier, monospace; color: #111; font-size: 13px; line-height: 1.45; }
      .comanda { width: 72mm; max-width: 100%; margin: 0 auto; }
      .comanda-centro { text-align: center; }
      .comanda-marca { font-size: 22px; }
      .comanda-titulo { font-weight: 700; font-size: 17px; letter-spacing: 1px; }
      .comanda-sep { border-top: 1px dashed #333; margin: 7px 0; }
      .comanda-linea { display: flex; justify-content: space-between; gap: 8px; }
      .comanda-tabla { width: 100%; border-collapse: collapse; }
      .comanda-tabla td { padding: 4px 0; font-size: 15px; vertical-align: top; }
      .comanda-nota { font-size: 10px; font-style: italic; padding-left: 8px; }
      .comanda-nota-general { font-size: 12px; font-weight: 700; }
      .comanda-gracias { margin-top: 3px; font-size: 10px; }
      @media print { .comanda { page-break-inside: avoid; } }
    `;
    ventana.document.open();
    ventana.document.write('<!doctype html><html lang="es"><head><meta charset="UTF-8"><title>Comanda TPV</title><style>' + css + '</style></head><body>' + contenido +
      '<script>window.onload = function () { setTimeout(function () { window.print(); }, 150); };<\/script></body></html>');
    ventana.document.close();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', montar);
  } else {
    montar();
  }
})();
