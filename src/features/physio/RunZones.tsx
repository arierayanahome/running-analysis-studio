import { HeartPulse } from 'lucide-react'
import { useToday } from '../../lib/today'
import { useMemo } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { runLoad } from '../../modules/load'
import { timeInZones, zoneMethodText } from '../../modules/physio'
import type { ActivityStream } from '../../modules/storage/types'
import { useLiveQuery } from '../../modules/storage'
import { loadPhysioBase } from './load'
import { ZoneTable } from './PhysioPanel'

/** Waktu per zona HR untuk satu lari (waktu bergerak saja). */
export function RunZones({ stream }: { stream: ActivityStream }) {
  const today = useToday()
  const q = useLiveQuery(() => loadPhysioBase(today), [today])
  const d = q.status === 'ready' ? q.data : null
  const t = useMemo(() => (d?.zones ? timeInZones(stream, d.zones, d.maxHr.value) : null), [d, stream])
  const load = useMemo(() => {
    const a = d?.activities.find((x) => x.id === stream.activityId)
    return a && d ? runLoad(a, { zones: d.zones, maxHr: d.maxHr.value, streams: d.streamById, types: d.types, rpeByDate: new Map() }) : null
  }, [d, stream])
  if (!stream.hr || !d) return null
  return (
    <Card title="Waktu per zona HR" icon={<HeartPulse size={14} aria-hidden />}>
      <div className="space-y-2" data-run-zones>
        {!d.zones || !t ? (
          <p className="text-sm text-ink-2">
            HR maks belum diketahui.{' '}
            <a href={hrefFor('runs', 'progress', 'physio')} className="underline">
              Isi di Progres
            </a>
            .
          </p>
        ) : (
          <>
            <ZoneTable zones={d.zones} maxHr={d.maxHr.value} sec={t.sec} />
            {load && load.method === 'hr' && (
              <p className="text-sm text-ink" data-run-load={load.load}>
                Beban latihan <b className="tabular-nums">{load.load}</b> <span className="text-xs text-ink-3">(menit × bobot zona)</span>
              </p>
            )}
            <p className="text-[11px] text-ink-3" data-zone-coverage={t.coveragePct}>
              HR terisi {t.coveragePct}% dari waktu bergerak · zona {zoneMethodText(d.zones)}
              {d.maxHr.source === 'observed' ? ' (HR maks dari nilai tertinggi tercatat)' : d.maxHr.source === 'age' ? ' (HR maks perkiraan dari umur)' : d.maxHr.source === 'estimated' ? ' (HR maks perkiraan)' : ''}.
              {t.coveragePct < 60 ? ' Data HR kurang lengkap — lari ini tidak dihitung di distribusi intensitas.' : ''}
            </p>
            {d.maxHr.value !== null && t.highSec >= 120 && (
              <p className="text-xs text-warn" data-zone-high>
                {Math.round(t.highSec / 60)} menit di ≥ 95% HR maks. Kalau sesinya bukan lomba/interval keras, kemungkinan sensor HR (pergelangan) melonjak — misalnya karena tali longgar atau mengikuti irama langkah.
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  )
}
