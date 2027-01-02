import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { importActivityFiles, parseGpx, saveActivities, setRunType } from '../activities'
import { buildBackup, importBackup, validActivity } from '../backup'
import { newId, StudioDB } from '../storage/db'
import type { Activity, RunType } from '../storage/types'
import { analyzeStream, bandOptions, compareRuns, bestSeries, buildStream, cadAtPace, classifyRun, comparePlan, decouplingSeries, elevationGainLoss, getStream, hrAtPace, listStreamRuns, paceAtHr, paceReference, parseGpxPoints, progressRuns, recordsOf, runPoint, trendOf, type PaceRef } from '.'

const M_PER_DEG = 111_195 // meter per derajat lintang

interface Opts {
  start?: string
  /** detik/km per segmen [durasi detik, pace] */
  segments?: [number, number][]
  hr?: (sec: number) => number | null
  cad?: number | null | ((sec: number) => number | null)
  ele?: (sec: number) => number | null
  stopAt?: number
  stopSec?: number
  jumpAt?: number
  sample?: number
  ns?: 'gpxtpx' | 'none'
}
/** GPX sintetis: lari lurus ke utara. */
export function makeGpx(o: Opts = {}): string {
  const start = Date.parse(o.start ?? '2026-12-10T22:30:00Z')
  const segs = o.segments ?? [[1800, 360]]
  const sample = o.sample ?? 1
  const pts: string[] = []
  let lat = -6.2
  let sec = 0
  let elapsed = 0
  const push = (extraLat = 0) => {
    const hr = o.hr ? o.hr(sec) : 140 + Math.floor(sec / 120)
    const cad = o.cad === undefined ? 88 : typeof o.cad === 'function' ? o.cad(sec) : o.cad
    const ele = o.ele ? o.ele(sec) : 20 + 10 * Math.sin(sec / 300)
    const ext =
      o.ns === 'none'
        ? `${hr !== null ? `<hr>${hr}</hr>` : ''}${cad !== null ? `<cadence>${cad}</cadence>` : ''}`
        : `<extensions><gpxtpx:TrackPointExtension>${hr !== null ? `<gpxtpx:hr>${hr}</gpxtpx:hr>` : ''}${cad !== null ? `<gpxtpx:cad>${cad}</gpxtpx:cad>` : ''}</gpxtpx:TrackPointExtension></extensions>`
    pts.push(`<trkpt lat="${(lat + extraLat).toFixed(7)}" lon="106.8"><ele>${ele === null ? '' : ele.toFixed(1)}</ele><time>${new Date(start + elapsed * 1000).toISOString()}</time>${ext}</trkpt>`)
  }
  push()
  for (const [dur, pace] of segs) {
    for (let i = 0; i < dur; i += sample) {
      sec += sample
      elapsed += sample
      lat += (1000 / pace / M_PER_DEG) * sample
      if (o.stopAt !== undefined && sec === o.stopAt) {
        push()
        elapsed += o.stopSec ?? 60
        push()
        continue
      }
      push(o.jumpAt !== undefined && sec === o.jumpAt ? 0.01 : 0)
    }
  }
  return `<?xml version="1.0"?><gpx version="1.1" creator="Zepp" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><name>Lari pagi</name><type>running</type><trkseg>${pts.join('')}</trkseg></trk></gpx>`
}

