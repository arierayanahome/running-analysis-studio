/**
 * 10T: stiker statistik lari (PNG transparan) untuk foto/status — mirip overlay Strava, dibuat di perangkat.
 * Hanya angka lari; tidak ada nama, data kesehatan, atau rute (rute memang tidak disimpan).
 * Nilai yang tidak ada tidak digambar (tidak ditebak).
 */
import { formatDuration } from '../plan/defaults'
import { formatPace } from '../journal'

export type StatKey = 'km' | 'pace' | 'time' | 'hr' | 'cad' | 'ele'
export type TemplateId = 'stack' | 'row' | 'race' | 'zones' | 'splits'
export type StickerColor = 'white' | 'black' | 'volt'

export interface StickerStats {
  /** yyyy-mm-dd */
  date: string
  title: string | null
  km: number | null
  sec: number | null
  paceSec: number | null
  avgHr: number | null
  cad: { avg: number; max: number } | null
  eleGain: number | null
  /** batas zona HR (4 angka) + label zona aktif */
  zones: { bounds: [number, number, number, number]; idx: number; label: string; pos: number } | null
  /** split km penuh (pace dtk/km) — hanya dari satu rekaman GPX */
  splits: number[] | null
  race: { name: string; daysLeft: number; targetSec: number | null } | null
}

export const STAT_LABEL: Record<StatKey, string> = { km: 'Jarak', pace: 'Pace', time: 'Waktu', hr: 'HR rata-rata', cad: 'Cadence', ele: 'Elevasi' }
export const STAT_KEYS: StatKey[] = ['km', 'pace', 'time', 'hr', 'cad', 'ele']
export const DEFAULT_KEYS: StatKey[] = ['km', 'pace', 'time']

export const TEMPLATES: { id: TemplateId; name: string; hint: string }[] = [
  { id: 'stack', name: 'Tumpuk', hint: 'Angka besar bertumpuk' },
  { id: 'row', name: 'Baris', hint: 'Satu baris di bawah foto' },
  { id: 'race', name: 'Road to 40', hint: 'Hitung mundur lomba' },
  { id: 'zones', name: 'Zona HR', hint: 'Zona HR + cadence' },
  { id: 'splits', name: 'Split per km', hint: 'Pace tiap km' },
]

export const COLORS: Record<StickerColor, string> = { white: '#ffffff', black: '#0a0d12', volt: '#d7ff3a' }
const ZONE_HEX = ['#0ea5e9', '#10b981', '#fbbf24', '#f97316', '#ef4444']

const fmtKm = (km: number) => km.toLocaleString('id-ID', { maximumFractionDigits: 2 })

/** Nilai tiap statistik (null = tidak ada data → tidak digambar). */
export function statValue(s: StickerStats, k: StatKey): { value: string; unit: string } | null {
  switch (k) {
    case 'km':
      return s.km !== null ? { value: fmtKm(s.km), unit: 'km' } : null
    case 'pace':
      return s.paceSec !== null ? { value: formatPace(s.paceSec), unit: '/km' } : null
    case 'time':
      return s.sec !== null ? { value: formatDuration(s.sec), unit: '' } : null
    case 'hr':
      return s.avgHr !== null ? { value: String(s.avgHr), unit: 'bpm' } : null
    case 'cad':
      return s.cad ? { value: String(s.cad.avg), unit: 'spm' } : null
    case 'ele':
      return s.eleGain !== null ? { value: String(Math.round(s.eleGain)), unit: 'm' } : null
  }
}

/** Statistik yang dipilih dan ada datanya, urut tetap. */
export function statItems(s: StickerStats, keys: readonly StatKey[]) {
  return STAT_KEYS.filter((k) => keys.includes(k)).flatMap((k) => {
    const v = statValue(s, k)
    return v ? [{ key: k, label: STAT_LABEL[k], ...v }] : []
  })
}

/** Statistik yang punya data (untuk pilihan centang). */
export const availableKeys = (s: StickerStats) => STAT_KEYS.filter((k) => statValue(s, k) !== null)

/** Template yang bisa dipakai untuk data ini. */
export function templateAvailable(id: TemplateId, s: StickerStats): boolean {
  if (id === 'race') return !!s.race
  if (id === 'zones') return !!s.zones && s.avgHr !== null
  if (id === 'splits') return !!s.splits && s.splits.length >= 1
  return true
}

