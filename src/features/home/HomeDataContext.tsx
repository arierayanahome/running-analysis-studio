import { createContext, type ReactNode } from 'react'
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
  return <HomeDataContext.Provider value={{ q, today }}>{children}</HomeDataContext.Provider>
}
