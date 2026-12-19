/**
 * Memuat video dari galeri secara SEMENTARA (spesifikasi §10):
 * - Video diputar dari object URL; file tidak disalin ke IndexedDB, tidak di-Base64.
 * - dispose() mencabut object URL. Panggil saat sesi ditutup/diganti.
 */
import { fileByteSource } from './mp4/byteSource'
import type { Cap, CodecCaps } from './capabilities'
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
  /** Alasan salinan memori awal gagal (diagnosis), null bila berhasil/tidak dicoba. */
  memoryCopyError: string | null
  dispose(): void
}

/** Batas salinan memori: di atas ini risiko kehabisan memori tab di HP. */
export const MEMORY_COPY_LIMIT_BYTES = 300 * 1024 * 1024
const READ_CHUNK = 4 * 1024 * 1024
const READ_RETRIES = 4

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Salin isi file ke Blob di memori, per potongan 4 MB. Setiap potongan dicoba ulang
 * dengan jeda bertambah: di Android, file dari pemilih galeri kadang belum siap dibaca
 * utuh tepat setelah dipilih.
 */
export async function readIntoMemory(file: Pick<Blob, 'size' | 'type' | 'slice'>): Promise<Blob> {
  const parts: ArrayBuffer[] = []
  for (let off = 0; off < file.size; off += READ_CHUNK) {
    const slice = file.slice(off, Math.min(file.size, off + READ_CHUNK))
    for (let attempt = 0; ; attempt++) {
      try {
        parts.push(await slice.arrayBuffer())
        break
      } catch (e) {
        if (attempt >= READ_RETRIES) throw e
        await sleep(300 * (attempt + 1))
      }
    }
  }
  return new Blob(parts, { type: file.type || 'video/mp4' })
}

function describeReadError(e: unknown): string {
  if (e instanceof DOMException || e instanceof Error) return `${e.name}: ${e.message}`.slice(0, 160)
  return String(e).slice(0, 160)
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

  // Android: file dari pemilih galeri kadang gagal dibaca ULANG oleh pemutar ("Format error").
  // Untuk file ≤ batas memori, coba salin sekali di awal (bertahap + coba ulang); pemutar,
  // Quality Check dan analisis AI lalu membaca salinan ini (tetap sementara, hanya di memori).
  // Bila penyalinan gagal, tetap lanjut memakai file aslinya (jangan memblokir pengguna).
  let source: Blob = file
  let startsInMemory = false
  let memoryCopyError: string | null = null
  if (file.size <= MEMORY_COPY_LIMIT_BYTES) {
    try {
      source = await readIntoMemory(file)
      startsInMemory = true
    } catch (e) {
      memoryCopyError = describeReadError(e)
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
    memoryCopyError,
    async copyToMemory() {
      if (inMemory || !canCopyToMemory) return make(inMemory)
      const copy = await readIntoMemory(file)
      if (url === null) throw new VideoLoadError('Sesi video sudah ditutup.')
      URL.revokeObjectURL(url)
      url = URL.createObjectURL(copy)
      return make(true)
    },
    dispose,
  })
  return make(startsInMemory)
}

/** 10N: penyalinan awal gagal karena izin/akses file (bukan soal codec). */
export function isFileUnreadable(copyError: string | null | undefined): boolean {
  return !!copyError && /NotReadable|NotFound|Security|NotAllowed|could not be read/i.test(copyError)
}

/** Kemampuan HP untuk codec & bit depth file ini (dari probeCodecCaps). */
function capFor(v: Mp4Info['video'] | undefined, caps: CodecCaps | null | undefined): Cap {
  if (!v || !caps) return 'unknown'
  if (v.codecFamily === 'h264') return caps.h264
  if (v.codecFamily === 'hevc') return (v.bitDepth ?? 8) > 8 ? caps.hevc10 : caps.hevc8
  return 'unknown'
}

const HEVC_TIPS =
  'Atur kamera ke H.264: kamera HP (Realme, Samsung, Xiaomi, dll.) → Setelan kamera › format/codec video → H.264, matikan "Video HDR"/10-bit; ' +
  'kamera DJI → Coding format H.264, profil warna Normal (bukan D-Log/HLG/10-bit). Lalu rekam ulang.'
const READ_TIPS =
  'Simpan dulu videonya ke penyimpanan HP (Google Photos: Download; DJI Mimo: Simpan ke album), lalu pilih lewat Galeri/File Manager ' +
  '(folder DCIM) dan jangan pindah aplikasi sampai video selesai dimuat.'

/**
 * 10N: peringatan SEBELUM diputar — file HEVC sementara HP menjawab tidak bisa mendekode bit depth itu. null = tidak ada.
 */
export function codecWarning(info: Mp4Info | null, caps: CodecCaps | null | undefined): string | null {
  const v = info?.video
  if (!v || v.codecFamily !== 'hevc' || capFor(v, caps) !== 'no') return null
  const depth = (v.bitDepth ?? 8) > 8 ? `${v.bitDepth}-bit` : '8-bit'
  return `Video ini HEVC (H.265) ${depth}, dan browser di HP ini menjawab tidak bisa mendekodenya — kemungkinan besar gagal diputar. ${HEVC_TIPS}`
}

/**
 * Terjemahkan MediaError menjadi pesan yang jelas.
 * 10N: urutan penyebab — (1) file tidak terbaca utuh (izin/akses) → (2) codec/bit depth yang dijawab HP tidak didukung →
 * (3) codec didukung tapi tetap gagal. Pesan tidak lagi mengasumsikan kamera DJI.
 */
export function describeMediaError(code: number | undefined, info: Mp4Info | null, ctx: { copyError?: string | null; caps?: CodecCaps | null } = {}): string {
  const v = info?.video
  const cap = capFor(v, ctx.caps)
  const hevc = v?.codecFamily === 'hevc'
  const depth = hevc ? ((v.bitDepth ?? 8) > 8 ? ` ${v.bitDepth}-bit` : ' 8-bit') : ''
  if ((code === 2 || code === 3 || code === 4) && isFileUnreadable(ctx.copyError)) {
    const extra = hevc && cap === 'no' ? ` Selain itu, video ini HEVC${depth} yang tidak didukung HP ini — ${HEVC_TIPS}` : ''
    return `Chrome tidak bisa membaca file video ini secara utuh (izin akses file hilang, atau file belum tersimpan penuh di HP). ${READ_TIPS}${extra}`
  }
  if (code === 3 || code === 4) {
    if (hevc) {
      if (cap === 'yes')
        return `HP ini mendukung HEVC${depth}, tapi Chrome gagal memutar file ini. Tekan "Coba putar lagi". Bila tetap gagal: ${READ_TIPS} Atau rekam dengan H.264.`
      return `Browser/HP ini tidak dapat memutar video HEVC (H.265)${depth}${cap === 'unknown' ? ' (kemungkinan)' : ''}. ${HEVC_TIPS}`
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
  if (code === 2) return `Video gagal dibaca dari penyimpanan. ${READ_TIPS}`
  if (code === 1) return 'Pemuatan video dibatalkan.'
  return 'Video tidak dapat dimuat.'
}
