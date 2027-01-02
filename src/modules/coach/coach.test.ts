import { describe, expect, it } from 'vitest'
import { readinessSummary } from '../readiness'
import type { Activity, Checkin, CrossSession, PlanRace, PlanWorkout, StrengthSession } from '../storage/types'
import { summarizeFitness } from '../training'
import {
  buildCoachContext,
  contextSummary,
  type CoachContext,
  clock,
  coachReady,
  contextText,
  DEFAULT_COACH,
  MODELS,
  estimateCostUsd,
  formatUsd,
  keyShapeError,
  maskKey,
  parseChat,
  parseCoach,
  RECENT_RUNS,
  SPLIT_RUNS,
  SYSTEM_PROMPT,
  toApiMessages,
  type ChatMsg,
} from '.'

const TODAY = '2026-12-18'
const day = (n: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)

const run = (n: number, o: Partial<Activity> = {}): Activity => ({
  id: `a${n}`,
  source: 'strava',
  dedupeKey: `strava:${n}`,
  name: `Lari Jl. Rahasia No ${n} bareng Budi Santoso`,
  sport: 'run',
  sportRaw: 'Run',
  startTime: Date.parse(`${day(n)}T22:00:00Z`),
  date: day(n),
  distanceKm: 5 + (n % 3),
  movingSec: 1800 + n * 10,
  elapsedSec: 1900,
  elevationGainM: 12.4,
  avgHr: 150,
  maxHr: 170,
  importedAt: 1,
  ...o,
})

const checkin = (n: number, o: Partial<Checkin> = {}): Checkin => ({
  id: `checkin-${day(n)}`,
  date: day(n),
  sleepHours: 7,
  sleepQuality: 4,
  fatigue: 2,
  soreness: 2,
  pain: n === 0 ? [{ area: 'knee', side: 'L', score: 3 }] : [],
  notes: 'CATATAN PRIBADI jangan dikirim',
  rhr: 58,
  hrv: 45,
  createdAt: 1,
  updatedAt: 1,
  ...o,
})

