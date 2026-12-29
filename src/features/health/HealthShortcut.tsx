import { ChevronRight, Stethoscope } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { setHealthOrigin } from './origin'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { useToday } from '../../lib/today'
import { checkupDue, listCheckups, listInjuries } from '../../modules/health'
import { getDb, useLiveQuery } from '../../modules/storage'

/**
 * Pintasan Kesehatan di Latihan › Jadwal (11B). Dulu halaman Kesehatan hanya bisa dibuka dari Setelan/menu ＋.
 * Satu baris: status checkup tahunan + jumlah cedera aktif.
 */
/** `chip` (Paket T): versi setengah lebar untuk baris dua chip di Jadwal. */
export function HealthShortcut({ chip = false }: { chip?: boolean }) {
  const today = useToday()
  const q = useLiveQuery(async () => {
    const db = getDb()
    const [cs, inj] = await Promise.all([listCheckups(db), listInjuries(db)])
    return { due: checkupDue(cs, today), active: inj.filter((i) => !i.recoveredDate).length }
  }, [today])
  if (q.status !== 'ready') return null
  const { due, active } = q.data
  const checkup =
    due.status === 'none'
      ? 'Checkup: belum ada'
      : due.status === 'overdue'
        ? `Checkup lewat ${Math.abs(due.days ?? 0)} hari`
        : due.status === 'soon'
          ? `Checkup ${due.days} hari lagi`
          : `Checkup berikutnya ${formatDate(due.due!)}`
  const warn = active > 0 || due.status === 'overdue'
  if (chip)
    return (
      <a href={hrefFor('health')} onClick={() => setHealthOrigin('training')} className={cn('flex min-w-0 items-center gap-2 rounded-2xl border px-2.5 py-2', warn ? 'border-warn/40 bg-warn/10' : 'border-line bg-surface')} data-health-shortcut={warn ? 'warn' : 'ok'} data-shortcut-chip title={`${checkup}${active > 0 ? ` · ${active} cedera aktif` : ' · tanpa cedera aktif'}`}>
        <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', warn ? 'bg-warn/15 text-warn' : 'bg-surface-2 text-volt')}>
          <Stethoscope size={15} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-ink">Kesehatan</span>
          <span className="line-clamp-2 text-[11px] leading-tight text-ink-2">{active > 0 ? `${active} cedera aktif` : checkup.replace('Checkup: ', 'Checkup ')}</span>
        </span>
      </a>
    )
  return (
    <a
      href={hrefFor('health')} onClick={() => setHealthOrigin('training')}
      className={cn('flex items-center gap-3 rounded-2xl border px-3 py-2.5', warn ? 'border-warn/40 bg-warn/10' : 'border-line bg-surface')}
      data-health-shortcut={warn ? 'warn' : 'ok'}
    >
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl', warn ? 'bg-warn/15 text-warn' : 'bg-surface-2 text-volt')}>
        <Stethoscope size={17} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink">Kesehatan</span>
        <span className="block truncate text-xs text-ink-2">
          {checkup}
          {active > 0 ? ` · ${active} cedera aktif` : ' · tanpa cedera aktif'}
        </span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden />
    </a>
  )
}
