import { Activity as Pulse, Pencil, Trash2 } from 'lucide-react'
import { useToday } from '../../lib/today'
import { useCallback, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { deleteCheckin, listCheckins } from '../../modules/checkin'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Checkin } from '../../modules/storage/types'
import { CheckinSummary } from './CheckinCard'
import { CheckinSheet } from './CheckinSheet'
import { addDays as shift } from '../../lib/dates'


/** Riwayat check-in 14 hari (tab Jurnal): baris per hari, hari tanpa check-in ditandai "—". */
export function CheckinHistory() {
  const today = useToday()
  const q = useLiveQuery(() => listCheckins(getDb(), shift(today, -13)), [today])
  const [edit, setEdit] = useState<{ date: string; c: Checkin | null } | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const close = useCallback(() => setEdit(null), [])
  if (q.status !== 'ready') return null
  const byDate = new Map(q.data.map((c) => [c.date, c]))
  const days = Array.from({ length: 14 }, (_, i) => shift(today, -i))
  const filled = q.data.length

  return (
    <Card
      title="Check-in pagi"
      icon={<Pulse size={14} aria-hidden />}
      action={
        // 14W: pintu utama check-in (kondisi badan pagi) — beda dari catatan per lari
        <button
          type="button"
          onClick={() => setEdit({ date: today, c: byDate.get(today) ?? null })}
          className={byDate.has(today) ? 'rounded-full border border-line px-3 py-1 text-xs font-medium text-ink' : 'rounded-full bg-volt px-3 py-1 text-xs font-semibold text-volt-ink'}
          data-checkin-today
        >
          {byDate.has(today) ? 'Ubah hari ini' : 'Isi hari ini'}
        </button>
      }
    >
      <div data-checkin-history>
        {filled === 0 ? (
          <p className="text-sm text-ink-2">Tidur, lelah, nyeri — ±1 menit tiap pagi. Beranda memberi tanda saat nyeri berulang, lelah menumpuk, atau tidur kurang. 14 hari terakhir: belum ada.</p>
        ) : (
          <>
            <div className="mb-3 flex gap-1" aria-label="Hari terisi" data-checkin-strip>
              {[...days].reverse().map((d) => {
                const c = byDate.get(d)
                const worst = c ? Math.max(0, ...c.pain.map((p) => p.score)) : 0
                return <span key={d} title={d} className={`h-6 flex-1 rounded ${!c ? 'bg-surface-2' : worst >= 5 ? 'bg-bad/70' : worst > 0 || (c.fatigue ?? 0) >= 4 || (c.soreness ?? 0) >= 4 ? 'bg-warn/70' : 'bg-ok/60'}`} />
              })}
            </div>
            <ul className="-mx-1 divide-y divide-line">
              {days
                .filter((d) => byDate.has(d))
                .map((d) => {
                  const c = byDate.get(d)!
                  return (
                    <li key={d} className="px-1 py-2.5" data-checkin-row={d}>
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-xs font-medium text-ink-2">{d === today ? 'Hari ini' : formatDate(d)}</span>
                        {confirm === d ? (
                          <span className="flex items-center gap-2 text-xs">
                            <button type="button" onClick={() => void deleteCheckin(getDb(), d).then(() => setConfirm(null))} className="font-medium text-bad">
                              Hapus
                            </button>
                            <button type="button" onClick={() => setConfirm(null)} className="text-ink-3">
                              Batal
                            </button>
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <button type="button" aria-label={`Ubah check-in ${d}`} onClick={() => setEdit({ date: d, c })} className="grid size-8 place-items-center text-ink-3">
                              <Pencil size={14} aria-hidden />
                            </button>
                            <button type="button" aria-label={`Hapus check-in ${d}`} onClick={() => setConfirm(d)} className="grid size-8 place-items-center text-ink-3">
                              <Trash2 size={14} aria-hidden />
                            </button>
                          </span>
                        )}
                      </div>
                      <CheckinSummary c={c} />
                    </li>
                  )
                })}
            </ul>
            <p className="mt-2 text-[11px] text-ink-3">{filled} dari 14 hari terisi · hijau = normal, kuning = nyeri ringan/lelah tinggi, merah = nyeri ≥ 5/10</p>
          </>
        )}
      </div>
      <CheckinSheet open={!!edit} date={edit?.date ?? today} existing={edit?.c ?? null} onClose={close} />
    </Card>
  )
}
