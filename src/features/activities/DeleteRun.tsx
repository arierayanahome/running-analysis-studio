import { Trash2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { navigate } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { deleteActivity, runDisplayName } from '../../modules/activities'
import { getDb } from '../../modules/storage'
import type { Activity } from '../../modules/storage/types'

/** Hapus satu lari (beserta rekaman detail) — dengan konfirmasi; kembali ke Riwayat (atau ke asal, lewat onDone). */
export function DeleteRun({ activity, hasStream, onDone }: { activity: Activity; hasStream: boolean; onDone?: () => void }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex w-full items-center justify-center gap-1.5 py-2 text-xs text-ink-3" data-delete-run>
        <Trash2 size={13} aria-hidden /> Hapus lari ini
      </button>
      <BottomSheet open={open} title="Hapus lari ini?" onClose={close}>
        <p className="text-sm text-ink-2">
          <b className="text-ink">{runDisplayName(activity)}</b> {hasStream ? 'beserta rekaman detailnya ' : ''}dihapus dari HP ini. Bisa diimport ulang dari file aslinya.
        </p>
        <button
          type="button"
          onClick={() => void deleteActivity(getDb(), activity.id).then(() => (onDone ? onDone() : navigate('runs', 'history')))}
          className="mt-4 w-full rounded-lg bg-bad px-3 py-2.5 text-sm font-semibold text-white"
        >
          Hapus lari
        </button>
      </BottomSheet>
    </>
  )
}
