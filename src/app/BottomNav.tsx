import { BookOpen, ChevronRight, Dumbbell, Feather, FileUp, Footprints, HeartPulse, House, MessageCircle, Metronome, Plus, Stethoscope, Video, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { BottomSheet } from '../components/ui/BottomSheet'
import { useCoach } from '../features/coach/store'
import { cn } from '../lib/cn'
import { hrefFor, navigate, type RouteName } from './router'

interface NavItem {
  route: RouteName
  label: string
  icon: LucideIcon
  /** rute lain yang membuat tab ini aktif */
  also?: RouteName[]
}

const LEFT: NavItem[] = [
  { route: 'dashboard', label: 'Beranda', icon: House, also: ['settings', 'coach', 'health'] },
  { route: 'runs', label: 'Lari', icon: Footprints },
]
const RIGHT: NavItem[] = [
  { route: 'training', label: 'Latihan', icon: Dumbbell },
  { route: 'history', label: 'Video', icon: Video, also: ['analysis'] },
]

const ACTIONS: { label: string; hint: string; icon: LucideIcon; go: () => void }[] = [
  { label: 'Import lari', hint: 'GPX Zepp atau arsip Strava', icon: FileUp, go: () => navigate('runs', 'import') },
  { label: 'Check-in pagi', hint: 'Angka Zepp, rasa badan, nyeri', icon: HeartPulse, go: () => navigate('dashboard', 'checkin') },
  { label: 'Catat badminton', hint: 'Titik biru di kalender', icon: Feather, go: () => navigate('dashboard', 'badminton') },
  { label: 'Catat strength', hint: 'Mulai sesi latihan beban', icon: Dumbbell, go: () => navigate('training', 'strength') },
  { label: 'Tulis jurnal', hint: 'Catatan latihan, rasa badan', icon: BookOpen, go: () => navigate('training', 'journal') },
  { label: 'Metronom', hint: 'Ketukan cadence ke headphone', icon: Metronome, go: () => navigate('training', 'metronome') },
  { label: 'Analisa video', hint: 'Teknik lari dari video', icon: Video, go: () => navigate('analysis') },
  { label: 'Kesehatan', hint: 'Checkup, PAR-Q+, riwayat cedera', icon: Stethoscope, go: () => navigate('health') },
]
/** Muncul hanya bila Tanya AI sudah aktif (Setelan › Tanya AI). */
const COACH_ACTION = { label: 'Tanya AI', hint: 'Ngobrol soal data latihan (butuh internet)', icon: MessageCircle, go: () => navigate('coach') }

/** Navigasi bawah: 4 tab + tombol aksi cepat di tengah. Area sentuh ≥ 48px. */
export function BottomNav({ active, routeKey }: { active: RouteName; routeKey: string }) {
  // menu tertutup otomatis bila rute berubah (mis. tombol kembali Android)
  const [openOn, setOpenOn] = useState<string | null>(null)
  const { ready: coachReady } = useCoach()
  const actions = coachReady ? [COACH_ACTION, ...ACTIONS] : ACTIONS
  const open = openOn === routeKey
  const setOpen = (v: boolean) => setOpenOn(v ? routeKey : null)
  const tab = ({ route, label, icon: Icon, also }: NavItem) => {
    const isActive = route === active || !!also?.includes(active)
    return (
      <li key={route}>
        <a
          href={hrefFor(route)}
          aria-current={isActive ? 'page' : undefined}
          className={cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors', isActive ? 'text-ink' : 'text-ink-3 hover:text-ink-2')}
        >
          <span className="relative grid h-9 place-items-center">
            <Icon size={22} strokeWidth={isActive ? 2.25 : 1.75} />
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
              <span className="grid size-10 place-items-center rounded-full bg-volt text-volt-ink">
                <Plus size={22} strokeWidth={2.5} />
              </span>
            </button>
          </li>
          {RIGHT.map(tab)}
        </ul>
      </nav>
      <BottomSheet open={open} title="Aksi cepat" onClose={() => setOpen(false)}>
        <ul className="-mx-1 divide-y divide-line">
          {actions.map(({ label, hint, icon: Icon, go }) => (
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
