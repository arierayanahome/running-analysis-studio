/**
 * Metronom lari (Phase 9E) — bagian murni (tanpa audio API): setelan, render ketukan, pembanding cadence.
 *
 * Ketukan dirender sekali menjadi potongan audio lalu diulang (loop), bukan dijadwalkan dengan timer,
 * sehingga tidak ikut melambat saat Android memperlambat timer aplikasi di latar belakang.
 * Suara keluar ke perangkat audio yang sedang tersambung (mis. headphone Bluetooth) — tanpa Web Bluetooth.
 */
import type { ActivityStream } from '../storage/types'

export const METRO_KEY = 'rt40-metronome'
export const BPM_MIN = 120
export const BPM_MAX = 220
export type Accent = 0 | 2 | 4
export type Sound = 'click' | 'beep' | 'wood'
/** webaudio = bercampur dengan musik; media = elemen audio (kontrol di notifikasi/layar kunci, bisa menjeda musik) */
export type Engine = 'webaudio' | 'media'
export const AUTO_STOP = [0, 10, 20, 30, 45, 60] as const
export type AutoStop = (typeof AUTO_STOP)[number]

export interface MetroSettings {
  bpm: number
  accent: Accent
  sound: Sound
  /** 0–1 */
  volume: number
  autoStopMin: AutoStop
  wakeLock: boolean
  engine: Engine
}
export const DEFAULT_METRO: MetroSettings = { bpm: 170, accent: 0, sound: 'click', volume: 0.8, autoStopMin: 0, wakeLock: false, engine: 'webaudio' }
export const SOUND_LABEL: Record<Sound, string> = { click: 'Klik', beep: 'Beep', wood: 'Kayu' }
export const ENGINE_LABEL: Record<Engine, string> = { webaudio: 'Bersama musik', media: 'Kontrol notifikasi' }

export const clampBpm = (v: number) => Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(v)))

/** Baca setelan tersimpan; nilai rusak diganti bawaan per kolom. */
export function parseMetro(raw: string | null): MetroSettings {
  let v: Record<string, unknown> = {}
  try {
    const p: unknown = raw ? JSON.parse(raw) : {}
    if (p && typeof p === 'object' && !Array.isArray(p)) v = p as Record<string, unknown>
  } catch {
    /* pakai bawaan */
  }
  const d = DEFAULT_METRO
  return {
    bpm: typeof v.bpm === 'number' && Number.isFinite(v.bpm) ? clampBpm(v.bpm) : d.bpm,
    accent: v.accent === 0 || v.accent === 2 || v.accent === 4 ? v.accent : d.accent,
    sound: v.sound === 'click' || v.sound === 'beep' || v.sound === 'wood' ? v.sound : d.sound,
    volume: typeof v.volume === 'number' && v.volume >= 0 && v.volume <= 1 ? v.volume : d.volume,
    autoStopMin: (AUTO_STOP as readonly unknown[]).includes(v.autoStopMin) ? (v.autoStopMin as AutoStop) : d.autoStopMin,
    wakeLock: typeof v.wakeLock === 'boolean' ? v.wakeLock : d.wakeLock,
    engine: v.engine === 'media' || v.engine === 'webaudio' ? v.engine : d.engine,
  }
}

/** Sampel per ketukan (dibulatkan; galat tempo < 0,01%). */
export const samplesPerBeat = (sampleRate: number, bpm: number) => Math.round((sampleRate * 60) / clampBpm(bpm))

/** Jumlah ketukan dalam satu potongan: kelipatan aksen, dan ≥ minSec detik (elemen audio butuh ≥ 5 dtk untuk kontrol notifikasi). */
export function beatsPerLoop(bpm: number, accent: Accent, minSec = 0): number {
  const group = accent || 1
  const perSec = clampBpm(bpm) / 60
  const need = Math.max(1, Math.ceil(minSec * perSec))
  return Math.ceil(need / group) * group
}

