import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildBackup, clearAllData, importBackup } from '../backup'
import { newId, StudioDB } from '../storage/db'
import type { Activity, Checkin } from '../storage/types'
import { addMemory, archiveChat, canUndo, deleteMemory, editMemory, listMemories, loadMemoryBlock, MEMORY_MAX, monthlyHistory, parseCoach, queryHistory, runTool, searchChats, SYSTEM_PROMPT, systemPrompt, undoMemory, type ChatMsg, type HistoryInput, type MemoryOp } from '.'

let db: StudioDB
beforeEach(async () => {
  db = new StudioDB(`test-${newId()}`)
  await db.open()
})
afterEach(async () => {
  db.close()
  await db.delete()
})

const run = (id: string, date: string, km: number, sec: number, o: Partial<Activity> = {}): Activity => ({ id, source: 'strava', dedupeKey: id, name: `Rahasia ${id}`, sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: 10, avgHr: 150, maxHr: 170, importedAt: 1, ...o })
const checkin = (date: string, rhr: number): Checkin => ({ id: `checkin-${date}`, date, sleepHours: 7, sleepQuality: 4, fatigue: 2, soreness: 2, pain: [], notes: 'catatan-pribadi', rhr, createdAt: 1, updatedAt: 1 })
const input = (o: Partial<HistoryInput> = {}): HistoryInput => ({
  today: '2026-12-18',
  activities: [run('a-jan', '2026-01-10', 5, 2000), run('b-jan', '2026-01-20', 10, 3600), run('c-des', '2026-12-10', 5, 1500), run('d-depan', '2026-12-30', 42, 15000)],
  types: new Map([['b-jan', { type: 'long' as const, source: 'confirmed' as const }]]),
  cadence: new Map(),
  checkins: [checkin('2026-01-05', 60), checkin('2026-01-06', 62)],
  strength: [],
  cross: [],
  ...o,
})
const AT = Date.parse('2026-12-01T08:00:00+07:00')
const chat = (at: number, q: string, a: string, error: string | null = null): ChatMsg[] => [{ role: 'user', text: q, at }, { role: 'assistant', text: a, at: at + 1, error }]

describe('memori AI', () => {
  it('simpan, tidak menggandakan, ubah, hapus', async () => {
    const op = (await addMemory(db, { kind: 'jadwal', text: '  Hanya bisa\n lari pagi ', by: 'ai' }, 1))!
    expect(op.after!.text).toBe('Hanya bisa lari pagi')
    expect(await addMemory(db, { kind: 'jadwal', text: 'hanya bisa lari PAGI', by: 'ai' })).toBeNull()
    await editMemory(db, op.after!.id, { text: 'Lari pagi atau malam', by: 'user' }, 2)
    expect(await listMemories(db)).toMatchObject([{ text: 'Lari pagi atau malam', kind: 'jadwal', by: 'user' }])
    await deleteMemory(db, op.after!.id)
    expect(await listMemories(db)).toEqual([])
  })

  it('menolak kosong, terlalu panjang, kunci API, id tak dikenal, dan lewat batas jumlah', async () => {
    const add = (text: string) => addMemory(db, { kind: 'lainnya', text, by: 'ai' })
    await expect(add('  ')).rejects.toThrow(/kosong/)
    await expect(add('x'.repeat(301))).rejects.toThrow(/maksimal/)
    await expect(add('kunci sk-ant-api03-abc')).rejects.toThrow(/Kunci API/)
    await expect(editMemory(db, 'tidak-ada-id', { text: 'x', by: 'ai' })).rejects.toThrow(/tidak ada/)
    await db.aiMemories.bulkAdd(Array.from({ length: MEMORY_MAX }, (_, i) => ({ id: `mem-uji-${i}`, kind: 'lainnya' as const, text: `c${i}`, by: 'ai' as const, createdAt: i, updatedAt: i })))
    await expect(add('satu lagi')).rejects.toThrow(/penuh/)
  })

  it('Batal mengembalikan keadaan, tetapi tidak menimpa perubahan yang lebih baru', async () => {
    const a = (await addMemory(db, { kind: 'tujuan', text: 'Sub 30 5K', by: 'ai' }, 1))!
    const b = await editMemory(db, a.after!.id, { text: 'Sub 29 5K', by: 'ai' }, 2)
    expect(canUndo(a, await listMemories(db))).toBe(false)
    expect(await undoMemory(db, a)).toBe(false)
    expect(await undoMemory(db, b)).toBe(true)
    expect((await listMemories(db))[0]!.text).toBe('Sub 30 5K')
    const c = await deleteMemory(db, a.after!.id)
    expect(await undoMemory(db, c)).toBe(true)
    expect(await undoMemory(db, a)).toBe(true)
    expect(await listMemories(db)).toEqual([])
  })
})

