import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildBackup, clearAllData, importBackup } from '../backup'
import { newId, StudioDB } from '../storage/db'
import type { Checkup, CheckupItem } from '../storage/types'
import {
  CATALOG,
  CATALOG_ITEM,
  checkupDraftError,
  checkupDue,
  checkupInsight,
  checkupSummary,
  compareCheckups,
  customKey,
  deleteCheckup,
  formatRef,
  formatResult,
  listCheckups,
  parseNum,
  refStatus,
  saveCheckup,
  templateFrom,
  validCheckupRow,
} from '.'

// Data sintetis (pasien fiktif) — bukan data pengguna.
const item = (key: string, o: Partial<CheckupItem> = {}): CheckupItem => {
  const c = CATALOG_ITEM.get(key)
  return { key, label: c?.label ?? key, group: c?.group ?? 'other', value: null, text: null, unit: c?.unit ?? null, refLow: null, refHigh: null, refText: null, ...o }
}
const checkup = (id: string, date: string, items: CheckupItem[], o: Partial<Checkup> = {}): Checkup => ({ id, date, place: 'Klinik Contoh', items, doctorNotes: '', createdAt: Date.parse(`${date}T00:00:00Z`), updatedAt: 1, ...o })

const y1 = checkup('ck-2026-0001', '2026-04-20', [
  item('weight', { value: 80 }),
  item('chol', { value: 210, refHigh: 200 }),
  item('hdl', { value: 38, refLow: 40 }),
  item('hb', { value: 14.2, refLow: 13.2, refHigh: 17.3 }),
  item('u-protein', { text: 'Negatif', refText: 'Negatif' }),
  item('ecg', { text: 'Normal' }),
  item('custom-vitamin-d', { label: 'Vitamin D', value: 22, unit: 'ng/mL' }),
])
const y2 = checkup('ck-2027-0001', '2027-04-18', [
  item('weight', { value: 76.5 }),
  item('chol', { value: 190, refHigh: 200 }),
  item('hdl', { value: 41, refLow: 40 }),
  item('hb', { value: 14.2, refLow: 13.2, refHigh: 17.3 }),
  item('u-protein', { text: 'Positif 1', refText: 'Negatif' }),
  item('ecg', { text: 'Sinus takikardia' }),
  item('custom-vitamin-d', { label: 'Vitamin D', value: 55, unit: 'nmol/L' }),
  item('fpg', { value: 92 }),
])

describe('catalog', () => {
  it('kunci unik & tanpa nilai rujukan bawaan', () => {
    const keys = CATALOG.flatMap((g) => g.items.map((i) => i.key))
    expect(new Set(keys).size).toBe(keys.length)
    expect(JSON.stringify(CATALOG)).not.toMatch(/refLow|refHigh|ref/)
  })
})

describe('input & rujukan', () => {
  it('parseNum menerima koma desimal', () => {
    expect(parseNum('71,78')).toBe(71.78)
    expect(parseNum(' 126 ')).toBe(126)
    expect(parseNum('')).toBeNull()
    expect(parseNum('12a')).toBeNaN()
    expect(parseNum('1.2.3')).toBeNaN()
  })
  it('refStatus hanya dari rujukan laporan', () => {
    expect(refStatus(item('chol', { value: 210, refHigh: 200 }))).toBe('high')
    expect(refStatus(item('hdl', { value: 38, refLow: 40 }))).toBe('low')
    expect(refStatus(item('hb', { value: 13.2, refLow: 13.2, refHigh: 17.3 }))).toBe('in')
    expect(refStatus(item('weight', { value: 80 }))).toBeNull()
    expect(refStatus(item('u-protein', { text: 'negatif', refText: 'Negatif' }))).toBe('in')
    expect(refStatus(item('u-protein', { text: 'Positif 1', refText: 'Negatif' }))).toBe('differs')
    expect(refStatus(item('chol', { text: 'tinggi', refText: '< 200 diinginkan' }))).toBeNull()
  })
  it('format hasil & rujukan', () => {
    expect(formatResult(item('weight', { value: 71.78 }))).toBe('71,78 kg')
    expect(formatResult(item('ecg', { text: '' }))).toBe('—')
    expect(formatRef(item('hb', { refLow: 13.2, refHigh: 17.3 }))).toBe('13,2–17,3')
    expect(formatRef(item('chol', { refHigh: 200 }))).toBe('≤ 200')
    expect(formatRef(item('u-protein', { refText: 'Negatif' }))).toBe('Negatif')
    expect(formatRef(item('weight'))).toBeNull()
  })
})

