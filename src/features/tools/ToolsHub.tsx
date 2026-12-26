import { ArrowLeft, Footprints, Music } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { readMetro } from '../metronome/engine'

/** 14W: Latihan › Alat — alat bantu yang dibuka sesekali (Teknik lari & Metronom). */
export function ToolsHub() {
  const bpm = readMetro().bpm
  const tile = 'flex items-start gap-3 rounded-2xl border border-line bg-surface p-3 active:bg-surface-2'
  return (
    <div className="space-y-2" data-tools-hub>
      <a href={hrefFor('training', 'form')} className={tile} data-tool="form">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-volt/10 text-volt">
          <Footprints size={20} aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-ink">Teknik lari</span>
          <span className="block text-xs text-ink-3">Animasi model per pace (tampak belakang & samping), contoh salah, dibandingkan dengan lari kamu.</span>
        </span>
      </a>
      <a href={hrefFor('training', 'metronome')} className={tile} data-tool="metronome">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-volt/10 text-volt">
          <Music size={20} aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-ink">Metronom</span>
          <span className="block text-xs text-ink-3">Ketukan cadence lewat speaker/headphone · terakhir {bpm} langkah/menit.</span>
        </span>
      </a>
    </div>
  )
}

/** Kembali ke daftar Alat dari Teknik lari / Metronom. */
export function ToolBack({ title }: { title: string }) {
  return (
    <div className="mb-3 flex items-center gap-2" data-tool-back>
      <a href={hrefFor('training', 'tools')} className="inline-flex items-center gap-1 text-sm font-medium text-volt">
        <ArrowLeft size={15} aria-hidden /> Alat
      </a>
      <span className="text-sm text-ink-3">/</span>
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
    </div>
  )
}