describe('arsip tanya-jawab', () => {
  it('hanya pasangan berhasil, idempoten', async () => {
    const c = [...chat(AT, 'Lutut sakit?', 'Istirahat dulu.'), ...chat(AT + 10, 'Gagal', '', 'error')]
    await archiveChat(db, c)
    await archiveChat(db, c)
    expect(await db.aiChats.toArray()).toEqual([{ id: `chat-${AT}`, at: AT, question: 'Lutut sakit?', answer: 'Istirahat dulu.' }])
  })
  it('cari: kata cocok terbanyak di atas, filter tanggal, tanpa kata = terbaru', () => {
    const rows = [
      { id: 'chat-1', at: AT, question: 'Lutut kiri nyeri', answer: 'Kurangi volume' },
      { id: 'chat-2', at: AT + 86_400_000, question: 'Nyeri betis', answer: 'Peregangan' },
      { id: 'chat-3', at: AT + 2 * 86_400_000, question: 'Target 10K', answer: 'Realistis' },
    ]
    expect(searchChats(rows, { kata_kunci: 'nyeri lutut' }).hasil.map((h) => h.tanggal)).toEqual(['2026-12-01', '2026-12-02'])
    expect(searchChats(rows, {}).hasil[0]!.tanya).toBe('Target 10K')
    expect(searchChats(rows, { dari: '2026-12-03' }).total_cocok).toBe(1)
    expect(searchChats(rows, { kata_kunci: 'sepeda' }).total_cocok).toBe(0)
  })
})

describe('seluruh riwayat latihan', () => {
  it('ringkasan per bulan: pace = total waktu / total jarak; lari di masa depan tidak ikut', () => {
    const h = monthlyHistory(input())
    expect(h).toMatchObject({ total_lari: 3, total_km: 20, terjauh: { km: 10, tanggal: '2026-01-20' }, bulan_lebih_lama_tidak_ditampilkan: 0 })
    expect(h.per_bulan.map((m) => m.bulan)).toEqual(['2026-01', '2026-12'])
    // 5600 dtk / 15 km = 373,3 → 6:13
    expect(h.per_bulan[0]).toMatchObject({ lari: 2, km: 15, terjauh_km: 10, pace_rata: '6:13/km', hr_rata: 150, rhr_rata: 61 })
    expect(h.per_bulan[1]!.rhr_rata).toBeNull()
  })
  it('kosong tidak error', () => {
    expect(monthlyHistory(input({ activities: [], checkins: [] }))).toMatchObject({ total_lari: 0, terjauh: null, per_bulan: [] })
  })
  it('query: tercepat dengan jarak minimal, jenis, rentang; tanpa nama & catatan', () => {
    const i = input()
    const fast = queryHistory(i, { data: 'lari', urut: 'tercepat', min_km: 5 })
    expect(fast.baris.map((b) => (b as { pace: string }).pace)).toEqual(['5:00/km', '6:00/km', '6:40/km'])
    expect(queryHistory(i, { data: 'lari', jenis_lari: 'long' }).total_cocok).toBe(1)
    expect(queryHistory(i, { data: 'lari', dari: '2026-01-01', sampai: '2026-01-31' }).total_cocok).toBe(2)
    expect(JSON.stringify([fast, queryHistory(i, { data: 'checkin' })])).not.toMatch(/Rahasia|catatan-pribadi/)
  })
  it('query: baris dibatasi tetapi total tetap jujur', () => {
    const many = Array.from({ length: 80 }, (_, k) => run(`r-${k}`, '2026-05-01', 5, 2000))
    expect(queryHistory(input({ activities: many }), { data: 'lari' })).toMatchObject({ total_cocok: 80, ditampilkan: 60 })
  })
})

