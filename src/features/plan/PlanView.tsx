import { Check, ChevronLeft, ChevronRight, Flag, Info, ListChecks, Pencil, SkipForward, Trash2, TriangleAlert, Undo2 } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import {
  daysBetween,
  DAY_LONG,
  dayOfWeek,
  deletePlan,
  adjustedLabel,
  effectiveStatus,
  formatDuration,
  formatPaceRange,
  matchWorkouts,
  PHASE_LABEL,
  racePace,
  setWorkoutStatus,
  weekSummaries,
  type EffectiveStatus,
  type WorkoutMatch,
} from '../../modules/plan'
import { getDb } from '../../modules/storage'
import type { Activity, PlanWorkout, StrengthSession, TrainingPlan } from '../../modules/storage/types'
import { templateById } from '../../modules/strength'
import { weekStart } from '../../modules/training'
import { PHASE_TONE } from './PlanPreview'

interface Props {
  plan: TrainingPlan
  workouts: PlanWorkout[]
  activities: Activity[]
  strength: StrengthSession[]
  today: string
  onEdit: () => void
}

const km = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`
const STATUS: Record<EffectiveStatus, { label: string; tone: string }> = {
  done: { label: 'Selesai', tone: 'bg-ok/15 text-ok' },
  skipped: { label: 'Dilewati', tone: 'bg-line text-ink-2' },
  adjusted: { label: 'Disesuaikan', tone: 'bg-line text-ink-2' },
  missed: { label: 'Belum tercatat', tone: 'bg-warn/15 text-warn' },
  planned: { label: 'Rencana', tone: 'bg-line text-ink-2' },
}

export function PlanView({ plan, workouts, activities, strength, today, onEdit }: Props) {
  const matches = useMemo(() => matchWorkouts(workouts, activities, strength), [workouts, activities, strength])
  const summaries = useMemo(() => weekSummaries(workouts, activities, matches, today), [workouts, activities, matches, today])
  const weeks = summaries.map((s) => s.week)
  const curWeek = weekStart(today)
  const initialIdx = Math.max(0, weeks.indexOf(curWeek) >= 0 ? weeks.indexOf(curWeek) : weeks.findIndex((w) => w > curWeek))
  const [idx, setIdx] = useState(initialIdx)
  const [deleting, setDeleting] = useState(false)
  const closeDelete = useCallback(() => setDeleting(false), [])
  const i = Math.min(idx, Math.max(0, weeks.length - 1))
  const sum = summaries[i]
  const days = workouts.filter((w) => w.week === sum?.week)
  const upcoming = plan.races.filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date))
  const holds = plan.holds.filter((h) => h.week === curWeek)
  const recentDone = plan.races.filter((r) => r.date < today && daysBetween(r.date, today) <= 30).sort((a, b) => b.date.localeCompare(a.date))
  const finished = !upcoming.length

  return (
    <div className="space-y-3" data-plan-view>
      <Card
        title="Program"
        icon={<Flag size={14} aria-hidden />}
        action={
          <button type="button" onClick={onEdit} className="inline-flex items-center gap-1 text-xs font-medium text-volt">
            <Pencil size={12} aria-hidden /> Ubah / susun ulang
          </button>
        }
      >
        <a href={hrefFor('training', 'plan', 'season')} className="mb-3 flex items-center justify-between rounded-xl border border-volt/40 px-3 py-2 text-sm font-medium text-volt" data-season-link>
          <span>Timeline musim lomba</span>
          <span aria-hidden>→</span>
        </a>
        {finished ? (
          <p className="text-sm text-ink-2">Semua lomba di program ini sudah lewat. Susun ulang dengan lomba baru, atau hapus program.</p>
        ) : (
          <ul className="space-y-2" data-races>
            {upcoming.map((r) => {
              const d = daysBetween(today, r.date)
              const rp = racePace(r, plan.start.ref)
              return (
                <li key={r.id}>
                  <a href={hrefFor('training', 'plan', 'race', r.id)} className="flex items-center gap-3 rounded-xl bg-surface-2 p-3" data-race-link={r.id}>
                  <div className="grid w-14 shrink-0 place-items-center">
                    <span className="text-xl font-semibold tabular-nums text-ink">{d === 0 ? 'Hari ini' : d}</span>
                    {d > 0 && <span className="text-[10px] uppercase tracking-wide text-ink-3">hari lagi</span>}
                  </div>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 font-medium text-ink">
                      <span className="truncate">{r.name}</span>
                      <GoalBadge fun={r.goal === 'fun'} />
                    </p>
                    <p className="text-xs text-ink-2">
                      {formatDate(r.date)} · {r.distanceKm.toLocaleString('id-ID')} km
                      {r.targetSec ? ` · target ${formatDuration(r.targetSec)}` : ''}
                      {rp ? ` · ${r.targetSec ? '' : 'perkiraan '}${formatPaceRange([rp, rp])}` : ''}
                    </p>
                    <p className="text-xs font-medium text-volt">Rencana hari lomba →</p>
                  </div>
                  </a>
                </li>
              )
            })}
          </ul>
        )}
        {recentDone.length > 0 && (
          <ul className="mt-2 space-y-1" data-races-done>
            {recentDone.map((r) => (
              <li key={r.id}>
                <a href={hrefFor('training', 'plan', 'race', r.id)} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-xs" data-race-link={r.id}>
                  <span className="text-ink-2">
                    {r.name} · {formatDate(r.date)} · selesai
                  </span>
                  <span className="font-medium text-volt">Hasil →</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-ink-3">
          Titik awal: {km(plan.start.weeklyKm)}/minggu, terpanjang {km(plan.start.longestKm)} ({plan.start.source === 'strava' ? 'dari Strava' : 'diisi manual'}).
          {plan.start.ref ? ` Acuan pace: ${km(plan.start.ref.distanceKm)} ${formatDuration(plan.start.ref.timeSec)} (${formatDate(plan.start.ref.date)}).` : ' Tanpa acuan pace — pakai panduan effort.'}
        </p>
      </Card>

      {holds.map((h) => (
        <p key={h.week} role="status" data-hold className="flex gap-2 rounded-xl bg-warn/10 p-3 text-sm text-ink">
          <TriangleAlert size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden />
          <span>
            <b>Minggu {formatDate(h.week)}: volume ditahan</b> ({km(h.fromKm)} → {km(h.toKm)}). {h.reason}
          </span>
        </p>
      ))}

      {sum && (
        <Card>
          <div className="flex items-center justify-between gap-2">
            <button type="button" aria-label="Minggu sebelumnya" disabled={i === 0} onClick={() => setIdx(i - 1)} className="grid size-10 place-items-center rounded-lg border border-line text-ink-2 disabled:opacity-30">
              <ChevronLeft size={18} aria-hidden />
            </button>
            <div className="min-w-0 text-center" data-week-label>
              <p className="text-sm font-semibold text-ink">
                Minggu {i + 1} dari {weeks.length}
                {sum.week === curWeek ? ' · minggu ini' : ''}
              </p>
              <p className="text-xs text-ink-2">
                <span className={`mr-1 inline-block size-2 rounded-sm ${PHASE_TONE[sum.phase]}`} aria-hidden />
                {PHASE_LABEL[sum.phase]} · mulai {formatDate(sum.week)}
              </p>
            </div>
            <button type="button" aria-label="Minggu berikutnya" disabled={i >= weeks.length - 1} onClick={() => setIdx(i + 1)} className="grid size-10 place-items-center rounded-lg border border-line text-ink-2 disabled:opacity-30">
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          <p className="mt-2 text-center text-xs tabular-nums text-ink-2" data-week-volume>
            Rencana {km(sum.plannedKm)} · tercatat {sum.week <= today ? km(sum.actualKm) : '—'} · sesi kunci {sum.keyDone}/{sum.keyPlanned}
            {sum.strengthPlanned ? ` · strength ${sum.strengthDone}/${sum.strengthPlanned}` : ''}
          </p>
          {i !== initialIdx && (
            <button type="button" onClick={() => setIdx(initialIdx)} className="mx-auto mt-1 block text-xs font-medium text-volt">
              Kembali ke minggu ini
            </button>
          )}
          <ul className="mt-3 space-y-2" data-days>
            {days.map((w) => (
              <DayCard key={w.id} w={w} match={matches.get(w.id)} today={today} />
            ))}
          </ul>
        </Card>
      )}

      <Card title="Semua minggu" icon={<ListChecks size={14} aria-hidden />}>
        <details>
          <summary className="cursor-pointer text-sm text-ink-2">Rencana vs tercatat per minggu ({weeks.length})</summary>
          <table className="mt-2 w-full text-xs tabular-nums" data-weeks-table>
            <thead className="text-left text-ink-3">
              <tr>
                <th className="py-1 font-normal">Minggu</th>
                <th className="font-normal">Fase</th>
                <th className="text-right font-normal">Rencana</th>
                <th className="text-right font-normal">Tercatat</th>
                <th className="text-right font-normal">Kunci</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {summaries.map((s, k) => (
                <tr key={s.week} className={s.week === curWeek ? 'text-volt' : 'text-ink-2'}>
                  <td className="py-1.5">
                    <button type="button" onClick={() => setIdx(k)} className="underline-offset-2 hover:underline">
                      {formatDate(s.week)}
                    </button>
                  </td>
                  <td>{PHASE_LABEL[s.phase]}</td>
                  <td className="text-right">{s.plannedKm}</td>
                  <td className="text-right">{s.week <= today ? s.actualKm : '—'}</td>
                  <td className="text-right">
                    {s.keyDone}/{s.keyPlanned}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </Card>

      <Card title="Cara program disusun" icon={<Info size={14} aria-hidden />}>
        <ul className="list-disc space-y-1 pl-4 text-xs text-ink-2">
          <li>Volume naik paling banyak ±10% (atau 3 km) per minggu; tiap {plan.settings.recoveryEvery} minggu ada minggu ringan (±75%).</li>
          <li>Long run maksimal ±⅓ volume mingguan dan naik ≤ 2 km per minggu. Sesi berat (tempo/interval/pace lomba) tidak bersebelahan dengan long run.</li>
          <li>Menjelang lomba volume diturunkan (taper); setelah lomba ada minggu pemulihan.</li>
          <li>Strength tidak dijadwalkan di hari atau sehari sebelum long run/sesi berat, dan dikurangi menjelang lomba.</li>
          <li>Lari hasil import Strava di tanggal yang sama otomatis dianggap selesai. Bila minggu lalu tercatat &lt; 60% volume atau ≥ 2 sesi kunci terlewat, volume minggu ini ditahan — yang terlewat tidak dikejar.</li>
          <li>Pace adalah perkiraan dari lari acuan. Bila badan terasa berat, sakit, atau nyeri: kurangi atau istirahat — jadwal bisa disusun ulang kapan saja.</li>
        </ul>
      </Card>

      <button type="button" onClick={() => setDeleting(true)} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line py-2.5 text-sm text-ink-3">
        <Trash2 size={14} aria-hidden /> Hapus program
      </button>
      <BottomSheet open={deleting} title="Hapus program?" onClose={closeDelete}>
        <p className="text-sm text-ink-2">Seluruh jadwal & statusnya dihapus dari HP ini. Riwayat lari Strava dan sesi strength tidak tersentuh.</p>
        <button type="button" onClick={() => void deletePlan(getDb(), plan.id).then(closeDelete)} className="mt-4 w-full rounded-lg bg-bad px-3 py-2.5 text-sm font-semibold text-white">
          Hapus program
        </button>
      </BottomSheet>
    </div>
  )
}

function DayCard({ w, match, today }: { w: PlanWorkout; match: WorkoutMatch | undefined; today: string }) {
  const st = effectiveStatus(w, match, today)
  const s = STATUS[st]
  const isToday = w.date === today
  const tpl = w.strengthTemplateId ? templateById(w.strengthTemplateId) : undefined
  const set = (status: PlanWorkout['status']) => void setWorkoutStatus(getDb(), w.id, status)
  return (
    <li data-workout={w.kind} data-status={st} className={`rounded-xl p-3 ${isToday ? 'border border-volt/60 bg-volt/5' : 'bg-surface-2'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-ink-3">
            {DAY_LONG[dayOfWeek(w.date)]}, {formatDate(w.date)}
            {isToday ? ' · hari ini' : ''}
          </p>
          <p className="font-medium text-ink">
            {w.kind === 'strength' ? `Strength: ${tpl?.name ?? 'latihan kekuatan'}` : w.title}
            {w.distanceKm !== null ? ` · ${km(w.distanceKm)}` : ''}
            {w.key && w.kind !== 'race' ? <span className="ml-1.5 rounded bg-volt/15 px-1 text-[10px] font-semibold uppercase text-volt">kunci</span> : null}
          </p>
          <p className="text-xs text-ink-2">{w.paceSec ? `${formatPaceRange(w.paceSec)} (perkiraan) · ${w.effort}` : w.effort}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${s.tone}`}>{s.label}</span>
      </div>
      <p className="mt-1.5 text-xs text-ink-2">{w.description}</p>
      {w.adjustment?.decision === 'applied' && (
        <p className="mt-1.5 rounded-lg bg-surface px-2 py-1 text-xs text-ink" data-adjusted>
          ↳ Disesuaikan: {adjustedLabel(w.adjustment)} · {w.adjustment.reason}
        </p>
      )}
      {match && (
        <p className="mt-1.5 text-xs text-ok" data-match>
          ✓ {match.by === 'activity' ? `Strava: ${match.label}${match.km !== null ? ` · ${km(match.km)}` : ''}` : `Sesi strength: ${match.label}`}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {w.kind === 'strength' && st !== 'done' && w.date >= today && (
          <a href={hrefFor('training', 'strength')} className="rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-2">
            Buka Strength
          </a>
        )}
        {w.status === 'planned' && !match && (
          <>
            <button type="button" onClick={() => set('done')} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink">
              <Check size={12} aria-hidden /> Selesai
            </button>
            <button type="button" onClick={() => set('skipped')} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-2">
              <SkipForward size={12} aria-hidden /> Lewati
            </button>
          </>
        )}
        {w.status !== 'planned' && (
          <button type="button" onClick={() => set('planned')} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-2">
            <Undo2 size={12} aria-hidden /> Batalkan tanda
          </button>
        )}
      </div>
    </li>
  )
}

export function GoalBadge({ fun }: { fun: boolean }) {
  return fun ? (
    <span className="shrink-0 rounded bg-sky-400/15 px-1.5 text-[10px] font-semibold uppercase text-sky-300" data-goal-badge="fun">Santai</span>
  ) : (
    <span className="shrink-0 rounded bg-volt/15 px-1.5 text-[10px] font-semibold uppercase text-volt" data-goal-badge="pb">PB</span>
  )
}