describe('parse & build', () => {
  it('membaca waktu, elevasi, HR & cadence (dengan/tanpa namespace), tanpa menyimpan koordinat', () => {
    const pts = parseGpxPoints(makeGpx({ segments: [[60, 360]] }))
    expect(pts).toHaveLength(61)
    expect(pts[1]).toMatchObject({ hr: 140, cad: 88 })
    expect(pts[1]!.ele).toBeCloseTo(20 + 10 * Math.sin(1 / 300), 1)
    expect(parseGpxPoints(makeGpx({ segments: [[60, 360]], ns: 'none' }))[5]).toMatchObject({ hr: 140, cad: 88 })
    const s = buildStream(pts, { activityId: 'a', fileName: 'x.gpx', importedAt: 1 })!
    expect(Object.keys(s)).not.toContain('lat')
    expect(JSON.stringify(s)).not.toMatch(/-6\.2|106\.8/)
    expect(s.cad![5]).toBe(176)
    expect(s.quality.cadDoubled).toBe(true)
    expect(s.d.at(-1)!).toBeCloseTo(166.7, 0)
  })

  it('format Zepp/Amazfit (ns3:, cadence desimal "0.0", speed, ekstensi kosong)', () => {
    const t0 = Date.parse('2026-12-16T22:39:17Z')
    const pt = (i: number, ext: string) =>
      `<trkpt lat="${(-6.43 + i * 0.000025).toFixed(8)}" lon="106.84"><ele>129.5</ele><time>${new Date(t0 + i * 1000).toISOString().replace('.000', '')}</time><extensions><ns3:TrackPointExtension>${ext}</ns3:TrackPointExtension></extensions></trkpt>`
    const body = [pt(0, '')]
    for (let i = 1; i <= 600; i++) body.push(pt(i, i < 3 ? '<ns3:speed>0.8</ns3:speed><ns3:cad>0.0</ns3:cad>' : `<ns3:speed>2.78</ns3:speed><ns3:cad>74.0</ns3:cad><ns3:hr>${120 + (i % 5)}</ns3:hr>`))
    const gpx = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:ns3="http://www.garmin.com/xmlschemas/TrackPointExtension/v1" creator="Amazfit Active 3 Premium" version="1.1"><trk><name><![CDATA[20261217 Outdoor running]]></name><trkseg>${body.join('\n')}</trkseg></trk></gpx>`
    const pts = parseGpxPoints(gpx)
    expect(pts).toHaveLength(601)
    expect(pts[1]!.cad).toBeNull() // 0.0 = belum melangkah → tidak diketahui, bukan 0
    expect(pts[10]!.cad).toBe(74)
    expect(pts[10]!.hr).toBeGreaterThanOrEqual(120)
    const st = buildStream(pts, { activityId: 'z', fileName: 'zepp.gpx', importedAt: 0 })!
    expect(st.quality.cadDoubled).toBe(true)
    const a = analyzeStream(st)
    expect(a.cad!.avg).toBe(148)
    expect(a.hr!.avg).toBeGreaterThanOrEqual(120)
    expect(a.distanceM).toBeGreaterThan(1600)
    expect(parseGpx(gpx, 'Zepp20261217053917.gpx').activities[0]!.name).toBe('20261217 Outdoor running')
  })

  it('lompatan GPS dibuang dari jarak; jeda > 30 dtk dicatat & tidak dihitung bergerak', () => {
    const s = buildStream(parseGpxPoints(makeGpx({ segments: [[600, 300]], jumpAt: 300, stopAt: 400, stopSec: 120 })), { activityId: 'a', fileName: 'x', importedAt: 1 })!
    expect(s.quality.jumps).toBeGreaterThanOrEqual(1)
    expect(s.quality.gaps).toBe(1)
    expect(s.d.at(-1)!).toBeGreaterThan(1950)
    expect(s.d.at(-1)!).toBeLessThan(2050)
    const a = analyzeStream(s)
    expect(a.stoppedSec).toBeGreaterThanOrEqual(115)
  })

  it('elevasi dengan histeresis meredam derau', () => {
    const noisy = Array.from({ length: 200 }, (_, i) => 10 + (i % 2 ? 1 : -1))
    expect(elevationGainLoss(noisy).gain).toBe(0)
    expect(Math.round(elevationGainLoss([0, 5, 10, 5, 0]).gain)).toBe(10)
    expect(Math.round(elevationGainLoss([0, 5, 10, 5, 0]).loss)).toBe(10)
  })
})

describe('analisa', () => {
  it('split per km, negative split, usaha terbaik, HR/cadence/elevasi', () => {
    // 5 km @6:00 lalu 5 km @5:00
    const s = buildStream(parseGpxPoints(makeGpx({ segments: [[1800, 360], [1500, 300]] })), { activityId: 'a', fileName: 'x', importedAt: 1 })!
    const a = analyzeStream(s)
    expect(a.distanceM).toBeGreaterThan(9990)
    expect(a.splits.length).toBe(10)
    expect(a.splits[0]!.paceSec).toBeCloseTo(360, -1)
    expect(a.splits[9]!.paceSec).toBeCloseTo(300, -1)
    expect(a.halves.type).toBe('negative')
    expect(a.best.find((b) => b.label === '1 km')!.paceSec).toBeCloseTo(300, -1)
    expect(a.best.find((b) => b.label === '5 km')!.timeSec).toBeCloseTo(1500, -1)
    expect(a.best.find((b) => b.label === '10 km')!.timeSec).toBeCloseTo(3300, -1)
    expect(a.hr!.coveragePct).toBe(100)
    expect(a.cad!.avg).toBe(176)
    expect(a.ele!.gain).toBeGreaterThan(0)
    expect(a.confidence).toBe('high')
    expect(a.series.length).toBeGreaterThan(30)
    expect(a.paceCvPct).toBeGreaterThan(5)
  })

  it('segmen tercepat memakai waktu bergerak → tidak pernah lebih lambat dari split tercepat walau ada berhenti', () => {
    const st = buildStream(parseGpxPoints(makeGpx({ segments: [[1800, 360], [1200, 330]], stopAt: 2100, stopSec: 90 })), { activityId: 'b', fileName: 'b.gpx', importedAt: 0 })!
    const a = analyzeStream(st)
    const fastest = Math.min(...a.splits.filter((x) => x.distM >= 999).map((x) => x.paceSec!))
    expect(a.best.find((b) => b.label === '1 km')!.paceSec).toBeLessThanOrEqual(fastest)
  })

  it('decoupling: HR naik di pace sama → positif; < 30 menit / tanpa HR → alasan', () => {
    const drift = buildStream(parseGpxPoints(makeGpx({ segments: [[3600, 360]], hr: (t) => 140 + Math.floor(t / 180) })), { activityId: 'a', fileName: 'x', importedAt: 1 })!
    const a = analyzeStream(drift)
    expect(a.decoupling!.pct).toBeGreaterThan(3)
    expect(a.halves.type).toBe('even')
    const steady = analyzeStream(buildStream(parseGpxPoints(makeGpx({ segments: [[3600, 360]], hr: () => 145 })), { activityId: 'a', fileName: 'x', importedAt: 1 })!)
    expect(Math.abs(steady.decoupling!.pct)).toBeLessThan(1)
    const short = analyzeStream(buildStream(parseGpxPoints(makeGpx({ segments: [[1200, 360]] })), { activityId: 'a', fileName: 'x', importedAt: 1 })!)
    expect(short.decoupling).toBeNull()
    expect(short.decouplingReason).toMatch(/30 menit/)
    const noHr = analyzeStream(buildStream(parseGpxPoints(makeGpx({ segments: [[2400, 360]], hr: () => null, cad: null })), { activityId: 'a', fileName: 'x', importedAt: 1 })!)
    expect(noHr.hr).toBeNull()
    expect(noHr.cad).toBeNull()
    expect(noHr.decouplingReason).toMatch(/HR/)
  })

  it('sampling jarang → confidence turun & catatan', () => {
    const a = analyzeStream(buildStream(parseGpxPoints(makeGpx({ segments: [[1800, 360]], sample: 10 })), { activityId: 'a', fileName: 'x', importedAt: 1 })!)
    expect(a.confidence).toBe('low')
    expect(a.confidenceNotes.join(' ')).toMatch(/10 dtk/)
    const tiny = analyzeStream(buildStream(parseGpxPoints(makeGpx({ segments: [[100, 360]] })), { activityId: 'a', fileName: 'x', importedAt: 1 })!)
    expect(tiny.confidence).toBe('insufficient')
  })
})

describe('tren', () => {
  const act = (date: string): Activity => ({ id: newId(), source: 'gpx', dedupeKey: date, name: 'Lari', sport: 'run', sportRaw: 'running', startTime: Date.parse(date), date, distanceKm: 6, movingSec: 2160, elapsedSec: 2160, elevationGainM: null, avgHr: 145, maxHr: 150, importedAt: 1 })
  const run = (date: string, hr: number) => ({ activity: act(date), stream: buildStream(parseGpxPoints(makeGpx({ segments: [[2160, 360]], hr: () => hr })), { activityId: 'x', fileName: 'x', importedAt: 1 })! })
  it('runPoint: lari rata dengan HR lengkap sebanding; fartlek tidak (audit 31 Des nomor 12: streamTrends dihapus)', () => {
    const r = run('2026-11-01', 150)
    const an = analyzeStream(r.stream)
    const easy = runPoint(r.activity, an, 'easy')
    expect(easy.comparable).toBe(true)
    expect(easy.ef).toBeGreaterThan(0)
    expect(easy.distanceKm).toBeCloseTo(6, 0)
    expect(runPoint(r.activity, an, 'fartlek').comparable).toBe(false)
  })
})

describe('import & penyimpanan', () => {
  let db: StudioDB
  beforeEach(() => {
    db = new StudioDB(`st-${newId()}`)
  })
  afterEach(async () => {
    db.close()
    await db.delete()
  })

  it('GPX baru → lari + rekaman; GPX untuk lari yang sudah ada dari Strava → rekaman ditautkan; tidak dobel', async () => {
    const gpx = makeGpx({ segments: [[1800, 360]] })
    const r = parseGpx(gpx, 'zepp.gpx')
    expect(r.activities[0]!.distanceKm).toBeCloseTo(5, 1)
    expect(r.activities[0]!.elevationGainM).not.toBeNull()
    // lari yang sama sudah ada dari arsip Strava (UUID & kunci berbeda)
    const strava = { ...r.activities[0]!, source: 'strava' as const, dedupeKey: 'strava:1', startTime: r.activities[0]!.startTime + 30_000 }
    await saveActivities(db, [strava])
    const res = await importActivityFiles(db, [new File([gpx], 'zepp.gpx')])
    expect(res.added).toBe(0)
    expect(res.duplicates).toBe(1)
    expect(res.streamsAdded).toBe(1)
    const stravaRow = (await db.activities.toArray())[0]!
    expect((await getStream(db, stravaRow.id))?.t.length).toBeGreaterThan(1000)
    const again = await importActivityFiles(db, [new File([gpx], 'zepp.gpx')])
    expect(again.streamsAdded).toBe(0)
    expect(await listStreamRuns(db)).toHaveLength(1)
  })

  it('ikut backup; dipulihkan ke lari yang sama walau UUID berbeda', async () => {
    await importActivityFiles(db, [new File([makeGpx({ segments: [[1200, 360]] })], 'a.gpx')])
    const file = await buildBackup(db, { landmarks: false })
    expect(file.counts.activityStreams).toBe(1)
    const other = new StudioDB(`st2-${newId()}`)
    await other.open()
    await other.activities.add({ ...file.data.activities![0]!, id: newId() })
    const r = await importBackup(other, JSON.stringify(file))
    expect(r.added.activityStreams).toBe(1)
    const id = (await other.activities.toArray())[0]!.id
    expect(await other.activityStreams.get(id)).toBeDefined()
    other.close()
    await other.delete()
  })
})

// ---------- jenis lari (tahap 5) ----------
const REF: PaceRef = { source: 'plan', easy: [390, 450], tempo: [340, 355] }
const streamOf = (o: Opts) => buildStream(parseGpxPoints(makeGpx(o)), { activityId: 'c', fileName: 'c.gpx', importedAt: 0 })!
/** pace bergantian: [durasi, pace][] berulang */
const reps = (n: number, on: [number, number], off: [number, number]): [number, number][] => Array.from({ length: n }, () => [on, off]).flat()
/** HR mengikuti usaha: segmen cepat (pace < 330) naik ke 168, lainnya 138 (dengan lag ±30 dtk) */
const hrFollows = (segs: [number, number][]) => (sec: number) => {
  let t = 0
  for (const [dur, p] of segs) {
    if (sec < t + dur) return p < 330 && sec - t >= 30 ? 168 : 138
    t += dur
  }
  return 138
}

describe('jenis lari', () => {
  it('easy rata → easy; tanpa patokan → easy dengan keyakinan rendah', () => {
    const s = streamOf({ segments: [[2400, 420]] })
    expect(classifyRun(s, REF).type).toBe('easy')
    const c = classifyRun(s, null)
    expect(c.type).toBe('easy')
    expect(c.confidence).toBe('low')
    expect(c.surges).toHaveLength(0)
  })

  it('derau GPS per detik ±15% tidak dianggap dorongan', () => {
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const segs: [number, number][] = Array.from({ length: 2400 }, () => [1, 420 * (0.85 + rnd() * 0.3)])
    const c = classifyRun(streamOf({ segments: segs }), REF)
    expect(c.surges).toHaveLength(0)
    expect(c.type).toBe('easy')
  })

  it('fartlek: dorongan tak beraturan diselingi jog', () => {
    const segs: [number, number][] = [[600, 420], [30, 285], [90, 450], [60, 285], [150, 450], [45, 285], [60, 450], [90, 285], [120, 450], [40, 285], [200, 450], [75, 285], [480, 420]]
    const c = classifyRun(streamOf({ segments: segs, hr: hrFollows(segs) }), REF)
    expect(c.type).toBe('fartlek')
    expect(c.confidence).toBe('high')
    expect(c.surges).toHaveLength(6)
    expect(c.surges.every((x) => x.paceSec < 310 && x.recovery !== 'walk')).toBe(true)
    expect(c.alternatives).toContain('interval')
  })

  it('interval: repetisi & recovery teratur', () => {
    const segs: [number, number][] = [[600, 420], ...reps(6, [120, 270], [90, 480]), [480, 420]]
    const c = classifyRun(streamOf({ segments: segs, hr: hrFollows(segs) }), REF)
    expect(c.type).toBe('interval')
    expect(c.surges).toHaveLength(6)
    expect(c.surges[0]!.durSec).toBeGreaterThanOrEqual(110)
  })

  it('10L: dorongan tanpa kenaikan HR → bukan fartlek, ada alasan', () => {
    const segs: [number, number][] = [[600, 420], [30, 285], [90, 450], [60, 285], [150, 450], [45, 285], [60, 450], [90, 285], [120, 450], [40, 285], [200, 450], [75, 285], [480, 420]]
    const c = classifyRun(streamOf({ segments: segs, hr: (t) => 120 + (t % 3) }), REF)
    expect(c.type).not.toBe('fartlek')
    expect(c.type).not.toBe('interval')
    expect(c.reasons.some((r) => /tanpa kenaikan HR/.test(r))).toBe(true)
  })

  it('10L: dorongan tanpa rekaman HR → tetap fartlek, keyakinan turun', () => {
    const segs: [number, number][] = [[600, 420], [30, 285], [90, 450], [60, 285], [150, 450], [45, 285], [60, 450], [90, 285], [120, 450], [40, 285], [200, 450], [75, 285], [480, 420]]
    const c = classifyRun(streamOf({ segments: segs, hr: () => null }), REF)
    expect(c.type).toBe('fartlek')
    expect(c.confidence).toBe('medium')
    expect(c.reasons.some((r) => /Tanpa rekaman HR/.test(r))).toBe(true)
  })

  it('0.11.11: dorongan singkat (< 15% waktu) → bukan fartlek, ada alasan', () => {
    const segs: [number, number][] = [[600, 420], ...reps(4, [40, 285], [300, 420]), [600, 420]]
    const c = classifyRun(streamOf({ segments: segs, hr: hrFollows(segs) }), REF)
    expect(c.surges.length).toBeGreaterThanOrEqual(3)
    expect(c.type).toBe('easy')
    expect(c.reasons.some((r) => /% dari waktu lari/.test(r))).toBe(true)
  })

  it('0.11.11: dorongan lama tapi lebih pelan dari tempo → bukan fartlek; tanpa patokan pace tetap fartlek', () => {
    const segs: [number, number][] = [[600, 560], [90, 390], [120, 560], [150, 390], [200, 560], [80, 390], [90, 560], [180, 390], [400, 560]]
    const s = streamOf({ segments: segs, hr: (t) => { let a = 0; for (const [d, p] of segs) { if (t < a + d) return p === 390 && t - a >= 30 ? 160 : 135; a += d } return 135 } })
    const c = classifyRun(s, REF)
    expect(c.surges.length).toBeGreaterThanOrEqual(3)
    expect(['fartlek', 'interval']).not.toContain(c.type)
    expect(c.reasons.some((r) => /belum secepat tempo/.test(r))).toBe(true)
    expect(classifyRun(s, null).type).toBe('fartlek')
  })

  it('progresif: makin cepat tiap bagian', () => {
    const segs: [number, number][] = [420, 400, 380, 360, 345].map((p) => [Math.round(1.6 * p), p])
    const c = classifyRun(streamOf({ segments: segs }), REF)
    expect(c.type).toBe('progression')
  })

  it('tempo dengan pemanasan & pendinginan', () => {
    const c = classifyRun(streamOf({ segments: [[900, 420], [1200, 330], [600, 420]] }), REF)
    expect(c.type).toBe('tempo')
  })

  it('lari-jalan dari cadence (jalan < 128 spm)', () => {
    const segs = reps(8, [240, 420], [60, 660])
    // cadence per kaki: lari 82 (→164), jalan 55 (→110)
    const cad = (sec: number) => (sec % 300 > 240 ? 55 : 82)
    const c = classifyRun(streamOf({ segments: segs, cad }), REF)
    expect(c.type).toBe('run-walk')
    expect(c.walkPct).toBeGreaterThanOrEqual(15)
  })

  it('easy + strides di akhir tetap easy', () => {
    const c = classifyRun(streamOf({ segments: [[2100, 420], ...reps(4, [20, 270], [70, 450])] }), REF)
    expect(c.type).toBe('easy')
    expect(c.strides).toBe(4)
  })

  it('intensitas lari rata dari patokan pace: moderate, tempo, recovery', () => {
    expect(classifyRun(streamOf({ segments: [[2400, 370]] }), REF).type).toBe('moderate')
    expect(classifyRun(streamOf({ segments: [[1800, 345]] }), REF).type).toBe('tempo')
    expect(classifyRun(streamOf({ segments: [[1500, 500]] }), REF).type).toBe('recovery')
  })

  it('terlalu pendek → lainnya', () => {
    expect(classifyRun(streamOf({ segments: [[300, 420]] }), REF).type).toBe('other')
  })

  it('patokan pace: program dulu; tanpa program butuh ≥ 5 lari 12 minggu', () => {
    const now = Date.parse('2026-12-17T00:00:00Z')
    const act = (i: number, pace: number): Activity => ({ id: `a${i}`, source: 'strava', dedupeKey: `k${i}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: now - i * 86_400_000, date: '2026-12-01', distanceKm: 5, movingSec: 5 * pace, elapsedSec: null, elevationGainM: null, avgHr: null, maxHr: null, importedAt: 0 })
    expect(paceReference(null, [1, 2, 3, 4].map((i) => act(i, 600)), now)).toBeNull()
    const p = paceReference(null, [1, 2, 3, 4, 5].map((i) => act(i, 600)), now)!
    expect(p.source).toBe('personal')
    expect(p.easy[0]).toBe(585)
    expect(paceReference({ easy: [1, 2], tempo: [3, 4] }, [], now)!.source).toBe('plan')
    // 0.11.47: program beracuan lari santai (tempo lebih lambat dari lari biasa) → median lari dipakai
    const runs = [1, 2, 3, 4, 5].map((i) => act(i, 600))
    const typical = paceReference(null, runs, now)!.easy[0] + 15
    expect(paceReference({ easy: [typical + 90, typical + 130], tempo: [typical + 40, typical + 50] }, runs, now)!.source).toBe('personal')
    expect(paceReference({ easy: [typical - 20, typical + 20], tempo: [typical - 60, typical - 50] }, runs, now)!.source).toBe('plan')
  })

  it('rencana vs aktual', () => {
    expect(comparePlan({ kind: 'easy', title: 'Easy' }, 'fartlek')).toBe('harder')
    expect(comparePlan({ kind: 'easy', title: 'Easy' }, 'easy')).toBe('match')
    expect(comparePlan({ kind: 'quality', title: 'Interval' }, 'fartlek')).toBe('match')
    expect(comparePlan({ kind: 'quality', title: 'Tempo' }, 'easy')).toBe('easier')
    expect(comparePlan({ kind: 'long', title: 'Long run' }, 'progression')).toBe('harder')
    expect(comparePlan({ kind: 'easy', title: 'Easy' }, 'other')).toBe('different')
  })
})

