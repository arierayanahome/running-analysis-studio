import { ArrowLeft, ArrowRight, BedDouble, CalendarClock, Check, ChevronLeft, Dumbbell, Footprints, Mountain, Zap, ChevronRight, Flag, Info, ListChecks, Pencil, Plus, Shuttlecock, SkipForward, Target, Trash2, TriangleAlert, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { hrefFor, navigate } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { clock, formatDate } from '../../lib/format'
import {
  saveHold,
  undoHold,
  daysBetween,
  DAY_LONG,
  dayOfWeek,
  deletePlan,
  adjustedLabel,
  SKIP_LABEL,
  effectiveStatus,
  formatDuration,
  formatPaceRange,
  GOAL_LABEL,
  activeWeekMode,
  applyWeekMode,
  editContext,
  canMove,
  moveDays,
  moveSession,
  swapPartner,
  blankSession,
  daysWithout,
  visibleRows,
  missedMoveDay,
  moveTo,
  saveWorkouts,
  sessionNote,
  undoWeekMode,
  WEEK_MODE,
  weekWarnings,
  type EditCtx,
  type WeekMode,
  matchWorkouts,
  setStrengthPlace,
  PHASE_LABEL,
  racePace,
  setNoAutoMatch,
  setWorkoutStatus,
  weekSummaries,
  type EffectiveStatus,
  type WorkoutMatch,
  addRaceWindow,
  planRemoveRace,
  removeRaceFromPlan,
} from '../../modules/plan'
import { AddRaceSheet } from './AddRaceSheet'
import { CalendarNotice, CalendarSend } from './CalendarSend'
import { PaceBasisCard } from './PaceBasisCard'
import { badmintonOn, NO_BADMINTON, readBadmintonPlan } from '../../modules/cross'
import { getDb, newId, useLiveQuery } from '../../modules/storage'
import { rowBadge, type RowBadge } from '../../modules/ringkas'
import { SkipSheet } from './SkipSheet'
import { useDragDays } from './useDragDays'
import type { Activity, PlanGoal, PlanRace, PlanWorkout, StrengthSession, TrainingPlan } from '../../modules/storage/types'
import { summaryLine, templateById, templateForPlace, templateSummary, withPlanSets } from '../../modules/strength'
import { StrengthSessionSheet } from '../strength/StrengthSessionSheet'
import { LastWeekCard, ProgramProgress } from './ProgramProgress'
import { hasPaceProposal, loadPaceBasis } from './paceBasis'
import { weekStart } from '../../modules/training'
import { PHASE_TONE } from './PlanPreview'
import { EditedBadge } from './EditedBadge'
import { NextRaceMapCard } from '../trainingmap/MapCards'
import { WorkoutEditSheet } from './WorkoutEditSheet'
import { VerdictCard } from './VerdictCard'

interface Props {
  plan: TrainingPlan
  workouts: PlanWorkout[]
  activities: Activity[]
  strength: StrengthSession[]
  today: string
  onEdit: () => void
  /** 12B: buat program baru (yang lama diarsipkan/dihapus di langkah terakhir) */
  onNew?: () => void
  /** 0.11.9: halaman "Kelola program" (#training/plan/program) */
  manage?: boolean
}

const km = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`
const STATUS: Record<EffectiveStatus, { label: string; tone: string }> = {
  done: { label: 'Selesai', tone: 'bg-ok/15 text-ok' },
  skipped: { label: 'Dilewati', tone: 'bg-line text-ink-2' },
  adjusted: { label: 'Disesuaikan', tone: 'bg-line text-ink-2' },
  missed: { label: 'Terlewat', tone: 'bg-warn/15 text-warn' },
  planned: { label: 'Rencana', tone: 'bg-line text-ink-2' },
}

export function PlanView({ plan, workouts, activities, strength, today, onEdit, onNew, manage = false }: Props) {
  const matches = useMemo(() => matchWorkouts(workouts, activities, strength), [workouts, activities, strength])
  const summaries = useMemo(() => weekSummaries(workouts, activities, matches, today), [workouts, activities, matches, today])
  const weeks = summaries.map((s) => s.week)
  const curWeek = weekStart(today)
  const initialIdx = Math.max(0, weeks.indexOf(curWeek) >= 0 ? weeks.indexOf(curWeek) : weeks.findIndex((w) => w > curWeek))
  const [idx, setIdx] = useState(initialIdx)
  const [deleting, setDeleting] = useState(false)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const closeAdd = useCallback(() => setAdding(false), [])
  const canAdd = useMemo(() => addRaceWindow(plan, workouts, today) !== null, [plan, workouts, today])
  const closeDelete = useCallback(() => setDeleting(false), [])
  const i = Math.min(idx, Math.max(0, weeks.length - 1))
  const sum = summaries[i]
  const days = workouts.filter((w) => w.week === sum?.week)
  // 12A: ubah sesi & mode minggu
  const ctx = useMemo(() => editContext(plan, today), [plan, today])
  const [editing, setEditing] = useState<PlanWorkout | null>(null)
  const [moveOnly, setMoveOnly] = useState(false)
  // 0.11.36: ketuk hari kosong → tambah sesi
  const [newSession, setNewSession] = useState<PlanWorkout | null>(null)
  const closeNew = useCallback(() => setNewSession(null), [])
  const addOn = (date: string) => {
    setUndo(null)
    setNewSession(blankSession(newId(), date, days))
  }
  // Paket G: daftar hari selalu ringkas; ketuk baris → popup kartu lengkap
  const [detailId, setDetailId] = useState<string | null>(null)
  const closeEdit = useCallback(() => setEditing(null), [])
  const warnings = useMemo(() => weekWarnings(days), [days])
  // 0.11.24: tahan & geser sesi ke hari lain
  const [undo, setUndo] = useState<{ text: string; ws: PlanWorkout[] } | null>(null)
  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 8000)
    return () => clearTimeout(t)
  }, [undo])
  const dragDaysOf = (id: string) => {
    const w = days.find((x) => x.id === id)
    return w && !matches.get(id) && canMove(w, days, today) ? moveDays(w, days, today) : []
  }
  const { listRef, drag } = useDragDays(dragDaysOf, (id, date) => {
    const w = days.find((x) => x.id === id)
    if (!w) return
    const other = swapPartner(w, date, days)
    void saveWorkouts(getDb(), moveSession(w, date, days, nowMs())).then(() =>
      setUndo({ text: other ? `${w.title} ditukar dengan ${other.title}` : `${w.title} dipindah ke ${DAY_LONG[dayOfWeek(date)]}`, ws: other ? [w, other] : [w] }),
    )
  })
  const dragged = drag ? days.find((x) => x.id === drag.id) : undefined
  const dragSwap = dragged && drag?.over ? swapPartner(dragged, drag.over, days) : undefined
  // 0.11.35: hari tanpa sesi selalu tampil (dulu hanya selama menggeser → hari asal hilang setelah sesi dipindah)
  const rows = visibleRows(days)
  // 0.11.54: rencana badminton (diatur dari popup hari di kalender Beranda) ikut tampil di hari yang sama
  const bq = useLiveQuery(() => readBadmintonPlan(getDb()), [])
  const bplan = bq.status === 'ready' ? bq.data : NO_BADMINTON
  const bdm = (date: string) => date >= today && badmintonOn(bplan, date) !== null
  const emptyDays = sum ? daysWithout(sum.week, days, plan.startDate) : []
  const dropTone = (d: string) => (!drag ? '' : d === drag.over ? 'rounded-2xl ring-2 ring-volt' : drag.days.includes(d) ? '' : 'opacity-40')
  const mode = activeWeekMode(days)
  const doneAll = useMemo(() => new Set(matches.keys()), [matches])
  const doneIds = useMemo(() => new Set(days.filter((w) => effectiveStatus(w, matches.get(w.id), today) === 'done').map((w) => w.id)), [days, matches, today])
  const setMode = (m: WeekMode) => void saveWeekMode(m, days, today, ctx, doneIds)
  const clearMode = () => void saveWorkouts(getDb(), undoWeekMode(days))
  const upcoming = plan.races.filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date))
  // 15P tahap 2: catatan keputusan mingguan → VerdictCard; penahanan lama (tanpa verdict) tetap banner lama
  const holds = plan.holds.filter((h) => h.week === curWeek && !h.undone && !h.verdict)
  const verdict = plan.holds.find((h) => h.week === curWeek && h.verdict) ?? null
  // menunggu pilihan pelari → tetap di atas jadwal; selebihnya di kartu lipat "Minggu lalu"
  const pendingVerdict = verdict?.status === 'pending' ? verdict : null
  const recentDone = plan.races.filter((r) => r.date < today && daysBetween(r.date, today) <= 30).sort((a, b) => b.date.localeCompare(a.date))
  const goal = plan.goal && plan.goal.kind !== 'race' ? plan.goal : null
  const finished = goal ? !goal.endDate || goal.endDate < today : !upcoming.length

  const raceItem = (r: PlanRace) => {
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
        {r.added && (
          <div className="mt-1 flex justify-end gap-3 text-xs" data-race-added={r.id}>
            {removing === r.id ? (
              <>
                <span className="text-ink-2">Hapus lomba ini? Sesi yang diganti kembali.</span>
                <button type="button" onClick={() => void removeRace(r.id)} className="font-medium text-bad" data-race-remove-confirm>
                  Hapus
                </button>
                <button type="button" onClick={() => setRemoving(null)} className="text-ink-3">
                  Batal
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setRemoving(r.id)} className="inline-flex items-center gap-1 text-ink-3" data-race-remove>
                <Trash2 size={12} aria-hidden /> Hapus lomba tambahan
              </button>
            )}
          </div>
        )}
      </li>
    )
  }
  const openWeek = (k: number) => {
    setIdx(k)
    navigate('training', 'plan')
  }
  const removeRace = async (id: string) => {
    const r = planRemoveRace(plan, workouts, id, today)
    setRemoving(null)
    if (r.ok) await removeRaceFromPlan(getDb(), plan, r, Date.now())
  }

  if (manage)
    return (
      <div className="space-y-3" data-plan-manage-page>
        <a href={hrefFor('training', 'plan')} className="inline-flex items-center gap-1 text-sm font-medium text-volt" data-plan-manage-back>
          <ArrowLeft size={15} aria-hidden /> Jadwal
        </a>
        <h2 className="text-lg font-semibold text-ink">Kelola program</h2>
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
          {goal ? (
            <>
              <GoalSummary goal={goal} today={today} />
              {upcoming.length > 0 && (
                <ul className="mt-2 space-y-2" data-races>
                  {upcoming.map(raceItem)}
                </ul>
              )}
            </>
          ) : finished ? (
            <p className="text-sm text-ink-2">Semua lomba di program ini sudah lewat. Susun ulang dengan lomba baru, atau hapus program.</p>
          ) : (
            <ul className="space-y-2" data-races>
              {upcoming.map(raceItem)}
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
          {canAdd && (
            <button type="button" onClick={() => setAdding(true)} className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-line text-xs font-medium text-ink" data-add-race-open>
              <Plus size={13} aria-hidden /> Tambah lomba (tanpa ganti target)
            </button>
          )}
          {adding && <AddRaceSheet plan={plan} workouts={workouts} today={today} onClose={closeAdd} />}
          <p className="mt-2 text-xs text-ink-3">
            Titik awal: {km(plan.start.weeklyKm)}/minggu, terpanjang {km(plan.start.longestKm)} ({plan.start.source === 'strava' ? 'dari Strava' : 'diisi manual'}).
            {plan.paceMode === 'prediction' ? '' : plan.start.ref ? ` Acuan pace: ${km(plan.start.ref.distanceKm)} ${formatDuration(plan.start.ref.timeSec)} (${formatDate(plan.start.ref.date)}).` : ' Tanpa acuan pace — pakai panduan effort.'}
          </p>
          <PaceBasisCard plan={plan} workouts={workouts} today={today} />
          {plan.repaced && (
            <p className="mt-1 text-xs text-ok" data-plan-repaced>
              {plan.repaced.source === 'prediction' ? `Pace diperbarui dari prediksi 10K (dasar ${formatDate(plan.repaced.refDate)})` : plan.repaced.source === 'ref' ? `Pace dikembalikan ke lari acuan ${formatDate(plan.repaced.refDate)}` : `Pace diperbarui dari lari acuan ${formatDate(plan.repaced.refDate)}`}: setara 10K {formatPaceRange([plan.repaced.fromP10, plan.repaced.fromP10])} → {formatPaceRange([plan.repaced.toP10, plan.repaced.toP10])} ({plan.repaced.count} sesi mendatang; sesi yang diubah manual tetap).
            </p>
          )}
        </Card>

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
                      <button type="button" onClick={() => openWeek(k)} className="underline-offset-2 hover:underline">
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

        <details className="rounded-2xl border border-line bg-surface px-3 py-2.5" data-plan-rules>
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-ink-2">
            <Info size={14} aria-hidden className="shrink-0" /> <span className="flex-1">Cara program disusun</span>
            <span className="text-xs text-ink-3">aturan ▸</span>
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-ink-2">
            <li>Volume naik paling banyak ±10% (atau 3 km) per minggu; tiap {plan.settings.recoveryEvery} minggu ada minggu ringan (±75%).</li>
            <li>Long run maksimal ±⅓ volume mingguan dan naik ≤ 2 km per minggu. Sesi berat (tempo/interval/pace lomba) tidak bersebelahan dengan long run.</li>
            <li>Menjelang lomba volume diturunkan (taper); setelah lomba ada minggu pemulihan.</li>
            <li>Strength tidak dijadwalkan di hari atau sehari sebelum long run/sesi berat, dan dikurangi menjelang lomba.</li>
            <li>Lari hasil import Strava di tanggal yang sama otomatis dianggap selesai. Bila minggu lalu tercatat &lt; 60% volume atau ≥ 2 sesi kunci terlewat, volume minggu ini ditahan — yang terlewat tidak dikejar.</li>
            <li>Pace adalah perkiraan dari lari acuan. Bila badan terasa berat, sakit, atau nyeri: kurangi atau istirahat — jadwal bisa disusun ulang kapan saja.</li>
            {plan.goal?.masters && <li>Pola 40+: 2 minggu naik, 1 minggu ringan; sesi berat diberi jarak minimal 2 hari santai.</li>}
            {plan.goal?.conservative && <li>Mulai hati-hati: 3 minggu pertama run-walk tanpa sesi berat; volume naik murni ±10%.</li>}
            {plan.goal?.checkpoints && <li>Checkpoint tiap 4 minggu: uji singkat untuk mengecek progres.</li>}
            {plan.goal?.intensity === 'hr' && <li>Panduan HR: jaga rentang HR; pace hanya perkiraan (saat panas pace boleh melambat).</li>}
          </ul>
        </details>

        {onNew && (
          <button type="button" onClick={onNew} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-volt/50 py-2.5 text-sm font-medium text-volt" data-plan-new>
            <Plus size={14} aria-hidden /> Buat program baru (asesmen coach)
          </button>
        )}
        <button type="button" onClick={() => setDeleting(true)} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line py-2.5 text-sm text-ink-3">
          <Trash2 size={14} aria-hidden /> Hapus program
        </button>
        <BottomSheet open={deleting} title="Hapus program?" onClose={closeDelete}>
          <p className="text-sm text-ink-2">Seluruh jadwal & statusnya dihapus dari HP ini. Riwayat lari Strava dan sesi strength tidak tersentuh.</p>
          <button type="button" onClick={() => void deletePlan(getDb(), plan.id).then(closeDelete).then(() => navigate('training', 'plan'))} className="mt-4 w-full rounded-lg bg-bad px-3 py-2.5 text-sm font-semibold text-white">
            Hapus program
          </button>
        </BottomSheet>
      </div>
    )

  return (
    <div className="space-y-3" data-plan-view>
      <ProgramProgress plan={plan} today={today} part="alerts" />
      {/* 0.11.9: sesi minggu ini paling atas → minggu lalu & progres (dilipat) → peta → baris Kelola program */}
      {pendingVerdict && <VerdictCard h={pendingVerdict} workouts={workouts} today={today} />}
      {holds.map((h) => (
        <p key={h.week} role="status" data-hold className="flex gap-2 rounded-xl bg-warn/10 p-3 text-sm text-ink">
          <TriangleAlert size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden />
          <span>
            <b>Minggu {formatDate(h.week)}: volume ditahan</b> ({km(h.fromKm)} → {km(h.toKm)}). {h.reason}
            {h.orig?.length ? (
              <button
                type="button"
                onClick={() => {
                  const r = undoHold(plan, workouts, h.week)
                  if (r) void saveHold(getDb(), r.plan, r.changed)
                }}
                className="mt-1.5 block text-xs font-medium text-volt"
                data-hold-undo
              >
                Kembalikan volume rencana ({km(h.fromKm)})
              </button>
            ) : null}
          </span>
        </p>
      ))}
      <CalendarNotice workouts={workouts} done={doneAll} today={today} />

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
          {sum.week === curWeek && (
            <div className="mt-3" data-week-mode={mode ?? 'none'}>
              {mode ? (
                <p className="flex items-start justify-between gap-2 rounded-lg bg-sky-400/10 p-2 text-xs text-ink">
                  <span>
                    <b>Mode {WEEK_MODE[mode].label.toLowerCase()} aktif.</b> {WEEK_MODE[mode].text}
                  </span>
                  <button type="button" onClick={clearMode} className="shrink-0 font-medium text-volt" data-week-mode-undo>
                    Batalkan
                  </button>
                </p>
              ) : (
                <div className="flex items-center gap-1.5 text-xs text-ink-2">
                  <span className="shrink-0">Minggu ini:</span>
                  {(Object.keys(WEEK_MODE) as WeekMode[]).map((m) => (
                    <button key={m} type="button" onClick={() => setMode(m)} className="rounded-lg border border-line px-2 py-1 text-xs text-ink-2" data-week-mode-set={m}>
                      {WEEK_MODE[m].label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {warnings.length > 0 && (
            <ul role="alert" className="mt-2 space-y-1 rounded-lg bg-warn/10 p-2 text-xs text-ink" data-week-warnings>
              {warnings.map((x) => (
                <li key={x.id} className="flex gap-1.5">
                  <TriangleAlert size={13} className="mt-0.5 shrink-0 text-warn" aria-hidden /> {x.text}
                </li>
              ))}
            </ul>
          )}
          {days.some((w) => dragDaysOf(w.id).length > 0) && <p className="mt-3 text-[11px] text-ink-3">Tahan lalu geser sesi untuk pindah hari.</p>}
          <ul ref={listRef} className="mt-1.5 select-none space-y-1.5" data-days data-days-view="compact" data-dragging={drag ? '' : undefined}>
            {rows.flatMap((w, i) => {
              const prev = i === 0 ? '' : rows[i - 1]!.date
              return [
                ...emptyDays.filter((d) => d > prev && d < w.date).map((d) => <EmptyDay key={d} date={d} today={today} badminton={bdm(d)} dragging={!!drag} tone={dropTone(d)} onAdd={addOn} />),
                <CompactRow
                  key={w.id}
                  w={w}
                  match={matches.get(w.id)}
                  today={today}
                  showDate={prev !== w.date}
                  badminton={prev !== w.date && bdm(w.date)}
                  tone={dropTone(w.date)}
                  onOpen={() => {
                    setUndo(null)
                    setDetailId(w.id)
                  }}
                />,
              ]
            })}
            {emptyDays.filter((d) => d > (rows.at(-1)?.date ?? '')).map((d) => <EmptyDay key={d} date={d} today={today} badminton={bdm(d)} dragging={!!drag} tone={dropTone(d)} onAdd={addOn} />)}
          </ul>
          {sum && sum.week >= curWeek && <CalendarSend key={sum.week} weekId={sum.week} week={days} done={doneAll} today={today} current={sum.week === curWeek} />}
          {drag && dragged && (
            <div className="pointer-events-none fixed inset-x-0 z-40 mx-auto max-w-xs -translate-y-[130%] rounded-2xl border border-volt bg-surface px-4 py-2.5 text-center shadow-xl" style={{ top: drag.y }} data-drag-ghost>
              <p className="truncate text-sm font-semibold text-ink">
                {dragged.title}
                {dragged.distanceKm !== null ? ` · ${km(dragged.distanceKm)}` : ''}
              </p>
              <p className="truncate text-xs text-volt">{!drag.over ? 'Geser ke hari tujuan' : dragSwap ? `Tukar dengan ${dragSwap.title} (${DAY_LONG[dayOfWeek(drag.over)]})` : `Pindah ke ${DAY_LONG[dayOfWeek(drag.over)]}`}</p>
            </div>
          )}
          {undo && !drag && (
            <div role="status" className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-2 shadow-xl" data-drag-undo>
              <span className="min-w-0 flex-1 text-sm text-ink">{undo.text}</span>
              <button type="button" onClick={() => void saveWorkouts(getDb(), undo.ws).then(() => setUndo(null))} className="min-h-11 shrink-0 px-2 text-sm font-semibold text-volt">
                Urungkan
              </button>
            </div>
          )}
          {(() => {
            const w = days.find((x) => x.id === detailId)
            return (
              <BottomSheet open={!!w} title="Detail sesi" onClose={() => setDetailId(null)}>
                {w && (
                  <ul data-day-sheet={w.id}>
                    <DayCard
                      w={w}
                      match={matches.get(w.id)}
                      today={today}
                      goal={plan.goal}
                      week={days}
                      onEdit={(x, move = false) => {
                        setDetailId(null)
                        setMoveOnly(move)
                        setEditing(x)
                      }}
                    />
                  </ul>
                )}
              </BottomSheet>
            )
          })()}
        </Card>
      )}

      <LastWeekCard plan={plan} verdict={pendingVerdict ? null : verdict} workouts={workouts} today={today} />
      <ProgramProgress plan={plan} today={today} part="progress" />
      {upcoming[0] && (
        <NextRaceMapCard
          race={upcoming[0]}
          workouts={workouts}
          today={today}
          onWeek={(start) => {
            const k = summaries.findIndex((x) => x.week === start)
            if (k < 0) return
            setIdx(k)
            document.querySelector('[data-week-label]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
          }}
        />
      )}

      <ManageLink plan={plan} today={today} sub={finished ? 'Program selesai — susun ulang atau buat baru' : goal ? `${GOAL_LABEL[goal.kind]}${goal.endDate ? ` · ${daysBetween(today, goal.endDate)} hari lagi` : ''}` : `${upcoming[0]!.name} · ${daysBetween(today, upcoming[0]!.date)} hari lagi`} />
      {newSession && <WorkoutEditSheet key={newSession.id} w={newSession} week={[...workouts.filter((x) => x.week === newSession.week), newSession]} ctx={ctx as EditCtx} today={today} now={nowMs} adding onClose={closeNew} />}
      {editing && <WorkoutEditSheet key={editing.id} w={editing} week={workouts.filter((x) => x.week === editing.week)} ctx={ctx as EditCtx} today={today} now={nowMs} moveOnly={moveOnly} onClose={closeEdit} />}
    </div>
  )
}

/** Baris ke halaman Kelola program; ditandai bila ada usulan dasar pace yang belum dipilih. */
function ManageLink({ plan, today, sub }: { plan: TrainingPlan; today: string; sub: string }) {
  const q = useLiveQuery(() => loadPaceBasis(today), [today, plan.updatedAt])
  const proposal = q.status === 'ready' && hasPaceProposal(plan, q.data.ref)
  return (
    <a href={hrefFor('training', 'plan', 'program')} className="flex snap-start items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5" data-plan-manage={proposal ? 'proposal' : 'none'}>
      <Flag size={16} className="shrink-0 text-volt" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink">Kelola program</span>
        <span className="block truncate text-xs text-ink-3">{sub}</span>
      </span>
      {proposal && <span className="shrink-0 rounded-full bg-volt/15 px-2 py-0.5 text-[11px] font-semibold text-volt">1 usulan pace</span>}
      <ChevronRight size={15} className="shrink-0 text-ink-3" aria-hidden />
    </a>
  )
}

/** di luar render: memakai waktu sekarang */
const nowMs = () => Date.now()
const moveMissed = (w: PlanWorkout, day: string) => saveWorkouts(getDb(), [moveTo(w, day, Date.now(), 'moved')])
const saveWeekMode = (m: WeekMode, days: PlanWorkout[], today: string, ctx: EditCtx, done: ReadonlySet<string>) => saveWorkouts(getDb(), applyWeekMode(m, days, today, ctx, Date.now(), done))

const mmss = clock // m:ss — total detik dibulatkan dulu (tidak lagi "5:60")

/** 12B: ringkasan tujuan non-lomba. */
function GoalSummary({ goal, today }: { goal: PlanGoal; today: string }) {
  const d = goal.endDate ? daysBetween(today, goal.endDate) : null
  const main =
    goal.kind === 'pace' && goal.targetPaceSec && goal.distanceKm
      ? `${mmss(goal.targetPaceSec)}/km di ${goal.distanceKm.toLocaleString('id-ID')} km (${formatDuration(goal.targetPaceSec * goal.distanceKm)})`
      : goal.kind === 'hr' && goal.targetHr
        ? `Lari santai di HR ≤ ${goal.targetHr} bpm makin cepat`
        : goal.kind === 'vo2'
          ? 'Kejar VO2max — interval rutin, diakhiri uji 5 km'
          : 'Rutin & volume naik bertahap'
  const comp = goal.companion ? (goal.companion.kind === 'pace' ? `${mmss(goal.companion.paceSec)}/km di ${goal.companion.distanceKm.toLocaleString('id-ID')} km` : `HR santai ≤ ${goal.companion.hr} bpm`) : null
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface-2 p-3" data-goal-summary={goal.kind}>
      <div className="grid w-14 shrink-0 place-items-center">
        {d !== null && d >= 0 ? (
          <>
            <span className="text-xl font-semibold tabular-nums text-ink">{d === 0 ? 'Hari ini' : d}</span>
            {d > 0 && <span className="text-[10px] uppercase tracking-wide text-ink-3">hari lagi</span>}
          </>
        ) : (
          <Target size={20} className="text-volt" aria-hidden />
        )}
      </div>
      <div className="min-w-0">
        <p className="font-medium text-ink">{GOAL_LABEL[goal.kind]}</p>
        <p className="text-xs text-ink-2">{main}</p>
        {goal.endDate && <p className="text-xs text-ink-3">{d !== null && d < 0 ? 'Program selesai' : 'Uji akhir'} {formatDate(goal.endDate)}</p>}
        {comp && <p className="text-xs text-ink-3">Pendamping (dipantau): {comp}</p>}
      </div>
    </div>
  )
}

function DayCard({ w, match, today, goal, week, onEdit }: { w: PlanWorkout; match: WorkoutMatch | undefined; today: string; goal?: PlanGoal; week: readonly PlanWorkout[]; onEdit: (w: PlanWorkout, move?: boolean) => void }) {
  const moveDay = effectiveStatus(w, match, today) === 'missed' ? missedMoveDay(w, week, today) : null
  const movable = !match && canMove(w, week, today)
  const note = sessionNote(w)
  const o = w.edit?.original
  const st = effectiveStatus(w, match, today)
  const s = STATUS[st]
  const isToday = w.date === today
  const tpl = w.strengthTemplateId ? templateById(w.strengthTemplateId) : undefined
  const set = (status: PlanWorkout['status']) => void setWorkoutStatus(getDb(), w.id, status)
  const [sheet, setSheet] = useState(false)
  const [skipping, setSkipping] = useState(false)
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
            {w.edit && <EditedBadge />}
          </p>
          {o && (
            <p className="text-[11px] text-ink-3" data-edit-original>
              Rencana awal: {o.kind === 'strength' ? 'Strength' : o.title}
              {o.distanceKm ? ` ${o.distanceKm.toLocaleString('id-ID')} km` : ''}
              {o.date !== w.date ? ` · ${DAY_LONG[dayOfWeek(o.date)]}` : ''}
            </p>
          )}
          {tpl && !w.edit?.rest && (
            <p className="text-xs text-ink-2" data-day-strength-summary>
              {summaryLine(templateSummary(withPlanSets(tpl, w.description)), false)}
            </p>
          )}
          <p className="text-xs text-ink-2">{w.paceSec ? `${formatPaceRange(w.paceSec)} (perkiraan) · ${w.effort}` : w.effort}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${s.tone}`} data-status-label>
          {st === 'skipped' && w.skip ? `Dilewati · ${SKIP_LABEL[w.skip.reason]}` : s.label}
        </span>
      </div>
      <p className="mt-1.5 text-xs text-ink-2">{w.description}</p>
      {note && (
        <details className="mt-1.5 text-xs" data-coach-session>
          <summary className="cursor-pointer text-ink-3">Catatan coach</summary>
          <p className="mt-1 text-ink-2">{note.purpose}</p>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
            {note.steps.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-ink-3">{k}</dt>
                <dd className="text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {w.adjustment?.decision === 'applied' && (
        <p className="mt-1.5 rounded-lg bg-surface px-2 py-1 text-xs text-ink" data-adjusted>
          ↳ Disesuaikan: {adjustedLabel(w.adjustment)} · {w.adjustment.reason}
        </p>
      )}
      {match && (
        <p className="mt-1.5 text-xs text-ok" data-match={match.runDate ? 'moved' : 'same'}>
          ✓ {match.by === 'activity' ? `Strava: ${match.label}${match.km !== null ? ` · ${km(match.km)}` : ''}` : `Sesi strength: ${match.label}`}
          {match.runDate && <span className="text-volt"> · dipindah ke {DAY_LONG[dayOfWeek(match.runDate)]}, {formatDate(match.runDate)}</span>}
        </p>
      )}
      {match?.runDate && (
        <button type="button" onClick={() => void setNoAutoMatch(getDb(), w.id, true)} className="mt-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-2" data-match-undo>
          Batalkan pencocokan
        </button>
      )}
      {w.noAutoMatch && !match && w.status === 'planned' && (
        <p className="mt-1.5 text-[11px] text-ink-3" data-match-off>
          Tidak dicocokkan otomatis dengan lari di hari lain.{' '}
          <button type="button" onClick={() => void setNoAutoMatch(getDb(), w.id, false)} className="text-volt underline" data-match-redo>
            Cocokkan lagi
          </button>
        </p>
      )}
      {w.kind === 'strength' && goal?.equipment.gym && w.strengthTemplateId && st !== 'done' && w.date >= today && (
        <div className="mt-2 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Tempat strength" data-strength-place={w.strengthPlace ?? 'gym'}>
          {(['home', 'gym'] as const).map((p) => {
            const on = (w.strengthPlace ?? 'gym') === p
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => void setStrengthPlace(getDb(), w.id, p, templateForPlace(w.strengthTemplateId!, p, goal.equipment))}
                className={`rounded-lg border px-2 py-1 text-xs ${on ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2'}`}
              >
                {p === 'home' ? 'Rumah' : 'Gym'}
              </button>
            )
          })}
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {w.kind === 'strength' && tpl && !w.edit?.rest && (
          <button type="button" onClick={() => setSheet(true)} className="rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-2" data-day-strength-open>
            Lihat gerakan
          </button>
        )}
        {st !== 'done' && w.status === 'planned' && (w.date >= today || st === 'missed') && (
          <button type="button" onClick={() => onEdit(w)} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink" data-edit-open>
            <Pencil size={12} aria-hidden /> Ubah
          </button>
        )}
        {moveDay && (
          <button type="button" onClick={() => void moveMissed(w, moveDay)} className="inline-flex items-center gap-1 rounded-lg border border-volt/60 px-2.5 py-1.5 text-xs font-medium text-volt" data-missed-move>
            <ArrowRight size={12} aria-hidden /> Pindah ke {DAY_LONG[dayOfWeek(moveDay)]}
          </button>
        )}
        {movable && !moveDay && (
          <button type="button" onClick={() => onEdit(w, true)} className="inline-flex items-center gap-1 rounded-lg border border-volt/60 px-2.5 py-1.5 text-xs font-medium text-volt" data-move-open>
            <CalendarClock size={12} aria-hidden /> Pindah hari
          </button>
        )}
        {w.status === 'planned' && !match && (
          <>
            <button type="button" onClick={() => set('done')} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink">
              <Check size={12} aria-hidden /> Selesai
            </button>
            <button type="button" onClick={() => setSkipping(true)} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-2" data-skip-open>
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
      {st === 'skipped' && w.skip?.note && (
        <p className="mt-1.5 text-xs text-ink-2" data-skip-note-text>
          Alasan: {w.skip.note}
        </p>
      )}
      {skipping && <SkipSheet w={w} onMove={movable ? () => onEdit(w, true) : undefined} onClose={() => setSkipping(false)} />}
      {sheet && <StrengthSessionSheet open templateId={w.strengthTemplateId} note={w.description} done={st === 'done'} onClose={() => setSheet(false)} />}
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

/** dayOfWeek: Senin = 0 */
const DOW3 = ['SEN', 'SEL', 'RAB', 'KAM', 'JUM', 'SAB', 'MIN']
const BADGE_TONE: Record<RowBadge['kind'], string> = {
  done: 'bg-ok/15 text-ok',
  today: 'bg-volt text-volt-ink',
  missed: 'bg-warn/15 text-warn',
  skipped: 'border border-line bg-surface text-ink-3',
  moved: 'bg-warn/15 text-warn',
  edited: 'bg-sky-400/15 text-sky-300',
  rest: 'border border-line bg-surface text-ink-3',
  planned: '',
}

/** Hari tanpa sesi: tampil sebagai istirahat (hari ini & ke depan: ketuk = tambah sesi); selama menggeser jadi tujuan kosong (tinggi baris sama, daftar tidak melompat). */
function EmptyDay({ date, today, badminton, dragging, tone, onAdd }: { date: string; today: string; badminton: boolean; dragging: boolean; tone: string; onAdd: (date: string) => void }) {
  const isToday = date === today
  return (
    <li data-drop-day={date} data-empty-day className={tone}>
      <button
        type="button"
        disabled={date < today}
        onClick={() => onAdd(date)}
        className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left ${isToday ? 'border-volt/60' : 'border-line'} ${dragging ? 'border-dashed' : `bg-surface-2 ${date < today ? 'opacity-60' : ''}`}`}
        data-add-session={date}
      >
        <span className="w-9 shrink-0 text-center">
          <span className={`block text-[10px] font-semibold tracking-wide ${isToday ? 'text-volt' : 'text-ink-3'}`}>{DOW3[dayOfWeek(date)]}</span>
          <span className="font-display block text-2xl font-extrabold leading-none text-ink">{Number(date.slice(8))}</span>
        </span>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface">
          {badminton ? <Shuttlecock size={17} className="text-badminton" aria-hidden data-row-badminton /> : <BedDouble size={17} className="text-ink-3" aria-hidden />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink">{badminton ? 'Badminton' : dragging ? 'Kosong' : 'Istirahat'}</span>
          <span className="block truncate text-xs text-ink-2">{dragging ? 'bisa diisi sesi' : date < today ? 'tanpa sesi' : 'ketuk untuk tambah sesi'}</span>
        </span>
        {!dragging && date >= today && <Plus size={18} className="shrink-0 text-volt" aria-hidden />}
      </button>
    </li>
  )
}

/** Paket A/G: satu baris padat per sesi. Tap → popup kartu lengkap (Paket G). */
function CompactRow({ w, match, today, showDate, badminton, tone, onOpen }: { w: PlanWorkout; match: WorkoutMatch | undefined; today: string; showDate: boolean; badminton: boolean; tone: string; onOpen: () => void }) {
  const { badge, note } = rowBadge(w, match, today, (d) => DAY_LONG[dayOfWeek(d)]!, (r) => SKIP_LABEL[r as keyof typeof SKIP_LABEL] ?? r)
  const rest = !!w.edit?.rest
  const Icon = rest ? BedDouble : w.kind === 'strength' ? Dumbbell : w.kind === 'long' ? Mountain : w.kind === 'quality' ? Zap : w.kind === 'race' ? Flag : Footprints
  const dim = rest || badge.kind === 'skipped' || badge.kind === 'rest'
  const isToday = w.date === today
  const tpl = w.strengthTemplateId ? templateById(w.strengthTemplateId) : undefined
  const title = rest ? 'Istirahat' : w.kind === 'strength' ? `Strength: ${tpl?.name ?? 'latihan kekuatan'}` : `${w.title}${w.distanceKm !== null ? ` · ${km(w.distanceKm)}` : ''}`
  const sub = match ? (match.by === 'activity' ? `Aktual ${match.km !== null ? km(match.km) : match.label}${match.runDate ? ` · dijalani ${DAY_LONG[dayOfWeek(match.runDate)]}` : ''}` : `Sesi: ${match.label}`) : rest ? 'pemulihan' : w.kind === 'strength' ? (tpl ? `±${tpl.minutes} menit · ${tpl.items.length} gerakan` : 'latihan kekuatan') : w.paceSec ? formatPaceRange(w.paceSec) : w.effort
  return (
    <li data-drop-day={w.date} className={tone}>
      <button
        type="button"
        onClick={onOpen}
        className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left ${isToday ? 'border-volt/60' : 'border-line'} bg-surface-2 ${dim ? 'opacity-60' : ''}`}
        data-compact-row={w.id}
        data-badge={badge.kind}
        data-status={effectiveStatus(w, match, today)}
        data-workout={w.kind}
      >
        <span className="w-9 shrink-0 text-center">
          {showDate && (
            <>
              <span className={`block text-[10px] font-semibold tracking-wide ${isToday ? 'text-volt' : 'text-ink-3'}`}>{DOW3[dayOfWeek(w.date)]}</span>
              <span className="font-display block text-2xl font-extrabold leading-none text-ink">{Number(w.date.slice(8))}</span>
            </>
          )}
        </span>
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${rest ? 'bg-surface' : 'bg-volt/10'}`}>
          <Icon size={17} className={rest ? 'text-ink-3' : 'text-volt'} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink">{title}</span>
          <span className="block truncate text-xs text-ink-2">{sub}</span>
          {note && <span className="mt-0.5 block text-[11px] text-ink-3" data-compact-note>ⓘ {note}</span>}
          {badminton && (
            <span className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-badminton" data-row-badminton>
              <Shuttlecock size={11} aria-hidden /> + Badminton
            </span>
          )}
        </span>
        {badge.label ? <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${BADGE_TONE[badge.kind]}`} data-compact-badge>{badge.label}</span> : <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden />}
      </button>
    </li>
  )
}
