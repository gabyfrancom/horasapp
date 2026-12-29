/* HorasApp Pro v2 — Service Worker.
   HTML/JS/CSS: red primero (siempre la última versión con conexión) y caché de respaldo offline.
   Sube el número de versión al cambiar archivos. */
const CACHE = "horasapp-pro-v25";
const ASSETS = ["./", "./index.html", "./css/app.css", "./js/core.js", "./js/ui.js", "./js/excel.js", "./js/ajustes.js", "./js/contratos.js", "./js/recibos.js", "./js/sss.js", "./lib/exceljs.min.js", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png", "./icons/apple-touch-icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url); if (u.origin !== self.location.origin || u.pathname.startsWith('/api/')) return;   // Supabase y CDN: directo a la red
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request).then(m => m || caches.match("./index.html"))));
});