describe('alat & prompt', () => {
  const ops: MemoryOp[] = []
  const call = (name: string, i: unknown) => runTool(name, i, { db, history: async () => input(), onMemory: (o) => ops.push(o) })
  it('ingat → tersimpan & dilaporkan; input rusak → error untuk model, bukan crash', async () => {
    ops.length = 0
    expect(await call('ingat', { aksi: 'simpan', jenis: 'jadwal', isi: 'Lari pagi' })).toMatchObject({ isError: false })
    expect(ops).toHaveLength(1)
    for (const bad of [null, [], { aksi: 'x' }, { aksi: 'simpan' }, { aksi: 'simpan', jenis: 'zzz', isi: 'a' }, { aksi: 'hapus', id: 'nihil-nihil' }]) expect((await call('ingat', bad)).isError).toBe(true)
    expect((await call('riwayat_latihan', { data: 'lari', dari: 'kemarin' })).isError).toBe(true)
    expect((await call('riwayat_latihan', { data: 'medis' })).isError).toBe(true)
    expect((await call('alat_lain', {})).isError).toBe(true)
    expect(ops).toHaveLength(1)
    expect(JSON.parse((await call('riwayat_latihan', { data: 'lari', sampai: '2026-06-30' })).content).total_cocok).toBe(2)
  })
  it('prompt: memori mati = aturan lama persis; menyala = tidak lagi bilang "satu-satunya data"', () => {
    expect(systemPrompt(false)).toBe(SYSTEM_PROMPT)
    expect(SYSTEM_PROMPT).toMatch(/satu-satunya data/)
    expect(systemPrompt(true)).not.toMatch(/satu-satunya data/)
    expect(systemPrompt(true)).toMatch(/riwayat_latihan/)
  })
  it('setelan lama (belum menyetujui) → memori mati', () => {
    expect(parseCoach(JSON.stringify({ enabled: true, consentAt: 5 })).memory).toBeUndefined()
    expect(parseCoach(JSON.stringify({ memory: 'ya' })).memory).toBeUndefined()
    expect(parseCoach(JSON.stringify({ memory: true })).memory).toBe(true)
  })
  it('blok memori memuat id, isi, dan jumlah arsip', async () => {
    const op = (await addMemory(db, { kind: 'kondisi', text: 'Lutut kiri', by: 'ai' }, AT))!
    await archiveChat(db, chat(AT, 'a', 'b'))
    const t = await loadMemoryBlock(db)
    expect(t).toContain(op.after!.id)
    expect(t).toMatch(/"jumlah": 1/)
    expect(t).toMatch(/2026-12-01/)
  })
})

describe('cadangan', () => {
  it('memori & arsip ikut export → import; baris rusak dilewati; isi sama tidak ganda; hapus semua membersihkan', async () => {
    await addMemory(db, { kind: 'jadwal', text: 'Lari pagi', by: 'ai' })
    await archiveChat(db, chat(AT, 'Tanya', 'Jawab'))
    const file = await buildBackup(db, { landmarks: false })
    const text = JSON.stringify({ ...file, data: { ...file.data, aiMemories: [...file.data.aiMemories!, { id: 'rusak-rusak', text: 5 }] } })
    await clearAllData(db)
    expect([await db.aiMemories.count(), await db.aiChats.count()]).toEqual([0, 0])
    const r = await importBackup(db, text)
    expect([r.added.aiMemories, r.added.aiChats, r.invalid.aiMemories]).toEqual([1, 1, 1])
    await db.aiMemories.clear()
    await addMemory(db, { kind: 'jadwal', text: 'lari pagi', by: 'user' })
    const r2 = await importBackup(db, text)
    expect([r2.added.aiMemories, r2.skipped.aiMemories, r2.skipped.aiChats]).toEqual([0, 1, 1])
  })
})
