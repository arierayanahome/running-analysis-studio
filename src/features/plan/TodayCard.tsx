import { CalendarDays, Check, Undo2 } from 'lucide-react'
import { useToday } from '../../lib/today'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { listActivities } from '../../modules/activities'
import { listCheckins } from '../../modules/checkin'
import {
  adjustedLabel,
  DAY_LONG,
  dayActual,
  dayOfWeek,
  distBar,
  effectiveStatus,
  finishRange,
  formatDuration,
  formatPaceRange,
  getActivePlan,
  hrPos,
  matchWorkouts,
  paceBar,
  paceDiffText,
  setAdjustment,
  suggestAdjustment,
  type AdjustSuggestion,
  type DayActual,
} from '../../modules/plan'
import { formatPace } from '../../modules/journal'
import { ZONE_LABEL, zoneOf, type Zones } from '../../modules/physio'
import { currentRecovery } from '../../modules/recovery'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { PlanWorkout } from '../../modules/storage/types'
import { listStrength, templateById } from '../../modules/strength'

const HARD = new Set<PlanWorkout['kind']>(['quality', 'long'])

async function load(today: string) {
  const db = getDb()
  const active = await getActivePlan(db)
  if (!active) return null
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 4 * 86_400_000).toISOString().slice(0, 10)
  const [activities, strength, checkins] = await Promise.all([listActivities(db), listStrength(db), listCheckins(db, since)])
  const matches = matchWorkouts(active.workouts, activities, strength)
  const todays = active.workouts.filter((w) => w.date === today)
  const next = todays.length ? [] : active.workouts.filter((w) => w.date > today).slice(0, 1)
  const nextDay = next[0] ? active.workouts.filter((w) => w.date === next[0]!.date) : []
  const checkedIn = checkins.some((c) => c.date === today)
  const suggestions = new Map<string, AdjustSuggestion>()
  const rec = currentRecovery(active.plan.races, today)
  const recovery = rec && !rec.fun ? { raceName: rec.race.name, day: rec.day, windowDays: rec.windowDays } : null
  for (const w of todays) {
    const s = suggestAdjustment(w, checkins, today, recovery)
    if (s) suggestions.set(w.id, s)
  }
  const actual = dayActual(activities, today)
  const streams = actual ? await db.activityStreams.bulkGet(actual.runs.map((r) => r.id)) : []
  const hrStream = streams.some((x) => !!x?.hr)
  return { todays, nextDay, matches, suggestions, checkedIn, actual, hrStream }
}

/** 10M: durasi rekomendasi — jarak × rentang target pace, atau durasi sesi bila program memakai menit */
function durationOf(w: PlanWorkout): string | null {
  return finishRange(w) ?? (w.durationMin ? `±${w.durationMin} menit` : null)
}

const save = (w: PlanWorkout, s: AdjustSuggestion, decision: 'applied' | 'kept') =>
  void setAdjustment(getDb(), w.id, { decision, to: s.to, km: s.km, reason: s.reason, at: Date.now() })

