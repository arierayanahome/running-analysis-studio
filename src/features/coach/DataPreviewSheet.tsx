import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { loadCoachContext } from './loadContext'

/** Isi persis blok data yang dikirim ke AI (tanpa video, GPS, nama, catatan bebas). */
export function DataPreviewSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    let alive = true
    void loadCoachContext().then(
      (t) => alive && setText(t),
      () => alive && setText('Gagal membaca data lokal.'),
    )
    return () => {
      alive = false
    }
  }, [open])
  return (
    <BottomSheet open={open} title="Data yang dikirim ke AI" onClose={onClose}>
      <p className="mb-2 text-xs text-ink-2">
        Dikirim bersama setiap pertanyaan, hanya saat Anda menekan Kirim. Tidak termasuk: video, rute GPS, nama, nama aktivitas, catatan bebas check-in/jurnal, data Battle, data medis.
      </p>
      <pre className="max-h-[60dvh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface-2 p-2 text-[10.5px] leading-snug text-ink-2" data-coach-preview>
        {text ?? 'Menyiapkan…'}
      </pre>
      {text && <p className="mt-1.5 text-[11px] text-ink-3">±{Math.round(text.length / 3.5).toLocaleString('id-ID')} token</p>}
    </BottomSheet>
  )
}
