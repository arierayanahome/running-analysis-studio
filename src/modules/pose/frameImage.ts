/**
 * 0.11.15: simpan frame video + overlay sebagai PNG (dibuat di HP, tidak diunggah).
 * Resolusi asli video, dibatasi lebar 1080 px; teks keterangan opsional di bawah gambar.
 */
import type { IcNav } from './guides'
import { SIDE_NAME, paintOverlay, type SkeletonOverlay } from './guides'
import type { Metric } from '../biomechanics/types'

export const FRAME_MAX_W = 1080

export function exportSize(vw: number, vh: number, max = FRAME_MAX_W): { w: number; h: number } {
  const k = vw > max ? max / vw : 1
  return { w: Math.max(1, Math.round(vw * k)), h: Math.max(1, Math.round(vh * k)) }
}

export const frameFileName = (date: string, t: number) => `lari-${date}-${t.toFixed(2).replace('.', '-')}s.png`

const SHORT: Record<string, string> = {
  'trunk-lean': 'Condong',
  'foot-position-ic': 'Posisi kaki',
  cadence: 'Cadence',
  'knee-flexion-stance': 'Lutut stance',
  'lateral-lean': 'Condong samping',
  'pelvic-drop': 'Panggul turun',
}
const ORDER: Record<'side' | 'frontal', string[]> = {
  side: ['trunk-lean', 'foot-position-ic', 'cadence'],
  frontal: ['lateral-lean', 'pelvic-drop', 'cadence'],
}
const sep = (unit: string) => (unit === '°' || unit.startsWith('%') ? '' : ' ')
const fmt = (v: number, unit: string) =>
  v.toLocaleString('id-ID', { maximumFractionDigits: unit === '%' ? 1 : 0, minimumFractionDigits: unit === '%' ? 1 : 0 }) + (unit === '°' ? '°' : '')
const ok = (m: Metric | undefined): m is Metric => !!m && m.value !== null && (m.confidence === 'high' || m.confidence === 'medium')

/** Angka sesi (keyakinan Tinggi/Sedang saja) untuk keterangan gambar. */
export function metricLine(metrics: readonly Metric[], view: 'side' | 'frontal' | 'unknown'): string | null {
  if (view === 'unknown') return null
  const out: string[] = []
  for (const k of ORDER[view]) {
    const single = metrics.find((m) => m.key === k)
    if (ok(single)) {
      out.push(`${SHORT[k]} ${fmt(single.value!, single.unit)}${single.unit === '°' ? '' : sep(single.unit) + single.unit}`)
      continue
    }
    const l = metrics.find((m) => m.key === `${k}-left`)
    const r = metrics.find((m) => m.key === `${k}-right`)
    if (ok(l) || ok(r)) {
      const u = (l ?? r)!.unit
      const v = (m: Metric | undefined) => (ok(m) ? fmt(m.value!, u) : '–')
      out.push(`${SHORT[k]} ${v(l)} / ${v(r)}${u === '°' ? '' : sep(u) + u} (kiri / kanan)`)
    }
  }
  return out.length ? out.join(' · ') : null
}

export interface CaptionInfo {
  t: number
  ic: IcNav['current']
  view: 'side' | 'frontal' | 'unknown'
  metrics: string | null
  /** tanggal sesi (YYYY-MM-DD) */
  date: string
  fileName: string | null
}

const VIEW_NAME = { side: 'tampak samping', frontal: 'tampak depan/belakang', unknown: null } as const

export function captionLines(c: CaptionInfo): string[] {
  const head = [c.ic ? `IC ${c.ic.n} · kaki ${SIDE_NAME[c.ic.side]}` : null, `${c.t.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`, VIEW_NAME[c.view]]
  const d = new Date(`${c.date}T12:00:00`)
  const date = Number.isNaN(d.getTime()) ? c.date : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
  return [head.filter(Boolean).join(' · '), c.metrics, ['Running Analysis Studio', date, c.fileName].filter(Boolean).join(' · ')].filter((x): x is string => !!x)
}

/** Pecah baris keterangan agar muat lebar (potong di " · ", lalu di spasi). */
export function wrapLines(lines: readonly string[], fits: (s: string) => boolean): { text: string; k: number }[] {
  const out: { text: string; k: number }[] = []
  lines.forEach((line, k) => {
    const words = line.split(/(?<= · )|(?<= )/)
    let cur = ''
    for (const w of words) {
      if (cur && !fits(cur + w)) {
        out.push({ text: cur.replace(/ · $/, '').trimEnd(), k })
        cur = w.trimStart()
      } else cur += w
    }
    if (cur) out.push({ text: cur.trimEnd(), k })
  })
  return out
}

/** Tinggi pita keterangan untuk lebar w. */
export const captionHeight = (w: number, lines: number) => (lines ? Math.round(w * (0.03 + 0.045 * lines)) : 0)

/** Gambar frame + overlay (+ keterangan) ke canvas; ukuran canvas diatur di sini. */
export function drawFrameImage(
  c: HTMLCanvasElement,
  src: CanvasImageSource,
  size: { w: number; h: number },
  overlay: SkeletonOverlay | null,
  t: number,
  lines: readonly string[],
): void {
  const { w, h } = size
  const fs = Math.round(w * 0.028)
  const font = (k: number) => `${k === 0 ? 700 : 500} ${fs}px system-ui, sans-serif`
  c.width = w
  let ctx = c.getContext('2d')
  if (!ctx) return
  const c2 = ctx
  const rows = wrapLines(lines, (s) => {
    c2.font = font(1)
    return c2.measureText(s).width <= w - fs * 2
  })
  const band = captionHeight(w, rows.length)
  c.height = h + band
  ctx = c.getContext('2d')!
  ctx.fillStyle = '#05070a'
  ctx.fillRect(0, 0, w, h + band)
  ctx.drawImage(src, 0, 0, w, h)
  // skala garis & label seperti di layar HP (± 360 px lebar)
  if (overlay) paintOverlay(ctx, overlay, t, { x: 0, y: 0, width: w, height: h }, Math.max(1, w / 360))
  ctx.textBaseline = 'middle'
  rows.forEach((r, n) => {
    ctx.font = font(r.k)
    ctx.fillStyle = r.k === lines.length - 1 ? '#8b95a3' : r.k === 0 ? '#f5f7fa' : '#c9d1db'
    ctx.fillText(r.text, fs, h + Math.round(w * 0.015) + Math.round(w * 0.045) * (n + 0.5))
  })
}