function input() {
  const activities = Array.from({ length: 30 }, (_, i) => run(i * 2 + 1))
  const checkins = Array.from({ length: 14 }, (_, i) => checkin(i))
  const races: PlanRace[] = [
    { id: 'r1', name: 'BTN Run 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb' },
    { id: 'r2', name: 'Depok 5K', date: '2027-01-31', distanceKm: 5, targetSec: 2700, goal: 'fun' },
  ]
  const workouts = [
    { id: 'w1', planId: 'p', date: day(-1), week: TODAY, phase: 'build', kind: 'quality', title: 'Tempo 3 km', distanceKm: 6, durationMin: null, paceSec: [400, 380], effort: 'sedang-berat', description: '', key: true, strengthTemplateId: null, status: 'planned' },
    { id: 'w2', planId: 'p', date: day(-10), week: TODAY, phase: 'build', kind: 'easy', title: 'Easy', distanceKm: 5, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned' },
  ] as PlanWorkout[]
  const strength = [{ id: 's', date: day(3), startedAt: 1, finishedAt: 2, templateId: 'core', name: 'Core', entries: [], rpe: 6, notes: 'catatan strength' }] as StrengthSession[]
  const cross: CrossSession[] = [{ id: 'c', dedupeKey: 'manual:1', source: 'manual', sport: 'badminton', date: day(5), name: 'Badminton kantor', durationSec: 5400, createdAt: 1 }]
  return {
    today: TODAY,
    activities,
    types: new Map([
      ['a1', { type: 'easy' as const, source: 'confirmed' as const }],
      ['a3', { type: 'tempo' as const, source: 'suggested' as const }],
    ]),
    cadence: new Map([['a1', 171.6]]),
    fitness: summarizeFitness(activities, TODAY),
    load: { acute: 300.4, chronic: 250, ratio: 1.2, confidence: 'medium' as const, measuredPct: 80, missing: null, runs: 12 },
    readiness: readinessSummary(checkins, TODAY),
    checkins,
    races,
    predictions: [{ raceId: 'r1', p: { distanceKm: 5, timeSec: 1850, range: [1800, 1900] as [number, number], confidence: 'medium' as const, basis: null, considered: 4, notes: [] } }],
    workouts,
    strength,
    cross,
  }
}

describe('settings', () => {
  it('parseCoach: bawaan mati & aman untuk data rusak', () => {
    expect(parseCoach(null)).toEqual(DEFAULT_COACH)
    expect(parseCoach('{rusak')).toEqual(DEFAULT_COACH)
    expect(parseCoach(JSON.stringify({ enabled: true, consentAt: 5, model: 'gpt-x' }))).toEqual({ enabled: true, consentAt: 5, model: 'claude-opus-5-6' })
    expect(parseCoach(JSON.stringify({ enabled: 'ya', model: 'claude-haiku-5-5' }))).toEqual({ enabled: false, consentAt: null, model: 'claude-haiku-5-5' })
  })
  it('coachReady butuh nyala + setuju + kunci', () => {
    expect(coachReady({ ...DEFAULT_COACH, enabled: true, consentAt: 1 }, true)).toBe(true)
    expect(coachReady({ ...DEFAULT_COACH, enabled: true, consentAt: null }, true)).toBe(false)
    expect(coachReady({ ...DEFAULT_COACH, enabled: true, consentAt: 1 }, false)).toBe(false)
    expect(coachReady({ ...DEFAULT_COACH, enabled: false, consentAt: 1 }, true)).toBe(false)
  })
  it('keyShapeError & maskKey', () => {
    expect(keyShapeError('')).toMatch(/kosong/)
    expect(keyShapeError('sk-ant-abc def-1234567890')).toMatch(/spasi/)
    expect(keyShapeError('abc-1234567890123456789')).toMatch(/sk-ant-/)
    expect(keyShapeError('sk-ant-123')).toMatch(/pendek/)
    expect(keyShapeError('  sk-ant-api03-ABCDEFGHIJKLMNOP  ')).toBeNull()
    expect(maskKey('sk-ant-api03-ABCDEFGHIJKLWXYZ')).toBe('sk-ant-…WXYZ')
    expect(maskKey('sk-ant-api03-ABCDEFGHIJKLWXYZ')).not.toContain('ABCDEF')
  })
})

describe('chat', () => {
  const m = (role: ChatMsg['role'], text: string, error: string | null = null): ChatMsg => ({ role, text, at: 1, error })
  it('parseChat menyaring entri rusak', () => {
    expect(parseChat(JSON.stringify([m('user', 'a'), { role: 'system', text: 'x', at: 1 }, { role: 'assistant' }, 5]))).toHaveLength(1)
    expect(parseChat('null')).toEqual([])
  })
  it('toApiMessages: hanya pasangan sukses, bergantian, diakhiri user', () => {
    const chat = [m('user', 'q1'), m('assistant', 'a1'), m('user', 'q2'), m('assistant', '', 'Kunci ditolak'), m('user', 'q3')]
    expect(toApiMessages(chat)).toEqual([
      { role: 'user', content: 'q1' },
      { role: 'assistant', content: 'a1' },
      { role: 'user', content: 'q3' },
    ])
  })
  it('toApiMessages membatasi riwayat', () => {
    const chat: ChatMsg[] = []
    for (let i = 0; i < 30; i++) chat.push(m('user', `q${i}`), m('assistant', `a${i}`))
    chat.push(m('user', 'akhir'))
    const out = toApiMessages(chat, 3)
    expect(out).toHaveLength(7)
    expect(out[0]).toEqual({ role: 'user', content: 'q27' })
    expect(out.at(-1)).toEqual({ role: 'user', content: 'akhir' })
  })
  it('estimateCostUsd memakai harga model & cache', () => {
    expect(estimateCostUsd({ input_tokens: 1_000_000, output_tokens: 0 }, 'claude-opus-5-6')).toBeCloseTo(4)
    expect(estimateCostUsd({ input_tokens: 0, output_tokens: 1_000_000 }, 'claude-sonnet-5-6')).toBeCloseTo(10)
    expect(estimateCostUsd({ input_tokens: 3500, output_tokens: 500 }, 'claude-opus-5-6')).toBeCloseTo(0.024)
    expect(formatUsd(0.024)).toBe('≈ $0,024')
    expect(formatUsd(0.0004)).toBe('< $0,001')
  })
  it('audit 31 Des nomor 13: baca cache Opus/Sonnet 5.6 0,05×, Haiku 0,1×; Haiku > 100 rb token harga panjang', () => {
    const read = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000 }
    expect(estimateCostUsd(read, 'claude-opus-5-6')).toBeCloseTo(0.2)
    expect(estimateCostUsd(read, 'claude-sonnet-5-6')).toBeCloseTo(0.1)
    expect(estimateCostUsd({ input_tokens: 50_000, output_tokens: 0, cache_read_input_tokens: 40_000 }, 'claude-haiku-5-5')).toBeCloseTo((50_000 * 0.1 + 40_000 * 0.01) / 1e6, 8)
    // prompt 150 rb token (termasuk cache) → harga 5×: input $0,50, baca cache $0,05, output $2,50 per juta
    expect(estimateCostUsd({ input_tokens: 100_000, output_tokens: 1000, cache_read_input_tokens: 50_000 }, 'claude-haiku-5-5')).toBeCloseTo((100_000 * 0.5 + 50_000 * 0.05 + 1000 * 2.5) / 1e6, 8)
    expect(estimateCostUsd({ input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1_000_000 }, 'claude-opus-5-6')).toBeCloseTo(5)
  })
  it('audit 31 Des nomor 14: pilihan lama Opus/Sonnet 5.5 pindah ke 5.6; Haiku tetap', () => {
    expect(parseCoach(JSON.stringify({ enabled: true, consentAt: 5, model: 'claude-opus-5-5' })).model).toBe('claude-opus-5-6')
    expect(parseCoach(JSON.stringify({ enabled: true, consentAt: 5, model: 'claude-sonnet-5-5' })).model).toBe('claude-sonnet-5-6')
    expect(parseCoach(JSON.stringify({ model: 'claude-haiku-5-5' })).model).toBe('claude-haiku-5-5')
    expect(MODELS.map((m) => m.id)).toEqual(['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'])
  })
})

