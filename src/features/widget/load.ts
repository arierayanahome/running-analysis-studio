import { dayIntensities } from '../../modules/calendar'
import { rhrCheckins } from '../../modules/checkin'
import { bestSegments, predict } from '../../modules/insights'
import { computeLoads, rpeByDate } from '../../modules/load'
import { cadenceOf } from '../../modules/plan/actual'
import { EMPTY_PHYSIO, estimateHrVo2, estimateVdot, paceAt, PHYSIO_KEY, timeAtVdot, watchValueAt, zoneContext, zoneOf, type PhysioSettings } from '../../modules/physio'
import { AG_MIN_AGE, ageGrade5k, ageOn, agClass, BODY_KEY, validBody, vo2Class, type BodyProfile } from '../../modules/profile'
import { getActivePlan } from '../../modules/plan'
import { getDb, getSetting, setSetting } from '../../modules/storage'
import { analyzeStream, buildMonthly, shiftMonth } from '../../modules/streams'
import { BASELINE_KEY, baselineSig, monthHr, pickBaseline, prevMonthToDate, weekDays, weekTargetFor, weekStreak, type WidgetSummary } from '../../modules/widget'
import { runTypes } from '../home/runTypes'
import { DAY_MS as DAY, addDays as shiftDay } from '../../lib/dates'
import { allStreams } from '../../modules/streams/repo'

