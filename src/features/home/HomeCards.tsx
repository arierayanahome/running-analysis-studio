import { ArrowRight, Bandage, CalendarDays, CalendarRange, Dumbbell, Flag, Gauge, Rocket, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { hrefFor, type RouteName } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { formatPace } from '../../modules/journal'
import type { HomeReport, HomeRace, Insight } from '../../modules/insights'
import type { StrengthSession } from '../../modules/storage/types'
import { CONFIDENCE_LABEL, LOAD_LABEL, type Confidence } from '../../modules/streams'
import { doneSets } from '../../modules/strength'
import type { FitnessSummary, MonthlyVolume } from '../../modules/training'

const r1d = (v: number) => Math.round(v * 10) / 10
const n1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const dd = (iso: string) => `${Number(iso.slice(8, 10))} ${SHORT[Number(iso.slice(5, 7)) - 1]}`
const go = (to: string[]) => hrefFor(to[0] as RouteName, ...to.slice(1))
const more = (to: string[], label = 'Detail') => (
  <a href={go(to)} className="text-xs font-medium text-volt">
    {label}
  </a>
)

/** Lomba yang baru selesai (≤ 7 hari): ajakan melihat hasil. */
export function RaceDoneChip({ race }: { race: { id: string; name: string; date: string } }) {
  return (
    <a href={hrefFor('training', 'plan', 'race', race.id)} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2" data-home-race-done>
      <Flag size={18} className="shrink-0 text-ok" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{race.name} selesai</p>
        <p className="text-xs text-ink-2">Lihat hasil & rencana vs aktual per km</p>
      </div>
      <ArrowRight size={16} className="shrink-0 text-ink-3" aria-hidden />
    </a>
  )
}

export function RaceChip({ race }: { race: HomeRace }) {
  const weeks = Math.floor(race.daysLeft / 7)
  return (
    <a href={race.daysLeft <= 14 ? hrefFor('training', 'plan', 'race', race.id) : hrefFor('training', 'plan')} className="flex items-center gap-3 rounded-2xl border border-volt/30 bg-volt/10 px-3 py-2" data-home-race>
      <Flag size={18} className="shrink-0 text-volt" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">
          {race.name} · {n1(race.distanceKm)} km
        </p>
        <p className="text-xs text-ink-2">
          {race.daysLeft === 0 ? 'Hari ini' : `${race.daysLeft} hari lagi${weeks >= 2 ? ` (±${weeks} minggu)` : ''}`} · {formatDate(race.date)}
        </p>
        {race.daysLeft <= 14 && (
          <p className="text-xs font-medium text-volt" data-home-race-plan>
            Rencana pacing & checklist race week →
          </p>
        )}
      </div>
      <ArrowRight size={16} className="shrink-0 text-ink-3" aria-hidden />
    </a>
  )
}

function Row({ label, value, sub, pct }: { label: string; value: ReactNode; sub?: string; pct?: number | null }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs text-ink-3">{label}</span>
        <span className="text-sm font-medium tabular-nums text-ink">{value}</span>
      </div>
      {pct !== undefined && pct !== null && (
        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2">
          <span className="block h-full rounded-full bg-volt" style={{ width: `${Math.min(100, pct)}%` }} />
        </span>
      )}
      {sub && <p className="mt-0.5 text-[11px] text-ink-3">{sub}</p>}
    </div>
  )
}