describe('buildCoachContext', () => {
  const ctx = buildCoachContext(input())
  const text = contextText(ctx)

  it('tidak memuat nama aktivitas, catatan bebas, atau nama orang', () => {
    expect(text).not.toMatch(/Rahasia|Budi|CATATAN PRIBADI|catatan strength|Badminton kantor/)
    expect(text).not.toMatch(/"(lat|lon|lng|latitude|longitude)"|koordinat/i)
  })
  it('lari terakhir dibatasi, terbaru dulu, dengan jenis & sumbernya', () => {
    expect(ctx.lari_terakhir).toHaveLength(RECENT_RUNS)
    expect(ctx.lari_terakhir[0]).toMatchObject({ tanggal: day(1), jenis: 'easy', jenis_sumber: 'dikonfirmasi', cadence_spm: 172, naik_m: 12 })
    expect(ctx.lari_terakhir[1]).toMatchObject({ jenis: 'tempo', jenis_sumber: 'saran', cadence_spm: null })
    expect(ctx.lari_terakhir[2]).toMatchObject({ jenis: null, jenis_sumber: null })
    expect(ctx.lari_terakhir[0]!.pace).toMatch(/^\d+:\d\d\/km$/)
  })
  it('lomba, prediksi, rencana 7 hari, check-in 14 hari', () => {
    expect(ctx.lomba[0]).toMatchObject({ nama: 'BTN Run 5K', target: '30:00', tujuan: 'PB', hari_lagi: 30, prediksi: { waktu: '30:50', confidence: 'sedang' } })
    expect(ctx.lomba[1]).toMatchObject({ tujuan: 'santai/fun', prediksi: null })
    expect(ctx.rencana).toHaveLength(1)
    expect(ctx.rencana[0]).toMatchObject({ judul: 'Tempo 3 km', pace: '6:20–6:40/km' })
    expect(ctx.checkin_14_hari).toHaveLength(14)
    expect(ctx.checkin_14_hari.at(-1)!.nyeri).toEqual([{ area: 'knee', sisi: 'L', skor_0_10: 3 }])
    expect(ctx.strength_28_hari).toMatchObject({ sesi: 1, terakhir: day(3) })
    expect(ctx.badminton_28_hari).toMatchObject({ sesi: 1, total_menit: 90 })
    expect(ctx.beban_latihan).toMatchObject({ akut_7_hari: 300, rasio_akut_kronis: 1.2, confidence: 'sedang' })
  })
  it('0.11.55: hasil per sesi strength & badminton, tanpa catatan teks; rencana badminton', () => {
    const base = { ...input().cross[0]!, notes: 'RAHASIA', rpe: 8, calories: 640, trainingLoad: 95, avgHr: 148 }
    const many = Array.from({ length: 15 }, (_, k) => ({ ...base, id: `c${k}`, date: day(k) }))
    const st = { ...input().strength[0]!, notes: 'RAHASIA', rpe: 6, calories: 210, entries: [], startedAt: 1000, finishedAt: 1000 }
    const c = buildCoachContext({ ...input(), cross: many, strength: [st], badmintonPlanned: ['2099-01-01'] })
    expect(c.badminton_28_hari.sesi).toBe(15)
    expect(c.badminton_28_hari.per_sesi).toHaveLength(12)
    expect(c.badminton_28_hari.per_sesi[0]).toEqual({ tanggal: day(0), menit: 90, rpe_1_10: 8, hr_rata: 148, kalori: 640, training_load_jam: 95 })
    expect(c.strength_28_hari.per_sesi[0]).toEqual({ tanggal: st.date, menit: null, rpe_1_10: 6, hr_rata: null, kalori: 210, training_load_jam: null, set_selesai: null })
    expect(c.rencana_badminton).toEqual(['2099-01-01'])
    expect(contextText(c)).not.toContain('RAHASIA')
  })
  it('data kosong → null, bukan angka tebakan', () => {
    const empty = buildCoachContext({ ...input(), activities: [], fitness: summarizeFitness([], TODAY), load: null, checkins: [], readiness: readinessSummary([], TODAY), races: [], predictions: [], workouts: [], strength: [], cross: [] })
    expect(empty.ringkasan_lari.rata_km_per_minggu_4).toBeNull()
    expect(empty.ringkasan_lari.kecukupan_data).toBe('tidak ada')
    expect(empty.beban_latihan).toBeNull()
    expect(empty.badminton_28_hari.total_menit).toBeNull()
    expect(empty.kesiapan_hari_ini.status).toBeNull()
  })
  it('clock', () => {
    expect(clock(1800)).toBe('30:00')
    expect(clock(3725)).toBe('1:02:05')
    expect(clock(null)).toBeNull()
    expect(clock(0)).toBeNull()
  })
})

