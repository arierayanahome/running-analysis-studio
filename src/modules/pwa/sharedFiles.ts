/** 0.11.40: file yang dibagikan dari aplikasi lain (Android) — dititipkan public/share-target.js di cache ini. */
export const SHARED_CACHE = 'rt40-shared-files'

const KNOWN = /\.(zip|csv|gpx|fit|tcx|gz)$/i

/** Nama dengan akhiran yang dikenali; Android kadang membagikan file tanpa akhiran → dikenali dari isinya. */
export function nameFromContent(name: string, head: Uint8Array): string {
  const base = name.trim() || 'lari'
  if (KNOWN.test(base)) return base
  const text = new TextDecoder().decode(head)
  const ext =
    head[0] === 0x50 && head[1] === 0x4b ? 'zip' : head[0] === 0x1f && head[1] === 0x8b ? 'gz' : text.slice(8, 12) === '.FIT' ? 'fit' : /<gpx[\s>]/i.test(text) ? 'gpx' : /<TrainingCenterDatabase/i.test(text) ? 'tcx' : null
  return ext ? `${base}.${ext}` : base
}

/** Ambil semua file titipan lalu hapus dari cache (sekali pakai). */
export async function takeSharedFiles(): Promise<File[]> {
  if (!('caches' in globalThis) || !(await caches.has(SHARED_CACHE))) return []
  const cache = await caches.open(SHARED_CACHE)
  const files: File[] = []
  for (const key of await cache.keys()) {
    const res = await cache.match(key)
    if (!res) continue
    const blob = await res.blob()
    const head = new Uint8Array(await blob.slice(0, 2048).arrayBuffer())
    files.push(new File([blob], nameFromContent(decodeURIComponent(res.headers.get('x-file-name') ?? ''), head)))
  }
  await caches.delete(SHARED_CACHE)
  return files
}
