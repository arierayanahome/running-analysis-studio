import { ChevronRight, CircleCheck, Info, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { hrefFor, type RouteName } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { useToday } from '../../lib/today'
import { LAST_BACKUP_KEY } from '../../modules/backup'
import { checkDataHealth, type HealthFinding } from '../../modules/datahealth'
import { EMPTY_PHYSIO, PHYSIO_KEY, type PhysioSettings } from '../../modules/physio'
import { BODY_KEY, validBody } from '../../modules/profile/body'
import { RACE_CALENDAR_KEY, validCalendar } from '../../modules/race'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import { FROM_HEALTH, takeOpenHealth } from './healthReturn'

const SHOW = 5
// lari dibuka dengan penanda supaya kembali/hapus pulang ke kartu ini
const link = (r: string[]) => hrefFor(r[0] as RouteName, ...r.slice(1), ...(r[0] === 'runs' && r.length === 2 ? [FROM_HEALTH] : []))

export async function loadDataHealth(today: string) {
  const db = getDb()
  const [activities, plans, workouts, cal, physio, body, lastBackupAt] = await Promise.all([
    db.activities.toArray(),
    db.trainingPlans.toArray(),
    db.planWorkouts.toArray(),
    getSetting<unknown>(db, RACE_CALENDAR_KEY, []),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
    getSetting<unknown>(db, BODY_KEY, null),
    getSetting<number | null>(db, LAST_BACKUP_KEY, null),
  ])
  const findings = checkDataHealth({
    today,
    now: Date.now(),
    activities,
    plans,
    workouts,
    calendar: validCalendar(cal) ? cal : [],
    manualMaxHr: physio?.maxHr ?? null,
    hasBody: validBody(body),
    lastBackupAt: typeof lastBackupAt === 'number' ? lastBackupAt : null,
  })
  const planIds = new Set(plans.map((p) => p.id))
  return { findings, orphanIds: workouts.filter((w) => !planIds.has(w.planId)).map((w) => w.id), runs: activities.length }
}

/** Paket J: Setelan › Cek kesehatan data — hanya membaca, tiap temuan menunjuk tempat memperbaikinya. */
export function DataHealthCard() {
  const today = useToday()
  const q = useLiveQuery(() => loadDataHealth(today), [today])
  const [back] = useState(takeOpenHealth)
  const [open, setOpen] = useState(back)
  const ref = useRef<HTMLDivElement>(null)
  const ready = q.status === 'ready'
  useEffect(() => {
    if (back && ready) ref.current?.scrollIntoView({ block: 'start' })
  }, [back, ready])
  if (q.status !== 'ready') return null
  const { findings, orphanIds } = q.data
  const warn = findings.filter((f) => f.level === 'warn').length
  const summary = findings.length === 0 ? 'Semua baik — tidak ada yang perlu dibereskan.' : `${warn ? `${warn} perlu dicek` : ''}${warn && findings.length - warn ? ' · ' : ''}${findings.length - warn ? `${findings.length - warn} info` : ''}`
  return (
    <Card title="Cek kesehatan data" icon={<ShieldCheck size={14} aria-hidden />}>
      <div ref={ref} className="scroll-mt-20" data-data-health={findings.length} data-data-health-warn={warn} data-data-health-open={open ? '1' : '0'}>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 text-left text-sm text-ink" data-data-health-toggle>
          <span className="flex items-center gap-2">
            {findings.length === 0 ? <CircleCheck size={16} className="text-ok" aria-hidden /> : warn ? <TriangleAlert size={16} className="text-warn" aria-hidden /> : <Info size={16} className="text-ink-2" aria-hidden />}
            <span data-data-health-summary>{summary}</span>
          </span>
          <ChevronRight size={16} className={cn('shrink-0 text-ink-3 transition-transform', open && 'rotate-90')} aria-hidden />
        </button>
        <p className="mt-1 text-xs text-ink-3">Memeriksa hal yang membuat angka di halaman lain keliru atau kosong. Hanya membaca, tidak mengubah data.</p>
        {open && findings.length > 0 && (
          <ul className="mt-3 space-y-2">
            {findings.map((f) => (
              <Finding key={f.id} f={f} orphanIds={f.id === 'orphan' ? orphanIds : null} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  )
}

function Finding({ f, orphanIds }: { f: HealthFinding; orphanIds: string[] | null }) {
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const items = all ? f.items : f.items.slice(0, SHOW)
  const clean = async () => {
    if (!orphanIds?.length) return
    setBusy(true)
    await getDb().planWorkouts.bulkDelete(orphanIds)
    setBusy(false)
  }
  return (
    <li className={cn('rounded-xl p-3 text-xs', f.level === 'warn' ? 'bg-warn/10' : 'bg-surface-2')} data-health-finding={f.id} data-health-level={f.level}>
      <p className="text-sm font-medium text-ink">{f.title}</p>
      <p className="mt-0.5 text-ink-2">{f.detail}</p>
      {items.length > 0 && (
        <ul className="mt-2 space-y-1">
          {items.map((it) => (
            <li key={it.id}>
              <a href={link(it.route)} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-2.5 py-1.5 text-ink" data-health-item>
                <span className="truncate">{it.label}</span>
                <ChevronRight size={14} className="shrink-0 text-ink-3" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
      {f.items.length > SHOW && (
        <button type="button" onClick={() => setAll((x) => !x)} className="mt-1.5 text-volt" data-health-more>
          {all ? 'Tampilkan lebih sedikit' : `Lihat semua (${f.items.length})`}
        </button>
      )}
      {f.fix && (
        <a href={link(f.fix)} className="mt-1.5 inline-flex items-center gap-1 font-medium text-volt" data-health-fix>
          Buka <ChevronRight size={12} aria-hidden />
        </a>
      )}
      {orphanIds && orphanIds.length > 0 && (
        <button type="button" disabled={busy} onClick={() => void clean()} className="mt-2 rounded-lg border border-line px-3 py-1.5 font-medium text-ink disabled:opacity-50" data-health-clean>
          Bersihkan sisa sesi
        </button>
      )}
    </li>
  )
}
