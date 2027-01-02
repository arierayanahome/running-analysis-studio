import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ComponentType, type LazyExoticComponent } from 'react'
import { UpdatePrompt } from '../modules/pwa/UpdatePrompt'
import { BottomNav } from './BottomNav'
import { useRoute, type RouteName } from './router'
import { restoreHomeScroll, trackHomeScroll } from '../features/home/homeScroll'
import { useSwipeNavigation } from './useSwipeNavigation'
import { useCardSnap } from './useCardSnap'
import DashboardPage from '../pages/DashboardPage'
import { AppHeader } from '../features/shell/AppHeader'
import { HomeDataProvider } from '../features/home/HomeDataContext'
import { useAutoRepace } from '../features/plan/useAutoRepace'
import { RaceReviewPrompt } from '../features/race/RaceReviewPrompt'
import { setHealthOrigin } from '../features/health/origin'
import { RunCheckPrompt } from '../features/runcheck/RunCheckPrompt'
import { ErrorBoundary } from '../components/ErrorBoundary'

// Dashboard dimuat langsung (halaman awal); halaman lain di-lazy-load.
const PAGES: Record<RouteName, ComponentType | LazyExoticComponent<ComponentType>> = {
  dashboard: DashboardPage,
  runs: lazy(() => import('../pages/RunsPage')),
  analysis: lazy(() => import('../pages/NewAnalysisPage')),
  history: lazy(() => import('../pages/HistoryPage')),
  training: lazy(() => import('../pages/TrainingPage')),
  settings: lazy(() => import('../pages/SettingsPage')),
  coach: lazy(() => import('../pages/CoachPage')),
  health: lazy(() => import('../pages/HealthPage')),
}

// Muat ulang selalu mulai dari atas (bukan posisi lama yang lalu ditarik snap ke kartu acak)
if (typeof history !== 'undefined' && 'scrollRestoration' in history) history.scrollRestoration = 'manual'

/** Halaman ringkasan berisi kartu: scroll berhenti pas di batas kartu (10E). */
const SNAP_ROUTES: RouteName[] = ['dashboard', 'runs', 'training']

const TITLES: Record<RouteName, string> = {
  dashboard: 'Beranda',
  runs: 'Lari',
  analysis: 'Analisa video',
  history: 'Riwayat video',
  training: 'Latihan',
  settings: 'Setelan',
  coach: 'Tanya AI',
  health: 'Kesehatan',
}

export function App() {
  const route = useRoute()
  const Page = PAGES[route.name]
  const routeKey = [route.name, ...route.params].join('/')
  // Arah animasi masuk halaman setelah geser: 1 = dari kanan, -1 = dari kiri.
  const [enterFrom, setEnterFrom] = useState<-1 | 0 | 1>(0)
  const swipeRef = useSwipeNavigation<HTMLDivElement>(route.name, setEnterFrom)

  useEffect(() => {
    document.title = `${TITLES[route.name]} · Run Studio`
  }, [route.name])

  // 0.11.57: kembali ke Beranda Lengkap → posisi kartu terakhir; selain itu dari atas. Layout effect: tanpa kedip
  useLayoutEffect(() => {
    if (routeKey !== 'dashboard' || !restoreHomeScroll()) window.scrollTo(0, 0)
  }, [routeKey])
  useEffect(() => trackHomeScroll(), [])

  // 14Z: asal Kesehatan hanya berlaku selama berada di Setelan/Kesehatan; rute lain → kembali ke bawaan (Latihan)
  useEffect(() => {
    if (route.name !== 'health' && route.name !== 'settings') setHealthOrigin('training')
  }, [route.name])

  // 10E: scroll berhenti pas di batas kartu, hanya di halaman ringkasan (tanpa sub-rute/form)
  useCardSnap(route.params.length === 0 && SNAP_ROUTES.includes(route.name))
  // Paket I: pace Jadwal mengikuti lari acuan terbaru
  useAutoRepace()

  return (
    <HomeDataProvider>
    <div ref={swipeRef} className="min-h-dvh overflow-x-clip">
      <main className="mx-auto max-w-md px-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
        {/* Header global (10D): menempel di atas, sama di semua menu */}
        <AppHeader />
        <div
          key={route.name}
          className={enterFrom === 1 ? 'enter-from-right' : enterFrom === -1 ? 'enter-from-left' : undefined}
          onAnimationEnd={() => setEnterFrom(0)}
        >
          <ErrorBoundary variant="page" resetKey={routeKey}>
            <Suspense fallback={<PageFallback />}>
              <Page />
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>
      <UpdatePrompt />
      <BottomNav active={route.name} routeKey={routeKey} />
      <RaceReviewPrompt />
      <RunCheckPrompt />
    </div>
    </HomeDataProvider>
  )
}

function PageFallback() {
  return (
    <div className="space-y-3 pt-6" aria-busy="true" aria-label="Memuat">
      <div className="h-7 w-40 animate-pulse rounded-lg bg-surface-2" />
      <div className="h-28 animate-pulse rounded-2xl bg-surface" />
      <div className="h-28 animate-pulse rounded-2xl bg-surface" />
    </div>
  )
}
