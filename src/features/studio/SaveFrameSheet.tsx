import { Download, Share2 } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { captionLines, drawFrameImage, exportSize, frameFileName, type CaptionInfo } from '../../modules/pose/frameImage'
import type { SkeletonOverlay } from '../../modules/pose/guides'

interface Props {
  open: boolean
  onClose: () => void
  videoRef: RefObject<HTMLVideoElement | null>
  overlay: SkeletonOverlay | null
  info: CaptionInfo
}

/** 0.11.15: simpan frame yang sedang tampil (+ overlay) sebagai PNG. Semua lokal; tidak ada unggahan. */
export function SaveFrameSheet({ open, onClose, videoRef, overlay, info }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [caption, setCaption] = useState(true)
  const [withName, setWithName] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
  const name = frameFileName(info.date, info.t)

  useEffect(() => {
    if (!open) return
    const v = videoRef.current
    const c = canvas.current
    if (!v || !c || !v.videoWidth) return
    const lines = caption ? captionLines({ ...info, fileName: withName ? info.fileName : null }) : []
    drawFrameImage(c, v, exportSize(v.videoWidth, v.videoHeight), overlay, info.t, lines)
    // info berubah tiap render (objek baru); yang menentukan gambar: waktu & pilihan
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, caption, withName, overlay, info.t])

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
      setMsg('Menu bagikan tidak mendukung gambar di perangkat ini — pakai Simpan ke HP.')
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
    <BottomSheet
      open={open}
      title="Simpan frame"
      onClose={() => {
        setMsg(null)
        onClose()
      }}
    >
      <div className="space-y-3" data-save-frame>
        <div className="rounded-xl border border-line bg-black p-1">
          <canvas ref={canvas} className="mx-auto block max-h-[46vh] w-auto max-w-full" aria-label="Pratinjau gambar frame" data-save-frame-canvas />
        </div>
        <label className="flex min-h-11 items-center justify-between gap-3 text-sm text-ink">
          Tulis angka di bawah gambar
          <input type="checkbox" className="size-5 accent-volt" checked={caption} onChange={(e) => setCaption(e.currentTarget.checked)} data-save-frame-caption />
        </label>
        {info.fileName && (
          <label className={`flex min-h-11 items-center justify-between gap-3 text-sm ${caption ? 'text-ink' : 'text-ink-3'}`}>
            Sertakan nama file video
            <input type="checkbox" className="size-5 accent-volt" disabled={!caption} checked={withName} onChange={(e) => setWithName(e.currentTarget.checked)} data-save-frame-name />
          </label>
        )}
        <div className={`grid gap-2 ${canShareFiles ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <button type="button" onClick={() => void save()} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-semibold text-volt-ink" data-save-frame-save>
            <Download size={16} aria-hidden /> Simpan ke HP
          </button>
          {canShareFiles && (
            <button type="button" onClick={() => void share()} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line text-sm font-medium text-ink" data-save-frame-share>
              <Share2 size={16} aria-hidden /> Bagikan…
            </button>
          )}
        </div>
        {msg && (
          <p className="text-xs text-ink-2" role="status" data-save-frame-msg>
            {msg}
          </p>
        )}
        <p className="text-[11px] leading-snug text-ink-3">
          Gambar berisi wajah/badan dari video. Dibuat di HP ini — tidak diunggah ke mana pun. Nama file video tidak ikut kecuali dipilih.
        </p>
      </div>
    </BottomSheet>
  )
}
