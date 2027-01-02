/** 0.11.48: tanda istirahat selesai — bunyi (iPhone tidak bisa getar) + layar tetap menyala selama sesi strength. */
import { useEffect } from 'react'

const KEY = 'rt40-rest-sound'
let ctx: AudioContext | null = null

export function readRestSound(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}
export function saveRestSound(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    /* penyimpanan diblokir: berlaku untuk sesi ini saja */
  }
}

/** Dipanggil di dalam ketukan (centang set): browser HP hanya mengizinkan suara yang disiapkan lewat ketukan. */
export function armRestSound() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    ctx ??= new AC()
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  } catch {
    ctx = null
  }
}

/** Dua nada pendek + getar (bila HP mendukung). */
export function restDone(sound: boolean) {
  navigator.vibrate?.([200, 100, 200])
  if (!sound || !ctx || ctx.state !== 'running') return
  const t0 = ctx.currentTime + 0.02
  ;[880, 1175].forEach((hz, i) => {
    const osc = ctx!.createOscillator()
    const gain = ctx!.createGain()
    const at = t0 + i * 0.22
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.5, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2)
    osc.connect(gain).connect(ctx!.destination)
    osc.start(at)
    osc.stop(at + 0.21)
  })
}

/** Layar tidak mati selama komponen tampil; diminta ulang saat kembali ke aplikasi. Tanpa dukungan browser = tidak ada efek. */
export function useKeepAwake() {
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    if (!nav.wakeLock) return
    let alive = true
    let lock: { release: () => Promise<void> } | null = null
    const drop = () => {
      void lock?.release().catch(() => {})
      lock = null
    }
    const ask = async () => {
      if (!alive || document.visibilityState !== 'visible') return
      try {
        const l = await nav.wakeLock!.request('screen')
        drop()
        lock = l
        if (!alive) drop()
      } catch {
        /* mode hemat baterai dll. */
      }
    }
    const onVisible = () => void ask()
    void ask()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onVisible)
      drop()
    }
  }, [])
}
