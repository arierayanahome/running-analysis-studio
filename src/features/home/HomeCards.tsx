import { ArrowRight, Bandage, BarChart3, Flag, Rocket, TrendingUp } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { hrefFor, type RouteName } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { formatPace } from '../../modules/journal'
import { formatRaceTime, groupInsights, reminderLabel, targetBadge, type HomeReport, type HomeRace, type Insight } from '../../modules/insights'
import { CONFIDENCE_LABEL, LOAD_LABEL, type Confidence, type MonthlyReport } from '../../modules/streams'
import type { FitnessSummary, MonthlyVolume, WeekVolume, YearlyVolume } from '../../modules/training'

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
export interface RaceDone {
  id: string
  name: string
  date: string
  source?: 'plan' | 'calendar'
  fun?: boolean
  timeSec?: number | null
  vsTargetSec?: number | null
  found?: boolean
}

/** 13C: "−4:00 dari target" / "+1:30 dari target" / "tepat target". */
export function vsTargetText(sec: number): string {
  if (Math.abs(sec) < 1) return 'tepat target'
  return `${sec < 0 ? '−' : '+'}${formatRaceTime(Math.abs(sec))} dari target`
}

export function RaceDoneChip({ race, flat = false }: { race: RaceDone; flat?: boolean }) {
  // 13C: review otomatis — waktu & selisih target bila lari lomba ketemu
  const line = !race.found
    ? 'Belum ada lari yang cocok — import untuk melihat hasil'
    : race.timeSec
      ? `${formatRaceTime(race.timeSec)}${race.vsTargetSec != null && !race.fun ? ` · ${vsTargetText(race.vsTargetSec)}` : ''}`
      : 'Lihat hasil & rencana vs aktual per km'
  const tone = race.found && race.vsTargetSec != null && !race.fun ? (race.vsTargetSec <= 0 ? 'text-ok' : 'text-ink-2') : 'text-ink-2'
  return (
    <a href={hrefFor('training', 'plan', 'race', race.id)} className={flat ? 'flex items-center gap-3 py-2' : 'flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2'} data-home-race-done={race.source ?? 'plan'} data-race-found={race.found ? '1' : '0'}>
      <Flag size={18} className="shrink-0 text-ok" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{race.name} selesai</p>
        <p className={`truncate text-xs tabular-nums ${tone}`} data-home-race-review>
          {line}
        </p>
      </div>
      <ArrowRight size={16} className="shrink-0 text-ink-3" aria-hidden />
    </a>
  )
}

