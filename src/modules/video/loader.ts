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
  /** true bila video diputar dari salinan di memori (bukan langsung dari file galeri). */
  inMemory: boolean
  /** Salinan di memori bisa dibuat (ukuran file di bawah batas aman). */
  canCopyToMemory: boolean
  /**
   * Fallback Android: salin isi file ke Blob di memori (tetap sementara, tidak
   * disimpan ke IndexedDB) lalu ganti object URL. Beberapa file dari pemilih
   * foto Android gagal dibaca ulang oleh pemutar saat diputar langsung.
   */
  copyToMemory(): Promise<LoadedVideo>
  dispose(): void
}

/** Batas salinan memori: di atas ini risiko kehabisan memori tab di HP. */
export const MEMORY_COPY_LIMIT_BYTES = 300 * 1024 * 1024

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

  // Android: file dari pemilih galeri kadang gagal dibaca ULANG oleh pemutar ("Format error").
  // Untuk file ≤ batas memori, salin sekali di awal; pemutar, Quality Check dan analisis AI
  // lalu membaca salinan ini (tetap sementara: hanya di memori, dicabut saat sesi ditutup).
  let source: Blob = file
  let startsInMemory = false
  if (file.size <= MEMORY_COPY_LIMIT_BYTES) {
    try {
      source = new Blob([await file.arrayBuffer()], { type: file.type || 'video/mp4' })
      startsInMemory = true
    } catch {
      throw new VideoLoadError(
        'Video tidak dapat dibaca dari galeri. Bila video tersimpan di cloud (mis. Google Photos), unduh dulu ke HP lalu pilih ulang.',
      )
    }
  }
  let url: string | null = URL.createObjectURL(source)
  const meta = { name: file.name, sizeBytes: file.size, mimeType: file.type || 'tidak diketahui', lastModified: file.lastModified }
  const canCopyToMemory = file.size <= MEMORY_COPY_LIMIT_BYTES
  const dispose = () => {
    if (url) URL.revokeObjectURL(url)
    url = null
  }
  const make = (inMemory: boolean): LoadedVideo => ({
    file: meta,
    url: url ?? '',
    info,
    metadataNote,
    inMemory,
    canCopyToMemory,
    async copyToMemory() {
      if (inMemory || !canCopyToMemory) return make(inMemory)
      const copy = new Blob([await file.arrayBuffer()], { type: file.type || 'video/mp4' })
      if (url === null) throw new VideoLoadError('Sesi video sudah ditutup.')
      URL.revokeObjectURL(url)
      url = URL.createObjectURL(copy)
      return make(true)
    },
    dispose,
  })
  return make(startsInMemory)
}

/** Terjemahkan MediaError menjadi pesan yang jelas, memakai info codec bila ada. */
export function describeMediaError(code: number | undefined, info: Mp4Info | null): string {
  const v = info?.video
  if (code === 3 || code === 4) {
    if (v?.codecFamily === 'hevc') {
      return `Browser/HP ini tidak dapat memutar video HEVC (H.265)${v.bitDepth && v.bitDepth > 8 ? ` ${v.bitDepth}-bit` : ''}. ` +
        'Ubah pengaturan kamera DJI ke H.264 (dan profil warna standar 8-bit), lalu rekam ulang.'
    }
    if (code === 4 && v?.codecFamily === 'h264') {
      return 'Chrome di HP gagal membaca video ini, walaupun formatnya (H.264) didukung. Tekan "Coba putar lagi". ' +
        'Bila tetap gagal, kirim tulisan kecil di bawah ini (detail teknis) untuk diagnosis.'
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
