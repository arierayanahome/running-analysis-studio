import { ArrowLeft, Check, ClipboardList, Flag, HeartPulse, Timer, Trophy } from 'lucide-react'
import { useToday } from '../../lib/today'
import { useMemo } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { formatDate } from '../../lib/format'
import { cn } from '../../lib/cn'
import { setRunType } from '../../modules/activities'
import { listCheckins } from '../../modules/checkin'
import { bestSegments, formatRaceTime, predict } from '../../modules/insights'
import { formatPace } from '../../modules/journal'
import { getActivePlan } from '../../modules/plan'
import {
  compareSplits,
  daysTo,
  DEFAULT_RACE_PLAN,
  findRaceActivity,
  goalTime,
  hrBand,
  pacePlan,
  heatAdjusted,
  HEAT_HINT,
  HEAT_LABEL,
  HEAT_PCT,
  type HeatLevel,
  RACE_CALENDAR_KEY,
  RACE_PLANS_KEY,
  findRaceById,
  validCalendar,
  raceChecklist,
  raceResult,
  raceInsights,
  calendarAsPlanRace,
  sameRace,
  recentPain,
  STRATEGY_HINT,
  STRATEGY_LABEL,
  type RacePlans,
  type RacePlanState,
  type RaceStrategy,
} from '../../modules/race'
import { listShoes, raceShoe, shoeTotals, shoeUsage } from '../../modules/shoes'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'
import { analyzeStream, CONFIDENCE_LABEL } from '../../modules/streams'
import { CONF_TONE } from '../home/PredictionCard'
import { loadPhysioBase } from '../physio/load'
import { GoalBadge } from '../plan/PlanView'
import { RecoveryDetail } from '../recovery/RecoveryCard'
import { postRaceDays, RECOVERY_MAX_DAYS, recoveryDays, returnReadiness, addDay as addRecDay, type Recovery } from '../../modules/recovery'
import { DAY_MS as DAY, addDays as shiftDay } from '../../lib/dates'
import { recordsBy } from '../../modules/records'
import { loadRecords } from './recordsData'
import { RaceEvaluation } from './RaceEvaluation'
import { RaceJourneyCard } from '../trainingmap/MapCards'

const STRATEGIES: RaceStrategy[] = ['conservative', 'even', 'negative']
const signed = (s: number) => `${s > 0 ? '+' : s < 0 ? '−' : '±'}${formatRaceTime(Math.abs(s))}`

async function load(raceId: string, today: string) {
  const db = getDb()
  const [base, active, checkins, shoes, plans, calRaw] = await Promise.all([loadPhysioBase(today), getActivePlan(db), listCheckins(db, shiftDay(today, -13)), listShoes(db), getSetting<RacePlans>(db, RACE_PLANS_KEY, {}), getSetting<unknown>(db, RACE_CALENDAR_KEY, [])])
  const calendar = validCalendar(calRaw) ? calRaw : []
  const found = findRaceById(active?.plan.races ?? [], calendar, raceId)
  if (!found) return null
  const { race } = found
  const asOf = race.date <= today ? shiftDay(race.date, -1) : today
  const segments = bestSegments(base.streams, Date.parse(`${asOf}T00:00:00Z`) - 42 * DAY)
  const prediction = predict({ activities: base.activities.filter((a) => a.date <= asOf), types: base.types, segments, asOf, distanceKm: race.distanceKm, maxHr: base.settings.maxHr })
  // 13C: prediksi sekarang (setelah lomba), termasuk lomba itu sendiri
  const after = race.date < today ? predict({ activities: base.activities.filter((a) => a.date <= today), types: base.types, segments: bestSegments(base.streams, Date.parse(`${today}T00:00:00Z`) - 42 * DAY), asOf: today, distanceKm: race.distanceKm, maxHr: base.settings.maxHr }) : null
  const totals = shoeTotals(shoes, base.activities)
  const picked = raceShoe(totals, shoeUsage(shoes, base.activities, base.types, today))
  const state: RacePlanState = { ...DEFAULT_RACE_PLAN, ...plans[race.id] }
  const candidates = base.activities.filter((a) => a.date >= shiftDay(race.date, -1) && a.date <= shiftDay(race.date, 1)).sort((a, b) => a.date.localeCompare(b.date))
  const auto = findRaceActivity(race, base.activities)
  const chosen = state.activityId ? (base.activities.find((a) => a.id === state.activityId) ?? null) : auto
  const stream = chosen ? (base.streamById.get(chosen.id) ?? null) : null
  const recChecks = race.date < today ? await listCheckins(db, race.date) : []
  // Paket L: lomba berikutnya (bukan santai, ≤ 90 hari) & rekor pribadi untuk evaluasi
  const upcoming = [...(active?.plan.races ?? []), ...calendar.filter((c) => !(active?.plan.races ?? []).some((p) => sameRace(p, c))).map(calendarAsPlanRace)]
  const next = upcoming.filter((r) => r.date > race.date && r.date <= shiftDay(race.date, 90) && r.goal !== 'fun' && r.id !== race.id).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  const records = race.date <= today && chosen ? (await loadRecords(today)).records : null
  return { next, records, race, source: found.source, startTime: found.startTime, active, prediction, after, state, plans, checkins, recChecks, activities: base.activities, shoe: picked?.total ?? null, shoeReason: picked?.reason, lthr: base.zones?.method === 'lthr' ? (base.lthr?.value ?? null) : null, candidates, chosen, stream }
}

