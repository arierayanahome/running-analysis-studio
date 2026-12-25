import { BottomSheet } from '../../components/ui/BottomSheet'
import { RACE_WIDGET_NAME, RaceSendButton, useRaceLine } from './RaceWidgetCard'
import { SendToWidgetButton, useWidgetLine, WIDGET_NAME } from './SendToWidget'

/**
 * Paket F: "Kirim ke widget" dari menu header — dua widget Android dalam satu lembar.
 * Isi baris sama dengan tombol di Progres & Jadwal lomba (angka gabungan / daftar lomba saja; tanpa nama, lokasi, GPS, catatan).
 */
export function WidgetSendSheet({ open, onClose, behind }: { open: boolean; onClose: () => void; behind: number }) {
  return (
    <BottomSheet open={open} title="Kirim ke widget" onClose={onClose}>
      {open && <Body behind={behind} />}
    </BottomSheet>
  )
}

function Body({ behind }: { behind: number }) {
  const { line } = useWidgetLine()
  const race = useRaceLine()
  return (
    <div className="space-y-4" data-widget-sheet>
      <section className="space-y-2" data-widget-sheet-progress>
        <h3 className="text-sm font-semibold text-ink">{WIDGET_NAME}</h3>
        <p className="text-xs text-ink-2">
          Ringkasan bulan & minggu ini, streak, dan tantangan.
          {behind > 0 && (
            <>
              {' '}
              <b className="text-warn" data-widget-sheet-behind={behind}>
                {behind} lari terbaru belum masuk.
              </b>
            </>
          )}
        </p>
        <SendToWidgetButton line={line} />
      </section>
      <section className="space-y-2 border-t border-line pt-4" data-widget-sheet-race>
        <h3 className="text-sm font-semibold text-ink">{RACE_WIDGET_NAME}</h3>
        <p className="text-xs text-ink-2">
          {race ? (race.count ? `${race.count} lomba terdekat: nama, tanggal, jarak, target, status daftar & jam start.` : 'Belum ada lomba ke depan.') : 'Menyiapkan daftar lomba…'}
        </p>
        <RaceSendButton d={race} />
      </section>
      <p className="text-[11px] text-ink-3">Belum punya widgetnya? Buka aplikasi Claude → Artifacts → pilih widget → Add to home screen.</p>
    </div>
  )
}
