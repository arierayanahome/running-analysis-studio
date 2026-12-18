/**
 * Pemutar metronom (Phase 9E). Satu instance untuk seluruh aplikasi: tetap berbunyi saat pindah tab.
 * - webaudio: AudioBufferSourceNode loop — bercampur dengan musik; berhenti otomatis dijadwalkan di jam audio.
 * - media: WAV loop di elemen <audio> — muncul di notifikasi/layar kunci (Media Session); di Android bisa menjeda musik.
 * Perilaku saat layar mati & bersama musik WAJIB dicoba di HP nyata; tidak diklaim di sini.
 */
import { useSyncExternalStore } from 'react'
import { METRO_KEY, parseMetro, renderLoop, toWav, type MetroSettings } from '../../modules/metronome'

export interface MetroState {
  running: boolean
  /** epoch ms mulai (untuk lama berjalan) */
  startedAt: number | null
  /** epoch ms berhenti otomatis */
  stopAt: number | null
  /** alasan berhenti terakhir */
  ended: 'manual' | 'auto' | null
  error: string | null
}

const MEDIA_MIN_SEC = 8
let state: MetroState = { running: false, startedAt: null, stopAt: null, ended: null, error: null }
const listeners = new Set<() => void>()
const set = (p: Partial<MetroState>) => {
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}

let ctx: AudioContext | null = null
let src: AudioBufferSourceNode | null = null
let gain: GainNode | null = null
let audio: HTMLAudioElement | null = null
let url: string | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let wake: { release: () => Promise<void> } | null = null
let current: MetroSettings | null = null

export function readMetro(): MetroSettings {
  try {
    return parseMetro(localStorage.getItem(METRO_KEY))
  } catch {
    return parseMetro(null)
  }
}
export function saveMetro(s: MetroSettings) {
  try {
    localStorage.setItem(METRO_KEY, JSON.stringify(s))
  } catch {
    /* penyimpanan penuh/diblokir: setelan hanya berlaku sesi ini */
  }
}

/** volume terasa lebih linear dengan kuadrat */
const vol = (v: number) => v * v

function teardown() {
  if (src) {
    src.onended = null
    try {
      src.stop()
    } catch {
      /* sudah berhenti */
    }
    src.disconnect()
    src = null
  }
  if (audio) {
    audio.ontimeupdate = null
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    audio = null
  }
  if (url) {
    URL.revokeObjectURL(url)
    url = null
  }
}

async function requestWake() {
  const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
  if (!current?.wakeLock || !nav.wakeLock || document.visibilityState !== 'visible') return
  try {
    wake = await nav.wakeLock.request('screen')
  } catch {
    wake = null
  }
}
function releaseWake() {
  void wake?.release().catch(() => {})
  wake = null
}

function checkDeadline() {
  if (state.running && state.stopAt !== null && Date.now() >= state.stopAt) stop('auto')
}
function armTimer() {
  if (timer) clearTimeout(timer)
  timer = null
  if (state.stopAt === null) return
  // timer bisa diperlambat di latar belakang; jam audio (webaudio) / timeupdate (media) jadi pengaman
  timer = setTimeout(checkDeadline, Math.max(0, state.stopAt - Date.now()) + 50)
}

function setSession(s: MetroSettings) {
  const ms = 'mediaSession' in navigator ? navigator.mediaSession : null
  if (!ms) return
  try {
    ms.metadata = new MediaMetadata({ title: `Metronom ${s.bpm} spm`, artist: 'Road To 40' })
    ms.setActionHandler('pause', () => stop('manual'))
    ms.setActionHandler('stop', () => stop('manual'))
    ms.setActionHandler('play', () => void start(readMetro()))
    ms.playbackState = 'playing'
  } catch {
    /* Media Session tidak lengkap di browser ini */
  }
}

