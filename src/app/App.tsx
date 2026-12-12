import { lazy, Suspense, useEffect, type ComponentType, type LazyExoticComponent } from 'react'
import { UpdatePrompt } from '../modules/pwa/UpdatePrompt'
import { BottomNav } from './BottomNav'
import { useRoute, type RouteName } from './router'
import DashboardPage from '../pages/DashboardPage'

// Dashboard dimuat langsung (halaman awal); halaman lain di-lazy-load.
const PAGES: Record<RouteName, ComponentType | LazyExoticComponent<ComponentType>> = {
  dashboard: DashboardPage,
  analysis: lazy(() => import('../pages/NewAnalysisPage')),
  history: lazy(() => import('../pages/HistoryPage')),
  journal: lazy(() => import('../pages/JournalPage')),
  settings: lazy(() => import('../pages/SettingsPage')),
}

const TITLES: Record<RouteName, string> = {
  dashboard: 'Dashboard',
  analysis: 'Analisis Baru',
  history: 'Riwayat',
  journal: 'Jurnal',
  settings: 'Setelan',
}

export function App() {
  const route = useRoute()
  const Page = PAGES[route.name]

  useEffect(() => {
    document.title = `${TITLES[route.name]} · Road To 40`
    window.scrollTo(0, 0)
  }, [route.name])

  return (
    <div className="pt-safe min-h-dvh">
      <main className="mx-auto max-w-md px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
        <Suspense fallback={<PageFallback />}>
          <Page />
        </Suspense>
      </main>
      <UpdatePrompt />
      <BottomNav active={route.name} />
    </div>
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