export function WeekCard({ home, fitness, hasPlan }: { home: HomeReport; fitness: FitnessSummary; hasPlan: boolean }) {
  const { recap, strengthDone, strengthTarget, from, to } = home.week
  const end = new Date(Date.parse(`${to}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  const c = recap.counts
  const ref = recap.plannedKm ?? fitness.avg4Km
  return (
    <Card title={`Minggu ini · ${dd(from)}–${dd(end)}`} icon={<CalendarRange size={14} aria-hidden />} action={more(['runs'], 'Rekap')}>
      <div className="space-y-3" data-home-week>
        <Row
          label="Jarak lari"
          value={`${n1(recap.actualKm)}${ref ? ` / ${n1(ref)}` : ''} km`}
          sub={recap.plannedKm !== null ? 'Aktual / rencana program' : fitness.avg4Km !== null ? 'Aktual / rata-rata 4 minggu terakhir' : undefined}
          pct={ref ? (recap.actualKm / ref) * 100 : null}
        />
        <div className="grid grid-cols-3 gap-2 text-center">
          <Mini label="Sesi lari" value={hasPlan && c.planned > 0 ? `${c.done}/${c.planned}` : String(recap.runs.length)} />
          <Mini label="Strength" value={strengthTarget ? `${strengthDone}/${strengthTarget}` : String(strengthDone)} />
          <Mini label="Porsi santai" value={recap.mix.easyPct !== null ? `${recap.mix.easyPct}%` : '—'} />
        </div>
      </div>
    </Card>
  )
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-1 py-2">
      <p className="text-[10px] text-ink-3">{label}</p>
      <p className="text-sm font-medium tabular-nums text-ink">{value}</p>
    </div>
  )
}

const TONE_DOT: Record<Insight['tone'], string> = { ok: 'bg-ok', warn: 'bg-warn', info: 'bg-line-strong' }
const CONF_TONE: Record<Confidence, string> = { high: 'border-ok/40 text-ok', medium: 'border-warn/40 text-warn', low: 'border-line text-ink-3' }

/** Daftar insight (popup 💡 di header Beranda). */
export function InsightList({ insights, hasRuns }: { insights: Insight[]; hasRuns: boolean }) {
  const shown = insights
  return (
    <>
      {insights.length === 0 ? (
        <p className="text-sm text-ink-2" data-home-insights-empty>
          {hasRuns ? 'Tidak ada catatan penting saat ini — volume & program terlihat wajar.' : 'Insight muncul setelah ada riwayat lari.'}
        </p>
      ) : (
        <>
          <ul className="space-y-2" data-home-insights>
            {shown.map((i) => {
              const body = (
                <div className="flex items-start gap-2">
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${TONE_DOT[i.tone]}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-ink">{i.title}</p>
                      <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] ${CONF_TONE[i.confidence]}`} title="Tingkat keyakinan">
                        {CONFIDENCE_LABEL[i.confidence]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-2">{i.text}</p>
                    {i.advice && (
                      <p className="mt-1.5 rounded-lg bg-volt/10 px-2 py-1 text-xs text-ink" data-advice>
                        <b>Saran:</b> {i.advice}
                      </p>
                    )}
                  </div>
                </div>
              )
              return (
                <li key={i.id} data-insight={i.id} data-tone={i.tone} data-confidence={i.confidence} className="rounded-xl border border-line bg-surface-2 px-3 py-2">
                  {i.to ? (
                    <a href={go(i.to)} className="block">
                      {body}
                    </a>
                  ) : (
                    body
                  )}
                </li>
              )
            })}
          </ul>
          <p className="mt-2 text-[11px] text-ink-3">Hanya temuan berkeyakinan sedang/tinggi. Patokan umum, bukan diagnosis.</p>
        </>
      )}
    </>
  )
}

