import { describe, expect, it } from 'vitest'
import { beatsPerLoop, cadenceReference, clampBpm, DEFAULT_METRO, parseMetro, renderLoop, samplesPerBeat, streamCadence, toWav } from './metronome'

const stream = (min: number, cad: number | null, moving = true) => {
  const n = min * 60 + 1
  return { t: Array.from({ length: n }, (_, i) => i), moving: Array(n).fill(moving), cad: Array(n).fill(cad) }
}

describe('9E metronom', () => {
  it('BPM dibatasi 120–220 dan dibulatkan', () => {
    expect(clampBpm(90)).toBe(120)
    expect(clampBpm(250)).toBe(220)
    expect(clampBpm(171.6)).toBe(172)
  })
  it('setelan tersimpan: rusak → bawaan per kolom', () => {
    expect(parseMetro(null)).toEqual(DEFAULT_METRO)
    expect(parseMetro('{x')).toEqual(DEFAULT_METRO)
    const p = parseMetro(JSON.stringify({ bpm: 300, accent: 3, sound: 'wood', volume: 2, autoStopMin: 30, wakeLock: true, engine: 'media' }))
    expect(p).toEqual({ ...DEFAULT_METRO, bpm: 220, sound: 'wood', autoStopMin: 30, wakeLock: true, engine: 'media' })
  })
  it('sampel per ketukan & panjang potongan', () => {
    expect(samplesPerBeat(48000, 180)).toBe(16000)
    expect(samplesPerBeat(44100, 170)).toBe(15565)
    expect(beatsPerLoop(170, 0)).toBe(1)
    expect(beatsPerLoop(170, 4)).toBe(4)
    // ≥ 8 dtk pada 170 spm = 23 ketukan → kelipatan 4 = 24
    expect(beatsPerLoop(170, 4, 8)).toBe(24)
    expect(beatsPerLoop(170, 0, 8)).toBe(23)
  })
  it('render: ketukan di awal tiap periode, aksen lebih nyaring, sisa periode hening', () => {
    const sr = 48000
    const { data, beats, spb } = renderLoop(sr, { bpm: 180, accent: 2, sound: 'beep' }, 0, () => 0.5)
    expect(beats).toBe(2)
    expect(data.length).toBe(2 * spb)
    const peak = (from: number) => Math.max(...Array.from(data.subarray(from, from + 2000), Math.abs))
    expect(peak(0)).toBeGreaterThan(peak(spb) * 1.4)
    expect(peak(spb)).toBeGreaterThan(0.3)
    expect(Math.max(...Array.from(data.subarray(spb - 5000, spb), Math.abs))).toBe(0)
  })
  it('WAV: header RIFF + panjang data', () => {
    const w = new DataView(toWav(new Float32Array([0, 1, -1]), 48000))
    expect(String.fromCharCode(w.getUint8(0), w.getUint8(1), w.getUint8(2), w.getUint8(3))).toBe('RIFF')
    expect(w.getUint32(40, true)).toBe(6)
    expect(w.getInt16(46, true)).toBe(32767)
    expect(w.getInt16(48, true)).toBe(-32767)
  })
  it('cadence satu lari: hanya bergerak & 120–230, butuh ≥ 5 menit', () => {
    expect(streamCadence(stream(10, 164))).toBe(164)
    expect(streamCadence(stream(4, 164))).toBeNull()
    expect(streamCadence(stream(10, 90))).toBeNull()
    expect(streamCadence(stream(10, 164, false))).toBeNull()
    expect(streamCadence({ ...stream(10, 164), cad: null })).toBeNull()
  })
  it('pembanding: rata-rata 28 hari, butuh ≥ 3 lari; +3% / +5%', () => {
    const items = [
      { date: '2026-12-01', stream: stream(20, 160) },
      { date: '2026-12-08', stream: stream(20, 164) },
      { date: '2026-12-15', stream: stream(20, 168) },
      { date: '2026-11-01', stream: stream(20, 140) }, // di luar 28 hari
    ]
    expect(cadenceReference(items, '2026-12-18')).toEqual({ spm: 164, runs: 3, plus3: 169, plus5: 172 })
    expect(cadenceReference(items.slice(1), '2026-12-18')).toBeNull()
  })
})
