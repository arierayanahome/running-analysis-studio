/**
 * Paket B — Story rekap 1080×1920 di canvas. Dua tema: gelap (A) & volt (B).
 * Isi: tahun, km, jumlah lari, hari aktif, waktu, grafik 12 bulan, sorotan. Tanpa nama, rute/GPS, catatan, kesehatan.
 */
import type { Rekap } from './rekap'

export const STORY_W = 1080
export const STORY_H = 1920
export type StoryTheme = 'dark' | 'volt'
export const STORY_THEMES: { id: StoryTheme; name: string }[] = [
  { id: 'dark', name: 'Gelap' },
  { id: 'volt', name: 'Volt' },
]

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const ML = 'JFMAMJJASOND'
const C = { bg: '#0a0d12', surface: '#11161d', line: '#232c38', strong: '#2f3a48', ink: '#e8edf3', ink2: '#a9b4c2', ink3: '#6f7c8c', volt: '#d7ff3a' }

export const fmtNum = (n: number, dp = 1) => n.toLocaleString('id-ID', { maximumFractionDigits: dp })
/** km utama: bulat bila ≥ 100, else 1 desimal */
export const heroKm = (k: number) => fmtNum(k >= 100 ? Math.round(k) : k, k >= 100 ? 0 : 1)
export function fmtTime(sec: number): string {
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}
export const fmtHours = (sec: number) => `${Math.round(sec / 3600)}j`
export const dayLabel = (d: string) => `${Number(d.slice(8))} ${MONTH[Number(d.slice(5, 7)) - 1]}`
export const monthLabel = (ym: string) => MONTH[Number(ym.slice(5, 7)) - 1]!

export interface StoryItem { label: string; value: string }

/** Sorotan yang benar-benar ada datanya (urut prioritas). */
export function storyHighlights(r: Rekap): StoryItem[] {
  const b = (k: string) => r.bests.find((x) => x.key === k)
  const out: (StoryItem | null)[] = [
    r.total.longest ? { label: 'Lari terjauh', value: `${fmtNum(r.total.longest.km)} km` } : null,
    b('5k') ? { label: '5K terbaik', value: fmtTime(b('5k')!.timeSec) } : null,
    b('10k') ? { label: '10K terbaik', value: fmtTime(b('10k')!.timeSec) } : null,
    r.races.some((x) => x.timeSec !== null) ? { label: 'Lomba selesai', value: String(r.races.filter((x) => x.timeSec !== null).length) } : null,
    r.consistency.weekStreak > 1 ? { label: 'Minggu aktif beruntun', value: String(r.consistency.weekStreak) } : null,
    r.consistency.dayStreak > 1 ? { label: 'Hari beruntun', value: String(r.consistency.dayStreak) } : null,
  ]
  return out.filter((x): x is StoryItem => !!x)
}

export const storyFileName = (r: Rekap, t: StoryTheme) => `rekap-lari-${r.year}-${t === 'dark' ? 'gelap' : 'volt'}.png`

interface Fonts { display: string; body: string }

/** Baris kesehatan (hanya bila pengguna mengaktifkan); null bila tidak ada data. */
export function healthLine(r: Rekap): string | null {
  const parts = [r.health.sleepHours !== null ? `tidur ${fmtNum(r.health.sleepHours)} j` : null, r.health.rhr !== null ? `RHR ${r.health.rhr}` : null].filter(Boolean)
  return parts.length ? `Rata-rata ${parts.join(' · ')}` : null
}

