/**
 * Video Quality Check (spesifikasi §5 Module 2).
 *
 * Status akhir: Ready / Warning / Insufficient Quality.
 * Video kualitas sedang TIDAK ditolak — setiap keterbatasan dijelaskan.
 * Pemeriksaan yang memerlukan AI pose ditandai 'pending' sampai analisis pose segmen ini
 * selesai; setelah itu diisi dari hasil deteksi nyata (tidak pernah diisi palsu).
 *
 * Ambang batas di bawah dikalibrasi pada sampel nyata (1024×576 hasil kompresi chat)
 * dan versi yang sengaja digelapkan/diburamkan; sifatnya INDIKATIF.
 */
import type { Mp4Info } from '../mp4/parseMp4'
import { analyzeDuplicates, effectiveFps, median } from './metrics'

export type CheckStatus = 'ok' | 'warn' | 'bad' | 'pending'
export type OverallQuality = 'ready' | 'warning' | 'insufficient'

export interface QualityItem {
  key: string
  label: string
  status: CheckStatus
  value: string
  detail: string
  indicative?: boolean
}

export interface QualityReport {
  overall: OverallQuality
  items: QualityItem[]
  /** FPS yang dipakai untuk perhitungan waktu: efektif bila duplikat terdeteksi, null bila tak diketahui. */
  analysisFps: number | null
  advice: string[]
}

/** Hasil sampling frame (lihat sampler.ts). Semua sampel diambil pada lebar tetap. */
export interface FrameSamples {
  /** Lebar sampel untuk luma & ketajaman (px). */
  sampleWidth: number
  lumaMeans: number[]
  sharpness: number[]
  /** Selisih frame berurutan pada jendela berturut-turut. */
  consecutiveDiffs: number[]
  /** Pergeseran latar dalam % lebar frame per detik. */
  cameraShiftPctPerSec: number[]
}

export interface PoseQualityInput {
  analyzed: number
  bodyCompletePct: number | null
  readablePct: number | null
}

export interface QualityInput {
  info: Mp4Info | null
  /** Dimensi tampilan dari elemen video (setelah rotasi). */
  displayWidth: number
  displayHeight: number
  /** Durasi segmen yang dipilih (detik). */
  segmentDuration: number
  cameraAngleChosen: boolean
  /** hasil cek landmark (biomekanika): true cocok, false tidak cocok, null belum diperiksa */
  viewConsistent?: boolean | null
  samples: FrameSamples | null
  /** Ringkasan deteksi pose untuk segmen yang SAMA (null = belum dianalisis). */
  pose?: PoseQualityInput | null
}

export const THRESHOLDS = {
  shortSideGood: 720,
  shortSideMin: 480,
  fpsMin: 24,
  fpsBad: 15,
  segmentBad: 1,
  segmentWarn: 3,
  segmentLong: 60,
  lumaBad: 40,
  lumaWarn: 70,
  lumaBright: 210,
  /** Varians Laplacian pada lebar sampel 320 px. */
  sharpnessWarn: 150,
  cameraShiftWarn: 2,
  sparseKeyframeSeconds: 4,
  /** % frame tubuh lengkap / landmark High+Medium (ambang awal, perlu validasi). */
  bodyOk: 80,
  bodyWarn: 50,
  landmarksOk: 70,
  landmarksWarn: 40,
} as const

const fmt = (v: number, d = 0) => v.toLocaleString('id-ID', { maximumFractionDigits: d })

/** Kamera dianggap bergerak bila median pergeseran latar melebihi ambang. null = belum diukur. */
export function isCameraMoving(s: FrameSamples | null | undefined): boolean | null {
  if (!s || !s.cameraShiftPctPerSec.length) return null
  return median(s.cameraShiftPctPerSec) > THRESHOLDS.cameraShiftWarn
}

