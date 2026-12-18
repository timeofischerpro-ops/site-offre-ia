/* Service worker des deux applis installables : « Mon espace » (espace-client.html) et « Admin » (admin.html).
   Il n'est enregistré que pour ces deux pages : le site public n'est jamais concerné.
   Règle de sécurité : rien d'autre que la page « hors ligne » n'est mis en cache.
   Pas de cache des pages de connexion, des scripts ni des données : les appels à Supabase
   (autre domaine) et tous les autres fichiers passent par le réseau, sans être touchés. */
'use strict';

var VERSION = 'appli-v1';
var HORS_LIGNE = 'hors-ligne.html';

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) { return cache.add(new Request(HORS_LIGNE, { cache: 'reload' })); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (noms) {
      return Promise.all(noms.filter(function (n) { return n.indexOf('appli-') === 0 && n !== VERSION; })
        .map(function (n) { return caches.delete(n); }));
    }).then(function () {
      return self.registration.navigationPreload ? self.registration.navigationPreload.enable() : null;
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  // Seule l'ouverture de la page elle-même est concernée ; tout le reste suit le chemin normal.
  if (req.mode !== 'navigate' || req.method !== 'GET') return;
  event.respondWith((async function () {
    try {
      var preload = await event.preloadResponse;
      if (preload) return preload;
      return await fetch(req);
    } catch (e) {
      var page = await caches.match(HORS_LIGNE, { cacheName: VERSION });
      return page || new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
