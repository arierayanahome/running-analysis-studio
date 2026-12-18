/**
 * Medical checkup tahunan (Phase 10A) — logika murni. Hanya membandingkan angka & arah perubahan.
 * Tanpa skor kesehatan, tanpa interpretasi medis, tanpa diagnosis.
 * "Di luar rujukan" hanya bila pengguna menyalin rujukan dari laporan.
 */
import type { Checkup, CheckupItem } from '../storage/types'
import { CATALOG_ITEM, GROUP_ORDER } from './catalog'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const ID = /^[0-9a-zA-Z-]{8,64}$/
const KEY = /^[a-z0-9-]{1,40}$/
export const LIMITS = { label: 60, unit: 20, text: 60, refText: 80, place: 80, notes: 2000, items: 200 } as const

/** Angka dari input pengguna: koma desimal Indonesia diterima ("71,78"). '' → null; tidak valid → NaN. */
export function parseNum(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, '')
  if (!s) return null
  if (!/^[-+]?\d+([.,]\d+)?$/.test(s)) return NaN
  return Number(s.replace(',', '.'))
}

export const hasResult = (i: Pick<CheckupItem, 'value' | 'text'>): boolean => i.value !== null || (i.text !== null && i.text.trim() !== '')

export type RefStatus = 'in' | 'low' | 'high' | 'differs' | null

/** Dibandingkan dengan rujukan dari laporan (bukan standar aplikasi). */
export function refStatus(i: CheckupItem): RefStatus {
  if (i.value !== null) {
    if (i.refLow === null && i.refHigh === null) return null
    if (i.refLow !== null && i.value < i.refLow) return 'low'
    if (i.refHigh !== null && i.value > i.refHigh) return 'high'
    return 'in'
  }
  if (i.text && i.refText) {
    const a = i.text.trim().toLowerCase()
    const b = i.refText.trim().toLowerCase()
    // rujukan teks yang berisi angka/rentang (mis. "< 200") tidak dibandingkan otomatis
    if (/\d/.test(b)) return null
    return a === b ? 'in' : 'differs'
  }
  return null
}

export const REF_LABEL: Record<Exclude<RefStatus, null>, string> = { in: 'dalam rujukan', low: 'di bawah rujukan', high: 'di atas rujukan', differs: 'beda dari rujukan' }

export function formatRef(i: Pick<CheckupItem, 'refLow' | 'refHigh' | 'refText'>): string | null {
  const f = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 3 })
  if (i.refLow !== null && i.refHigh !== null) return `${f(i.refLow)}–${f(i.refHigh)}`
  if (i.refLow !== null) return `≥ ${f(i.refLow)}`
  if (i.refHigh !== null) return `≤ ${f(i.refHigh)}`
  return i.refText?.trim() || null
}

export function formatResult(i: Pick<CheckupItem, 'value' | 'text' | 'unit'>): string {
  if (i.value !== null) return `${i.value.toLocaleString('id-ID', { maximumFractionDigits: 3 })}${i.unit ? ` ${i.unit}` : ''}`
  return i.text?.trim() || '—'
}

// ---------- perbandingan ----------

export interface Point {
  checkupId: string
  date: string
  item: CheckupItem
}
export interface ItemRow {
  key: string
  label: string
  group: string
  unit: string | null
  /** semua hasil, lama → baru */
  points: Point[]
  baseline: Point
  previous: Point | null
  latest: Point
  /** selisih terbaru − sebelumnya (angka, satuan sama); null bila tidak bisa dibandingkan */
  delta: number | null
  /** selisih terbaru − baseline */
  deltaBase: number | null
  dir: 'up' | 'down' | 'same' | null
  /** satuan berbeda antar checkup → tidak dibandingkan */
  unitMismatch: boolean
  /** hasil teks berubah dari sebelumnya */
  textChanged: boolean
  status: RefStatus
}

const r3 = (v: number) => Math.round(v * 1000) / 1000
const normUnit = (u: string | null) => (u ?? '').trim().toLowerCase().replace(/\s/g, '')

export function sortCheckups(cs: readonly Checkup[]): Checkup[] {
  return [...cs].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
}

