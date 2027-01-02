/**
 * Paket J: "Cek kesehatan data" — pemeriksaan hanya-baca atas data di HP: hal yang membuat angka di halaman lain
 * keliru atau kosong. Tidak mengubah data apa pun; tiap temuan menunjuk tempat memperbaikinya.
 */
import type { Activity, PlanWorkout, TrainingPlan } from '../storage/types'
import type { CalendarRace } from '../race/calendar'
import { sameRace } from '../race/calendar'
import { estimateMaxHr } from '../physio/baseHr'
import { DAY_MS as DAY } from '../../lib/dates'

export type HealthLevel = 'warn' | 'info'
export interface HealthItem {
  id: string
  label: string
  /** rute hash relatif, mis. ['runs', '<id>'] */
  route: string[]
}
export interface HealthFinding {
  id: string
  level: HealthLevel
  title: string
  detail: string
  items: HealthItem[]
  /** tempat memperbaiki (rute), bila bukan per item */
  fix?: string[]
}

export interface HealthInput {
  today: string
  now: number
  activities: readonly Activity[]
  plans: readonly TrainingPlan[]
  workouts: readonly Pick<PlanWorkout, 'id' | 'planId'>[]
  calendar: readonly CalendarRace[]
  manualMaxHr: number | null
  hasBody: boolean
  lastBackupAt: number | null
}

/** Pace lari yang masuk akal (dtk/km). Di luar ini kemungkinan jenis salah (sepeda/jalan) atau jarak/waktu rusak. */
export const PACE_MIN = 150
export const PACE_MAX = 1200
export const DUP_START_MS = 15 * 60_000
export const BACKUP_STALE_DAYS = 30

