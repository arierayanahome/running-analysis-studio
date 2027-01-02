import { lazySheet } from '../../components/ui/lazySheet'
import { ChevronRight, Flag } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { formatRaceTime } from '../../modules/insights'
import { formatPace } from '../../modules/journal'
import { ZONE_LABEL } from '../../modules/physio'
import { AG_CLASS_LABEL, VO2_CLASS_LABEL } from '../../modules/profile'
import { cadVerdict, easyHrVerdict, ltVerdict, pred5kVerdict, vdotLevel, type Verdict, type WidgetSummary } from '../../modules/widget'
import { useWidgetLine } from '../widget/SendToWidget'
import type { TrendMetric } from '../../modules/widget'

const MetricTrendSheet = lazySheet(() => import('./MetricTrendSheet').then((m) => m.MetricTrendSheet), (p) => p.metric !== null)

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const mon = (ym: string) => SHORT[Number(ym.slice(5, 7)) - 1]!
const n1 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
/** Paket I: km 1 desimal (tanpa ,0) — sama dengan Beranda, Riwayat & Rapor */
const kmText = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

interface Delta {
  text: string
  good: boolean | null
}
/** Selisih sekarang vs pembanding. better = 1: naik itu membaik; -1: turun itu membaik (pace, HR, waktu). */
function delta(now: number | null, prev: number | null, better: 1 | -1, fmt: (abs: number) => string, dp = 1): Delta | null {
  if (now === null || prev === null) return null
  const x = Math.round((now - prev) * 10 ** dp) / 10 ** dp
  if (x === 0) return { text: '= sama', good: null }
  return { text: `${x > 0 ? '▲' : '▼'} ${fmt(Math.abs(x))}`, good: x > 0 === better > 0 }
}

function Tone({ d, className }: { d: Delta | null; className?: string }) {
  if (!d) return null
  return <span className={cn('shrink-0 text-sm font-semibold tabular-nums', d.good === null ? 'text-ink-3' : d.good ? 'text-ok' : 'text-low', className)}>{d.text}</span>
}

/** 11N: kesimpulan per baris — teks berwarna (bukan tombol); oranye bila perlu perhatian. */
const chipOf = (v: Verdict | null): Chip => (v ? { text: v.text, warn: v.tone === 'warn' } : null)
type Chip = { text: string; warn: boolean } | null

function Metric({ id, name, value, chip, d, onOpen }: { id: string; name: string; value: string; chip?: Chip | string; d: Delta | null; onOpen: () => void }) {
  const c = typeof chip === 'string' ? { text: chip, warn: false } : (chip ?? null)
  // 11O: ketuk → grafik mingguan/bulanan
  return (
    <li data-dash-metric={id}>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 py-2 text-left" aria-label={`${name}: lihat grafik`} data-dash-open={id}>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-ink">{name}</p>
        <p className="flex flex-wrap gap-x-2 text-[13px] text-ink-2 tabular-nums">
          <span>{value}</span>
          {c && (
            <span className={cn('font-semibold', c.warn ? 'text-warn' : 'text-sky')} data-dash-chip>
              {c.text}
            </span>
          )}
        </p>
      </div>
      <Tone d={d} />
      <ChevronRight size={14} className="shrink-0 text-ink-3" aria-hidden />
      </button>
    </li>
  )
}

