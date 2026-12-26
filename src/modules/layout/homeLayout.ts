/**
 * Tata letak Beranda (Phase 10F): urutan & kartu yang disembunyikan. Disimpan di setelan IndexedDB
 * (hanya perangkat ini) dan ikut file cadangan JSON. Kartu peringatan (pemulihan, cedera, ajakan mulai)
 * tidak termasuk — selalu tampil paling atas.
 */
export const HOME_LAYOUT_KEY = 'homeLayout'

export const HOME_CARDS = [
  // Nama = judul yang tampil di kartunya (10H), supaya daftar mudah dicocokkan dengan Beranda
  { id: 'tiles', label: 'Prediksi waktu lomba' },
  { id: 'calendar', label: 'Kalender latihan' },
  { id: 'family', label: 'Keluarga' },
  { id: 'challenge', label: 'Tantangan bulan ini' },
  { id: 'volume', label: 'Volume lari' },
  { id: 'zones', label: 'Zona HR' },
  { id: 'weekly', label: 'Minggu lalu' },
  { id: 'month', label: 'Progres bulanan' },
] as const

export type HomeCardId = (typeof HOME_CARDS)[number]['id']
export interface HomeLayout {
  order: HomeCardId[]
  hidden: HomeCardId[]
}

const IDS: readonly string[] = HOME_CARDS.map((c) => c.id)
const isId = (v: unknown): v is HomeCardId => typeof v === 'string' && IDS.includes(v)
export const HOME_CARD_LABEL = Object.fromEntries(HOME_CARDS.map((c) => [c.id, c.label])) as Record<HomeCardId, string>

/** Kartu baru yang menggantikan kartu lama: saat kartu baru pertama kali ditambahkan ke tata letak, kartu lamanya disembunyikan (masih bisa dinyalakan). */
const SUPERSEDES: Partial<Record<HomeCardId, HomeCardId[]>> = {}

/**
 * Paket H: kartu yang keluar dari Beranda (dibuka dari menu header). Id-nya dibuang dari tata letak tersimpan, urutan kartu lain tetap.
 * Paket R: "Latihan hari ini" & "Lomba berikutnya" kini tetap di paling atas (kartu Hari ini + Status lomba), tidak lagi diatur.
 */
const RETIRED: readonly string[] = ['dash', 'race', 'today']

export const DEFAULT_LAYOUT: HomeLayout = { order: HOME_CARDS.map((c) => c.id), hidden: ['month'] }

/**
 * Id lama → id sekarang. 10I: "Minggu ini" & "Mileage bulanan" digabung jadi "Volume lari".
 * Paket S: "Kondisi lari" (grafik 12 minggu yang sama) masuk ke Volume lari sebagai satu baris angka.
 */
const LEGACY: Record<string, HomeCardId> = { week: 'volume', monthly: 'volume', fitness: 'volume' }

/**
 * Ubah tata letak versi lama ke id sekarang: id lama diganti (kartu gabungan menempati posisi pertama yang muncul),
 * kartu gabungan tersembunyi hanya bila semua kartu asalnya disembunyikan. Nilai bukan tata letak dikembalikan apa adanya.
 */
export function migrateLayout(v: unknown): unknown {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return v
  const r = v as Record<string, unknown>
  if (!Array.isArray(r.order) || !Array.isArray(r.hidden)) return v
  const o = { order: r.order as unknown[], hidden: r.hidden as unknown[] }
  const gone = (x: unknown) => typeof x === 'string' && RETIRED.includes(x)
  if (![...o.order, ...o.hidden].some((x) => typeof x === 'string' && (x in LEGACY || gone(x)))) return v
  const map = (x: unknown) => (typeof x === 'string' && x in LEGACY ? LEGACY[x]! : x)
  const order = [...new Set(o.order.filter((x) => !gone(x)).map(map))]
  const hidden = new Set(o.hidden.filter((x) => !(typeof x === 'string' && x in LEGACY) && !gone(x)))
  for (const now of new Set(Object.values(LEGACY))) {
    // kartu gabungan ikut dihitung sebagai asal bila sudah ada: tersembunyi hanya bila SEMUA asalnya tersembunyi
    const sources = [...Object.keys(LEGACY).filter((k) => LEGACY[k] === now), now].filter((k) => o.order.includes(k))
    if (!sources.length) continue
    if (sources.every((k) => o.hidden.includes(k))) hidden.add(now)
    else hidden.delete(now)
  }
  return { order, hidden: [...hidden] }
}

/** Bentuk tersimpan yang sah: dua larik id kartu yang dikenal, tanpa duplikat (id versi lama diterima & dimigrasi). */
export function validHomeLayout(v: unknown): v is HomeLayout {
  const m = migrateLayout(v)
  if (typeof m !== 'object' || m === null || Array.isArray(m)) return false
  const o = m as Record<string, unknown>
  const ok = (a: unknown) => Array.isArray(a) && a.length <= IDS.length && a.every(isId) && new Set(a).size === a.length
  return ok(o.order) && ok(o.hidden)
}

/** Layout lengkap dari nilai tersimpan apa pun: id lama dimigrasi, kartu baru (versi app lebih baru) ditambahkan di posisi bawaannya. */
export function normalizeLayout(raw: unknown): HomeLayout {
  if (!validHomeLayout(raw)) return { order: [...DEFAULT_LAYOUT.order], hidden: [...DEFAULT_LAYOUT.hidden] }
  const v = migrateLayout(raw) as HomeLayout
  const order = [...v.order]
  const hidden = new Set(v.hidden)
  DEFAULT_LAYOUT.order.forEach((id, i) => {
    if (order.includes(id)) return
    SUPERSEDES[id]?.forEach((old) => hidden.add(old))
    // sisipkan setelah kartu bawaan sebelumnya yang ada
    const before = DEFAULT_LAYOUT.order.slice(0, i).reverse().find((x) => order.includes(x))
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id)
  })
  return { order, hidden: [...hidden].filter((id) => order.includes(id)) }
}

export function sameLayout(a: HomeLayout, b: HomeLayout): boolean {
  return a.order.join() === b.order.join() && [...a.hidden].sort().join() === [...b.hidden].sort().join()
}

/** Pindahkan satu kartu dari indeks `from` ke `to` (dibatasi ke rentang). */
export function moveCard(order: readonly HomeCardId[], from: number, to: number): HomeCardId[] {
  const out = [...order]
  const t = Math.max(0, Math.min(out.length - 1, to))
  if (from < 0 || from >= out.length || t === from) return out
  const [x] = out.splice(from, 1)
  out.splice(t, 0, x!)
  return out
}

export function toggleHidden(l: HomeLayout, id: HomeCardId): HomeLayout {
  return { ...l, hidden: l.hidden.includes(id) ? l.hidden.filter((x) => x !== id) : [...l.hidden, id] }
}

/** Kartu mana yang punya isi saat ini (mis. "Lomba berikutnya" kosong bila belum ada lomba). */
export type HomeCardAvailability = Record<HomeCardId, boolean>

/**
 * Nomor urut seperti yang benar-benar tampil di Beranda (10H): kartu tersembunyi atau belum ada isinya
 * tidak diberi nomor, jadi nomor di daftar = posisi kartu di Beranda.
 */
export function shownNumbers(layout: HomeLayout, avail: HomeCardAvailability): Map<HomeCardId, number | null> {
  const out = new Map<HomeCardId, number | null>()
  let n = 0
  for (const id of layout.order) out.set(id, avail[id] && !layout.hidden.includes(id) ? ++n : null)
  return out
}
