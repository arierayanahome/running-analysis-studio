import { useToday } from '../../lib/today'
import { getActivePlan } from '../../modules/plan'
import { calendarAsPlanRace, nextRace, RACE_CALENDAR_KEY, sameRace, validCalendar } from '../../modules/race'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import { TrainingMapPanel, type MapRaceOption } from './MapCards'

async function load(today: string) {
  const db = getDb()
  const [active, raw] = await Promise.all([getActivePlan(db), getSetting<unknown>(db, RACE_CALENDAR_KEY, [])])
  const calendar = validCalendar(raw) ? raw : []
  const planRaces = active?.plan.races ?? []
  const n = nextRace(planRaces, calendar, today)
  const opt = (r: { id: string; name: string; date: string; distanceKm: number }): MapRaceOption => ({ id: r.id, name: r.name, date: r.date, distanceKm: r.distanceKm })
  const past = [...planRaces.filter((r) => r.date < today), ...calendar.filter((c) => c.date < today && !planRaces.some((p) => sameRace(p, c))).map(calendarAsPlanRace)].sort((a, b) => b.date.localeCompare(a.date)).map(opt)
  return { next: n ? opt(n.race) : null, past, workouts: active?.workouts ?? [] }
}

/** Lari › Progres › Peta latihan: muat lomba (program + Jadwal lomba) dan sesi Jadwal. */
export function TrainingMapSection({ bare = false }: { bare?: boolean }) {
  const today = useToday()
  const q = useLiveQuery(() => load(today), [today])
  if (q.status !== 'ready') return <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>
  return <TrainingMapPanel today={today} next={q.data.next} past={q.data.past} workouts={q.data.workouts} bare={bare} />
}
