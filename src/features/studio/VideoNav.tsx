import { hrefFor } from '../../app/router'
import { cn } from '../../lib/cn'

/** Sub-menu tab Video: riwayat analisa & analisa baru. */
export function VideoNav({ active }: { active: 'history' | 'analysis' }) {
  const item = (key: 'history' | 'analysis', label: string) => (
    <a
      href={hrefFor(key)}
      aria-current={active === key ? 'page' : undefined}
      className={cn('-mb-px border-b-2 px-1 pb-2 text-sm', active === key ? 'border-volt font-medium text-ink' : 'border-transparent text-ink-3')}
    >
      {label}
    </a>
  )
  return (
    <nav aria-label="Menu video" className="flex gap-5 border-b border-line" data-video-nav>
      {item('history', 'Riwayat analisa')}
      {item('analysis', 'Analisa baru')}
    </nav>
  )
}