/** Ukuran font terbesar ≤ max yang membuat teks muat di lebar w. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, max: number, w: number): number {
  let px = max
  ctx.font = font(px)
  while (px > 40 && ctx.measureText(text).width > w) {
    px -= 8
    ctx.font = font(px)
  }
  return px
}

function bars(ctx: CanvasRenderingContext2D, r: Rekap, x: number, y: number, w: number, h: number, on: string, off: string, label: string) {
  const max = Math.max(...r.months.map((m) => m.km), 0)
  const gap = 14
  const bw = (w - gap * 11) / 12
  const top = r.bestMonth?.ym
  r.months.forEach((m, i) => {
    const bh = max > 0 && m.km > 0 ? Math.max(8, (m.km / max) * h) : 6
    const bx = x + i * (bw + gap)
    ctx.fillStyle = m.ym === top ? on : off
    ctx.beginPath()
    ctx.roundRect(bx, y + h - bh, bw, bh, [12, 12, 4, 4])
    ctx.fill()
    ctx.fillStyle = label
    ctx.textAlign = 'center'
    ctx.fillText(ML[i]!, bx + bw / 2, y + h + 44)
  })
  ctx.textAlign = 'left'
}

export function drawStory(ctx: CanvasRenderingContext2D, r: Rekap, theme: StoryTheme, f: Fonts, o: { health?: boolean } = {}): void {
  const hline = o.health ? healthLine(r) : null
  const P = 90
  const W = STORY_W - 2 * P
  const D = (px: number) => `800 ${px}px ${f.display}`
  const B = (px: number, wgt = 400) => `${wgt} ${px}px ${f.body}`
  const sub = r.partial ? `s.d. ${dayLabel(r.until)}` : 'setahun penuh'
  const hl = storyHighlights(r)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  if (theme === 'dark') {
    ctx.fillStyle = C.bg
    ctx.fillRect(0, 0, STORY_W, STORY_H)
    ctx.fillStyle = C.ink2
    ctx.font = B(58, 500)
    ctx.fillText('Rekap lari', P, 150)
    ctx.fillStyle = C.volt
    ctx.font = D(96)
    ctx.fillText(r.year, P, 255)
    const k = heroKm(r.total.km)
    ctx.fillStyle = C.ink
    ctx.font = D(fit(ctx, k, D, 330, W))
    ctx.fillText(k, P, 590)
    ctx.fillStyle = C.ink2
    ctx.font = B(60)
    ctx.fillText(`kilometer · ${sub}`, P, 675)
    const tiles: StoryItem[] = [
      { label: 'lari', value: String(r.total.runs) },
      { label: 'hari aktif', value: String(r.total.days) },
      { label: 'bergerak', value: r.total.movingSec ? fmtHours(r.total.movingSec) : '—' },
    ]
    const tw = (W - 56) / 3
    tiles.forEach((t, i) => {
      const tx = P + i * (tw + 28)
      ctx.fillStyle = C.surface
      ctx.strokeStyle = C.line
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(tx, 740, tw, 205, 32)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = C.ink
      ctx.font = D(fit(ctx, t.value, D, 96, tw - 64))
      ctx.fillText(t.value, tx + 32, 860)
      ctx.fillStyle = C.ink2
      ctx.font = B(32)
      ctx.fillText(t.label, tx + 32, 910)
    })
    ctx.font = B(28)
    bars(ctx, r, P, 1000, W, 240, C.volt, C.strong, C.ink3)
    hl.slice(0, 4).forEach((h, i) => {
      const y = 1385 + i * 105
      ctx.fillStyle = C.ink2
      ctx.font = B(36)
      ctx.fillText(h.label, P, y)
      ctx.fillStyle = C.ink
      ctx.font = D(64)
      ctx.textAlign = 'right'
      ctx.fillText(h.value, P + W, y)
      ctx.textAlign = 'left'
      ctx.fillStyle = C.line
      ctx.fillRect(P, y + 24, W, 2)
    })
    ctx.fillStyle = C.ink3
    ctx.font = B(28)
    ctx.fillText('Running Analysis Studio', P, 1835)
    const right = hline ?? (r.bestMonth ? `Bulan terbaik: ${monthLabel(r.bestMonth.ym)} · ${fmtNum(r.bestMonth.km, 0)} km` : null)
    if (right) {
      ctx.textAlign = 'right'
      ctx.fillText(right, P + W, 1835)
      ctx.textAlign = 'left'
    }
    return
  }

  // ---- volt
  const ink = C.bg
  ctx.fillStyle = C.volt
  ctx.fillRect(0, 0, STORY_W, STORY_H)
  ctx.fillStyle = ink
  ctx.font = D(150)
  ctx.fillText(r.year, P, 222)
  ctx.font = B(44, 600)
  ctx.fillText(`Rekap lari · ${sub}`, P, 292)
  const k = heroKm(r.total.km)
  ctx.font = D(fit(ctx, k, D, 380, W))
  ctx.fillText(k, P, 678)
  ctx.font = B(70, 700)
  ctx.fillText('km', P, 755)
  const cells: StoryItem[] = [
    { label: 'lari', value: String(r.total.runs) },
    { label: 'hari aktif', value: String(r.total.days) },
    ...hl.filter((h) => h.label !== 'Lomba selesai' && h.label !== 'Minggu aktif beruntun' && h.label !== 'Hari beruntun').slice(0, 2).map((h) => (h.label === 'Lari terjauh' ? { label: 'km terjauh', value: h.value.replace(' km', '') } : h)),
  ]
  while (cells.length < 4) cells.push(cells.length === 2 ? { label: 'bergerak', value: r.total.movingSec ? fmtHours(r.total.movingSec) : '—' } : { label: 'minggu aktif', value: String(r.consistency.weeksActive) })
  const gy = 830
  const ch = 221
  ctx.fillRect(P, gy, W, 4)
  cells.slice(0, 4).forEach((c, i) => {
    const cx = P + (i % 2) * (W / 2 + 40)
    const cy = gy + Math.floor(i / 2) * ch
    ctx.font = D(110)
    ctx.fillText(c.value, cx + (i % 2 ? 2 : 0), cy + 130)
    ctx.font = B(34, 600)
    ctx.fillText(c.label, cx, cy + 180)
    if (i % 2 === 0) ctx.fillRect(P, cy + ch - 4, W, 4)
  })
  ctx.fillRect(P + W / 2 - 2, gy, 4, ch * 2)
  ctx.font = B(28, 600)
  bars(ctx, r, P, 1335, W, 230, ink, 'rgba(10,13,18,0.25)', ink)
  ctx.fillText('Running Analysis Studio', P, 1835)
  const foot = hline ?? [hl.find((h) => h.label === 'Lomba selesai') ? `${hl.find((h) => h.label === 'Lomba selesai')!.value} lomba` : null, r.consistency.weekStreak > 1 ? `${r.consistency.weekStreak} minggu beruntun` : null].filter(Boolean).join(' · ')
  if (foot) {
    ctx.textAlign = 'right'
    ctx.fillText(foot, P + W, 1835)
    ctx.textAlign = 'left'
  }
}
