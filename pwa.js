/* ============================================================
   Instalación de la app · Pizzería Hermanos Rivas
   Aviso de instalación, instrucciones para iOS y registro del
   service worker. Archivo independiente: no toca la lógica del sitio.
   ============================================================ */
(function () {
  'use strict';

  if (window.__pwaIniciada) return;
  window.__pwaIniciada = true;

  const UA = navigator.userAgent || '';
  const ES_IOS = /iphone|ipad|ipod/i.test(UA) || (/Macintosh/i.test(UA) && navigator.maxTouchPoints > 1);
  const ES_MOVIL = ES_IOS || /android/i.test(UA) || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const STANDALONE = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const DISMISS_KEY = 'pizzeria_pwa_descartada';
  const INSTALLED_KEY = 'pizzeria_pwa_instalada';
  const DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

  let deferredPrompt = null;
  let instalada = STANDALONE || leerInstalada();
  let aviso = null;
  let botonPie = null;
  let modal = null;
  let focoAnterior = null;

  function leerInstalada() {
    try { return localStorage.getItem(INSTALLED_KEY) === '1'; } catch (e) { return false; }
  }

  function marcarInstalada() {
    instalada = true;
    try { localStorage.setItem(INSTALLED_KEY, '1'); } catch (e) { /* sin almacenamiento */ }
    ocultarAviso();
    if (botonPie) botonPie.hidden = true;
    if (modal && !modal.hidden) cerrarModal();
  }

  function fueDescartada() {
    try {
      const fecha = Number(localStorage.getItem(DISMISS_KEY) || 0);
      return fecha > 0 && (Date.now() - fecha) < DISMISS_MS;
    } catch (e) { return false; }
  }

  function descartar() {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (e) { /* sin almacenamiento */ }
  }

  function mostrarAviso() {
    if (!aviso || instalada || fueDescartada()) return;
    aviso.hidden = false;
  }

  function ocultarAviso() {
    if (aviso) aviso.hidden = true;
  }

  function crearAviso() {
    if (aviso) return;
    const caja = document.createElement('div');
    caja.id = 'pwa-install';
    caja.hidden = true;
    caja.innerHTML = '<img src="icon-192.png" alt="" width="40" height="40">' +
      '<div class="pwa-install-text"><strong>Instala nuestra app</strong><span>Acceso rápido desde tu móvil</span></div>' +
      '<button type="button" class="pwa-install-btn">Instalar</button>' +
      '<button type="button" class="pwa-install-close" aria-label="Cerrar aviso de instalación">×</button>';

    caja.querySelector('.pwa-install-btn').addEventListener('click', solicitarInstalacion);
    caja.querySelector('.pwa-install-close').addEventListener('click', function () {
      descartar();
      ocultarAviso();
    });

    document.body.appendChild(caja);
    aviso = caja;
  }

  function crearBotonPie() {
    if (botonPie || instalada) return;
    const pie = document.querySelector('.footer-bottom');
    if (!pie) return;
    const boton = document.createElement('button');
    boton.id = 'pwa-footer-install';
    boton.type = 'button';
    boton.className = 'pwa-footer-install';
    boton.innerHTML = '📲 Instalar app';
    boton.addEventListener('click', solicitarInstalacion);
    pie.appendChild(boton);
    botonPie = boton;
  }

  function crearModal() {
    if (modal) return;
    const capa = document.createElement('div');
    capa.id = 'pwa-modal';
    capa.hidden = true;
    capa.addEventListener('click', function (e) {
      if (e.target === capa) cerrarModal();
    });
    document.body.appendChild(capa);
    modal = capa;
  }

  function abrirModal() {
    crearModal();
    focoAnterior = document.activeElement;
    const pasos = ES_IOS ? [
      ['Toca el botón Compartir', 'Está en la barra de Safari: el icono con una flecha hacia arriba.'],
      ['Elige Añadir a pantalla de inicio', 'Desliza el menú si no lo ves a simple vista.'],
      ['Confirma con Añadir', 'El acceso directo aparecerá junto a tus demás aplicaciones.']
    ] : [
      ['Abre el menú del navegador', 'Toca el menú ⋮ o el botón Compartir.'],
      ['Elige Instalar aplicación', 'También puede aparecer como “Añadir a pantalla de inicio”.'],
      ['Confirma la instalación', 'La app se abrirá en pantalla completa, sin barra del navegador.']
    ];

    const nota = ES_IOS
      ? 'Si no ves el botón Compartir, abre esta página en Safari.'
      : 'En Chrome suele aparecer como “Instalar aplicación”.';

    modal.innerHTML = '<div class="pwa-modal-card" role="dialog" aria-modal="true" aria-labelledby="pwa-modal-title">' +
      '<button type="button" class="pwa-modal-close" aria-label="Cerrar">×</button>' +
      '<div class="pwa-modal-icon"><img src="icon-192.png" alt=""></div>' +
      '<h2 id="pwa-modal-title">Instala la app</h2>' +
      '<p class="pwa-modal-sub">Abre el menú de la pizzería con un toque desde la pantalla de inicio.</p>' +
      '<ol class="pwa-steps">' + pasos.map(function (paso, i) {
        return '<li><span>' + (i + 1) + '</span><div><strong>' + paso[0] + '</strong><small>' + paso[1] + '</small></div></li>';
      }).join('') + '</ol>' +
      '<p class="pwa-modal-note">' + nota + '</p>' +
      '<button type="button" class="pwa-modal-action">Entendido</button>' +
      '</div>';

    modal.querySelector('.pwa-modal-close').addEventListener('click', cerrarModal);
    modal.querySelector('.pwa-modal-action').addEventListener('click', cerrarModal);
    modal.hidden = false;
    document.body.classList.add('pwa-modal-open');

    const cerrar = modal.querySelector('.pwa-modal-close');
    if (cerrar) {
      requestAnimationFrame(function () {
        try { cerrar.focus({ preventScroll: true }); } catch (e) { cerrar.focus(); }
      });
    }
  }

  function cerrarModal() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('pwa-modal-open');
    descartar();
    if (focoAnterior && typeof focoAnterior.focus === 'function') {
      try { focoAnterior.focus({ preventScroll: true }); } catch (e) { focoAnterior.focus(); }
    }
    focoAnterior = null;
  }

  async function solicitarInstalacion() {
    if (instalada) return;

    if (deferredPrompt) {
      const evento = deferredPrompt;
      deferredPrompt = null;
      try {
        evento.prompt();
        const eleccion = await evento.userChoice;
        if (eleccion && eleccion.outcome === 'accepted') {
          marcarInstalada();
        } else {
          descartar();
          ocultarAviso();
        }
      } catch (e) {
        abrirModal();
      }
      return;
    }

    abrirModal();
  }

  window.addEventListener('beforeinstallprompt', function (event) {
    // En iOS no existe el diálogo nativo: se muestran las instrucciones.
    if (ES_IOS) return;
    event.preventDefault();
    deferredPrompt = event;
    if (ES_MOVIL && !instalada && !fueDescartada()) mostrarAviso();
  });

  window.addEventListener('appinstalled', marcarInstalada);

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && modal && !modal.hidden) cerrarModal();
  });

  function iniciarUI() {
    if (!ES_MOVIL || instalada) return;
    crearAviso();
    crearBotonPie();

    if (deferredPrompt) {
      mostrarAviso();
      return;
    }

    const espera = ES_IOS ? 1400 : 4500;
    setTimeout(function () {
      if (!instalada && !deferredPrompt && !fueDescartada()) mostrarAviso();
    }, espera);
  }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (error) {
        console.warn('No se pudo registrar el service worker:', error);
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarUI);
  } else {
    iniciarUI();
  }
})();
