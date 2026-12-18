/**
 * Profil sapaan (Phase 9A): nama panggilan untuk header Beranda.
 * Disimpan HANYA di perangkat (setelan IndexedDB) dan ikut file cadangan JSON — tidak pernah ditulis di kode.
 */
export const PROFILE_NAME_KEY = 'profileName'
export const PROFILE_NAME_MAX = 40

export const cleanName = (raw: string) => raw.replace(/\s+/g, ' ').trim().slice(0, PROFILE_NAME_MAX)
export const validProfileName = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= PROFILE_NAME_MAX && v === cleanName(v)
/** Teks sapaan; tanpa nama → "Pelari". */
export const greeting = (name: string | null | undefined) => `Hi, ${name && validProfileName(name) ? name : 'Pelari'}`

/** Inisial untuk lingkaran avatar header (10J): huruf pertama dua kata pertama, mis. "Budi Santoso" → "BS". null tanpa nama. */
export function initialsOf(name: string | null | undefined): string | null {
  if (!name || !validProfileName(name)) return null
  const words = name.split(' ').filter((w) => /\p{L}|\p{N}/u.test(w))
  const pick = (w: string) => [...w].find((c) => /\p{L}|\p{N}/u.test(c)) ?? ''
  const out = words.length >= 2 ? pick(words[0]!) + pick(words[1]!) : [...(words[0] ?? '')].filter((c) => /\p{L}|\p{N}/u.test(c)).slice(0, 2).join('')
  return out ? out.toLocaleUpperCase('id-ID') : null
}
