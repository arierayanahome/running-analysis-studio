import { describe, expect, it } from 'vitest'
import { askText, pairsOf, runLabel, runSuggestions, suggestions, SYSTEM_PROMPT, toApiMessages, type SuggestInput } from '.'

const T = '2027-01-04'
const run = (date: string, n = 1) => ({ id: `r${date}-${n}`, date, distanceKm: 5.04, startTime: Date.parse(`${date}T06:00:00+07:00`) + n })
const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => run(new Date(Date.parse(`${T}T00:00:00Z`) - (from + i) * 864e5).toISOString().slice(0, 10)))
const ask = (o: Partial<SuggestInput>) => suggestions({ today: T, activities: [], workouts: [], races: [], ...o }).map((s) => s.text)

describe('0.11.50 contoh pertanyaan ikut kondisi', () => {
  it('selalu 4 & tidak kembar', () => {
    for (const o of [{}, { activities: many(0, 3) }, { activities: many(0, 20), races: [{ date: '2027-01-10' }], workouts: [{ date: '2027-01-05', kind: 'quality', status: 'planned' }] }, { activities: many(30, 20) }] as Partial<SuggestInput>[]) {
      const r = ask(o)
      expect(r).toHaveLength(4)
      expect(new Set(r).size).toBe(4)
    }
  })
  it('habis lari, menjelang lomba, sesi keras besok', () => {
    const r = suggestions({ today: T, activities: many(0, 20), races: [{ date: '2027-01-10' }], workouts: [{ date: '2027-01-05', kind: 'quality', status: 'planned' }] })
    expect(r[0]).toEqual({ text: 'Gimana lari tadi?', run: { id: 'r2027-01-04-1', label: 'lari 4 Jan 2027 · 5 km' } })
    expect(r[1]!.text).toBe('Strategi pace buat lomba 6 hari lagi?')
    expect(r[2]!.text).toBe('Siap latihan keras besok?')
  })
  it('pemula, lama libur, tanpa lomba', () => {
    expect(ask({})[0]).toMatch(/Baru mau mulai/)
    expect(ask({ activities: many(1, 3) }).slice(0, 2)).toEqual(['Gimana lari kemarin?', 'Masih baru lari, seminggu idealnya berapa kali?'])
    expect(ask({ activities: many(12, 20) })[0]).toBe('Udah 12 hari nggak lari, mulai lagi dari mana?')
    expect(ask({ activities: many(0, 20) }).join()).not.toMatch(/lomba/i)
  })
  it('satu lari: pertanyaan hanya yang datanya ada', () => {
    const r = { id: 'x', label: runLabel({ date: T, distanceKm: null }) }
    expect(r.label).toBe('lari 4 Jan 2027')
    expect(runSuggestions(r, { hr: false, stream: false, planned: false }).map((s) => s.text).join()).not.toMatch(/HR|Pace|rencana/)
    expect(runSuggestions(r, { hr: true, stream: true, planned: true })).toHaveLength(4)
  })
  it('penanda lari ikut ke API & arsip', () => {
    const q = { role: 'user' as const, text: 'Gimana?', at: 1_798_000_000_000, run: { id: 'x', label: 'lari 4 Jan 2027 · 5 km' } }
    const chat = [q, { role: 'assistant' as const, text: 'Oke', at: 1_798_000_001_000 }]
    expect(askText(q)).toBe('[Tentang lari 4 Jan 2027 · 5 km] Gimana?')
    expect(toApiMessages([...chat, { role: 'user', text: 'Terus?', at: 1_798_000_002_000 }]).map((m) => m.content)).toEqual([askText(q), 'Oke', 'Terus?'])
    expect(pairsOf(chat)[0]!.question).toBe(askText(q))
  })
  it('perkenalan AI tidak menyebut umur atau latar belakang tertentu', () => {
    expect(SYSTEM_PROMPT).not.toMatch(/40 tahun|2026/)
    expect(SYSTEM_PROMPT).toMatch(/Jangan menebak umur/)
  })
})
