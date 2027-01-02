/**
 * Ringkasan data yang dikirim ke Claude (9G). HANYA angka ringkasan:
 * - tidak ada video, koordinat GPS, nama pengguna, nama aktivitas, catatan bebas check-in/jurnal/strength/badminton,
 *   data Battle (milik orang lain), maupun data medis.
 * Nilai yang tidak diketahui ditulis null — AI diminta menulisnya sebagai "—".
 * 11I: + split per km (pace/HR/cadence/naik) untuk lari ber-rekaman terbaru, prediksi semua lomba
 * (termasuk santai) dan prediksi 4 jarak Beranda — supaya AI melihat angka yang sama dengan aplikasi.
 */
import type { Acwr } from '../load'
import type { Prediction } from '../insights/predict'
import type { RaceTile } from '../insights/tiles'
import type { ReadinessSummary } from '../readiness'
import { crossAiRow, strengthAiRow } from '../cross/sessionLog'
import type { Activity, Checkin, CrossSession, PlanGoal, PlanRace, PlanWorkout, RunType, StrengthSession } from '../storage/types'
import type { DisciplineSummary } from '../plan/discipline'
import type { ProgramProgress } from '../plan/progress'
import { SKIP_LABEL } from '../plan/skip'
import type { Split } from '../streams/analyze'
import type { FitnessSummary } from '../training'
import type { monthlyHistory } from './history'
import { canPropose, proposalEnd } from './propose'
import { runLabel } from './suggest'
import { physioOut, type PhysioFacts } from './physio'
import { DAY_MS as DAY, addDays as shift, dayMs as ms } from '../../lib/dates'

/** 0.11.55: rincian sesi strength / badminton terbaru yang ikut dikirim (masing-masing) */
export const CROSS_ROWS = 12

export type TypeSource = 'confirmed' | 'suggested'

export interface CoachContextInput {
  today: string
  activities: readonly Activity[]
  types: ReadonlyMap<string, { type: RunType; source: TypeSource }>
  /** cadence rata-rata (spm) per aktivitas dari rekaman GPX, bila ada */
  cadence: ReadonlyMap<string, number>
  fitness: FitnessSummary
  load: Acwr | null
  readiness: ReadinessSummary
  checkins: readonly Checkin[]
  races: readonly PlanRace[]
  predictions: readonly { raceId: string; p: Prediction }[]
  workouts: readonly PlanWorkout[]
  /** 0.11.51: sesi yang sudah selesai (termasuk yang cocok otomatis dengan lari) */
  doneIds?: ReadonlySet<string>
  /** 0.11.52: hari tanpa sesi yang boleh diisi usulan AI */
  emptyDays?: readonly string[]
  strength: readonly StrengthSession[]
  cross: readonly CrossSession[]
  /** 0.11.55: tanggal rencana badminton s.d. akhir minggu depan */
  badmintonPlanned?: readonly string[]
  /** split per km dari rekaman GPX/FIT/TCX (analyzeStream), per aktivitas */
  splits?: ReadonlyMap<string, readonly Split[]>
  /** prediksi 4 jarak seperti di Beranda (raceTiles) */
  tiles?: readonly RaceTile[]
  /** 12C: program aktif — tujuan, progres, skor disiplin */
  program?: { goal: PlanGoal | null; progress: ProgramProgress; discipline: DisciplineSummary } | null
  /** v0.10.55: VDOT, VO2max, HR maks/istirahat, LTHR, zona HR */
  physio?: PhysioFacts | null
  /** 0.11.34: ringkasan seluruh riwayat per bulan; hanya saat Memori AI menyala */
  history?: ReturnType<typeof monthlyHistory> | null
  /** 0.11.50: satu lari yang sedang dibahas, lengkap dengan split & waktu per zona (lari lama pun bisa) */
  focus?: { activity: Activity; splits: readonly Split[]; zoneSec: readonly number[] | null; planned: readonly PlanWorkout[] } | null
}

