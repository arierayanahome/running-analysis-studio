import { describe, expect, it } from 'vitest'
import type { PlanWorkout } from '../storage/types'
import { activeWeekMode, applyWeekMode, buildEdit, blankSession, canMove, daysWithout, easyKmOf, editKindOf, effectiveStatus, isHard, missedMoveDay, moveDays, moveSession, moveTo, pacesFrom, restoreOriginal, sessionNote, suggestMoveDay, undoWeekMode, visibleRows, weekWarnings, type EditCtx } from '.'

const WEEK = '2026-12-21' // Senin
const d = (n: number) => `2026-12-${String(21 + n).padStart(2, '0')}`
const w = (id: string, day: number, kind: PlanWorkout['kind'], km: number | null, title = kind === 'quality' ? 'Tempo' : kind === 'long' ? 'Long run' : 'Easy run'): PlanWorkout => ({
  id,
  planId: 'p',
  date: d(day),
  week: WEEK,
  phase: 'build',
  kind,
  title: kind === 'strength' ? 'Strength' : title,
  distanceKm: km,
  durationMin: null,
  paceSec: null,
  effort: '',
  description: 'Pemanasan 2 km santai, 4 km tempo kontinu, pendinginan 1,5 km santai.',
  key: kind === 'quality' || kind === 'long',
  strengthTemplateId: kind === 'strength' ? 'barbell' : null,
  status: 'planned',
})
const CTX: EditCtx = { paces: pacesFrom({ distanceKm: 10, timeSec: 3600, date: '2026-12-01' }), cls: '10K', rp: 330, goal: null, templates: ['hip-leg'] }
// Sen easy, Sel tempo, Kam easy, Sab long, Rab strength
const WEEKWS = [w('e1', 0, 'easy', 5), w('q', 1, 'quality', 8), w('s', 2, 'strength', null), w('e2', 3, 'easy', 5), w('l', 5, 'long', 12)]

