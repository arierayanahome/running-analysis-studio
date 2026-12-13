/**
 * Memuat video dari galeri secara SEMENTARA (spesifikasi §10):
 * - Video diputar dari object URL; file tidak disalin ke IndexedDB, tidak di-Base64.
 * - dispose() mencabut object URL. Panggil saat sesi ditutup/diganti.
 */
import { fileByteSource } from './mp4/byteSource'
import { Mp4ParseError, parseMp4, type Mp4Info } from './mp4/parseMp4'

export interface VideoFileMeta {
  name: string
  sizeBytes: number
  mimeType: string
  lastModified: number
}

export interface LoadedVideo {
  file: VideoFileMeta
  url: string
  info: Mp4Info | null
  /** Alasan metadata tidak terbaca (video mungkin tetap dapat diputar). */
  metadataNote: string | null
  dispose(): void
}

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|3gp)$/i
const ISO_BMFF = /\.(mp4|m4v|mov|3gp)$/i

export class VideoLoadError extends Error {}

export function isLikelyVideo(file: File): boolean {
  return file.type.startsWith('video/') || VIDEO_EXT.test(file.name)
}

export async function loadVideoFile(file: File): Promise<LoadedVideo> {
  if (!isLikelyVideo(file)) {
    throw new VideoLoadError(`"${file.name}" bukan file video. Pilih video MP4 dari galeri.`)
  }
  let info: Mp4Info | null = null
  let metadataNote: string | null = null
  if (ISO_BMFF.test(file.name) || /mp4|quicktime|3gpp/.test(file.type)) {
    try {
      info = await parseMp4(fileByteSource(file))
      if (!info.video) metadataNote = 'Track video tidak ditemukan di metadata.'
    } catch (e) {
      metadataNote = e instanceof Mp4ParseError ? e.message : 'Metadata tidak dapat dibaca.'
    }
  } else {
    metadataNote = 'Metadata detail hanya dibaca untuk MP4/MOV. FPS & codec ditandai tidak diketahui.'
  }

  let url: string | null = URL.createObjectURL(file)
  return {
    file: { name: file.name, sizeBytes: file.size, mimeType: file.type || 'tidak diketahui', lastModified: file.lastModified },
    url,
    info,
    metadataNote,
    dispose() {
      if (url) URL.revokeObjectURL(url)
      url = null
    },
  }
}

/** Terjemahkan MediaError menjadi pesan yang jelas, memakai info codec bila ada. */
export function describeMediaError(code: number | undefined, info: Mp4Info | null): string {
  const v = info?.video
  if (code === 3 || code === 4) {
    if (v?.codecFamily === 'hevc') {
      return `Browser/HP ini tidak dapat memutar video HEVC (H.265)${v.bitDepth && v.bitDepth > 8 ? ` ${v.bitDepth}-bit` : ''}. ` +
        'Ubah pengaturan kamera DJI ke H.264 (dan profil warna standar 8-bit), lalu rekam ulang.'
    }
    if (code === 3 && v?.codecFamily === 'h264') {
      return 'HP gagal mendekode video ini. Formatnya (H.264) didukung, jadi kemungkinan decoder HP sedang sibuk ' +
        'atau kehabisan memori. Tutup aplikasi lain lalu tekan "Coba putar lagi".'
    }
    return 'Format atau codec video ini tidak didukung browser. Gunakan MP4 H.264.'
  }
  if (code === 2) return 'Video gagal dibaca dari penyimpanan. Coba pilih ulang file dari galeri.'
  if (code === 1) return 'Pemuatan video dibatalkan.'
  return 'Video tidak dapat dimuat.'
}
