import { Trophy } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { useToday } from '../../lib/today'
import { formatRaceTime } from '../../modules/insights'
import { formatPace } from '../../modules/journal'
import { PR_DISTANCES, type PersonalRecord } from '../../modules/records'
import { useLiveQuery } from '../../modules/storage'
import { dd } from '../../components/ui/confTone'
import { loadRecords } from '../race/recordsData'

const KIND = { official: 'waktu resmi', full: 'lari penuh', segment: 'segmen GPS' } as const

/** Paket L: rekor pribadi 1K/2K/5K/7K/10K sepanjang waktu (menggantikan "Lari tercepat per jarak 12 minggu"). */
export function RecordsCard() {
  const today = useToday()
  const q = useLiveQuery(() => loadRecords(today), [today])
  const d = q.status === 'ready' ? q.data : null
  if (!d) return null
  return (
    <Card title="Rekor pribadi" icon={<Trophy size={14} aria-hidden />}>
      <ul className="divide-y divide-line" data-records data-best>
        {PR_DISTANCES.map((km) => (
          <Row key={km} km={km} r={d.records[km]} hasStreams={d.hasStreams} />
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-ink-3">
        Sepanjang waktu, dari latihan & lomba. Waktu resmi (isian evaluasi lomba) didahulukan, lalu lari penuh yang jaraknya pas, lalu segmen tercepat di dalam lari yang lebih panjang (rekaman GPX, waktu bergerak — biasanya sedikit lebih cepat dari waktu resmi). Trail run tidak dihitung.
      </p>
    </Card>
  )
}

function Row({ km, r, hasStreams }: { km: number; r: PersonalRecord | null; hasStreams: boolean }) {
  const body = (
    <div className="flex items-center gap-3 py-2.5" data-record={km} data-record-kind={r?.kind ?? 'none'}>
      <span className="w-11 shrink-0 rounded-lg bg-surface-2 py-1.5 text-center text-sm font-bold text-ink">{km}K</span>
      <div className="min-w-0 flex-1">
        {r ? (
          <>
            <p className="flex flex-wrap items-center gap-1.5 text-sm">
              <b className="tabular-nums text-ink" data-record-time>
                {formatRaceTime(r.timeSec)}
              </b>
              <span className={cn('rounded px-1.5 text-[10px] font-bold', r.race ? 'bg-volt/15 text-volt' : 'bg-surface-2 text-ink-2')}>{r.race ? 'LOMBA' : 'LATIHAN'}</span>
              {r.isNew && (
                <span className="rounded bg-volt px-1.5 text-[10px] font-bold text-volt-ink" data-record-new>
                  BARU
                </span>
              )}
            </p>
            <p className="truncate text-xs text-ink-2">
              {r.name} · {dd(r.date)} · {KIND[r.kind]}
            </p>
            {r.isNew && r.prev && (
              <p className="text-[11px] text-ok" data-record-prev>
                {formatRaceTime(r.prev.timeSec - r.timeSec)} lebih cepat dari rekor sebelumnya ({formatRaceTime(r.prev.timeSec)}, {dd(r.prev.date)})
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-ink-3">{km >= 5 && !hasStreams ? `Belum ada lari ${km} km — import GPX agar segmen ${km} km di lari panjang ikut dihitung` : `Belum ada lari ≥ ${km} km`}</p>
        )}
      </div>
      <span className="shrink-0 text-right text-base font-semibold tabular-nums text-ink">
        {r ? formatPace(r.paceSec) : '—'}
        {r && <span className="block text-[10px] font-normal text-ink-3">/km</span>}
      </span>
    </div>
  )
  return <li>{r ? <a href={hrefFor('runs', r.activityId)}>{body}</a> : body}</li>
}
