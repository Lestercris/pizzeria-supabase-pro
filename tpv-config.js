// ============================================================
// Centro TPV · Configuración TPV
// ============================================================

(function () {
  'use strict';

  if (typeof AuthGuard === 'undefined') return;

  const SERVICIOS = [
    { id: 'barra', nombre: 'Barra', desc: 'Venta en mostrador o barra.' },
    { id: 'recoger', nombre: 'Recoger', desc: 'Pedido para recoger en el local.' },
    { id: 'mesa', nombre: 'Mesa', desc: 'Consumo en mesa; se pide el número.' },
    { id: 'reparto', nombre: 'Reparto', desc: 'Entrega a domicilio; se pide la dirección.' }
  ];
  const METODOS = [
    { id: 'efectivo', nombre: 'Efectivo', desc: 'Cobro en efectivo con cálculo de cambio.' },
    { id: 'tarjeta', nombre: 'Tarjeta', desc: 'Cobro con datáfono.' },
    { id: 'bizum', nombre: 'Bizum', desc: 'Cobro por Bizum.' },
    { id: 'transferencia', nombre: 'Transferencia', desc: 'Transferencia bancaria.' },
    { id: 'vale', nombre: 'Vale', desc: 'Vale o tarjeta regalo.' },
    { id: 'invitacion', nombre: 'Invitación', desc: 'Invitación o consumo sin cobro.' },
    { id: 'otro', nombre: 'Otro', desc: 'Otro método que indiques en la referencia.' }
  ];
  const SERVICIOS_DEFECTO = ['barra', 'recoger', 'mesa', 'reparto'];
  const METODOS_DEFECTO = ['efectivo', 'tarjeta', 'bizum', 'transferencia', 'vale', 'invitacion'];

  let guardando = false;

  function $(id) { return document.getElementById(id); }
  function esc(valor) {
    return String(valor == null ? '' : valor)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function sesionCaducada() {
    AuthGuard.clearSession();
    window.location.replace('admin.html');
  }
  function estado(texto, tipo) {
    const caja = $('config-estado');
    if (!caja) return;
    caja.textContent = texto;
    caja.className = 'tpv-config-estado ' + (tipo || 'error');
    caja.hidden = false;
  }
  function limpiarEstado() {
    const caja = $('config-estado');
    if (caja) caja.hidden = true;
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

  function activosValidos(lista, permitidos, defecto) {
    const filtrados = Array.isArray(lista) ? lista.filter(function (x) { return permitidos.indexOf(x) !== -1; }) : [];
    return filtrados.length ? filtrados : defecto.slice();
  }

  function renderOpciones(contenedor, catalogo, activos, tipo) {
    if (!contenedor) return;
    contenedor.innerHTML = catalogo.map(function (item) {
      const marcado = activos.indexOf(item.id) !== -1 ? ' checked' : '';
      return '<label class="tpv-config-opcion">' +
        '<input type="checkbox" data-config-' + tipo + '="' + esc(item.id) + '"' + marcado + '>' +
        '<span><strong>' + esc(item.nombre) + '</strong><small>' + esc(item.desc) + '</small></span>' +
      '</label>';
    }).join('');
  }

  function renderizar(servicios, metodos) {
    renderOpciones($('config-servicios'), SERVICIOS, servicios, 'servicio');
    renderOpciones($('config-metodos'), METODOS, metodos, 'metodo');
  }

  async function cargarConfiguracionTPV() {
    limpiarEstado();
    try {
      const datos = await fetchTabla('/rest/v1/tpv_config?select=clave,valor&clave=eq.general&limit=1');
      const general = datos && datos[0] && datos[0].valor && typeof datos[0].valor === 'object' ? datos[0].valor : {};
      const servicios = activosValidos(general.servicios, SERVICIOS.map(function (s) { return s.id; }), SERVICIOS_DEFECTO);
      const metodos = activosValidos(general.metodos_pago, METODOS.map(function (m) { return m.id; }), METODOS_DEFECTO);
      renderizar(servicios, metodos);
    } catch (error) {
      const detalle = error && error.message ? error.message : 'No se pudo cargar la configuración.';
      if (detalle !== 'SESION_CADUCADA') estado('Error al cargar la configuración: ' + detalle, 'error');
      renderizar(SERVICIOS_DEFECTO, METODOS_DEFECTO);
    }
  }

  function seleccionados(tipo) {
    return Array.prototype.map.call(
      document.querySelectorAll('[data-config-' + tipo + ']:checked'),
      function (input) { return input.getAttribute('data-config-' + tipo); }
    );
  }

  async function guardarConfiguracion(evento) {
    if (evento) evento.preventDefault();
    if (guardando) return;

    const servicios = seleccionados('servicio');
    const metodos = seleccionados('metodo');
    if (!servicios.length) {
      estado('Debe quedar al menos un servicio activo.', 'error');
      return;
    }
    if (!metodos.length) {
      estado('Debe quedar al menos un método de pago activo.', 'error');
      return;
    }

    const boton = $('config-guardar');
    const textoOriginal = boton ? boton.textContent : 'Guardar configuración';
    guardando = true;
    if (boton) { boton.disabled = true; boton.textContent = 'Guardando...'; }
    limpiarEstado();

    try {
      const res = await AuthGuard.fetchWithAuth(SUPABASE_URL + '/rest/v1/rpc/tpv_guardar_config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_servicios: servicios, p_metodos_pago: metodos })
      });
      if (res.status === 401) { sesionCaducada(); return; }
      if (!res.ok) {
        let datos = {};
        try { datos = await res.json(); } catch (e) { /* sin cuerpo */ }
        throw new Error(datos.message || datos.error || ('Error ' + res.status));
      }
      estado('Configuración guardada. Recarga la pantalla de venta para aplicar los cambios.', 'ok');
      await cargarConfiguracionTPV();
      estado('Configuración guardada. Recarga la pantalla de venta para aplicar los cambios.', 'ok');
    } catch (error) {
      if (error && error.message !== 'SESION_CADUCADA') {
        estado('Error al guardar: ' + (error.message || 'No se pudo guardar.'), 'error');
      }
    } finally {
      guardando = false;
      if (boton) { boton.disabled = false; boton.textContent = textoOriginal; }
    }
  }

  const form = $('config-form');
  if (form) form.addEventListener('submit', guardarConfiguracion);
  const refrescar = $('config-actualizar');
  if (refrescar) refrescar.addEventListener('click', cargarConfiguracionTPV);

  window.cargarConfiguracionTPV = cargarConfiguracionTPV;
})();
