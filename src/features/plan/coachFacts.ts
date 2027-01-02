/** 12B: baca data asesmen coach dari HP (VDOT, zona HR, kadens, cedera, PAR-Q, umur). Tidak dikirim ke mana pun. */
import { useEffect, useState } from 'react'
import { listInjuries, listParq, injuryName, isActive, parqHasYes, sortParq } from '../../modules/health'
import { bestSegments } from '../../modules/insights'
import { streamCadence } from '../../modules/metronome'
import { estimateVdot } from '../../modules/physio'
import type { CoachFacts } from '../../modules/plan'
import { ageOn, BODY_KEY, validBody } from '../../modules/profile'
import { getDb, getSetting } from '../../modules/storage'
import type { PlanStart } from '../../modules/storage/types'
import { loadPhysioBase } from '../physio/load'
import { DAY_MS as DAY } from '../../lib/dates'


export async function loadCoachFacts(today: string, start: PlanStart): Promise<CoachFacts> {
  const db = getDb()
  const [base, injuries, parq, bodyRaw] = await Promise.all([loadPhysioBase(today), listInjuries(db), listParq(db), getSetting<unknown>(db, BODY_KEY, null)])
  const todayMs = Date.parse(`${today}T00:00:00Z`)
  const runs = base.activities.filter((a) => a.date <= today)
  const segments = bestSegments(base.streams, todayMs - 42 * DAY)
  const v = estimateVdot({ activities: runs, types: base.types, segments, asOf: today, maxHr: base.settings.maxHr, ageMax: base.settings.ageMax })
  const from = new Date(todayMs - 28 * DAY).toISOString().slice(0, 10)
  const recent = new Set(runs.filter((a) => a.date >= from).map((a) => a.id))
  const cads = base.streams.filter((s) => recent.has(s.activityId)).map(streamCadence).filter((c): c is number => c !== null)
  const lastParq = sortParq(parq).filter((r) => r.date <= today).at(-1)
  const body = validBody(bodyRaw) ? bodyRaw : null
  return {
    start,
    vdot: v ? { value: Math.round(v.value * 10) / 10, confidence: v.confidence } : null,
    zoneBounds: base.zones ? [...base.zones.bounds] : null,
    maxHr: base.maxHr.value,
    cadence: cads.length ? Math.round(cads.reduce((s, c) => s + c, 0) / cads.length) : null,
    injuries: injuries.filter(isActive).map((i) => i.label.trim() || injuryName(i)),
    parqYes: lastParq ? parqHasYes(lastParq) : null,
    age: body ? ageOn(body.birthDate, today) : null,
  }
}

/** Muat sekali saat wizard dibuka; null selama memuat. Gagal → fakta kosong (coach tetap jalan dengan titik awal). */
export function useCoachFacts(today: string, start: PlanStart, enabled: boolean): CoachFacts | null {
  const [facts, setFacts] = useState<CoachFacts | null>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    loadCoachFacts(today, start)
      .catch((): CoachFacts => ({ start, vdot: null, zoneBounds: null, maxHr: null, cadence: null, injuries: [], parqYes: null, age: null }))
      .then((f) => {
        if (alive) setFacts(f)
      })
    return () => {
      alive = false
    }
  }, [today, start, enabled])
  return facts
}
