import { Footprints } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { listShoes, setActivityShoe, shoeFor } from '../../modules/shoes'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Activity } from '../../modules/storage/types'

const AUTO = '__auto'
const NONE = '__none'

/** Pilihan sepatu di detail lari. Tidak tampil bila belum ada sepatu. */
export function ShoePicker({ activity }: { activity: Activity }) {
  const q = useLiveQuery(() => listShoes(getDb()), [])
  if (q.status !== 'ready' || q.data.length === 0) return null
  const shoes = q.data
  const value = activity.shoeId === undefined ? AUTO : activity.shoeId === null ? NONE : activity.shoeId
  const effective = shoeFor(activity, shoes)
  const autoShoe = shoeFor({ date: activity.date }, shoes)
  return (
    <Card title="Sepatu" icon={<Footprints size={14} aria-hidden />}>
      <select
        value={value}
        onChange={(e) => void setActivityShoe(getDb(), activity.id, e.target.value === AUTO ? undefined : e.target.value === NONE ? null : e.target.value)}
        className="h-10 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink"
        aria-label="Sepatu lari ini"
        data-shoe-picker
      >
        <option value={AUTO}>Otomatis{autoShoe ? ` (${autoShoe.name})` : ' (tidak ada default)'}</option>
        {shoes
          .filter((s) => !s.retired || s.id === activity.shoeId)
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.retired ? ' (pensiun)' : ''}
            </option>
          ))}
        <option value={NONE}>Tanpa sepatu tercatat</option>
      </select>
      <p className="mt-1.5 text-xs text-ink-3" data-shoe-effective>
        {effective ? `Km lari ini dihitung ke ${effective.name}.` : 'Km lari ini tidak dihitung ke sepatu mana pun.'}
      </p>
    </Card>
  )
}
