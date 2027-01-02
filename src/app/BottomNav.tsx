import { CalendarCheck, CalendarDays, ChevronRight, Dumbbell, Flag, FileUp, Footprints, HeartPulse, House, Plus, Video, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { BottomSheet } from '../components/ui/BottomSheet'
import { cn } from '../lib/cn'
import { hrefFor, navigate, type RouteName } from './router'
import { openHomeTab } from '../features/home/homeView'
import { healthOrigin } from '../features/health/origin'

interface NavItem {
  route: RouteName
  label: string
  icon: LucideIcon
  /** rute lain yang membuat tab ini aktif */
  also?: RouteName[]
}

const LEFT: NavItem[] = [
  { route: 'dashboard', label: 'Beranda', icon: House, also: ['settings', 'coach'] },
  { route: 'runs', label: 'Lari', icon: Footprints },
]
const RIGHT: NavItem[] = [
  { route: 'training', label: 'Latihan', icon: CalendarCheck, also: ['health'] },
  { route: 'history', label: 'Video', icon: Video, also: ['analysis'] },
]

/**
 * 11A: menu ＋ dipangkas ke 5 aksi yang paling sering. Jurnal & Metronom ada di tab Latihan, Kesehatan & Tanya AI
 * di Setelan (dan kartu masing-masing) — tidak perlu digandakan di sini.
 */
const ACTIONS: { label: string; hint: string; icon: LucideIcon; go: () => void }[] = [
  { label: 'Import lari', hint: 'GPX Zepp atau arsip Strava', icon: FileUp, go: () => navigate('runs', 'import') },
  { label: 'Check-in pagi', hint: 'Angka Zepp, rasa badan, nyeri', icon: HeartPulse, go: () => navigate('dashboard', 'checkin') },
  { label: 'Jadwal latihan', hint: 'Lihat & ubah sesi minggu ini', icon: CalendarDays, go: () => navigate('training', 'plan') },
  { label: 'Jadwal lomba', hint: 'Catat lomba yang mau diikuti', icon: Flag, go: () => navigate('training', 'plan', 'races') },
  { label: 'Catat strength', hint: 'Mulai sesi latihan beban', icon: Dumbbell, go: () => navigate('training', 'strength') },
]

/** Navigasi bawah: 4 tab + tombol aksi cepat di tengah. Area sentuh ≥ 48px. */
export function BottomNav({ active, routeKey }: { active: RouteName; routeKey: string }) {
  // menu tertutup otomatis bila rute berubah (mis. tombol kembali Android)
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === routeKey
  const setOpen = (v: boolean) => setOpenOn(v ? routeKey : null)
  const tab = ({ route, label, icon: Icon, also }: NavItem) => {
    // 14Z: Kesehatan dibuka dari Setelan → Beranda yang menyala (Setelan ada di bawah Beranda)
    const eff: RouteName = active === 'health' && healthOrigin() === 'settings' ? 'settings' : active
    const isActive = route === eff || !!also?.includes(eff)
    return (
      <li key={route}>
        <a
          href={hrefFor(route)}
          onClick={route === 'dashboard' ? () => openHomeTab(active === 'dashboard') : undefined}
          aria-current={isActive ? 'page' : undefined}
          className={cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors', isActive ? 'text-volt' : 'text-ink-3 hover:text-ink-2')}
        >
          <span className={cn('grid h-8 w-13 place-items-center rounded-full', isActive && 'bg-volt/15')}>
            <Icon size={22} strokeWidth={isActive ? 2.25 : 1.75} fill={isActive ? 'currentColor' : 'none'} fillOpacity={0.2} />
          </span>
          <span>{label}</span>
        </a>
      </li>
    )
  }
  return (
    <>
      <nav aria-label="Navigasi utama" className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur supports-[backdrop-filter]:bg-bg/80">
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {LEFT.map(tab)}
          <li>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-label="Aksi cepat"
              className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-volt/90"
              data-quick-actions
            >
              <span className="grid size-12 place-items-center rounded-full bg-volt text-volt-ink">
                <Plus size={26} strokeWidth={2.5} />
              </span>
            </button>
          </li>
          {RIGHT.map(tab)}
        </ul>
      </nav>
      <BottomSheet open={open} title="Aksi cepat" onClose={() => setOpen(false)}>
        <ul className="-mx-1 divide-y divide-line">
          {ACTIONS.map(({ label, hint, icon: Icon, go }) => (
            <li key={label}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  go()
                }}
                className="flex w-full items-center gap-3 px-1 py-3 text-left"
                data-quick-action={label}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-volt">
                  <Icon size={18} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">{label}</span>
                  <span className="block text-xs text-ink-3">{hint}</span>
                </span>
                <ChevronRight size={16} className="text-ink-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>
    </>
  )
}
