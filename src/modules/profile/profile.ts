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
