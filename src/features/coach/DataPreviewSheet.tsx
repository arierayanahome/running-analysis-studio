import { ChevronRight, Dumbbell, Flag, Gauge, HeartPulse, ListChecks, Activity, Footprints, Brain, History } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { contextSummary, loadMemoryBlock, type CoachContext, type ContextRow } from '../../modules/coach'
import { getDb } from '../../modules/storage'
import { loadCoachContext } from './loadContext'
import { useCoach } from './store'

const ICON: Record<ContextRow['id'], ReactNode> = {
  focus: <Footprints size={15} aria-hidden />,
  runs: <Footprints size={15} aria-hidden />,
  readiness: <HeartPulse size={15} aria-hidden />,
  load: <Gauge size={15} aria-hidden />,
  races: <Flag size={15} aria-hidden />,
  program: <ListChecks size={15} aria-hidden />,
  physio: <Activity size={15} aria-hidden />,
  history: <History size={15} aria-hidden />,
  other: <Dumbbell size={15} aria-hidden />,
}

/** Blok data yang dikirim ke AI. 15B: ringkasan bahasa biasa di atas; teks mentah (persis yang dikirim) di balik lipatan. */
export function DataPreviewSheet({ open, onClose, runId = null }: { open: boolean; onClose: () => void; runId?: string | null }) {
  const [text, setText] = useState<string | null>(null)
  const [memory, setMemory] = useState<string | null>(null)
  const memoryOn = useCoach().settings.memory === true
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!open) return
    let alive = true
    void Promise.all([loadCoachContext(Date.now(), memoryOn, runId), memoryOn ? loadMemoryBlock(getDb()) : null]).then(
      ([t, m]) => {
        if (!alive) return
        setMemory(m)
        setText(t)
      },
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [open, memoryOn, runId])
  const rows = useMemo(() => {
    if (!text) return null
    try {
      return contextSummary(JSON.parse(text) as CoachContext)
    } catch {
      return null
    }
  }, [text])
  return (
    <BottomSheet open={open} title="Data yang dikirim ke AI" onClose={onClose}>
      <p className="text-xs text-ink-2">Dikirim bersama setiap pertanyaan, hanya saat Anda menekan Kirim.</p>
      {failed ? (
        <p className="mt-2 text-sm text-bad">Gagal membaca data lokal.</p>
      ) : !text ? (
        <p className="mt-2 text-sm text-ink-3">Menyiapkan…</p>
      ) : (
        <>
          {rows && (
            <ul className="mt-2.5 divide-y divide-line rounded-xl border border-line" data-coach-summary>
              {rows.length === 0 && <li className="px-3 py-2.5 text-sm text-ink-2">Belum ada data latihan — AI hanya menerima tanggal hari ini.</li>}
              {rows.map((r) => (
                <li key={r.id} className="flex items-start gap-2.5 px-3 py-2" data-coach-summary-row={r.id}>
                  <span className="mt-0.5 shrink-0 text-volt">{ICON[r.id]}</span>
                  <span className="min-w-0 flex-1 text-sm text-ink">
                    {r.label}
                    <span className="block text-xs text-ink-3">{r.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {memory && (
            <p className="mt-2.5 flex items-start gap-2 text-xs text-ink-2" data-coach-summary-memory>
              <Brain size={15} className="mt-0.5 shrink-0 text-volt" aria-hidden />
              <span>Memori AI menyala: catatan Anda ikut dikirim. Bila perlu, AI juga bisa meminta rincian latihan lama (lari, check-in, strength, badminton) dan potongan tanya-jawab lama.</span>
            </p>
          )}
          <p className="mt-2.5 text-xs text-ink-2">
            <b className="font-medium text-ink">Tidak dikirim:</b> video, rute GPS, nama, nama aktivitas, catatan bebas check-in/jurnal/strength/badminton, data Battle, data medis.
          </p>
          <details className="group mt-2.5 rounded-xl border border-line" data-coach-raw>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-sm text-ink [&::-webkit-details-marker]:hidden">
              Lihat data mentah (JSON)
              <span className="flex items-center gap-1 text-xs text-ink-3">
                ±{Math.round((text.length + (memory?.length ?? 0)) / 3.5).toLocaleString('id-ID')} token
                <ChevronRight size={14} className="transition-transform group-open:rotate-90" aria-hidden />
              </span>
            </summary>
            <pre className="max-h-[50dvh] overflow-auto whitespace-pre-wrap break-words border-t border-line bg-surface-2 p-2 text-[10.5px] leading-snug text-ink-2" data-coach-preview>
              {text}
              {memory && `\n\n${memory}`}
            </pre>
          </details>
        </>
      )}
    </BottomSheet>
  )
}
