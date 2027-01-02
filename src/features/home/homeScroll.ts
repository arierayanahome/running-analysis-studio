import { parseHash } from '../../app/router'

/**
 * 0.11.57: tombol kembali ke Beranda Lengkap membuka posisi kartu terakhir. Posisi dicatat per entri riwayat browser
 * (penanda di `history.state`), jadi membuka Beranda lewat menu tetap mulai dari atas. Hanya di memori: muat ulang → atas.
 */
const KEY = 'rt40HomePos'
/** Lama posisi dijaga selagi isi kartu selesai dimuat (tinggi kartu di atasnya bisa berubah). */
const HOLD_MS = 700
/** Kartu acuan = kartu terakhir yang atasnya sudah melewati garis ini (kira-kira bawah header). */
const LINE = 80

interface Pos {
  card: string
  /** jarak atas kartu dari atas layar */
  top: number
}
const saved = new Map<string, Pos | null>()
let restoring = false

const cards = () => [...document.querySelectorAll<HTMLElement>('[data-home-view="full"] [data-home-card]')]
const entryKey = (): string | null => {
  const k = (history.state as Record<string, unknown> | null)?.[KEY]
  return typeof k === 'string' ? k : null
}

function record() {
  if (restoring) return
  const r = parseHash(window.location.hash)
  if (r.name !== 'dashboard' || r.params.length) return
  const list = cards()
  if (!list.length) return
  let k = entryKey()
  if (!k) {
    k = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    history.replaceState({ ...(history.state as object | null), [KEY]: k }, '')
  }
  const el = window.scrollY > 0 ? (list.filter((c) => c.getBoundingClientRect().top <= LINE).at(-1) ?? list[0]!) : null
  saved.set(k, el && { card: el.dataset.homeCard!, top: el.getBoundingClientRect().top })
}

export function trackHomeScroll(): () => void {
  window.addEventListener('scroll', record, { passive: true })
  return () => window.removeEventListener('scroll', record)
}

/** Kembalikan posisi entri riwayat ini. false = tidak ada yang dikembalikan (pemanggil menggulir ke atas). */
export function restoreHomeScroll(): boolean {
  const k = entryKey()
  const pos = k && saved.get(k)
  const find = () => cards().find((c) => c.dataset.homeCard === (pos as Pos).card)
  if (!pos || !find()) return false
  restoring = true
  const until = performance.now() + HOLD_MS
  const stop = () => {
    restoring = false
    INPUT.forEach((e) => window.removeEventListener(e, stop))
  }
  const step = () => {
    const el = restoring && find()
    if (!el || performance.now() > until) return stop()
    const off = el.getBoundingClientRect().top - pos.top
    if (Math.abs(off) > 1) window.scrollBy(0, off)
    requestAnimationFrame(step)
  }
  // jari/roda/papan tombol pengguna selalu menang
  INPUT.forEach((e) => window.addEventListener(e, stop, { passive: true }))
  step()
  return true
}
const INPUT = ['touchstart', 'wheel', 'keydown', 'pointerdown', 'hashchange'] as const