const HEAT_LEVELS: HeatLevel[] = [0, 1, 2, 3]

/** Halaman rencana hari lomba: waktu acuan, pacing per km, checklist race week, hasil setelah lomba. */
export function RacePlanView({ raceId }: { raceId: string }) {
  const today = useToday()
  const q = useLiveQuery(() => load(raceId, today), [raceId, today])
  const d = q.status === 'ready' ? q.data : null
  const back = (
    <a href={d?.source === 'calendar' ? hrefFor('training', 'plan', 'races') : hrefFor('training', 'plan')} className="inline-flex items-center gap-1 text-sm text-ink-2" data-race-back>
      <ArrowLeft size={15} aria-hidden /> {d?.source === 'calendar' ? 'Jadwal lomba' : 'Jadwal'}
    </a>
  )
  const view = useMemo(() => {
    if (!d) return null
    const fun = d.race.goal === 'fun'
    const goal = goalTime(d.race, d.prediction)
    const rows = goal.sec ? pacePlan(d.race.distanceKm, heatAdjusted(goal.sec, d.state.heat ?? 0), fun ? 'even' : d.state.strategy) : []
    const days = daysTo(today, d.race.date)
    const pain = recentPain(d.checkins, today)
    const checklist = raceChecklist({ race: d.race, today, workouts: d.source === 'plan' ? (d.active?.workouts ?? null) : null, checkins: d.checkins, pain, shoe: d.shoe, shoeReason: d.shoeReason, startTime: d.startTime })
    const an = d.stream ? analyzeStream(d.stream) : null
    const result0 = d.chosen ? raceResult(d.chosen, goal.sec, fun ? null : d.prediction, an?.splits ?? null) : null
    // Paket L: waktu resmi (isian evaluasi) menggantikan waktu jam
    const off = d.state.review?.officialSec ?? null
    const result = result0 && off ? { ...result0, timeSec: off, vsGoalSec: goal.sec ? off - goal.sec : null, vsPrediction: d.prediction.range && d.prediction.confidence !== 'low' && !fun ? (off < d.prediction.range[0] ? ('faster' as const) : off > d.prediction.range[1] ? ('slower' as const) : ('within' as const)) : null } : result0
    const compare = an && rows.length ? compareSplits(rows, an.splits) : null
    const insights = result && d.chosen ? raceInsights({ result, timeSec: result.timeSec, distanceKm: d.race.distanceKm, splits: an?.splits ?? null, compare, answers: d.state.review ?? null, gpsKm: d.chosen.distanceKm, fun, next: d.next ? { name: d.next.name, date: d.next.date, distanceKm: d.next.distanceKm, targetSec: d.next.targetSec ?? null } : null }) : []
    const broke = d.records && d.chosen ? recordsBy(d.records, d.chosen.id) : []
    // pemulihan untuk lomba INI (bukan lomba terakhir) selama ≤ 28 hari setelahnya
    const since = -days
    const rec: Recovery | null =
      since >= 1 && since <= RECOVERY_MAX_DAYS
        ? (() => {
            const windowDays = recoveryDays(d.race.distanceKm, fun)
            return { race: d.race, fun, day: since, windowDays, hardFrom: addRecDay(d.race.date, windowDays + 1) }
          })()
        : null
    const recovery = rec ? { r: rec, days: postRaceDays(d.race.date, d.recChecks, today), readiness: returnReadiness(rec, d.recChecks, d.activities, today) } : null
    return { goal, rows, days, checklist, result, compare, recovery, insights, broke, official: off !== null }
  }, [d, today])

  if (q.status === 'loading') return <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>
  if (!d || !view)
    return (
      <div className="space-y-3">
        {back}
        <Card>
          <EmptyState icon={<Flag size={22} />} title="Lomba tidak ditemukan" description="Lomba ini tidak ada di program aktif maupun Jadwal lomba." />
        </Card>
      </div>
    )

  const { race, state, prediction } = d
  const { goal, rows, days, checklist, result, compare, recovery, insights, broke, official } = view
  const save = (next: Partial<RacePlanState>) => void setSetting(getDb(), RACE_PLANS_KEY, { ...d.plans, [race.id]: { ...state, ...next } })
  const done = days <= 0
  const fun = race.goal === 'fun'
  const hrFrom = Math.ceil(race.distanceKm * 0.85)

  return (
    <div className="space-y-3" data-race-plan={race.id} data-race-source={d.source}>
      {back}
      <div>
        <p className="text-xs text-ink-3">
          {formatDate(race.date)} · {race.distanceKm.toLocaleString('id-ID')} km{d.startTime ? ` · start ${d.startTime}` : ''}
        </p>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
          <span>{race.name}</span>
          <GoalBadge fun={fun} />
        </h2>
        <p className="text-sm text-ink-2" data-race-days={days}>
          {days > 0 ? `${days} hari lagi` : days === 0 ? 'Hari ini' : `Selesai ${-days} hari lalu`}
        </p>
      </div>

      {/* Waktu acuan */}
      <Card title="Waktu acuan" icon={<Timer size={14} aria-hidden />}>
        <div className="space-y-2" data-race-goal={goal.source ?? 'none'}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-2xl font-semibold tabular-nums text-ink" data-goal-time>
                {goal.sec ? formatRaceTime(goal.sec) : '—'}
              </p>
              <p className="text-xs text-ink-2">
                {goal.sec ? `${formatPace(goal.sec / race.distanceKm)} /km rata-rata · ${goal.source === 'target' ? 'target' : 'tengah prediksi'}` : 'belum ada acuan'}
              </p>
            </div>
          </div>
          {!fun && prediction.range && (
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2" data-race-prediction>
              Prediksi {done ? 'sebelum lomba' : 'saat ini'}: {formatRaceTime(prediction.range[0])}–{formatRaceTime(prediction.range[1])}
              <span className={`rounded-full border px-1.5 text-[10px] ${CONF_TONE[prediction.confidence]}`}>{CONFIDENCE_LABEL[prediction.confidence]}</span>
            </p>
          )}
          {!fun && done && d.after?.range && (
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2" data-race-prediction-after>
              Prediksi sekarang (setelah lomba): {formatRaceTime(d.after.range[0])}–{formatRaceTime(d.after.range[1])}
              <span className={`rounded-full border px-1.5 text-[10px] ${CONF_TONE[d.after.confidence]}`}>{CONFIDENCE_LABEL[d.after.confidence]}</span>
            </p>
          )}
          {goal.note && <p className={cn('text-xs', goal.warn ? 'text-warn' : 'text-ink-3')} data-goal-note={goal.warn ? 'warn' : 'info'}>{goal.note}</p>}
        </div>
      </Card>

      {/* Pacing */}
      {goal.sec && (
        <Card title="Rencana pacing" icon={<Flag size={14} aria-hidden />}>
          <div className="space-y-3" data-race-pacing={fun ? 'fun' : state.strategy}>
            {fun ? (
              <p className="text-xs text-ink-2" data-fun-pacing>
                Pace rata sepanjang jalan — patokan saja. Jalan kaki sebentar atau berhenti untuk foto itu wajar; nikmati.
              </p>
            ) : (
              <>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Strategi">
              {STRATEGIES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={state.strategy === s}
                  onClick={() => save({ strategy: s })}
                  className={cn('rounded-lg border px-1 py-2 text-xs font-medium', state.strategy === s ? 'border-volt bg-volt text-volt-ink' : 'border-line text-ink-2')}
                  data-strategy={s}
                >
                  {STRATEGY_LABEL[s]}
                </button>
              ))}
            </div>
            <p className="text-xs text-ink-2">{STRATEGY_HINT[state.strategy]}</p>
              </>
            )}
            <div data-race-heat={state.heat ?? 0}>
              <p className="mb-1 text-xs font-medium text-ink">Suhu pagi lomba (perkiraan)</p>
              <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Suhu">
                {HEAT_LEVELS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={(state.heat ?? 0) === h}
                    onClick={() => save({ heat: h })}
                    className={cn('rounded-lg border px-1 py-1.5 text-[11px] font-medium', (state.heat ?? 0) === h ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2')}
                    data-heat={h}
                  >
                    {HEAT_LABEL[h]}
                  </button>
                ))}
              </div>
              {(state.heat ?? 0) > 0 && goal.sec && (
                <p className="mt-1 text-xs text-warn" data-heat-note>
                  Dilonggarkan +{Math.round(HEAT_PCT[state.heat!] * 1000) / 10}% → {formatRaceTime(heatAdjusted(goal.sec, state.heat!))}. {HEAT_HINT}
                </p>
              )}
            </div>
            <table className="w-full text-xs" data-pace-table>
              <thead>
                <tr className="text-left text-ink-3">
                  <th className="py-1 font-normal">Km</th>
                  <th className="py-1 text-right font-normal">Pace</th>
                  <th className="py-1 text-right font-normal">Waktu</th>
                  {!fun && <th className="py-1 text-right font-normal">HR</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const band = d.lthr ? hrBand(race.distanceKm, d.lthr) : null
                  return (
                    <tr key={r.km} className="border-t border-line" data-pace-row={r.km}>
                      <td className="py-1.5 text-ink-2">{r.distM < 1000 ? `${r.km - 1}–${(r.km - 1 + r.distM / 1000).toLocaleString('id-ID')}` : r.km}</td>
                      <td className="py-1.5 text-right tabular-nums text-ink">{formatPace(r.paceSec)}</td>
                      <td className="py-1.5 text-right tabular-nums text-ink-2">{formatRaceTime(r.cumSec)}</td>
                      {!fun && <td className="py-1.5 text-right tabular-nums text-ink-3">{!band ? '—' : r.km > hrFrom ? 'bebas' : `${band[0]}–${band[1]}`}</td>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!fun && <ul className="space-y-0.5 text-[11px] text-ink-3">
              <li>• {d.lthr ? `HR: kisaran umum untuk jarak ini dari LTHR ${d.lthr}. 15% terakhir boleh naik. HR di awal sering naik karena tegang — patokan utama tetap pace & rasa.` : 'HR “—”: LTHR belum diketahui (isi lewat Lari › Progres › Ubah, atau tes 30 menit).'}</li>
              <li>• Aplikasi belum tahu kontur rute: di tanjakan jaga usaha, bukan pace; kembalikan di turunan.</li>
              <li>• Cuaca panas/lembap (pagi Jakarta) biasanya membuat pace yang sama terasa lebih berat — lebih baik mulai lebih lambat.</li>
            </ul>}
          </div>
        </Card>
      )}

      {/* Checklist race week */}
      {days >= 0 && days <= 14 && (
        <Card title={fun ? 'Checklist lari santai' : 'Checklist race week'} icon={<ClipboardList size={14} aria-hidden />}>
          <ul className="space-y-2" data-race-checklist>
            {checklist.map((c) => {
              const checked = state.checked.includes(c.id)
              const later = days > c.fromDay
              return (
                <li key={c.id} className={cn('flex gap-3 rounded-xl bg-surface-2 p-3', later && 'opacity-60')} data-check={c.id} data-status={c.status ?? 'manual'}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    aria-label={c.title}
                    onClick={() => save({ checked: checked ? state.checked.filter((x) => x !== c.id) : [...state.checked, c.id] })}
                    className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border', checked ? 'border-volt bg-volt text-volt-ink' : 'border-line-strong')}
                  >
                    {checked && <Check size={13} aria-hidden />}
                  </button>
                  <div className="min-w-0">
                    <p className={cn('text-sm font-medium', c.status === 'warn' ? 'text-warn' : 'text-ink')}>{c.title}</p>
                    <p className="mt-0.5 text-xs text-ink-2">{c.detail}</p>
                    {later && <p className="mt-0.5 text-[11px] text-ink-3">mulai H-{c.fromDay}</p>}
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {/* Pemulihan */}
      {recovery && (
        <Card title="Pemulihan" icon={<HeartPulse size={14} aria-hidden />}>
          <RecoveryDetail r={recovery.r} days={recovery.days} readiness={recovery.readiness} />
        </Card>
      )}

      {/* Hasil */}
      {done && (
        <Card title="Hasil lomba" icon={<Trophy size={14} aria-hidden />}>
          <div className="space-y-3" data-race-result>
            {d.candidates.length > 0 && (
              <label className="block text-xs text-ink-3">
                Lari lomba
                <select
                  value={d.chosen?.id ?? ''}
                  onChange={(e) => save({ activityId: e.target.value || null })}
                  className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-2 px-2 text-sm text-ink"
                  data-race-activity
                >
                  {!d.chosen && <option value="">— pilih —</option>}
                  {d.candidates.map((a) => (
                    <option key={a.id} value={a.id}>
                      {formatDate(a.date)} · {a.name} · {a.distanceKm?.toLocaleString('id-ID') ?? '—'} km
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!d.chosen ? (
              <p className="text-sm text-ink-2" data-race-missing>
                Lari lomba belum ditemukan.{' '}
                <a href={hrefFor('runs', 'import')} className="font-medium text-volt">
                  Import GPX/Strava →
                </a>
              </p>
            ) : (
              result && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-surface-2 p-3">
                      <p className="text-xs text-ink-3">Waktu</p>
                      <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink" data-result-time>
                        {formatRaceTime(result.timeSec)}
                      </p>
                      <p className="text-[11px] text-ink-2">{official ? 'waktu resmi' : result.basis === 'elapsed' ? 'waktu total jam (mendekati resmi)' : 'waktu bergerak'}</p>
                    </div>
                    <div className="rounded-xl bg-surface-2 p-3">
                      <p className="text-xs text-ink-3">vs acuan</p>
                      <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink" data-result-vs-goal>
                        {result.vsGoalSec !== null ? signed(result.vsGoalSec) : '—'}
                      </p>
                      <p className="text-[11px] text-ink-2">
                        {fun ? 'lari santai — tidak dibandingkan dengan prediksi' : result.vsPrediction === 'faster' ? 'lebih cepat dari prediksi' : result.vsPrediction === 'slower' ? 'lebih lambat dari prediksi' : result.vsPrediction === 'within' ? 'di dalam rentang prediksi' : 'prediksi belum cukup yakin'}
                      </p>
                    </div>
                  </div>
                  {result.halfDiff !== null && (
                    <p className="text-xs text-ink-2" data-result-half={result.halfDiff}>
                      Paruh kedua {Math.abs(result.halfDiff)} dtk/km {result.halfDiff > 0 ? 'lebih lambat' : result.halfDiff < 0 ? 'lebih cepat' : 'sama'} dari paruh pertama
                      {result.halfDiff > 10 ? ' — awal kemungkinan terlalu cepat, atau ada tanjakan/panas di akhir.' : result.halfDiff < -3 ? ' — negative split.' : '.'}
                    </p>
                  )}
                  {compare && (
                    <table className="w-full text-xs" data-compare-table>
                      <thead>
                        <tr className="text-left text-ink-3">
                          <th className="py-1 font-normal">Km</th>
                          <th className="py-1 text-right font-normal">Rencana</th>
                          <th className="py-1 text-right font-normal">Aktual</th>
                          <th className="py-1 text-right font-normal">Selisih</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compare.map((c) => (
                          <tr key={c.km} className="border-t border-line" data-compare-row={c.km}>
                            <td className="py-1.5 text-ink-2">{c.km}</td>
                            <td className="py-1.5 text-right tabular-nums text-ink-2">{formatPace(c.planPace)}</td>
                            <td className="py-1.5 text-right tabular-nums text-ink">{c.actualPace !== null ? formatPace(c.actualPace) : '—'}</td>
                            <td className={cn('py-1.5 text-right tabular-nums', c.deltaSec === null ? 'text-ink-3' : c.deltaSec > 5 ? 'text-warn' : 'text-ink-2')}>{c.deltaSec === null ? '—' : `${c.deltaSec > 0 ? '+' : ''}${c.deltaSec} dtk`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {!compare && !fun && <p className="text-xs text-ink-3">Import file GPX lari ini untuk melihat rencana vs aktual per km.</p>}
                  {fun ? (
                    d.chosen.runType?.type !== 'easy' ? (
                      <button type="button" onClick={() => void setRunType(getDb(), d.chosen!.id, 'easy', Date.now())} className="h-10 w-full rounded-xl border border-sky-400/50 text-sm font-medium text-sky-300" data-mark-fun>
                        Tandai sebagai lari santai
                      </button>
                    ) : (
                      <p className="text-xs text-ok" data-marked-fun>
                        Ditandai sebagai lari santai — tidak dipakai untuk prediksi & VDOT.
                      </p>
                    )
                  ) : d.chosen.runType?.type !== 'race' ? (
                    <button type="button" onClick={() => void setRunType(getDb(), d.chosen!.id, 'race', Date.now())} className="h-10 w-full rounded-xl border border-volt/50 text-sm font-medium text-volt" data-mark-race>
                      Tandai sebagai lomba
                    </button>
                  ) : (
                    <p className="text-xs text-ok" data-marked-race>
                      Ditandai sebagai lomba — prediksi & VDOT berikutnya memakai hasil ini.
                    </p>
                  )}
                  <RaceEvaluation run={{ source: d.source, race, state, activity: d.chosen }} insights={insights} broke={broke} />
                  <RaceJourneyCard race={race} today={today} />
                </>
              )
            )}
          </div>
        </Card>
      )}
    </div>
  )
}
