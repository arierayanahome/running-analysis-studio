/**
 * Uji end-to-end perbaikan audit Beranda, Lari & Latihan (0.11.37) — Pixel 7, data sintetis.
 * Prasyarat: `npm run build` lalu `npx vite preview --port 4173`
 * Jalankan:  NODE_PATH=$(npm root -g) node scripts/auditlatihan-test.mjs [outDir]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const B = process.env.BASE_URL ?? 'http://localhost:4173'
const S = resolve(process.argv[2] ?? 'test-results/auditlatihan')
mkdirSync(S, { recursive: true })
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`) }
const W=(id,date,kind,title,km,o={},rest=false)=>{const b={date,kind,title,distanceKm:km,durationMin:null,paceSec:null,effort:'Santai',description:'',key:kind==='long',strengthTemplateId:kind==='strength'?'hip-leg':null};return{...b,id,planId:'pp',week:'2026-12-28',phase:'base',status:'planned',...(rest?{title:'Istirahat',distanceKm:null,edit:{original:b,reason:'manual',rest:true,at:1}}:{}),...o}}
const ws=[W('tue','2026-12-29','easy','Easy run',5),W('wed','2026-12-30','easy','Easy run',6),W('s1','2026-12-28','strength','Strength',null),W('fri','2027-01-01','easy','Easy run',5),W('s2','2027-01-01','strength','Strength',null,{},true),W('sat','2027-01-02','easy','Easy run',4,{},true),W('sun','2027-01-03','long','Long run',8.5)]
const run=(id,date,km)=>({id,source:'strava',dedupeKey:id,name:`Lari ${id}`,sport:'run',sportRaw:'Run',startTime:Date.parse(`${date}T06:00:00+07:00`),date,distanceKm:km,movingSec:km*400,elapsedSec:km*400,elevationGainM:0,avgHr:140,maxHr:160,importedAt:1,checkedAt:1})
const acts=[run('a','2026-12-29',5),run('b','2026-12-31',6),run('c','2027-01-01',5)]
const plan={id:'pp',status:'active',createdAt:1,updatedAt:1,startDate:'2026-12-28',races:[{id:'r1',name:'Lomba Uji',date:'2027-01-17',distanceKm:5,targetSec:1800,goal:'pb'}],settings:{runDays:[1,2,4,6],longRunDay:6,strengthPerWeek:1,recoveryEvery:4,strengthTemplates:['hip-leg']},start:{weeklyKm:20,longestKm:10,runsPerWeek:3,ref:null,source:'manual'},evaluatedWeeks:['2026-12-28'],holds:[]}
const st=[{id:'st1',date:'2026-12-20',startedAt:1,finishedAt:60001,templateId:'hip-leg',name:'Uji',entries:[],rpe:5,notes:''}]
const j=(id,date,act,rpe)=>({id,date,distance:null,averagePace:null,averageHeartRate:null,maxHeartRate:null,cadence:null,rpe,bodyCondition:'',notes:'',sessionId:null,activityId:act})
const js=[j('j1','2026-12-29','a',3),j('j2','2026-12-31','b',4),j('j3','2027-01-01','c',4)]
const br=await chromium.launch(); const cx=await br.newContext({...devices['Pixel 7'],timezoneId:'Asia/Jakarta',locale:'id-ID'}); const p=await cx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(String(e)))
await p.clock.setFixedTime(new Date('2027-01-01T17:57:00+07:00'))
await p.goto(B+'/#training/plan'); await p.waitForTimeout(800)
await p.evaluate(({plan,ws,acts,st,js})=>new Promise(r=>{const q=indexedDB.open('running-analysis-studio');q.onsuccess=()=>{const d=q.result,t=d.transaction(['activities','trainingPlans','planWorkouts','strengthSessions','performanceJournal'],'readwrite');t.objectStore('trainingPlans').put(plan);for(const[s,a]of[['planWorkouts',ws],['activities',acts],['strengthSessions',st],['performanceJournal',js]])a.forEach(x=>t.objectStore(s).put(x));t.oncomplete=()=>{d.close();r()}}}),{plan,ws,acts,st,js})
const txt=async(s)=>{const l=p.locator(s);return (await l.count())?(await l.first().innerText()).replace(/\s+/g,' ').slice(0,420):null}
const go=async h=>{await p.goto(B+'/#'+h);await p.reload();await p.waitForTimeout(1300)}

const count = (s) => p.evaluate((s) => new Promise((r) => { const q = indexedDB.open('running-analysis-studio'); q.onsuccess = () => { const c = q.result.transaction(s).objectStore(s).getAll(); c.onsuccess = () => { q.result.close(); r(c.result) } } }), s)

await go('training/plan')
check('Jadwal: strength yang diistirahatkan tidak dihitung', /strength 0\/1/.test(await p.locator('body').innerText()))
await go('runs')
const head = await txt('[data-recap-headline]')
check('Rekap: lari sehari kemudian = dijalani, tanpa terlewat / tambahan', /^3 dari 3/.test(head) && !/terlewat|tambahan/.test(head), head)
await p.locator('[data-recap-more]').click()
check('Rekap: baris sesi menyebut hari larinya', /dijalani Kam/.test(await p.locator('[data-recap-sessions]').innerText()))
await p.screenshot({ path: S + '/rekap.png', fullPage: true })
await go('training/strength')
check('Strength: target dari program (1×)', /0\/1/.test(await txt('[data-strength-week]')), await txt('[data-strength-week]'))
check('Strength: hari istirahat tidak disuruh latihan', !/Jadwal hari ini/.test(await p.locator('body').innerText()))
await p.locator('[aria-label="Hapus sesi Uji"]').click()
await p.locator('[data-strength-delete]').waitFor()
await p.waitForTimeout(400)
await p.screenshot({ path: S + '/hapus.png' })
check('Hapus sesi strength: 1 ketuk belum menghapus', (await count('strengthSessions')).length === 1)
await p.locator('[data-strength-delete]').click()
await p.waitForTimeout(500)
check('Hapus sesi strength: terhapus setelah konfirmasi', (await count('strengthSessions')).length === 0 && (await p.locator('[data-strength-delete]').count()) === 0)
// 0.11.38: tren Jurnal dari lari yang ditautkan; kalender & centang Beranda di hari istirahat
await go('training/journal')
const tren = await txt('[data-journal-trend]')
check('Jurnal: tren pace, HR & jarak dari lari import', /Pace 6:40/.test(tren) && /HR rata-rata 140/.test(tren) && /Jarak 5 km/.test(tren), tren)
await go('dashboard')
check('Beranda: lari selesai + strength diistirahatkan = hari ini selesai', (await p.locator('[data-today-badge]').count()) === 1)
// susun ulang lewat form: sesi hari ini selesai + sesi tambahan Minggu tetap
await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('running-analysis-studio'); q.onsuccess = () => { const t = q.result.transaction('planWorkouts', 'readwrite'), s = t.objectStore('planWorkouts'); const g = s.getAll(); g.onsuccess = () => { const a = g.result; const f = a.find((w) => w.id === 'fri'); s.put({ ...f, status: 'done' }); s.delete('sun'); s.delete('sat'); const o = a.find((w) => w.id === 'tue'); s.put({ ...o, id: 'mine', date: '2027-01-02', added: true, edit: { original: { ...o, title: 'Istirahat', distanceKm: null }, reason: 'manual', rest: false, at: 1 } }) }; t.oncomplete = () => { q.result.close(); r() } } }))
await go('training/plan/program')
await p.getByText('Ubah / susun ulang').first().click()
await p.getByRole('button', { name: 'Susun ulang mulai hari ini' }).click()
await p.waitForTimeout(1200)
const after = await count('planWorkouts')
check('Susun ulang: sesi hari ini yang selesai tetap', after.filter((w) => w.date === '2027-01-01' && w.kind !== 'strength').map((w) => w.id + w.status).join() === 'fridone')
check('Susun ulang: sesi tambahan Sabtu tetap, program baru tersusun', after.filter((w) => w.date === '2027-01-02' && w.kind !== 'strength').map((w) => w.id).join() === 'mine' && after.some((w) => w.kind === 'race'))
check('tanpa error halaman', errs.length === 0, errs.join('; '))
await br.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} lulus`)
process.exit(results.every(Boolean) ? 0 : 1)
