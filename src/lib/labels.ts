import type { AnalysisStatus, CameraAngle } from '../modules/storage/types'

export const CAMERA_ANGLE_LABEL: Record<CameraAngle, string> = {
  'side-left': 'Samping (kiri)',
  'side-right': 'Samping (kanan)',
  front: 'Depan',
  rear: 'Belakang',
  unknown: 'Tidak diketahui',
}

export const ANALYSIS_STATUS_LABEL: Record<AnalysisStatus, string> = {
  draft: 'Draf',
  processing: 'Diproses',
  'pose-ready': 'Pose terdeteksi',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
  failed: 'Gagal',
}
