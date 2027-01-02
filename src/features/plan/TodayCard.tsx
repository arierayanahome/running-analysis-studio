import { lazySheet } from '../../components/ui/lazySheet'
import { CalendarDays, Check, Undo2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useToday } from '../../lib/today'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { EditedBadge } from './EditedBadge'
import { formatDate } from '../../lib/format'
import { listActivities } from '../../modules/activities'
import { listCheckins } from '../../modules/checkin'
import {
  adjustedLabel,
  cadenceOf,
  CAD_TICKS,
  cadPos,
  DAY_LONG,
  dayActual,
  dayOfWeek,
  distBar,
  distOver,
  effectiveStatus,
  finishRange,
  formatDuration,
  formatPaceRange,
  getActivePlan,
  hrPos,
  matchWorkouts,
  setAdjustment,
  suggestAdjustment,
  upcomingRecoveryAdjust,
  type AdjustSuggestion,
  type DayActual,
} from '../../modules/plan'
import { formatPace } from '../../modules/journal'
import { ZONE_LABEL, zoneOf, type Zones } from '../../modules/physio'
import { currentRecovery, daysBetween } from '../../modules/recovery'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import { DAILY_HEAT_KEY, HEAT_PERSONAL_KEY, validDailyHeat, validHeatPersonal } from '../../modules/heat'
import { HeatBlock } from './HeatBlock'
import type { PlanWorkout } from '../../modules/storage/types'
import { listStrength, summaryLine, templateById, templateSummary, withPlanSets } from '../../modules/strength'
import { loadProgramStatus } from './programStatus'
import { progressLine, skipText } from '../../modules/plan'
import { ZONE_COLORS } from '../physio/zoneColors'
import { readinessSummary } from '../../modules/readiness'
import { weekStart } from '../../modules/training'
import { VerdictPill, VerdictStrip } from './VerdictCard'
import { analyzeStream } from '../../modules/streams'
import type { StickerStats } from '../../modules/share'

const ShareSheet = lazySheet(() => import('../share/ShareSheet').then((m) => m.ShareSheet), (p) => p.open)
const StrengthSessionSheet = lazySheet(() => import('../strength/StrengthSessionSheet').then((m) => m.StrengthSessionSheet), (p) => p.open)

const HARD = new Set<PlanWorkout['kind']>(['quality', 'long'])

