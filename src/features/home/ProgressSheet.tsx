import { BottomSheet } from '../../components/ui/BottomSheet'
import { hrefFor } from '../../app/router'
import { useWidgetLine } from '../widget/SendToWidget'
import { ProgressDashCard } from './ProgressDashCard'

/** Paket H: kartu Progres lari pindah dari Beranda ke menu header → lembar ini. */
export function ProgressSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <BottomSheet open={open} title="Progres lari" onClose={onClose}>
      <div data-progress-sheet>{open && <Body />}</div>
    </BottomSheet>
  )
}

function Body() {
  const { s } = useWidgetLine()
  // sama dengan syarat kartu di Beranda dulu: tampil bila sudah ada lari (km 6 bulan > 0)
  if (s && s.months.some((m) => m.km > 0)) return <ProgressDashCard bare />
  if (!s) return null
  return (
    <p className="py-4 text-sm text-ink-2" data-progress-sheet-empty>
      Belum ada lari dalam 6 bulan terakhir. Import lari di{' '}
      <a href={hrefFor('runs', 'history')} className="font-medium text-volt">
        Lari › Riwayat
      </a>
      .
    </p>
  )
}
