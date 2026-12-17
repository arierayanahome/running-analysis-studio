/**
 * Fixture GPX SINTETIS untuk uji rekaman detail (Phase 7 tahap 4). Bukan data pribadi.
 * Jalankan: node scripts/make-gpx-fixtures.mjs  → tests/fixtures/gpx/
 */
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'tests/fixtures/gpx'
mkdirSync(OUT, { recursive: true })
const M_PER_DEG = 111_195

function gpx({ name, start, segments, sample = 2, stopAt = null, stopSec = 0, hr = (s) => 140 + Math.floor(s / 120), cad = 86 }) {
  const t0 = Date.parse(start)
  const pts = []
  let lat = -6.25
  let sec = 0
  let elapsed = 0
  const push = () => {
    const ele = 25 + 12 * Math.sin(sec / 400)
    const ext = `<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${hr(sec)}</gpxtpx:hr><gpxtpx:cad>${cad}</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions>`
    pts.push(`<trkpt lat="${lat.toFixed(7)}" lon="106.75"><ele>${ele.toFixed(1)}</ele><time>${new Date(t0 + elapsed * 1000).toISOString().replace('.000', '')}</time>${ext}</trkpt>`)
  }
  push()
  for (const [dur, pace] of segments)
    for (let i = 0; i < dur; i += sample) {
      sec += sample
      elapsed += sample
      lat += (1000 / pace / M_PER_DEG) * sample
      push()
      if (stopAt !== null && sec === stopAt) elapsed += stopSec
    }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Zepp (sintetis)" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><name>${name}</name><type>running</type><trkseg>${pts.join('')}</trkseg></trk></gpx>\n`
}

// 10 km: 5 km @6:00 + 5 km @5:30, berhenti 60 dtk di menit 20, HR naik perlahan.
writeFileSync(`${OUT}/zepp-long-run.gpx`, gpx({ name: 'Long run Zepp', start: '2026-12-13T22:00:00Z', segments: [[1800, 360], [1650, 330]], stopAt: 1200, stopSec: 60 }))
// 5 km santai rata
writeFileSync(`${OUT}/zepp-easy-run.gpx`, gpx({ name: 'Easy run Zepp', start: '2026-12-10T22:00:00Z', segments: [[2100, 420]], hr: () => 138 }))
console.log('fixtures →', OUT)
