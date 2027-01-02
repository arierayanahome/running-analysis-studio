import { createContext, useEffect, type ReactNode } from 'react'
import { preloadSheets } from '../../components/ui/lazySheet'
import { useToday } from '../../lib/today'
import { useLiveQuery } from '../../modules/storage'
import type { LiveQueryState } from '../../modules/storage/useLiveQuery'
import { loadHome, type HomeData } from './homeData'

export interface HomeDataValue {
  q: LiveQueryState<HomeData>
  today: string
}
export const HomeDataContext = createContext<HomeDataValue | null>(null)

/** Data Beranda dimuat sekali untuk header global & Beranda (10D). */
export function HomeDataProvider({ children }: { children: ReactNode }) {
  const today = useToday()
  const q = useLiveQuery(() => loadHome(today), [today])
  // 0.11.60: setelah layar pertama terisi, ambil kode lembar yang belum dibuka supaya langsung muncul saat diketuk
  const loading = q.status === 'loading'
  useEffect(() => {
    if (loading) return
    const t = setTimeout(() => void preloadSheets(), 200)
    return () => clearTimeout(t)
  }, [loading])
  return <HomeDataContext.Provider value={{ q, today }}>{children}</HomeDataContext.Provider>
}
