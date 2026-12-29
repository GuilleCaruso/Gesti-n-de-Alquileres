// Solo para /resumen/ (la app no usa service worker): primero la red; si no hay, la copia que guardó la página.
// No guarda datos ni pasa por acá nada de Firebase.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).catch(async () => (await caches.match(e.request, { ignoreVary: true })) || Response.error()));
});
