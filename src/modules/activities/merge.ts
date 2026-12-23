/**
 * Gabung lari (v0.10.48): beberapa lari di hari yang sama digabung MANUAL jadi satu sesi.
 * - Lari asli + rekamannya tersimpan di dalam lari gabungan → bisa "Pisahkan lagi" persis seperti semula.
 * - Jeda antar bagian bukan waktu bergerak; segmen tercepat tidak dihitung melewati jeda (`stream.breaks`).
 * - Tiap bagian tetap punya jenis lari sendiri; jenis sesi = bagian terberat.
 */
import type { StudioDB } from '../storage/db'
import type { Activity, ActivityStream, MergedPart, MergedPartStream, RunType } from '../storage/types'

/** jeda maksimal yang boleh digabung */
export const MERGE_MAX_GAP_SEC = 3 * 3600
/** jeda maksimal untuk tawaran otomatis; di atas ini tetap boleh, dengan catatan */
export const MERGE_SUGGEST_GAP_SEC = 3600
/** toleransi tumpang-tindih jam (detik) */
const OVERLAP_TOL_SEC = 60

/** rekaman dibulatkan 0,1 (sama dengan streams/build) → gabung lalu pisah kembali persis */
const r1 = (v: number) => Math.round(v * 10) / 10

const RUN = new Set<Activity['sport']>(['run', 'trail-run', 'virtual-run'])

/** urutan berat jenis lari (besar = lebih berat) */
const HARD: Record<RunType, number> = { race: 10, interval: 9, tempo: 8, fartlek: 7, progression: 6, long: 5, moderate: 4, easy: 3, recovery: 2, 'run-walk': 1, other: 0 }
export function hardestType(types: readonly (RunType | null | undefined)[]): RunType | null {
  const ts = types.filter((t): t is RunType => !!t)
  return ts.length ? ts.reduce((a, b) => (HARD[b] > HARD[a] ? b : a)) : null
}

const durSec = (a: Pick<Activity, 'elapsedSec' | 'movingSec'>) => a.elapsedSec ?? a.movingSec ?? 0
const endMs = (a: Pick<Activity, 'startTime' | 'elapsedSec' | 'movingSec'>) => a.startTime + durSec(a) * 1000

export type MergeCheck = { ok: true; runs: Activity[]; gapsSec: number[]; longGap: boolean } | { ok: false; reason: string }

/** Syarat gabung: ≥ 2 lari, hari sama, belum gabungan, tidak tumpang-tindih, jeda ≤ 3 jam, rekaman ada di semua atau tidak sama sekali. */
export function checkMerge(list: readonly Activity[], hasStream: (id: string) => boolean): MergeCheck {
  const runs = [...list].sort((a, b) => a.startTime - b.startTime)
  if (runs.length < 2) return { ok: false, reason: 'Butuh minimal 2 lari.' }
  if (runs.some((a) => !RUN.has(a.sport))) return { ok: false, reason: 'Hanya lari yang bisa digabung.' }
  if (new Set(runs.map((a) => a.date)).size > 1) return { ok: false, reason: 'Lari harus di hari yang sama.' }
  if (runs.some((a) => a.merged)) return { ok: false, reason: 'Salah satu lari sudah gabungan. Pisahkan dulu.' }
  const streams = runs.filter((a) => hasStream(a.id)).length
  if (streams > 0 && streams < runs.length) return { ok: false, reason: 'Rekaman detail (GPX) hanya ada di sebagian lari. Import rekaman lari lainnya dulu.' }
  const gapsSec: number[] = []
  for (let i = 1; i < runs.length; i++) {
    const gap = Math.round((runs[i]!.startTime - endMs(runs[i - 1]!)) / 1000)
    if (gap < -OVERLAP_TOL_SEC) return { ok: false, reason: 'Jam lari saling tumpang-tindih (mungkin lari yang sama dari 2 sumber).' }
    if (gap > MERGE_MAX_GAP_SEC) return { ok: false, reason: 'Jeda antar lari lebih dari 3 jam — itu 2 sesi terpisah.' }
    gapsSec.push(Math.max(0, gap))
  }
  return { ok: true, runs, gapsSec, longGap: gapsSec.some((g) => g > MERGE_SUGGEST_GAP_SEC) }
}

/** Tawaran gabung untuk satu tanggal: semua lari hari itu (≥ 2) yang lolos syarat. null bila tidak ada. */
export function mergeOffer(activities: readonly Activity[], date: string, hasStream: (id: string) => boolean): Extract<MergeCheck, { ok: true }> | null {
  const day = activities.filter((a) => a.date === date && RUN.has(a.sport))
  if (day.length < 2) return null
  const c = checkMerge(day, hasStream)
  return c.ok ? c : null
}

export interface MergePreview {
  km: number | null
  movingSec: number | null
  gapSec: number
  paceSec: number | null
  avgHr: number | null
}

