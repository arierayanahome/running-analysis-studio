/**
 * Kunci aplikasi (Phase 11F): PIN 6 digit + sidik jari (opsional), sepenuhnya di HP — tanpa akun & server.
 *
 * Ini KUNCI LAYAR, bukan enkripsi: data tetap tersimpan biasa di IndexedDB. Tujuannya supaya orang lain yang memegang
 * HP tidak bisa membuka aplikasi. PIN tidak disimpan — hanya hash PBKDF2-SHA256 (garam acak, 150 ribu iterasi).
 * Sidik jari memakai WebAuthn platform authenticator (sensor HP) dengan userVerification "required"; karena tidak ada
 * server, tanda tangannya tidak diverifikasi — yang dipakai adalah keberhasilan verifikasi pengguna oleh sistem HP.
 */
export const LOCK_KEY = 'appLock'
export const PIN_LENGTH = 6
/** Kunci lagi bila aplikasi ditinggal (di latar belakang) selama ini. */
export const AUTO_LOCK_MS = 60_000
export const LOCK_FAILS_KEY = 'rt40-lock-fails'
const ITERATIONS = 150_000

export interface AppLock {
  v: 1
  salt: string
  hash: string
  iterations: number
  /** rawId kredensial WebAuthn (base64url) bila sidik jari aktif */
  credId: string | null
}

export const b64url = (bytes: ArrayBuffer | Uint8Array) => {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let bin = ''
  u.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export const unb64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

export const validPin = (pin: string) => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)

/** PIN yang terlalu mudah ditebak (semua sama, urut naik/turun). */
export function weakPin(pin: string): boolean {
  if (!validPin(pin)) return true
  const d = [...pin].map(Number)
  const same = d.every((x) => x === d[0])
  const up = d.every((x, i) => i === 0 || x === (d[i - 1]! + 1) % 10)
  const down = d.every((x, i) => i === 0 || x === (d[i - 1]! + 9) % 10)
  return same || up || down
}

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  return b64url(bits)
}

export async function makeLock(pin: string, credId: string | null = null, iterations = ITERATIONS): Promise<AppLock> {
  if (!validPin(pin)) throw new Error('PIN harus 6 angka')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return { v: 1, salt: b64url(salt), hash: await derive(pin, salt, iterations), iterations, credId }
}

export async function checkPin(lock: AppLock, pin: string): Promise<boolean> {
  if (!validPin(pin)) return false
  const h = await derive(pin, unb64url(lock.salt), lock.iterations)
  // bandingkan tanpa berhenti di karakter pertama yang beda
  let diff = h.length ^ lock.hash.length
  for (let i = 0; i < Math.min(h.length, lock.hash.length); i++) diff |= h.charCodeAt(i) ^ lock.hash.charCodeAt(i)
  return diff === 0
}

const B64 = /^[A-Za-z0-9_-]+$/
export function validLock(v: unknown): AppLock | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (o.v !== 1 || typeof o.salt !== 'string' || !B64.test(o.salt) || typeof o.hash !== 'string' || !B64.test(o.hash)) return null
  if (typeof o.iterations !== 'number' || !Number.isInteger(o.iterations) || o.iterations < 1000 || o.iterations > 5_000_000) return null
  const credId = typeof o.credId === 'string' && B64.test(o.credId) && o.credId.length <= 1400 ? o.credId : null
  return { v: 1, salt: o.salt, hash: o.hash, iterations: o.iterations, credId }
}

/** Jeda setelah salah PIN berturut-turut: 5 salah → 30 dtk, lalu dua kali lipat (maks 15 mnt). */
export function lockoutMs(fails: number): number {
  if (fails < 5) return 0
  return Math.min(15 * 60_000, 30_000 * 2 ** (fails - 5))
}

/** Bit UV (user verified) di authenticatorData WebAuthn: byte ke-33 (indeks 32), bit 0x04. */
export function userVerified(authData: ArrayBuffer | Uint8Array): boolean {
  const u = authData instanceof Uint8Array ? authData : new Uint8Array(authData)
  return u.length > 32 && (u[32]! & 0x04) !== 0
}

/**
 * 11H: status "sudah dibuka" bertahan saat halaman dimuat ulang (tarik-untuk-refresh, Perbarui versi) dalam sesi yang
 * sama — disimpan di sessionStorage (hilang saat aplikasi ditutup). Nilainya = waktu terakhir aplikasi aktif terbuka;
 * dianggap masih terbuka bila belum lewat AUTO_LOCK_MS sejak itu (ditinggal lama lalu dimuat ulang → tetap minta PIN).
 */
export const UNLOCK_SESSION_KEY = 'rt40-unlocked-at'
type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export function markUnlocked(store: KV | null, now: number): void {
  try {
    store?.setItem(UNLOCK_SESSION_KEY, String(now))
  } catch {
    /* sessionStorage diblokir: muat ulang akan minta PIN lagi */
  }
}
export function clearUnlocked(store: KV | null): void {
  try {
    store?.removeItem(UNLOCK_SESSION_KEY)
  } catch {
    /* abaikan */
  }
}
export function stillUnlocked(store: KV | null, now: number): boolean {
  try {
    const at = Number(store?.getItem(UNLOCK_SESSION_KEY) ?? NaN)
    return Number.isFinite(at) && at > 0 && now >= at && now - at < AUTO_LOCK_MS
  } catch {
    return false
  }
}
