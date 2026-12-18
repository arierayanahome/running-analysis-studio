/**
 * Status data per lari (Phase 10L): dari mana ringkasannya, dan apakah ada rekaman per detik (sumber, format, kanal).
 * Hanya fakta dari data yang tersimpan — tanpa tebakan. Nama file asli tidak ditampilkan (bisa memuat info pribadi).
 */
import type { Activity, ActivityStream } from '../storage/types'

export interface StreamChannels {
  fileName: string
  hr: boolean
  cad: boolean
  ele: boolean
}

const has = (xs: readonly (number | null)[] | null) => !!xs && xs.some((v) => v !== null)

export function streamChannels(s: Pick<ActivityStream, 'fileName' | 'hr' | 'cad' | 'ele'>): StreamChannels {
  return { fileName: s.fileName, hr: has(s.hr), cad: has(s.cad), ele: has(s.ele) }
}

export type TrackFormat = 'FIT' | 'GPX' | 'TCX'
export type DataOrigin = 'strava' | 'zepp' | 'file'

export interface DataStatus {
  /** asal ringkasan lari */
  summary: DataOrigin
  /** rekaman per detik; null = hanya ringkasan */
  track: { origin: DataOrigin; format: TrackFormat; hr: boolean; cad: boolean; ele: boolean } | null
}

const formatOf = (name: string): TrackFormat => (/\.fit(\.gz)?$/i.test(name) ? 'FIT' : /\.tcx(\.gz)?$/i.test(name) ? 'TCX' : 'GPX')
const isZepp = (s: string) => /zepp|amazfit/i.test(s)
/** nama file di folder activities/ arsip Strava: angka id + ekstensi */
const isStravaArchive = (name: string) => /^\d+\.(fit|gpx|tcx)(\.gz)?$/i.test(name)

export function dataStatus(a: Pick<Activity, 'source' | 'name' | 'sportRaw'>, ch: StreamChannels | null): DataStatus {
  const summary: DataOrigin = a.source === 'strava' ? 'strava' : isZepp(`${a.name} ${ch?.fileName ?? ''}`) ? 'zepp' : 'file'
  if (!ch) return { summary, track: null }
  const origin: DataOrigin = isZepp(ch.fileName) ? 'zepp' : a.source === 'strava' && isStravaArchive(ch.fileName) ? 'strava' : summary === 'zepp' ? 'zepp' : 'file'
  return { summary, track: { origin, format: formatOf(ch.fileName), hr: ch.hr, cad: ch.cad, ele: ch.ele } }
}


/** Teks singkat: "Sumber: …" + rincian rekaman. */
export function dataStatusText(st: DataStatus): { source: string; detail: string; full: boolean } {
  const source = st.summary === 'strava' ? 'Strava (arsip ZIP)' : st.summary === 'zepp' ? 'GPX Zepp' : 'File rekaman'
  if (!st.track) {
    return {
      source,
      full: false,
      detail:
        st.summary === 'strava'
          ? 'Ringkasan saja (activities.csv) — split & HR per km belum ada. Impor ulang ZIP arsip Strava, atau GPX dari Zepp untuk tanggal ini.'
          : 'Ringkasan saja — rekaman per detik tidak terbaca.',
    }
  }
  const t = st.track
  const from = t.origin === 'strava' ? `${t.format} dari arsip Strava` : t.origin === 'zepp' ? (st.summary === 'zepp' ? t.format : `${t.format} Zepp`) : `file ${t.format}`
  const ok = [t.hr && 'HR', t.cad && 'cadence', t.ele && 'elevasi'].filter(Boolean)
  const miss = [!t.hr && 'HR', !t.cad && 'cadence', !t.ele && 'elevasi'].filter(Boolean)
  return { source, full: true, detail: `Rekaman per detik ✓ (${from}) · ${ok.length ? ok.join(', ') : 'pace saja'}${miss.length ? ` · tanpa ${miss.join(', ')}` : ''}` }
}
