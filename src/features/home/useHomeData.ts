import { useContext } from 'react'
import { HomeDataContext, type HomeDataValue } from './HomeDataContext'

export function useHomeData(): HomeDataValue {
  const v = useContext(HomeDataContext)
  if (!v) throw new Error('useHomeData di luar HomeDataProvider')
  return v
}