/** Tinggi batang split (0–1): lebih cepat = lebih tinggi; skala dari pace tercepat–terlambat ± ruang. */
export function splitHeights(splits: readonly number[]): number[] {
  const lo = Math.min(...splits)
  const hi = Math.max(...splits)
  const span = Math.max(30, hi - lo)
  return splits.map((p) => Math.round((0.35 + (0.65 * (hi + span * 0.15 - p)) / (span * 1.15)) * 1000) / 1000)
}

export interface DrawOpts {
  template: TemplateId
  keys: readonly StatKey[]
  color: StickerColor
  showTitle: boolean
  font: string
}

export const STICKER_W = 1080
const PAD = 64

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const dateLabel = (d: string) => `${Number(d.slice(8, 10))} ${MONTH[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`

/** Tinggi kanvas untuk template & data ini. */
export function stickerHeight(s: StickerStats, o: Omit<DrawOpts, 'font'>): number {
  const title = o.showTitle && s.title ? 90 : 0
  const foot = 70
  const n = Math.max(1, statItems(s, o.keys).length)
  switch (o.template) {
    case 'stack':
      return PAD * 2 + title + n * 210 + foot
    case 'row':
      return PAD * 2 + title + 230 + foot
    case 'race':
      return PAD * 2 + title + 300 + 230 + foot
    case 'zones':
      return PAD * 2 + title + 420 + foot
    case 'splits':
      return PAD * 2 + title + 560 + foot
  }
}

