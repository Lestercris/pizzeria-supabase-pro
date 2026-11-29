/* ============================================================
   Configuración de Navidad en el panel de administración
   Archivo independiente: no modifica las funciones existentes.
   ============================================================ */
(function () {
  'use strict';

  const CLAVE = 'navidad_activa';
  let iniciado = false;

  function mostrarMensaje(texto, tipo) {
    const msg = document.getElementById('navidad-config-msg');
    if (!msg) return;
    msg.textContent = texto;
    msg.style.display = texto ? 'block' : 'none';
    msg.style.color = tipo === 'error' ? '#c0392b' : '#27ae60';
  }

  function actualizarEstado() {
    const checkbox = document.getElementById('cfg-navidad-activa');
    const estado = document.getElementById('cfg-navidad-estado');
    if (!checkbox || !estado) return;
    estado.textContent = checkbox.checked ? 'Activadas' : 'Desactivadas';
    estado.style.color = checkbox.checked ? '#27ae60' : '#95a5a6';
  }

  async function cargarNavidad() {
    const checkbox = document.getElementById('cfg-navidad-activa');
    if (!checkbox) return;
    try {
      const datos = await fetchSupabase('/rest/v1/configuracion?select=clave,valor&clave=eq.' + CLAVE);
      const fila = Array.isArray(datos) ? datos[0] : null;
      // Si la fila no existe todavía, la web muestra Navidad por defecto.
      checkbox.checked = fila ? String(fila.valor).trim().toLowerCase() === 'true' : true;
    } catch (error) {
      checkbox.checked = true;
    }
    actualizarEstado();
  }

  async function guardarNavidad() {
    const checkbox = document.getElementById('cfg-navidad-activa');
    const boton = document.getElementById('btn-guardar-navidad');
    if (!checkbox || !boton) return;

    const valor = checkbox.checked ? 'true' : 'false';
    boton.disabled = true;
    boton.textContent = 'Guardando...';

    try {
      try {
        await fetchSupabase('/rest/v1/configuracion', {
          method: 'POST',
          headers: { 'Prefer': 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify([{ clave: CLAVE, valor: valor }])
        });
      } catch (errorPost) {
        // Si ya existe la fila pero no se permite insertar, se intenta actualizar.
        const actualizados = await fetchSupabase('/rest/v1/configuracion?clave=eq.' + CLAVE, {
          method: 'PATCH',
          body: JSON.stringify({ valor: valor })
        });
        if (!Array.isArray(actualizados) || actualizados.length === 0) throw errorPost;
      }

      mostrarMensaje('Guardado. Se aplicará al recargar la web pública.', 'ok');
      if (typeof mostrarAlerta === 'function') {
        mostrarAlerta('Animaciones de Navidad ' + (checkbox.checked ? 'activadas' : 'desactivadas') + '.');
      }
    } catch (error) {
      mostrarMensaje('No se pudo guardar: ' + error.message, 'error');
      if (typeof mostrarAlerta === 'function') {
        mostrarAlerta('Error al guardar las animaciones: ' + error.message, 'error');
      }
    } finally {
      boton.disabled = false;
      boton.textContent = 'Guardar animaciones';
    }
  }

  function inyectarTarjeta() {
    const seccion = document.getElementById('seccion-configuracion');
    if (!seccion || document.getElementById('navidad-config-card')) return;

    const card = document.createElement('div');
    card.className = 'seccion-card';
    card.id = 'navidad-config-card';
    card.style.marginTop = '20px';
    card.innerHTML = `
      <h3 style="margin-bottom: 8px; color: var(--primary);">🎄 Animaciones de Navidad</h3>
      <p class="help-text" style="margin-bottom: 16px;">
        Muestra nieve, luces y una estrella en la cabecera de la web. Los visitantes también pueden ocultarlas con el botón ❄️.
      </p>
      <label class="navidad-switch" for="cfg-navidad-activa">
        <input type="checkbox" id="cfg-navidad-activa">
        <span class="navidad-slider" aria-hidden="true"></span>
        <span id="cfg-navidad-estado" class="navidad-switch-texto">Activadas</span>
      </label>
      <div style="display: flex; justify-content: flex-end; margin-top: 16px;">
        <button type="button" class="btn btn-success" id="btn-guardar-navidad" style="width: auto; padding: 10px 24px;">Guardar animaciones</button>
      </div>
      <p class="help-text" id="navidad-config-msg" style="display: none; margin-top: 10px; font-weight: 600;"></p>
      <style>
        #navidad-config-card .navidad-switch {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 12px;
          cursor: pointer;
          user-select: none;
          margin: 4px 0;
        }
        #navidad-config-card .navidad-switch input {
          position: absolute;
          opacity: 0;
          width: 1px;
          height: 1px;
          margin: 0;
        }
        #navidad-config-card .navidad-slider {
          position: relative;
          display: inline-block;
          flex: 0 0 auto;
          width: 52px;
          height: 28px;
          border-radius: 999px;
          background: #cfd6db;
          box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.15);
          transition: background 0.2s ease;
        }
        #navidad-config-card .navidad-slider::after {
          content: '';
          position: absolute;
          top: 3px;
          left: 3px;
          width: 22px;
          height: 22px;
          border-radius: 50%;
          background: #fff;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
          transition: transform 0.2s ease;
        }
        #navidad-config-card .navidad-switch input:checked + .navidad-slider {
          background: #27ae60;
        }
        #navidad-config-card .navidad-switch input:checked + .navidad-slider::after {
          transform: translateX(24px);
        }
        #navidad-config-card .navidad-switch input:focus-visible + .navidad-slider {
          outline: 3px solid rgba(192, 57, 43, 0.3);
          outline-offset: 2px;
        }
        #navidad-config-card .navidad-switch-texto {
          font-weight: 600;
          color: #2c3e50;
          min-width: 96px;
        }
        #navidad-config-card .help-text {
          color: #7f8c8d;
          font-size: 0.9rem;
          line-height: 1.4;
        }
      </style>
    `;

    seccion.appendChild(card);
    // Se muestra al principio de Configuración para que sea fácil de encontrar.
    const primeraCard = seccion.querySelector('.seccion-card');
    if (primeraCard && primeraCard !== card) seccion.insertBefore(card, primeraCard);

    const checkbox = card.querySelector('#cfg-navidad-activa');
    const boton = card.querySelector('#btn-guardar-navidad');
    checkbox.addEventListener('change', actualizarEstado);
    boton.addEventListener('click', guardarNavidad);
  }

  function iniciar() {
    if (iniciado) return;
    iniciado = true;
    if (typeof fetchSupabase !== 'function') {
      console.warn('admin-navidad.js: fetchSupabase no está disponible todavía.');
      return;
    }
    inyectarTarjeta();
    cargarNavidad();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