/** Baris perbandingan per item (baseline = checkup paling awal yang memuat item itu). */
export function compareCheckups(cs: readonly Checkup[]): ItemRow[] {
  const sorted = sortCheckups(cs)
  const byKey = new Map<string, Point[]>()
  for (const c of sorted)
    for (const item of c.items) {
      if (!hasResult(item)) continue
      const list = byKey.get(item.key) ?? []
      list.push({ checkupId: c.id, date: c.date, item })
      byKey.set(item.key, list)
    }
  const rows: ItemRow[] = []
  for (const [key, points] of byKey) {
    const latest = points.at(-1)!
    const previous = points.length > 1 ? points.at(-2)! : null
    const baseline = points[0]!
    const sameUnit = (a: Point, b: Point) => normUnit(a.item.unit) === normUnit(b.item.unit)
    const num = (a: Point | null, b: Point) => (a && a !== b && a.item.value !== null && b.item.value !== null && sameUnit(a, b) ? r3(b.item.value - a.item.value) : null)
    const delta = num(previous, latest)
    const deltaBase = num(baseline, latest)
    const unitMismatch = points.some((p) => p.item.value !== null && !sameUnit(p, latest))
    const textChanged = !!previous && latest.item.value === null && (previous.item.text ?? '').trim().toLowerCase() !== (latest.item.text ?? '').trim().toLowerCase()
    const cat = CATALOG_ITEM.get(key)
    rows.push({
      key,
      label: latest.item.label || cat?.label || key,
      group: cat?.group ?? latest.item.group ?? 'other',
      unit: latest.item.unit,
      points,
      baseline,
      previous,
      latest,
      delta,
      deltaBase,
      dir: delta === null ? null : delta > 0 ? 'up' : delta < 0 ? 'down' : 'same',
      unitMismatch,
      textChanged,
      status: refStatus(latest.item),
    })
  }
  const order = (r: ItemRow) => {
    const g = GROUP_ORDER.indexOf(r.group)
    return g === -1 ? GROUP_ORDER.length : g
  }
  const catIndex = [...CATALOG_ITEM.keys()]
  return rows.sort((a, b) => order(a) - order(b) || (catIndex.indexOf(a.key) + 1 || 999) - (catIndex.indexOf(b.key) + 1 || 999) || a.label.localeCompare(b.label))
}

// ---------- pengingat ----------

export interface CheckupDue {
  status: 'none' | 'ok' | 'soon' | 'overdue'
  last: string | null
  /** perkiraan checkup berikutnya (12 bulan setelah terakhir) */
  due: string | null
  /** hari sampai jatuh tempo (negatif = lewat) */
  days: number | null
}

export const addMonths = (d: string, m: number) => {
  const [y, mo, da] = d.split('-').map(Number) as [number, number, number]
  const x = new Date(Date.UTC(y, mo - 1 + m, 1))
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate()
  x.setUTCDate(Math.min(da, last))
  return x.toISOString().slice(0, 10)
}

export const SOON_DAYS = 30

export function checkupDue(cs: readonly Checkup[], today: string): CheckupDue {
  const last = sortCheckups(cs).filter((c) => c.date <= today).at(-1)?.date ?? null
  if (!last) return { status: 'none', last: null, due: null, days: null }
  const due = addMonths(last, 12)
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  return { status: days < 0 ? 'overdue' : days <= SOON_DAYS ? 'soon' : 'ok', last, due, days }
}

// ---------- validasi ----------

const strOrNull = (v: unknown, max: number) => v === null || (typeof v === 'string' && v.length <= max)
const numOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v))

export function validCheckupItem(v: unknown): v is CheckupItem {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const i = v as Record<string, unknown>
  return (
    typeof i.key === 'string' &&
    KEY.test(i.key) &&
    typeof i.label === 'string' &&
    i.label.trim().length > 0 &&
    i.label.length <= LIMITS.label &&
    typeof i.group === 'string' &&
    KEY.test(i.group) &&
    numOrNull(i.value) &&
    strOrNull(i.text, LIMITS.text) &&
    strOrNull(i.unit, LIMITS.unit) &&
    numOrNull(i.refLow) &&
    numOrNull(i.refHigh) &&
    strOrNull(i.refText, LIMITS.refText) &&
    !(typeof i.refLow === 'number' && typeof i.refHigh === 'number' && i.refLow > i.refHigh)
  )
}

export function validCheckupRow(v: unknown): v is Checkup {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const c = v as Record<string, unknown>
  return (
    typeof c.id === 'string' &&
    ID.test(c.id) &&
    typeof c.date === 'string' &&
    DATE.test(c.date) &&
    typeof c.place === 'string' &&
    c.place.length <= LIMITS.place &&
    Array.isArray(c.items) &&
    c.items.length <= LIMITS.items &&
    c.items.every(validCheckupItem) &&
    new Set((c.items as CheckupItem[]).map((i) => i.key)).size === c.items.length &&
    typeof c.doctorNotes === 'string' &&
    c.doctorNotes.length <= LIMITS.notes &&
    typeof c.createdAt === 'number' &&
    typeof c.updatedAt === 'number'
  )
}