describe('compareCheckups', () => {
  const rows = compareCheckups([y2, y1])
  const row = (k: string) => rows.find((r) => r.key === k)!
  it('baseline = paling awal, delta vs sebelumnya', () => {
    expect(row('weight')).toMatchObject({ delta: -3.5, deltaBase: -3.5, dir: 'down', status: null })
    expect(row('weight').baseline.date).toBe('2026-04-20')
    expect(row('chol')).toMatchObject({ delta: -20, dir: 'down', status: 'in' })
    expect(row('hdl')).toMatchObject({ delta: 3, dir: 'up', status: 'in' })
    expect(row('hb')).toMatchObject({ delta: 0, dir: 'same' })
  })
  it('teks: berubah ditandai, tanpa delta', () => {
    expect(row('u-protein')).toMatchObject({ delta: null, textChanged: true, status: 'differs' })
    expect(row('ecg')).toMatchObject({ textChanged: true, status: null })
  })
  it('satuan beda → tidak dibandingkan', () => {
    expect(row('custom-vitamin-d')).toMatchObject({ delta: null, unitMismatch: true, group: 'other', label: 'Vitamin D' })
  })
  it('item baru hanya di checkup terbaru → baseline = terbaru, tanpa delta', () => {
    expect(row('fpg')).toMatchObject({ previous: null, delta: null, dir: null })
    expect(row('fpg').points).toHaveLength(1)
  })
  it('urutan ikut katalog; item tambahan di akhir', () => {
    expect(rows[0]!.key).toBe('weight')
    expect(rows.at(-1)!.key).toBe('custom-vitamin-d')
    expect(rows.findIndex((r) => r.key === 'hb')).toBeLessThan(rows.findIndex((r) => r.key === 'chol'))
  })
  it('item tanpa hasil diabaikan', () => {
    expect(compareCheckups([checkup('ck-x-00001', '2026-01-01', [item('hb')])])).toEqual([])
  })
})

describe('pengingat', () => {
  it('status per tanggal', () => {
    expect(checkupDue([], '2026-12-18').status).toBe('none')
    expect(checkupDue([y1], '2026-12-18')).toEqual({ status: 'ok', last: '2026-04-20', due: '2027-04-20', days: 123 })
    expect(checkupDue([y1], '2027-03-25')).toMatchObject({ status: 'soon', days: 26 })
    expect(checkupDue([y1], '2027-05-01')).toMatchObject({ status: 'overdue', days: -11 })
    expect(checkupDue([y1, y2], '2027-05-01')).toMatchObject({ status: 'ok', last: '2027-04-18' })
    expect(checkupDue([checkup('ck-leap-0001', '2028-02-29', [])], '2028-12-01').due).toBe('2029-02-28')
  })
  it('insight hanya saat belum ada / dekat / lewat', () => {
    expect(checkupInsight(checkupDue([], '2026-12-18'))?.id).toBe('checkup-none')
    expect(checkupInsight(checkupDue([y1], '2026-12-18'))).toBeNull()
    expect(checkupInsight(checkupDue([y1], '2027-03-25'))).toMatchObject({ id: 'checkup-soon', title: 'Checkup tahunan ±26 hari lagi', to: ['health'] })
    expect(checkupInsight(checkupDue([y1], '2027-05-01'))).toMatchObject({ id: 'checkup-overdue', tone: 'warn' })
  })
})

describe('validasi', () => {
  it('draft', () => {
    const ok = { date: '2026-04-20', place: '', items: [item('hb', { value: 14 })], doctorNotes: '' }
    expect(checkupDraftError(ok, '2026-12-18')).toBeNull()
    expect(checkupDraftError({ ...ok, date: '' }, '2026-12-18')).toMatch(/Tanggal/)
    expect(checkupDraftError({ ...ok, date: '2027-01-01' }, '2026-12-18')).toMatch(/masa depan/)
    expect(checkupDraftError({ ...ok, items: [item('hb')] }, '2026-12-18')).toMatch(/minimal satu/)
    expect(checkupDraftError({ ...ok, items: [item('hb', { value: 14, refLow: 20, refHigh: 10 })] }, '2026-12-18')).toMatch(/batas bawah/)
    expect(checkupDraftError({ ...ok, items: [item('hb', { value: NaN })] }, '2026-12-18')).toMatch(/tidak valid/)
  })
  it('baris cadangan', () => {
    expect(validCheckupRow(y1)).toBe(true)
    expect(validCheckupRow({ ...y1, items: [...y1.items, y1.items[0]] })).toBe(false)
    expect(validCheckupRow({ ...y1, date: '20-04-2026' })).toBe(false)
    expect(validCheckupRow({ ...y1, items: [{ ...y1.items[0], key: 'BAD KEY' }] })).toBe(false)
  })
  it('templateFrom menyalin satuan & rujukan, bukan hasil', () => {
    const t = templateFrom(y1)
    expect(t.get('chol')).toEqual({ unit: 'mg/dL', refLow: null, refHigh: 200, refText: null, label: 'Kolesterol total', group: 'lipid' })
    expect(JSON.stringify([...t.values()])).not.toContain('210')
    expect(templateFrom(null).size).toBe(0)
  })
  it('customKey unik', () => {
    expect(customKey('Vitamin D', new Set())).toBe('custom-vitamin-d')
    expect(customKey('Vitamin D', new Set(['custom-vitamin-d']))).toBe('custom-vitamin-d-2')
    expect(customKey('!!!', new Set())).toBe('custom-item')
  })
})

