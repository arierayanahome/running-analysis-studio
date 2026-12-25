/** Lomba yang popup evaluasinya ditunda ("Nanti") selama sesi ini — dibagi dengan popup Cek lari baru. */
import { useSyncExternalStore } from 'react'

let later: ReadonlySet<string> = new Set()
const subs = new Set<() => void>()

export function setRaceLater(id: string): void {
  later = new Set([...later, id])
  subs.forEach((f) => f())
}

export const useRaceLater = (): ReadonlySet<string> =>
  useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => later,
  )
