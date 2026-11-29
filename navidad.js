/* ============================================================
   Animaciones de Navidad · Pizzería Hermanos Rivas
   Se activan desde el panel de administración (clave navidad_activa).
   Si el ajuste no existe todavía, se muestran por defecto.
   ============================================================ */
(function () {
  'use strict';

  if (window.__navidadIniciada) return;
  window.__navidadIniciada = true;

  const SUPABASE_URL = 'https://afarkzyxssgcpmnquqdp.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFmYXJrenl4c3NnY3BtbnF1cWRwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMxMzI2NTUsImV4cCI6MjEwODcwODY1NX0.J7gSycaeum0bUzx9tss5OM4WfPUt5BswqxnSEI0RgiY';
  const STORAGE_KEY = 'pizzeria_navidad_oculta';
  const REDUCIDO = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  let activa = false;
  let oculta = false;
  let root = null;
  let boton = null;

  function leerOculta() {
    try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch (e) { return false; }
  }

  function guardarOculta(valor) {
    try {
      if (valor) localStorage.setItem(STORAGE_KEY, '1');
      else localStorage.removeItem(STORAGE_KEY);
    } catch (e) { /* localStorage no disponible */ }
  }

  async function consultarActiva() {
    const control = new AbortController();
    const temporizador = setTimeout(function () { control.abort(); }, 7000);
    try {
      const url = SUPABASE_URL + '/rest/v1/configuracion?select=clave,valor&clave=eq.navidad_activa';
      const respuesta = await fetch(url, {
        headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY },
        cache: 'no-store',
        signal: control.signal
      });
      if (!respuesta.ok) return false;
      const datos = await respuesta.json();
      // Si el ajuste aún no existe, Navidad está activada por defecto.
      if (!Array.isArray(datos) || datos.length === 0) return true;
      return String(datos[0].valor).trim().toLowerCase() === 'true';
    } catch (e) {
      return false;
    } finally {
      clearTimeout(temporizador);
    }
  }

  function crearNieve() {
    if (REDUCIDO) return;
    const capa = document.createElement('div');
    capa.id = 'navidad-root';
    capa.setAttribute('aria-hidden', 'true');
    const total = window.innerWidth < 700 ? 24 : 46;
    for (let i = 0; i < total; i++) {
      const copo = document.createElement('span');
      copo.className = 'nav-copo';
      const tamano = (Math.random() * 6 + 4).toFixed(1);
      copo.style.setProperty('--x', (Math.random() * 100).toFixed(2) + '%');
      copo.style.setProperty('--s', tamano + 'px');
      copo.style.setProperty('--o', (Math.random() * 0.4 + 0.45).toFixed(2));
      copo.style.setProperty('--d', (Math.random() * 10 + 9).toFixed(1) + 's');
      copo.style.setProperty('--delay', (-Math.random() * 19).toFixed(1) + 's');
      copo.style.setProperty('--drift', (Math.random() * 90 - 45).toFixed(0) + 'px');
      copo.style.setProperty('--spin', (Math.random() * 7 + 4).toFixed(1) + 's');
      capa.appendChild(copo);
    }
    document.body.appendChild(capa);
    root = capa;
  }

  function crearLuces() {
    const header = document.querySelector('header');
    if (!header || header.querySelector('.nav-guirnalda')) return;
    const guirnalda = document.createElement('div');
    guirnalda.className = 'nav-guirnalda';
    guirnalda.setAttribute('aria-hidden', 'true');
    const colores = [
      ['#ff5a5f', 'rgba(255, 90, 95, 0.9)'],
      ['#ffd166', 'rgba(255, 209, 102, 0.9)'],
      ['#7bed9f', 'rgba(123, 237, 159, 0.9)'],
      ['#74b9ff', 'rgba(116, 185, 255, 0.9)'],
      ['#ffffff', 'rgba(255, 255, 255, 0.9)']
    ];
    const total = window.innerWidth < 700 ? 14 : 24;
    for (let i = 0; i < total; i++) {
      const bombilla = document.createElement('span');
      bombilla.className = 'nav-bombilla';
      const color = colores[i % colores.length];
      bombilla.style.setProperty('--color', color[0]);
      bombilla.style.setProperty('--glow', color[1]);
      bombilla.style.setProperty('--speed', (Math.random() * 1.6 + 1.2).toFixed(2) + 's');
      bombilla.style.setProperty('--delay', (Math.random() * 2).toFixed(2) + 's');
      guirnalda.appendChild(bombilla);
    }
    header.appendChild(guirnalda);
  }

  function crearEstrella() {
    const header = document.querySelector('header');
    if (!header || header.querySelector('.nav-estrella')) return;
    const estrella = document.createElement('span');
    estrella.className = 'nav-estrella';
    estrella.setAttribute('aria-hidden', 'true');
    header.appendChild(estrella);
  }

  function ponerDecoracion() {
    document.body.classList.add('navidad-on');
    crearNieve();
    crearLuces();
    crearEstrella();
  }

  function quitarDecoracion() {
    document.body.classList.remove('navidad-on');
    if (root) { root.remove(); root = null; }
    document.querySelectorAll('header .nav-guirnalda, header .nav-estrella').forEach(function (el) { el.remove(); });
  }

  function actualizarBoton() {
    if (!boton) return;
    boton.classList.toggle('off', oculta);
    boton.setAttribute('aria-pressed', oculta ? 'true' : 'false');
    const titulo = oculta ? 'Mostrar las animaciones de Navidad' : 'Ocultar las animaciones de Navidad';
    boton.title = titulo;
    boton.setAttribute('aria-label', titulo);
  }

  function crearBoton() {
    if (boton) return;
    const btn = document.createElement('button');
    btn.id = 'navidad-toggle';
    btn.type = 'button';
    btn.innerHTML = '<span aria-hidden="true">❄️</span>';
    btn.addEventListener('click', function () {
      oculta = !oculta;
      guardarOculta(oculta);
      if (oculta) quitarDecoracion();
      else ponerDecoracion();
      actualizarBoton();
    });
    const header = document.querySelector('header');
    (header || document.body).appendChild(btn);
    boton = btn;
    actualizarBoton();
  }

  async function iniciar() {
    activa = await consultarActiva();
    if (!activa) return;
    oculta = leerOculta();
    crearBoton();
    if (!oculta) ponerDecoracion();
    actualizarBoton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