describe('repo & cadangan', () => {
  let db: StudioDB
  beforeEach(async () => {
    db = new StudioDB(`h-${newId()}`)
    await db.open()
  })
  afterEach(async () => {
    db.close()
    await db.delete()
  })
  it('simpan, ubah, urut, hapus', async () => {
    const a = await saveCheckup(db, { date: '2027-04-18', place: '', items: y2.items, doctorNotes: '' }, null, 5)
    const b = await saveCheckup(db, { date: '2026-04-20', place: 'X', items: y1.items, doctorNotes: 'Saran contoh' }, null, 6)
    expect((await listCheckups(db)).map((c) => c.id)).toEqual([b.id, a.id])
    const b2 = await saveCheckup(db, { date: '2026-04-21', place: 'X', items: y1.items, doctorNotes: '' }, b.id, 9)
    expect(b2).toMatchObject({ id: b.id, createdAt: 6, updatedAt: 9, date: '2026-04-21' })
    await deleteCheckup(db, a.id)
    expect(await listCheckups(db)).toHaveLength(1)
  })
  it('ikut file cadangan, dipulihkan, dihapus oleh Hapus semua', async () => {
    await db.checkups.bulkAdd([y1, y2])
    const file = await buildBackup(db, { landmarks: false })
    expect(file.counts.checkups).toBe(2)
    const dst = new StudioDB(`h2-${newId()}`)
    await dst.open()
    const text = JSON.stringify({ ...file, data: { ...file.data, checkups: [...file.data.checkups!, { ...y1, id: 'ck-bad-0001', date: 'x' }] } })
    const r = await importBackup(dst, text)
    expect(r.added.checkups).toBe(2)
    expect(r.invalid.checkups).toBe(1)
    expect((await importBackup(dst, JSON.stringify(file))).skipped.checkups).toBe(2)
    await clearAllData(dst)
    expect(await dst.checkups.count()).toBe(0)
    dst.close()
    await dst.delete()
  })
})

describe('ringkasan daftar checkup (10F)', () => {
  it('checkup pertama: hitungan di luar rujukan, titik per kelompok, tanpa pembanding', () => {
    const sm = checkupSummary(y1, null)
    expect(sm.filled).toBe(7)
    // berujukan: chol, hdl, hb, u-protein (teks = rujukan teks)
    expect(sm.withRef).toBe(4)
    expect(sm.outside.map((o) => `${o.key}:${o.status}`)).toEqual(['chol:high', 'hdl:low'])
    expect(sm.indicator).toBe('warn')
    const g = Object.fromEntries(sm.groups.map((x) => [x.key, x.indicator]))
    expect(g).toEqual({ blood: 'ok', liver: 'none', kidney: 'none', lipid: 'warn', glucose: 'none', urine: 'ok' })
    expect(sm.groups.find((x) => x.key === 'lipid')).toMatchObject({ outside: 2, total: 2 })
    expect(sm.changed).toBeNull()
  })
  it('checkup kedua: teks beda dari rujukan dihitung; jumlah item berubah vs sebelumnya', () => {
    const sm = checkupSummary(y2, y1)
    expect(sm.outside.map((o) => `${o.key}:${o.status}`)).toEqual(['u-protein:differs'])
    expect(sm.groups.find((x) => x.key === 'lipid')!.indicator).toBe('ok')
    expect(sm.groups.find((x) => x.key === 'urine')!.indicator).toBe('warn')
    // berubah: weight, chol, hdl, u-protein, ecg (vit D beda satuan, hb sama, fpg baru)
    expect(sm.changed).toBe(5)
  })
  it('semua dalam rujukan → ok; tanpa rujukan sama sekali → none (bukan "sehat")', () => {
    const ok = checkup('ck-ok-00001', '2026-05-01', [item('hb', { value: 15, refLow: 13, refHigh: 17 }), item('weight', { value: 70 })])
    expect(checkupSummary(ok, null).indicator).toBe('ok')
    const none = checkup('ck-none-0001', '2026-05-01', [item('weight', { value: 70 }), item('ecg', { text: 'Normal' })])
    const sm = checkupSummary(none, null)
    expect(sm.indicator).toBe('none')
    expect(sm.groups.every((x) => x.indicator === 'none')).toBe(true)
  })
})
