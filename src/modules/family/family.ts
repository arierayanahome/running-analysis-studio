/**
 * Keluarga (Phase 11E): saling lihat progres UMUM tanpa server & tanpa login.
 *
 * Tiap orang memakai aplikasi di HP-nya sendiri. "Kirim progres saya" membuat satu tautan berisi ringkasan kecil
 * (km 6 bulan, km per hari minggu ini, streak, VO2max & prediksi 5K sekarang vs bulan lalu, tanggal lari terakhir)
 * yang dikirim lewat WhatsApp/menu Bagikan. Penerima membuka tautan → kartu orang itu tersimpan di HP penerima.
 * Tidak ada GPS, rute, HR per detik, jurnal, cedera, umur atau nama lengkap — nama hanya panggilan pilihan pengirim.
 *
 * Tautan: <alamat app>#dashboard/family/<RAF1 base64url>. Isi tautan adalah masukan tak tepercaya → divalidasi ketat.
 */
import type { WidgetSummary } from '../widget'

export const FAMILY_KEY = 'family'
/** Maksimal 3 orang termasuk saya → 2 anggota lain. */
export const FAMILY_MAX_MEMBERS = 2
export const FAMILY_NAME_MAX = 20
const VERSION = 1

export interface FamilyCard {
  /** id acak perangkat pengirim (bukan data pribadi) — tautan baru dari orang yang sama memperbarui kartunya */
  id: string
  name: string
  /** tanggal dikirim (yyyy-mm-dd) */
  t: string
  /** km 6 bulan, lama → baru; yang terakhir = bulan dari t */
  km: number[]
  /** km per hari Sen–Min minggu dari t; null = hari belum lewat */
  week: (number | null)[]
  streak: number
  target: number
  vo2: [number | null, number | null]
  p5: [number | null, number | null]
  /** tanggal lari terakhir */
  last: string | null
}
export interface FamilyMember {
  card: FamilyCard
  receivedAt: number
}
export interface FamilyState {
  me: { id: string; name: string } | null
  members: FamilyMember[]
}
export const EMPTY_FAMILY: FamilyState = { me: null, members: [] }

const isBadChar = (ch: string) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 || ch === '<' || ch === '>'
export const cleanFamilyName = (raw: string) =>
  [...raw]
    .filter((ch) => !isBadChar(ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, FAMILY_NAME_MAX)

export function newFamilyId(rand: (buf: Uint8Array<ArrayBuffer>) => ArrayLike<number> = (b) => crypto.getRandomValues(b)): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  return Array.from(rand(new Uint8Array(10))).map((x) => abc[x % abc.length]).join('')
}

const r1 = (v: number) => Math.round(v * 10) / 10
const orNull = (v: number | null | undefined, f: (x: number) => number = Math.round) => (v === null || v === undefined || !Number.isFinite(v) ? null : f(v))

/** Kartu saya dari ringkasan widget (data yang sama dengan dashboard Progres lari). */
export function buildFamilyCard(s: WidgetSummary, me: { id: string; name: string }, lastRun: string | null): FamilyCard {
  return {
    id: me.id,
    name: me.name,
    t: s.today,
    km: s.months.map((m) => r1(m.km)),
    week: s.week.map((d) => (d.km === null ? null : r1(d.km))),
    streak: s.streak,
    target: s.target,
    vo2: [orNull(s.vo2.now, r1), orNull(s.vo2.prev, r1)],
    p5: [orNull(s.pred5k.now), orNull(s.pred5k.prev)],
    last: lastRun,
  }
}

// --- encode / decode ---------------------------------------------------------------------------------------------

