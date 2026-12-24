import { Download, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import {
  availableKeys,
  COLORS,
  DEFAULT_KEYS,
  drawSticker,
  STAT_LABEL,
  STICKER_W,
  stickerFileName,
  stickerHeight,
  templateAvailable,
  TEMPLATES,
  type StatKey,
  type StickerColor,
  type StickerStats,
  type TemplateId,
} from '../../modules/share'

const FONT = "Roboto, 'Google Sans', system-ui, sans-serif"
const COLOR_NAME: Record<StickerColor, string> = { white: 'Putih', black: 'Hitam', volt: 'Volt' }

/** 10T: popup "Bagikan lari hari ini" — stiker PNG transparan dengan beberapa template, dibuat di perangkat. */
export function ShareSheet({ open, onClose, stats }: { open: boolean; onClose: () => void; stats: StickerStats }) {
  return (
    <BottomSheet open={open} title="Bagikan lari hari ini" onClose={onClose}>
      {open && <ShareBody stats={stats} />}
    </BottomSheet>
  )
}

function ShareBody({ stats }: { stats: StickerStats }) {
  const templates = TEMPLATES.filter((t) => templateAvailable(t.id, stats))
  const avail = availableKeys(stats)
  const [template, setTemplate] = useState<TemplateId>('stack')
  const [color, setColor] = useState<StickerColor>('white')
  const [keys, setKeys] = useState<StatKey[]>(() => DEFAULT_KEYS.filter((k) => avail.includes(k)))
  const [showTitle, setShowTitle] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const opts = { template, keys, color, showTitle, font: FONT }
  const usesKeys = template === 'stack' || template === 'row' || template === 'race'
  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'

  useEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    c.width = STICKER_W
    c.height = stickerHeight(stats, opts)
    drawSticker(ctx, stats, opts)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, template, color, showTitle, keys])

  const blob = () =>
    new Promise<Blob | null>((res) => {
      if (canvas.current) canvas.current.toBlob(res, 'image/png')
      else res(null)
    })
  const name = stickerFileName(stats, template)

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

  const toggle = (k: StatKey) => setKeys((ks) => (ks.includes(k) ? ks.filter((x) => x !== k) : [...ks, k]))

  return (
    <div className="space-y-3" data-share-sheet>
      <div className="rounded-xl border border-line bg-[conic-gradient(#3a3f47_25%,#262a30_0_50%,#3a3f47_0_75%,#262a30_0)] bg-[length:16px_16px] p-2" data-share-preview>
        <canvas ref={canvas} className="mx-auto block max-h-[42vh] w-auto max-w-full" data-share-canvas={template} aria-label="Pratinjau stiker" />
      </div>

      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label="Template">
        {templates.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={template === t.id}
            onClick={() => setTemplate(t.id)}
            className={`shrink-0 rounded-xl border px-3 py-1.5 text-left ${template === t.id ? 'border-volt bg-volt/15' : 'border-line'}`}
            data-share-template={t.id}
          >
            <span className={`block text-xs font-semibold ${template === t.id ? 'text-volt' : 'text-ink'}`}>{t.name}</span>
            <span className="block text-[10px] text-ink-3">{t.hint}</span>
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2" role="radiogroup" aria-label="Warna teks">
        <span className="text-xs text-ink-2">Warna</span>
        {(Object.keys(COLORS) as StickerColor[]).map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={color === c}
            onClick={() => setColor(c)}
            className={`flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs ${color === c ? 'border-volt text-ink' : 'border-line text-ink-2'}`}
            data-share-color={c}
          >
            <span className="size-3.5 rounded-full border border-line-strong" style={{ background: COLORS[c] }} />
            {COLOR_NAME[c]}
          </button>
        ))}
      </div>

      {usesKeys && (
        <div className="flex flex-wrap gap-1.5" aria-label="Statistik">
          {avail.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={keys.includes(k)}
              onClick={() => toggle(k)}
              className={`h-8 rounded-full border px-3 text-xs ${keys.includes(k) ? 'border-volt bg-volt/15 font-medium text-volt' : 'border-line text-ink-2'}`}
              data-share-stat={k}
            >
              {STAT_LABEL[k]}
            </button>
          ))}
        </div>
      )}

      {stats.title && (
        <label className="flex items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={showTitle} onChange={(e) => setShowTitle(e.currentTarget.checked)} data-share-title />
          Tampilkan judul sesi ({stats.title})
        </label>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void save()} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-semibold text-volt-ink" data-share-save>
          <Download size={16} aria-hidden /> Simpan PNG
        </button>
        <button
          type="button"
          onClick={() => void share()}
          disabled={!canShareFiles}
          className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line text-sm font-medium text-ink disabled:opacity-50"
          data-share-send
        >
          <Share2 size={16} aria-hidden /> Bagikan
        </button>
      </div>
      {msg && (
        <p className="text-xs text-ink-2" role="status" data-share-msg>
          {msg}
        </p>
      )}
      <p className="text-[11px] text-ink-3">Latar transparan, 1080 px. Dibuat di HP ini — tidak diunggah ke mana pun. Nama & data kesehatan tidak ikut.</p>
    </div>
  )
}