const GOAL_ID: Record<PlanGoal['kind'], string> = { race: 'lomba', pace: 'target pace', hr: 'aerobik (HR)', base: 'konsisten & volume', vo2: 'VO2max' }

function programOut(p: NonNullable<CoachContextInput['program']>) {
  const g = p.goal
  return {
    tujuan: g
      ? {
          jenis: GOAL_ID[g.kind],
          target_pace: g.kind === 'pace' && g.targetPaceSec ? `${clock(g.targetPaceSec)}/km` : null,
          jarak_uji_km: g.kind === 'pace' ? g.distanceKm : g.kind === 'vo2' ? 5 : null,
          target_hr_santai: g.kind === 'hr' ? g.targetHr : null,
          tanggal_akhir: g.endDate,
          jeda_sesi_keras_lebih_panjang: g.masters,
          mode_hati_hati: g.conservative,
        }
      : null,
    minggu_ke: p.progress.weekNo,
    total_minggu: p.progress.totalWeeks,
    fase: p.progress.phaseLabel,
    sesi_selesai_pct: p.progress.adherence === null ? null : Math.round(p.progress.adherence * 100),
    status: p.progress.verdict,
    alasan_status: p.progress.reasons,
    disiplin: {
      minggu_lalu: p.discipline.last?.score ?? null,
      label_minggu_lalu: p.discipline.last?.label ?? null,
      minggu_ini_sementara: p.discipline.current?.score ?? null,
      tren_4_minggu: p.discipline.trend.map((w) => w.score),
      total_program: p.discipline.total,
      aturan: '50% sesi selesai (kunci 2×), 25% sesuai resep, 15% tepat hari, 10% strength+check-in',
    },
  }
}

const r1 = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 10) / 10)

export function clock(sec: number | null | undefined): string | null {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec <= 0) return null
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}
const pace = (sec: number | null, km: number | null) => (sec && km && km > 0.2 ? `${clock(sec / km)}/km` : null)

const CONF: Record<string, string> = { high: 'tinggi', medium: 'sedang', low: 'rendah', insufficient: 'tidak cukup' }

export const RECENT_RUNS = 20
/** split per km hanya untuk N lari ber-rekaman terbaru (hemat token) */
export const SPLIT_RUNS = 5

const TARGET: Record<string, string> = { within: 'dalam jangkauan', ahead: 'lebih cepat dari target', behind: 'lebih lambat dari target' }

function splitRows(splits: readonly Split[]) {
  return splits.map((x) => ({
    km: x.index,
    jarak_m: x.distM >= 990 ? undefined : Math.round(x.distM),
    waktu: clock(x.movingSec),
    pace: x.paceSec ? `${clock(x.paceSec)}/km` : null,
    hr_rata: x.hr,
    cadence_spm: x.cad,
    naik_m: x.gainM === null ? null : Math.round(x.gainM),
  }))
}

const predOut = (p: Prediction | null) =>
  p && p.timeSec !== null
    ? { waktu: clock(p.timeSec), rentang: p.range ? [clock(p.range[0]), clock(p.range[1])] : null, confidence: CONF[p.confidence], dasar_usaha: p.considered, catatan: p.notes }
    : null

function runRow(a: Activity, i: CoachContextInput) {
  const t = i.types.get(a.id)
  return {
    tanggal: a.date,
    jenis: t?.type ?? null,
    jenis_sumber: t ? (t.source === 'confirmed' ? 'dikonfirmasi' : 'saran') : null,
    medan: a.sport === 'trail-run' ? 'trail' : a.sport === 'virtual-run' ? 'treadmill/virtual' : 'jalan',
    km: r1(a.distanceKm),
    waktu_bergerak: clock(a.movingSec),
    pace: pace(a.movingSec, a.distanceKm),
    hr_rata: a.avgHr,
    hr_maks: a.maxHr,
    naik_m: a.elevationGainM === null ? null : Math.round(a.elevationGainM),
    cadence_spm: i.cadence.has(a.id) ? Math.round(i.cadence.get(a.id)!) : null,
  }
}

