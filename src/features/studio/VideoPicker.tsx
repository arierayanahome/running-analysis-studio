import { FileVideo, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { cn } from '../../lib/cn'
import { studio } from './studioStore'

export function VideoPicker() {
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)

  const pick = (files: FileList | null) => {
    const f = files?.[0]
    if (f) void studio.openFile(f)
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        pick(e.dataTransfer.files)
      }}
      className={cn(
        'rounded-2xl border border-dashed p-6 text-center transition-colors',
        drag ? 'border-volt bg-volt/5' : 'border-line-strong bg-surface',
      )}
    >
      <div className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-volt/10 text-volt">
        <FileVideo size={28} aria-hidden />
      </div>
      <p className="font-medium text-ink">Pilih video lari</p>
      <p className="mx-auto mt-1 max-w-xs text-sm text-ink-2">MP4 dari galeri. Video tidak diunggah dan tidak disimpan.</p>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="mt-4 inline-flex h-12 items-center gap-2 rounded-xl bg-volt px-5 font-semibold text-volt-ink"
      >
        <Upload size={18} aria-hidden /> Pilih dari galeri
      </button>
      <input
        ref={input}
        type="file"
        accept="video/*"
        className="sr-only"
        aria-label="File video"
        data-testid="video-input"
        onChange={(e) => {
          pick(e.currentTarget.files)
          e.currentTarget.value = ''
        }}
      />
    </div>
  )
}