/** Gambar stiker ke kanvas (latar transparan). Kanvas harus berukuran STICKER_W × stickerHeight(). */
export function drawSticker(ctx: CanvasRenderingContext2D, s: StickerStats, o: DrawOpts): void {
  const W = STICKER_W
  const H = stickerHeight(s, o)
  const fg = COLORS[o.color]
  const f = (px: number, weight = 400) => `${weight} ${px}px ${o.font}`
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = fg
  ctx.strokeStyle = fg
  ctx.textBaseline = 'alphabetic'
  let y = PAD
  if (o.showTitle && s.title) {
    ctx.font = f(56, 600)
    ctx.textAlign = 'left'
    ctx.fillText(s.title, PAD, y + 56)
    y += 90
  }
  const items = statItems(s, o.keys)

  const row = (top: number) => {
    const list = items.length ? items : []
    const colW = (W - PAD * 2) / Math.max(1, list.length)
    const vSize = Math.min(104, Math.floor(colW / 3.2))
    list.forEach((it, i) => {
      const cx = PAD + colW * i + colW / 2
      ctx.textAlign = 'center'
      ctx.globalAlpha = 0.8
      ctx.font = f(38, 500)
      ctx.fillText(it.label, cx, top + 50)
      ctx.globalAlpha = 1
      ctx.font = f(vSize, 700)
      ctx.fillText(it.value, cx, top + 60 + vSize)
      if (it.unit) {
        ctx.globalAlpha = 0.8
        ctx.font = f(36, 500)
        ctx.fillText(it.unit, cx, top + 60 + vSize + 52)
        ctx.globalAlpha = 1
      }
    })
  }

  if (o.template === 'stack') {
    ctx.textAlign = 'center'
    for (const it of items) {
      ctx.globalAlpha = 0.8
      ctx.font = f(44, 500)
      ctx.fillText(it.label, W / 2, y + 50)
      ctx.globalAlpha = 1
      ctx.font = f(124, 700)
      const v = it.value
      const unit = it.unit ? ` ${it.unit}` : ''
      const vw = ctx.measureText(v).width
      ctx.font = f(56, 600)
      const uw = ctx.measureText(unit).width
      const x0 = W / 2 - (vw + uw) / 2
      ctx.textAlign = 'left'
      ctx.font = f(124, 700)
      ctx.fillText(v, x0, y + 180)
      ctx.font = f(56, 600)
      ctx.fillText(unit, x0 + vw, y + 180)
      ctx.textAlign = 'center'
      y += 210
    }
  } else if (o.template === 'row') {
    row(y)
  } else if (o.template === 'race' && s.race) {
    ctx.textAlign = 'center'
    ctx.font = f(40, 700)
    ctx.globalAlpha = 0.85
    ctx.fillText('R O A D   T O   4 0', W / 2, y + 44)
    ctx.globalAlpha = 1
    ctx.font = f(84, 700)
    ctx.fillText(s.race.name, W / 2, y + 150)
    ctx.font = f(48, 500)
    const left = s.race.daysLeft === 0 ? 'hari ini' : `${s.race.daysLeft} hari lagi`
    ctx.fillText(s.race.targetSec ? `${left} · target ${formatDuration(s.race.targetSec)}` : left, W / 2, y + 222)
    ctx.globalAlpha = 0.5
    ctx.fillRect(W / 2 - 160, y + 262, 320, 4)
    ctx.globalAlpha = 1
    y += 300
    row(y)
  } else if (o.template === 'zones' && s.zones && s.avgHr !== null) {
    ctx.textAlign = 'left'
    ctx.globalAlpha = 0.8
    ctx.font = f(42, 500)
    ctx.fillText('HR rata-rata', PAD, y + 48)
    ctx.globalAlpha = 1
    ctx.font = f(96, 700)
    ctx.fillText(`${s.avgHr} bpm`, PAD, y + 150)
    ctx.textAlign = 'right'
    ctx.font = f(52, 600)
    ctx.fillText(s.zones.label, W - PAD, y + 150)
    const bx = PAD
    const bw = W - PAD * 2
    const gap = 10
    const seg = (bw - gap * 4) / 5
    const by = y + 190
    for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = i === s.zones.idx ? 1 : 0.35
      ctx.fillStyle = ZONE_HEX[i]!
      roundRect(ctx, bx + i * (seg + gap), by, seg, 40, 10)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    ctx.fillStyle = fg
    const px = bx + (bw * s.zones.pos) / 100
    roundRect(ctx, px - 6, by - 16, 12, 72, 6)
    ctx.fill()
    ctx.textAlign = 'center'
    ctx.globalAlpha = 0.8
    ctx.font = f(34, 500)
    for (let i = 0; i < 5; i++) ctx.fillText(`Z${i + 1}`, bx + i * (seg + gap) + seg / 2, by + 92)
    ctx.globalAlpha = 1
    if (s.cad) {
      ctx.textAlign = 'left'
      ctx.font = f(48, 600)
      ctx.fillText(`Cadence avg ${s.cad.avg} · max ${s.cad.max} spm`, PAD, y + 380)
    }
  } else if (o.template === 'splits' && s.splits?.length) {
    ctx.textAlign = 'left'
    ctx.globalAlpha = 0.8
    ctx.font = f(42, 500)
    ctx.fillText('Split per km', PAD, y + 48)
    ctx.globalAlpha = 1
    const hs = splitHeights(s.splits)
    const n = s.splits.length
    const gap = n > 12 ? 8 : 16
    const bw = (W - PAD * 2 - gap * (n - 1)) / n
    const base = y + 480
    const maxH = 340
    const labelEvery = n > 14 ? Math.ceil(n / 10) : 1
    s.splits.forEach((p, i) => {
      const h = hs[i]! * maxH
      const x = PAD + i * (bw + gap)
      roundRect(ctx, x, base - h, bw, h, Math.min(12, bw / 3))
      ctx.fill()
      if (i % labelEvery === 0 || i === n - 1) {
        ctx.textAlign = 'center'
        ctx.font = f(Math.min(32, Math.max(20, bw * 0.42)), 600)
        ctx.fillText(formatPace(p), x + bw / 2, base - h - 14)
        ctx.globalAlpha = 0.8
        ctx.font = f(30, 500)
        ctx.fillText(String(i + 1), x + bw / 2, base + 44)
        ctx.globalAlpha = 1
      }
    })
  }

  // kaki: tanggal · Road To 40
  ctx.textAlign = 'center'
  ctx.globalAlpha = 0.7
  ctx.font = f(32, 500)
  ctx.fillText(`${dateLabel(s.date)} · Road To 40`, W / 2, H - PAD + 10)
  ctx.globalAlpha = 1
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

/** Nama file: lari-2026-12-22-tumpuk.png */
export const stickerFileName = (s: StickerStats, t: TemplateId) => `lari-${s.date}-${TEMPLATES.find((x) => x.id === t)!.name.toLowerCase().replace(/\s+/g, '-')}.png`
