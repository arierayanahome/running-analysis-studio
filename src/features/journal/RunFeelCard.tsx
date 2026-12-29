import { NotebookPen } from 'lucide-react'
import { useState } from 'react'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Activity, RunType } from '../../modules/storage/types'
import { RunCheckSheet } from '../runcheck/RunCheckSheet'
import { HEAT_SOURCE_LABEL, RUN_HEAT_LABEL, runHeatOf, tempText } from '../../modules/heat'

/**
 * Detail lari (11C → Cek lari baru): rasa badan dari Jurnal untuk lari ini. "Isi sekarang"/"Ubah" membuka popup
 * Cek lari baru (jenis lari, RPE, sepatu, kondisi) — lari yang dilewati di popup diisi dari sini.
 */
export function RunFeelCard({ activity, guess }: { activity: Activity; guess: RunType | null }) {
  const q = useLiveQuery(() => getDb().performanceJournal.filter((e) => e.activityId === activity.id).first(), [activity.id])
  const [open, setOpen] = useState(false)
  if (q.status !== 'ready') return null
  const e = q.data ?? null
  // 0.11.7: suhu saat lari tersimpan di aktivitas, ikut baris ini
  // 0.11.21: suhu otomatis dari file ikut tampil (dengan sumbernya), tapi tidak membuat kartu dianggap "sudah diisi"
  const rh = runHeatOf(activity)
  const heat = rh
    ? rh.source === 'manual'
      ? RUN_HEAT_LABEL[String(rh.heat)]
      : `${rh.tempC !== null && rh.heat !== 'rain' ? tempText(rh.tempC) : RUN_HEAT_LABEL[String(rh.heat)]} (${HEAT_SOURCE_LABEL[rh.source]})`
    : null
  const heatEl = heat && (
    <span key="h" data-run-feel-heat={rh!.source}>
      {heat}
    </span>
  )
  const parts = [e && e.rpe !== null && `RPE ${e.rpe}`, e?.bodyCondition, heatEl].filter(Boolean)
  const filled = (!!e && (e.rpe !== null || !!e.bodyCondition || !!e.notes)) || rh?.source === 'manual'
  return (
    <section className="snap-start rounded-2xl border border-line bg-surface px-3 py-2.5" data-run-feel={filled ? 'filled' : 'empty'}>
      <div className="flex items-center gap-2">
        <NotebookPen size={14} className="shrink-0 text-ink-3" aria-hidden />
        {filled ? (
          <p className="min-w-0 flex-1 text-sm text-ink">
            <span className="text-ink-3">Rasa badan: </span>
            {parts.length ? parts.flatMap((x, i) => (i ? [' · ', x] : [x])) : 'tercatat'}
          </p>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-ink-2">
            {heatEl ? (
              <>
                Belum diisi — RPE, sepatu & kondisi badan · suhu {heatEl}
              </>
            ) : (
              'Belum diisi — RPE, sepatu, suhu & kondisi badan.'
            )}
          </p>
        )}
        <button type="button" onClick={() => setOpen(true)} className="shrink-0 rounded-full border border-line px-3 py-1 text-xs text-ink" data-run-feel-edit>
          {filled ? 'Ubah' : 'Isi sekarang'}
        </button>
      </div>
      {filled && e?.notes && <p className="mt-1 line-clamp-2 pl-6 text-xs text-ink-3">{e.notes}</p>}
      {open && <RunCheckSheet activity={activity} guess={guess} journal={e} step={null} onDone={() => setOpen(false)} onClose={() => setOpen(false)} />}
    </section>
  )
}