/** Kartu Beranda: latihan hari ini (atau berikutnya) dari program aktif + saran penyesuaian dari check-in. */
export function TodayCard({ zones = null }: { zones?: Zones | null }) {
  const today = useToday()
  const q = useLiveQuery(() => load(today), [today])
  if (q.status !== 'ready' || !q.data) return null
  const { todays, nextDay, matches, suggestions, checkedIn, actual, hrStream } = q.data
  const list = todays.length ? todays : nextDay
  const runPlan = todays.find((w) => w.kind !== 'strength' && w.adjustment?.decision !== 'applied') ?? null
  const status = (w: PlanWorkout) => effectiveStatus(w, matches.get(w.id), todays.length ? today : w.date)
  // 10R: ✓ di pojok bila semua sesi hari ini selesai (atau hari istirahat tapi sudah lari)
  const allDone = todays.length ? todays.every((w) => status(w) === 'done') : !!actual
  return (
    <Card
      className="relative overflow-hidden"
      title={todays.length ? 'Latihan hari ini' : actual ? 'Lari hari ini' : 'Latihan berikutnya'}
      icon={<CalendarDays size={14} aria-hidden />}
      action={
        <a href={hrefFor('training', 'plan')} className={`text-xs font-medium text-volt${allDone ? ' mr-7' : ''}`}>
          Jadwal
        </a>
      }
    >
      {allDone && (
        <span className="absolute right-0 top-0 h-9 w-9 bg-ok [clip-path:polygon(0_0,100%_0,100%_100%)]" role="img" aria-label="Selesai" data-today-done>
          <Check size={13} strokeWidth={3} className="absolute right-1 top-1 text-surface" aria-hidden />
        </span>
      )}
      <div data-today-card>
        {!todays.length && actual && <ActualCompact actual={actual} plan={null} zones={zones} hrStream={hrStream} title="Lari di luar jadwal" />}
        {!list.length && !actual && <p className="text-sm text-ink-2">{todays.length === 0 && !nextDay.length ? 'Tidak ada latihan terjadwal lagi.' : 'Hari ini istirahat.'}</p>}
        {!todays.length && list.length > 0 && actual && (
          <p className="mt-3 text-xs text-ink-3" data-today-next>
            Berikutnya {DAY_LONG[dayOfWeek(list[0]!.date)]}, {formatDate(list[0]!.date)}: <span className="text-ink-2">{list.map((w) => (w.kind === 'strength' ? 'Strength' : `${w.title}${w.distanceKm !== null ? ` ${w.distanceKm.toLocaleString('id-ID')} km` : ''}`)).join(' + ')}</span>
          </p>
        )}
        {!todays.length && list.length > 0 && !actual && <p className="mb-2 text-xs text-ink-3">Hari ini istirahat. Berikutnya {DAY_LONG[dayOfWeek(list[0]!.date)]}, {formatDate(list[0]!.date)}:</p>}
        <ul className="space-y-2">
          {(todays.length || !actual ? list : []).map((w) => {
            const st = effectiveStatus(w, matches.get(w.id), today)
            const adj = w.adjustment
            const applied = adj?.decision === 'applied'
            const sug = !adj && st === 'planned' ? suggestions.get(w.id) : undefined
            // 10R: sesi lari hari ini yang sudah dijalani → format ringkas dengan angka aktual
            if (actual && w === runPlan) return <li key={w.id} data-today-workout={w.kind}><ActualCompact actual={actual} plan={w} zones={zones} hrStream={hrStream} title={w.title} /></li>
            return (
              <li key={w.id} data-today-workout={w.kind}>
                {/* 10M: kiri = sesi + durasi rekomendasi; kanan = target pace besar. Keterangan usaha ("Santai — masih bisa ngobrol") ada di Jadwal. */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {applied && (
                      <p className="font-medium text-ink" data-today-adjusted>
                        {adjustedLabel(adj)}
                      </p>
                    )}
                    <p className={applied ? 'text-xs text-ink-3 line-through' : 'font-medium text-ink'}>
                      {w.kind === 'strength' ? `Strength: ${templateById(w.strengthTemplateId ?? '')?.name ?? 'kekuatan'}` : w.title}
                      {w.distanceKm !== null ? ` · ${w.distanceKm.toLocaleString('id-ID')} km` : ''}
                      {st === 'done' && !allDone && <Check size={14} strokeWidth={3} className="ml-1 inline align-[-2px] text-ok" aria-label="Selesai" />}
                    </p>
                    {!applied && w.kind !== 'strength' && (
                      <p className="text-xs text-ink-2" data-today-duration>
                        Durasi <span className="font-medium text-ink tabular-nums">{durationOf(w) ?? '—'}</span>
                      </p>
                    )}
                    {st === 'skipped' && <span className="mt-1 inline-block rounded-full bg-line px-2 py-0.5 text-[11px] font-medium text-ink-2">Dilewati</span>}
                    {applied && <span className="mt-1 inline-block rounded-full bg-line px-2 py-0.5 text-[11px] font-medium text-ink-2">Disesuaikan</span>}
                  </div>
                  {!applied && w.kind !== 'strength' && (
                    <div className="shrink-0 text-right" data-today-target>
                      <p className="text-lg font-semibold leading-tight tabular-nums text-ink">{w.paceSec ? formatPaceRange(w.paceSec).replace(/\s*\/km$/, '') : '—'}</p>
                      <p className="text-[11px] text-ink-3">{w.paceSec ? 'target pace /km' : 'target pace'}</p>
                    </div>
                  )}
                </div>
                {sug && (
                  <div className="mt-2 rounded-xl border border-warn/40 bg-warn/10 p-2.5" data-adjust-suggestion={sug.to}>
                    <p className="text-xs font-medium text-warn">Saran dari check-in: {sug.reason}</p>
                    <p className="mt-1 text-sm font-medium text-ink">{sug.title}</p>
                    <p className="mt-0.5 text-xs text-ink-2">{sug.text}</p>
                    {sug.note && <p className="mt-1 text-xs text-ink-2">{sug.note}</p>}
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => save(w, sug, 'applied')} className="h-9 rounded-lg bg-volt text-xs font-semibold text-volt-ink" data-adjust-apply>
                        Pakai saran
                      </button>
                      <button type="button" onClick={() => save(w, sug, 'kept')} className="h-9 rounded-lg border border-line text-xs text-ink-2" data-adjust-keep>
                        Tetap sesuai rencana
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] text-ink-3">Saran, bukan keharusan — kamu yang paling tahu kondisi badan.</p>
                  </div>
                )}

                {adj && (
                  <p className="mt-1.5 flex items-center justify-between gap-2 text-xs text-ink-3" data-adjust-decision={adj.decision}>
                    <span>{applied ? `Alasan: ${adj.reason}` : `Tetap sesuai rencana (${adj.reason})`}</span>
                    <button type="button" onClick={() => void setAdjustment(getDb(), w.id, null)} className="inline-flex shrink-0 items-center gap-1 text-ink-2" data-adjust-undo>
                      <Undo2 size={12} aria-hidden /> {applied ? 'Kembali ke rencana' : 'Lihat saran'}
                    </button>
                  </p>
                )}

                {!checkedIn && w.date === today && HARD.has(w.kind) && st === 'planned' && (
                  <a href={hrefFor('dashboard', 'checkin')} className="mt-1.5 block text-xs text-volt" data-adjust-checkin-hint>
                    Sesi berat hari ini — check-in dulu untuk cek kondisi badan →
                  </a>
                )}
              </li>
            )
          })}
        </ul>
        {todays.length > 0 && actual && !runPlan && <ActualCompact actual={actual} plan={null} zones={zones} hrStream={hrStream} title="Lari di luar jadwal" />}
      </div>
    </Card>
  )
}