describe('12A ubah sesi', () => {
  it('tempo → easy: pace & deskripsi otomatis, rencana awal tersimpan, bisa dikembalikan', () => {
    const e = buildEdit(WEEKWS[1]!, 'easy', 6, null, CTX, 1)
    expect(e).toMatchObject({ kind: 'easy', title: 'Easy run', distanceKm: 6, key: false, paceSec: CTX.paces!.easy })
    expect(e.edit).toMatchObject({ reason: 'manual', rest: false, original: { kind: 'quality', title: 'Tempo', distanceKm: 8 } })
    const again = buildEdit(e, 'interval', 7, null, CTX, 2)
    expect(again.edit!.original.title).toBe('Tempo') // rencana awal tidak tertimpa
    expect(again.title).toBe('Interval')
    expect(editKindOf(again)).toBe('interval')
    const back = restoreOriginal(again)
    expect(back).toEqual(WEEKWS[1])
  })

  it('istirahat: tanpa km, bukan terlewat, bukan sesi berat', () => {
    const r = buildEdit(WEEKWS[1]!, 'rest', null, null, CTX, 1)
    expect(r.distanceKm).toBeNull()
    expect(isHard(r)).toBe(false)
    expect(editKindOf(r)).toBe('rest')
    expect(effectiveStatus(r, undefined, '2026-12-30')).toBe('adjusted')
  })

  it('durasi saja → jarak kosong, durasi tersimpan', () => {
    const e = buildEdit(WEEKWS[0]!, 'easy', null, 40, CTX, 1)
    expect(e.distanceKm).toBeNull()
    expect(e.durationMin).toBe(40)
  })

  it('mode HR: sesi hasil edit ikut dapat rentang HR', () => {
    const ctx: EditCtx = { ...CTX, goal: { intensity: 'hr', hr: { easy: [130, 144], tempo: [145, 158], interval: [158, 170] }, equipment: { home: [], gym: false } } as unknown as EditCtx['goal'] }
    expect(buildEdit(WEEKWS[0]!, 'interval', 7, null, ctx, 1).hrBpm).toEqual([158, 170])
    expect(buildEdit(WEEKWS[1]!, 'easy', 5, null, ctx, 1).hrBpm).toEqual([130, 144])
  })

  it('peringatan: volume > +10% dan sesi berat berurutan', () => {
    const bigger = WEEKWS.map((x) => (x.id === 'e2' ? buildEdit(x, 'easy', 9, null, CTX, 1) : x))
    expect(weekWarnings(bigger).map((x) => x.id)).toEqual(['volume'])
    const clash = WEEKWS.map((x) => (x.id === 'e2' ? buildEdit(x, 'tempo', 6, null, CTX, 1) : x)) // Kam tempo, Sab long: tidak berurutan
    expect(weekWarnings(clash).some((x) => x.id === 'hard')).toBe(false)
    const clash2 = WEEKWS.map((x) => (x.id === 'e1' ? buildEdit(x, 'interval', 5, null, CTX, 1) : x)) // Sen interval + Sel tempo
    expect(weekWarnings(clash2).find((x) => x.id === 'hard')!.text).toMatch(/Interval \(Senin\) dan Tempo \(Selasa\)/)
    expect(weekWarnings(WEEKWS)).toEqual([])
  })

  it('saran pindah sesi berat: hari kosong, tidak bersebelahan sesi berat, ≥ hari ini', () => {
    // tempo Selasa → hari kosong yang tidak menempel long run Sabtu: Rabu (strength saja, bukan lari)
    expect(suggestMoveDay(WEEKWS[1]!, WEEKWS, d(0))).toBe(d(2))
    // hari ini Kamis: Jumat menempel Sabtu (long), Minggu menempel? Minggu sesudah Sabtu → tidak ada
    expect(suggestMoveDay(WEEKWS[1]!, WEEKWS, d(3))).toBeNull()
  })

  it('sesi terlewat → pindah ke hari kosong berikutnya', () => {
    expect(missedMoveDay(WEEKWS[0]!, WEEKWS, d(1))).toBe(d(2))
    expect(missedMoveDay(WEEKWS[0]!, WEEKWS, d(0))).toBeNull() // belum lewat
    const moved = moveTo(WEEKWS[0]!, d(2), 1, 'moved')
    expect(moved.date).toBe(d(2))
    expect(moved.edit).toMatchObject({ reason: 'moved', original: { date: d(0) } })
  })

  it('pindah hari: hari yang bisa dipilih', () => {
    const [e1, , s, e2] = WEEKWS as [PlanWorkout, PlanWorkout, PlanWorkout, PlanWorkout]
    // Kamis (hari ini): Jumat & Minggu kosong, Sabtu = tukar
    expect(moveDays(e2, WEEKWS, d(3))).toEqual([d(4), d(5), d(6)])
    // Senin sudah lewat: hari berisi lari tidak boleh ditukar ke masa lalu
    expect(moveDays(e1, WEEKWS, d(3))).toEqual([d(4), d(6)])
    // strength boleh di hari yang ada lari
    expect(moveDays(s, WEEKWS, d(3))).toEqual([d(3), d(4), d(5), d(6)])
    // hari lomba & lari yang sudah selesai tidak ditukar
    const fixed = [...WEEKWS.filter((x) => x.id !== 'l'), w('r', 5, 'race', 10), { ...w('x', 4, 'easy', 5), status: 'done' as const }]
    expect(moveDays(e2, fixed, d(3))).toEqual([d(6)])
    expect(canMove({ ...e2, status: 'skipped' }, WEEKWS, d(3))).toBe(true)
    expect(canMove(e2, WEEKWS, d(7))).toBe(false) // minggunya sudah habis
    expect(canMove(buildEdit(e2, 'rest', null, null, CTX, 1), WEEKWS, d(3))).toBe(false)
  })

  it('pindah sesi: tukar bila hari itu berisi lari, yang dilewati jadi rencana lagi', () => {
    const [e1, , s, e2, l] = WEEKWS as [PlanWorkout, PlanWorkout, PlanWorkout, PlanWorkout, PlanWorkout]
    expect(moveSession(e2, d(5), WEEKWS, 1).map((x) => [x.id, x.date])).toEqual([['e2', d(5)], ['l', d(3)]])
    expect(moveSession(e2, d(2), WEEKWS, 1).map((x) => [x.id, x.date])).toEqual([['e2', d(2)]]) // Rabu hanya strength
    expect(moveSession(s, d(5), WEEKWS, 1)).toHaveLength(1)
    const [m] = moveSession({ ...e1, status: 'skipped', skip: { reason: 'tired', at: 1 } }, d(4), WEEKWS, 2)
    expect(m).toMatchObject({ date: d(4), status: 'planned', edit: { original: { date: d(0) } } })
    expect(m).not.toHaveProperty('skip')
    expect(moveSession(l, d(6), WEEKWS, 1)[0].distanceKm).toBe(l.distanceKm)
  })

  it('0.11.35: hari asal tetap ada setelah sesi dipindah; hari sebelum program mulai tidak diisi', () => {
    const l = WEEKWS[4]!
    const [moved] = moveSession(l, d(2), WEEKWS, 1)
    const week = WEEKWS.map((x) => (x.id === moved.id ? moved : x))
    expect(daysWithout(WEEK, WEEKWS, WEEK)).not.toContain(l.date)
    expect(daysWithout(WEEK, week, WEEK)).toContain(l.date)
    expect(new Set([...week.map((x) => x.date), ...daysWithout(WEEK, week, WEEK)]).size).toBe(7)
    expect(daysWithout(WEEK, [], d(5))).toEqual([d(5), d(6)])
  })

  it('0.11.35: baris istirahat hilang hanya bila harinya diisi sesi pindahan', () => {
    const rest = buildEdit(w('r', 6, 'easy', 5), 'rest', null, null, CTX, 1)
    const week = [...WEEKWS, rest]
    expect(visibleRows(week)).toEqual(week)
    const [moved] = moveSession(WEEKWS[2]!, d(6), week, 1)
    const after = week.map((x) => (x.id === moved.id ? moved : x))
    expect(visibleRows(after).map((x) => x.id)).not.toContain('r')
    // sesi lain yang memang di hari itu (bukan pindahan) tidak menyembunyikan
    expect(visibleRows([...week, w('s9', 6, 'strength', null)]).map((x) => x.id)).toContain('r')
    // sudah ditandai pengguna → tetap tampil
    expect(visibleRows(after.map((x) => (x.id === 'r' ? { ...x, status: 'done' as const } : x))).map((x) => x.id)).toContain('r')
  })

  it('0.11.36: sesi tambahan di hari kosong: rencana awal istirahat, volume dihitung sebagai tambahan', () => {
    const blank = blankSession('n', d(6), WEEKWS)
    expect(blank).toMatchObject({ date: d(6), week: WEEK, planId: 'p', added: true, edit: { rest: true } })
    const easy = buildEdit(blank, 'easy', easyKmOf(WEEKWS), null, CTX, 1)
    expect(easy).toMatchObject({ kind: 'easy', title: 'Easy run', distanceKm: 5, added: true, edit: { rest: false, original: { title: 'Istirahat', distanceKm: null } } })
    expect(effectiveStatus(easy, undefined, d(0))).toBe('planned')
    expect(weekWarnings([...WEEKWS, easy]).map((x) => x.id)).toContain('volume')
    expect(easyKmOf([])).toBe(3)
  })

  it('mode minggu sibuk: 1 sesi berat, easy −40%, long −30%, strength maks 1', () => {
    const ws = [...WEEKWS, w('q2', 3, 'quality', 8, 'Interval'), w('s2', 4, 'strength', null)].filter((x) => x.id !== 'e2')
    const ch = applyWeekMode('busy', ws, d(0), CTX, 1)
    const by = new Map(ch.map((x) => [x.id, x]))
    expect(by.has('q')).toBe(false) // sesi berat pertama dipertahankan
    expect(by.get('q2')).toMatchObject({ kind: 'easy' })
    expect(by.get('e1')!.distanceKm).toBe(3)
    expect(by.get('l')!.distanceKm).toBe(8.5)
    expect(by.get('s2')!.edit!.rest).toBe(true)
    const after = ws.map((x) => by.get(x.id) ?? x)
    expect(activeWeekMode(after)).toBe('busy')
    expect(undoWeekMode(after).find((x) => x.id === 'q2')).toEqual(ws.find((x) => x.id === 'q2'))
  })

  it('batalkan mode tidak membatalkan sesi yang dipindah sebelumnya', () => {
    const movedL = moveTo(WEEKWS[4]!, d(6), 1, 'moved')
    const week = WEEKWS.map((x) => (x.id === 'l' ? movedL : x))
    const sick = applyWeekMode('sick', week, d(2), CTX, 2)
    const l = sick.find((x) => x.id === 'l')!
    expect(l.edit!.rest).toBe(true)
    expect(l.edit!.prev).toEqual(movedL)
    const after = week.map((x) => sick.find((y) => y.id === x.id) ?? x)
    const undone = undoWeekMode(after)
    expect(undone.find((x) => x.id === 'l')).toEqual(movedL) // tetap di hari pindahan
    expect(undone.find((x) => x.id === 'e2')).toEqual(WEEKWS[3]) // yang belum pernah diubah → rencana awal
  })

  it('audit 31 Des: pindah → minggu sibuk → tandai selesai → batalkan mode: status selesai tetap', () => {
    const movedL = moveTo(WEEKWS[4]!, d(6), 1, 'moved')
    const week = WEEKWS.map((x) => (x.id === 'l' ? movedL : x))
    const busy = applyWeekMode('busy', week, d(0), CTX, 2)
    const l = busy.find((x) => x.id === 'l')!
    expect(l.edit!.prev).toEqual(movedL)
    const done = { ...l, status: 'done' as const }
    const skipped = { ...busy.find((x) => x.id === 'e1')!, status: 'skipped' as const, skip: { reason: 'tired' as const, at: 3 } }
    const after = week.map((x) => (x.id === 'l' ? done : x.id === 'e1' ? skipped : (busy.find((y) => y.id === x.id) ?? x)))
    const undone = undoWeekMode(after)
    const ul = undone.find((x) => x.id === 'l')!
    expect(ul).toMatchObject({ date: d(6), status: 'done' }) // tetap di hari pindahan & tetap selesai
    expect(ul.edit!.reason).toBe('moved')
    expect(undone.find((x) => x.id === 'e1')).toMatchObject({ status: 'skipped', skip: { reason: 'tired' } })
  })

  it('digeser lalu digeser balik: kedua sesi kembali tanpa tanda edit; yang isinya diubah tetap bertanda', () => {
    const e2 = WEEKWS[3]!
    const l = WEEKWS[4]!
    const swapped = moveSession(e2, l.date, WEEKWS, 1)
    expect(swapped.every((x) => x.edit)).toBe(true)
    const week = WEEKWS.map((x) => swapped.find((y) => y.id === x.id) ?? x)
    expect(moveSession(swapped[0], e2.date, week, 2)).toEqual([e2, l])
    const shorter = buildEdit(e2, 'easy', 3, null, CTX, 1)
    expect(moveTo(moveTo(shorter, d(4), 2), e2.date, 3).edit!.original.distanceKm).toBe(5)
    const rest = buildEdit(e2, 'rest', null, null, CTX, 1)
    expect(moveTo(moveTo(rest, d(4), 2), e2.date, 3).edit!.rest).toBe(true)
  })

  it('mode sakit: sisa minggu istirahat; liburan: berat jadi easy, strength core', () => {
    const sick = applyWeekMode('sick', WEEKWS, d(2), CTX, 1)
    expect(sick.map((x) => x.id)).toEqual(['s', 'e2', 'l'])
    expect(sick.every((x) => x.edit!.rest && x.edit!.reason === 'sick')).toBe(true)
    const hol = applyWeekMode('holiday', WEEKWS, d(0), CTX, 1)
    expect(hol.find((x) => x.id === 'q')!.kind).toBe('easy')
    expect(hol.find((x) => x.id === 's')!.strengthTemplateId).toBe('core')
    // sesi yang sudah selesai tidak diubah
    expect(applyWeekMode('sick', WEEKWS, d(0), CTX, 1, new Set(['e1'])).some((x) => x.id === 'e1')).toBe(false)
  })

  it('catatan coach: tujuan + pemanasan/inti/pendinginan', () => {
    const n = sessionNote(WEEKWS[1]!)!
    expect(n.purpose).toMatch(/ambang laktat/)
    expect(n.steps.map((s) => s[0])).toEqual(['Pemanasan', 'Inti', 'Pendinginan'])
    expect(n.steps[1]![1]).toBe('4 km tempo kontinu')
    expect(sessionNote(WEEKWS[0]!)!.steps[1]![1]).toMatch(/5 km santai/)
  })
})
