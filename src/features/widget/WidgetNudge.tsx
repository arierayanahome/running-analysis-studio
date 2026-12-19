import { Smartphone } from 'lucide-react'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import { runsSinceSent, WIDGET_SENT_KEY } from '../../modules/widget'
import { SendToWidgetButton, useWidgetLine, WIDGET_NAME } from './SendToWidget'

/**
 * Pengingat di Beranda (10V): widget ketinggalan dari lari yang di-import setelah pengiriman terakhir.
 * Hanya muncul bila pengguna pernah mengirim ke widget; hilang sendiri setelah terkirim lagi.
 */
export function WidgetNudge() {
  const q = useLiveQuery(async () => {
    const db = getDb()
    const sent = await getSetting<unknown>(db, WIDGET_SENT_KEY, null)
    if (sent === null) return 0
    return runsSinceSent(sent, await db.activities.toArray())
  }, [])
  const n = q.status === 'ready' ? q.data : 0
  return n > 0 ? <Behind n={n} /> : null
}

function Behind({ n }: { n: number }) {
  const { line } = useWidgetLine()
  return (
    <div className="rounded-2xl border border-volt/40 bg-volt/10 px-4 py-3" data-widget-nudge={n}>
      <p className="mb-2 flex items-center gap-1.5 text-sm text-ink">
        <Smartphone size={15} aria-hidden className="shrink-0 text-volt" />
        <span>
          Widget "{WIDGET_NAME}" belum memuat <b>{n} lari</b> terbaru.
        </span>
      </p>
      <SendToWidgetButton line={line} compact />
    </div>
  )
}
