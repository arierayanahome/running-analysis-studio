import { describe, expect, it } from 'vitest'
import { buildBackup, clearAllData, importBackup } from '../backup'
import { newId, StudioDB } from '../storage/db'
import { DEFAULT_LAYOUT, migrateLayout, HOME_LAYOUT_KEY, moveCard, normalizeLayout, sameLayout, shownNumbers, toggleHidden, validHomeLayout, type HomeLayout } from '.'

describe('tata letak Beranda (10F)', () => {
  it('validasi: hanya id dikenal, tanpa duplikat', () => {
    expect(validHomeLayout(DEFAULT_LAYOUT)).toBe(true)
    expect(validHomeLayout({ order: ['tiles', 'tiles'], hidden: [] })).toBe(false)
    expect(validHomeLayout({ order: ['tiles', 'nope'], hidden: [] })).toBe(false)
    expect(validHomeLayout({ order: ['tiles'] })).toBe(false)
    expect(validHomeLayout(null)).toBe(false)
  })
  it('normalisasi: nilai rusak → bawaan; kartu yang belum ada disisipkan di posisi bawaannya', () => {
    expect(normalizeLayout('x')).toEqual(DEFAULT_LAYOUT)
    const l = normalizeLayout({ order: ['month', 'calendar', 'zones'], hidden: ['zones'] })
    expect(l.order).toHaveLength(DEFAULT_LAYOUT.order.length)
    expect(l.order.slice(0, 5)).toEqual(['tiles', 'month', 'calendar', 'family', 'challenge'])
    // 'weekly' (bawaan setelah zones) menyusul zones
    expect(l.order.indexOf('weekly')).toBe(l.order.indexOf('zones') + 1)
    // Paket H: tanpa kartu Progres lari, pilihan Progres bulanan tidak diubah
    expect(l.hidden.sort()).toEqual(['zones'])
  })
  it('pindah & sembunyikan', () => {
    const o = DEFAULT_LAYOUT.order
    expect(moveCard(o, 0, 2).slice(0, 3)).toEqual(['calendar', 'family', 'tiles'])
    expect(moveCard(o, o.length - 1, -5)[0]).toBe('month')
    expect(moveCard(o, 3, 3)).toEqual(o)
    const h = toggleHidden(DEFAULT_LAYOUT, 'weekly')
    expect(h.hidden).toEqual(['month', 'weekly'])
    expect(toggleHidden(h, 'weekly').hidden).toEqual(['month'])
    expect(sameLayout(DEFAULT_LAYOUT, { order: [...o], hidden: ['month'] })).toBe(true)
    expect(sameLayout(DEFAULT_LAYOUT, h)).toBe(false)
  })
  it('ikut cadangan; dipulihkan hanya bila perangkat belum mengatur; terhapus oleh Hapus semua', async () => {
    const src = new StudioDB(`l-${newId()}`)
    await src.open()
    const mine: HomeLayout = { order: moveCard(DEFAULT_LAYOUT.order, 2, 0), hidden: ['weekly'] }
    await src.settings.put({ id: HOME_LAYOUT_KEY, key: HOME_LAYOUT_KEY, value: mine })
    const file = await buildBackup(src, { landmarks: false })
    expect(file.data.homeLayout).toEqual(mine)
    const dst = new StudioDB(`l2-${newId()}`)
    await dst.open()
    await importBackup(dst, JSON.stringify(file))
    expect((await dst.settings.get(HOME_LAYOUT_KEY))?.value).toEqual(mine)
    // sudah ada → tidak ditimpa
    const other: HomeLayout = { order: [...DEFAULT_LAYOUT.order], hidden: ['tiles'] }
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
    const avail = { family: false, challenge: false, tiles: true, calendar: true, volume: true, zones: false, weekly: true, month: true } as const
    const nums = shownNumbers({ order: ['family', 'tiles', 'calendar', 'challenge', 'volume', 'zones', 'weekly', 'month'], hidden: ['weekly'] }, avail)
    expect([...nums.values()]).toEqual([null, 1, 2, null, 3, null, null, 4])
  })
})

describe('migrasi tata letak 0.10.8 → 10I (Minggu ini + Mileage bulanan = Volume lari)', () => {
  it('kartu gabungan menempati posisi kartu lama pertama; urutan lain dipertahankan', () => {
    const old = { order: ['month', 'tiles', 'calendar', 'monthly', 'race', 'today', 'week', 'weekly', 'fitness'], hidden: ['week'] }
    expect(validHomeLayout(old)).toBe(true)
    expect(normalizeLayout(old)).toEqual({ order: ['month', 'tiles', 'calendar', 'family', 'challenge', 'volume', 'zones', 'weekly'], hidden: [] })
  })
  it('tersembunyi hanya bila kedua kartu asal disembunyikan', () => {
    expect(normalizeLayout({ order: ['week', 'monthly', 'tiles'], hidden: ['week', 'monthly', 'tiles'] }).hidden.sort()).toEqual(['tiles', 'volume'])
  })
  it('tata letak baru tidak diubah', () => {
    const now = { order: ['volume', 'tiles'], hidden: [] }
    expect(migrateLayout(now)).toBe(now)
  })
})

