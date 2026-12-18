import { createContext, useState, type ReactNode } from 'react'
import { localDate } from '../../modules/activities'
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
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(() => loadHome(today), [today])
  return <HomeDataContext.Provider value={{ q, today }}>{children}</HomeDataContext.Provider>
}
