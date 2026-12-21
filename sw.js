// Service worker de Nexo: la app funciona sin conexión una vez abierta.
// - Navegación: primero la red (para recibir actualizaciones), si no hay
//   conexión, la última versión guardada.
// - Recursos con hash (JS/CSS/fuentes/iconos): primero la caché.
// Los datos del equipo NO pasan por aquí: viven en el navegador (localStorage
// e IndexedDB) y no se envían a ningún sitio.
const CACHE = 'nexo-v3'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('nexo-v') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return
  if (new URL(req.url).pathname.includes('/session-studio/')) return // tiene su propio service worker
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((r) => { const c = r.clone(); caches.open(CACHE).then((ca) => ca.put('./', c)); return r }).catch(() => caches.match('./').then((r) => r || caches.match(req))))
    return
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
    if (r.ok && /\.(js|css|woff2?|png|svg|webmanifest)$/.test(new URL(req.url).pathname)) { const c = r.clone(); caches.open(CACHE).then((ca) => ca.put(req, c)) }
    return r
  })))
})

// Avisos programados (best effort): si el navegador permite la
// sincronización periódica (Chrome/Android con la app instalada), revisa
// los avisos guardados por la app y muestra los que tocan.
self.addEventListener('periodicsync', (e) => {
  if (e.tag !== 'nexo-avisos') return
  e.waitUntil(mostrarAvisosPendientes())
})
self.addEventListener('message', (e) => {
  if (e.data?.tipo === 'avisos') e.waitUntil?.(guardarAvisos(e.data.avisos))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = e.notification.data?.url || './'
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus().then((c) => c.navigate?.(url)) : self.clients.openWindow(url))))
})

async function guardarAvisos(avisos) {
  const c = await caches.open('nexo-avisos')
  await c.put('avisos.json', new Response(JSON.stringify(avisos || [])))
}
async function mostrarAvisosPendientes() {
  const c = await caches.open('nexo-avisos')
  const r = await c.match('avisos.json')
  if (!r) return
  const avisos = await r.json()
  const ahora = Date.now()
  const quedan = []
  for (const a of avisos) {
    if (new Date(a.cuando).getTime() <= ahora) await self.registration.showNotification(a.titulo, { body: a.texto, icon: 'icono-192.png', tag: a.id, data: { url: a.url } })
    else quedan.push(a)
  }
  await guardarAvisos(quedan)
}
