import { ClipboardCheck, History, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { hrefFor, navigate } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { deleteParq, PARQ_N, PARQ_QUESTIONS, PARQ_RESULT, parqDraftError, parqDue, parqHasYes, saveParq } from '../../modules/health'
import { getDb } from '../../modules/storage'
import type { ParqRecord } from '../../modules/storage/types'

const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function Result({ r }: { r: ParqRecord }) {
  const yes = parqHasYes(r)
  return (
    <div className={cn('rounded-xl border p-3 text-sm', yes ? 'border-warn/50 bg-warn/10' : 'border-line bg-surface-2')} data-parq-result={yes ? 'yes' : 'no'}>
      <p className="text-ink">{yes ? PARQ_RESULT.yes : PARQ_RESULT.no}</p>
      {yes && (
        <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-ink-2">
          {r.answers.map((a, i) => (a ? <li key={i}>Ya — no. {i + 1}: {PARQ_QUESTIONS[i]!.q}</li> : null))}
        </ul>
      )}
    </div>
  )
}

function ParqForm({ today }: { today: string }) {
  const [date, setDate] = useState(today)
  const [answers, setAnswers] = useState<(boolean | null)[]>(() => Array<boolean | null>(PARQ_N).fill(null))
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    const err = parqDraftError(date, answers, today)
    if (err) return setError(err)
    await saveParq(getDb(), date, answers as boolean[])
    navigate('health', 'parq')
  }
  return (
    <div className="space-y-2.5" data-parq-form>
      <Card title="Isi PAR-Q+">
        <label className="block space-y-1 text-sm">
          <span className="text-xs text-ink-2">Tanggal pengisian</span>
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-2 px-2 text-ink" data-parq-date />
        </label>
        <p className="mt-2 text-[11px] text-ink-3">Jawab jujur berdasarkan kondisi saat ini. Terjemahan bebas 7 pertanyaan umum PAR-Q+, bukan formulir resmi.</p>
      </Card>
      {PARQ_QUESTIONS.map((q, i) => (
        <div key={i} className="rounded-2xl border border-line bg-surface p-3" data-parq-q={i}>
          <p className="text-sm text-ink">
            <span className="font-semibold">{i + 1}.</span> {q.q}
          </p>
          {q.hint && <p className="mt-1 text-[11px] text-ink-3">{q.hint}</p>}
          <div role="radiogroup" aria-label={`Pertanyaan ${i + 1}`} className="mt-2 flex gap-2">
            {([true, false] as const).map((v) => (
              <button
                key={String(v)}
                type="button"
                role="radio"
                aria-checked={answers[i] === v}
                onClick={() => setAnswers((a) => a.map((x, j) => (j === i ? v : x)))}
                className={cn('h-10 flex-1 rounded-lg border text-sm font-medium', answers[i] === v ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2')}
                data-answer={v ? 'yes' : 'no'}
              >
                {v ? 'Ya' : 'Tidak'}
              </button>
            ))}
          </div>
        </div>
      ))}
      {error && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad" data-parq-error>
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => void save()} className="h-11 flex-1 rounded-xl bg-volt text-sm font-medium text-volt-ink" data-parq-save>
          Simpan ({answers.filter((a) => a !== null).length}/{PARQ_N} dijawab)
        </button>
        <a href={hrefFor('health', 'parq')} className="px-2 text-sm font-medium text-ink-2">
          Batal
        </a>
      </div>
    </div>
  )
}

/** Tab PAR-Q+: hasil terakhir, pengingat 12 bulan, riwayat; form di #health/parq/new. */
export function ParqPanel({ records, today, mode }: { records: ParqRecord[]; today: string; mode: 'view' | 'new' }) {
  const [confirm, setConfirm] = useState<string | null>(null)
  if (mode === 'new') return <ParqForm today={today} />
  const d = parqDue(records, today)
  return (
    <div className="space-y-2.5">
      <Card title="PAR-Q+ (kesiapan aktivitas fisik)" icon={<ClipboardCheck size={14} aria-hidden />}>
        <div className="space-y-2.5" data-parq-due={d.status}>
          {d.last ? (
            <>
              <p className="text-xs text-ink-3">
                Terakhir diisi {fmtDate(d.last.date)}
                {d.status === 'overdue' ? ' — lebih dari 12 bulan, isi ulang' : ` · isi ulang sekitar ${fmtDate(d.due!)}`}
              </p>
              <Result r={d.last} />
            </>
          ) : (
            <p className="text-sm text-ink-2">7 pertanyaan singkat Ya/Tidak tentang kondisi kesehatan, disarankan sebelum mulai atau menambah intensitas latihan.</p>
          )}
          <a href={hrefFor('health', 'parq', 'new')} className={cn('flex h-11 items-center justify-center rounded-xl text-sm font-medium', d.last ? 'border border-line-strong text-ink' : 'bg-volt text-volt-ink')} data-parq-start>
            {d.last ? 'Kondisi berubah? Isi ulang' : 'Isi PAR-Q+'}
          </a>
        </div>
      </Card>
      {records.length > 0 && (
        <Card title="Riwayat PAR-Q+" icon={<History size={14} aria-hidden />}>
          <ul className="-my-1 divide-y divide-line">
            {[...records].reverse().map((r) => {
              const n = r.answers.filter(Boolean).length
              return (
                <li key={r.id} className="flex items-center gap-2 py-2 text-sm" data-parq-row={r.date}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-ink">{fmtDate(r.date)}</span>
                    <span className={cn('block text-xs', n ? 'text-warn' : 'text-ink-3')}>{n ? `${n} jawaban Ya (no. ${r.answers.flatMap((a, i) => (a ? [i + 1] : [])).join(', ')})` : 'Semua Tidak'}</span>
                  </span>
                  {confirm === r.id ? (
                    <span className="flex gap-3 text-xs">
                      <button type="button" onClick={() => void deleteParq(getDb(), r.id).then(() => setConfirm(null))} className="font-medium text-bad" data-parq-delete-yes>
                        Hapus
                      </button>
                      <button type="button" onClick={() => setConfirm(null)} className="font-medium text-ink-2">
                        Batal
                      </button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setConfirm(r.id)} aria-label={`Hapus PAR-Q+ ${r.date}`} className="p-1 text-ink-3" data-parq-delete>
                      <Trash2 size={15} aria-hidden />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      )}
      <p className="px-1 text-[11px] text-ink-3">PAR-Q+ dikembangkan oleh PAR-Q+ Collaboration. Pertanyaan di sini terjemahan bebas; halaman lanjutan PAR-Q+ tidak ada di aplikasi. Hasil bukan diagnosis. Data hanya di HP ini, tidak dikirim ke Tanya AI.</p>
    </div>
  )
}
