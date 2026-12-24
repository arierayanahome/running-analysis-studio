import { describe, expect, it } from 'vitest'
import { buildBackup, clearAllData, importBackup } from '../backup'
import { newId, StudioDB } from '../storage/db'
import { DEFAULT_LAYOUT, migrateLayout, HOME_LAYOUT_KEY, moveCard, normalizeLayout, sameLayout, shownNumbers, toggleHidden, validHomeLayout, type HomeLayout } from '.'

describe('tata letak Beranda (10F)', () => {
  it('validasi: hanya id dikenal, tanpa duplikat', () => {
    expect(validHomeLayout(DEFAULT_LAYOUT)).toBe(true)
    expect(validHomeLayout({ order: ['race', 'race'], hidden: [] })).toBe(false)
    expect(validHomeLayout({ order: ['race', 'nope'], hidden: [] })).toBe(false)
    expect(validHomeLayout({ order: ['race'] })).toBe(false)
    expect(validHomeLayout(null)).toBe(false)
  })
  it('normalisasi: nilai rusak → bawaan; kartu yang belum ada disisipkan di posisi bawaannya', () => {
    expect(normalizeLayout('x')).toEqual(DEFAULT_LAYOUT)
    const l = normalizeLayout({ order: ['month', 'calendar', 'race'], hidden: ['race'] })
    expect(l.order).toHaveLength(DEFAULT_LAYOUT.order.length)
    expect(l.order.slice(0, 4)).toEqual(['month', 'calendar', 'today', 'dash'])
    // 'tiles' (bawaan setelah race) menyusul race
    expect(l.order.indexOf('tiles')).toBe(l.order.indexOf('race') + 1)
    // 11D: dashboard baru ditambahkan → Progres bulanan disembunyikan
    expect(l.hidden.sort()).toEqual(['month', 'race'])
  })
  it('pindah & sembunyikan', () => {
    const o = DEFAULT_LAYOUT.order
    expect(moveCard(o, 0, 2).slice(0, 3)).toEqual(['tiles', 'calendar', 'race'])
    expect(moveCard(o, o.length - 1, -5)[0]).toBe('month')
    expect(moveCard(o, 3, 3)).toEqual(o)
    const h = toggleHidden(DEFAULT_LAYOUT, 'fitness')
    expect(h.hidden).toEqual(['month', 'fitness'])
    expect(toggleHidden(h, 'fitness').hidden).toEqual(['month'])
    expect(sameLayout(DEFAULT_LAYOUT, { order: [...o], hidden: ['month'] })).toBe(true)
    expect(sameLayout(DEFAULT_LAYOUT, h)).toBe(false)
  })
  it('ikut cadangan; dipulihkan hanya bila perangkat belum mengatur; terhapus oleh Hapus semua', async () => {
    const src = new StudioDB(`l-${newId()}`)
    await src.open()
    const mine: HomeLayout = { order: moveCard(DEFAULT_LAYOUT.order, 2, 0), hidden: ['fitness'] }
    await src.settings.put({ id: HOME_LAYOUT_KEY, key: HOME_LAYOUT_KEY, value: mine })
    const file = await buildBackup(src, { landmarks: false })
    expect(file.data.homeLayout).toEqual(mine)
    const dst = new StudioDB(`l2-${newId()}`)
    await dst.open()
    await importBackup(dst, JSON.stringify(file))
    expect((await dst.settings.get(HOME_LAYOUT_KEY))?.value).toEqual(mine)
    // sudah ada → tidak ditimpa
    const other: HomeLayout = { order: [...DEFAULT_LAYOUT.order], hidden: ['race'] }
    await dst.settings.put({ id: HOME_LAYOUT_KEY, key: HOME_LAYOUT_KEY, value: other })
    await importBackup(dst, JSON.stringify(file))
    expect((await dst.settings.get(HOME_LAYOUT_KEY))?.value).toEqual(other)
    // nilai rusak di file diabaikan
    await clearAllData(dst)
    await importBackup(dst, JSON.stringify({ ...file, data: { ...file.data, homeLayout: { order: ['zzz'], hidden: [] } } }))
    expect(await dst.settings.get(HOME_LAYOUT_KEY)).toBeUndefined()
    for (const d of [src, dst]) {
      d.close()
      await d.delete()
    }
  })
})

