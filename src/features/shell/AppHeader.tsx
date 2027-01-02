import { lazySheet } from '../../components/ui/lazySheet'
import { useCallback, useEffect, useRef, useState } from 'react'
import { navigate, useRoute } from '../../app/router'
import { HomeHeader } from '../home/HomeTop'
import { useHomeData } from '../home/useHomeData'
import { useOnlineStatus } from '../../modules/pwa/useOnlineStatus'
import { setHomeView, useHomeView } from '../home/homeView'
import { ViewSwitch } from '../home/RingkasView'

const CheckinSheet = lazySheet(() => import('../checkin/CheckinSheet').then((m) => m.CheckinSheet), (p) => p.open)

/**
 * Header global (Phase 10D; 11A: besar hanya di Beranda, menu lain satu baris tipis): sapaan, total lari, tombol menu (kesiapan, insight, tampilan, muat ulang, setelan).
 * Menempel di atas saat scroll di semua menu. Data dari HomeDataProvider (dimuat sekali di shell),
 * jadi angka sama di semua menu dan tidak dihitung ulang saat pindah menu.
 */
/** Tinggi baris ringkas header setelah discroll (px). */
const COMPACT_H = 60
const dateLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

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
  // 11A: header besar (sapaan, total, tanggal) hanya di Beranda; menu lain cukup baris tipis 60 px
  const home = route.name === 'dashboard' && route.params[0] !== 'layout'
  // Paket D/E: pill Ringkas | Lengkap di menu header, hanya di Beranda utama (bukan atur/keluarga)
  const mainHome = home && !['edit', 'family'].includes(route.params[0] ?? '')
  const homeView = useHomeView()
  // 10J: header besar di atas → mengecil saat discroll. Header sticky dengan top negatif (−D): bagian atasnya ikut
  // bergulir sejauh D lalu menempel, sehingga yang tersisa hanya baris ringkas 60 px — tinggi elemen tidak pernah berubah
  // (tidak ada lompatan tata letak). Skrip hanya mengatur pudar/geser ikon sesuai progres p = scrollY / D.
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const root = document.documentElement
    let d = 0
    let shift = 0
    let frame = 0
    const paint = () => {
      frame = 0
      const p = d ? Math.min(1, Math.max(0, window.scrollY / d)) : 0
      const exp = el.querySelector<HTMLElement>('[data-header-expanded]')
      const cmp = el.querySelector<HTMLElement>('[data-header-compact]')
      const ico = el.querySelector<HTMLElement>('[data-header-icons]')
      if (exp) exp.style.opacity = String(Math.max(0, 1 - p * 1.4))
      if (cmp) cmp.style.opacity = String(Math.min(1, Math.max(0, (p - 0.55) / 0.45)))
      if (ico) ico.style.transform = p ? `translateY(${(p * shift).toFixed(1)}px)` : ''
      el.dataset.headerCollapsed = p >= 1 ? 'true' : 'false'
    }
    const measure = () => {
      const safe = parseFloat(getComputedStyle(el).paddingTop) || 0
      const body = el.querySelector<HTMLElement>('[data-header-body]')
      const h = el.getBoundingClientRect().height
      // jarak gulir sampai ringkas: tinggi isi − baris ringkas (60 px); 0 = tidak ada bentuk besar (mis. saat memuat)
      d = body ? Math.max(0, Math.round(h - safe - COMPACT_H)) : 0
      // ikon: dari posisi asalnya (header besar 17 px, header tipis 8 px) ke tengah baris ringkas.
      // 0.11.35: dulu selalu 17 → di header tipis tombol naik 9 px dan badge-nya terpotong
      const iconTop = el.querySelector<HTMLElement>('[data-header-icons]')?.offsetTop ?? 17
      shift = body ? body.offsetHeight - COMPACT_H + (COMPACT_H - 44) / 2 - iconTop : 0
      el.style.top = d ? `-${d}px` : ''
      el.dataset.collapse = String(d)
      root.style.setProperty('--app-header-h', `${Math.round(h - d)}px`)
      paint()
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(paint)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    // isi header bisa berganti (memuat → header besar) tanpa perubahan tinggi; ukur ulang saat struktur berubah
    const mo = new MutationObserver(measure)
    mo.observe(el, { childList: true, subtree: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <header ref={ref} className="hdr-glow pt-safe sticky top-0 z-30 -mx-3 border-b border-line/60 px-3 backdrop-blur-md" data-app-header>
      {d ? (
        <HomeHeader
          greeting={d.greeting}
          initials={d.initials}
          dateLabel={dateLabel(today)}
          totals={d.totals}
          online={online}
          checkedIn={!!d.checkinToday}
          readiness={d.readiness}
          insights={d.home.insights}
          hasRuns={d.hasRuns}
          onCheckin={() => setSheet(true)}
          h1={home}
          compact={!home}
          viewSwitch={mainHome ? <ViewSwitch value={homeView} onChange={setHomeView} name="Beranda" /> : null}
        />
      ) : (
        <div className={`flex ${home ? 'min-h-[92px]' : 'h-[60px]'} items-center gap-2 py-3`} aria-busy="true" aria-label="Memuat header">
          <div className="flex-1 space-y-1.5">
            <div className="h-4 w-32 animate-pulse rounded bg-surface-2" />
            <div className="h-3 w-44 animate-pulse rounded bg-surface-2" />
          </div>
          <div className="size-11 animate-pulse rounded-full bg-surface-2" />
        </div>
      )}
      {d && <CheckinSheet open={open} date={today} existing={d.checkinToday} onClose={close} />}
    </header>
  )
}