const paceRange = (p: PlanWorkout['paceSec']) => (p ? `${clock(Math.min(...p))}–${clock(Math.max(...p))}/km` : null)

export function buildCoachContext(i: CoachContextInput) {
  const { today, fitness: f } = i
  const runs = i.activities.filter((a) => a.date <= today).sort((a, b) => b.startTime - a.startTime)
  const since28 = shift(today, -27)
  const newest = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date)
  const strength28 = i.strength.filter((s) => s.finishedAt !== null && s.date >= since28 && s.date <= today).sort(newest)
  const cross28 = i.cross.filter((c) => c.date >= since28 && c.date <= today).sort(newest)
  const crossMin = cross28.reduce((s, c) => s + (c.durationSec ?? 0), 0)
  const checkins = i.checkins.filter((c) => c.date >= shift(today, -13) && c.date <= today).sort((a, b) => a.date.localeCompare(b.date))

  const withSplits = new Set(runs.filter((a) => (i.splits?.get(a.id)?.length ?? 0) > 0).slice(0, SPLIT_RUNS).map((a) => a.id))

  return {
    tanggal_hari_ini: today,
    catatan:
      'Nilai null = tidak diketahui. Jenis lari "saran" = tebakan otomatis aplikasi, belum dikonfirmasi pengguna. ' +
      `split_per_km ada untuk ${SPLIT_RUNS} lari ber-rekaman terbaru (dari GPX/FIT jam); lari lain hanya ringkasan. ` +
      'Prediksi dihitung aplikasi dari lari 6 minggu terakhir sampai hari ini; Beranda menampilkan prediksi untuk lomba PB terdekat.',
    ringkasan_lari: {
      total_lari: f.totalRuns,
      lari_pertama: f.firstDate,
      lari_terakhir: f.lastDate,
      hari_sejak_lari_terakhir: f.daysSinceLast,
      minggu_ini: { senin: f.thisWeek.start, km: f.thisWeek.km, lari: f.thisWeek.runs },
      rata_km_per_minggu_4: r1(f.avg4Km),
      rata_km_per_minggu_8: r1(f.avg8Km),
      perubahan_4_vs_4_minggu_sebelumnya_pct: r1(f.change4Pct),
      lari_per_minggu_4: r1(f.runsPerWeek4),
      minggu_aktif_dari_8: f.activeWeeks8,
      terpanjang_8_minggu: f.longest8 ? { km: f.longest8.km, tanggal: f.longest8.date } : null,
      pace_tipikal_8_minggu: clock(f.typicalPaceSec),
      lari_dengan_hr_pct: r1(f.hrCoveragePct),
      kecukupan_data: f.level === 'ok' ? 'cukup' : f.level === 'limited' ? 'terbatas' : 'tidak ada',
    },
    km_per_minggu_12: f.weeks.map((w) => ({ senin: w.start, km: w.km, lari: w.runs, terpanjang_km: w.longestKm })),
    lari_terakhir: runs.slice(0, RECENT_RUNS).map((a) => ({ ...runRow(a, i), ...(withSplits.has(a.id) ? { split_per_km: splitRows(i.splits!.get(a.id)!) } : {}) })),
    ...(i.focus
      ? {
          lari_dibahas: {
            ...runRow(i.focus.activity, i),
            split_per_km: splitRows(i.focus.splits),
            menit_per_zona_hr: i.focus.zoneSec ? i.focus.zoneSec.map((s, k) => ({ zona: k + 1, menit: r1(s / 60) })) : null,
            rencana_hari_itu: i.focus.planned.map((w) => ({ jenis: w.kind, judul: w.title, km: w.distanceKm, menit: w.durationMin, pace: paceRange(w.paceSec) })),
          },
        }
      : {}),
    beban_latihan: i.load
      ? {
          akut_7_hari: Math.round(i.load.acute),
          kronis_rata_mingguan_28_hari: Math.round(i.load.chronic),
          rasio_akut_kronis: i.load.ratio,
          confidence: CONF[i.load.confidence],
          alasan_rasio_kosong: i.load.missing,
          porsi_dari_hr_terukur_pct: i.load.measuredPct,
        }
      : null,
    kesiapan_hari_ini: {
      sudah_checkin_pagi: i.readiness.hasMorning,
      metrik: i.readiness.metrics.map((m) => ({ nama: m.label, nilai: m.value, baseline_7_hari: m.baseline, n_baseline: m.n, selisih: r1(m.delta), tidak_biasa: m.unusual })),
      status: i.readiness.status ? { teks: i.readiness.status.text, confidence: CONF[i.readiness.status.confidence] ?? i.readiness.status.confidence } : null,
    },
    checkin_14_hari: checkins.map((c) => ({
      tanggal: c.date,
      tidur_jam: c.sleepHours,
      kualitas_tidur_1_5: c.sleepQuality,
      lelah_1_5: c.fatigue,
      pegal_1_5: c.soreness,
      rhr: c.rhr ?? null,
      hrv_ms: c.hrv ?? null,
      lelah_zepp: c.zeppFatigue ?? null,
      fitness_zepp: c.zeppFitness ?? null,
      nyeri: c.pain.map((p) => ({ area: p.area, sisi: p.side, skor_0_10: p.score })),
    })),
    lomba: [...i.races]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((r) => {
        const p = i.predictions.find((x) => x.raceId === r.id)?.p ?? null
        return {
          nama: r.name,
          tanggal: r.date,
          hari_lagi: Math.round((ms(r.date) - ms(today)) / DAY),
          jarak_km: r.distanceKm,
          target: clock(r.targetSec),
          tujuan: r.goal === 'fun' ? 'santai/fun' : 'PB',
          prediksi: predOut(p),
        }
      }),
    prediksi_jarak: (i.tiles ?? []).map((t) => ({
      jarak: t.key,
      terkunci: t.locked,
      syarat_buka_km: t.locked ? t.unlockKm : null,
      long_run_terjauh_8_minggu_km: t.longestKm,
      waktu: clock(t.timeSec),
      rentang: t.range ? [clock(t.range[0]), clock(t.range[1])] : null,
      confidence: t.confidence ? CONF[t.confidence] : null,
      jarak_lomba_pb_berikutnya: t.next,
      status_target: t.target ? TARGET[t.target] : null,
    })),
    rencana: i.workouts
      .filter((w) => w.date >= today && w.date <= proposalEnd(today))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((w) => ({
        id: w.id,
        tanggal: w.date,
        fase: w.phase,
        jenis: w.kind,
        judul: w.title,
        km: w.distanceKm,
        menit: w.durationMin,
        pace: paceRange(w.paceSec),
        effort: w.effort || null,
        status: i.doneIds?.has(w.id) ? 'done' : w.status,
        bisa_diubah: canPropose(w, { today, doneIds: i.doneIds ?? new Set() }),
        penyesuaian: w.adjustment ? `${w.adjustment.decision}:${w.adjustment.to}` : null,
        diubah: w.edit ? (w.edit.rest ? `${w.edit.reason}:istirahat` : w.edit.reason) : null,
        dilewati: w.status === 'skipped' ? (w.skip ? SKIP_LABEL[w.skip.reason] : 'tanpa alasan') : null,
      })),
    hari_kosong: i.emptyDays ?? [],
    program: i.program ? programOut(i.program) : null,
    fisiologi: i.physio ? physioOut(i.physio) : null,
    ...(i.history ? { riwayat_bulanan: i.history } : {}),
    strength_28_hari: { sesi: strength28.length, terakhir: strength28[0]?.date ?? null, per_sesi: strength28.slice(0, CROSS_ROWS).map(strengthAiRow) },
    badminton_28_hari: { sesi: cross28.length, total_menit: crossMin ? Math.round(crossMin / 60) : null, per_sesi: cross28.slice(0, CROSS_ROWS).map(crossAiRow) },
    rencana_badminton: i.badmintonPlanned ?? [],
  }
}

