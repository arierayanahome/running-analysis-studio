import { ChevronLeft, ChevronRight, Download, FileText, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Card } from '../../components/ui/Card'
import { useToday } from '../../lib/today'
import { confidenceText, defaultRaporMonth, drawRapor, RAPOR_W, raporDay, raporFileName, raporHeight, raporSections, type Rapor } from '../../modules/rapor'
import { useLiveQuery } from '../../modules/storage'
import { shiftMonth } from '../../modules/streams'
import { loadRapor } from './load'

const FONT = "Roboto, 'Google Sans', system-ui, sans-serif"

/** 13B: rapor satu bulan — angka faktual tanpa skor total, bisa dibagikan sebagai PNG. */
export function RaporCard() {
  const today = useToday()
  const [ym, setYm] = useState(() => defaultRaporMonth(today))
  const [sheet, setSheet] = useState(false)
  const q = useLiveQuery(() => loadRapor(ym, today), [ym, today])
  const data = q.status === 'ready' ? q.data : null
  // 14Y: data bulan sebelumnya masih ada selama bulan baru dibaca → jangan tampilkan label/angka bulan lama
  const r = data?.rapor && data.rapor.ym === ym ? data.rapor : null
  const thisMonth = today.slice(0, 7)
  const canPrev = data?.firstYm ? ym > data.firstYm : false

  return (
    <Card title="Rapor bulanan" icon={<FileText size={14} aria-hidden />}>
      <div data-rapor={ym}>
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Bulan sebelumnya" disabled={!canPrev} onClick={() => setYm(shiftMonth(ym, -1))} className="grid size-8 place-items-center rounded-lg text-ink-2 disabled:opacity-30" data-rapor-prev>
            <ChevronLeft size={16} aria-hidden />
          </button>
          <p className="text-sm font-medium text-ink" data-rapor-label>
            {r?.label ?? '…'}
            {r?.partial && <span className="text-ink-3"> · s.d. {raporDay(r.until)}</span>}
          </p>
          <button type="button" aria-label="Bulan berikutnya" disabled={ym >= thisMonth} onClick={() => setYm(shiftMonth(ym, 1))} className="grid size-8 place-items-center rounded-lg text-ink-2 disabled:opacity-30" data-rapor-next>
            <ChevronRight size={16} aria-hidden />
          </button>
        </div>
        {!r ? <p className="py-4 text-center text-sm text-ink-3">Memuat…</p> : <Body r={r} />}
        {r && (
          <button type="button" onClick={() => setSheet(true)} className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line text-sm font-medium text-ink" data-rapor-share>
            <Share2 size={15} aria-hidden /> Bagikan rapor
          </button>
        )}
        <p className="mt-2 text-xs text-ink-3">Tanpa skor total. Angka yang belum diketahui ditulis "—".</p>
      </div>
      {r && (
        <BottomSheet open={sheet} title="Bagikan rapor" onClose={() => setSheet(false)}>
          {sheet && <ShareBody r={r} />}
        </BottomSheet>
      )}
    </Card>
  )
}

function Body({ r }: { r: Rapor }) {
  return (
    <div className="mt-2 space-y-3">
      {raporSections(r, { health: true }).map((s) => (
        <section key={s.id} data-rapor-section={s.id}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-3">{s.title}</h3>
          <dl className="mt-1 divide-y divide-line rounded-xl border border-line">
            {s.rows.map((row) => (
              <div key={row.id} className="flex items-start justify-between gap-3 px-3 py-2" data-rapor-row={row.id}>
                <dt className="min-w-0 text-sm text-ink-2">
                  {row.label}
                  {(row.note || row.confidence) && <span className="block text-xs text-ink-3">{[row.note, row.confidence ? confidenceText(row.confidence) : null].filter(Boolean).join(' · ')}</span>}
                </dt>
                <dd className="shrink-0 text-right text-sm font-semibold tabular-nums text-ink" data-rapor-value>
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}

function ShareBody({ r }: { r: Rapor }) {
  const [health, setHealth] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const name = raporFileName(r)

  useEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    c.width = RAPOR_W
    c.height = raporHeight(r, { health })
    drawRapor(ctx, r, { health, font: FONT })
  }, [r, health])

  const blob = () => new Promise<Blob | null>((res) => (canvas.current ? canvas.current.toBlob(res, 'image/png') : res(null)))

  const save = async () => {
    const b = await blob()
    if (!b) return
    const url = URL.createObjectURL(b)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    setMsg(`Tersimpan: ${name}`)
  }

  const share = async () => {
    const b = await blob()
    if (!b) return
    const file = new File([b], name, { type: 'image/png' })
    if (!navigator.canShare?.({ files: [file] })) {
      setMsg('Menu Bagikan tidak mendukung gambar di perangkat ini — pakai Simpan PNG.')
      return
    }
    try {
      await navigator.share({ files: [file] })
      setMsg('Terkirim ke menu Bagikan.')
    } catch (e) {
      setMsg((e as Error).name === 'AbortError' ? 'Dibatalkan.' : 'Gagal membuka menu Bagikan.')
    }
  }

  return (
    <div className="space-y-3" data-rapor-sheet>
      <canvas ref={canvas} className="mx-auto block max-h-[50vh] w-auto max-w-full rounded-lg" data-rapor-canvas={health ? 'health' : 'plain'} aria-label="Pratinjau rapor" />
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={health} onChange={(e) => setHealth(e.currentTarget.checked)} data-rapor-health />
        Sertakan kesehatan (tidur, RHR, HRV)
      </label>
      <p className="text-xs text-ink-3">Gambar dibuat di HP. Tanpa nama, rute, GPS, atau catatan. Perkiraan berkeyakinan rendah tidak ikut.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void share()} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-semibold text-volt-ink" data-rapor-send>
          <Share2 size={15} aria-hidden /> Bagikan
        </button>
        <button type="button" onClick={() => void save()} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line text-sm font-medium text-ink" data-rapor-save>
          <Download size={15} aria-hidden /> Simpan PNG
        </button>
      </div>
      {msg && (
        <p className="text-xs text-ink-2" role="status" data-rapor-msg>
          {msg}
        </p>
      )}
    </div>
  )
}