describe('kartu baru Zona HR (10J)', () => {
  it('tata letak tersimpan 10I mendapat kartu Zona HR tepat setelah Volume lari, urutan pengguna dipertahankan', () => {
    const saved = { order: ['calendar', 'volume', 'tiles', 'weekly', 'fitness', 'month'], hidden: ['fitness'] }
    expect(normalizeLayout(saved)).toEqual({ order: ['calendar', 'family', 'challenge', 'volume', 'zones', 'tiles', 'weekly', 'month'], hidden: [] })
  })
})

describe('kartu Progres lari keluar dari Beranda (Paket H)', () => {
  it('bawaan tanpa dashboard; Progres bulanan tetap tersembunyi; Keluarga setelah kalender', () => {
    expect(DEFAULT_LAYOUT.order).not.toContain('dash')
    expect(DEFAULT_LAYOUT.hidden).toEqual(['month'])
    expect(DEFAULT_LAYOUT.order.indexOf('family')).toBe(DEFAULT_LAYOUT.order.indexOf('calendar') + 1)
  })
  it('tata letak tersimpan dengan dashboard: id dibuang, urutan & pilihan lain tetap', () => {
    const mine = { order: ['race', 'dash', 'family', 'challenge', 'tiles', 'calendar', 'today', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: ['dash', 'zones'] }
    expect(validHomeLayout(mine)).toBe(true)
    expect(normalizeLayout(mine)).toEqual({ order: ['family', 'challenge', 'tiles', 'calendar', 'volume', 'zones', 'weekly', 'month'], hidden: ['zones'] })
  })
  it('tata letak 11D tanpa Keluarga: Keluarga & Tantangan disisipkan di posisi bawaannya', () => {
    const saved = { order: ['dash', 'race', 'tiles', 'calendar', 'today', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: ['zones'] }
    expect(normalizeLayout(saved)).toEqual({ order: ['tiles', 'calendar', 'family', 'challenge', 'volume', 'zones', 'weekly', 'month'], hidden: ['zones'] })
  })
})

describe('Hari ini & Status lomba tetap di atas (Paket R)', () => {
  it('bawaan tanpa race/today', () => {
    expect(DEFAULT_LAYOUT.order).not.toContain('race')
    expect(DEFAULT_LAYOUT.order).not.toContain('today')
  })
  it('tata letak tersimpan: race & today dibuang (juga dari tersembunyi), urutan & pilihan lain tetap', () => {
    const mine = { order: ['tiles', 'race', 'calendar', 'today', 'family', 'challenge', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: ['race', 'fitness'] }
    expect(validHomeLayout(mine)).toBe(true)
    expect(normalizeLayout(mine)).toEqual({ order: ['tiles', 'calendar', 'family', 'challenge', 'volume', 'zones', 'weekly', 'month'], hidden: [] })
  })
})

describe('Kondisi lari masuk ke Volume lari (Paket S)', () => {
  it('bawaan 8 kartu tanpa fitness', () => {
    expect(DEFAULT_LAYOUT.order).toEqual(['tiles', 'calendar', 'family', 'challenge', 'volume', 'zones', 'weekly', 'month'])
  })
  it('Volume disembunyikan tapi Kondisi lari tampil → Volume tampil', () => {
    const mine = { order: ['tiles', 'calendar', 'family', 'challenge', 'volume', 'zones', 'weekly', 'fitness', 'month'], hidden: ['volume', 'month'] }
    expect(validHomeLayout(mine)).toBe(true)
    expect(normalizeLayout(mine)).toEqual({ order: ['tiles', 'calendar', 'family', 'challenge', 'volume', 'zones', 'weekly', 'month'], hidden: ['month'] })
  })
  it('keduanya disembunyikan → Volume tetap tersembunyi', () => {
    const mine = { order: ['tiles', 'volume', 'fitness', 'month'], hidden: ['volume', 'fitness'] }
    expect(normalizeLayout(mine).hidden).toContain('volume')
  })
  it('Kondisi lari di atas Volume → Volume naik ke posisinya', () => {
    const mine = { order: ['fitness', 'tiles', 'calendar', 'family', 'challenge', 'volume', 'zones', 'weekly', 'month'], hidden: [] }
    expect(normalizeLayout(mine).order).toEqual(['volume', 'tiles', 'calendar', 'family', 'challenge', 'zones', 'weekly', 'month'])
  })
})
