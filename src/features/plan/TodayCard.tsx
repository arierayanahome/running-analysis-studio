import { CalendarDays } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { listActivities, localDate } from '../../modules/activities'
import { DAY_LONG, dayOfWeek, effectiveStatus, formatPaceRange, getActivePlan, matchWorkouts } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import { listStrength, templateById } from '../../modules/strength'

async function load(today: string) {
  const db = getDb()
  const active = await getActivePlan(db)
  if (!active) return null
  const [activities, strength] = await Promise.all([listActivities(db), listStrength(db)])
  const matches = matchWorkouts(active.workouts, activities, strength)
  const todays = active.workouts.filter((w) => w.date === today)
  const next = todays.length ? [] : active.workouts.filter((w) => w.date > today).slice(0, 1)
  const nextDay = next[0] ? active.workouts.filter((w) => w.date === next[0]!.date) : []
  return { todays, nextDay, matches }
}

/** Kartu Dashboard: latihan hari ini (atau berikutnya) dari program aktif. Tidak tampil bila belum ada program. */
export function TodayCard() {
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(() => load(today), [today])
  if (q.status !== 'ready' || !q.data) return null
  const { todays, nextDay, matches } = q.data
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
            return (
              <li key={w.id} className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-ink">
                    {w.kind === 'strength' ? `Strength: ${templateById(w.strengthTemplateId ?? '')?.name ?? 'kekuatan'}` : w.title}
                    {w.distanceKm !== null ? ` · ${w.distanceKm.toLocaleString('id-ID')} km` : ''}
                  </p>
                  <p className="truncate text-xs text-ink-2">{w.paceSec ? `${formatPaceRange(w.paceSec)} (perkiraan)` : w.effort}</p>
                </div>
                {st === 'done' && <span className="shrink-0 rounded-full bg-ok/15 px-2 py-0.5 text-[11px] font-medium text-ok">Selesai</span>}
                {st === 'skipped' && <span className="shrink-0 rounded-full bg-line px-2 py-0.5 text-[11px] font-medium text-ink-2">Dilewati</span>}
              </li>
            )
          })}
        </ul>
      </div>
    </Card>
  )
}
