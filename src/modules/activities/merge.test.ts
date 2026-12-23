import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, StudioDB } from '../storage/db'
import type { Activity, ActivityStream } from '../storage/types'
import { analyzeStream } from '../streams/analyze'
import { buildMerged, checkMerge, hardestType, mergeOffer, mergePreview, mergeRuns, partStream, saveActivities, unmergeRun } from '.'

const T0 = Date.UTC(2026, 11, 19, 23, 0, 0) // 06:00 WIB 20 Des

function act(id: string, startMin: number, km: number, sec: number, extra: Partial<Activity> = {}): Activity {
  return {
    id,
    source: 'gpx',
    dedupeKey: `gpx:${id}`,
    name: `Lari ${id}`,
    sport: 'run',
    sportRaw: 'Run',
    startTime: T0 + startMin * 60_000,
    date: '2026-12-20',
    distanceKm: km,
    movingSec: sec,
    elapsedSec: sec,
    elevationGainM: 10,
    avgHr: 150,
    maxHr: 165,
    importedAt: 1,
    ...extra,
  }
}

/** rekaman sintetis: titik tiap 5 dtk, pace tetap */
function stream(a: Activity, paceSec: number, hr: number): ActivityStream {
  const n = Math.round(a.movingSec! / 5) + 1
  const v = 1000 / paceSec
  return {
    activityId: a.id,
    version: 1,
    source: 'gpx',
    fileName: `${a.id}.gpx`,
    startTime: a.startTime,
    t: Array.from({ length: n }, (_, i) => i * 5),
    d: Array.from({ length: n }, (_, i) => Math.round(i * 5 * v * 10) / 10),
    moving: Array.from({ length: n }, (_, i) => i > 0),
    ele: null,
    hr: Array.from({ length: n }, () => hr),
    cad: Array.from({ length: n }, () => 172),
    quality: { points: n, medianSampleSec: 5, gaps: 0, jumps: 0, cadDoubled: false },
    importedAt: 1,
  }
}

// tempo 5 km (25 mnt), istirahat 10 mnt, interval 5 km (lebih cepat: 4:30/km)
const A = act('a', 0, 5, 1500, { runType: { type: 'tempo', confirmedAt: 1 } })
const B = act('b', 35, 5, 1350, { runType: { type: 'interval', confirmedAt: 1 }, avgHr: 160, maxHr: 178 })
const SA = stream(A, 300, 150)
const SB = stream(B, 270, 160)

describe('syarat gabung', () => {
  it('lolos untuk 2 lari hari yang sama, jeda 10 menit', () => {
    const c = checkMerge([B, A], () => true)
    expect(c.ok).toBe(true)
    if (c.ok) {
      expect(c.runs.map((a) => a.id)).toEqual(['a', 'b'])
      expect(c.gapsSec).toEqual([600])
      expect(c.longGap).toBe(false)
    }
  })
  it('menolak hari beda, tumpang-tindih, jeda > 3 jam, rekaman sebagian, gabungan bersarang', () => {
    expect(checkMerge([A], () => true).ok).toBe(false)
    expect(checkMerge([A, { ...B, date: '2026-12-21' }], () => true).ok).toBe(false)
    expect(checkMerge([A, act('c', 10, 3, 900)], () => true).ok).toBe(false)
    expect(checkMerge([A, act('c', 25 + 181, 3, 900)], () => true).ok).toBe(false)
    expect(checkMerge([A, B], (id) => id === 'a').ok).toBe(false)
    expect(checkMerge([A, { ...B, merged: { parts: [], gapsSec: [], mergedAt: 1 } }], () => true).ok).toBe(false)
  })
  it('jeda > 1 jam boleh, ditandai longGap; tawaran per tanggal', () => {
    const c = checkMerge([A, act('c', 25 + 90, 3, 900)], () => false)
    expect(c.ok && c.longGap).toBe(true)
    expect(mergeOffer([A, B], '2026-12-20', () => true)?.runs.length).toBe(2)
    expect(mergeOffer([A], '2026-12-20', () => true)).toBeNull()
  })
  it('jenis sesi = bagian terberat', () => {
    expect(hardestType(['easy', 'tempo', 'interval'])).toBe('interval')
    expect(hardestType([null, 'long'])).toBe('long')
    expect(hardestType([null])).toBeNull()
  })
})

