import { bubbleLabel, bubbleScale, CAT_COLOR, type RunCat, type TrainingMap } from './map'

/** Gambar share Peta latihan: 4:5 (1080×1350), dibuat di perangkat. Tanpa nama, rute, GPS, HR atau data kesehatan. */
export const MAP_SHARE_W = 1080
export const MAP_SHARE_H = 1350

const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const C = { bgTop: '#1b263a', bgBottom: '#0c111a', ink: '#f2f5f9', sub: '#b6c0ce', dim: '#7f8a99', dot: '#3a4452', run: '#f5c044', runInk: '#0d1117', race: CAT_COLOR.race, raceInk: '#ffffff' }
/** Ikon api lomba (viewBox 24). */
const FLAME = 'M12 2c1 3.5-1.5 5.5-1.5 8 0 1.4 1 2.5 2.3 2.5 1.6 0 2.4-1.4 2-3.4 2.3 1.6 3.7 4 3.7 6.6A6.5 6.5 0 0 1 12 22a6.5 6.5 0 0 1-6.5-6.3C5.5 10.5 10 8 12 2z'
function flame(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.save()
  ctx.translate(x - size / 2, y - size / 2)
  ctx.scale(size / 24, size / 24)
  ctx.fillStyle = color
  ctx.fill(new Path2D(FLAME))
  ctx.restore()
}

export interface MapDrawOpts {
  title: string
  subtitle?: string
  /** baris kaki kiri, mis. "Menuju BTN 5K · 17 Jan 2027"; null = kosong */
  footer: string | null
  font: string
}

const kmText = (v: number) => `${Math.round(v)} km`

/** Pecah judul jadi ≤ 2 baris agar muat lebar. */
export function titleLines(ctx: CanvasRenderingContext2D, title: string, maxW: number): string[] {
  if (ctx.measureText(title).width <= maxW) return [title]
  const i = title.indexOf(', ')
  if (i > 0) return [title.slice(0, i + 1), title.slice(i + 2)]
  const words = title.split(' ')
  const half = Math.ceil(words.length / 2)
  return [words.slice(0, half).join(' '), words.slice(half).join(' ')]
}

