import { Download, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { formatDate } from '../../lib/format'
import { drawTrainingMap, MAP_SHARE_H, MAP_SHARE_W, mapFileName, mapTitle, type TrainingMap } from '../../modules/trainingmap'

const FONT = "Roboto, 'Google Sans', system-ui, sans-serif"

/** Baris kaki gambar: nama lomba (bila dipilih) atau rentang tanggal. */
export function mapFooter(m: TrainingMap, showRace: boolean): string {
  if (m.race?.name && showRace) return `Menuju ${m.race.name} · ${formatDate(m.race.date)}`
  return `${formatDate(m.from)} – ${formatDate(m.to)}`
}

/** Paket P: bagikan Peta latihan sebagai gambar 4:5, dibuat di perangkat. */
export function MapShareSheet({ open, onClose, map }: { open: boolean; onClose: () => void; map: TrainingMap }) {
  return (
    <BottomSheet open={open} title="Bagikan peta latihan" onClose={onClose}>
      {open && <Body map={map} />}
    </BottomSheet>
  )
}

function Body({ map }: { map: TrainingMap }) {
  const auto = mapTitle(map)
  const [title, setTitle] = useState(auto)
  const [showRace, setShowRace] = useState(true)
  const [msg, setMsg] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
  const shown = title.trim() || auto

  useEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    c.width = MAP_SHARE_W
    c.height = MAP_SHARE_H
    drawTrainingMap(ctx, map, { title: shown, footer: mapFooter(map, showRace), font: FONT })
  }, [map, shown, showRace])

  const blob = () => new Promise<Blob | null>((res) => (canvas.current ? canvas.current.toBlob(res, 'image/png') : res(null)))
  const name = mapFileName(map)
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
      setMsg('Menu bagikan tidak mendukung gambar di perangkat ini — pakai Simpan PNG.')
      return
    }
    try {
      await navigator.share({ files: [file] })
      setMsg(null)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsg('Gagal membuka menu bagikan.')
    }
  }

  return (
    <div className="space-y-3" data-map-share>
      <canvas ref={canvas} className="mx-auto block max-h-[46vh] w-auto max-w-full rounded-xl" data-map-canvas aria-label="Pratinjau gambar peta latihan" />
      <label className="block space-y-1">
        <span className="text-xs text-ink-2">Judul</span>
        <input value={title} onChange={(e) => setTitle(e.currentTarget.value.slice(0, 40))} maxLength={40} className="h-10 w-full rounded-xl bg-surface-2 px-3 text-sm text-ink outline-none focus:ring-1 focus:ring-volt" data-map-title-input />
      </label>
      {map.race?.name && (
        <label className="flex items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={showRace} onChange={(e) => setShowRace(e.currentTarget.checked)} data-map-show-race />
          Tampilkan nama lomba ({map.race.name})
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void share()} disabled={!canShare} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-semibold text-volt-ink disabled:opacity-50" data-map-send>
          <Share2 size={16} aria-hidden /> Bagikan
        </button>
        <button type="button" onClick={() => void save()} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line text-sm font-medium text-ink" data-map-save>
          <Download size={16} aria-hidden /> Simpan PNG
        </button>
      </div>
      {msg && (
        <p className="text-xs text-ink-2" role="status" data-map-msg>
          {msg}
        </p>
      )}
      <p className="text-[11px] text-ink-3">1080×1350 (4:5). Dibuat di HP ini — tidak diunggah. Hanya jarak per hari: tanpa nama, rute, GPS, HR atau data kesehatan.</p>
    </div>
  )
}
