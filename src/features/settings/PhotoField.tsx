/** 0.11.45: pilih, atur posisi, ganti & hapus foto profil (di kartu Profil). */
import { UserRound } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { initialsOf, panPhoto, photoCrop, PHOTO_MAX_ZOOM, PHOTO_PX, PROFILE_PHOTO_KEY, validPhoto, type PhotoView } from '../../modules/profile'
import { getDb, setSetting } from '../../modules/storage'
import { PhotoOr, useProfilePhoto } from './ProfilePhoto'

const VIEW = 240
const READ_ERROR = 'Foto tidak bisa dibaca. Coba foto lain (JPG, PNG, atau WebP).'

export function PhotoField({ name }: { name: string }) {
  const photo = useProfilePhoto()
  const input = useRef<HTMLInputElement>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const close = useCallback(() => setImg(null), [])
  // alamat sementara foto asli dilepas begitu lembar ditutup
  useEffect(() => (img ? () => URL.revokeObjectURL(img.src) : undefined), [img])

  const pick = (file: File | undefined) => {
    setError(null)
    if (!file) return
    const el = new Image()
    el.onload = () => (el.naturalWidth && el.naturalHeight ? setImg(el) : setError(READ_ERROR))
    el.onerror = () => {
      URL.revokeObjectURL(el.src)
      setError(READ_ERROR)
    }
    el.src = URL.createObjectURL(file)
  }

  return (
    <div className="mb-4" data-photo-field>
      <div className="flex items-center gap-3">
        <span className="grid size-16 shrink-0 place-items-center rounded-full bg-volt/10 text-lg font-bold text-volt ring-2 ring-volt" aria-hidden>
          <PhotoOr photo={photo}>{initialsOf(name) ?? <UserRound size={22} />}</PhotoOr>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => input.current?.click()} className="h-9 rounded-lg border border-line px-3 text-xs font-medium text-ink" data-photo-pick>
              {photo ? 'Ganti foto' : 'Pilih foto'}
            </button>
            {photo && (
              <button type="button" onClick={() => void getDb().settings.delete(PROFILE_PHOTO_KEY)} className="h-9 rounded-lg px-2 text-xs text-ink-2" data-photo-remove>
                Hapus
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-ink-3">Hanya di HP ini dan file cadangan.</p>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          pick(e.target.files?.[0])
          e.target.value = ''
        }}
        data-photo-input
      />
      {error && (
        <p role="alert" className="mt-2 text-xs text-bad">
          {error}
        </p>
      )}
      <BottomSheet open={!!img} title="Atur foto" onClose={close}>
        {img && <Cropper img={img} onClose={close} />}
      </BottomSheet>
    </div>
  )
}

function Cropper({ img, onClose }: { img: HTMLImageElement; onClose: () => void }) {
  const w = img.naturalWidth
  const h = img.naturalHeight
  const [view, setView] = useState<PhotoView>({ zoom: 1, cx: w / 2, cy: h / 2 })
  const [error, setError] = useState<string | null>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const c = photoCrop(w, h, view)
  const k = VIEW / c.size

  const move = (e: PointerEvent) => {
    if (!last.current) return
    const dx = e.clientX - last.current.x
    const dy = e.clientY - last.current.y
    last.current = { x: e.clientX, y: e.clientY }
    setView((v) => panPhoto(w, h, v, dx, dy, VIEW))
  }
  const save = async () => {
    try {
      const cv = document.createElement('canvas')
      cv.width = cv.height = PHOTO_PX
      const ctx = cv.getContext('2d')!
      ctx.fillStyle = '#11161d' // PNG transparan
      ctx.fillRect(0, 0, PHOTO_PX, PHOTO_PX)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, c.x, c.y, c.size, c.size, 0, 0, PHOTO_PX, PHOTO_PX)
      const url = cv.toDataURL('image/jpeg', 0.85)
      if (!validPhoto(url)) throw new Error()
      await setSetting(getDb(), PROFILE_PHOTO_KEY, url)
      onClose()
    } catch {
      setError('Foto gagal disimpan. Coba foto lain.')
    }
  }
  return (
    <div className="space-y-4">
      <div
        className="relative mx-auto touch-none select-none overflow-hidden rounded-full ring-2 ring-volt"
        style={{ width: VIEW, height: VIEW }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          last.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerMove={move}
        onPointerUp={() => (last.current = null)}
        onPointerCancel={() => (last.current = null)}
        data-photo-crop
      >
        <img src={img.src} alt="Pratinjau foto" draggable={false} className="absolute max-w-none" style={{ width: w * k, height: h * k, left: -c.x * k, top: -c.y * k }} />
      </div>
      <p className="text-center text-xs text-ink-2">Geser foto sampai wajah pas di lingkaran.</p>
      <label className="flex items-center gap-3 text-xs text-ink-2">
        Perbesar
        <input type="range" min={1} max={PHOTO_MAX_ZOOM} step={0.05} value={view.zoom} onChange={(e) => setView({ zoom: Number(e.target.value), cx: c.x + c.size / 2, cy: c.y + c.size / 2 })} className="flex-1 accent-[var(--color-volt)]" data-photo-zoom />
      </label>
      {error && (
        <p role="alert" className="text-xs text-bad">
          {error}
        </p>
      )}
      <button type="button" onClick={() => void save()} className="h-12 w-full rounded-full bg-volt text-sm font-semibold text-volt-ink" data-photo-save>
        Pakai foto ini
      </button>
    </div>
  )
}
