import { expect, it } from 'vitest'
import { isIos } from './storage'

it('0.11.47 isIos: iPhone & iPad (MacIntel bersentuh); bukan Android/Mac', () => {
  expect(isIos({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 })).toBe(true)
  expect(isIos({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true)
  expect(isIos({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false)
  expect(isIos({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 7)', platform: 'Linux armv8l', maxTouchPoints: 5 })).toBe(false)
})
