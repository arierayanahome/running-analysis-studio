import { Smartphone } from 'lucide-react'
import { useState } from 'react'
import { useToday } from '../../lib/today'
import { getDb, setSetting, useSharedLiveQuery } from '../../modules/storage'
import { encodeWidget, shareText, WIDGET_SENT_KEY, type TextShareOutcome, type WidgetSummary } from '../../modules/widget'
import { loadWidgetSummary } from './load'

export const WIDGET_NAME = 'Progres Lari'

const MSG: Record<TextShareOutcome, string> = {
  shared: `Terkirim. Pilih widget "${WIDGET_NAME}" di menu Bagikan.`,
  cancelled: 'Dibatalkan.',
  copied: 'Menu Bagikan tidak tersedia — teks disalin. Tempel di widget lewat tombol unduh di pojok kanan atas widget.',
  failed: 'Gagal membuka menu Bagikan atau menyalin teks.',
}

/** Ringkasan + baris RAS1 yang siap dikirim. Dihitung SEBELUM tombol ditekan: menu Bagikan harus dibuka langsung dari tap. */
export function useWidgetLine(): { s: WidgetSummary | null; line: string | null } {
  const today = useToday()
  // Dibagi & disimpan: header (dipasang ulang tiap pindah menu), Beranda dan Lari › Progres memakai satu hasil yang sama
  const s = useSharedLiveQuery('widget-summary', today, () => loadWidgetSummary(today))
  return { s, line: s ? encodeWidget(s) : null }
}

/** Tombol "Kirim ke widget" + pesan hasil. Terkirim/tersalin → catat waktunya (untuk pengingat di Beranda, 10V). */
export function SendToWidgetButton({ line, compact = false }: { line: string | null; compact?: boolean }) {
  const [out, setOut] = useState<TextShareOutcome | null>(null)
  const send = () => {
    if (!line) return
    void shareText(navigator, line).then((o) => {
      setOut(o)
      if (o === 'shared' || o === 'copied') void setSetting(getDb(), WIDGET_SENT_KEY, { at: Date.now() })
    })
  }
  return (
    <div className="space-y-1.5">
      <button
        type="button"
        disabled={!line}
        onClick={send}
        className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-volt font-semibold text-volt-ink disabled:opacity-50 ${compact ? 'h-9 text-[13px]' : 'h-10 text-sm'}`}
        data-widget-send
      >
        <Smartphone size={compact ? 14 : 15} aria-hidden /> {line ? 'Kirim ke widget' : 'Menyiapkan ringkasan…'}
      </button>
      {out && (
        <p className={`text-xs ${out === 'failed' ? 'text-warn' : 'text-ink-2'}`} data-widget-msg>
          {MSG[out]}
        </p>
      )}
    </div>
  )
}

/** Setelah import lari baru: kirim langsung ke widget dengan satu tap (10V). */
export function ImportWidgetSend() {
  const { line } = useWidgetLine()
  return (
    <div className="mt-2 border-t border-line pt-2" data-import-widget>
      <p className="mb-1.5 text-xs text-ink-2">Perbarui widget "{WIDGET_NAME}" di layar utama dengan lari terbaru:</p>
      <SendToWidgetButton line={line} compact />
    </div>
  )
}