export function drawTrainingMap(ctx: CanvasRenderingContext2D, m: TrainingMap, o: MapDrawOpts): void {
  const W = MAP_SHARE_W
  const H = MAP_SHARE_H
  const P = 80
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, C.bgTop)
  g.addColorStop(1, C.bgBottom)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  // judul
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillStyle = C.ink
  ctx.font = `italic 800 84px ${o.font}`
  const lines = titleLines(ctx, o.title, W - 2 * P)
  let y = P + 70
  for (const l of lines) {
    ctx.fillText(l, P, y)
    y += 92
  }
  y -= 40
  ctx.fillStyle = C.sub
  ctx.font = `400 32px ${o.font}`
  ctx.fillText(o.subtitle ?? 'Warna = jenis lari · makin besar, makin jauh.', P, y)

  // grid
  const top = y + 64
  const bottom = H - P - 100
  const weekCol = 64
  const kmCol = 170
  const colW = (W - 2 * P - weekCol - kmCol) / 7
  const head = 40
  const rows = m.weeks.length
  const pitch = (bottom - top - head) / rows
  const maxD = Math.min(pitch * 0.92, colW * 0.92)
  const cx = (d: number) => P + weekCol + colW * d + colW / 2
  ctx.fillStyle = C.dim
  ctx.font = `500 28px ${o.font}`
  ctx.textAlign = 'center'
  DAYS.forEach((d, i) => ctx.fillText(d, cx(i), top + 24))

  m.weeks.forEach((w, r) => {
    const cy = top + head + pitch * r + pitch / 2
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = C.dim
    ctx.font = `500 28px ${o.font}`
    ctx.fillText(String(r + 1), P, cy)
    w.days.forEach((d, i) => {
      const x = cx(i)
      const race = d.race || (d.cat === 'race' && d.km !== null)
      if (race) {
        const future = d.km === null && d.future
        ctx.beginPath()
        ctx.arc(x, cy, maxD / 2 - (future ? 2 : 0), 0, Math.PI * 2)
        if (future) {
          ctx.strokeStyle = C.race
          ctx.lineWidth = 4
          ctx.stroke()
        } else {
          ctx.fillStyle = C.race
          ctx.fill()
        }
        flame(ctx, x, cy, maxD * 0.55, future ? C.race : C.raceInk)
        return
      }
      const kind = d.km !== null ? 'run' : d.planKm !== null ? 'plan' : d.missedKm !== null ? 'missed' : null
      if (kind === null) {
        ctx.fillStyle = C.dot
        ctx.beginPath()
        ctx.arc(x, cy, 4, 0, Math.PI * 2)
        ctx.fill()
        return
      }
      const km = (kind === 'run' ? d.km : kind === 'plan' ? d.planKm : d.missedKm)!
      const color = kind === 'run' ? CAT_COLOR[d.cat ?? 'unknown'] : kind === 'plan' ? CAT_COLOR[d.planCat ?? 'other'] : CAT_COLOR.unknown
      const rad = (maxD * bubbleScale(km)) / 2
      ctx.beginPath()
      ctx.arc(x, cy, kind === 'run' ? rad : rad - 2, 0, Math.PI * 2)
      if (kind === 'run') {
        ctx.fillStyle = color
        ctx.fill()
      } else {
        ctx.strokeStyle = color
        ctx.lineWidth = 4
        if (kind === 'missed') ctx.setLineDash([8, 7])
        ctx.stroke()
        ctx.setLineDash([])
      }
      const lab = bubbleLabel(km)
      if (lab) {
        ctx.fillStyle = kind === 'run' ? C.runInk : color
        ctx.font = `800 ${Math.round(maxD * 0.34)}px ${o.font}`
        ctx.textAlign = 'center'
        ctx.fillText(lab, x, cy + 1)
      } else if (kind === 'run' && d.cat === 'quality') {
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(x, cy, 5, 0, Math.PI * 2)
        ctx.fill()
      }
    })
    ctx.textAlign = 'right'
    ctx.fillStyle = C.ink
    ctx.font = `700 38px ${o.font}`
    const plain = w.days.filter((d) => !d.race)
    const done = plain.reduce((s, d) => s + (d.km ?? 0), 0)
    const label = w.race && done === 0 ? 'lomba' : w.planKm > 0 && done === 0 ? kmText(w.planKm) : done === 0 && w.days.every((d) => d.future) ? '—' : kmText(done)
    if (w.planKm > 0 && done === 0 && !w.race) ctx.fillStyle = C.run
    ctx.fillText(label, W - P, cy)
  })

  // legenda warna (15F)
  const items: [RunCat, string][] = [['easy', 'easy'], ['other', 'long/lainnya'], ['quality', 'tempo/interval'], ['unknown', 'belum diketahui'], ['race', 'lomba']]
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.font = `500 26px ${o.font}`
  let lx = P
  const ly = H - P - 44
  for (const [cat, text] of items) {
    if (cat === 'race') flame(ctx, lx + 11, ly, 26, C.race)
    else {
      ctx.fillStyle = CAT_COLOR[cat]
      ctx.beginPath()
      ctx.arc(lx + 11, ly, 11, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = C.sub
    ctx.fillText(text, lx + 30, ly)
    lx += 30 + ctx.measureText(text).width + 30
  }

  // kaki
  ctx.textBaseline = 'alphabetic'
  ctx.font = `400 24px ${o.font}`
  ctx.fillStyle = C.dim
  if (o.footer) {
    ctx.textAlign = 'left'
    ctx.fillText(o.footer, P, H - P + 20)
  }
  ctx.textAlign = 'right'
  ctx.fillText('Running Analysis Studio', W - P, H - P + 20)
}

export const mapFileName = (m: TrainingMap) => `peta-latihan-${m.from}-${m.to}.png`