const b64url = (bytes: Uint8Array) => {
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const unb64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

export function encodeFamilyCard(c: FamilyCard): string {
  const arr = [VERSION, c.id, c.name, c.t, c.km, c.week, c.streak, c.target, c.vo2, c.p5, c.last]
  return 'RAF1' + b64url(new TextEncoder().encode(JSON.stringify(arr)))
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const isDate = (v: unknown): v is string => typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
const numOrNull = (v: unknown, lo: number, hi: number) => v === null || num(v, lo, hi)
const pair = (v: unknown, lo: number, hi: number): v is [number | null, number | null] => Array.isArray(v) && v.length === 2 && v.every((x) => numOrNull(x, lo, hi))

/** Isi tautan → kartu, atau null bila rusak/tidak dikenal. */
export function decodeFamilyCard(raw: string): FamilyCard | null {
  if (typeof raw !== 'string' || !raw.startsWith('RAF1') || raw.length > 1500 || !/^[A-Za-z0-9_-]+$/.test(raw.slice(4))) return null
  let a: unknown
  try {
    a = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(unb64url(raw.slice(4))))
  } catch {
    return null
  }
  return validCardArray(a)
}

function validCardArray(a: unknown): FamilyCard | null {
  if (!Array.isArray(a) || a.length !== 11 || a[0] !== VERSION) return null
  const [, id, name, t, km, week, streak, target, vo2, p5, last] = a as unknown[]
  if (typeof id !== 'string' || !/^[A-Za-z0-9]{6,16}$/.test(id)) return null
  if (typeof name !== 'string' || !name || cleanFamilyName(name) !== name) return null
  if (!isDate(t)) return null
  if (!Array.isArray(km) || km.length < 1 || km.length > 6 || !km.every((x) => num(x, 0, 5000))) return null
  if (!Array.isArray(week) || week.length !== 7 || !week.every((x) => numOrNull(x, 0, 300))) return null
  if (!num(streak, 0, 52) || !Number.isInteger(streak) || !num(target, 1, 14) || !Number.isInteger(target)) return null
  if (!pair(vo2, 10, 100) || !pair(p5, 600, 7200)) return null
  if (last !== null && !isDate(last)) return null
  return { id, name, t, km: km as number[], week: week as (number | null)[], streak, target, vo2, p5, last: last as string | null }
}

/** Setelan tersimpan → bentuk aman (data lama/rusak dibuang). */
export function validFamily(v: unknown): FamilyState {
  if (!v || typeof v !== 'object') return { me: null, members: [] }
  const o = v as { me?: unknown; members?: unknown }
  const meRaw = o.me as { id?: unknown; name?: unknown } | null | undefined
  const me =
    meRaw && typeof meRaw.id === 'string' && /^[A-Za-z0-9]{6,16}$/.test(meRaw.id) && typeof meRaw.name === 'string' && meRaw.name && cleanFamilyName(meRaw.name) === meRaw.name
      ? { id: meRaw.id, name: meRaw.name }
      : null
  const members = (Array.isArray(o.members) ? o.members : [])
    .flatMap((m: unknown) => {
      const x = m as { card?: unknown; receivedAt?: unknown }
      const card = x && typeof x === 'object' && x.card ? validCardArray(cardToArray(x.card as FamilyCard)) : null
      return card && typeof x.receivedAt === 'number' ? [{ card, receivedAt: x.receivedAt }] : []
    })
    .slice(0, FAMILY_MAX_MEMBERS)
  return { me, members }
}
const cardToArray = (c: FamilyCard) => (c && typeof c === 'object' ? [VERSION, c.id, c.name, c.t, c.km, c.week, c.streak, c.target, c.vo2, c.p5, c.last] : null)

export function familyLink(base: string, c: FamilyCard): string {
  return `${base.replace(/#.*$/, '')}#dashboard/family/${encodeFamilyCard(c)}`
}

// --- terima / hapus ----------------------------------------------------------------------------------------------

export type ReceiveOutcome = 'added' | 'updated' | 'same' | 'older' | 'self' | 'full'

/** Kartu yang masuk lewat tautan. Orang yang sama = id sama, atau nama sama (id berubah setelah data HP dihapus). */
export function receiveFamilyCard(state: FamilyState, card: FamilyCard, now: number): { state: FamilyState; outcome: ReceiveOutcome } {
  if (state.me && card.id === state.me.id) return { state, outcome: 'self' }
  const i = state.members.findIndex((m) => m.card.id === card.id)
  const j = i >= 0 ? i : state.members.findIndex((m) => m.card.name.toLowerCase() === card.name.toLowerCase())
  if (j >= 0) {
    const old = state.members[j]!.card
    if (old.id === card.id && card.t < old.t) return { state, outcome: 'older' }
    if (old.id === card.id && JSON.stringify(old) === JSON.stringify(card)) return { state, outcome: 'same' }
    const members = state.members.map((m, k) => (k === j ? { card, receivedAt: now } : m))
    return { state: { ...state, members }, outcome: 'updated' }
  }
  if (state.members.length >= FAMILY_MAX_MEMBERS) return { state, outcome: 'full' }
  return { state: { ...state, members: [...state.members, { card, receivedAt: now }] }, outcome: 'added' }
}

export function removeFamilyMember(state: FamilyState, id: string): FamilyState {
  return { ...state, members: state.members.filter((m) => m.card.id !== id) }
}

// --- tampilan ----------------------------------------------------------------------------------------------------

const DAY = 86_400_000
const dms = (d: string) => Date.parse(`${d}T00:00:00Z`)
export const daysBetween = (from: string, to: string) => Math.round((dms(to) - dms(from)) / DAY)
const mondayOf = (d: string) => dms(d) - ((new Date(dms(d)).getUTCDay() + 6) % 7) * DAY

/** "hari ini", "kemarin", "3 hari lalu". */
export function agoText(date: string, today: string): string {
  const n = daysBetween(date, today)
  if (n <= 0) return 'hari ini'
  if (n === 1) return 'kemarin'
  return `${n} hari lalu`
}

/** Jumlah hari lari di minggu kartu; minggu kartu = minggu ini (dilihat dari HP penerima)? */
export function cardWeek(c: FamilyCard, today: string): { runs: number; thisWeek: boolean } {
  return { runs: c.week.filter((x) => (x ?? 0) > 0).length, thisWeek: mondayOf(c.t) === mondayOf(today) }
}

/** Teks pesan WhatsApp yang menyertai tautan. */
export function familyShareText(c: FamilyCard, link: string): string {
  const MON = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
  const km = c.km[c.km.length - 1] ?? 0
  const runs = c.week.filter((x) => (x ?? 0) > 0).length
  const kmS = km.toLocaleString('id-ID', { maximumFractionDigits: 1 })
  return `Progres lari ${c.name}: ${kmS} km di ${MON[Number(c.t.slice(5, 7)) - 1]}, minggu ini ${runs}/${c.target} lari. Buka di Road To 40: ${link}`
}

/**
 * Paket I (audit): Keluarga ikut backup. Pulihkan = gabung: identitas "saya" di perangkat dipertahankan (kalau belum
 * ada, pakai dari file); anggota digabung per id — kartu yang lebih baru (tanggal kartu, lalu waktu terima) menang.
 */
export function mergeFamily(cur: FamilyState, incoming: FamilyState): FamilyState {
  const me = cur.me ?? incoming.me
  const byId = new Map(cur.members.map((m) => [m.card.id, m]))
  for (const m of incoming.members) {
    if (me && m.card.id === me.id) continue
    const have = byId.get(m.card.id)
    if (!have || m.card.t > have.card.t || (m.card.t === have.card.t && m.receivedAt > have.receivedAt)) byId.set(m.card.id, m)
  }
  return { me, members: [...byId.values()].slice(0, FAMILY_MAX_MEMBERS) }
}
