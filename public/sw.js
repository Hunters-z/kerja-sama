// Service worker minimal Kerja Sama (PWA): cache shell aplikasi saat install,
// stale-while-revalidate untuk aset same-origin, network-first untuk navigasi.
// Data (localStorage / Supabase) TIDAK pernah di-cache di sini.
const CACHE = 'kerja-sama-v3'
const CORE = ['/', '/index.html', '/theme-init.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/icon-512-maskable.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    // Navigasi: jaringan dulu, jatuh ke cache bila offline.
    event.respondWith(fetch(request, { cache: 'no-store' }).catch(() => caches.match('/index.html')))
    return
  }
  if (new URL(request.url).pathname === '/sw.js') return
  // Aset: sajikan cache sambil memperbarui di latar belakang.
  // Response HARUS di-clone secara sinkron sebelum dikembalikan ke halaman:
  // clone yang ditunda (di dalam .then caches.open) balapan dengan konsumsi
  // body oleh halaman dan melempar "Response body is already used".
  event.respondWith(
    caches.match(request).then(cached => {
      const network = fetch(request).then(res => {
        if (res && res.ok) {
          const copy = res.clone()
          caches.open(CACHE).then(c => c.put(request, copy)).catch(() => {})
        }
        return res
      }).catch(() => cached)
      return cached || network
    })
  )
})
