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

// ---------- 10N: kemampuan codec HP (H.264, HEVC 8-bit, HEVC 10-bit) ----------

export type Cap = 'yes' | 'no' | 'unknown'
export interface CodecCaps {
  h264: Cap
  hevc8: Cap
  hevc10: Cap
}

/** Codec string wakil: H.264 High L4.0, HEVC Main L4.0, HEVC Main10 L4.0 (1080p). */
export const CAP_CODECS = { h264: 'avc1.640028', hevc8: 'hvc1.1.6.L120.90', hevc10: 'hvc1.2.4.L120.90' } as const

/**
 * Gabungkan jawaban API: WebCodecs / MediaCapabilities "ya" → yes; semua yang menjawab "tidak" → no;
 * hanya canPlayType: '' → no, selain itu unknown (canPlayType sering terlalu optimis).
 */
export function decideCap(a: { canPlay: string | null; mediaCap: boolean | null; webCodecs: boolean | null }): Cap {
  if (a.webCodecs === true || a.mediaCap === true) return 'yes'
  if (a.webCodecs === false || a.mediaCap === false) return a.canPlay === 'probably' ? 'unknown' : 'no'
  if (a.canPlay === '') return 'no'
  return 'unknown'
}

async function probeCodec(codec: string): Promise<Cap> {
  let canPlay: string | null = null
  let mediaCap: boolean | null = null
  let webCodecs: boolean | null = null
  try {
    canPlay = document.createElement('video').canPlayType(`video/mp4; codecs="${codec}"`)
  } catch {
    /* abaikan */
  }
  try {
    if (navigator.mediaCapabilities?.decodingInfo) {
      const r = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType: `video/mp4; codecs="${codec}"`, width: 1920, height: 1080, bitrate: 20_000_000, framerate: 30 } })
      mediaCap = r.supported
    }
  } catch {
    /* abaikan */
  }
  try {
    const VD = (globalThis as { VideoDecoder?: { isConfigSupported(c: { codec: string; codedWidth: number; codedHeight: number }): Promise<{ supported?: boolean }> } }).VideoDecoder
    if (VD) webCodecs = !!(await VD.isConfigSupported({ codec, codedWidth: 1920, codedHeight: 1080 })).supported
  } catch {
    /* abaikan */
  }
  return decideCap({ canPlay, mediaCap, webCodecs })
}

/** Tanya browser/HP: bisa dekode H.264, HEVC 8-bit, HEVC 10-bit? Hanya petunjuk — uji sebenarnya tetap memutar video. */
export async function probeCodecCaps(): Promise<CodecCaps> {
  const [h264, hevc8, hevc10] = await Promise.all([probeCodec(CAP_CODECS.h264), probeCodec(CAP_CODECS.hevc8), probeCodec(CAP_CODECS.hevc10)])
  return { h264, hevc8, hevc10 }
}

const MARK: Record<Cap, string> = { yes: '✓', no: '✗', unknown: '?' }
export function capsText(c: CodecCaps): string {
  return `H.264 ${MARK[c.h264]} · HEVC 8-bit ${MARK[c.hevc8]} · HEVC 10-bit ${MARK[c.hevc10]}`
}

/** 14X: satu baris ramah untuk layar pilih video; detail codec tetap lewat capsText. */
export function capsSummary(c: CodecCaps): string {
  const h = c.h264 === 'yes' ? 'HP ini bisa memutar H.264 ✓' : c.h264 === 'no' ? 'HP ini tidak bisa memutar H.264 ✗' : 'Dukungan H.264 belum pasti'
  const hevc = c.hevc8 === 'yes' ? 'HEVC ✓' : c.hevc8 === 'no' ? 'HEVC belum didukung' : 'HEVC belum pasti'
  return `${h} · ${hevc}`
}