export function FitnessCard({ s }: { s: FitnessSummary }) {
  const weeks = [...s.weeks.slice(-11), s.thisWeek]
  const max = Math.max(1, ...weeks.map((w) => w.km))
  return (
    <Card title="Kondisi lari" icon={<Gauge size={14} aria-hidden />} action={more(['runs', 'progress'])}>
      <div data-home-fitness>
        <div className="grid grid-cols-2 gap-2">
          <Mini label="Rata-rata / minggu (4 mg)" value={s.avg4Km !== null ? `${n1(s.avg4Km)} km` : '—'} />
          <Mini label="Lari / minggu (4 mg)" value={s.runsPerWeek4 !== null ? `${n1(s.runsPerWeek4)}×` : '—'} />
          <Mini label="Terjauh (8 mg)" value={s.longest8 ? `${n1(s.longest8.km)} km` : '—'} />
          <Mini label="Pace tipikal (8 mg)" value={s.typicalPaceSec !== null ? `${formatPace(s.typicalPaceSec)} /km` : '—'} />
        </div>
        <div className="mt-3 flex h-14 items-end gap-1" aria-label="Volume 12 minggu terakhir" data-home-volume>
          {weeks.map((w, i) => (
            <span key={w.start} className="flex h-full flex-1 flex-col items-center justify-end" title={`${dd(w.start)}: ${n1(w.km)} km`}>
              <span className={`w-full rounded-t ${i === weeks.length - 1 ? 'bg-volt/50' : 'bg-line-strong'}`} style={{ height: `${Math.max(2, (w.km / max) * 100)}%` }} />
            </span>
          ))}
        </div>
        <p className="mt-1 flex justify-between text-[10px] text-ink-3">
          <span>{dd(weeks[0]!.start)}</span>
          <span>12 minggu · minggu ini berjalan</span>
        </p>
      </div>
    </Card>
  )
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const mon = (ym: string) => MON[Number(ym.slice(5, 7)) - 1]!

/** Mileage bulanan: bulan berjalan vs bulan lalu di tanggal yang sama, rata-rata 3 bulan, 12 bulan terakhir. */
export function MonthlyVolumeCard({ v }: { v: MonthlyVolume }) {
  const max = Math.max(1, ...v.months.map((m) => m.km))
  const diff = r1d(v.current.km - v.lastSameDay.km)
  return (
    <Card title={`Mileage bulanan · ${mon(v.current.ym)} ${v.current.ym.slice(0, 4)}`} icon={<CalendarDays size={14} aria-hidden />} action={more(['runs', 'progress'])}>
      <div className="space-y-3" data-home-monthly-km>
        <div>
          <p className="text-2xl font-semibold tabular-nums text-ink" data-month-km>
            {n1(v.current.km)} km
          </p>
          <p className="text-xs text-ink-2">
            {v.current.runs} lari · s.d. tanggal {v.dayOfMonth}
            {v.lastSameDay.runs > 0 || v.lastFull.runs > 0 ? ` · ${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${n1(Math.abs(diff))} km vs ${mon(v.lastSameDay.ym)} di tanggal yang sama` : ''}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Mini label={`${mon(v.lastSameDay.ym)} s.d. tgl ${v.dayOfMonth}`} value={`${n1(v.lastSameDay.km)} km`} />
          <Mini label={`${mon(v.lastFull.ym)} penuh`} value={`${n1(v.lastFull.km)} km`} />
          <Mini label="Rata-rata 3 bln" value={v.avg3Km !== null ? `${n1(v.avg3Km)} km` : '—'} />
        </div>
        <div>
          <div className="flex h-16 items-end gap-1" aria-label="Mileage 12 bulan terakhir" data-month-bars>
            {v.months.map((m, i) => (
              <span key={m.ym} className="flex h-full flex-1 flex-col items-center justify-end" title={`${mon(m.ym)} ${m.ym.slice(0, 4)}: ${n1(m.km)} km · ${m.runs} lari`} data-month-bar={m.ym}>
                <span className={`w-full rounded-t ${i === v.months.length - 1 ? 'bg-volt/50' : 'bg-line-strong'}`} style={{ height: `${Math.max(2, (m.km / max) * 100)}%` }} />
              </span>
            ))}
          </div>
          <p className="mt-1 flex justify-between text-[10px] text-ink-3">
            {v.months.map((m, i) => (
              <span key={m.ym} className="flex-1 text-center">
                {i % 2 === (v.months.length - 1) % 2 ? mon(m.ym) : ''}
              </span>
            ))}
          </p>
          <p className="mt-1 text-[10px] text-ink-3">12 bulan · bulan ini masih berjalan</p>
        </div>
      </div>
    </Card>
  )
}

export function MonthCard({ home }: { home: HomeReport }) {
  const m = home.lastMonth
  if (!m) return null
  const v = m.aerobic.verdict
  return (
    <Card title={`Progres ${m.label}`} icon={<TrendingUp size={14} aria-hidden />} action={more(['runs', 'progress'])}>
      <div className="space-y-2 text-sm" data-home-month>
        <Row label="Jarak" value={`${n1(m.current.km)} km · ${m.current.runs} lari`} />
        <Row label="Volume vs 3 bln" value={m.load.status ? `${LOAD_LABEL[m.load.status]} (×${m.load.ratio?.toLocaleString('id-ID')})` : 'Belum bisa dinilai'} />
        <Row label="Aerobic base" value={v === 'better' ? 'Tampak meningkat' : v === 'worse' ? 'Tampak menurun' : v === 'mixed' ? 'Belum terlihat jelas' : 'Data belum cukup'} />
      </div>
    </Card>
  )
}

export function StrengthCard({ home, last }: { home: HomeReport; last: StrengthSession | null }) {
  const { strengthDone, strengthTarget } = home.week
  return (
    <Card title="Strength" icon={<Dumbbell size={14} aria-hidden />} action={more(['training', 'strength'], 'Buka')}>
      <div className="space-y-2" data-home-strength>
        <Row label="Minggu ini" value={strengthTarget ? `${strengthDone} dari ${strengthTarget} sesi` : `${strengthDone} sesi`} pct={strengthTarget ? (strengthDone / strengthTarget) * 100 : null} />
        <p className="text-xs text-ink-2">{last ? `Terakhir: ${formatDate(last.date)} · ${last.name} · ${doneSets(last)} set` : 'Belum ada sesi strength tercatat.'}</p>
      </div>
    </Card>
  )
}

export function StartCard() {
  const steps: { label: string; hint: string; to: string[] }[] = [
    { label: 'Import riwayat lari', hint: 'Arsip Strava (ZIP) dan/atau GPX dari Zepp', to: ['runs', 'import'] },
    { label: 'Buat program latihan', hint: 'Tanggal lomba, hari lari, target', to: ['training', 'plan'] },
  ]
  return (
    <Card title="Mulai di sini" icon={<Rocket size={14} aria-hidden />}>
      <ol className="space-y-2" data-home-start>
        {steps.map((s, i) => (
          <li key={s.label}>
            <a href={go(s.to)} className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-volt text-xs font-semibold text-volt-ink">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{s.label}</span>
                <span className="block text-xs text-ink-3">{s.hint}</span>
              </span>
              <ArrowRight size={16} className="text-ink-3" aria-hidden />
            </a>
          </li>
        ))}
      </ol>
    </Card>
  )
}

/** Penanda cedera aktif (10B) — dicatat pengguna di Kesehatan › Cedera. */
export function InjuryChip({ injuries }: { injuries: { id: string; name: string; day: number }[] }) {
  const first = injuries[0]!
  return (
    <a href={injuries.length === 1 ? hrefFor('health', 'injury', first.id) : hrefFor('health', 'injury')} className="flex items-center gap-3 rounded-2xl border border-warn/40 bg-warn/10 px-3 py-2" data-home-injury>
      <Bandage size={18} className="shrink-0 text-warn" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">
          Cedera aktif: {first.name} · hari ke-{first.day}
          {injuries.length > 1 ? ` (+${injuries.length - 1})` : ''}
        </p>
        <p className="text-xs text-ink-2">Ikuti saran dokter/fisio · lihat grafik nyeri</p>
      </div>
      <ArrowRight size={16} className="shrink-0 text-ink-3" aria-hidden />
    </a>
  )
}