describe('nomor tampil (10H)', () => {
  it('kartu tersembunyi / tanpa isi tidak dinomori; nomor = posisi di Beranda', () => {
    const avail = { dash: false, family: false, challenge: false, race: false, tiles: true, calendar: true, today: false, volume: true, zones: false, weekly: true, fitness: true, month: true } as const
    const nums = shownNumbers({ order: ['race', 'tiles', 'calendar', 'today', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: ['weekly'] }, avail)
    expect([...nums.values()]).toEqual([null, 1, 2, null, 3, null, null, 4, 5])
  })
})

describe('migrasi tata letak 0.10.8 → 10I (Minggu ini + Mileage bulanan = Volume lari)', () => {
  it('kartu gabungan menempati posisi kartu lama pertama; urutan lain dipertahankan', () => {
    const old = { order: ['month', 'tiles', 'calendar', 'monthly', 'race', 'today', 'week', 'weekly', 'fitness'], hidden: ['week'] }
    expect(validHomeLayout(old)).toBe(true)
    expect(normalizeLayout(old)).toEqual({ order: ['month', 'tiles', 'calendar', 'volume', 'zones', 'race', 'today', 'dash', 'family', 'challenge', 'weekly', 'fitness'], hidden: ['month'] })
  })
  it('tersembunyi hanya bila kedua kartu asal disembunyikan', () => {
    expect(normalizeLayout({ order: ['week', 'monthly', 'race'], hidden: ['week', 'monthly', 'race'] }).hidden.sort()).toEqual(['month', 'race', 'volume'])
  })
  it('tata letak baru tidak diubah', () => {
    const now = { order: ['volume', 'race'], hidden: [] }
    expect(migrateLayout(now)).toBe(now)
  })
})

describe('kartu baru Zona HR (10J)', () => {
  it('tata letak tersimpan 10I mendapat kartu Zona HR tepat setelah Volume lari, urutan pengguna dipertahankan', () => {
    const saved = { order: ['calendar', 'volume', 'race', 'tiles', 'today', 'weekly', 'fitness', 'month'], hidden: ['fitness'] }
    expect(normalizeLayout(saved)).toEqual({ order: ['calendar', 'volume', 'zones', 'race', 'tiles', 'today', 'dash', 'family', 'challenge', 'weekly', 'fitness', 'month'], hidden: ['fitness', 'month'] })
  })
})

describe('kartu baru Progres lari (11D)', () => {
  it('bawaan: dashboard setelah Latihan hari ini (layar pertama tetap), Progres bulanan tersembunyi', () => {
    expect(DEFAULT_LAYOUT.order.indexOf('dash')).toBe(DEFAULT_LAYOUT.order.indexOf('today') + 1)
    expect(DEFAULT_LAYOUT.hidden).toEqual(['month'])
  })
  it('tata letak lama: dashboard disisipkan setelah Latihan hari ini & Progres bulanan disembunyikan sekali', () => {
    const saved = { order: ['race', 'tiles', 'calendar', 'today', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: [] }
    expect(normalizeLayout(saved)).toEqual({ order: ['race', 'tiles', 'calendar', 'today', 'dash', 'family', 'challenge', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: ['month'] })
  })
  it('sesudah disimpan dengan dashboard: pilihan pengguna untuk Progres bulanan dipertahankan', () => {
    const mine = { order: ['race', 'dash', 'family', 'tiles', 'calendar', 'today', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: [] }
    // Paket C: kartu Tantangan baru disisipkan setelah Keluarga, pilihan lain tetap
    expect(normalizeLayout(mine)).toEqual({ ...mine, order: ['race', 'dash', 'family', 'challenge', 'tiles', 'calendar', 'today', 'volume', 'zones', 'weekly', 'fitness', 'month'] })
  })
})

describe('kartu baru Keluarga (11E)', () => {
  it('bawaan tepat setelah Progres lari; tata letak 11D mendapatnya di posisi itu tanpa mengubah pilihan lain', () => {
    expect(DEFAULT_LAYOUT.order.indexOf('family')).toBe(DEFAULT_LAYOUT.order.indexOf('dash') + 1)
    const saved = { order: ['dash', 'race', 'tiles', 'calendar', 'today', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: ['zones'] }
    expect(normalizeLayout(saved)).toEqual({ order: ['dash', 'family', 'challenge', 'race', 'tiles', 'calendar', 'today', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: ['zones'] })
  })
})
