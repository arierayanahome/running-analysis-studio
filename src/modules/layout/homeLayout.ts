/**
 * Tata letak Beranda (Phase 10F): urutan & kartu yang disembunyikan. Disimpan di setelan IndexedDB
 * (hanya perangkat ini) dan ikut file cadangan JSON. Kartu peringatan (pemulihan, cedera, ajakan mulai)
 * tidak termasuk — selalu tampil paling atas.
 */
export const HOME_LAYOUT_KEY = 'homeLayout'

export const HOME_CARDS = [
  // Nama = judul yang tampil di kartunya (10H), supaya daftar mudah dicocokkan dengan Beranda
  { id: 'race', label: 'Lomba berikutnya' },
  { id: 'tiles', label: 'Prediksi waktu lomba' },
  { id: 'calendar', label: 'Kalender latihan' },
  { id: 'today', label: 'Latihan hari ini' },
  { id: 'week', label: 'Minggu ini' },
  { id: 'weekly', label: 'Minggu lalu' },
  { id: 'monthly', label: 'Mileage bulanan' },
  { id: 'fitness', label: 'Kondisi lari' },
  { id: 'month', label: 'Progres bulan lalu' },
] as const

export type HomeCardId = (typeof HOME_CARDS)[number]['id']
export interface HomeLayout {
  order: HomeCardId[]
  hidden: HomeCardId[]
}

const IDS: readonly string[] = HOME_CARDS.map((c) => c.id)
const isId = (v: unknown): v is HomeCardId => typeof v === 'string' && IDS.includes(v)
export const HOME_CARD_LABEL = Object.fromEntries(HOME_CARDS.map((c) => [c.id, c.label])) as Record<HomeCardId, string>

export const DEFAULT_LAYOUT: HomeLayout = { order: HOME_CARDS.map((c) => c.id), hidden: [] }

/** Bentuk tersimpan yang sah: dua larik id kartu yang dikenal, tanpa duplikat. */
export function validHomeLayout(v: unknown): v is HomeLayout {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  const ok = (a: unknown) => Array.isArray(a) && a.length <= IDS.length && a.every(isId) && new Set(a).size === a.length
  return ok(o.order) && ok(o.hidden)
}

/** Layout lengkap dari nilai tersimpan apa pun: id tak dikenal dibuang, kartu baru (versi app lebih baru) ditambahkan di posisi bawaannya. */
export function normalizeLayout(v: unknown): HomeLayout {
  if (!validHomeLayout(v)) return { order: [...DEFAULT_LAYOUT.order], hidden: [] }
  const order = [...v.order]
  DEFAULT_LAYOUT.order.forEach((id, i) => {
    if (order.includes(id)) return
    // sisipkan setelah kartu bawaan sebelumnya yang ada
    const before = DEFAULT_LAYOUT.order.slice(0, i).reverse().find((x) => order.includes(x))
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id)
  })
  return { order, hidden: v.hidden.filter((id) => order.includes(id)) }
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