/** Ringkasan hasil gabung (dari ringkasan tiap lari). */
export function mergePreview(runs: readonly Activity[], gapsSec: readonly number[]): MergePreview {
  const kmRuns = runs.filter((a) => a.distanceKm !== null && a.distanceKm > 0)
  const km = kmRuns.length ? Math.round(kmRuns.reduce((s, a) => s + a.distanceKm!, 0) * 1000) / 1000 : null
  const mv = runs.filter((a) => (a.movingSec ?? a.elapsedSec) !== null)
  const movingSec = mv.length ? mv.reduce((s, a) => s + (a.movingSec ?? a.elapsedSec)!, 0) : null
  const both = runs.filter((a) => a.distanceKm && (a.movingSec ?? a.elapsedSec))
  const paceSec = both.length ? Math.round(both.reduce((s, a) => s + (a.movingSec ?? a.elapsedSec)!, 0) / both.reduce((s, a) => s + a.distanceKm!, 0)) : null
  const hr = runs.filter((a) => a.avgHr !== null && durSec(a) > 0)
  const hrSec = hr.reduce((s, a) => s + durSec(a), 0)
  const avgHr = hrSec ? Math.round(hr.reduce((s, a) => s + a.avgHr! * durSec(a), 0) / hrSec) : null
  return { km, movingSec, gapSec: gapsSec.reduce((s, g) => s + g, 0), paceSec, avgHr }
}

const sumOrNull = (xs: (number | null)[]) => (xs.some((x) => x !== null) ? xs.reduce<number>((s, x) => s + (x ?? 0), 0) : null)

/**
 * Bangun lari gabungan (pure). Id lari gabungan = id lari pertama.
 * `types`: jenis tiap bagian (terkonfirmasi atau saran) untuk jenis sesi = bagian terberat.
 */
export function buildMerged(runs: readonly Activity[], streams: readonly (ActivityStream | null)[], gapsSec: readonly number[], now: number, types: readonly (RunType | null)[] = []): { activity: Activity; stream: ActivityStream | null } {
  const first = runs[0]!
  const withStreams = streams.every((s) => s !== null) ? (streams as ActivityStream[]) : null
  let stream: ActivityStream | null = null
  const partStreams: (MergedPartStream | null)[] = runs.map(() => null)
  if (withStreams) {
    const has = { ele: withStreams.some((s) => s.ele), hr: withStreams.some((s) => s.hr), cad: withStreams.some((s) => s.cad) }
    const t: number[] = []
    const d: number[] = []
    const moving: boolean[] = []
    const ele: (number | null)[] = []
    const hr: (number | null)[] = []
    const cad: (number | null)[] = []
    const breaks: number[] = []
    const t0 = withStreams[0]!.startTime
    withStreams.forEach((s, k) => {
      const from = t.length
      const tOff = k === 0 ? 0 : r1(Math.max((s.startTime - t0) / 1000, (t.at(-1) ?? 0) + 1))
      const dOff = d.at(-1) ?? 0
      if (k > 0) breaks.push(dOff)
      for (let i = 0; i < s.t.length; i++) {
        t.push(r1(tOff + s.t[i]!))
        d.push(r1(dOff + s.d[i]!))
        // titik pertama bagian berikutnya menutup jeda → bukan waktu bergerak
        moving.push(k > 0 && i === 0 ? false : s.moving[i]!)
        ele.push(s.ele?.[i] ?? null)
        hr.push(s.hr?.[i] ?? null)
        cad.push(s.cad?.[i] ?? null)
      }
      partStreams[k] = { from, to: t.length, firstMoving: s.moving[0]!, fileName: s.fileName, startTime: s.startTime, importedAt: s.importedAt, quality: s.quality, ele: !!s.ele, hr: !!s.hr, cad: !!s.cad }
    })
    const q = withStreams.map((s) => s.quality)
    stream = {
      activityId: first.id,
      version: 1,
      source: 'gpx',
      fileName: withStreams.map((s) => s.fileName).join(' + '),
      startTime: t0,
      t,
      d,
      moving,
      ele: has.ele ? ele : null,
      hr: has.hr ? hr : null,
      cad: has.cad ? cad : null,
      quality: { points: t.length, medianSampleSec: Math.max(...q.map((x) => x.medianSampleSec)), gaps: q.reduce((s, x) => s + x.gaps, 0), jumps: q.reduce((s, x) => s + x.jumps, 0), cadDoubled: q.some((x) => x.cadDoubled) },
      importedAt: now,
      breaks,
    }
  }
  const p = mergePreview(runs, gapsSec)
  const hrMax = runs.map((a) => a.maxHr).filter((x): x is number => x !== null)
  const type = hardestType(types.length ? types : runs.map((a) => a.runType?.type ?? null))
  // jenis pilihan pengguna per bagian ikut tersimpan (terkonfirmasi) → tetap ada setelah dipisah
  const parts: MergedPart[] = runs.map((a, k) => {
    const t = types[k] ?? null
    const pa = stripMerged(a)
    return { activity: t && t !== pa.runType?.type ? { ...pa, runType: { type: t, confirmedAt: now } } : pa, stream: partStreams[k]! }
  })
  const activity: Activity = {
    ...stripMerged(first),
    distanceKm: p.km,
    movingSec: p.movingSec === null ? null : Math.round(p.movingSec),
    elapsedSec: sumOrNull(runs.map((a) => a.elapsedSec)),
    elevationGainM: sumOrNull(runs.map((a) => a.elevationGainM)),
    avgHr: p.avgHr,
    maxHr: hrMax.length ? Math.max(...hrMax) : null,
    merged: { parts, gapsSec: [...gapsSec], mergedAt: now },
  }
  if (type) activity.runType = { type, confirmedAt: now }
  else delete activity.runType
  return { activity, stream }
}

