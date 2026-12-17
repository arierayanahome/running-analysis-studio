import { CalendarCheck, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { localDate } from '../../modules/activities'
import { listCheckins } from '../../modules/checkin'
import { buildWeekly, lastWeekOf, type WeeklyReport } from '../../modules/insights'
import { getActivePlan, pacesFrom } from '../../modules/plan'
import { EMPTY_PHYSIO, PHYSIO_KEY, weekMix, zoneContext, type IntensityMix, type PhysioSettings } from '../../modules/physio'
import { computeLoads, rpeByDate, weekLoad, type WeekLoad } from '../../modules/load'
import { listShoes } from '../../modules/shoes'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import type { RunType } from '../../modules/storage/types'
import { classifyRun, paceReference, type TypeSource } from '../../modules/streams'
import { listStrength } from '../../modules/strength'

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const DAY_S = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const dd = (d: string) => `${Number(d.slice(8, 10))} ${SHORT[Number(d.slice(5, 7)) - 1]}`
const dow = (d: string) => DAY_S[(new Date(Date.parse(`${d}T00:00:00Z`)).getUTCDay() + 6) % 7]
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const fmt = (n: number, d = 1) => n.toLocaleString('id-ID', { maximumFractionDigits: d })
export const weekRange = (week: string) => `${dd(week)}–${dd(shift(week, 6))}`
const TONE_DOT = { warn: 'bg-warn', info: 'bg-ink-3', ok: 'bg-ok' } as const

/** Data mentah untuk ringkasan mingguan (dipakai Beranda & Lari). */
export async function loadWeeklyInput(today: string) {
  const db = getDb()
  const [activities, streams, active, strength, checkins, shoes, physio, journal] = await Promise.all([
    db.activities.toArray(),
    db.activityStreams.toArray(),
    getActivePlan(db),
    listStrength(db),
    listCheckins(db),
    listShoes(db),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
    db.performanceJournal.toArray(),
  ])
  const ref = paceReference(active ? pacesFrom(active.plan.start.ref) : null, activities, Date.now())
  const byId = new Map(activities.map((a) => [a.id, a]))
  const types = new Map<string, { type: RunType; source: TypeSource }>()
  activities.forEach((a) => a.runType && types.set(a.id, { type: a.runType.type, source: 'confirmed' }))
  streams.forEach((s) => {
    const a = byId.get(s.activityId)
    if (a && !a.runType) types.set(a.id, { type: classifyRun(s, ref).type, source: 'suggested' })
  })
  const plan = active ? { settings: active.plan.settings, workouts: active.workouts, holds: active.plan.holds } : null
  const zctx = zoneContext({ ...EMPTY_PHYSIO, ...physio }, activities, streams, (id) => types.get(id)?.type ?? null, today)
  const loads = computeLoads(activities, { zones: zctx.zones, maxHr: zctx.maxHr.value, streams: zctx.streamMap, types: new Map([...types].map(([k, v]) => [k, v.type])), rpeByDate: rpeByDate(journal, activities) })
  const firstRun = activities.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)
  return { today, activities, types, strength, plan, checkins, shoes, zctx, loads, firstRun }
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-surface-2 px-2 py-1.5">
      <p className="text-[10px] text-ink-3">{label}</p>
      <p className="text-sm font-medium tabular-nums text-ink">{value}</p>
      {sub && <p className="text-[10px] text-ink-3">{sub}</p>}
    </div>
  )
}