export function RaceChip({ race, flat = false }: { race: HomeRace; flat?: boolean }) {
  // 10J: dua baris di kiri (nama · jarak, hari lagi · tanggal) + badge target di kanan ("sub-30" & pace)
  const pace = race.targetSec ? race.targetSec / race.distanceKm : null
  const fun = race.goal === 'fun'
  return (
    <a
      href={race.daysLeft <= 14 ? hrefFor('training', 'plan', 'race', race.id) : race.source === 'calendar' ? hrefFor('training', 'plan', 'races') : hrefFor('training', 'plan')}
      className={flat ? 'flex items-center gap-3 py-2' : 'flex items-center gap-3 rounded-2xl border border-volt/30 bg-volt/10 py-2 pl-3 pr-2'}
      data-home-race
      data-race-source={race.source}
    >
      <Flag size={18} className="shrink-0 text-volt" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">
          {race.name} · {n1(race.distanceKm)} km
        </p>
        <p className="truncate text-xs text-ink-2">
          {race.daysLeft === 0 ? 'Hari ini' : `${race.daysLeft} hari lagi`} · {formatDate(race.date)}
          {race.startTime ? ` · start ${race.startTime}` : ''}
        </p>
        {race.reminder && (
          <p className="truncate text-xs text-ink" data-home-race-reminder>
            {race.reminder}
          </p>
        )}
        {race.daysLeft <= 14 && (
          <p className="text-xs font-medium text-volt" data-home-race-plan>
            Rencana pacing & checklist race week →
          </p>
        )}
      </div>
      <div
        className={`shrink-0 rounded-xl border bg-surface px-2.5 py-1 text-center ${race.targetSec && !fun ? 'border-volt/50' : 'border-line'}`}
        data-home-race-target={race.targetSec ? targetBadge(race.targetSec) : 'none'}
        data-goal={race.goal}
        aria-label={race.targetSec && pace ? `Target ${formatRaceTime(race.targetSec)}, pace ${formatPace(pace)} per km${fun ? ', santai' : ''}` : 'Target belum diisi'}
      >
        <p className={`text-[15px] font-semibold leading-tight tabular-nums ${race.targetSec && !fun ? 'text-volt' : 'text-ink'}`}>{race.targetSec ? targetBadge(race.targetSec) : '—'}</p>
        <p className="text-[10px] leading-tight text-ink-2 tabular-nums">{pace ? `${formatPace(pace)}/km${fun ? ' · santai' : ''}` : 'target'}</p>
      </div>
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

/** sub: baris keterangan kecil (10M); undefined = tanpa baris, null = baris kosong (supaya tinggi kotak antar-tab sama) */
function Mini({ label, value, sub, wrap = false }: { label: string; value: string; sub?: string | null; wrap?: boolean }) {
  return (
    <div className="rounded-xl bg-surface-2 px-1 py-2">
      <p className="truncate text-[10px] text-ink-3" title={label}>
        {label}
      </p>
      <p className="truncate text-sm font-medium tabular-nums text-ink">{value}</p>
      {sub !== undefined && (
        <p className={`${wrap ? 'line-clamp-2' : 'truncate'} min-h-[2lh] text-[10px] leading-tight text-ink-3`} title={sub ?? undefined} data-mini-sub>
          {sub ?? '\u00a0'}
        </p>
      )}
    </div>
  )
}

const TONE_DOT: Record<Insight['tone'], string> = { ok: 'bg-ok', warn: 'bg-warn', info: 'bg-line-strong' }
const CONF_TONE: Record<Confidence, string> = { high: 'border-ok/40 text-ok', medium: 'border-warn/40 text-warn', low: 'border-line text-ink-3' }

/** Daftar insight (popup di menu header). 15A: dikelompokkan — Perlu perhatian · Info · Pengingat (satu baris, tidak dihitung di badge). */
export function InsightList({ insights, hasRuns }: { insights: Insight[]; hasRuns: boolean }) {
  const g = groupInsights(insights)
  const card = (i: Insight) => {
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
  }
  const head = (id: string, label: string, n: number, note?: string) => (
    <p className="mb-1.5 mt-3 px-0.5 text-[10.5px] font-medium uppercase tracking-wider text-ink-3 first:mt-0" data-insight-group={id}>
      {label} · {n}
      {note && <span className="ml-1 normal-case tracking-normal">— {note}</span>}
    </p>
  )
  const cards = g.attention.length + g.info.length
  return (
    <>
      {cards === 0 && (
        <p className="text-sm text-ink-2" data-home-insights-empty>
          {hasRuns ? 'Tidak ada catatan penting saat ini — volume & program terlihat wajar.' : 'Insight muncul setelah ada riwayat lari.'}
        </p>
      )}
      <div data-home-insights>
        {g.attention.length > 0 && (
          <>
            {head('attention', 'Perlu perhatian', g.attention.length)}
            <ul className="space-y-2">{g.attention.map(card)}</ul>
          </>
        )}
        {g.info.length > 0 && (
          <>
            {head('info', 'Info', g.info.length)}
            <ul className="space-y-2">{g.info.map(card)}</ul>
          </>
        )}
        {g.reminders.length > 0 && (
          <>
            {head('reminders', 'Pengingat', g.reminders.length, 'tidak dihitung di badge')}
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {g.reminders.map((i) => (
                <li key={i.id} data-insight={i.id} data-tone={i.tone} data-reminder>
                  <a href={i.to ? go(i.to) : undefined} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm text-ink" title={i.text}>
                    <span className="min-w-0 truncate">{reminderLabel(i)}</span>
                    <span className="shrink-0 text-xs text-ink-3">{i.to ? `${REMINDER_DEST[i.to[0]!] ?? 'Buka'} ›` : ''}</span>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {cards > 0 && <p className="mt-2 text-[11px] text-ink-3">Hanya temuan berkeyakinan sedang/tinggi. Patokan umum, bukan diagnosis.</p>}
    </>
  )
}

const REMINDER_DEST: Record<string, string> = { health: 'Kesehatan', settings: 'Setelan' }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const mon = (ym: string) => MON[Number(ym.slice(5, 7)) - 1]!

const MONTH_KEY = 'rt40-month-pick'
const MONTH_FULL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

/** Bulan bawaan kartu Progres: pilihan tersimpan bila masih ada di daftar, lalu bulan lalu, lalu bulan terbaru yang ada larinya. */
function defaultMonth(months: readonly string[], today: string): string | null {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(MONTH_KEY) : null
  if (saved && months.includes(saved)) return saved
  const y = Number(today.slice(0, 4))
  const m = Number(today.slice(5, 7))
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
  return months.includes(prev) ? prev : (months[0] ?? null)
}

/** Progres bulanan (10J): pilih bulan lewat dropdown — jarak, volume vs 3 bulan, aerobic base. */
export function MonthCard({ months, report, today }: { months: readonly string[]; report: (ym: string) => MonthlyReport; today: string }) {
  const [ym, setYm] = useState<string | null>(() => defaultMonth(months, today))
  const pick = ym && months.includes(ym) ? ym : defaultMonth(months, today)
  const m = useMemo(() => (pick ? report(pick) : null), [pick, report])
  if (!m || !pick) return null
  const v = m.aerobic.verdict
  const choose = (next: string) => {
    setYm(next)
    try {
      localStorage.setItem(MONTH_KEY, next)
    } catch {
      /* hanya berlaku sesi ini */
    }
  }
  const title = (
    <span className="flex items-center gap-1">
      Progres
      <select
        value={pick}
        onChange={(e) => choose(e.target.value)}
        aria-label="Pilih bulan"
        className="-my-1.5 h-8 rounded-lg border border-line bg-surface-2 px-1.5 text-[13px] font-semibold normal-case tracking-normal text-ink"
        data-month-select
      >
        {months.map((x) => (
          <option key={x} value={x}>
            {MONTH_FULL[Number(x.slice(5, 7)) - 1]} {x.slice(0, 4)}
            {x === today.slice(0, 7) ? ' (berjalan)' : ''}
          </option>
        ))}
      </select>
    </span>
  )
  return (
    <Card title={title} icon={<TrendingUp size={14} aria-hidden />} action={more(['runs', 'progress'])}>
      <div className="space-y-2 text-sm" data-home-month={pick}>
        <Row label="Jarak" value={`${n1(m.current.km)} km · ${m.current.runs} lari`} sub={m.partial ? 'Bulan masih berjalan' : undefined} />
        <Row label={`Volume vs ${m.load.baseMonths || 3} bln`} value={m.load.status ? `${LOAD_LABEL[m.load.status]} (×${m.load.ratio?.toLocaleString('id-ID')})` : 'Belum bisa dinilai'} />
        <Row label="Aerobic base" value={v === 'better' ? 'Tampak meningkat' : v === 'worse' ? 'Tampak menurun' : v === 'mixed' ? 'Belum terlihat jelas' : 'Data belum cukup'} />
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

// ---------- Volume lari (10I): Minggu ini + Mileage bulanan + tahunan dalam satu kartu ----------

export type VolumeView = 'week' | 'month' | 'year'
const VIEW_KEY = 'rt40-volume-view'
const VIEW_LABEL: Record<VolumeView, string> = { week: 'Mingguan', month: 'Bulanan', year: 'Tahunan' }
const readView = (): VolumeView => {
  const v = typeof localStorage !== 'undefined' ? localStorage.getItem(VIEW_KEY) : null
  return v === 'month' || v === 'year' ? v : 'week'
}
const signed = (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : '±'}${n1(Math.abs(d))} km`

/** Batang sederhana; batang terakhir (periode berjalan) disorot. */
function Bars({ items, label, note, highlight }: { items: { key: string; km: number; runs: number; tick: string; title: string }[]; label: string; note: string; highlight: number }) {
  const max = Math.max(1, ...items.map((m) => m.km))
  return (
    <div>
      <div className="flex h-16 items-end gap-1" aria-label={label} data-volume-bars={items.length}>
        {items.map((m, i) => (
          <span key={m.key} className="flex h-full flex-1 flex-col items-center justify-end" title={m.title} data-volume-bar={m.key}>
            <span className={`w-full rounded-t ${i === highlight ? 'bg-volt/50' : 'bg-line-strong'}`} style={{ height: `${Math.max(2, (m.km / max) * 100)}%` }} />
          </span>
        ))}
      </div>
      <p className="mt-1 flex justify-between text-[10px] text-ink-3">
        {items.map((m) => (
          <span key={m.key} className="flex-1 whitespace-nowrap text-center">
            {m.tick}
          </span>
        ))}
      </p>
      <p className="mt-1 text-[10px] text-ink-3">{note}</p>
    </div>
  )
}

function WeekView({ home, fitness, hasPlan, weeks }: { home: HomeReport; fitness: FitnessSummary; hasPlan: boolean; weeks: WeekVolume[] }) {
  const { recap, strengthDone, strengthTarget, from, to } = home.week
  const end = new Date(Date.parse(`${to}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  const c = recap.counts
  const ref = recap.plannedKm ?? fitness.avg4Km
  const pct = ref ? Math.round((recap.actualKm / ref) * 100) : null
  // 10J: susunan sama dengan Bulanan/Tahunan (angka besar · satu baris keterangan · 3 kotak · 12 batang) supaya tinggi kartu tetap
  return (
    <div className="space-y-3" data-home-week>
      <div>
        <p className="text-xs text-ink-2">
          Minggu ini · {dd(from)}–{dd(end)}
        </p>
        <p className="text-2xl font-semibold tabular-nums text-ink" data-week-km>
          {n1(recap.actualKm)} km
        </p>
        <p className="truncate text-xs text-ink-2" data-week-ref>
          {ref ? `${pct}% dari ${n1(ref)} km ${recap.plannedKm !== null ? 'rencana program' : 'rata-rata 4 minggu'}` : `${recap.runs.filter((x) => x.km > 0).length} lari · belum ada pembanding`}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        {/* 10M: jumlah lari nyata + sesi program terpisah (lari di hari tanpa jadwal tetap terhitung); porsi santai hanya bila ≥ 50% km berjenis */}
        <div data-week-runs={recap.runs.filter((x) => x.km > 0).length}>
          {/* 11N: "program 2/2 · +3 tambahan" — sesi program yang dijalani + lari di hari tanpa jadwal */}
          <Mini
            wrap
            label="Lari"
            value={String(recap.runs.filter((x) => x.km > 0).length)}
            sub={hasPlan && c.planned > 0 ? `program ${c.done}/${c.planned}${c.upcoming ? ` · ${c.upcoming} nanti` : ''}${recap.extras.length ? ` · +${recap.extras.length} tambahan` : ''}` : null}
          />
        </div>
        <Mini label="Strength" value={strengthTarget ? `${strengthDone}/${strengthTarget}` : String(strengthDone)} sub={strengthTarget ? 'sesi program' : null} />
        <div data-week-easy={recap.mix.easyPct ?? ''}>
          <Mini
            wrap
            label="Porsi santai (km)"
            value={recap.mix.easyPct !== null ? `${recap.mix.easyPct}%` : '—'}
            sub={recap.mix.totalRuns ? `${recap.mix.easyPct !== null ? 'dari' : 'jenis diketahui'} ${recap.mix.typedRuns}/${recap.mix.totalRuns} lari · ideal 75–80%` : null}
          />
        </div>
      </div>
      <Bars
        label="Mileage 12 minggu terakhir"
        note="12 minggu · minggu ini masih berjalan"
        highlight={weeks.length - 1}
        items={weeks.map((w, i) => ({ key: w.week, km: w.km, runs: w.runs, tick: i % 3 === (weeks.length - 1) % 3 ? dd(w.week) : '', title: `Minggu ${dd(w.week)}: ${n1(w.km)} km · ${w.runs} lari` }))}
      />
    </div>
  )
}

/** Paket S: angka "Kondisi lari" (4 minggu / 8 minggu terakhir) sebagai satu baris di bawah grafik Volume — kartunya sendiri dilepas. */
function FitnessStrip({ s }: { s: FitnessSummary }) {
  const cells: [string, string][] = [
    ['Km/minggu', s.avg4Km !== null ? `${n1(s.avg4Km)} km` : '—'],
    ['Lari/minggu', s.runsPerWeek4 !== null ? `${n1(s.runsPerWeek4)}×` : '—'],
    ['Terjauh', s.longest8 ? `${n1(s.longest8.km)} km` : '—'],
    ['Pace tipikal', s.typicalPaceSec !== null ? formatPace(s.typicalPaceSec) : '—'],
  ]
  return (
    <div className="border-t border-line pt-2.5" data-home-fitness>
      <div className="grid grid-cols-4 gap-1.5">
        {cells.map(([l, v]) => (
          <div key={l} className="min-w-0" data-fitness-cell={l}>
            <p className="truncate text-[10px] text-ink-3">{l}</p>
            <p className="truncate text-[13px] font-semibold tabular-nums text-ink">{v}</p>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[10px] text-ink-3">
        Rata-rata 4 minggu · terjauh 8 minggu ·{' '}
        <a href={hrefFor('runs', 'progress')} className="font-medium text-volt" data-fitness-detail>
          Detail kondisi →
        </a>
      </p>
    </div>
  )
}

function MonthView({ v }: { v: MonthlyVolume }) {
  const diff = r1d(v.current.km - v.lastSameDay.km)
  return (
    <div className="space-y-3" data-home-monthly-km>
      <div>
        <p className="text-xs text-ink-2">
          {mon(v.current.ym)} {v.current.ym.slice(0, 4)}
        </p>
        <p className="text-2xl font-semibold tabular-nums text-ink" data-month-km>
          {n1(v.current.km)} km
        </p>
        <p className="truncate text-xs text-ink-2">
          {v.current.runs} lari · s.d. tgl {v.dayOfMonth}
          {v.lastSameDay.runs > 0 || v.lastFull.runs > 0 ? ` · ${signed(diff)} vs ${mon(v.lastSameDay.ym)}` : ''}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Mini label={`${mon(v.lastSameDay.ym)} s.d. tgl ${v.dayOfMonth}`} value={`${n1(v.lastSameDay.km)} km`} sub={null} />
        <Mini label={`${mon(v.lastFull.ym)} penuh`} value={`${n1(v.lastFull.km)} km`} sub={null} />
        <Mini label="Rata-rata 3 bln" value={v.avg3Km !== null ? `${n1(v.avg3Km)} km` : '—'} sub={null} />
      </div>
      <Bars
        label="Mileage 12 bulan terakhir"
        note="12 bulan · bulan ini masih berjalan"
        highlight={v.months.length - 1}
        items={v.months.map((m, i) => ({ key: m.ym, km: m.km, runs: m.runs, tick: i % 2 === (v.months.length - 1) % 2 ? mon(m.ym) : '', title: `${mon(m.ym)} ${m.ym.slice(0, 4)}: ${n1(m.km)} km · ${m.runs} lari` }))}
      />
    </div>
  )
}

function YearView({ y, today }: { y: YearlyVolume; today: string }) {
  const cur = Number(today.slice(5, 7)) - 1
  const day = `${Number(today.slice(8, 10))} ${SHORT[cur]}`
  const avgMonth = y.current.runs ? r1d(y.current.km / (cur + 1)) : null
  return (
    <div className="space-y-3" data-home-yearly-km>
      <div>
        <p className="text-xs text-ink-2">Tahun {y.year}</p>
        <p className="text-2xl font-semibold tabular-nums text-ink" data-year-km>
          {n1(y.current.km)} km
        </p>
        <p className="truncate text-xs text-ink-2">
          {y.current.runs} lari · s.d. {day}
          {y.lastSameDay ? ` · ${signed(r1d(y.current.km - y.lastSameDay.km))} vs ${Number(y.year) - 1}` : ''}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Mini label={`${Number(y.year) - 1} s.d. ${day}`} value={y.lastSameDay ? `${n1(y.lastSameDay.km)} km` : '—'} sub={null} />
        <Mini label={`${Number(y.year) - 1} penuh`} value={y.lastFull ? `${n1(y.lastFull.km)} km` : '—'} sub={null} />
        <Mini label="Rata-rata / bln" value={avgMonth !== null ? `${n1(avgMonth)} km` : '—'} sub={null} />
      </div>
      <Bars
        label={`Mileage per bulan ${y.year}`}
        note={`Jan–Des ${y.year} · ${SHORT[cur]} masih berjalan`}
        highlight={cur}
        items={y.months.map((m, i) => ({ key: m.ym, km: m.km, runs: m.runs, tick: i % 2 === 0 ? mon(m.ym) : '', title: `${mon(m.ym)} ${y.year}: ${n1(m.km)} km · ${m.runs} lari` }))}
      />
    </div>
  )
}

export function VolumeCard(p: { home: HomeReport; fitness: FitnessSummary; hasPlan: boolean; monthly: MonthlyVolume; weeks: WeekVolume[]; yearly: YearlyVolume; dupes?: readonly string[]; today: string }) {
  const [view, setView] = useState<VolumeView>(readView)
  const pick = (v: VolumeView) => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      /* penyimpanan penuh/terkunci: pilihan berlaku sesi ini saja */
    }
  }
  return (
    <Card title="Volume lari" icon={<BarChart3 size={14} aria-hidden />} action={more(view === 'week' ? ['runs'] : ['runs', 'progress', 'volume'], view === 'week' ? 'Rekap' : 'Detail')}>
      <div role="tablist" aria-label="Periode volume" className="mb-3 flex rounded-xl bg-surface-2 p-0.5" data-volume-tabs>
        {(['week', 'month', 'year'] as VolumeView[]).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => pick(v)} className={`h-9 flex-1 rounded-lg text-xs font-medium ${view === v ? 'bg-volt text-volt-ink' : 'text-ink-2'}`} data-volume-tab={v}>
            {VIEW_LABEL[v]}
          </button>
        ))}
      </div>
      {/* 10J: ketiga tampilan bersusunan sama (keterangan satu baris, label kotak satu baris) → tinggi kartu tidak berubah saat ganti tab */}
      <div data-volume-view={view}>
        {view === 'week' && <WeekView home={p.home} fitness={p.fitness} hasPlan={p.hasPlan} weeks={p.weeks} />}
        {view === 'month' && <MonthView v={p.monthly} />}
        {view === 'year' && <YearView y={p.yearly} today={p.today} />}
      </div>
      {/* Paket S: sama di ketiga tab (kondisi 4/8 minggu terakhir), jadi tinggi kartu tetap */}
      <div className="mt-3">
        <FitnessStrip s={p.fitness} />
      </div>
      {!!p.dupes?.length && (
        <p className="mt-2 rounded-lg bg-warn/10 px-2.5 py-1.5 text-[11px] leading-snug text-warn" data-volume-dupes={p.dupes.length}>
          Kemungkinan lari dobel: {p.dupes.slice(0, 3).map(dd).join(', ')}
          {p.dupes.length > 3 ? ` +${p.dupes.length - 3} hari` : ''} — jamnya tumpang tindih, km ikut terhitung 2×. Buka tanggalnya di kalender untuk menghapus salah satu.
        </p>
      )}
    </Card>
  )
}