/** Bagian kartu: km bulan ini vs bulan lalu + batang 6 bulan. */
function Mileage({ s }: { s: WidgetSummary }) {
  const ms = s.months
  const cur = ms[ms.length - 1]
  const prev = ms[ms.length - 2]
  const max = Math.max(1, ...ms.map((m) => m.km))
  // Paket I: bulan berjalan dibanding bulan lalu s.d. tanggal yang sama (bukan bulan lalu penuh)
  const base = s.prevToDate ?? prev?.km ?? 0
  const day = Number(s.today.slice(8, 10))
  const pct = cur && prev && base > 0 ? Math.round(((cur.km - base) / base) * 100) : null
  const vs = prev ? (s.prevToDate !== undefined && s.prevToDate !== null ? `1–${Math.min(day, new Date(Date.UTC(Number(prev.ym.slice(0, 4)), Number(prev.ym.slice(5, 7)), 0)).getUTCDate())} ${mon(prev.ym)}` : mon(prev.ym)) : ''
  return (
    <div className="flex items-end gap-4" data-dash-mileage>
      <div className="min-w-0 flex-1">
        <p className="text-[34px] font-bold leading-none text-ink tabular-nums" data-dash-km>
          {kmText(cur?.km ?? 0)} km
        </p>
        {pct !== null ? (
          <p className={cn('mt-1.5 text-sm font-semibold', pct >= 0 ? 'text-ok' : 'text-low')} data-dash-km-delta>
            {pct > 0 ? '▲' : pct < 0 ? '▼' : '='} {Math.abs(pct)}% vs {vs}
          </p>
        ) : (
          <p className="mt-1.5 text-[13px] text-ink-3">Belum ada pembanding</p>
        )}
      </div>
      <div className="flex h-16 w-[46%] items-end gap-1.5" role="img" aria-label={`Km 6 bulan: ${ms.map((m) => `${mon(m.ym)} ${kmText(m.km)}`).join(', ')}`}>
        {ms.map((m, i) => (
          <div key={m.ym} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <div className={cn('w-full rounded-md', i === ms.length - 1 ? 'bg-volt' : 'bg-line-strong')} style={{ height: `${Math.max(10, (m.km / max) * 100)}%` }} />
            <span className={cn('text-[10px] leading-none', i === ms.length - 1 ? 'font-semibold text-ink' : 'text-ink-3')}>{mon(m.ym)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Minggu ini Sen–Min: km per hari, cincin untuk hari intensitas tinggi, target lari per minggu + streak. */
function Week({ s }: { s: WidgetSummary }) {
  const runs = s.week.filter((d) => (d.km ?? 0) > 0).length
  const left = Math.max(0, s.target - runs)
  return (
    <div className="space-y-2.5" data-dash-week>
      <div className="flex items-center gap-2">
        <p className="shrink-0 text-[15px] font-semibold text-ink">
          Minggu ini {runs}/{s.target} lari
        </p>
        <div className="flex flex-1 gap-1" aria-hidden>
          {Array.from({ length: s.target }, (_, i) => (
            <span key={i} className={cn('h-2 flex-1 rounded-full', i < runs ? 'bg-volt' : 'bg-line-strong')} />
          ))}
        </div>
        <span className={cn('shrink-0 text-[13px] font-semibold', left ? 'text-volt' : 'text-ok')}>{left ? `${left} lagi` : 'Tembus'}</span>
      </div>
      <ol className="grid grid-cols-7 gap-1">
        {s.week.map((d, i) => {
          const ran = (d.km ?? 0) > 0
          const isToday = d.date === s.today
          return (
            <li key={d.date} className="flex flex-col items-center gap-1" data-dash-day={d.date} data-hard={d.hard || undefined}>
              <span
                className={cn(
                  'grid aspect-square w-full max-w-11 place-items-center rounded-full text-[12px] font-semibold tabular-nums',
                  ran ? 'bg-volt text-volt-ink' : d.km === null ? 'border border-dashed border-line-strong text-ink-3' : 'border border-line-strong text-ink-3',
                  d.hard && 'ring-2 ring-low ring-offset-2 ring-offset-surface',
                )}
                aria-label={`${HARI[i]}: ${ran ? `${n1(d.km!)} km${d.hard ? ', intensitas tinggi' : ''}` : d.km === null ? 'belum lewat' : 'tidak lari'}`}
              >
                {ran ? n1(d.km!) : d.km === null ? '' : '–'}
              </span>
              <span className={cn('text-[12px]', isToday ? 'font-semibold text-ink' : 'text-ink-3')}>{HARI[i]}</span>
            </li>
          )
        })}
      </ol>
      {s.streak > 0 && (
        <p className="text-[13px] text-ink-2" data-dash-streak>
          Streak <span className="font-semibold text-low">{s.streak} minggu</span> tembus target {s.target}× lari
        </p>
      )}
    </div>
  )
}

/**
 * 11D: dashboard "Progres lari" di Beranda — isi yang sama dengan widget Android ukuran besar (data `loadWidgetSummary`),
 * ditambah metrik yang di widget hanya muat di ukuran lain (HR per sesi, cadence, HR di pace easy, prediksi 5K).
 * Hijau = membaik, oranye = menurun. Ikut diperbarui otomatis setiap data berubah (import, edit) dan lewat tombol ↻.
 */
/** Paket H: dibuka dari menu header (lembar "Progres lari"); `bare` = tanpa bingkai kartu, judul jadi baris kecil di atas. */
export function ProgressDashCard({ bare = false }: { bare?: boolean }) {
  const { s } = useWidgetLine()
  const [open, setOpen] = useState<TrendMetric | null>(null)
  if (!s) return null
  const cur = s.months[s.months.length - 1]
  const prev = s.months[s.months.length - 2]
  const title = `Progres ${cur ? mon(cur.ym) : ''}${prev ? ` vs ${prev ? mon(prev.ym) : ''}` : ''}`
  const hrNow = cur?.hr ?? null
  const metrics = [
    s.vo2.now !== null && { id: 'vo2', name: 'VO2max', value: `${n1(s.vo2.now)} ml/kg/mnt`, chip: s.vo2.cls ? VO2_CLASS_LABEL[s.vo2.cls] : null, d: delta(s.vo2.now, s.vo2.prev, 1, n1) },
    s.vdot.now !== null && { id: 'vdot', name: 'VDOT', value: n1(s.vdot.now), chip: s.vdot.ag ? `${AG_CLASS_LABEL[s.vdot.ag.cls]} · ${Math.round(s.vdot.ag.pct)}%` : chipOf(vdotLevel(s.vdot.now)), d: delta(s.vdot.now, s.vdot.prev, 1, n1) },
    s.lt.pace !== null && { id: 'lt', name: 'Lactate threshold', value: `pace ${formatPace(s.lt.pace)}/km${s.lt.hr ? ` · HR ${s.lt.hr} bpm` : ''}`, chip: chipOf(ltVerdict(s.lt.hr, s.maxHr ?? null)), d: delta(s.lt.pace, s.lt.prevPace, -1, (v) => `${v} dtk`, 0) },
    hrNow !== null && { id: 'hr', name: 'HR rata-rata / sesi', value: `${hrNow} bpm`, chip: s.zone ? ZONE_LABEL[s.zone - 1] : null, d: delta(hrNow, prev?.hr ?? null, -1, (v) => `${v} bpm`, 0) },
    s.cad.now !== null && { id: 'cad', name: 'Cadence rata-rata', value: `${s.cad.now} spm`, chip: chipOf(cadVerdict(s.cad.now)), d: delta(s.cad.now, s.cad.prev, 1, (v) => `${v} spm`, 0) },
    s.hrEasy.now !== null && { id: 'easy', name: `HR di pace easy${s.hrEasy.pace ? ` ${formatPace(s.hrEasy.pace)}` : ''}`, value: `${s.hrEasy.now} bpm`, chip: chipOf(easyHrVerdict(s.easyZone ?? null, s.easyZone ? ZONE_LABEL[s.easyZone - 1]! : null)), d: delta(s.hrEasy.now, s.hrEasy.prev, -1, (v) => `${v} bpm`, 0) },
    s.pred5k.now !== null && { id: 'p5', name: 'Prediksi 5K', value: `${formatRaceTime(s.pred5k.now)}${s.pred5k.target ? ` · target ${formatRaceTime(s.pred5k.target)}` : ''}`, chip: chipOf(pred5kVerdict(s.pred5k.now, s.pred5k.target)), d: delta(s.pred5k.now, s.pred5k.prev, -1, (v) => formatRaceTime(v), 0) },
  ].filter((m) => !!m)
  const detail = (
    <a href={hrefFor('runs', 'progress')} className="text-xs font-medium text-volt">
      Detail
    </a>
  )
  const body = (
      <div className="space-y-3" data-progress-dash>
        <Mileage s={s} />
        {metrics.length > 0 && (
          <div>
            {cur && prev && (
              <p className="text-[11px] text-ink-3" data-dash-basis>
                Angka {mon(cur.ym)} sampai hari ini (ikut berubah tiap lari baru) · ▲▼ dibanding akhir {mon(prev.ym)} · ketuk baris untuk grafik
              </p>
            )}
            <ul className="divide-y divide-line">{metrics.map((m) => <Metric key={m.id} {...m} onOpen={() => setOpen(m.id as TrendMetric)} />)}</ul>
          </div>
        )}
        <Week s={s} />
      </div>
  )
  const trend = <MetricTrendSheet metric={open} onClose={() => setOpen(null)} />
  if (bare)
    return (
      <div data-progress-sheet-body>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-ink-2">
          <Flag size={14} aria-hidden />
          <span className="flex-1">{title}</span>
          {detail}
        </div>
        {body}
        {trend}
      </div>
    )
  return (
    <Card title={title} icon={<Flag size={14} aria-hidden />} action={detail}>
      {body}
      {trend}
    </Card>
  )
}
