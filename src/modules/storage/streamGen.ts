/**
 * 0.11.60: penanda isi tabel `activityStreams` untuk salinan ringkas (streams/pack.ts). localStorage dipakai karena
 * sinkron: penanda sudah berganti sebelum perubahan ditulis, jadi salinan lama tidak pernah dianggap sah.
 */
const KEY = 'rt40-streams-gen'

export function streamGen(): string | null {
  try {
    return localStorage.getItem(KEY) ?? bumpStreamGen()
  } catch {
    return null
  }
}
/** null = localStorage tidak bisa dipakai → salinan ringkas tidak dipakai. */
export function bumpStreamGen(): string | null {
  try {
    const gen = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    localStorage.setItem(KEY, gen)
    return gen
  } catch {
    try {
      localStorage.removeItem(KEY)
    } catch {
      /* tidak tersedia */
    }
    return null
  }
}
