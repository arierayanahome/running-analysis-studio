/** 13B — gambar rapor bulanan (PNG, dibuat di perangkat). Tanpa nama, rute, GPS, atau catatan. */
import type { Rapor } from './rapor'
import { confidenceText, raporDay, raporSections, type RaporSection } from './rows'

export const RAPOR_W = 1080
export const RAPOR_MIN_H = 1350
const PAD = 64
const GAP = 32
const COL_W = (RAPOR_W - PAD * 2 - GAP) / 2
const HEAD_H = 330
const FOOT_H = 90
const TITLE_H = 56
const SECTION_GAP = 28
const ROW_H = 78
const NOTE_H = 32

const BG = '#0a0d12'
const CARD = '#151a21'
const INK = '#ffffff'
const SOFT = '#a9b0bb'
const VOLT = '#d7ff3a'

export interface RaporDrawOpts {
  health: boolean
  font: string
}

const noteOf = (r: RaporSection['rows'][number]) => [r.note, r.confidence ? confidenceText(r.confidence) : null].filter(Boolean).join(' · ')
const sectionH = (s: RaporSection) => TITLE_H + s.rows.reduce((h, r) => h + ROW_H + (noteOf(r) ? NOTE_H : 0), 0) + 24

/** Bagi bagian ke 2 kolom berurutan, kolom kiri diisi sampai kira-kira separuh tinggi. */
export function raporColumns(sections: readonly RaporSection[]): [RaporSection[], RaporSection[]] {
  const total = sections.reduce((h, s) => h + sectionH(s) + SECTION_GAP, 0)
  const left: RaporSection[] = []
  let h = 0
  let i = 0
  for (; i < sections.length; i++) {
    const next = sectionH(sections[i]!) + SECTION_GAP
    if (left.length && h + next / 2 > total / 2) break
    left.push(sections[i]!)
    h += next
  }
  return [left, sections.slice(i)]
}

const colH = (col: readonly RaporSection[]) => col.reduce((h, s) => h + sectionH(s) + SECTION_GAP, 0)

export function raporHeight(r: Rapor, o: Pick<RaporDrawOpts, 'health'>): number {
  const [a, b] = raporColumns(raporSections(r, { health: o.health, forImage: true }))
  return Math.max(RAPOR_MIN_H, HEAD_H + Math.max(colH(a), colH(b)) + FOOT_H)
}

export const raporFileName = (r: Rapor) => `rapor-lari-${r.ym}.png`

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Kanvas harus berukuran RAPOR_W × raporHeight(). */
export function drawRapor(ctx: CanvasRenderingContext2D, r: Rapor, o: RaporDrawOpts): void {
  const H = raporHeight(r, o)
  const f = (px: number, weight = 400) => `${weight} ${px}px ${o.font}`
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, RAPOR_W, H)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  // kepala: label, bulan, angka utama
  ctx.fillStyle = VOLT
  ctx.font = f(28, 700)
  ctx.fillText('RAPOR BULANAN', PAD, PAD + 28)
  ctx.fillStyle = INK
  ctx.font = f(64, 700)
  ctx.fillText(r.label, PAD, PAD + 104)
  if (r.partial) {
    const w = ctx.measureText(r.label).width
    ctx.fillStyle = SOFT
    ctx.font = f(30)
    ctx.fillText(`s.d. ${raporDay(r.until)}`, PAD + w + 20, PAD + 104)
  }
  ctx.fillStyle = INK
  ctx.font = f(120, 800)
  const kmText = r.run.count ? r.run.km.toLocaleString('id-ID', { maximumFractionDigits: 1 }) : '0'
  ctx.fillText(kmText, PAD, PAD + 236)
  const kw = ctx.measureText(kmText).width
  ctx.fillStyle = VOLT
  ctx.font = f(44, 700)
  ctx.fillText('km', PAD + kw + 16, PAD + 236)
  ctx.fillStyle = SOFT
  ctx.font = f(30)
  ctx.textAlign = 'right'
  ctx.fillText(`${r.run.count} lari`, RAPOR_W - PAD, PAD + 236)
  ctx.textAlign = 'left'

  // dua kolom bagian
  const cols = raporColumns(raporSections(r, { health: o.health, forImage: true }))
  cols.forEach((col, ci) => {
    const x = PAD + ci * (COL_W + GAP)
    let y = HEAD_H
    for (const s of col) {
      const h = sectionH(s)
      ctx.fillStyle = CARD
      roundRect(ctx, x, y, COL_W, h, 24)
      ctx.fill()
      ctx.fillStyle = VOLT
      ctx.font = f(26, 700)
      ctx.fillText(s.title.toUpperCase(), x + 28, y + 44)
      let ry = y + TITLE_H
      for (const row of s.rows) {
        ctx.fillStyle = SOFT
        ctx.font = f(24)
        ctx.fillText(fit(ctx, row.label, COL_W - 56), x + 28, ry + 30)
        ctx.fillStyle = INK
        ctx.font = f(36, 700)
        ctx.fillText(fit(ctx, row.value, COL_W - 56), x + 28, ry + 70)
        ry += ROW_H
        const note = noteOf(row)
        if (note) {
          ctx.fillStyle = SOFT
          ctx.font = f(22)
          ctx.fillText(fit(ctx, note, COL_W - 56), x + 28, ry + 22)
          ry += NOTE_H
        }
      }
      y += h + SECTION_GAP
    }
  })

  // kaki
  ctx.fillStyle = SOFT
  ctx.font = f(24)
  ctx.fillText('Running Analysis Studio · tanpa skor total', PAD, H - PAD + 10)
}
