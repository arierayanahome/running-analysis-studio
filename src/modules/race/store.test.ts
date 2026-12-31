import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, StudioDB } from '../storage/db'
import { RACE_PLANS_KEY, toggleChecked, updateRacePlan, type RacePlans } from '.'

let db: StudioDB
beforeEach(async () => {
  db = new StudioDB(`rs-${newId()}`)
  await db.open()
})
afterEach(async () => {
  db.close()
  await db.delete()
})
const plans = async () => (await db.settings.get(RACE_PLANS_KEY))?.value as RacePlans

describe('audit 31 Des nomor 9 (0.11.28): simpan rencana lomba dari data terbaru', () => {
  it('ketukan beruntun tanpa menunggu: tidak ada yang hilang', async () => {
    await db.settings.put({ id: RACE_PLANS_KEY, key: RACE_PLANS_KEY, value: { other: { strategy: 'even', checked: ['x'], activityId: null } } })
    await Promise.all([updateRacePlan(db, 'r', toggleChecked('a')), updateRacePlan(db, 'r', toggleChecked('b')), updateRacePlan(db, 'r', { strategy: 'negative' }), updateRacePlan(db, 'r', { heat: 2 })])
    const p = await plans()
    expect([...p.r!.checked].sort()).toEqual(['a', 'b'])
    expect(p.r).toMatchObject({ strategy: 'negative', heat: 2, activityId: null })
    expect(p.other!.checked).toEqual(['x']) // lomba lain tidak tersentuh
  })
  it('centang dua kali = batal centang', async () => {
    await updateRacePlan(db, 'r', toggleChecked('a'))
    await updateRacePlan(db, 'r', toggleChecked('a'))
    expect((await plans()).r!.checked).toEqual([])
  })
})
