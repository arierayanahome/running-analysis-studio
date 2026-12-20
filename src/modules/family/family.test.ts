import { describe, expect, it } from 'vitest'
import type { WidgetSummary } from '../widget'
import {
  agoText,
  buildFamilyCard,
  cardWeek,
  cleanFamilyName,
  decodeFamilyCard,
  EMPTY_FAMILY,
  encodeFamilyCard,
  familyLink,
  familyShareText,
  FAMILY_MAX_MEMBERS,
  newFamilyId,
  receiveFamilyCard,
  removeFamilyMember,
  validFamily,
  type FamilyCard,
} from '.'

const summary: WidgetSummary = {
  today: '2026-12-16',
  months: ['07', '08', '09', '10', '11', '12'].map((m, i) => ({ ym: `2026-${m}`, km: 40 + i * 5.55, hr: 150 })),
  zone: 2,
  vo2: { now: 47.23, prev: 46.8, cls: 'good' },
  vdot: { now: 41, prev: 40, ag: null },
  lt: { pace: 330, prevPace: 335, hr: 165 },
  cad: { now: 170, prev: 168 },
  hrEasy: { now: 140, prev: 142, pace: 420 },
  pred5k: { now: 1630.4, prev: 1650, target: 1500 },
  week: [5, 0, 8.04, null, null, null, null].map((km, i) => ({ date: `2026-12-${14 + i}`, km, hard: false })),
  streak: 3,
  target: 5,
}
const me = { id: 'Abc123xyz0', name: 'Ayah' }
const card = buildFamilyCard(summary, me, '2026-12-16')

describe('kartu keluarga (11E)', () => {
  it('hanya ringkasan umum: tanpa HR, pace, cadence, umur', () => {
    expect(card).toEqual({
      id: me.id,
      name: 'Ayah',
      t: '2026-12-16',
      km: [40, 45.6, 51.1, 56.7, 62.2, 67.8],
      week: [5, 0, 8, null, null, null, null],
      streak: 3,
      target: 5,
      vo2: [47.2, 46.8],
      p5: [1630, 1650],
      last: '2026-12-16',
    })
  })

  it('encode → decode bolak-balik, tautan pendek & aman di hash', () => {
    const raw = encodeFamilyCard(card)
    expect(raw).toMatch(/^RAF1[A-Za-z0-9_-]+$/)
    expect(raw.length).toBeLessThan(400)
    expect(decodeFamilyCard(raw)).toEqual(card)
    const uni = { ...card, name: 'Bunda 🏃‍♀️' }
    expect(decodeFamilyCard(encodeFamilyCard(uni))?.name).toBe('Bunda 🏃‍♀️')
    expect(familyLink('https://x.github.io/app/#runs', card)).toBe(`https://x.github.io/app/#dashboard/family/${raw}`)
  })

  it('tautan rusak / dimanipulasi ditolak', () => {
    const enc = (a: unknown) => 'RAF1' + btoa(JSON.stringify(a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const base = [1, card.id, card.name, card.t, card.km, card.week, card.streak, card.target, card.vo2, card.p5, card.last]
    expect(decodeFamilyCard(enc(base))).toEqual(card)
    expect(decodeFamilyCard('RAF1!!')).toBeNull()
    expect(decodeFamilyCard('XYZ' + encodeFamilyCard(card).slice(4))).toBeNull()
    expect(decodeFamilyCard('RAF1' + 'A'.repeat(2000))).toBeNull()
    const bad = (i: number, v: unknown) => decodeFamilyCard(enc(base.map((x, k) => (k === i ? v : x))))
    expect(bad(0, 2)).toBeNull()
    expect(bad(1, '../x')).toBeNull()
    expect(bad(2, '<script>')).toBeNull()
    expect(bad(2, 'x'.repeat(30))).toBeNull()
    expect(bad(3, '2026-13-45')).toBeNull()
    expect(bad(4, [1e9])).toBeNull()
    expect(bad(5, [1, 2])).toBeNull()
    expect(bad(6, 1.5)).toBeNull()
    expect(bad(8, [500, null])).toBeNull()
    expect(bad(10, 'kemarin')).toBeNull()
  })

  it('nama dibersihkan, id acak', () => {
    expect(cleanFamilyName('  Bun\u0000da   <b>  ')).toBe('Bunda b')
    expect(cleanFamilyName('x'.repeat(40))).toHaveLength(20)
    expect(newFamilyId()).toMatch(/^[A-Za-z0-9]{10}$/)
    expect(newFamilyId()).not.toBe(newFamilyId())
  })

  it('terima: tambah, perbarui, lama, diri sendiri, penuh', () => {
    const bunda: FamilyCard = { ...card, id: 'Bunda00001', name: 'Bunda' }
    let r = receiveFamilyCard({ me, members: [] }, card, 1)
    expect(r.outcome).toBe('self')
    r = receiveFamilyCard({ me, members: [] }, bunda, 1)
    expect(r.outcome).toBe('added')
    const s1 = r.state
    expect(receiveFamilyCard(s1, bunda, 2).outcome).toBe('same')
    expect(receiveFamilyCard(s1, { ...bunda, t: '2026-12-10' }, 2).outcome).toBe('older')
    r = receiveFamilyCard(s1, { ...bunda, t: '2026-12-17', streak: 4 }, 3)
    expect(r.outcome).toBe('updated')
    expect(r.state.members).toHaveLength(1)
    expect(r.state.members[0]!.card.streak).toBe(4)
    // id baru (data HP dihapus) tapi nama sama → tetap orang yang sama
    r = receiveFamilyCard(s1, { ...bunda, id: 'Bunda00002' }, 4)
    expect(r.outcome).toBe('updated')
    expect(r.state.members.map((m) => m.card.id)).toEqual(['Bunda00002'])
    // penuh
    let s = s1
    for (let k = 2; k <= FAMILY_MAX_MEMBERS; k++) s = receiveFamilyCard(s, { ...bunda, id: `Orang0000${k}`, name: `Orang ${k}` }, 5).state
    expect(s.members).toHaveLength(FAMILY_MAX_MEMBERS)
    expect(receiveFamilyCard(s, { ...bunda, id: 'Lain000001', name: 'Lain' }, 6).outcome).toBe('full')
    expect(removeFamilyMember(s, 'Bunda00001').members).toHaveLength(FAMILY_MAX_MEMBERS - 1)
  })

  it('setelan rusak → aman', () => {
    expect(validFamily(null)).toEqual(EMPTY_FAMILY)
    expect(validFamily({ me: { id: 'x', name: 'A' }, members: [{ card: { id: 'zz' }, receivedAt: 1 }, 'x'] })).toEqual(EMPTY_FAMILY)
    expect(validFamily({ me, members: [{ card, receivedAt: 5 }] })).toEqual({ me, members: [{ card, receivedAt: 5 }] })
  })

  it('teks tampilan', () => {
    expect(agoText('2026-12-16', '2026-12-16')).toBe('hari ini')
    expect(agoText('2026-12-15', '2026-12-16')).toBe('kemarin')
    expect(agoText('2026-12-10', '2026-12-16')).toBe('6 hari lalu')
    expect(cardWeek(card, '2026-12-20')).toEqual({ runs: 2, thisWeek: true })
    expect(cardWeek(card, '2026-12-21').thisWeek).toBe(false)
    expect(familyShareText(card, 'L')).toBe('Progres lari Ayah: 67,8 km di Desember, minggu ini 2/5 lari. Buka di Road To 40: L')
  })
})
