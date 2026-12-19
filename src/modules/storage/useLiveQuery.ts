import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { useRefreshEpoch } from '../../lib/today'

export type LiveQueryState<T> =
  | { status: 'loading'; data: undefined; error: undefined }
  | { status: 'ready'; data: T; error: undefined }
  | { status: 'error'; data: undefined; error: Error }

/**
 * Hook kecil di atas `liveQuery` Dexie (menggantikan dependency dexie-react-hooks).
 * Komponen otomatis diperbarui saat data terkait di IndexedDB berubah.
 * 10P: juga dimuat ulang saat tombol refresh ditekan (`refreshAll` menaikkan epoch).
 */
export function useLiveQuery<T>(query: () => Promise<T>, deps: readonly unknown[]): LiveQueryState<T> {
  const [state, setState] = useState<LiveQueryState<T>>({
    status: 'loading',
    data: undefined,
    error: undefined,
  })

  const epoch = useRefreshEpoch()
  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: (data) => setState({ status: 'ready', data, error: undefined }),
      error: (err: unknown) =>
        setState({
          status: 'error',
          data: undefined,
          error: err instanceof Error ? err : new Error(String(err)),
        }),
    })
    return () => subscription.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, epoch])

  return state
}