export function evaluateQuality(input: QualityInput): QualityReport {
  const T = THRESHOLDS
  const items: QualityItem[] = []
  const advice = new Set<string>()
  const v = input.info?.video ?? null

  // 1. Resolusi
  const shortSide = Math.min(input.displayWidth, input.displayHeight)
  items.push({
    key: 'resolution',
    label: 'Resolusi',
    value: `${input.displayWidth}×${input.displayHeight}`,
    ...(shortSide >= T.shortSideGood
      ? { status: 'ok' as const, detail: 'Cukup untuk deteksi landmark.' }
      : shortSide >= T.shortSideMin
        ? { status: 'warn' as const, detail: 'Di bawah 720p: landmark kecil (pergelangan kaki, tangan) kurang andal.' }
        : { status: 'bad' as const, detail: 'Resolusi terlalu rendah untuk analisis yang dapat dipercaya.' }),
  })
  if (shortSide < T.shortSideGood) advice.add('Gunakan file asli kamera (pindahkan via USB/DJI Mimo/Drive), bukan kiriman ulang aplikasi chat.')

  // 2. FPS (nominal dari metadata, efektif dari deteksi duplikat)
  const nominal = v?.timing?.nominalFps ?? null
  const dup = input.samples ? analyzeDuplicates(input.samples.consecutiveDiffs) : null
  const hasDup = dup?.reliability === 'reliable' && dup.duplicatePairs.length >= 2
  const analysisFps = nominal === null ? null : hasDup ? effectiveFps(nominal, dup.duplicateRatio) : nominal
  if (nominal === null) {
    items.push({ key: 'fps', label: 'FPS', status: 'warn', value: 'Tidak diketahui', detail: 'FPS tidak dapat dibaca dari file. Perhitungan berbasis waktu akan dibatasi.' })
  } else {
    const fpsStatus: CheckStatus = analysisFps! < T.fpsBad ? 'bad' : analysisFps! < T.fpsMin || hasDup ? 'warn' : 'ok'
    const parts = [`File ${fmt(nominal, 2)} FPS`]
    if (hasDup) parts.push(`efektif ±${fmt(analysisFps!, 1)} FPS`)
    const detail = hasDup
      ? `${Math.round(dup.duplicateRatio * 100)}% frame adalah duplikat${dup.period ? ` (1 dari tiap ${dup.period})` : ''} — tanda video dikonversi ulang, mis. oleh aplikasi chat. Analisis memakai FPS efektif.`
      : analysisFps! >= 100
        ? 'Resolusi waktu tinggi: estimasi event gait lebih presisi.'
        : `${fmt(1000 / analysisFps!, 0)} ms per frame. Cukup untuk sudut sendi & cadence; ground contact time butuh ≥ 100 FPS.`
    items.push({ key: 'fps', label: 'FPS', status: fpsStatus, value: parts.join(' · '), detail })
    if (hasDup) advice.add('Gunakan file asli kamera (pindahkan via USB/DJI Mimo/Drive), bukan kiriman ulang aplikasi chat.')
  }
  if (v?.timing && !v.timing.constant) {
    items.push({
      key: 'vfr',
      label: 'Laju frame',
      status: 'warn',
      value: 'Variabel (VFR)',
      detail: `Durasi frame ${fmt(v.timing.minFrameDuration * 1000, 1)}–${fmt(v.timing.maxFrameDuration * 1000, 1)} ms. Timestamp asli tetap dipakai per frame.`,
    })
  }
  if (dup?.reliability === 'static-scene') {
    items.push({ key: 'dup', label: 'Frame duplikat', status: 'warn', value: 'Tidak dapat diperiksa', detail: 'Adegan nyaris diam pada sampel; pastikan pelari bergerak di segmen yang dipilih.', indicative: true })
  }

  // 3. Durasi segmen
  const d = input.segmentDuration
  items.push({
    key: 'duration',
    label: 'Durasi segmen',
    value: `${fmt(d, 1)} detik`,
    ...(d < T.segmentBad
      ? { status: 'bad' as const, detail: 'Terlalu pendek untuk satu siklus langkah lengkap.' }
      : d < T.segmentWarn
        ? { status: 'warn' as const, detail: 'Pendek: hanya sedikit siklus langkah. Disarankan ≥ 3 detik.' }
        : d > T.segmentLong
          ? { status: 'warn' as const, detail: 'Panjang: analisis lebih lama. Pilih bagian terbaik 5–30 detik.' }
          : { status: 'ok' as const, detail: 'Cukup untuk beberapa siklus langkah.' }),
  })

  // 4. Codec & dekode
  if (v) {
    const tenBit = (v.bitDepth ?? 8) > 8
    const sparse = v.averageGop !== null && analysisFps !== null && v.averageGop / analysisFps > T.sparseKeyframeSeconds
    const codecName = { h264: 'H.264', hevc: 'HEVC/H.265', vp9: 'VP9', av1: 'AV1', other: v.codecTag }[v.codecFamily]
    items.push({
      key: 'codec',
      label: 'Codec',
      value: [codecName, v.profileLabel, v.bitDepth ? `${v.bitDepth}-bit` : null].filter(Boolean).join(' · '),
      status: tenBit || sparse ? 'warn' : 'ok',
      detail: tenBit
        ? 'Video 10-bit (mis. D-Log M/HLG) tidak didukung semua HP dan warnanya datar. Untuk analisis, rekam 8-bit standar.'
        : sparse
          ? `${v.keyframeCount === 1 ? 'Hanya 1 keyframe di seluruh video' : `Keyframe jarang (±tiap ${fmt(v.averageGop! / analysisFps!, 0)} detik)`}: lompat posisi & frame-by-frame bisa lambat.`
          : 'Dapat diputar langsung oleh browser.',
    })
    if (tenBit) advice.add('Rekam dengan profil warna standar 8-bit (bukan D-Log M/HLG/10-bit).')
  }

  // 5–7. Metrik gambar indikatif
  const s = input.samples
  if (s && s.lumaMeans.length) {
    const luma = median(s.lumaMeans)
    items.push({
      key: 'lighting',
      label: 'Pencahayaan',
      value: `Luma ${fmt(luma)}/255`,
      indicative: true,
      ...(luma < T.lumaBad
        ? { status: 'bad' as const, detail: 'Terlalu gelap: landmark akan sulit dideteksi.' }
        : luma < T.lumaWarn
          ? { status: 'warn' as const, detail: 'Agak gelap: confidence landmark bisa turun.' }
          : luma > T.lumaBright
            ? { status: 'warn' as const, detail: 'Sangat terang/overexposed: detail tubuh bisa hilang.' }
            : { status: 'ok' as const, detail: 'Pencahayaan memadai.' }),
    })
    if (luma < T.lumaWarn) advice.add('Rekam saat cahaya cukup, hindari membelakangi matahari.')
  }
  if (s && s.sharpness.length) {
    const sharp = median(s.sharpness)
    const blurry = sharp < T.sharpnessWarn
    items.push({
      key: 'sharpness',
      label: 'Ketajaman / motion blur',
      value: blurry ? 'Lembut' : 'Baik',
      indicative: true,
      status: blurry ? 'warn' : 'ok',
      detail: blurry ? 'Gambar lembut atau motion blur: posisi landmark kurang presisi.' : 'Detail tepi cukup.',
    })
    if (blurry) advice.add('Gunakan shutter lebih cepat / cahaya lebih terang untuk mengurangi motion blur.')
  }
  if (s && s.cameraShiftPctPerSec.length) {
    const shift = median(s.cameraShiftPctPerSec)
    const moving = shift > T.cameraShiftWarn
    items.push({
      key: 'camera',
      label: 'Kamera',
      value: moving ? 'Bergerak' : 'Stabil',
      indicative: true,
      status: moving ? 'warn' : 'ok',
      detail: moving
        ? 'Latar bergeser (kamera mengikuti pelari/goyang). Sudut terhadap vertikal gambar dan perbandingan antar-frame kurang andal.'
        : 'Latar relatif diam — ideal untuk pengukuran sudut.',
    })
    if (moving) advice.add('Letakkan kamera diam (tripod) setinggi pinggul, biarkan pelari melintas.')
  }

  // 8–9. Dari hasil AI pose (setelah "Mulai analisis AI" pada segmen ini)
  const pose = input.pose && input.pose.analyzed > 0 ? input.pose : null
  if (!pose) {
    items.push(
      { key: 'body', label: 'Tubuh terlihat lengkap', status: 'pending', value: 'Belum dianalisis', detail: 'Diisi setelah analisis AI pada segmen ini.' },
      { key: 'landmarks', label: 'Landmark terbaca', status: 'pending', value: 'Belum dianalisis', detail: 'Diisi setelah analisis AI pada segmen ini.' },
    )
  } else {
    const body = pose.bodyCompletePct ?? 0
    const read = pose.readablePct ?? 0
    items.push({
      key: 'body',
      label: 'Tubuh terlihat lengkap',
      value: `${fmt(body)}% frame`,
      ...(body >= T.bodyOk
        ? { status: 'ok' as const, detail: 'Kepala sampai kaki (sisi terdekat kamera) masuk frame.' }
        : body >= T.bodyWarn
          ? { status: 'warn' as const, detail: 'Sebagian frame memotong kepala/kaki. Metrik di frame tersebut ditandai Low.' }
          : { status: 'bad' as const, detail: 'Tubuh sering keluar frame. Mundurkan kamera agar seluruh tubuh terlihat.' }),
    })
    items.push({
      key: 'landmarks',
      label: 'Landmark terbaca',
      value: `${fmt(read)}% High/Medium`,
      ...(read >= T.landmarksOk
        ? { status: 'ok' as const, detail: 'Titik kunci (bahu–pinggul–lutut–kaki) terbaca jelas.' }
        : read >= T.landmarksWarn
          ? { status: 'warn' as const, detail: 'Sebagian frame keyakinannya rendah (blur, tertutup, atau cahaya kurang).' }
          : { status: 'bad' as const, detail: 'Mayoritas frame tidak cukup andal untuk pengukuran.' }),
    })
    if (body < T.bodyOk) advice.add('Pastikan seluruh tubuh (kepala sampai ujung kaki) masuk frame sepanjang segmen.')
    if (read < T.landmarksOk) advice.add('Rekam dengan cahaya cukup, shutter cepat, dan pakaian kontras dengan latar.')
  }
  items.push(
    input.cameraAngleChosen
      ? input.viewConsistent === true
        ? { key: 'angle', label: 'Sudut kamera', status: 'ok', value: 'Sesuai', detail: 'Posisi bahu pada landmark cocok dengan sudut kamera yang dipilih.' }
        : input.viewConsistent === false
          ? { key: 'angle', label: 'Sudut kamera', status: 'warn', value: 'Tidak cocok', detail: 'Posisi bahu pada landmark tidak cocok dengan sudut yang dipilih (mis. kamera diagonal). Sudut sendi kurang andal.' }
          : { key: 'angle', label: 'Sudut kamera', status: 'pending', value: 'Dipilih', detail: 'Kesesuaian diperiksa dari landmark setelah analisis AI.' }
      : { key: 'angle', label: 'Sudut kamera', status: 'warn', value: 'Belum dipilih', detail: 'Pilih sudut kamera agar metrik yang sesuai dapat dihitung.' },
  )

  const overall: OverallQuality = items.some((i) => i.status === 'bad')
    ? 'insufficient'
    : items.some((i) => i.status === 'warn')
      ? 'warning'
      : 'ready'

  return { overall, items, analysisFps, advice: [...advice] }
}
