// Service worker : application disponible hors connexion + réception des fichiers partagés depuis Android.
const VERSION = '__VERSION__'
const FILES = ['__FILES__']
const APP = 'app-' + VERSION
const KEEP = [APP, 'posters', 'ocr-v1', 'shared']

self.addEventListener('install', (e) => {
  // Sans attente : un onglet oublié ne doit pas bloquer la mise à jour.
  self.skipWaiting()
  e.waitUntil(caches.open(APP).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => {
        // La version précédente reste en réserve pour une page encore ouverte dessus.
        const old = ks.filter((k) => !KEEP.includes(k))
        return Promise.all(old.slice(0, -1).map((k) => caches.delete(k)))
      })
      .then(() => self.clients.claim()),
  )
})

async function receiveShare(request) {
  const form = await request.formData()
  const file = form.getAll('file').find((f) => f instanceof File)
  const cache = await caches.open('shared')
  await cache.delete('./shared-file')
  if (file) {
    await cache.put('./shared-file', new Response(file, {
      headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-Name': encodeURIComponent(file.name) },
    }))
  }
  return Response.redirect(new URL('./#/partage', self.registration.scope).href, 303)
}

async function cacheFirst(request, name) {
  const hit = (await caches.match(request.url, { ignoreVary: true, cacheName: APP })) ?? (await caches.match(request.url, { ignoreVary: true }))
  if (hit) return hit
  const res = await fetch(request)
  if (name && res.ok) (await caches.open(name)).put(request.url, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  const scope = new URL(self.registration.scope)
  if (e.request.method === 'POST' && url.origin === scope.origin && url.pathname === scope.pathname + 'share') {
    e.respondWith(receiveShare(e.request))
    return
  }
  if (e.request.method !== 'GET') return
  if (url.hostname === 'image.tmdb.org') {
    e.respondWith(cacheFirst(e.request))
    return
  }
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.match('./', { cacheName: APP }).then((r) => r || fetch(e.request)))
    return
  }
  e.respondWith(cacheFirst(e.request, url.pathname.includes('/ocr/') ? 'ocr-v1' : undefined))
})
