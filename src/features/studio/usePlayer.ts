import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { stepTime } from '../../modules/video/frameClock'
import type { Segment } from './studioStore'

export const PLAYBACK_RATES = [1, 0.75, 0.5, 0.25] as const

/**
 * Kontrol playback. Waktu tampil diperbarui per frame yang benar-benar dipresentasikan
 * (requestVideoFrameCallback → metadata.mediaTime), fallback ke requestAnimationFrame.
 * Slow motion hanya memperlambat playback — tidak menambah data temporal.
 */
export function usePlayer(videoRef: RefObject<HTMLVideoElement | null>, fps: number | null, segment: Segment | null) {
  const [playing, setPlaying] = useState(false)
  const [rate, setRateState] = useState<number>(1)
  const [time, setTime] = useState(0)
  const [loopSegment, setLoopSegment] = useState(true)
  const seg = useRef(segment)
  const loop = useRef(loopSegment)
  useEffect(() => {
    seg.current = segment
    loop.current = loopSegment
  }, [segment, loopSegment])

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    let handle = 0
    let rafHandle = 0
    const hasRvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype

    const enforceSegment = (t: number) => {
      const s = seg.current
      if (s && !v.paused && t >= s.end - 0.001) {
        if (loop.current) v.currentTime = s.start
        else v.pause()
      }
    }
    const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
      setTime(meta.mediaTime)
      enforceSegment(meta.mediaTime)
      handle = v.requestVideoFrameCallback(onFrame)
    }
    const onRaf = () => {
      setTime(v.currentTime)
      enforceSegment(v.currentTime)
      rafHandle = requestAnimationFrame(onRaf)
    }
    const onPlay = () => {
      setPlaying(true)
      if (hasRvfc) handle = v.requestVideoFrameCallback(onFrame)
      else rafHandle = requestAnimationFrame(onRaf)
    }
    const onPause = () => {
      setPlaying(false)
      if (hasRvfc && handle) v.cancelVideoFrameCallback(handle)
      cancelAnimationFrame(rafHandle)
      setTime(v.currentTime)
    }
    const onSeeked = () => setTime(v.currentTime)

    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    v.addEventListener('ended', onPause)
    v.addEventListener('seeked', onSeeked)
    return () => {
      v.removeEventListener('play', onPlay)
      v.removeEventListener('pause', onPause)
      v.removeEventListener('ended', onPause)
      v.removeEventListener('seeked', onSeeked)
      if (hasRvfc && handle) v.cancelVideoFrameCallback(handle)
      cancelAnimationFrame(rafHandle)
    }
  }, [videoRef])

  const toggle = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      const s = seg.current
      if (s && (v.currentTime < s.start || v.currentTime >= s.end - 0.01)) v.currentTime = s.start
      void v.play().catch(() => setPlaying(false))
    } else v.pause()
  }, [videoRef])

  const seek = useCallback(
    (t: number) => {
      const v = videoRef.current
      if (!v) return
      v.currentTime = Math.min(Math.max(0, t), v.duration || t)
      setTime(v.currentTime)
    },
    [videoRef],
  )

  const step = useCallback(
    (delta: number) => {
      const v = videoRef.current
      if (!v || !fps) return
      v.pause()
      seek(stepTime(v.currentTime, delta, fps, v.duration))
    },
    [videoRef, fps, seek],
  )

  const setRate = useCallback(
    (r: number) => {
      setRateState(r)
      if (videoRef.current) videoRef.current.playbackRate = r
    },
    [videoRef],
  )

  return {
    playing,
    rate,
    time,
    loopSegment,
    setLoopSegment,
    toggle,
    seek,
    step,
    setRate,
  }
}
