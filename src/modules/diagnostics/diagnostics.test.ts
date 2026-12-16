import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { percentile, type AnalysisStats } from '../pose/analyzer'
import { newId, StudioDB } from '../storage/db'
import { addDiag, clearDiag, diagText, listDiag, MAX_ENTRIES, startProbe, type DiagEntry } from '.'

let db: StudioDB
beforeEach(async () => {
  db = new StudioDB(`d-${newId()}`)
  await db.open()
})
afterEach(async () => {
  db.close()
  await db.delete()
})

const stats: AnalysisStats = {
  totalFrames: 250,
  processed: 250,
  inferred: 120,
  duplicates: 5,
  unread: 0,
  elapsedMs: 12_400,
  processingFps: 20.2,
  avgInferenceMs: 38.4,
  p95InferenceMs: 61,
  maxInFlight: 2,
  delegate: 'GPU',
  initMs: 900,
  gpuError: null,
  inferenceWidth: 384,
  inferenceHeight: 216,
  stride: 1,
  captureMode: 'playback',
  gapFilled: 125,
  playbackRate: 0.5,
  pauses: 0,
}

const entry = (o: Partial<DiagEntry> = {}): DiagEntry => ({
  id: newId(),
  at: '2026-12-16T05:30:00.000Z',
  appVersion: '0.6.0',
  outcome: 'done',
  error: null,
  forceCpu: false,
  device: { userAgent: 'UA-test', cores: 8, deviceMemoryGb: 4, screen: '412×915', dpr: 2.63, standalone: true },
  video: { width: 1920, height: 1080, fps: 25, codec: 'avc1.640028', segmentSec: 10, sizeMb: 12.3 },
  stats,
  valid: { analyzed: 250, poseDetectedPct: 98.4, readablePct: 95.1 },
  memory: { startMb: 40, peakMb: 80.5, endMb: 42, samples: [40, 80.5, 42] },
  longTasks: { count: 3, totalMs: 240, maxMs: 120 },
  ...o,
})

describe('percentile', () => {
  it('nearest-rank p95 & kasus kosong', () => {
    expect(percentile([], 0.95)).toBeNull()
    expect(percentile([7], 0.95)).toBe(7)
    const v = Array.from({ length: 100 }, (_, i) => 100 - i) // 1..100 acak urutan
    expect(percentile(v, 0.95)).toBe(95)
    expect(percentile(v, 0.5)).toBe(50)
  })
})

describe('log diagnostik', () => {
  it('terbaru di depan dan dibatasi MAX_ENTRIES', async () => {
    for (let i = 0; i < MAX_ENTRIES + 5; i++) await addDiag(db, entry({ id: `e${i}` }))
    const list = await listDiag(db)
    expect(list).toHaveLength(MAX_ENTRIES)
    expect(list[0]!.id).toBe(`e${MAX_ENTRIES + 4}`)
    await clearDiag(db)
    expect(await listDiag(db)).toEqual([])
  })

  it('teks laporan memuat angka kunci & tidak memuat nama file', () => {
    const t = diagText([entry({ outcome: 'error', error: 'GPU hilang', forceCpu: true }), entry({ stats: null, valid: null, memory: null, longTasks: null })])
    expect(t).toContain('2 analisis')
    expect(t).toContain('ERROR (paksa CPU)')
    expect(t).toContain('1920×1080 · 25 fps · avc1.640028')
    expect(t).toContain('p95 61 ms')
    expect(t).toContain('puncak 80.5')
    expect(t).toContain('Long task UI: 3×')
    expect(t).toContain('Error: GPU hilang')
    expect(t).not.toContain('.mp4')
    expect(diagText([])).toBe('Belum ada log diagnostik.')
  })

  it('probe berhenti tanpa error di lingkungan tanpa performance.memory', () => {
    const r = startProbe(10).stop()
    expect(r.memory === null || r.memory.samples.length > 0).toBe(true)
  })
})
