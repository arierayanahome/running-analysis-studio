import { Dumbbell, History, LayoutDashboard, Plus, Settings } from 'lucide-react'
import type { ComponentType } from 'react'
import { cn } from '../lib/cn'
import { hrefFor, type RouteName } from './router'

interface NavItem {
  route: RouteName
  label: string
  icon: ComponentType<{ size?: number; strokeWidth?: number }>
  primary?: boolean
}

const ITEMS: NavItem[] = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: 'analysis', label: 'Analisis', icon: Plus, primary: true },
  { route: 'history', label: 'Riwayat', icon: History },
  { route: 'training', label: 'Latihan', icon: Dumbbell },
  { route: 'settings', label: 'Setelan', icon: Settings },
]

/** Navigasi bawah: area sentuh ≥ 48px, mudah dijangkau satu tangan. */
export function BottomNav({ active }: { active: RouteName }) {
  return (
    <nav
      aria-label="Navigasi utama"
      className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur supports-[backdrop-filter]:bg-bg/80"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {ITEMS.map(({ route, label, icon: Icon, primary }) => {
          const isActive = route === active
          return (
            <li key={route}>
              <a
                href={hrefFor(route)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                  isActive ? 'text-ink' : 'text-ink-3 hover:text-ink-2',
                )}
              >
                {primary ? (
                  <span
                    className={cn(
                      'grid size-9 place-items-center rounded-full transition-colors',
                      isActive ? 'bg-volt text-volt-ink' : 'bg-volt/15 text-volt',
                    )}
                  >
                    <Icon size={20} strokeWidth={2.5} />
                  </span>
                ) : (
                  <span className="relative grid h-9 place-items-center">
                    <Icon size={22} strokeWidth={isActive ? 2.25 : 1.75} />
                  </span>
                )}
                <span className={cn(primary && !isActive && 'text-volt/90')}>{label}</span>
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