/** Pemeriksaan sebelum menyimpan; mengembalikan pesan kesalahan pertama atau null. */
export function checkupDraftError(c: Pick<Checkup, 'date' | 'place' | 'items' | 'doctorNotes'>, today: string): string | null {
  if (!DATE.test(c.date)) return 'Tanggal checkup belum diisi.'
  if (c.date > today) return 'Tanggal checkup tidak boleh di masa depan.'
  if (c.place.length > LIMITS.place) return `Tempat maksimal ${LIMITS.place} karakter.`
  if (c.doctorNotes.length > LIMITS.notes) return `Catatan dokter maksimal ${LIMITS.notes} karakter.`
  const filled = c.items.filter(hasResult)
  if (!filled.length) return 'Isi minimal satu hasil pemeriksaan.'
  for (const i of c.items as readonly CheckupItem[]) {
    if (!validCheckupItem(i as unknown)) {
      if (typeof i.refLow === 'number' && typeof i.refHigh === 'number' && i.refLow > i.refHigh) return `${i.label}: batas bawah rujukan lebih besar dari batas atas.`
      return `${i.label || 'Item'}: isian tidak valid.`
    }
  }
  return null
}

/** Usulan item untuk checkup baru: satuan & rujukan disalin dari checkup terakhir (tanpa hasil). */
export function templateFrom(prev: Checkup | null): Map<string, Pick<CheckupItem, 'unit' | 'refLow' | 'refHigh' | 'refText' | 'label' | 'group'>> {
  const m = new Map<string, Pick<CheckupItem, 'unit' | 'refLow' | 'refHigh' | 'refText' | 'label' | 'group'>>()
  for (const i of prev?.items ?? []) m.set(i.key, { unit: i.unit, refLow: i.refLow, refHigh: i.refHigh, refText: i.refText, label: i.label, group: i.group })
  return m
}

/** Kunci item tambahan dari nama: 'custom-<slug>'. */
export function customKey(label: string, taken: ReadonlySet<string>): string {
  const slug = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'item'
  let k = `custom-${slug}`
  for (let i = 2; taken.has(k); i++) k = `custom-${slug}-${i}`
  return k
}

// ---------- ringkasan per checkup untuk daftar (Phase 10F) ----------

/** Kelompok yang ditampilkan sebagai titik di daftar checkup. */
export const SUMMARY_GROUPS = ['blood', 'liver', 'kidney', 'lipid', 'glucose', 'urine'] as const
export const SUMMARY_GROUP_SHORT: Record<(typeof SUMMARY_GROUPS)[number], string> = { blood: 'Darah', liver: 'Hati', kidney: 'Ginjal', lipid: 'Lemak', glucose: 'Gula', urine: 'Urin' }

/** ok = semua item berujukan di dalam rujukan · warn = ada yang di luar · none = tidak ada item berujukan. */
export type Indicator = 'ok' | 'warn' | 'none'

export interface CheckupSummary {
  filled: number
  /** item yang bisa dibandingkan dengan rujukan laporan */
  withRef: number
  outside: { key: string; label: string; status: Exclude<RefStatus, 'in' | null> }[]
  indicator: Indicator
  groups: { key: (typeof SUMMARY_GROUPS)[number]; label: string; indicator: Indicator; outside: number; total: number }[]
  /** item yang berubah dibanding checkup sebelumnya (null untuk checkup pertama) */
  changed: number | null
}

const isOut = (s: RefStatus): s is 'low' | 'high' | 'differs' => s === 'low' || s === 'high' || s === 'differs'

/**
 * Ringkasan faktual satu checkup: hitungan item di luar rujukan laporan per kelompok.
 * Bukan skor kesehatan dan bukan penilaian — hanya angka vs rujukan yang diketik dari laporan lab.
 */
export function checkupSummary(c: Checkup, prev: Checkup | null): CheckupSummary {
  const filled = c.items.filter(hasResult)
  const rated = filled.map((i) => ({ i, s: refStatus(i) })).filter((x) => x.s !== null)
  const outside = rated.filter((x) => isOut(x.s)).map((x) => ({ key: x.i.key, label: x.i.label, status: x.s as 'low' | 'high' | 'differs' }))
  const ind = (total: number, out: number): Indicator => (total === 0 ? 'none' : out > 0 ? 'warn' : 'ok')
  const groupOf = (i: CheckupItem) => CATALOG_ITEM.get(i.key)?.group ?? i.group
  const groups = SUMMARY_GROUPS.map((g) => {
    const inG = rated.filter((x) => groupOf(x.i) === g)
    const out = inG.filter((x) => isOut(x.s)).length
    return { key: g, label: SUMMARY_GROUP_SHORT[g], indicator: ind(inG.length, out), outside: out, total: inG.length }
  })
  let changed: number | null = null
  if (prev) {
    const rows = compareCheckups([prev, c]).filter((r) => r.latest.checkupId === c.id && r.previous)
    changed = rows.filter((r) => (r.delta !== null && r.delta !== 0) || r.textChanged).length
  }
  return { filled: filled.length, withRef: rated.length, outside, indicator: ind(rated.length, outside.length), groups, changed }
}
