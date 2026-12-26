import { FileVideo, FolderOpen, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/cn'
import { capsSummary, capsText, probeCodecCaps, type CodecCaps } from '../../modules/video/capabilities'
import { studio } from './studioStore'

export function VideoPicker() {
  const input = useRef<HTMLInputElement>(null)
  const docInput = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [caps, setCaps] = useState<CodecCaps | null>(null)

  useEffect(() => {
    let alive = true
    probeCodecCaps()
      .then((c) => {
        if (alive) setCaps(c)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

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
      className={cn('rounded-2xl border border-dashed p-6 text-center transition-colors', drag ? 'border-volt bg-volt/5' : 'border-line-strong bg-surface')}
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
      <div className="mt-3">
        <button type="button" onClick={() => docInput.current?.click()} className="inline-flex items-center gap-1.5 text-sm font-medium text-volt">
          <FolderOpen size={16} aria-hidden /> Pilih dari File / folder
        </button>
        <p className="mx-auto mt-1 max-w-xs text-xs text-ink-3">Gunakan bila video dari galeri gagal dibuka. Biasanya di folder DCIM/Camera atau Download.</p>
      </div>
      {/* 14X: ringkas di depan, detail codec (HEVC 8/10-bit) dibuka bila perlu */}
      <details className="mx-auto mt-4 max-w-xs text-xs text-ink-3" data-picker-caps>
        <summary className="cursor-pointer list-none" data-picker-caps-summary>
          {caps ? capsSummary(caps) : 'Memeriksa kemampuan HP…'} ▸
        </summary>
        <p className="mt-1">
          Kemampuan HP ini: {caps ? capsText(caps) : '…'}
          <br />
          Paling aman: rekam H.264, Video HDR/10-bit mati.
        </p>
      </details>
      <input
        ref={docInput}
        type="file"
        // Tanpa `accept`: Android membuka pengelola File (bukan pemilih galeri/foto).
        className="sr-only"
        aria-label="File video dari folder"
        onChange={(e) => {
          pick(e.currentTarget.files)
          e.currentTarget.value = ''
        }}
      />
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
