import type { Mp4Info } from './mp4/parseMp4'

export interface DecodeSupport {
  /** Hasil canPlayType: 'probably' | 'maybe' | '' ; null bila tidak dapat ditanyakan. */
  canPlay: 'probably' | 'maybe' | 'no' | 'unknown'
  /** MediaCapabilities: dekode lancar & hemat daya (hardware). null = tidak diketahui. */
  smooth: boolean | null
  powerEfficient: boolean | null
}

/** Tanya browser apakah codec file dapat didekode. Hasilnya petunjuk; uji sebenarnya adalah memutar video. */
export async function checkDecodeSupport(info: Mp4Info | null, mime = 'video/mp4'): Promise<DecodeSupport> {
  const v = info?.video
  if (!v?.codecString) return { canPlay: 'unknown', smooth: null, powerEfficient: null }
  const contentType = `${mime}; codecs="${v.codecString}"`
  const answer = document.createElement('video').canPlayType(contentType)
  const canPlay = answer === 'probably' || answer === 'maybe' ? answer : 'no'
  let smooth: boolean | null = null
  let powerEfficient: boolean | null = null
  try {
    if (navigator.mediaCapabilities?.decodingInfo) {
      const r = await navigator.mediaCapabilities.decodingInfo({
        type: 'file',
        video: {
          contentType,
          width: v.codedWidth,
          height: v.codedHeight,
          bitrate: 20_000_000,
          framerate: v.timing?.nominalFps ?? 30,
        },
      })
      smooth = r.supported ? r.smooth : false
      powerEfficient = r.supported ? r.powerEfficient : false
    }
  } catch {
    /* tidak tersedia: biarkan null */
  }
  return { canPlay, smooth, powerEfficient }
}
