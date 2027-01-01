/** 12C: progres program — minggu X/N, kepatuhan, km rencana vs aktual, skor disiplin, review Senin, coach adaptif. Paket T: progres + disiplin satu kartu. */
import { CalendarCheck, Flag, TrendingUp } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { FoldCard } from '../../components/ui/FoldCard'
import { formatDate } from '../../lib/format'
import { addDays, DISCIPLINE_WEIGHTS, daysBetween, disciplineTip, offerInput, rebuildPlan, VERDICT_LABEL, verdictLabel, type Offer, type Verdict, type WeekDiscipline } from '../../modules/plan'
import { getDb, newId, useLiveQuery } from '../../modules/storage'
import type { PlanHold, PlanWorkout, TrainingPlan } from '../../modules/storage/types'
import { weekStart } from '../../modules/training'
import { loadProgramStatus } from './programStatus'
import { VerdictCard } from './VerdictCard'

const TONE: Record<Verdict, string> = { 'on-track': 'text-ok', watch: 'text-warn', adjust: 'text-bad' }
const scoreTone = (s: number | null) => (s === null ? 'text-ink-3' : s >= 85 ? 'text-ok' : s >= 70 ? 'text-volt' : s >= 50 ? 'text-warn' : 'text-bad')
const fmtKm = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** Terapkan tawaran coach (di luar render: memakai waktu sekarang). */
async function applyOffer(id: Offer['id'], plan: TrainingPlan, today: string) {
  const input = offerInput(id, plan, today)
  if (!input) return
  await rebuildPlan(getDb(), plan, input, { newId, now: Date.now(), week: weekStart(today) })
}

const PARTS: { key: keyof WeekDiscipline['parts']; label: string }[] = [
  { key: 'sessions', label: 'Sesi selesai (kunci 2×)' },
  { key: 'prescription', label: 'Sesuai resep' },
  { key: 'accuracy', label: 'Tepat hari' },
  { key: 'extras', label: 'Strength & check-in' },
]

