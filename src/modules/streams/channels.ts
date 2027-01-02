import type { ActivityStream } from '../storage/types'

type Kanal = 'hr' | 'cad' | 'ele'
const known = new WeakMap<object, Record<Kanal, boolean>>()
/** 0.11.60: dicatat saat salinan ringkas dibuat, supaya isinya tidak perlu diurai hanya untuk tahu kanalnya ada. */
export const setChannels = (s: object, c: Record<Kanal, boolean>) => void known.set(s, c)
/** Kanal punya minimal satu nilai. */
export function channelsOf(s: Pick<ActivityStream, Kanal>): Record<Kanal, boolean> {
  const c = known.get(s)
  if (c) return c
  const has = (xs: readonly (number | null)[] | null) => !!xs && xs.some((v) => v !== null)
  return { hr: has(s.hr), cad: has(s.cad), ele: has(s.ele) }
}
