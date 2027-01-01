/**
 * 0.11.40: menerima file dari menu Bagikan Android (share_target di manifest). Diimpor oleh sw.js.
 * File hanya dititipkan di cache perangkat ini, lalu dibaca & dihapus oleh halaman #runs/shared. Tidak ada yang diunggah.
 * Nama cache & header harus sama dengan src/modules/pwa/sharedFiles.ts.
 */
self.addEventListener('fetch', (event) => {
  const scope = self.registration.scope
  if (event.request.method !== 'POST' || new URL(event.request.url).pathname !== new URL('share-target', scope).pathname) return
  event.respondWith(
    (async () => {
      try {
        const files = (await event.request.formData()).getAll('files').filter((f) => typeof f !== 'string' && f.size > 0)
        const cache = await caches.open('rt40-shared-files')
        const at = Date.now()
        await Promise.all(files.map((f, i) => cache.put(new URL(`shared-file/${at}-${i}`, scope).href, new Response(f, { headers: { 'x-file-name': encodeURIComponent(f.name || '') } }))))
      } catch (e) {
        console.error('Gagal menerima file yang dibagikan', e)
      }
      // tanpa file pun tetap dibuka: halaman menjelaskan bahwa tidak ada file yang diterima
      return Response.redirect(`${scope}#runs/shared`, 303)
    })(),
  )
})