describe('split per km & prediksi jarak (11I)', () => {
  const sp = (index: number, distM = 1000) => ({ index, distM, movingSec: 360 + index, paceSec: ((360 + index) * 1000) / distM, hr: 140 + index, cad: 160, gainM: 3.4, lossM: 2 })
  const splits = new Map(Array.from({ length: 8 }, (_, i) => [`a${i * 2 + 1}`, [sp(1), sp(2), sp(3, 307)]] as const))
  const tiles = [
    { key: '5K' as const, km: 5, locked: false, unlockKm: null, longestKm: 7, timeSec: 1850, range: [1800, 1900] as [number, number], confidence: 'medium' as const, next: true, target: 'behind' as const },
    { key: '21K' as const, km: 21.0975, locked: true, unlockKm: 15, longestKm: 7, timeSec: null, range: null, confidence: null, next: false, target: null },
  ]
  const ctx = buildCoachContext({ ...input(), splits, tiles })

  it('split per km hanya untuk lari ber-rekaman terbaru', () => {
    const withSplits = ctx.lari_terakhir.filter((r) => 'split_per_km' in r)
    expect(withSplits).toHaveLength(SPLIT_RUNS)
    expect(ctx.lari_terakhir[0]).toHaveProperty('split_per_km')
    const rows = (ctx.lari_terakhir[0] as { split_per_km: unknown[] }).split_per_km
    expect(rows[0]).toEqual({ km: 1, jarak_m: undefined, waktu: '6:01', pace: '6:01/km', hr_rata: 141, cadence_spm: 160, naik_m: 3 })
    expect(rows[2]).toMatchObject({ km: 3, jarak_m: 307, waktu: '6:03' })
    expect(ctx.lari_terakhir[SPLIT_RUNS]).not.toHaveProperty('split_per_km')
  })
  it('tanpa rekaman → tidak ada split (bukan array kosong)', () => {
    expect(buildCoachContext(input()).lari_terakhir.some((r) => 'split_per_km' in r)).toBe(false)
  })
  it('prediksi 4 jarak ikut terkirim, yang terkunci tanpa angka', () => {
    expect(ctx.prediksi_jarak[0]).toMatchObject({ jarak: '5K', terkunci: false, waktu: '30:50', confidence: 'sedang', jarak_lomba_pb_berikutnya: true, status_target: 'lebih lambat dari target' })
    expect(ctx.prediksi_jarak[1]).toMatchObject({ jarak: '21K', terkunci: true, syarat_buka_km: 15, waktu: null, confidence: null })
    expect(buildCoachContext(input()).prediksi_jarak).toEqual([])
  })
  it('lomba santai juga dapat prediksi bila dikirim', () => {
    const p = { distanceKm: 5, timeSec: 1850, range: null, confidence: 'low' as const, basis: null, considered: 1, notes: [] }
    const c = buildCoachContext({ ...input(), predictions: [{ raceId: 'r2', p }] })
    expect(c.lomba[1]).toMatchObject({ tujuan: 'santai/fun', prediksi: { waktu: '30:50', confidence: 'rendah' } })
  })
  it('tetap tanpa koordinat', () => {
    expect(contextText(ctx)).not.toMatch(/"(lat|lon|lng|latitude|longitude)"/i)
  })
})

