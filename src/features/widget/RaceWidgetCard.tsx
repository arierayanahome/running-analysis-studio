import { Smartphone } from 'lucide-react'
import { useState } from 'react'
import { Card } from '../../components/ui/Card'
import { useToday } from '../../lib/today'
import { getActivePlan } from '../../modules/plan'
import { RACE_CALENDAR_KEY, validCalendar } from '../../modules/race'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import { encodeRaceWidget, shareText, widgetRaces, type TextShareOutcome } from '../../modules/widget'

export const RACE_WIDGET_NAME = 'Lomba Berikutnya'

const MSG: Record<TextShareOutcome, string> = {
  shared: `Terkirim. Pilih widget "${RACE_WIDGET_NAME}" di menu Bagikan.`,
  cancelled: 'Dibatalkan.',
  copied: 'Menu Bagikan tidak tersedia — teks disalin. Tempel di widget lewat tombol + di widget.',
  failed: 'Gagal membuka menu Bagikan atau menyalin teks.',
}

async function loadRaceLine(today: string) {
  const db = getDb()
  const [plan, cal] = await Promise.all([getActivePlan(db), getSetting<unknown>(db, RACE_CALENDAR_KEY, [])])
  const races = widgetRaces(plan?.plan.races ?? [], validCalendar(cal) ? cal : [], today)
  return { count: Math.min(races.length, 6), line: encodeRaceWidget(races, today) }
}

/** Baris RAL1 + jumlah lomba; dihitung sebelum tombol ditekan (menu Bagikan harus dibuka langsung dari tap). */
export function useRaceLine(): { count: number; line: string } | null {
  const today = useToday()
  const q = useLiveQuery(() => loadRaceLine(today), [today])
  return q.status === 'ready' ? q.data : null
}

/** Tombol "Kirim ke widget lomba" + pesan hasil (dipakai kartu Jadwal lomba & menu header, Paket F). */
export function RaceSendButton({ d }: { d: { line: string } | null }) {
  const [out, setOut] = useState<TextShareOutcome | null>(null)
  return (
    <div className="space-y-1.5">
      <button
        type="button"
        disabled={!d}
        onClick={() => {
          if (d) void shareText(navigator, d.line).then(setOut)
        }}
        className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-volt text-sm font-semibold text-volt disabled:opacity-50"
        data-race-widget-send
      >
        <Smartphone size={15} aria-hidden /> Kirim ke widget lomba
      </button>
      {out && (
        <p className={`text-xs ${out === 'failed' ? 'text-warn' : 'text-ink-2'}`} data-race-widget-msg>
          {MSG[out]}
        </p>
      )}
    </div>
  )
}

/** Kirim daftar lomba (program + jadwal lomba) ke widget Android "Lomba Berikutnya" lewat menu Bagikan (Phase 13A). */
export function RaceWidgetCard() {
  const d = useRaceLine()
  return (
    <Card title="Widget Android" icon={<Smartphone size={14} aria-hidden />}>
      <div className="space-y-2" data-race-widget={d?.count ?? 0}>
        <p className="text-xs text-ink-2">
          Kirim lomba terdekat ke widget "{RACE_WIDGET_NAME}" di layar utama: nama, tanggal, jarak, target, status daftar & jam start. Lokasi, catatan & data lari tidak ikut. Kirim ulang setelah menambah atau mengubah lomba.
        </p>
        {d && <p className="text-xs text-ink-3" data-race-widget-count>{d.count ? `${d.count} lomba akan dikirim (dari program & jadwal lomba).` : 'Belum ada lomba ke depan — widget akan menampilkan "Belum ada lomba".'}</p>}
        <RaceSendButton d={d} />
        {d && (
          <details className="text-[11px] text-ink-3">
            <summary className="cursor-pointer">Lihat teks yang dikirim</summary>
            <code className="mt-1 block break-all rounded bg-surface-2 p-2 text-ink-2" data-race-widget-line>
              {d.line}
            </code>
          </details>
        )}
      </div>
    </Card>
  )
}
