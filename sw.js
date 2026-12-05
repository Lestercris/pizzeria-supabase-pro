/* ============================================================
   Service Worker · Pizzería Hermanos Rivas
   Guarda el armazón público para poder abrir la app sin conexión.
   No cachea el panel de administración ni las llamadas a Supabase.
   ============================================================ */

const VERSION = 'v10';
const CACHE = 'pizzeria-pwa-' + VERSION;
const SCOPE = self.registration.scope;
const BASE = new URL(SCOPE).pathname;
const OFFLINE = new URL('offline.html', SCOPE).href;

const CORE_FILES = [
  'index.html',
  'menu.html',
  'offline.html',
  'manifest.json',
  'menu.css',
  'menu-hero.jpg',
  'qr-menu.png',
  'contacto.css',
  'contacto.js',
  'pwa.css',
  'pwa.js',
  'navidad.css',
  'navidad.js',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-192.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png',
  'favicon.ico'
];

const CORE = CORE_FILES.map(function (file) { return new URL(file, SCOPE).href; });
const PUBLIC = new Set(CORE_FILES);

function rutaRelativa(url) {
  if (!url.pathname.startsWith(BASE)) return null;
  return url.pathname.slice(BASE.length);
}

self.addEventListener('install', function (event) {
  event.waitUntil((async function () {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    const claves = await caches.keys();
    await Promise.all(
      claves
        .filter(function (clave) { return clave.startsWith('pizzeria-pwa-') && clave !== CACHE; })
        .map(function (clave) { return caches.delete(clave); })
    );
    await self.clients.claim();
  })());
});

async function redPrimero(request) {
  const cache = await caches.open(CACHE);
  try {
    const respuesta = await fetch(request, { cache: 'no-store' });
    if (respuesta && respuesta.ok) {
      cache.put(request, respuesta.clone());
    }
    return respuesta;
  } catch (error) {
    const offline = await cache.match(OFFLINE);
    if (offline) return offline;
    return new Response('Sin conexión', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

async function cachePrimero(request) {
  const cache = await caches.open(CACHE);
  const guardado = await cache.match(request, { ignoreSearch: true });
  if (guardado) return guardado;
  try {
    const respuesta = await fetch(request);
    if (respuesta && respuesta.ok) {
      cache.put(request, respuesta.clone());
    }
    return respuesta;
  } catch (error) {
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const relativo = rutaRelativa(url);
  if (relativo === null) return;

  if (request.mode === 'navigate') {
    if (relativo === '' || relativo === 'index.html' || relativo === 'menu.html') {
      event.respondWith(redPrimero(request));
    }
    return;
  }

  if (PUBLIC.has(relativo)) {
    event.respondWith(cachePrimero(request));
  }
});