describe('konfirmasi jenis lari', () => {
  let db: StudioDB
  beforeEach(() => {
    db = new StudioDB(`rt-${newId()}`)
  })
  afterEach(async () => {
    db.close()
    await db.delete()
  })
  it('simpan, ganti, batalkan; ikut backup & tervalidasi', async () => {
    const r = await importActivityFiles(db, [new File([makeGpx()], 'zepp.gpx')])
    expect(r.added).toBe(1)
    const id = (await db.activities.toArray())[0]!.id
    await setRunType(db, id, 'fartlek', 1000)
    expect((await db.activities.get(id))!.runType).toEqual({ type: 'fartlek', confirmedAt: 1000 })
    await setRunType(db, id, 'easy', 2000)
    expect((await db.activities.get(id))!.runType!.type).toBe('easy')
    const b = await buildBackup(db, { landmarks: false })
    expect(b.data.activities![0]!.runType!.type).toBe('easy')
    expect(validActivity(b.data.activities![0])).toBe(true)
    expect(validActivity({ ...b.data.activities![0], runType: { type: 'sprint', confirmedAt: 1 } })).toBe(false)
    await setRunType(db, id, null, 4000)
    expect((await db.activities.get(id))!.runType).toBeUndefined()
  })
})

describe('tren progres', () => {
  const DAY_MS = 86_400_000
  const run = (k: number, o: Opts, type: RunType = 'easy') => {
    const start = new Date(Date.parse('2026-10-01T22:30:00Z') + k * 7 * DAY_MS).toISOString()
    const stream = buildStream(parseGpxPoints(makeGpx({ ...o, start })), { activityId: `r${k}`, fileName: 'r.gpx', importedAt: 0 })!
    const activity = { id: `r${k}`, date: start.slice(0, 10), name: `Lari ${k}` } as Activity
    return { activity, stream, type }
  }

  it('pace di HR yang sama makin cepat → lebih baik; fartlek tidak ikut', () => {
    const pairs = [0, 1, 2, 3, 4, 5, 6].map((k) => run(k, { segments: [[2400, 420 - 6 * k]], hr: () => 135 }))
    pairs.push(run(7, { segments: [[2400, 300]], hr: () => 135 }, 'fartlek'))
    const runs = progressRuns(pairs)
    expect(bandOptions(runs, 'hr')[0]).toEqual([130, 140])
    const pts = paceAtHr(runs, [130, 140])
    expect(pts).toHaveLength(7)
    expect(pts[0]!.value).toBeCloseTo(420, -1)
    expect(pts[0]!.minutes).toBeGreaterThan(30) // 5 menit pertama tidak dihitung
    const t = trendOf(pts, true, { label: 'dtk/km' })
    expect(t.direction).toBe('better')
    expect(t.changePct!).toBeLessThan(-5)
  })

  it('HR di pace yang sama makin rendah → lebih baik; cadence deskriptif', () => {
    const runs = progressRuns([0, 1, 2, 3, 4, 5].map((k) => run(k, { segments: [[2400, 420]], hr: () => 150 - 3 * k })))
    expect(bandOptions(runs, 'pace')[0]![0]).toBeLessThanOrEqual(420)
    const hr = hrAtPace(runs, [405, 435])
    expect(hr.map((p) => p.value)).toEqual([150, 147, 144, 141, 138, 135])
    expect(trendOf(hr, true, { label: 'bpm', absolute: true })).toMatchObject({ direction: 'better', changePct: -9 })
    const cad = cadAtPace(runs, [405, 435])
    expect(cad.every((p) => p.value === 176)).toBe(true)
    expect(trendOf(cad, null, { label: 'spm', absolute: true }).direction).toBe('flat')
  })

  it('kurang data → tanpa arah; decoupling & rekor segmen', () => {
    const runs = progressRuns([0, 1, 2].map((k) => run(k, { segments: [[2400, 400 - 10 * k]], hr: (s) => 140 + Math.floor(s / 200) })))
    expect(trendOf(paceAtHr(runs, [140, 160]), true, { label: 'dtk/km' }).direction).toBeNull()
    const dec = decouplingSeries(runs)
    expect(dec).toHaveLength(3)
    expect(dec[0]!.value).toBeGreaterThan(0)
    const best = bestSeries(runs, 1000)
    expect(recordsOf(best).map((p) => p.activityId)).toEqual(['r0', 'r1', 'r2'])
  })
})