export type CoachContext = ReturnType<typeof buildCoachContext>

/** Teks yang benar-benar dikirim (juga ditampilkan di "Lihat data yang akan dikirim"). */
export const contextText = (c: CoachContext): string => JSON.stringify(c, null, 1)

/** 15B: ringkasan bahasa biasa dari blok data yang PERSIS sama dengan yang dikirim (bagian kosong dilewati). */
export interface ContextRow {
  id: 'focus' | 'runs' | 'readiness' | 'load' | 'races' | 'program' | 'physio' | 'other' | 'history'
  label: string
  detail: string
}

const fmtKm = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })

export function contextSummary(c: CoachContext): ContextRow[] {
  const rows: ContextRow[] = []
  const r = c.ringkasan_lari
  if (r.total_lari > 0) {
    const splits = c.lari_terakhir.filter((a) => 'split_per_km' in a).length
    rows.push({ id: 'runs', label: 'Lari', detail: `${r.total_lari} lari · minggu ini ${fmtKm(r.minggu_ini.km)} km · ${c.lari_terakhir.length} lari terakhir${splits ? ' + split per km' : ''}` })
  }
  const fo = 'lari_dibahas' in c ? c.lari_dibahas : null
  if (fo) rows.unshift({ id: 'focus', label: 'Lari yang dibahas', detail: `${runLabel({ date: fo.tanggal, distanceKm: fo.km })} · ${fo.split_per_km.length ? 'split per km' : 'ringkasan'}${fo.menit_per_zona_hr ? ' + waktu per zona HR' : ''}` })
  const ci = c.checkin_14_hari.length
  if (ci > 0 || c.kesiapan_hari_ini.metrik.some((m) => m.nilai !== null)) rows.push({ id: 'readiness', label: 'Kesiapan', detail: ci ? `check-in ${ci} hari (tidur, HRV, RHR, rasa lelah)` : 'angka pagi hari ini' })
  if (c.beban_latihan) rows.push({ id: 'load', label: 'Beban latihan', detail: '7 hari terakhir vs rata-rata 28 hari' })
  if (c.lomba.length) rows.push({ id: 'races', label: 'Lomba & prediksi', detail: `${c.lomba.length} lomba · target & prediksi waktu` })
  const plan = c.rencana.length
  if (c.program || plan) {
    const parts = [c.program ? `minggu ke-${c.program.minggu_ke} dari ${c.program.total_minggu}` : null, plan ? `${plan} sesi sampai akhir minggu depan` : null].filter(Boolean)
    rows.push({ id: 'program', label: 'Program', detail: parts.join(' · ') })
  }
  if (c.fisiologi) rows.push({ id: 'physio', label: 'Fisiologi', detail: 'perkiraan VDOT, zona HR & ambang laktat' })
  const h = c.riwayat_bulanan
  if (h?.per_bulan.length) rows.push({ id: 'history', label: 'Seluruh riwayat', detail: `${h.per_bulan.length} bulan · ${h.total_lari} lari · ${fmtKm(h.total_km ?? 0)} km (ringkasan per bulan)` })
  const st = c.strength_28_hari.sesi
  const bd = c.badminton_28_hari.sesi
  const bp = c.rencana_badminton.length
  if (st || bd || bp) {
    const parts = [st ? `strength ${st} sesi` : null, bd ? `badminton ${bd} sesi` : null].filter(Boolean)
    rows.push({ id: 'other', label: 'Strength & badminton', detail: [parts.length ? `${parts.join(' · ')} (28 hari): lama, RPE, HR, kalori, training load` : null, bp ? `${bp} rencana badminton` : null].filter(Boolean).join(' · ') })
  }
  return rows
}