async function play(s: MetroSettings) {
  teardown()
  if (s.engine === 'webaudio') {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    ctx ??= new AC()
    if (ctx.state !== 'running') await ctx.resume()
    const { data } = renderLoop(ctx.sampleRate, s)
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate)
    buf.copyToChannel(data, 0)
    gain ??= ctx.createGain()
    gain.connect(ctx.destination)
    gain.gain.value = vol(s.volume)
    const node = ctx.createBufferSource()
    node.buffer = buf
    node.loop = true
    node.connect(gain)
    node.start()
    if (state.stopAt !== null) node.stop(ctx.currentTime + Math.max(0, (state.stopAt - Date.now()) / 1000))
    node.onended = () => {
      if (src === node) stop(state.stopAt !== null && Date.now() >= state.stopAt - 1000 ? 'auto' : 'manual')
    }
    src = node
  } else {
    const sr = 44100
    const { data } = renderLoop(sr, s, MEDIA_MIN_SEC)
    url = URL.createObjectURL(new Blob([toWav(data, sr)], { type: 'audio/wav' }))
    const el = new Audio(url)
    el.loop = true
    el.volume = vol(s.volume)
    el.ontimeupdate = checkDeadline
    audio = el
    await el.play()
  }
  setSession(s)
}

export async function start(s: MetroSettings) {
  current = s
  const now = Date.now()
  set({ running: true, startedAt: now, stopAt: s.autoStopMin ? now + s.autoStopMin * 60_000 : null, ended: null, error: null })
  try {
    await play(s)
    armTimer()
    await requestWake()
  } catch (e) {
    teardown()
    set({ running: false, startedAt: null, stopAt: null, error: e instanceof Error ? `Suara gagal diputar: ${e.message}` : 'Suara gagal diputar.' })
  }
}

export function stop(reason: 'manual' | 'auto' = 'manual') {
  teardown()
  if (timer) clearTimeout(timer)
  timer = null
  releaseWake()
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.playbackState = 'none'
    } catch {
      /* abaikan */
    }
  }
  set({ running: false, startedAt: null, stopAt: null, ended: reason })
}

/** Setelan berubah. Saat berbunyi: volume langsung; tempo/suara/aksen/mode → potongan baru (ada jeda sesaat). */
export async function update(s: MetroSettings) {
  const prev = current
  current = s
  saveMetro(s)
  if (!state.running || !prev) return
  if (prev.autoStopMin !== s.autoStopMin) {
    set({ stopAt: s.autoStopMin ? (state.startedAt ?? Date.now()) + s.autoStopMin * 60_000 : null })
    armTimer()
  }
  if (prev.wakeLock !== s.wakeLock) {
    if (s.wakeLock) await requestWake()
    else releaseWake()
  }
  const rebuild = prev.bpm !== s.bpm || prev.accent !== s.accent || prev.sound !== s.sound || prev.engine !== s.engine || prev.autoStopMin !== s.autoStopMin
  if (rebuild) {
    try {
      await play(s)
    } catch (e) {
      stop('manual')
      set({ error: e instanceof Error ? `Suara gagal diputar: ${e.message}` : 'Suara gagal diputar.' })
    }
    return
  }
  if (gain) gain.gain.value = vol(s.volume)
  if (audio) audio.volume = vol(s.volume)
}

if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !state.running) return
    checkDeadline()
    if (!state.running) return
    if (ctx && ctx.state !== 'running' && current?.engine === 'webaudio') void ctx.resume()
    if (current?.wakeLock && !wake) void requestWake()
  })

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useMetroState = () => useSyncExternalStore(subscribe, () => state, () => state)
/** untuk tes e2e */
export const metroDebug = () => ({ engine: src ? 'webaudio' : audio ? 'media' : null, ctxState: ctx?.state ?? null, loop: src?.loop ?? audio?.loop ?? null, gain: gain?.gain.value ?? audio?.volume ?? null, bufferSec: src?.buffer?.duration ?? audio?.duration ?? null, wake: !!wake })