async function load(today: string, loadRatio: number | null) {
  const db = getDb()
  const active = await getActivePlan(db)
  if (!active) return null
  // 15P: 8 hari — baseline 7 hari untuk Kesiapan pagi (sama dengan sheet Kesiapan pagi)
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 8 * 86_400_000).toISOString().slice(0, 10)
  const [activities, strength, checkins, dailyHeat, heatPersonal] = await Promise.all([listActivities(db), listStrength(db), listCheckins(db, since), getSetting<unknown>(db, DAILY_HEAT_KEY, {}), getSetting<unknown>(db, HEAT_PERSONAL_KEY, {})])
  // 0.11.7: suhu pagi (hanya hari ini) & kelonggaran pribadi yang dipakai
  const heat = { level: validDailyHeat(dailyHeat) ? (dailyHeat[today] ?? null) : null, personal: validHeatPersonal(heatPersonal) ? heatPersonal : null }
  const matches = matchWorkouts(active.workouts, activities, strength)
  const todays = active.workouts.filter((w) => w.date === today)
  // Paket R: hari latihan berikutnya selalu dihitung (baris "Berikutnya" di kartu Hari ini)
  const first = active.workouts.filter((w) => w.date > today).sort((a, b) => a.date.localeCompare(b.date))[0]
  const after = first ? active.workouts.filter((w) => w.date === first.date) : []
  const nextDay = todays.length ? [] : after
  const checkedIn = checkins.some((c) => c.date === today)
  const suggestions = new Map<string, AdjustSuggestion>()
  const rec = currentRecovery(active.plan.races, today)
  const recovery = rec && !rec.fun ? { raceName: rec.race.name, day: rec.day, windowDays: rec.windowDays } : null
  // 15P: angka pagi (Kesiapan pagi) & lonjakan beban ikut menentukan saran — tidak lagi bertentangan dengan sheet Kesiapan pagi
  const readiness = readinessSummary(checkins, today)
  const signals = { readiness, loadRatio }
  for (const w of todays) {
    const s = suggestAdjustment(w, checkins, today, recovery, signals)
    if (s) suggestions.set(w.id, s)
  }
  const oneOdd = readiness.hasMorning && readiness.status?.tone === 'warn' && readiness.metrics.filter((m) => m.unusual).length === 1 ? readiness.status.text : null
  // Paket R: sesi berat berikutnya yang masih di masa pemulihan → saran yang sama dengan hari-H (tidak bertentangan dengan kartu pemulihan)
  for (const w of after) {
    const s = upcomingRecoveryAdjust(w, recovery, daysBetween(today, w.date))
    if (s) suggestions.set(w.id, s)
  }
  const actual = dayActual(activities, today)
  const streams = actual ? await db.activityStreams.bulkGet(actual.runs.map((r) => r.id)) : []
  const hrStream = streams.some((x) => !!x?.hr)
  // 10T: cadence (rekaman per detik), elevasi, split per km (satu rekaman), lomba berikutnya — untuk baris Cadence & stiker bagikan
  const cad = cadenceOf(streams)
  const ids = new Set(actual?.runs.map((r) => r.id) ?? [])
  const gains = activities.filter((a) => ids.has(a.id) && a.elevationGainM !== null).map((a) => a.elevationGainM!)
  const eleGain = gains.length ? gains.reduce((t, g) => t + g, 0) : null
  const one = actual?.runs.length === 1 ? streams[0] : undefined
  const splits = one ? analyzeStream(one).splits.filter((x) => x.distM >= 999 && x.paceSec !== null).map((x) => Math.round(x.paceSec!)) : null
  const race = active.plan.races.filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  const raceInfo = race ? { name: race.name, daysLeft: Math.round((Date.parse(race.date) - Date.parse(today)) / 86_400_000), targetSec: race.targetSec } : null
  // 12C: ringkasan program satu baris (minggu X/N · status · skor disiplin)
  const prog = await loadProgramStatus(today).catch(() => null)
  const program = prog
    ? { line: progressLine(prog.progress), score: prog.discipline.current?.score ?? null, review: dayOfWeek(today) === 0 && prog.discipline.last?.score != null ? { score: prog.discipline.last.score, label: prog.discipline.last.label } : null }
    : null
  // 15P tahap 2: keputusan mingguan minggu ini (ditampilkan langsung di kartu)
  const wk = weekStart(today)
  const verdict = active.plan.holds.find((h) => h.week === wk && h.verdict && h.verdict !== 'skip') ?? null
  const weekWorkouts = active.workouts.filter((w) => w.week === wk)
  return { heat, verdict, weekWorkouts, oneOdd, todays, nextDay, after, matches, suggestions, checkedIn, actual, hrStream, cad, eleGain, splits: splits?.length ? splits : null, race: raceInfo, program }
}

/** Kotak saran penyesuaian (check-in hari ini atau masa pemulihan). Saran, bukan keharusan. */
function SuggestBox({ w, sug }: { w: PlanWorkout; sug: AdjustSuggestion }) {
  return (
    <div className="mt-2 rounded-xl border border-warn/40 bg-warn/10 p-2.5" data-adjust-suggestion={sug.to}>
      <p className="text-xs font-medium text-warn">{sug.source === 'recovery' ? sug.reason : sug.source === 'signals' ? `Saran dari kesiapan pagi & beban: ${sug.reason}` : `Saran dari check-in: ${sug.reason}`}</p>
      <p className="mt-1 text-sm font-medium text-ink">{sug.title}</p>
      <p className="mt-0.5 text-xs text-ink-2">{sug.text}</p>
      {sug.note && <p className="mt-1 text-xs text-ink-2">{sug.note}</p>}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => save(w, sug, 'applied')} className="h-9 rounded-lg bg-volt text-xs font-semibold text-volt-ink" data-adjust-apply>
          Pakai saran
        </button>
        <button type="button" onClick={() => save(w, sug, 'kept')} className="h-9 rounded-lg border border-line text-xs text-ink-2" data-adjust-keep>
          {sug.source === 'recovery' ? `Tetap ${w.title.toLowerCase()}` : 'Tetap sesuai rencana'}
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-ink-3">Saran, bukan keharusan — kamu yang paling tahu kondisi badan.</p>
    </div>
  )
}

