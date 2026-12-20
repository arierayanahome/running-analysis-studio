/** 12C: lembar sesi strength dari jadwal — daftar gerakan (set × rep, istirahat, menit), detail per gerakan, Mulai sesi. */
import { ArrowLeft, ChevronRight, Play } from 'lucide-react'
import { useState } from 'react'
import { navigate } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { localDate } from '../../modules/activities'
import { getDb, newId } from '../../modules/storage'
import { doseText, listStrength, saveStrength, startSession, summaryLine, templateById, templateSummary, withPlanSets, type Exercise } from '../../modules/strength'
import { ExerciseDetail } from './ExerciseDetail'
import { ExercisePose } from './ExercisePose'

/** Mulai sesi template (di luar render: memakai waktu sekarang). Bila sudah ada sesi berjalan, langsung buka. */
async function begin(templateId: string, note?: string) {
  const db = getDb()
  const all = await listStrength(db)
  const base = templateById(templateId)
  const t = base ? withPlanSets(base, note) : undefined
  if (t && !all.some((s) => s.finishedAt === null)) {
    const now = Date.now()
    await saveStrength(db, startSession({ id: newId(), date: localDate(now), now, template: t, history: all.filter((s) => s.finishedAt !== null) }))
  }
  navigate('training', 'strength')
  window.scrollTo(0, 0)
}

export function StrengthSessionSheet({ open, templateId, onClose, note, done = false }: { open: boolean; templateId: string | null; onClose: () => void; note?: string; done?: boolean }) {
  const [detail, setDetail] = useState<Exercise | null>(null)
  const base = templateId ? templateById(templateId) : undefined
  // dosis set mengikuti program minggu ini (mis. minggu 1: 2 set)
  const t = base ? withPlanSets(base, note) : undefined
  const close = () => {
    setDetail(null)
    onClose()
  }
  if (!t) return null
  const s = templateSummary(t)
  return (
    <BottomSheet open={open} title={detail ? detail.name : `Strength: ${t.name}`} onClose={close}>
      {detail ? (
        <div data-session-detail>
          <button type="button" onClick={() => setDetail(null)} className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-volt" data-session-back>
            <ArrowLeft size={13} aria-hidden /> Kembali ke daftar gerakan
          </button>
          <ExerciseDetail ex={detail} />
        </div>
      ) : (
        <div className="space-y-3" data-strength-session={t.id}>
          <p className="text-sm text-ink-2" data-session-summary>
            {summaryLine(s, false)}
          </p>
          {note && <p className="text-xs text-ink-3">{note}</p>}
          <ol className="space-y-1.5">
            {s.items.map((it, i) => (
              <li key={it.exercise.id}>
                <button type="button" onClick={() => setDetail(it.exercise)} className="flex w-full items-center gap-3 rounded-xl bg-surface-2 p-2.5 text-left" data-session-item={it.exercise.id}>
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-volt/15 text-xs font-semibold text-volt">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{it.exercise.name}</p>
                    <p className="text-xs text-ink-2">
                      {doseText(it.exercise, it.dose)} · istirahat {it.dose.restSec} dtk · ±{it.minutes} menit
                    </p>
                  </div>
                  <ExercisePose exerciseId={it.exercise.id} compact />
                  <ChevronRight size={15} className="shrink-0 text-ink-3" aria-hidden />
                </button>
              </li>
            ))}
          </ol>
          <p className="text-[11px] text-ink-3">Ketuk gerakan untuk langkah, ilustrasi & kesalahan umum. Berhenti bila nyeri tajam (bukan sekadar pegal).</p>
          <button type="button" onClick={() => void begin(t.id, note)} className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-semibold text-volt-ink" data-strength-start>
            <Play size={15} aria-hidden /> {done ? 'Mulai lagi' : 'Mulai sesi'}
          </button>
        </div>
      )}
    </BottomSheet>
  )
}
