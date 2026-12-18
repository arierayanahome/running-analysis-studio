import { CalendarDays, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { listActivities, localDate } from '../../modules/activities'
import { listCheckins } from '../../modules/checkin'
import { adjustedLabel, DAY_LONG, dayOfWeek, effectiveStatus, finishRange, formatPaceRange, getActivePlan, matchWorkouts, setAdjustment, suggestAdjustment, type AdjustSuggestion } from '../../modules/plan'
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
  return { todays, nextDay, matches, suggestions, checkedIn }
}

/** 10M: durasi rekomendasi — jarak × rentang target pace, atau durasi sesi bila program memakai menit */
function durationOf(w: PlanWorkout): string | null {
  return finishRange(w) ?? (w.durationMin ? `±${w.durationMin} menit` : null)
}

const save = (w: PlanWorkout, s: AdjustSuggestion, decision: 'applied' | 'kept') =>
  void setAdjustment(getDb(), w.id, { decision, to: s.to, km: s.km, reason: s.reason, at: Date.now() })

/** Kartu Beranda: latihan hari ini (atau berikutnya) dari program aktif + saran penyesuaian dari check-in. */
export function TodayCard() {
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(() => load(today), [today])
  if (q.status !== 'ready' || !q.data) return null
  const { todays, nextDay, matches, suggestions, checkedIn } = q.data
  const list = todays.length ? todays : nextDay
  return (
    <Card
      title={todays.length ? 'Latihan hari ini' : 'Latihan berikutnya'}
      icon={<CalendarDays size={14} aria-hidden />}
      action={
        <a href={hrefFor('training', 'plan')} className="text-xs font-medium text-volt">
          Jadwal
        </a>
      }
    >
      <div data-today-card>
        {!list.length && <p className="text-sm text-ink-2">{todays.length === 0 && !nextDay.length ? 'Tidak ada latihan terjadwal lagi.' : 'Hari ini istirahat.'}</p>}
        {!todays.length && list.length > 0 && <p className="mb-2 text-xs text-ink-3">Hari ini istirahat. Berikutnya {DAY_LONG[dayOfWeek(list[0]!.date)]}, {formatDate(list[0]!.date)}:</p>}
        <ul className="space-y-2">
          {list.map((w) => {
            const st = effectiveStatus(w, matches.get(w.id), today)
            const adj = w.adjustment
            const applied = adj?.decision === 'applied'
            const sug = !adj && st === 'planned' ? suggestions.get(w.id) : undefined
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
                    </p>
                    {!applied && w.kind !== 'strength' && (
                      <p className="text-xs text-ink-2" data-today-duration>
                        Durasi <span className="font-medium text-ink tabular-nums">{durationOf(w) ?? '—'}</span>
                      </p>
                    )}
                    {st === 'done' && <span className="mt-1 inline-block rounded-full bg-ok/15 px-2 py-0.5 text-[11px] font-medium text-ok">Selesai</span>}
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
      </div>
    </Card>
  )
}