describe('bandingkan 2 lari', () => {
  const side = (id: string, start: string, o: Opts, type: RunType = 'easy') => ({
    activity: { id, date: start.slice(0, 10), startTime: Date.parse(start), name: id, distanceKm: null } as Activity,
    stream: buildStream(parseGpxPoints(makeGpx({ ...o, start })), { activityId: id, fileName: 'x.gpx', importedAt: 0 })!,
    type,
  })

  it('A = lebih lama; pace di HR sama & HR di pace sama; split & grafik sejajar', () => {
    const old = side('lama', '2026-10-01T22:30:00Z', { segments: [[2400, 440]], hr: () => 140 })
    const neu = side('baru', '2026-12-01T22:30:00Z', { segments: [[2400, 400]], hr: () => 140 })
    const c = compareRuns(neu, old)
    expect(c.a.activity.id).toBe('lama')
    expect(c.sameHr!.band).toEqual([135, 145])
    expect(c.sameHr!.paceA).toBeCloseTo(440, -1)
    expect(c.sameHr!.paceB).toBeCloseTo(400, -1)
    expect(c.samePace).toBeNull() // pace tidak tumpang tindih ≥ 5 menit
    expect(c.splits[0]!.paceA! - c.splits[0]!.paceB!).toBeCloseTo(40, -1)
    expect(c.overlay[0]).toMatchObject({ km: 0.3 }) // jarak > 5 km → potongan 250 m
    expect(c.overlay.some((p) => p.cadA === 176 && p.cadB === 176)).toBe(true)
    expect(c.caveats).toHaveLength(1) // hanya catatan umum
  })

  it('jenis & jarak berbeda → catatan kurang setara; tanpa perbandingan di HR sama', () => {
    const c = compareRuns(
      side('easy', '2026-10-01T22:30:00Z', { segments: [[3600, 420]] }),
      side('fart', '2026-10-05T22:30:00Z', { segments: [[1200, 420], [60, 285], [120, 450], [60, 285], [120, 450], [60, 285], [600, 420]] }, 'fartlek'),
    )
    expect(c.sameHr).toBeNull()
    expect(c.caveats.join(' ')).toMatch(/Jenis lari berbeda \(Easy run vs Fartlek\)/)
    expect(c.caveats.join(' ')).toMatch(/Jarak berbeda/)
  })
})