function Breakdown({ d }: { d: WeekDiscipline }) {
  return (
    <ul className="mt-1.5 space-y-1" data-discipline-breakdown>
      {PARTS.map((p) => {
        const w = DISCIPLINE_WEIGHTS[p.key]
        const v = Math.round(d.parts[p.key] * w)
        return (
          <li key={p.key} className="text-[11px] text-ink-2">
            <div className="flex justify-between">
              <span>{p.label}</span>
              <span className="tabular-nums">
                {v}/{w}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-surface">
              <div className="h-full rounded-full bg-volt" style={{ width: `${d.parts[p.key] * 100}%` }} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * 0.11.9: review & penilaian minggu lalu dalam satu kartu lipat di bawah sesi minggu ini.
 * Terbuka sendiri bila volume ditahan/diturunkan atau usulannya sudah dipilih (supaya bisa dibatalkan); penilaian yang menunggu pilihan tampil di atas jadwal (PlanView).
 */
export function LastWeekCard({ plan, verdict, workouts, today }: { plan: TrainingPlan; verdict: PlanHold | null; workouts: readonly PlanWorkout[]; today: string }) {
  const q = useLiveQuery(() => loadProgramStatus(today, true), [today, plan.id, plan.updatedAt])
  const d = q.status === 'ready' ? q.data?.discipline.last : null
  const last = d && d.week === addDays(weekStart(today), -7) ? d : null
  if (!last && !verdict) return null
  const kind = verdict?.verdict
  return (
    <FoldCard
      title="Minggu lalu"
      icon={<CalendarCheck size={14} aria-hidden />}
      hint={[last && `skor ${last.score ?? '—'}`, kind && verdictLabel(kind)].filter(Boolean).join(' · ')}
      open={kind === 'hold' || kind === 'down' || verdict?.status === 'applied' || verdict?.status === 'kept'}
      data-last-week
    >
      <div className="space-y-3">
        {last && (
          <div data-weekly-review>
            <p className="text-sm text-ink">
              Skor disiplin <b className={`tabular-nums ${scoreTone(last.score)}`}>{last.score ?? '—'}</b> · {last.label ?? 'belum dinilai'}
            </p>
            <p className="mt-0.5 text-xs text-ink-2">
              Sesi {last.done}/{last.counted} · lari {fmtKm(last.actualKm)} dari {fmtKm(last.plannedKm)} km rencana
            </p>
            <p className="mt-1 text-xs text-ink">{disciplineTip(last)}</p>
          </div>
        )}
        {verdict && <VerdictCard h={verdict} workouts={workouts} today={today} />}
      </div>
    </FoldCard>
  )
}

/**
 * Paket T: `part="alerts"` = paket minggu lomba (paling atas Jadwal, hanya bila relevan);
 * `part="progress"` = satu kartu lipat "Progres & disiplin" (di bawah sesi minggu ini; terbuka bila ada saran coach).
 */
export function ProgramProgress({ plan, today, part }: { plan: TrainingPlan; today: string; part: 'alerts' | 'progress' }) {
  const q = useLiveQuery(() => loadProgramStatus(today, true), [today, plan.id, plan.updatedAt])
  if (q.status !== 'ready' || !q.data) return null
  const { progress: p, discipline: d } = q.data
  const race = plan.races.filter((r) => r.date >= today && daysBetween(today, r.date) <= 7).sort((a, b) => a.date.localeCompare(b.date))[0]
  const cur = d.current
  if (part === 'alerts') {
    if (!race) return null
    return (
      <Card title="Paket minggu lomba" icon={<Flag size={14} aria-hidden />}>
        <div data-race-week={race.id}>
          <p className="text-sm text-ink">
            <b>{race.name}</b> · {daysBetween(today, race.date) === 0 ? 'hari ini' : `${daysBetween(today, race.date)} hari lagi`}
          </p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-ink-2">
            <li>Taper: volume turun, sesi cepat pendek tetap ada — jangan menambah km untuk "menebus".</li>
            <li>Tidur cukup 2 malam sebelum lomba (malam terakhir sering kurang nyenyak, wajar).</li>
            <li>Pakai sepatu, baju & sarapan yang sudah pernah dicoba — tidak ada yang baru di hari lomba.</li>
            <li>Cek perkiraan suhu: pacing per km bisa dilonggarkan untuk cuaca panas.</li>
          </ul>
          <a href={hrefFor('training', 'plan', 'race', race.id)} className="mt-2 block text-xs font-medium text-volt" data-race-week-link>
            Pacing per km, suhu & checklist lengkap →
          </a>
        </div>
      </Card>
    )
  }
  return (
    <FoldCard
      title="Progres & disiplin"
      icon={<TrendingUp size={14} aria-hidden />}
      hint={
        <>
          {p.adherence !== null && `sesi ${Math.round(p.adherence * 100)}% · `}
          <span className={TONE[p.verdict]} data-progress-verdict={p.verdict}>
            {VERDICT_LABEL[p.verdict]}
          </span>
        </>
      }
      open={p.offers.length > 0}
      data-progress-fold
    >
      <div data-program-progress={p.verdict} data-discipline>
        <div className="flex items-center gap-3">
          <div className="w-16 shrink-0 text-center">
            <p className={`text-3xl font-semibold tabular-nums ${scoreTone(cur?.score ?? null)}`} data-discipline-current>
              {cur?.score ?? '—'}
            </p>
            <p className="text-[10px] leading-tight text-ink-3">disiplin minggu ini</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink" data-progress-week>
              Minggu {p.weekNo} dari {p.totalWeeks} · {p.phaseLabel}
            </p>
            {p.goalLine && <p className="mt-0.5 truncate text-xs text-ink-2" data-progress-goal>{p.goalLine}</p>}
            <div className="mb-0.5 mt-2 flex justify-between text-[11px] text-ink-2">
              <span>Sesi selesai</span>
              <span className="tabular-nums" data-progress-adherence>
                {p.adherence === null ? '—' : `${Math.round(p.adherence * 100)}%`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-volt" style={{ width: `${(p.adherence ?? 0) * 100}%` }} />
            </div>
          </div>
        </div>
        {p.verdict !== 'on-track' && p.reasons.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-xs text-ink-2">
            {p.reasons.map((r) => (
              <li key={r}>• {r}</li>
            ))}
          </ul>
        )}
        {p.offers.length > 0 && (
          <div className="mt-2 rounded-lg border border-warn/40 bg-warn/10 p-2" data-progress-offers>
            <p className="text-xs font-medium text-warn">Saran coach</p>
            {p.offers.map((o) => (
              <div key={o.id} className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-xs text-ink-2">{o.text}</span>
                <button type="button" onClick={() => void applyOffer(o.id, plan, today)} className="shrink-0 rounded-lg bg-volt px-2.5 py-1.5 text-xs font-semibold text-volt-ink" data-progress-offer={o.id}>
                  {o.label}
                </button>
              </div>
            ))}
          </div>
        )}
        <WeekBoxes weeks={p.weeks} />
        <details className="mt-2" data-discipline-details>
          <summary className="cursor-pointer text-xs text-ink-3">Rincian skor & cara hitung</summary>
          <div className="mt-2 grid grid-cols-2 gap-2 text-center">
            <div>
              <p className={`text-xl font-semibold tabular-nums ${scoreTone(d.last?.score ?? null)}`} data-discipline-last>
                {d.last?.score ?? '—'}
              </p>
              <p className="text-[11px] text-ink-3">minggu lalu</p>
            </div>
            <div>
              <p className={`text-xl font-semibold tabular-nums ${scoreTone(d.total)}`} data-discipline-total>
                {d.total ?? '—'}
              </p>
              <p className="text-[11px] text-ink-3">total program</p>
            </div>
          </div>
          {(cur?.label ?? d.last?.label) && <p className="mt-1 text-center text-xs font-medium text-ink">{cur?.label ?? d.last?.label}</p>}
          {d.trend.length > 1 && (
            <div className="mt-2 flex items-end justify-center gap-2" data-discipline-trend={d.trend.length}>
              {d.trend.map((w) => (
                <div key={w.week} className="flex w-10 flex-col items-center">
                  <span className="text-[10px] tabular-nums text-ink-2">{w.score}</span>
                  <div className="mt-0.5 flex h-10 w-4 flex-col justify-end rounded-sm bg-surface-2">
                    <div className={`w-full rounded-sm ${w.score! >= 70 ? 'bg-volt' : w.score! >= 50 ? 'bg-warn' : 'bg-bad'}`} style={{ height: `${w.score}%` }} />
                  </div>
                  <span className="mt-0.5 text-[10px] text-ink-3">{formatDate(w.week).replace(/\s\d{4}$/, '')}</span>
                </div>
              ))}
            </div>
          )}
          {cur && cur.score !== null && (
            <>
              <p className="mt-2 text-[11px] font-medium text-ink-2">Rincian minggu ini</p>
              <Breakdown d={cur} />
              {cur.overVolume && <p className="mt-1 text-[11px] text-warn">Volume lari &gt; 110% rencana — lari tambahan tidak menambah skor; hati-hati menambah terus.</p>}
            </>
          )}
          <p className="mt-2 text-[11px] text-ink-3">
            50% sesi selesai (sesi kunci 2×) · 25% sesuai resep · 15% tepat hari (dipindah / dijalani di hari lain = setengah) · 10% strength & check-in. Sesi yang diubah jadi istirahat (sakit/sibuk/liburan) tidak dihitung; disesuaikan lewat check-in dihitung selesai. ≥85 Sangat disiplin · 70–84 Disiplin · 50–69 Cukup · &lt;50 Perlu dibenahi.
          </p>
        </details>
      </div>
    </FoldCard>
  )
}

type ProgWeek = { week: string; plannedKm: number; actualKm: number | null; current: boolean }

/**
 * Paket T: km tercatat / rencana per minggu sebagai kotak angka (dulu grafik batang yang hampir kosong untuk program pendek).
 * ≤ 6 minggu: kotak berbagi lebar. Lebih panjang: deret geser, minggu ini disorot & digulir ke tengah.
 */
function WeekBoxes({ weeks }: { weeks: readonly ProgWeek[] }) {
  const many = weeks.length > 6
  const cur = useRef<HTMLDivElement>(null)
  // di dalam kartu lipat: posisi baru bisa digulir setelah kartunya dibuka
  useEffect(() => {
    const el = cur.current
    if (!el || !many) return
    const center = () => el.scrollIntoView({ block: 'nearest', inline: 'center' })
    center()
    const fold = el.closest('details')
    fold?.addEventListener('toggle', center)
    return () => fold?.removeEventListener('toggle', center)
  }, [many])
  return (
    <div className={`mt-3 flex gap-1.5 ${many ? 'snap-x overflow-x-auto pb-1' : ''}`} data-progress-chart data-progress-weeks={weeks.length}>
      {weeks.map((w, i) => (
        <div
          key={w.week}
          ref={w.current ? cur : undefined}
          className={`${many ? 'w-[4.4rem] shrink-0 snap-center' : 'min-w-0 flex-1'} rounded-lg px-1 py-1.5 text-center ${w.current ? 'bg-surface-2 ring-1 ring-volt' : 'bg-surface-2/60'}`}
          title={`${formatDate(w.week)}: rencana ${fmtKm(w.plannedKm)} · tercatat ${w.actualKm === null ? '—' : fmtKm(w.actualKm)} km`}
          data-progress-week-box={w.current ? 'current' : i}
        >
          <p className="text-[10px] text-ink-3">Mg {i + 1}</p>
          <p className="truncate text-xs font-semibold tabular-nums text-ink">
            <span className={w.actualKm !== null && w.actualKm > w.plannedKm * 1.1 ? 'text-warn' : ''}>{w.actualKm === null ? '—' : fmtKm(w.actualKm)}</span>
            <span className="text-ink-3">/{fmtKm(w.plannedKm)}</span>
          </p>
          <p className="text-[10px] text-ink-3">km</p>
        </div>
      ))}
    </div>
  )
}