const monthEnd = (ym: string) => {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/** Ringkasan widget dari data di HP (Phase 10U). Umur & jenis kelamin hanya dipakai untuk kelas, tidak ikut dikirim. */
export async function loadWidgetSummary(today: string): Promise<WidgetSummary> {
  const db = getDb()
  const [all, streams, active, physioRaw, bodyRaw, storedBase, journal] = await Promise.all([
    db.activities.toArray(),
    allStreams(db),
    getActivePlan(db),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
    getSetting<unknown>(db, BODY_KEY, null),
    getSetting<unknown>(db, BASELINE_KEY, null),
    db.performanceJournal.toArray(),
  ])
  const activities = all.filter((a) => a.date <= today)
  const body: BodyProfile | null = validBody(bodyRaw) ? bodyRaw : null
  const physio = { ...EMPTY_PHYSIO, ...physioRaw }
  const { types } = runTypes(activities, streams, active, Date.now())
  const plainTypes = new Map([...types].map(([k, v]) => [k, v.type]))
  const zctx = zoneContext(physio, activities, streams, (id) => plainTypes.get(id) ?? null, today, await rhrCheckins(db, today))
  const ym = today.slice(0, 7)
  const prevYm = shiftMonth(ym, -1)
  const prevEnd = monthEnd(prevYm)
  const runs = activities.filter((a) => (a.distanceKm ?? 0) > 0)

  // bulanan: km 6 bulan, HR rata-rata per sesi, HR di pace easy (dari laporan bulanan)
  const report = buildMonthly({ activities, types: plainTypes, ym, today, workouts: active?.workouts ?? null })
  const months = report.months.map((m) => ({ ym: m.ym, km: m.km, hr: monthHr(runs, m.ym) }))
  const curHr = months[months.length - 1]?.hr ?? null
  const zone = curHr && zctx.zones ? zoneOf(curHr, zctx.zones) + 1 : null
  const am = report.aerobic.months
  const hrEasy = { now: am.find((m) => m.ym === ym)?.hrAtPace ?? null, prev: am.find((m) => m.ym === prevYm)?.hrAtPace ?? null, pace: report.aerobic.paceBand ? Math.round((report.aerobic.paceBand[0] + report.aerobic.paceBand[1]) / 2) : null }

  // VDOT, threshold, prediksi 5K: sekarang vs akhir bulan lalu
  const segments = bestSegments(streams, Date.parse(`${shiftMonth(ym, -2)}-01T00:00:00Z`) - 42 * DAY)
  const pin = { activities, types: plainTypes, segments, maxHr: physio.maxHr }
  const vNow = estimateVdot({ ...pin, asOf: today })
  const vPrev = estimateVdot({ ...pin, asOf: prevEnd })
  const age = body ? ageOn(body.birthDate, today) : null
  const ag = body && age !== null && age >= AG_MIN_AGE && vNow && vNow.confidence !== 'low' ? (() => {
    const pct = ageGrade5k(timeAtVdot(5000, vNow.value), age, body.sex)
    return { cls: agClass(pct), pct }
  })() : null
  const p5Now = predict({ ...pin, asOf: today, distanceKm: 5 })
  const p5Prev = predict({ ...pin, asOf: prevEnd, distanceKm: 5 })
  const target = active?.plan.races.filter((r) => r.date >= today && r.distanceKm === 5 && r.targetSec).sort((a, b) => a.date.localeCompare(b.date))[0]?.targetSec ?? null

  // VO2max dari HR: sekarang vs akhir bulan lalu (jendela 6 minggu masing-masing)
  const hrFrom = shiftDay(prevEnd, -42)
  const byId = new Map(activities.map((a) => [a.id, a]))
  const an = streams.flatMap((s) => {
    const a = byId.get(s.activityId)
    return a && s.hr && a.date >= hrFrom ? [{ activity: a, type: plainTypes.get(a.id) ?? null, an: analyzeStream(s) }] : []
  })
  const voNow = estimateHrVo2(an, zctx.maxHr, zctx.restHr.value, today)
  const voPrev = estimateHrVo2(an, zctx.maxHr, zctx.restHr.value, prevEnd)
  const cls = body && age !== null && voNow.value !== null && voNow.confidence !== 'low' ? vo2Class(voNow.value, age, body.sex) : null

  // cadence rata-rata bulan ini vs bulan lalu (berbobot waktu)
  const streamOf = new Map(streams.map((s) => [s.activityId, s]))
  const cadOf = (m: string) => cadenceOf(runs.filter((a) => a.date.slice(0, 7) === m).map((a) => streamOf.get(a.id)))?.avg ?? null

  // minggu ini: km per hari + intensitas tinggi (aturan kalender titik)
  const loads = computeLoads(activities, { zones: zctx.zones, maxHr: zctx.maxHr.value, streams: zctx.streamMap, types: plainTypes, rpeByDate: rpeByDate(journal, activities) }) // 15N: RPE jurnal ikut, sama dengan kalender Beranda
  const marks = dayIntensities({ activities, types, zones: zctx.zones, maxHr: zctx.maxHr.value, reliable: zctx.reliable, streams: zctx.streamMap, loads, today })
  const hard = new Set([...marks].filter(([, d]) => d.mark === 'hard').map(([k]) => k))

  // 11K: pembanding bulan lalu dibekukan (lihat modules/widget/baseline)
  const base = pickBaseline(storedBase, prevYm, baselineSig(activities, streams, prevEnd, physio), {
    vo2: voPrev.value,
    vdot: vPrev?.value ?? null,
    ltPace: vPrev ? paceAt(vPrev.value, 0.89) : null,
    hrEasy: hrEasy.prev,
    p5: p5Prev.timeSec,
  })
  // dalam liveQuery tidak boleh menulis — simpan sesudahnya
  if (base.save) {
    const save = base.save
    setTimeout(() => void setSetting(db, BASELINE_KEY, save).catch(() => {}), 0)
  }
  const pv = base.v
  const weekTarget = weekTargetFor(active?.plan.settings.runDays, runs, today)
  const zeppPace = zctx.lthr?.source === 'zepp' ? watchValueAt(physio, 'ltPace', today) : null

  return {
    today,
    months,
    zone,
    vo2: { now: voNow.value, prev: pv.vo2, cls },
    vdot: { now: vNow?.value ?? null, prev: pv.vdot, ag },
    // Paket I: LTHR mengikuti sumber yang dipilih di Fisiologi (sama dengan zona HR), baru analisa app bila kosong
    // 15N: pace ambang ikut sumber LTHR — dari jam (riwayat angka jam) bila LTHR jam yang dipakai, else dari VDOT app
    lt: zeppPace !== null
      ? { pace: zeppPace, prevPace: watchValueAt(physio, 'ltPace', prevEnd), hr: zctx.lthr?.value ?? null, src: 'jam' as const }
      : { pace: vNow ? paceAt(vNow.value, 0.89) : null, prevPace: pv.ltPace, hr: zctx.lthr?.value ?? zctx.lthrApp?.value ?? null, src: 'app' as const },
    cad: { now: cadOf(ym), prev: cadOf(prevYm) },
    hrEasy: { ...hrEasy, prev: pv.hrEasy },
    pred5k: { now: p5Now.timeSec, prev: pv.p5, target },
    maxHr: zctx.maxHr.value,
    easyZone: hrEasy.now && zctx.zones ? zoneOf(hrEasy.now, zctx.zones) + 1 : null,
    week: weekDays(runs, hard, today),
    prevToDate: prevMonthToDate(runs, today).km,
    streak: weekStreak(runs, today, weekTarget),
    target: weekTarget,
  }
}