describe('system prompt', () => {
  it('memuat aturan kejujuran data', () => {
    expect(SYSTEM_PROMPT).toMatch(/skor gabungan/)
    expect(SYSTEM_PROMPT).toMatch(/mendiagnosis/)
    expect(SYSTEM_PROMPT).toMatch(/"—"/)
    expect(SYSTEM_PROMPT).toMatch(/satu angka/)
    expect(SYSTEM_PROMPT).toMatch(/split_per_km/)
    expect(SYSTEM_PROMPT).toMatch(/prediksi_jarak/)
  })
})

describe('contextSummary (15B)', () => {
  it('ringkasan bahasa biasa dari data yang sama dengan yang dikirim', () => {
    const ctx = buildCoachContext(input())
    const rows = contextSummary(JSON.parse(contextText(ctx)) as CoachContext)
    const runs = rows.find((r) => r.id === 'runs')!
    expect(runs.detail).toMatch(new RegExp(`^${ctx.ringkasan_lari.total_lari} lari · minggu ini `))
    if (ctx.checkin_14_hari.length) expect(rows.find((r) => r.id === 'readiness')!.detail).toBe(`check-in ${ctx.checkin_14_hari.length} hari (tidur, HRV, RHR, rasa lelah)`)
    expect(rows.every((r) => r.detail.length > 0 && !/null|undefined/.test(r.detail))).toBe(true)
  })
  it('data kosong: bagian kosong dilewati', () => {
    const empty = buildCoachContext({ ...input(), activities: [], fitness: summarizeFitness([], TODAY), load: null, checkins: [], readiness: readinessSummary([], TODAY), races: [], predictions: [], workouts: [], strength: [], cross: [], program: null, physio: null })
    expect(contextSummary(empty)).toEqual([])
  })
})
