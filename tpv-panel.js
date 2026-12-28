// ============================================================
// Centro TPV · navegación y control de acceso
// ============================================================

window.SUPABASE_URL = 'https://afarkzyxssgcpmnquqdp.supabase.co';
window.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFmYXJrenl4c3NnY3BtbnF1cWRwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMxMzI2NTUsImV4cCI6MjEwODcwODY1NX0.J7gSycaeum0bUzx9tss5OM4WfPUt5BswqxnSEI0RgiY';

(function () {
  'use strict';

  if (typeof AuthGuard === 'undefined') {
    window.location.replace('admin.html');
    return;
  }

  const sesion = AuthGuard.getSession();
  if (!sesion || !sesion.token) {
    window.location.replace('admin.html');
    return;
  }

  if (sesion.rol !== 'admin' && sesion.rol !== 'super_admin') {
    if (sesion.rol === 'cajero') window.location.replace('tpv.html?v=2');
    else if (sesion.rol === 'cocina') window.location.replace('cocina.html');
    else window.location.replace('admin.html');
    return;
  }

  const cargando = document.getElementById('tpv-panel-cargando');
  const app = document.getElementById('tpv-panel-app');
  const usuario = document.getElementById('tpv-panel-usuario');
  if (usuario) usuario.textContent = sesion.email + ' · ' + sesion.rol;
  if (cargando) cargando.hidden = true;
  if (app) app.hidden = false;

  let alertaTimer = null;
  window.mostrarAlertaTPV = function (texto, tipo) {
    const caja = document.getElementById('tpv-panel-alerta');
    if (!caja) return;
    caja.textContent = texto;
    caja.className = 'tpv-panel-alerta' + (tipo === 'ok' ? ' ok' : '');
    caja.hidden = false;
    if (alertaTimer) clearTimeout(alertaTimer);
    alertaTimer = setTimeout(function () { caja.hidden = true; }, 4500);
  };

  function mostrarSeccion(id, evento) {
    document.querySelectorAll('.tpv-panel-seccion').forEach(function (sec) {
      sec.classList.toggle('activa', sec.id === 'tpv-panel-' + id);
    });
    document.querySelectorAll('.tpv-nav-btn').forEach(function (boton) {
      boton.classList.toggle('activo', boton.getAttribute('data-seccion') === id);
    });
    if (id === 'inventario' && typeof window.cargarInventario === 'function') {
      window.cargarInventario();
    }
    if (id === 'ventas' && typeof window.cargarReportes === 'function') {
      window.cargarReportes();
    }
    if (id === 'configuracion' && typeof window.cargarConfiguracionTPV === 'function') {
      window.cargarConfiguracionTPV();
    }
  }

  document.querySelectorAll('.tpv-nav-btn[data-seccion]').forEach(function (boton) {
    boton.addEventListener('click', function (evento) {
      mostrarSeccion(boton.getAttribute('data-seccion'), evento);
    });
  });

  // Cargar inventario al entrar en el Centro TPV.
  if (typeof window.cargarInventario === 'function') {
    window.cargarInventario();
  }
})();
