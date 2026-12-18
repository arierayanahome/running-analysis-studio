import { describe, expect, it } from 'vitest'
import { readinessSummary } from '../readiness'
import type { Activity, Checkin, CrossSession, PlanRace, PlanWorkout, StrengthSession } from '../storage/types'
import { summarizeFitness } from '../training'
import {
  buildCoachContext,
  clock,
  coachReady,
  contextText,
  DEFAULT_COACH,
  estimateCostUsd,
  formatUsd,
  keyShapeError,
  maskKey,
  parseChat,
  parseCoach,
  RECENT_RUNS,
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
    expect(parseCoach(JSON.stringify({ enabled: true, consentAt: 5, model: 'gpt-x' }))).toEqual({ enabled: true, consentAt: 5, model: 'claude-opus-5-5' })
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
    expect(estimateCostUsd({ input_tokens: 1_000_000, output_tokens: 0 }, 'claude-opus-5-5')).toBeCloseTo(4)
    expect(estimateCostUsd({ input_tokens: 0, output_tokens: 1_000_000 }, 'claude-sonnet-5-5')).toBeCloseTo(10)
    expect(estimateCostUsd({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000 }, 'claude-opus-5-5')).toBeCloseTo(0.4)
    expect(estimateCostUsd({ input_tokens: 3500, output_tokens: 500 }, 'claude-opus-5-5')).toBeCloseTo(0.024)
    expect(formatUsd(0.024)).toBe('≈ $0,024')
    expect(formatUsd(0.0004)).toBe('< $0,001')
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
    expect(ctx.rencana_7_hari).toHaveLength(1)
    expect(ctx.rencana_7_hari[0]).toMatchObject({ judul: 'Tempo 3 km', pace: '6:20–6:40/km' })
    expect(ctx.checkin_14_hari).toHaveLength(14)
    expect(ctx.checkin_14_hari.at(-1)!.nyeri).toEqual([{ area: 'knee', sisi: 'L', skor_0_10: 3 }])
    expect(ctx.strength_28_hari).toEqual({ sesi: 1, terakhir: day(3) })
    expect(ctx.badminton_28_hari).toEqual({ sesi: 1, total_menit: 90 })
    expect(ctx.beban_latihan).toMatchObject({ akut_7_hari: 300, rasio_akut_kronis: 1.2, confidence: 'sedang' })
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

describe('system prompt', () => {
  it('memuat aturan kejujuran data', () => {
    expect(SYSTEM_PROMPT).toMatch(/skor gabungan/)
    expect(SYSTEM_PROMPT).toMatch(/mendiagnosis/)
    expect(SYSTEM_PROMPT).toMatch(/"—"/)
    expect(SYSTEM_PROMPT).toMatch(/satu angka/)
  })
})