const dd = (d: string) => {
  const [y, m, x] = d.split('-')
  return `${Number(x)}/${Number(m)}/${y!.slice(2)}`
}
const runItem = (a: Activity): HealthItem => ({ id: a.id, label: `${dd(a.date)} · ${a.name || 'Lari'}${a.distanceKm ? ` · ${a.distanceKm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : ''}`, route: ['runs', a.id] })

export function checkDataHealth(i: HealthInput): HealthFinding[] {
  const out: HealthFinding[] = []
  const acts = [...i.activities].sort((a, b) => b.date.localeCompare(a.date))
  const add = (f: HealthFinding) => out.push(f)

  const future = acts.filter((a) => a.date > i.today)
  if (future.length) add({ id: 'future', level: 'warn', title: `${future.length} lari bertanggal di masa depan`, detail: 'Biasanya zona waktu salah saat import. Lari ini ikut terhitung di total & grafik. Cek Zona waktu di Setelan, lalu hapus & impor ulang lari itu.', items: future.map(runItem) })

  const noPace = acts.filter((a) => !(a.distanceKm && a.distanceKm > 0) || !((a.movingSec ?? a.elapsedSec ?? 0) > 0))
  if (noPace.length) add({ id: 'no-pace', level: 'info', title: `${noPace.length} lari tanpa jarak atau waktu`, detail: 'Tidak bisa dihitung pacenya; tidak dipakai untuk VDOT, prediksi & rata-rata pace.', items: noPace.map(runItem) })

  const oddPace = acts.filter((a) => {
    const sec = a.movingSec ?? a.elapsedSec
    if (!a.distanceKm || a.distanceKm < 0.5 || !sec) return false
    const p = sec / a.distanceKm
    return p < PACE_MIN || p > PACE_MAX
  })
  if (oddPace.length) add({ id: 'odd-pace', level: 'warn', title: `${oddPace.length} lari dengan pace tidak wajar`, detail: 'Lebih cepat dari 2:30/km atau lebih lambat dari 20:00/km — mungkin bersepeda/jalan, atau jarak/waktu rusak. Bisa mengacaukan VDOT & prediksi.', items: oddPace.map(runItem) })

  const oddHr = acts.filter((a) => (a.avgHr !== null && (a.avgHr < 60 || a.avgHr > 220)) || (a.maxHr !== null && a.maxHr > 230) || (a.avgHr !== null && a.maxHr !== null && a.avgHr > a.maxHr))
  if (oddHr.length) add({ id: 'odd-hr', level: 'warn', title: `${oddHr.length} lari dengan HR tidak wajar`, detail: 'HR rata-rata di luar 60–220, HR maks di atas 230, atau rata-rata lebih tinggi dari maks — biasanya sensor. Bisa mengacaukan zona & VO2max dari HR.', items: oddHr.map(runItem) })

  const dup: Activity[] = []
  const byDate = new Map<string, Activity[]>()
  for (const a of acts) byDate.set(a.date, [...(byDate.get(a.date) ?? []), a])
  for (const list of byDate.values())
    for (let x = 0; x < list.length; x++)
      for (let y = x + 1; y < list.length; y++) {
        const a = list[x]!
        const b = list[y]!
        if (Math.abs(a.startTime - b.startTime) <= DUP_START_MS && a.distanceKm !== null && b.distanceKm !== null && Math.abs(a.distanceKm - b.distanceKm) <= 0.15) dup.push(a, b)
      }
  const dupU = [...new Map(dup.map((a) => [a.id, a])).values()]
  if (dupU.length) add({ id: 'dup', level: 'warn', title: `${dupU.length} lari kemungkinan dobel`, detail: 'Hari, jam mulai (±15 menit) & jarak hampir sama — misalnya diimpor dari Strava dan GPX. Km terhitung dua kali; hapus salah satu.', items: dupU.map(runItem) })

  const active = i.plans.filter((p) => p.status === 'active')
  if (active.length > 1) add({ id: 'plans', level: 'warn', title: `${active.length} program aktif`, detail: 'Seharusnya hanya satu. Jadwal & Latihan hari ini memakai salah satunya saja.', items: [], fix: ['training', 'plan'] })

  const planIds = new Set(i.plans.map((p) => p.id))
  const orphan = i.workouts.filter((w) => !planIds.has(w.planId)).length
  if (orphan) add({ id: 'orphan', level: 'info', title: `${orphan} sesi latihan tanpa program`, detail: 'Sisa program yang sudah dihapus. Tidak tampil di mana pun dan aman dibersihkan.', items: [] })

  const plan = active[0]
  if (plan) {
    const off = i.calendar.filter((c) => {
      const r = plan.races.find((x) => sameRace(x, c))
      return r && (r.name !== c.name || (r.targetSec ?? null) !== (c.targetSec ?? null))
    })
    if (off.length) add({ id: 'race-sync', level: 'info', title: `${off.length} lomba beda antara Jadwal lomba & program`, detail: 'Nama atau target berbeda. Buka lomba di Jadwal lomba lalu Simpan untuk menyamakan ke program.', items: off.map((c) => ({ id: c.id, label: `${dd(c.date)} · ${c.name}`, route: ['training', 'plan', 'races'] })) })
  }

  const obs = estimateMaxHr(i.activities, i.today)
  if (i.manualMaxHr !== null && obs?.recorded && obs.basis && obs.recorded > i.manualMaxHr + 3) add({ id: 'maxhr', level: 'warn', title: 'HR maks isian lebih rendah dari yang tercatat', detail: `Isian ${i.manualMaxHr} bpm, tercatat ${obs.recorded} bpm (${dd(obs.basis.date)}, lonjakan sensor sudah dibuang). Zona HR jadi terlalu rendah.`, items: [], fix: ['runs', 'progress', 'physio'] })

  if (!i.hasBody) add({ id: 'body', level: 'info', title: 'Tanggal lahir & jenis kelamin belum diisi', detail: 'Kategori VO2max dan kelas age-grade tidak tampil, dan HR maks tidak bisa diperkirakan dari umur. Isi di Setelan › Profil.', items: [] })

  if (i.activities.length && (i.lastBackupAt === null || i.now - i.lastBackupAt > BACKUP_STALE_DAYS * DAY))
    add({ id: 'backup', level: i.lastBackupAt === null ? 'warn' : 'info', title: i.lastBackupAt === null ? 'Belum pernah backup' : `Backup terakhir lebih dari ${BACKUP_STALE_DAYS} hari lalu`, detail: 'Data hanya ada di HP ini. Kalau HP hilang atau data browser terhapus, semuanya hilang. Pakai Export JSON di kartu Status data.', items: [] })

  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'warn' ? -1 : 1))
}
