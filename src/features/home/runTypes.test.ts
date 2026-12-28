import { describe, expect, it } from 'vitest'
import type { Activity } from '../../modules/storage/types'
import { buildStream, parseGpxPoints } from '../../modules/streams'
import { plainRunTypes, runTypeOf, runTypeRef, runTypes } from './runTypes'

/** GPX sintetis pace rata: lurus ke utara, 1 titik/detik. */
function flatStream(id: string, sec: number, pace: number) {
  const start = Date.parse('2026-12-20T22:30:00Z')
  const pts: string[] = []
  for (let t = 0, lat = -6.2; t <= sec; t++, lat += 1000 / pace / 111_195)
    pts.push(`<trkpt lat="${lat.toFixed(7)}" lon="106.8"><ele>20</ele><time>${new Date(start + t * 1000).toISOString()}</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>150</gpxtpx:hr><gpxtpx:cad>88</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions></trkpt>`)
  const gpx = `<?xml version="1.0"?><gpx version="1.1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><trkseg>${pts.join('')}</trkseg></trk></gpx>`
  return buildStream(parseGpxPoints(gpx), { activityId: id, fileName: `${id}.gpx`, importedAt: 0 })!
}
const NOW = Date.parse('2026-12-28T00:00:00Z')
const run = (id: string, km: number, sec: number, extra: Partial<Activity> = {}) =>
  ({ id, sport: 'run', date: '2026-12-20', startTime: NOW - 8 * 86_400_000, distanceKm: km, movingSec: sec, ...extra }) as Activity
const plan = { plan: { start: { ref: { distanceKm: 10, timeSec: 3000, date: '2026-12-01' } } } }

describe('0.11.6: satu logika jenis lari', () => {
  const tempoStream = flatStream('t', 1800, 300)
  const tempo = run('t', 6, 1800)

  it('tempo rata dibaca tempo dengan acuan program — tanpa acuan (cara lama Progres) terbaca easy', () => {
    expect(runTypeOf(tempo, tempoStream, runTypeRef(plan, [tempo], NOW))).toBe('tempo')
    expect(runTypeOf(tempo, tempoStream, null)).toBe('easy')
  })

  it('konfirmasi pengguna menang; tanpa rekaman → null', () => {
    const confirmed = { ...tempo, runType: { type: 'long' as const, confirmedAt: 1 } }
    expect(runTypeOf(confirmed, tempoStream, null)).toBe('long')
    expect(runTypeOf(tempo, undefined, null)).toBeNull()
  })

  it('runTypes dan plainRunTypes memberi jenis yang sama', () => {
    const full = runTypes([tempo], [tempoStream], plan, NOW).types
    expect(full.get('t')).toEqual({ type: 'tempo', source: 'suggested' })
    expect(plainRunTypes([tempo], [tempoStream], plan, NOW)).toEqual(new Map([['t', 'tempo']]))
  })

  it('rentang sebagian (Rekap) tetap memakai median pace semua lari sebagai acuan', () => {
    const others = [1, 2, 3, 4, 5].map((i) => run(`e${i}`, 6, 6 * 390))
    expect(runTypes([tempo], [tempoStream], null, NOW, [tempo, ...others]).types.get('t')?.type).toBe('tempo')
    expect(runTypes([tempo], [tempoStream], null, NOW).types.get('t')?.type).toBe('easy')
  })
})