function stripMerged(a: Activity): Activity {
  const rest = { ...a }
  delete rest.merged
  return rest
}

/** Rekaman satu bagian dari rekaman gabungan (persis seperti aslinya). */
export function partStream(merged: ActivityStream, part: MergedPart): ActivityStream | null {
  const m = part.stream
  if (!m || m.to > merged.t.length || m.from >= m.to) return null
  const t0 = merged.t[m.from]!
  // bagian ≥ 2: jarak & waktu diukur dari akhir bagian sebelumnya / titik pertamanya sendiri
  const dBase = m.from > 0 ? merged.d[m.from - 1]! : 0
  const sl = <T,>(xs: T[]) => xs.slice(m.from, m.to)
  return {
    activityId: part.activity.id,
    version: 1,
    source: 'gpx',
    fileName: m.fileName,
    startTime: m.startTime,
    t: sl(merged.t).map((x) => r1(x - t0)),
    d: sl(merged.d).map((x) => r1(x - dBase)),
    moving: sl(merged.moving).map((x, i) => (i === 0 && m.from > 0 ? (m.firstMoving ?? x) : x)),
    ele: m.ele && merged.ele ? sl(merged.ele) : null,
    hr: m.hr && merged.hr ? sl(merged.hr) : null,
    cad: m.cad && merged.cad ? sl(merged.cad) : null,
    quality: m.quality,
    importedAt: m.importedAt,
  }
}

// ---------- simpan ----------

/** Gabungkan lari (id) jadi satu sesi. Lempar Error berisi alasan bila tidak memenuhi syarat. */
export async function mergeRuns(db: StudioDB, ids: readonly string[], types: readonly (RunType | null)[] = [], now = Date.now()): Promise<string> {
  return db.transaction('rw', [db.activities, db.activityStreams, db.performanceJournal], async () => {
    const acts = (await db.activities.bulkGet([...ids])).filter((a): a is Activity => !!a)
    if (acts.length !== ids.length) throw new Error('Lari tidak ditemukan.')
    const streamRows = await db.activityStreams.bulkGet(acts.map((a) => a.id))
    const has = new Set(streamRows.filter((s): s is ActivityStream => !!s).map((s) => s.activityId))
    const c = checkMerge(acts, (id) => has.has(id))
    if (!c.ok) throw new Error(c.reason)
    const byId = new Map(streamRows.filter((s): s is ActivityStream => !!s).map((s) => [s.activityId, s]))
    const typeById = new Map(ids.map((id, i) => [id, types[i] ?? null]))
    const { activity, stream } = buildMerged(
      c.runs,
      c.runs.map((a) => byId.get(a.id) ?? null),
      c.gapsSec,
      now,
      types.length ? c.runs.map((a) => typeById.get(a.id) ?? a.runType?.type ?? null) : [],
    )
    const firstId = c.runs[0]!.id
    // catatan rasa dari bagian lain ikut pindah ke lari gabungan
    for (let k = 1; k < c.runs.length; k++) {
      const entries = await db.performanceJournal.filter((e) => e.activityId === c.runs[k]!.id).toArray()
      if (!entries.length) continue
      activity.merged!.parts[k]!.journalIds = entries.map((e) => e.id)
      for (const e of entries) await db.performanceJournal.update(e.id, { activityId: firstId })
    }
    const others = c.runs.slice(1).map((a) => a.id)
    await db.activities.bulkDelete(others)
    await db.activityStreams.bulkDelete(others)
    await db.activities.put(activity)
    if (stream) await db.activityStreams.put(stream)
    return firstId
  })
}

/** Pisahkan lari gabungan jadi lari aslinya lagi. */
export async function unmergeRun(db: StudioDB, id: string): Promise<string[]> {
  return db.transaction('rw', [db.activities, db.activityStreams, db.performanceJournal], async () => {
    const a = await db.activities.get(id)
    if (!a?.merged) throw new Error('Bukan lari gabungan.')
    const merged = await db.activityStreams.get(id)
    const { parts } = a.merged
    const clash = await db.activities.bulkGet(parts.slice(1).map((p) => p.activity.id))
    if (clash.some((x) => x)) throw new Error('Lari asli sudah ada lagi di riwayat (mungkin di-import ulang).')
    await db.activityStreams.delete(id)
    for (const p of parts) {
      await db.activities.put(p.activity)
      const s = merged ? partStream(merged, p) : null
      if (s) await db.activityStreams.put(s)
      for (const jid of p.journalIds ?? []) await db.performanceJournal.update(jid, { activityId: p.activity.id })
    }
    return parts.map((p) => p.activity.id)
  })
}
