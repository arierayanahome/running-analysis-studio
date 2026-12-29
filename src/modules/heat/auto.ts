/**
 * 0.11.21 — suhu lari otomatis dari file impor (tanpa internet, tanpa API cuaca, lokasi tidak dikirim ke mana pun).
 *
 * Sumber, urut keutamaan:
 *  1. pilihan manual pengguna (`Activity.heat`) — selalu menang;
 *  2. `strava`: kolom "Weather Temperature"/"Weather Condition" di activities.csv arsip Strava (data cuaca yang
 *     Strava tempelkan ke aktivitas). Diasumsikan °C; angka > 45 dianggap °F lalu dikonversi;
 *  3. `watch`: sensor suhu perangkat di GPX (`atemp`) / FIT (record field 13) — median selama lari. Sensor di
 *     pergelangan ikut terpanaskan badan, jadi bisa lebih tinggi dari suhu udara: ditampilkan sebagai "dari jam"
 *     dan TIDAK dipakai untuk angka pribadi pengaruh panas (heatEffect) kecuali dikonfirmasi pengguna di Cek lari.
 */
import type { Activity, HeatAuto } from '../storage/types'

export type { HeatAuto }
type Level = HeatAuto['level']
export type HeatSource = 'manual' | HeatAuto['source']

/** °C → tingkat suhu aplikasi (0 ≤ 22 · 1 23–26 · 2 27–29 · 3 ≥ 30), dibulatkan ke derajat terdekat dulu. */
export function levelFromTempC(c: number): 0 | 1 | 2 | 3 {
  const r = Math.round(c)
  return r <= 22 ? 0 : r <= 26 ? 1 : r <= 29 ? 2 : 3
}

const RAIN = /rain|drizzle|shower|thunder|storm|hujan|gerimis/i
const r1 = (v: number) => Math.round(v * 10) / 10

/** Suhu masuk akal (°C) atau null. */
export function plausibleC(c: number | null | undefined): number | null {
  return typeof c === 'number' && Number.isFinite(c) && c >= -30 && c <= 50 ? r1(c) : null
}

/** Kolom cuaca Strava → HeatAuto. Kosong/tidak masuk akal → null. Kondisi hujan → 'rain' (suhu tetap dicatat). */
export function stravaHeat(tempRaw: number | null, condition: string | null | undefined): HeatAuto | null {
  let c = tempRaw
  if (c !== null && c > 45 && c <= 130) c = ((c - 32) * 5) / 9 // akun bersatuan imperial
  const tempC = plausibleC(c)
  const rain = !!condition && RAIN.test(condition)
  if (tempC === null && !rain) return null
  return { level: rain ? 'rain' : levelFromTempC(tempC!), tempC, source: 'strava' }
}

/** Median suhu sensor selama lari; butuh ≥ 30 % titik bersuhu. */
export function watchHeat(temps: readonly (number | null | undefined)[]): HeatAuto | null {
  const ok = temps.map(plausibleC).filter((x): x is number => x !== null)
  if (!temps.length || ok.length < Math.max(3, temps.length * 0.3)) return null
  const s = [...ok].sort((a, b) => a - b)
  const m = s.length >> 1
  const tempC = r1(s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2)
  return { level: levelFromTempC(tempC), tempC, source: 'watch' }
}

const RANK: Record<HeatAuto['source'], number> = { watch: 1, strava: 2 }
/** Pakai `next` bila belum ada suhu otomatis atau sumbernya lebih baik (Strava > jam). */
export const betterHeatAuto = (cur: HeatAuto | undefined, next: HeatAuto | null | undefined): next is HeatAuto =>
  !!next && (!cur || RANK[next.source] > RANK[cur.source])

/** Suhu yang berlaku untuk satu lari: manual dulu, lalu otomatis. */
export function runHeatOf(a: Pick<Activity, 'heat' | 'heatAuto'>): { heat: Level; source: HeatSource; tempC: number | null } | null {
  if (a.heat !== undefined) return { heat: a.heat, source: 'manual', tempC: null }
  if (a.heatAuto) return { heat: a.heatAuto.level, source: a.heatAuto.source, tempC: a.heatAuto.tempC }
  return null
}

/** Suhu yang boleh ikut hitungan pengaruh panas: manual atau Strava (bukan sensor jam). */
export function heatForEffect(a: Pick<Activity, 'heat' | 'heatAuto'>): Level | undefined {
  if (a.heat !== undefined) return a.heat
  return a.heatAuto?.source === 'strava' ? a.heatAuto.level : undefined
}

export const HEAT_SOURCE_LABEL: Record<HeatAuto['source'], string> = { strava: 'Strava', watch: 'sensor jam' }
/** "28,4°C" */
export const tempText = (c: number) => `${c.toLocaleString('id-ID', { maximumFractionDigits: 1 })}°C`

export function validHeatAuto(v: unknown): v is HeatAuto {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (o.level === 'rain' || o.level === 0 || o.level === 1 || o.level === 2 || o.level === 3) &&
    (o.tempC === null || plausibleC(o.tempC as number) !== null) &&
    (o.source === 'strava' || o.source === 'watch') &&
    Object.keys(o).every((k) => k === 'level' || k === 'tempC' || k === 'source')
  )
}
