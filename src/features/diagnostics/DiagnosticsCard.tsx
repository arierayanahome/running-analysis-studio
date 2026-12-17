import { Activity, ClipboardCopy, Cpu, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { clearDiag, deviceInfo, diagText, FORCE_CPU_KEY, listDiag, type DiagEntry } from '../../modules/diagnostics'
import { getDb, getSetting, setSetting } from '../../modules/storage'

const OUTCOME: Record<DiagEntry['outcome'], { label: string; cls: string }> = {
  done: { label: 'Selesai', cls: 'text-ok' },
  cancelled: { label: 'Dibatalkan', cls: 'text-ink-3' },
  error: { label: 'Gagal', cls: 'text-bad' },
}

const n1 = (v: number | null | undefined, unit = '') => (v === null || v === undefined || !Number.isFinite(v) ? '—' : `${Math.round(v * 10) / 10}${unit}`)

/** Diagnostik & uji performa (Phase 6): log lokal, salin manual, opsi paksa CPU. */
export function DiagnosticsCard() {
  const [list, setList] = useState<DiagEntry[] | null>(null)
  const [forceCpu, setForceCpu] = useState<boolean | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [showText, setShowText] = useState(false)

  useEffect(() => {
    let alive = true
    const db = getDb()
    void Promise.all([listDiag(db), getSetting(db, FORCE_CPU_KEY, false)]).then(([l, f]) => {
      if (!alive) return
      setList(l)
      setForceCpu(f)
    })
    return () => {
      alive = false
    }
  }, [])

  const onCopy = async () => {
    const text = diagText(list ?? [])
    try {
      await navigator.clipboard.writeText(text)
      setMsg('Laporan disalin. Tempel di chat untuk dikirim — tidak ada yang terkirim otomatis.')
    } catch {
      setShowText(true)
      setMsg('Clipboard tidak tersedia. Tekan lama teks di bawah untuk menyalin.')
    }
  }

  const onClear = async () => {
    await clearDiag(getDb())
    setList([])
    setShowText(false)
    setMsg('Log diagnostik dihapus.')
  }

  const onToggleCpu = async (v: boolean) => {
    setForceCpu(v)
    await setSetting(getDb(), FORCE_CPU_KEY, v)
  }

  const d = deviceInfo()

  return (
    <Card title="Diagnostik & uji performa" icon={<Activity size={14} aria-hidden />}>
      <p className="text-sm text-ink-2">
        Setiap analisis AI mencatat waktu proses, memori, dan info perangkat — tanpa video, landmark, atau nama file. Log hanya tersimpan di HP ini (maks. 30
        analisis) dan hanya terkirim bila kamu salin sendiri.
      </p>
      <dl className="mt-3 space-y-1 text-xs text-ink-2">
        <div className="flex justify-between gap-3">
          <dt>Perangkat</dt>
          <dd className="text-right tabular-nums text-ink">
            {d.cores ?? '?'} core · RAM {d.deviceMemoryGb ?? 'Tidak diketahui'}
            {d.deviceMemoryGb ? ' GB' : ''} · {d.screen} @{d.dpr}x
          </dd>
        </div>
      </dl>

      <div className="mt-3 space-y-2" data-testid="diag-list">
        {list === null ? (
          <p className="text-xs text-ink-3">Memuat…</p>
        ) : list.length === 0 ? (
          <p className="text-xs text-ink-3">Belum ada analisis yang tercatat.</p>
        ) : (
          list.slice(0, 5).map((e) => (
            <div key={e.id} className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className={OUTCOME[e.outcome].cls}>
                  {OUTCOME[e.outcome].label}
                  {e.forceCpu ? ' · paksa CPU' : ''}
                </span>
                <span className="text-ink-3">{e.at.slice(0, 16).replace('T', ' ')}</span>
              </div>
              <p className="mt-1 tabular-nums text-ink-2">
                {e.video.width}×{e.video.height} · {n1(e.video.fps)} fps · {e.stats?.delegate ?? '?'} · {n1(e.stats?.processingFps)} frame/s · infer p95{' '}
                {n1(e.stats?.p95InferenceMs, ' ms')}
                {e.memory ? ` · heap puncak ${n1(e.memory.peakMb, ' MB')}` : ''}
              </p>
              {e.error && <p className="mt-1 text-bad">{e.error}</p>}
            </div>
          ))
        )}
        {list && list.length > 5 && <p className="text-xs text-ink-3">+{list.length - 5} analisis lain ikut di laporan.</p>}
      </div>

      {msg && (
        <p role="status" className="mt-3 rounded-lg bg-surface-2 p-3 text-xs text-ink-2">
          {msg}
        </p>
      )}
      {showText && <textarea readOnly value={diagText(list ?? [])} className="mt-3 h-40 w-full rounded-lg border border-line bg-surface-2 p-2 font-mono text-[11px] text-ink" />}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void onCopy()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-volt px-3 py-2.5 text-sm font-semibold text-volt-ink"
        >
          <ClipboardCopy size={14} aria-hidden /> Salin laporan diagnostik
        </button>
        <button
          type="button"
          disabled={!list?.length}
          onClick={() => void onClear()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface-2 px-3 py-2.5 text-sm font-medium text-ink disabled:opacity-50"
        >
          <Trash2 size={14} aria-hidden /> Hapus log
        </button>
      </div>

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-ink-2">Pengaturan lanjutan</summary>
        <label className="mt-3 flex items-start gap-2 text-ink-2">
          <input
            type="checkbox"
            checked={forceCpu ?? false}
            disabled={forceCpu === null}
            onChange={(e) => void onToggleCpu(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--color-volt)]"
          />
          <span>
            <span className="inline-flex items-center gap-1 text-ink">
              <Cpu size={13} aria-hidden /> Paksa CPU
            </span>
            <span className="block text-xs text-ink-3">
              Lewati GPU untuk AI pose. Biasanya lebih lambat; pakai hanya bila analisis GPU gagal atau hasilnya aneh di HP ini. Berlaku pada analisis
              berikutnya.
            </span>
          </span>
        </label>
      </details>
    </Card>
  )
}