describe('bangun gabungan', () => {
  it('ringkasan: jarak & waktu bergerak dijumlah, jeda tidak masuk, HR berbobot waktu', () => {
    const p = mergePreview([A, B], [600])
    expect(p.km).toBe(10)
    expect(p.movingSec).toBe(2850)
    expect(p.gapSec).toBe(600)
    expect(p.paceSec).toBe(285)
    expect(p.avgHr).toBe(155) // (150·1500 + 160·1350) / 2850 = 154,7
  })
  it('rekaman disambung: jeda bukan waktu bergerak, segmen tercepat tidak melewati jeda', () => {
    const { activity, stream: s } = buildMerged([A, B], [SA, SB], [600], 99)
    expect(activity.id).toBe('a')
    expect(activity.runType?.type).toBe('interval')
    expect(activity.maxHr).toBe(178)
    expect(activity.merged?.parts.map((p) => p.activity.id)).toEqual(['a', 'b'])
    expect(s).not.toBeNull()
    const an = analyzeStream(s!)
    expect(an.movingSec).toBeGreaterThanOrEqual(2848)
    expect(an.movingSec).toBeLessThanOrEqual(2852)
    expect(an.elapsedSec).toBe(1500 + 600 + 1350)
    expect(s!.breaks).toHaveLength(1)
    // 5 km tercepat = bagian interval saja (4:30/km), bukan potongan lintas jeda
    const b5 = an.best.find((b) => b.distM === 5000)
    expect(b5?.paceSec).toBe(270)
    // 10 km tidak ada: setiap jendela 10 km melewati jeda
    expect(an.best.find((b) => b.distM === 10000)).toBeUndefined()
  })
  it('jenis bagian dari pilihan pengguna menang atas yang tersimpan', () => {
    const { activity } = buildMerged([A, B], [null, null], [600], 99, ['easy', 'tempo'])
    expect(activity.runType?.type).toBe('tempo')
    expect(activity.merged?.parts.map((p) => p.activity.runType?.type)).toEqual(['easy', 'tempo'])
  })
  it('rekaman bagian bisa dikembalikan persis', () => {
    const { activity, stream: s } = buildMerged([A, B], [SA, SB], [600], 99)
    const [pa, pb] = activity.merged!.parts
    const ra = partStream(s!, pa!)
    const rb = partStream(s!, pb!)
    expect(ra).toEqual(SA)
    expect(rb).toEqual(SB)
  })
})

describe('simpan, pisah, import ulang', () => {
  let db: StudioDB
  beforeEach(async () => {
    db = new StudioDB(`m-${newId()}`)
    await db.open()
  })
  afterEach(async () => {
    db.close()
    await db.delete()
  })

  it('gabung → 1 lari + 1 rekaman; catatan rasa ikut; pisah → kembali seperti semula', async () => {
    await db.activities.bulkAdd([A, B])
    await db.activityStreams.bulkAdd([SA, SB])
    await db.performanceJournal.add({ id: 'j1', sessionId: null, date: '2026-12-20', distance: null, averagePace: null, averageHeartRate: null, maxHeartRate: null, cadence: null, rpe: 8, bodyCondition: '', notes: '', activityId: 'b' })
    const id = await mergeRuns(db, ['b', 'a'], [], 50)
    expect(id).toBe('a')
    expect(await db.activities.count()).toBe(1)
    expect(await db.activityStreams.count()).toBe(1)
    expect((await db.activities.get('a'))?.distanceKm).toBe(10)
    expect((await db.performanceJournal.get('j1'))?.activityId).toBe('a')

    const ids = await unmergeRun(db, 'a')
    expect(ids).toEqual(['a', 'b'])
    expect(await db.activities.get('a')).toEqual(A)
    expect(await db.activities.get('b')).toEqual(B)
    expect(await db.activityStreams.get('a')).toEqual(SA)
    expect(await db.activityStreams.get('b')).toEqual(SB)
    expect((await db.performanceJournal.get('j1'))?.activityId).toBe('b')
  })
  it('menolak gabung yang tidak memenuhi syarat', async () => {
    await db.activities.bulkAdd([A, B])
    await db.activityStreams.add(SA)
    await expect(mergeRuns(db, ['a', 'b'])).rejects.toThrow(/sebagian/)
    expect(await db.activities.count()).toBe(2)
  })
  it('import ulang lari asli tidak memunculkannya lagi & tidak menimpa rekaman gabungan', async () => {
    await db.activities.bulkAdd([A, B])
    await db.activityStreams.bulkAdd([SA, SB])
    await mergeRuns(db, ['a', 'b'])
    const strip = (a: Activity) => {
      const { id: _i, importedAt: _t, runType: _r, ...rest } = a
      void _i
      void _t
      void _r
      return rest
    }
    const r = await saveActivities(db, [strip(B), { ...strip(A), dedupeKey: 'strava:1' }], 60, [{ dedupeKey: 'gpx:b', stream: SB }])
    expect(r.added).toBe(0)
    expect(r.duplicates).toBe(2)
    expect(r.streamsAdded).toBe(0)
    expect(await db.activities.count()).toBe(1)
  })
})

describe('nama tampilan gabungan', () => {
  it('jenis tiap bagian dirangkai', async () => {
    const { runDisplayName } = await import('.')
    const { activity } = buildMerged([{ ...A, name: 'Lari 2026-12-20' }, B], [null, null], [600], 99)
    expect(runDisplayName(activity)).toBe('Tempo + Interval pagi · 10 km')
  })
})