/** Isi ringkasan satu minggu. */
export function WeeklyBody({ r, compact = false, mix = null, load = null }: { r: WeeklyReport; compact?: boolean; mix?: IntensityMix | null; load?: WeekLoad | null }) {
  const { run, recovery, strength, focus } = r
  return (
    <div className="space-y-3" data-weekly={r.week} data-weekly-complete={r.runDataComplete}>
      {/* Lari */}
      {r.runDataComplete ? (
        <div data-weekly-run>
          <div className="grid grid-cols-3 gap-1.5">
            <Stat label="Jarak" value={`${fmt(run.km)} km`} sub={run.plannedKm !== null ? `rencana ${fmt(run.plannedKm)}` : `${run.count} lari`} />
            <Stat label="Sesi kunci" value={run.keyPlanned ? `${run.keyDone}/${run.keyPlanned}` : '—'} sub={run.sessionsDue ? `sesi ${run.sessionsDone}/${run.sessionsDue}` : undefined} />
            <Stat label="vs 3 mgg" value={run.changePct === null ? '—' : `${run.changePct > 0 ? '+' : ''}${run.changePct}%`} sub={run.baseKm !== null ? `rata-rata ${fmt(run.baseKm)} km` : undefined} />
          </div>
          <p className="mt-1.5 text-xs text-ink-2">
            Terjauh {run.longestKm !== null ? `${fmt(run.longestKm)} km` : '—'}
            {run.easyPct !== null && ` · porsi santai ${run.easyPct}%${run.plannedEasyPct !== null ? ` (rencana ${run.plannedEasyPct}%)` : ''}`}
            {strength.target !== null ? ` · strength ${strength.done}/${strength.target}` : strength.done ? ` · strength ${strength.done}` : ''}
          </p>
          {run.adjusted > 0 && <p className="mt-1 text-xs text-ink-2">{run.adjusted} sesi diistirahatkan karena kondisi badan (bukan terlewat).</p>}
          {load && load.runs > 0 && (
            <p className="mt-1 text-xs text-ink-2" data-weekly-load={load.run}>
              Beban lari {load.run}
              {load.prevAvg !== null ? ` · rata-rata 4 minggu sebelumnya ${load.prevAvg}` : ''}{' '}
              <span className="text-ink-3">({load.measuredPct}% dari HR terukur)</span>
            </p>
          )}
          {mix && (
            <p className="mt-1 text-xs text-ink-2" data-weekly-zones={mix.lowPct}>
              Zona HR: rendah {mix.lowPct}% · sedang {mix.midPct}% · tinggi {mix.highPct}%{' '}
              <span className="text-ink-3">
                ({mix.runs} dari {mix.totalRuns} lari ber-HR)
              </span>
            </p>
          )}
        </div>
      ) : (
        <a href={hrefFor('runs', 'import')} className="block rounded-lg bg-warn/10 p-2.5 text-xs text-ink" data-weekly-incomplete>
          Lari minggu ini sepertinya belum di-import semua — import GPX/Strava terbaru dulu supaya angka lari tidak menyesatkan. →
        </a>
      )}

      {/* Pemulihan */}
      <div data-weekly-recovery>
        <p className="text-xs font-medium text-ink-2">Pemulihan · check-in {recovery.days}/7 hari</p>
        {recovery.enough ? (
          <p className="mt-0.5 text-xs text-ink">
            Tidur {recovery.sleepAvg !== null ? `${fmt(recovery.sleepAvg)} j` : '—'} · lelah {recovery.fatigueAvg !== null ? `${fmt(recovery.fatigueAvg)}/5` : '—'} · pegal {recovery.sorenessAvg !== null ? `${fmt(recovery.sorenessAvg)}/5` : '—'} (rata-rata)
          </p>
        ) : (
          <p className="mt-0.5 text-xs text-ink-3">{recovery.days ? 'Kurang dari 3 hari — data kurang untuk rata-rata.' : 'Tidak ada check-in pada minggu ini.'}</p>
        )}
        {recovery.pains.length > 0 && <p className="mt-0.5 text-xs text-ink-2">Nyeri: {recovery.pains.map((p) => `${p.label.toLowerCase()} maks ${p.max}/10 (${p.days} hari)`).join(' · ')}</p>}
      </div>

      {/* Catatan */}
      {r.notes.length > 0 && (
        <ul className="space-y-1">
          {r.notes.map((n) => (
            <li key={n.id} className="flex gap-2 text-xs text-ink" data-weekly-note={n.id}>
              <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${TONE_DOT[n.tone]}`} aria-hidden />
              <span>
                {n.title}
                {!compact && n.text && <span className="text-ink-3"> — {n.text}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Fokus */}
      <div className="rounded-xl border border-volt/30 bg-volt/5 p-2.5" data-weekly-focus>
        <p className="text-xs font-medium text-volt">Fokus minggu {weekRange(focus.week)}</p>
        {focus.plannedKm !== null && (
          <p className="mt-0.5 text-xs text-ink-2">
            Rencana {fmt(focus.plannedKm)} km
            {focus.keySessions.length > 0 && ` · kunci: ${focus.keySessions.map((k) => `${k.title} ${dow(k.date)}${k.km ? ` ${fmt(k.km)} km` : ''}`).join(', ')}`}
          </p>
        )}
        {focus.hold && <p className="mt-0.5 text-xs text-ink-2">Volume ditahan: {focus.hold}</p>}
        <p className="mt-1 text-sm text-ink">{focus.advice}</p>
      </div>
    </div>
  )
}

/** Kartu Beranda (Senin–Rabu): ringkasan minggu lalu, bisa ditutup. */
export function WeeklyCard({ r, mix = null, load = null, onDismiss }: { r: WeeklyReport; mix?: IntensityMix | null; load?: WeekLoad | null; onDismiss: () => void }) {
  return (
    <Card
      title={`Minggu lalu · ${weekRange(r.week)}`}
      icon={<CalendarCheck size={14} aria-hidden />}
      action={
        <span className="flex items-center gap-3">
          <a href={hrefFor('runs')} className="text-xs font-medium text-volt">
            Detail
          </a>
          <button type="button" onClick={onDismiss} aria-label="Tutup ringkasan minggu lalu" className="text-ink-3" data-weekly-dismiss>
            <X size={16} aria-hidden />
          </button>
        </span>
      }
    >
      <div data-home-weekly>
        <WeeklyBody r={r} compact mix={mix} load={load} />
      </div>
    </Card>
  )
}

/** Lari › Ringkasan: ringkasan per minggu, bisa mundur sampai 12 minggu. */
export function WeeklyPanel() {
  const [today] = useState(() => localDate(Date.now()))
  const latest = lastWeekOf(today)
  const [back, setBack] = useState(0)
  const week = shift(latest, -7 * back)
  const q = useLiveQuery(() => loadWeeklyInput(today), [today])
  if (q.status !== 'ready' || !q.data.activities.length) return null
  const r = buildWeekly({ ...q.data, week })
  const mix = weekMix(q.data.zctx, q.data.activities, week)
  const load = weekLoad(q.data.loads, week, q.data.firstRun)
  return (
    <Card title="Ringkasan mingguan" icon={<CalendarCheck size={14} aria-hidden />}>
      <div className="mb-2 flex items-center justify-between" data-weekly-nav>
        <button type="button" onClick={() => setBack((b) => Math.min(11, b + 1))} disabled={back >= 11} aria-label="Minggu sebelumnya" className="grid size-8 place-items-center rounded-lg border border-line text-ink-2 disabled:opacity-40">
          <ChevronLeft size={16} aria-hidden />
        </button>
        <span className="text-sm font-medium text-ink" data-weekly-label>
          {weekRange(week)}
          {back === 0 ? ' · minggu lalu' : ''}
        </span>
        <button type="button" onClick={() => setBack((b) => Math.max(0, b - 1))} disabled={back === 0} aria-label="Minggu berikutnya" className="grid size-8 place-items-center rounded-lg border border-line text-ink-2 disabled:opacity-40">
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>
      <WeeklyBody r={r} mix={mix} load={load} />
    </Card>
  )
}
