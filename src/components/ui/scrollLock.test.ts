import { beforeEach, describe, expect, it } from 'vitest'
import { healScrollLock, lockScroll, scrollLockCount } from './scrollLock'

const body = { style: { overflow: '' } }
;(globalThis as unknown as { document: unknown }).document = { body }

describe('kunci gulir lembar (0.11.17)', () => {
  beforeEach(() => {
    body.style.overflow = ''
  })

  it('satu lembar: kunci lalu buka', () => {
    const r = lockScroll()
    expect(body.style.overflow).toBe('hidden')
    r()
    expect(body.style.overflow).toBe('')
  })

  it('dua lembar bertumpuk, yang BAWAH tertutup lebih dulu → tetap bisa digulir di akhir (bug lama: terkunci)', () => {
    const bawah = lockScroll()
    const atas = lockScroll()
    bawah()
    expect(body.style.overflow).toBe('hidden') // lembar atas masih terbuka
    atas()
    expect(body.style.overflow).toBe('')
    expect(scrollLockCount()).toBe(0)
  })

  it('urutan normal & tiga lembar acak', () => {
    const a = lockScroll()
    const b = lockScroll()
    const c = lockScroll()
    b()
    a()
    expect(body.style.overflow).toBe('hidden')
    c()
    expect(body.style.overflow).toBe('')
  })

  it('pelepas dipanggil dua kali tidak merusak hitungan', () => {
    const a = lockScroll()
    const b = lockScroll()
    a()
    a()
    expect(body.style.overflow).toBe('hidden')
    b()
    expect(body.style.overflow).toBe('')
  })

  it('jaring pengaman: tidak ada lembar tetapi terkunci → dibuka; ada lembar → dibiarkan', () => {
    body.style.overflow = 'hidden'
    healScrollLock()
    expect(body.style.overflow).toBe('')
    const r = lockScroll()
    healScrollLock()
    expect(body.style.overflow).toBe('hidden')
    r()
  })

  it('nilai overflow lain sebelum dikunci dikembalikan', () => {
    body.style.overflow = 'auto'
    const r = lockScroll()
    r()
    expect(body.style.overflow).toBe('auto')
  })
})