const TONE: Record<Sound, { hz: number; accentHz: number; decay: number; noise: number }> = {
  click: { hz: 1800, accentHz: 2600, decay: 0.012, noise: 0.15 },
  beep: { hz: 880, accentHz: 1320, decay: 0.045, noise: 0 },
  wood: { hz: 1150, accentHz: 1550, decay: 0.02, noise: 0.35 },
}
/** Panjang bunyi satu ketukan (detik). */
export const TICK_SEC = 0.06

/**
 * Potongan audio mono: ketukan di awal tiap `samplesPerBeat`; ketukan pertama tiap grup aksen lebih nyaring & tinggi.
 * `rand` bisa diganti di tes agar hasil deterministik.
 */
export function renderLoop(sampleRate: number, s: Pick<MetroSettings, 'bpm' | 'accent' | 'sound'>, minSec = 0, rand: () => number = Math.random): { data: Float32Array<ArrayBuffer>; beats: number; spb: number } {
  const spb = samplesPerBeat(sampleRate, s.bpm)
  const beats = beatsPerLoop(s.bpm, s.accent, minSec)
  const data = new Float32Array(spb * beats)
  const tone = TONE[s.sound]
  const len = Math.min(spb, Math.round(TICK_SEC * sampleRate))
  for (let b = 0; b < beats; b++) {
    const accent = s.accent > 0 && b % s.accent === 0
    const hz = accent ? tone.accentHz : tone.hz
    const amp = accent ? 1 : s.accent > 0 ? 0.6 : 0.85
    const off = b * spb
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate
      const env = Math.exp(-t / tone.decay)
      const v = (Math.sin(2 * Math.PI * hz * t) * (1 - tone.noise) + (rand() * 2 - 1) * tone.noise) * env * amp
      data[off + i] = Math.max(-1, Math.min(1, v))
    }
  }
  return { data, beats, spb }
}

/** WAV PCM 16-bit mono (untuk mode elemen audio). */
export function toWav(data: Float32Array, sampleRate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + data.length * 2)
  const v = new DataView(buf)
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, 36 + data.length * 2, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  str(36, 'data')
  v.setUint32(40, data.length * 2, true)
  for (let i = 0; i < data.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, data[i]!)) * 32767), true)
  return buf
}

// ---------- Pembanding cadence dari data sendiri ----------

export const CAD_MIN = 120
export const CAD_MAX = 230
export const REF_DAYS = 28
export const REF_MIN_RUNS = 3
/** menit bergerak ber-cadence minimal agar satu lari dihitung */
export const REF_MIN_MINUTES = 5

export interface CadenceRef {
  spm: number
  runs: number
  /** tombol cepat +3% / +5% (dibatasi rentang metronom) */
  plus3: number
  plus5: number
}

/** Cadence rata-rata waktu-bergerak satu rekaman (spm) atau null bila data kurang. */
export function streamCadence(s: Pick<ActivityStream, 't' | 'moving' | 'cad'>): number | null {
  if (!s.cad) return null
  let sec = 0
  let sum = 0
  for (let i = 1; i < s.t.length; i++) {
    const dt = s.t[i]! - s.t[i - 1]!
    const c = s.cad[i]
    if (!s.moving[i] || dt <= 0 || dt > 10 || c === null || c === undefined || c < CAD_MIN || c > CAD_MAX) continue
    sec += dt
    sum += c * dt
  }
  return sec >= REF_MIN_MINUTES * 60 ? sum / sec : null
}

/** Rata-rata cadence lari GPX 28 hari terakhir (s.d. hari ini); null bila < 3 lari ber-cadence. */
export function cadenceReference(items: readonly { date: string; stream: Pick<ActivityStream, 't' | 'moving' | 'cad'> }[], today: string): CadenceRef | null {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - (REF_DAYS - 1) * 86_400_000).toISOString().slice(0, 10)
  const vals = items.filter((x) => x.date >= from && x.date <= today).map((x) => streamCadence(x.stream)).filter((v): v is number => v !== null)
  if (vals.length < REF_MIN_RUNS) return null
  const spm = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
  return { spm, runs: vals.length, plus3: clampBpm(spm * 1.03), plus5: clampBpm(spm * 1.05) }
}