const fmtKm = (km: number) => km.toLocaleString('id-ID', { maximumFractionDigits: 2 })

/**
 * 10R: hasil lari hari ini dalam format kartu lama (sesi + jarak kiri, pace besar kanan) + bullet bar:
 * jarak vs rencana, pace vs pita target, HR di 5 zona. Bagian tanpa data tidak digambar (tidak ditebak).
 */
function ActualCompact({ actual, plan, zones, hrStream, title }: { actual: DayActual; plan: PlanWorkout | null; zones: Zones | null; hrStream: boolean; title: string }) {
  const one = actual.runs.length === 1 ? actual.runs[0]! : null
  const href = one ? hrefFor('runs', one.id) : hrefFor('runs', 'history')
  const zi = actual.avgHr !== null && zones ? zoneOf(actual.avgHr, zones) : null
  const dist = actual.km !== null && plan?.distanceKm ? distBar(actual.km, plan.distanceKm) : null
  const pace = actual.paceSec !== null && plan?.paceSec ? paceBar(actual.paceSec, plan.paceSec) : null
  return (
    <div data-today-actual={plan ? 'plan' : 'off-plan'}>
      <a href={href} className="flex items-start justify-between gap-3" data-actual-head>
        <div className="min-w-0">
          <p className="font-medium text-ink">
            {title}
            {actual.km !== null && <span data-actual-km> · {fmtKm(actual.km)} km</span>}
          </p>
          <p className="text-xs text-ink-2" data-actual-sub>
            Durasi <span className="font-medium text-ink tabular-nums">{actual.sec !== null ? formatDuration(actual.sec) : '—'}</span> · HR{' '}
            <span className="font-medium text-ink tabular-nums">{actual.avgHr ?? '—'}</span>
            {actual.runs.length > 1 && <span className="text-ink-3"> · {actual.runs.length} lari</span>}
          </p>
        </div>
        <div className="shrink-0 text-right" data-actual-pace>
          <p className="text-lg font-semibold leading-tight tabular-nums text-ink">{actual.paceSec !== null ? formatPace(actual.paceSec) : '—'}</p>
          <p className="text-[11px] text-ink-3">pace /km</p>
        </div>
      </a>

      {dist && plan?.distanceKm && (
        <div className="mt-2.5" data-bar="km">
          <div className="mb-1 flex justify-between text-[11px] text-ink-2">
            <span>Jarak</span>
            <span>
              <b className="font-semibold text-ink">{fmtKm(actual.km!)}</b> / {plan.distanceKm.toLocaleString('id-ID')} km · {dist.pct}%
            </span>
          </div>
          <div className="relative h-2 rounded-full bg-surface-2">
            <div className="absolute inset-y-0 left-0 rounded-full bg-volt" style={{ width: `${dist.fill}%` }} />
            <div className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${dist.tick}%` }} title="rencana" />
          </div>
        </div>
      )}

      {plan && plan.kind !== 'strength' && (
        <div className="mt-2.5" data-bar="pace">
          <div className="mb-1 flex justify-between gap-2 text-[11px] text-ink-2">
            <span>{plan.paceSec ? `Pace vs target ${formatPaceRange(plan.paceSec).replace(/\s*\/km$/, '')}` : 'Pace vs target'}</span>
            {pace ? (
              <b className={`font-semibold ${pace.diff === 0 ? 'text-ok' : 'text-ink'}`} data-pace-diff>
                {paceDiffText(pace.diff)}
              </b>
            ) : (
              <a href={hrefFor('training', 'plan')} className="font-medium text-volt" data-pace-ref-link>
                target belum ada · isi acuan pace →
              </a>
            )}
          </div>
          {pace && (
            <div className="relative h-2 rounded-full bg-surface-2">
              <div className="absolute inset-y-0 rounded-full bg-ok/40" style={{ left: `${pace.bandLeft}%`, width: `${pace.bandWidth}%` }} />
              <div className="absolute -top-1 size-4 -translate-x-1/2 rounded-full border-2 border-surface bg-volt" style={{ left: `${pace.dot}%` }} />
            </div>
          )}
        </div>
      )}

      {zi !== null && zones && (
        <div className="mt-2.5" data-bar="hr" data-hr-labels={hrStream ? 'bpm' : 'zone'}>
          <div className="mb-1 flex justify-between text-[11px] text-ink-2">
            <span>HR rata-rata</span>
            <span>
              <b className="font-semibold text-ink">{actual.avgHr} bpm</b> · {ZONE_LABEL[zi]}
            </span>
          </div>
          <div className="relative flex gap-[3px]">
            {ZONE_COLORS.map((c, i) => (
              <div key={c} className={`h-2.5 flex-1 rounded-[3px] ${c} ${i === zi ? '' : 'opacity-25'}`} />
            ))}
            <div className="absolute -top-1 h-[18px] w-[3px] -translate-x-1/2 rounded-sm bg-white shadow-[0_0_0_2px_var(--color-surface)]" style={{ left: `${hrPos(actual.avgHr!, zones.bounds)}%` }} />
          </div>
          {hrStream ? (
            <div className="relative mt-1 h-3 text-[10px] tabular-nums text-ink-3">
              {zones.bounds.map((b, i) => (
                <span key={b} className="absolute -translate-x-1/2" style={{ left: `${(i + 1) * 20}%` }}>
                  {b}
                </span>
              ))}
            </div>
          ) : (
            <div className="mt-1 flex text-[10px] text-ink-3">
              {ZONE_COLORS.map((c, i) => (
                <span key={c} className="flex-1 text-center">
                  Z{i + 1}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const ZONE_COLORS = ['bg-sky-500', 'bg-emerald-500', 'bg-amber-400', 'bg-orange-500', 'bg-red-500'] as const
