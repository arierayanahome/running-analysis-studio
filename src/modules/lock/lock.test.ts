import { describe, expect, it } from 'vitest'
import { b64url, checkPin, clearUnlocked, lockoutMs, makeLock, markUnlocked, stillUnlocked, unb64url, UNLOCK_SESSION_KEY, userVerified, validLock, validPin, weakPin } from '.'

describe('kunci aplikasi (11F)', () => {
  it('PIN 6 angka; PIN lemah dikenali', () => {
    expect(validPin('123456')).toBe(true)
    expect(validPin('12345')).toBe(false)
    expect(validPin('12345a')).toBe(false)
    expect(weakPin('111111')).toBe(true)
    expect(weakPin('123456')).toBe(true)
    expect(weakPin('654321')).toBe(true)
    expect(weakPin('890123')).toBe(true)
    expect(weakPin('271828')).toBe(false)
  })

  it('PIN tidak disimpan, hanya hash bergaram; cek benar/salah', async () => {
    const l = await makeLock('271828', null, 2000)
    expect(JSON.stringify(l)).not.toContain('271828')
    expect(await checkPin(l, '271828')).toBe(true)
    expect(await checkPin(l, '271829')).toBe(false)
    expect(await checkPin(l, 'abc')).toBe(false)
    const l2 = await makeLock('271828', null, 2000)
    expect(l2.salt).not.toBe(l.salt)
    expect(l2.hash).not.toBe(l.hash)
    await expect(makeLock('12')).rejects.toThrow()
  })

  it('setelan rusak ditolak', async () => {
    const l = await makeLock('271828', 'abc_-1', 2000)
    expect(validLock(l)).toEqual(l)
    expect(validLock(null)).toBeNull()
    expect(validLock({ ...l, v: 2 })).toBeNull()
    expect(validLock({ ...l, iterations: 1 })).toBeNull()
    expect(validLock({ ...l, hash: 'a b' })).toBeNull()
    expect(validLock({ ...l, credId: 'x y' })?.credId).toBeNull()
  })

  it('jeda setelah salah berulang', () => {
    expect(lockoutMs(4)).toBe(0)
    expect(lockoutMs(5)).toBe(30_000)
    expect(lockoutMs(6)).toBe(60_000)
    expect(lockoutMs(20)).toBe(15 * 60_000)
  })

  it('base64url & bit UV', () => {
    const u = new Uint8Array([0, 255, 62, 63, 128])
    expect(unb64url(b64url(u))).toEqual(u)
    const auth = new Uint8Array(37)
    expect(userVerified(auth)).toBe(false)
    auth[32] = 0x05
    expect(userVerified(auth)).toBe(true)
  })
})

describe('sesi terbuka bertahan saat muat ulang (11H)', () => {
  const mem = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
  }
  it('muat ulang < 1 menit setelah aktif → tetap terbuka; lebih lama / dikunci → minta PIN', () => {
    const s = mem()
    expect(stillUnlocked(s, 1000)).toBe(false)
    markUnlocked(s, 1000)
    expect(stillUnlocked(s, 1000 + 59_000)).toBe(true)
    expect(stillUnlocked(s, 1000 + 60_000)).toBe(false)
    expect(stillUnlocked(s, 500)).toBe(false)
    clearUnlocked(s)
    expect(stillUnlocked(s, 1000)).toBe(false)
    expect(stillUnlocked(null, 1000)).toBe(false)
    s.setItem(UNLOCK_SESSION_KEY, 'abc')
    expect(stillUnlocked(s, 1000)).toBe(false)
  })
})
