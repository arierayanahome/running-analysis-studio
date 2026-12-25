import { useState } from 'react'
import { formatRaceTime } from '../../modules/insights'
import type { RaceInsight, RaceRun } from '../../modules/race'
import type { PersonalRecord } from '../../modules/records'
import { RaceReviewSheet } from './RaceReviewSheet'

const ANS = {
  weather: { cool: 'sejuk', hot: 'panas/lembap', rain: 'hujan' },
  start: { fast: 'start kecepatan', ok: 'start pas', crowd: 'ketahan keramaian' },
  sleep: { lt5: 'tidur < 5 jam', '5to7': 'tidur 5–7 jam', gt7: 'tidur > 7 jam' },
  pain: { none: 'tanpa nyeri', mild: 'nyeri ringan', bad: 'nyeri mengganggu' },
} as const

/** Paket L: bagian evaluasi di kartu "Hasil lomba" — rekor, jawaban, analisa. */
export function RaceEvaluation({ run, insights, broke }: { run: RaceRun; insights: RaceInsight[]; broke: PersonalRecord[] }) {
  const [open, setOpen] = useState(false)
  const a = run.state.review
  const tags = a ? [a.rpe ? `RPE ${a.rpe}` : null, a.weather ? ANS.weather[a.weather] : null, a.start ? ANS.start[a.start] : null, a.sleep ? ANS.sleep[a.sleep] : null, a.pain ? ANS.pain[a.pain] : null].filter(Boolean) : []
  return (
    <div className="space-y-3 border-t border-line pt-3" data-race-eval>
      {broke.length > 0 && (
        <p className="rounded-xl bg-volt/10 px-3 py-2 text-sm text-ink" data-race-eval-record>
          🏆 Rekor baru: {broke.map((r) => `${r.km}K ${formatRaceTime(r.timeSec)}`).join(' · ')}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-ink-3">ANALISA</p>
        <button type="button" onClick={() => setOpen(true)} className="text-xs font-medium text-volt" data-race-eval-edit>
          {a ? 'Ubah jawaban' : 'Isi evaluasi'}
        </button>
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5" data-race-eval-answers>
          {tags.map((t) => (
            <span key={t} className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-ink-2">
              {t}
            </span>
          ))}
        </div>
      )}
      {insights.length ? (
        <ul className="space-y-2" data-race-insights={insights.length}>
          {insights.map((i) => (
            <li key={i.id} className="flex gap-2 text-sm text-ink-2" data-race-insight={i.id}>
              <span aria-hidden className="shrink-0">
                {i.icon}
              </span>
              <span>
                <b className="text-ink">{i.title}.</b> {i.text}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-ink-3">Analisa butuh rekaman GPX (split per km) atau jawaban evaluasi.</p>
      )}
      {!a && <p className="text-xs text-ink-2">Jawab 5 pertanyaan singkat (berat, cuaca, start, tidur, nyeri) supaya analisanya lebih tepat.</p>}
      <p className="text-[11px] text-ink-3">Dari data rekaman + jawaban loe, aturan sederhana. Bukan diagnosis — nyeri yang berlanjut periksakan ke tenaga medis.</p>
      {open && <RaceReviewSheet run={run} open confirm={false} onClose={() => setOpen(false)} />}
    </div>
  )
}
