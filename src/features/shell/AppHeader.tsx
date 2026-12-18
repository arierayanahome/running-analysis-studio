import { useCallback, useEffect, useRef, useState } from 'react'
import { navigate, useRoute } from '../../app/router'
import { CheckinSheet } from '../checkin/CheckinSheet'
import { HomeHeader } from '../home/HomeTop'
import { useHomeData } from '../home/useHomeData'
import { useOnlineStatus } from '../../modules/pwa/useOnlineStatus'

/**
 * Header global (Phase 10D): sapaan, total lari, ikon kesiapan, insight, setelan.
 * Menempel di atas saat scroll di semua menu. Data dari HomeDataProvider (dimuat sekali di shell),
 * jadi angka sama di semua menu dan tidak dihitung ulang saat pindah menu.
 */
export function AppHeader() {
  const route = useRoute()
  // Header tidak di-unmount saat pindah menu; key per rute menutup popup/form yang masih terbuka.
  return <HeaderBody key={[route.name, ...route.params].join('/')} />
}

function HeaderBody() {
  const { q, today } = useHomeData()
  const online = useOnlineStatus()
  const route = useRoute()
  const [sheet, setSheet] = useState(false)
  // #dashboard/checkin (pengingat, kartu pemulihan) membuka form check-in
  const open = sheet || (route.name === 'dashboard' && route.params[0] === 'checkin')
  const close = useCallback(() => {
    setSheet(false)
    if (window.location.hash.startsWith('#dashboard/checkin')) navigate('dashboard')
  }, [])
  const d = q.status === 'ready' ? q.data : null
  // Tinggi header (termasuk safe-area) → --app-header-h, dipakai scroll-padding agar kartu mendarat di bawah header
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const root = document.documentElement
    const set = () => root.style.setProperty('--app-header-h', `${Math.round(el.getBoundingClientRect().height)}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <header ref={ref} className="pt-safe sticky top-0 z-30 -mx-3 border-b border-line/60 bg-bg/85 px-3 backdrop-blur-md" data-app-header>
      {d ? (
        <HomeHeader
          greeting={d.greeting}
          totals={d.totals}
          online={online}
          checkedIn={!!d.checkinToday}
          readiness={d.readiness}
          insights={d.home.insights}
          hasRuns={d.hasRuns}
          onCheckin={() => setSheet(true)}
          h1={route.name === 'dashboard' && route.params[0] !== 'layout'}
        />
      ) : (
        <div className="flex min-h-[72px] items-center gap-2 py-3" aria-busy="true" aria-label="Memuat header">
          <div className="flex-1 space-y-1.5">
            <div className="h-4 w-32 animate-pulse rounded bg-surface-2" />
            <div className="h-3 w-44 animate-pulse rounded bg-surface-2" />
          </div>
          <div className="size-11 animate-pulse rounded-xl bg-surface-2" />
          <div className="size-11 animate-pulse rounded-xl bg-surface-2" />
          <div className="size-11 animate-pulse rounded-xl bg-surface-2" />
        </div>
      )}
      {d && <CheckinSheet open={open} date={today} existing={d.checkinToday} onClose={close} />}
    </header>
  )
}