/** Paket R: "Besok" bila sesi berikutnya besok, selain itu nama hari + tanggal. */
function nextLabel(date: string, today: string): string {
  return daysBetween(today, date) === 1 ? `Besok, ${formatDate(date)}` : `Berikutnya ${DAY_LONG[dayOfWeek(date)]}, ${formatDate(date)}`
}

/** 10M: durasi rekomendasi — jarak × rentang target pace, atau durasi sesi bila program memakai menit */
function durationOf(w: PlanWorkout): string | null {
  return finishRange(w) ?? (w.durationMin ? `±${w.durationMin} menit` : null)
}

const save = (w: PlanWorkout, s: AdjustSuggestion, decision: 'applied' | 'kept') =>
  void setAdjustment(getDb(), w.id, { decision, to: s.to, km: s.km, reason: s.reason, at: Date.now() })

/** Kartu Beranda: latihan hari ini (atau berikutnya) dari program aktif + saran penyesuaian dari check-in. */
/** compact (15I, Beranda Ringkas): tanpa baris "Besok …" & baris program/disiplin (disiplin jadi kotak di Ringkas). */
export function TodayCard({ zones = null, compact = false, loadRatio = null }: { zones?: Zones | null; compact?: boolean; loadRatio?: number | null }) {
  const today = useToday()
  const q = useLiveQuery(() => load(today, loadRatio), [today, loadRatio])
  // 12C: lembar sesi strength (daftar gerakan + Mulai sesi)
  const [sheet, setSheet] = useState<PlanWorkout | null>(null)
  if (q.status !== 'ready' || !q.data) return null
  const { heat, verdict, weekWorkouts, oneOdd, todays, nextDay, after, matches, suggestions, checkedIn, actual, hrStream, cad, eleGain, splits, race, program } = q.data
  const list = todays.length ? todays : nextDay
  const runPlan = todays.find((w) => w.kind !== 'strength' && w.adjustment?.decision !== 'applied' && !w.edit?.rest) ?? null
  const status = (w: PlanWorkout) => effectiveStatus(w, matches.get(w.id), todays.length ? today : w.date)
  // 10R/10S: segitiga pojok — hijau bila semua sesi hari ini selesai (atau hari istirahat tapi sudah lari). 0.11.12: tanpa merah, karena hari ini belum habis
  const allDone = todays.length ? todays.every((w) => status(w) === 'done' || status(w) === 'adjusted') && (!!actual || todays.some((w) => status(w) === 'done')) : !!actual
  const zi = actual?.avgHr != null && zones ? zoneOf(actual.avgHr, zones) : null
  const sticker: StickerStats | null = actual
    ? {
        date: today,
        title: runPlan?.title ?? (todays.length ? null : 'Lari di luar jadwal'),
        km: actual.km,
        sec: actual.sec,
        paceSec: actual.paceSec !== null ? Math.round(actual.paceSec) : null,
        avgHr: actual.avgHr,
        cad,
        eleGain,
        zones: zones && zi !== null && actual.avgHr !== null ? { bounds: zones.bounds, idx: zi, label: ZONE_LABEL[zi]!, pos: hrPos(actual.avgHr, zones.bounds) } : null,
        splits,
        race,
      }
    : null
  return (
    <Card
      className="relative overflow-hidden border-volt/45!"
      title={todays.length ? 'Latihan hari ini' : actual ? 'Lari hari ini' : 'Latihan berikutnya'}
      icon={<CalendarDays size={14} aria-hidden />}
      action={
        <a href={hrefFor('training', 'plan')} className={`-my-3.5 py-3.5 text-xs font-medium text-volt${allDone ? ' mr-7' : ''}`} data-today-schedule>
          Lihat jadwal
        </a>
      }
    >
      {allDone && sticker && <ShareBadge stats={sticker} />}
      {allDone && !sticker && (
        <span
          className="absolute right-0 top-0 h-9 w-9 bg-ok [clip-path:polygon(0_0,100%_0,100%_100%)]"
          role="img"
          aria-label="Selesai"
          data-today-badge="done"
        />
      )}
      <div data-today-card>
        {!todays.length && actual && <ActualCompact actual={actual} plan={null} zones={zones} hrStream={hrStream} cad={cad} title="Lari di luar jadwal" />}
        {!list.length && !actual && <p className="text-sm text-ink-2">{todays.length === 0 && !nextDay.length ? 'Tidak ada latihan terjadwal lagi.' : 'Hari ini istirahat.'}</p>}
        {!todays.length && list.length > 0 && !actual && <p className="mb-2 text-xs text-ink-3">Hari ini istirahat. Berikutnya {DAY_LONG[dayOfWeek(list[0]!.date)]}, {formatDate(list[0]!.date)}:</p>}
        <ul className="space-y-2">
          {(todays.length || !actual ? list : []).map((w) => {
            const st = effectiveStatus(w, matches.get(w.id), today)
            const adj = w.adjustment
            const applied = adj?.decision === 'applied'
            const sug = !adj && st === 'planned' ? suggestions.get(w.id) : undefined
            // 10R/10S: sesi lari hari ini selalu format ringkas + bar; sebelum lari nilainya "—" agar tata letak tidak bergeser
            const compact = w === runPlan
            // 12C: strength = ringkasan umum + status rest day lari; ketuk → lembar sesi
            const strengthRow = w.kind === 'strength' && !applied && !w.edit?.rest
            const restDay = !list.some((x) => x.kind !== 'strength' && x.date === w.date && !x.edit?.rest && x.adjustment?.decision !== 'applied')
            const tpl = strengthRow ? templateById(w.strengthTemplateId ?? '') : undefined
            return (
              <li key={w.id} data-today-workout={w.kind}>
                {compact && (
                  <ActualCompact actual={actual} plan={w} zones={zones} hrStream={hrStream} cad={cad} title={w.title}>
                    <HeatBlock w={w} level={heat.level} personal={heat.personal} bounds={zones?.bounds ?? null} pace={actual?.paceSec ?? null} planned={st === 'planned'} otherSuggestion={suggestions.has(w.id)} />
                  </ActualCompact>
                )}
                {/* 10M: kiri = sesi + durasi rekomendasi; kanan = target pace besar. Keterangan usaha ("Santai — masih bisa ngobrol") ada di Jadwal. */}
                {strengthRow && (
                  <button type="button" onClick={() => setSheet(w)} className="block w-full text-left" data-today-strength={restDay ? 'rest-day' : 'after-run'}>
                    <p className="font-medium text-ink">
                      {restDay ? 'Rest day lari · Strength' : 'Setelah lari: Strength'}
                      {st === 'done' && !allDone && <Check size={14} strokeWidth={3} className="ml-1 inline align-[-2px] text-ok" aria-label="Selesai" />}
                      {w.edit && <EditedBadge />}
                    </p>
                    <p className="text-xs text-ink-2" data-today-strength-summary>
                      {tpl ? summaryLine(templateSummary(withPlanSets(tpl, w.description))) : 'Latihan kekuatan'}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-volt">Lihat gerakan & mulai →</p>
                  </button>
                )}
                {!compact && !strengthRow && <div className="flex items-start justify-between gap-3">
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
                      {w.edit && <EditedBadge />}
                    </p>
                    {!applied && w.kind !== 'strength' && !w.edit?.rest && (
                      <p className="text-xs text-ink-2" data-today-duration>
                        Durasi <span className="font-medium text-ink tabular-nums">{durationOf(w) ?? '—'}</span>
                      </p>
                    )}
                    {st === 'skipped' && <span className="mt-1 inline-block rounded-full bg-line px-2 py-0.5 text-[11px] font-medium text-ink-2" data-today-skip>{skipText(w)}</span>}
                    {applied && <span className="mt-1 inline-block rounded-full bg-line px-2 py-0.5 text-[11px] font-medium text-ink-2">Disesuaikan</span>}
                  </div>
                  {!applied && w.kind !== 'strength' && !w.edit?.rest && (
                    <div className="shrink-0 text-right" data-today-target>
                      <p className="text-lg font-semibold leading-tight tabular-nums text-ink">{w.paceSec ? formatPaceRange(w.paceSec).replace(/\s*\/km$/, '') : '—'}</p>
                      <p className="text-[11px] text-ink-3">{w.paceSec ? 'target pace /km' : 'target pace'}</p>
                    </div>
                  )}
                </div>}
                {(() => {
                  // 15P tahap 2: sesi yang diubah keputusan mingguan menyebut rencana awalnya
                  const o = verdict?.status === 'applied' ? verdict.orig?.find((x) => x.id === w.id) : undefined
                  return o ? (
                    <p className="mt-1 text-[11px] text-warn" data-today-verdict-tag>
                      Disesuaikan penilaian minggu · rencana awal {o.prev?.title ?? w.title} {o.km !== null ? `${o.km.toLocaleString('id-ID')} km` : ''}
                    </p>
                  ) : null
                })()}
                {sug && <SuggestBox w={w} sug={sug} />}
                {/* 15P: satu angka pagi tidak biasa → catatan yang sama dengan Kesiapan pagi (tanpa mengganti sesi) */}
                {!sug && !adj && oneOdd && w.date === today && HARD.has(w.kind) && st === 'planned' && (
                  <p className="mt-1.5 text-xs text-warn" data-today-readiness-note>
                    {oneOdd}
                  </p>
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
        {todays.length > 0 && actual && !runPlan && <ActualCompact actual={actual} plan={null} zones={zones} hrStream={hrStream} cad={cad} title="Lari di luar jadwal" />}
        {/* Paket R: hari latihan berikutnya selalu tampil (setelah sesi hari ini / lari di luar jadwal) + saran masa pemulihan */}
        {(todays.length > 0 || actual) && after.length > 0 && (!compact || after.some((w) => suggestions.has(w.id) || w.adjustment?.reason.startsWith('Pemulihan'))) && (
          <div className="mt-3 border-t border-line pt-2" data-today-after>
            {!compact && <p className="text-xs text-ink-3" data-today-next>
              {nextLabel(after[0]!.date, today)}: <span className="font-medium text-ink-2">{after.map((w) => (w.adjustment?.decision === 'applied' ? adjustedLabel(w.adjustment) : w.kind === 'strength' ? 'Strength' : `${w.title}${w.distanceKm !== null ? ` ${w.distanceKm.toLocaleString('id-ID')} km` : ''}`)).join(' + ')}</span>
            </p>}
            {after.map((w) => {
              const sug = suggestions.get(w.id)
              if (sug) return <SuggestBox key={w.id} w={w} sug={sug} />
              const adj = w.adjustment
              return adj?.reason.startsWith('Pemulihan') ? (
                <p key={w.id} className="mt-1 flex items-center justify-between gap-2 text-[11px] text-ink-3" data-adjust-decision={adj.decision}>
                  <span>{adj.decision === 'applied' ? `Disesuaikan: ${adj.reason}` : `Tetap sesuai rencana (${adj.reason})`}</span>
                  <button type="button" onClick={() => void setAdjustment(getDb(), w.id, null)} className="inline-flex shrink-0 items-center gap-1 text-ink-2" data-adjust-undo>
                    <Undo2 size={12} aria-hidden /> {adj.decision === 'applied' ? 'Kembali ke rencana' : 'Lihat saran'}
                  </button>
                </p>
              ) : null
            })}
          </div>
        )}
      </div>
      {verdict && !compact && <VerdictStrip h={verdict} workouts={weekWorkouts} today={today} />}
      {program && !compact && verdict?.status !== 'pending' && (
        <a href={hrefFor('training', 'plan')} className="mt-3 block border-t border-line pt-2 text-xs text-ink-2" data-home-program>
          {verdict?.verdict === 'go' && !verdict.status && <span className="mr-1.5 inline-block align-[1px]"><VerdictPill kind="go" /></span>}
          {program.line}
          {program.score !== null && (
            <>
              {' · '}disiplin <b className="font-semibold text-ink tabular-nums">{program.score}</b>
            </>
          )}
          {program.review && (
            <span className="block text-volt" data-home-review>
              Review minggu lalu: {program.review.score} · {program.review.label} →
            </span>
          )}
        </a>
      )}
      <StrengthSessionSheet open={sheet !== null} templateId={sheet?.strengthTemplateId ?? null} note={sheet?.description} done={sheet ? status(sheet) === 'done' : false} onClose={() => setSheet(null)} />
    </Card>
  )
}

const fmtKm = (km: number) => km.toLocaleString('id-ID', { maximumFractionDigits: 2 })

const EMPTY: DayActual = { km: null, sec: null, paceSec: null, avgHr: null, runs: [] }

/**
 * 10R: hasil lari hari ini dalam format kartu lama (sesi + jarak kiri, pace besar kanan) + bullet bar:
 * jarak vs rencana, pace vs pita target, HR di 5 zona.
 * 10S: sebelum lari (`actual` null) semua bagian tetap digambar dengan nilai "—" (bar kosong, tanpa penanda) — tidak ada angka tebakan.
 */
function ActualCompact({ actual: a, plan, zones, hrStream, cad: c, title, children }: { actual: DayActual | null; plan: PlanWorkout | null; zones: Zones | null; hrStream: boolean; cad: { avg: number; max: number } | null; title: string; children?: ReactNode }) {
  const actual = a ?? EMPTY
  const one = actual.runs.length === 1 ? actual.runs[0]! : null
  const href = one ? hrefFor('runs', one.id) : actual.runs.length ? hrefFor('runs', 'history') : hrefFor('training', 'plan')
  const zi = actual.avgHr !== null && zones ? zoneOf(actual.avgHr, zones) : null
  const dist = plan?.distanceKm ? (actual.km !== null ? distBar(actual.km, plan.distanceKm) : { fill: 0, tick: 100, pct: null }) : null
  const over = plan?.distanceKm && actual.km !== null ? distOver(actual.km, plan.distanceKm) : null
  const cad = a ? c : null
  return (
    <div data-today-actual={!a ? 'empty' : plan ? 'plan' : 'off-plan'}>
      <a href={href} className="flex items-start justify-between gap-3" data-actual-head>
        <div className="min-w-0">
          <p className="font-medium text-ink">
            {title}
            <span data-actual-km> · {actual.km !== null ? fmtKm(actual.km) : '—'} km</span>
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
      {children}

      {dist && plan?.distanceKm && (
        <div className="mt-1.5" data-bar="km">
          <div className="mb-0.5 flex justify-between text-[11px] text-ink-2">
            <span>Jarak</span>
            <span>
              <b className="font-semibold text-ink">{actual.km !== null ? fmtKm(actual.km) : '—'}</b> / {plan.distanceKm.toLocaleString('id-ID')} km ·{' '}
              {over ? (
                <b className={cn('font-semibold', over.much ? 'text-warn' : 'text-[color-mix(in_srgb,var(--color-volt)_45%,white)]')} data-km-over={over.much ? 'much' : 'slight'}>
                  +{fmtKm(over.km)} km
                </b>
              ) : (
                `${dist.pct ?? '—'}%`
              )}
            </span>
          </div>
          <div className="relative h-2 rounded-full bg-surface-2">
            {/* 0.11.39: bagian setelah garis rencana beda warna — hijau muda ≤ 110%, oranye di atasnya */}
            <div className={cn('absolute inset-y-0 left-0 bg-volt', over ? 'rounded-l-full' : 'rounded-full')} style={{ width: `${over ? dist.tick : dist.fill}%` }} data-km-fill />
            {over && <div className={cn('absolute inset-y-0 right-0 rounded-r-full', over.much ? 'bg-warn' : 'bg-[color-mix(in_srgb,var(--color-volt)_45%,white)]')} style={{ left: `${dist.tick}%` }} data-km-extra />}
            <div className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${dist.tick}%` }} title="rencana" />
          </div>
        </div>
      )}

      {((plan && plan.kind !== 'strength') || cad) && (
        // 11N: jarak Jarak → Cadence disamakan dengan Cadence → HR (bar + baris skala 14 px + 6 px)
        <div className={dist && plan?.distanceKm ? 'mt-5' : 'mt-1.5'} data-bar="cad">
          <div className="mb-0.5 flex justify-between gap-2 text-[11px] text-ink-2">
            <span>Cadence</span>
            <span data-cad-value>
              {cad ? (
                <>
                  avg <b className="font-semibold text-ink">{cad.avg}</b> · max <b className="font-semibold text-ink">{cad.max}</b> spm
                </>
              ) : (
                <b className="font-semibold text-ink">— spm</b>
              )}
            </span>
          </div>
          <div className="relative h-2 rounded-full bg-surface-2">
            {/* 0.11.39: terang = rata-rata, redup = sampai tertinggi (bukan target) */}
            {cad && <div className="absolute inset-y-0 left-0 rounded-full bg-volt/30" style={{ width: `${cadPos(cad.max)}%` }} data-cad-peak />}
            {cad && <div className={cn('absolute inset-y-0 left-0 bg-volt', cad.max > cad.avg ? 'rounded-l-full' : 'rounded-full')} style={{ width: `${cadPos(cad.avg)}%` }} data-cad-fill />}
            {cad && <div className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${cadPos(cad.max)}%` }} title="maks" data-cad-max />}
          </div>
          <div className="relative mt-0.5 h-3 text-[10px] leading-3 tabular-nums text-ink-3" data-cad-ticks>
            {CAD_TICKS.map((t) => (
              <span key={t} className="absolute -translate-x-1/2" style={{ left: `${cadPos(t)}%` }}>
                {t}
              </span>
            ))}
          </div>
        </div>
      )}

      {zones && (zi !== null || plan) && (
        <div className="mt-1.5" data-bar="hr" data-hr-labels={hrStream ? 'bpm' : 'zone'}>
          <div className="mb-0.5 flex justify-between text-[11px] text-ink-2">
            <span>HR rata-rata</span>
            <span>
              <b className="font-semibold text-ink">{actual.avgHr ?? '—'} bpm</b>
              {zi !== null && ` · ${ZONE_LABEL[zi]}`}
            </span>
          </div>
          <div className="relative flex gap-[3px]">
            {ZONE_COLORS.map((c, i) => (
              <div key={c} className={`h-2.5 flex-1 rounded-[3px] ${c} ${i === zi ? '' : 'opacity-25'}`} />
            ))}
            {actual.avgHr !== null && <div className="absolute -top-1 h-[18px] w-[3px] -translate-x-1/2 rounded-sm bg-white shadow-[0_0_0_2px_var(--color-surface)]" style={{ left: `${hrPos(actual.avgHr, zones.bounds)}%` }} data-hr-pin />}
          </div>
          {hrStream ? (
            <div className="relative mt-0.5 h-3 text-[10px] leading-3 tabular-nums text-ink-3">
              {zones.bounds.map((b, i) => (
                <span key={b} className="absolute -translate-x-1/2" style={{ left: `${(i + 1) * 20}%` }}>
                  {b}
                </span>
              ))}
            </div>
          ) : (
            <div className="mt-0.5 flex h-3 text-[10px] leading-3 text-ink-3">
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


/** 10T: segitiga hijau timbul (bisa ditekan) → popup bagikan stiker PNG. */
function ShareBadge({ stats }: { stats: StickerStats }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="absolute right-0 top-0 h-10 w-10 drop-shadow-[0_2px_2px_rgba(0,0,0,0.45)] transition-transform active:scale-90"
        aria-label="Selesai — bagikan lari hari ini"
        data-today-badge="done"
        data-share-open
      >
        <span className="absolute inset-0 bg-[linear-gradient(225deg,#7af0bf_0%,var(--color-ok)_45%,#24a873_100%)] shadow-[inset_-1px_1px_0_rgba(255,255,255,0.55)] [clip-path:polygon(0_0,100%_0,100%_100%)]" />
      </button>
      <ShareSheet open={open} onClose={() => setOpen(false)} stats={stats} />
    </>
  )
}
