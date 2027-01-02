/** 0.11.43: isian cepat angka Zepp — tidur jadi 2 kolom (jam, menit) dan pindah kolom otomatis saat angkanya sudah lengkap. */
import { parseSleep, type ZeppField } from './checkin'

export type EntryField = 'sleepH' | 'sleepM' | ZeppField

/** Angka terbesar yang wajar; "1…" ditunggu digit ke-3 (mis. HRV 105) bila masih di bawah batas ini. */
const CAP: Record<ZeppField, number> = { hrv: 199, rhr: 130, zeppFatigue: 100, zeppFitness: 199 }

/** Hanya angka: maks. 2 digit untuk tidur, 3 untuk lainnya. */
export const digits = (k: EntryField, raw: string) => (raw.trim().match(/^\d+/)?.[0] ?? '').slice(0, k === 'sleepH' || k === 'sleepM' ? 2 : 3)

/** true = tidak ada digit lanjutan yang masuk akal, jadi boleh pindah ke kolom berikutnya. */
export function entryDone(k: EntryField, v: string): boolean {
  if (k === 'sleepH') return v.length === 2 || (v.length === 1 && Number(v) >= 2)
  if (k === 'sleepM') return v.length === 2
  return v.length === 3 || (v.length === 2 && Number(v) * 10 > CAP[k])
}

/** "6:18" / "6,5" → kolom jam & menit. */
export function splitSleep(raw: string): { h: string; m: string } {
  const v = parseSleep(raw)
  if (v === null || !Number.isFinite(v) || v < 0) return { h: '', m: '' }
  const total = Math.round(v * 60)
  return { h: String(Math.floor(total / 60)), m: String(total % 60).padStart(2, '0') }
}

/** Kolom jam & menit → teks form ("6:18"); menit kosong = 0. */
export const joinSleep = (h: string, m: string) => (h || m ? `${h || '0'}:${(m || '0').padStart(2, '0')}` : '')
