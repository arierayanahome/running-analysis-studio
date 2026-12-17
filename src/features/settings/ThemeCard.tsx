import { Monitor, Moon, Palette, Sun } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { setPref, THEME_LABEL, useThemePref, type ThemePref } from '../../modules/theme'

const OPTS: { v: ThemePref; icon: typeof Moon }[] = [
  { v: 'dark', icon: Moon },
  { v: 'light', icon: Sun },
  { v: 'system', icon: Monitor },
]

/** Setelan › Tampilan: Gelap · Terang · Ikuti sistem (per perangkat, tidak ikut cadangan). */
export function ThemeCard() {
  const { pref, theme } = useThemePref()
  return (
    <Card title="Tampilan" icon={<Palette size={14} aria-hidden />}>
      <div role="radiogroup" aria-label="Tema" className="grid grid-cols-3 gap-1.5" data-theme-picker>
        {OPTS.map(({ v, icon: Icon }) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={pref === v}
            onClick={() => setPref(v)}
            data-theme-option={v}
            className={cn('flex h-14 flex-col items-center justify-center gap-1 rounded-xl border text-xs font-medium', pref === v ? 'border-volt bg-volt/10 text-ink' : 'border-line text-ink-2')}
          >
            <Icon size={16} aria-hidden />
            {THEME_LABEL[v]}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-ink-3" data-theme-active={theme}>
        {pref === 'system' ? `Mengikuti mode HP — sekarang ${theme === 'light' ? 'terang' : 'gelap'}. ` : ''}Setelan di HP ini saja, tidak ikut file cadangan.
      </p>
    </Card>
  )
}
