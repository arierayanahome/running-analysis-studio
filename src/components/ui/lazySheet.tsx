import { lazy, Suspense, useState, type ComponentType } from 'react'

/**
 * 0.11.60: lembar/halaman yang jarang dibuka tidak ikut dimuat saat aplikasi dibuka. Kodenya diambil sesudah layar
 * pertama selesai (preloadSheets) atau saat pertama dibuka, lalu tetap terpasang seperti biasa.
 */
const loaders: (() => Promise<unknown>)[] = []

export function lazySheet<P extends object>(load: () => Promise<ComponentType<P>>, isOpen: (p: P) => boolean = () => true): (p: P) => React.ReactNode {
  let mod: Promise<{ default: ComponentType<P> }> | null = null
  let ready: ComponentType<P> | null = null
  const get = () =>
    (mod ??= load().then(
      (c) => ({ default: (ready = c) }),
      (e: unknown) => {
        mod = null // gagal diambil (mis. jaringan): coba lagi lain kali
        throw e
      },
    ))
  loaders.push(get)
  const Lazy = lazy(get) as unknown as ComponentType<P>
  return function LazySheet(props: P) {
    const open = isOpen(props)
    const [used, setUsed] = useState(open)
    // kode sudah ada → dipasang langsung (tanpa jeda Suspense); pilihan ini tetap selama komponen hidup, supaya isinya tidak dipasang ulang
    const [Direct, setDirect] = useState<ComponentType<P> | null>(() => (open ? ready : null))
    if (open && !used) {
      setUsed(true)
      if (ready) setDirect(() => ready)
    }
    if (Direct) return <Direct {...props} />
    return used || open ? (
      <Suspense fallback={null}>
        <Lazy {...props} />
      </Suspense>
    ) : null
  }
}

/** Ambil semua lembar satu per satu di belakang layar. */
export async function preloadSheets(): Promise<void> {
  for (const get of loaders.splice(0)) {
    await get().catch(() => {})
    await new Promise((r) => setTimeout(r, 0))
  }
}
