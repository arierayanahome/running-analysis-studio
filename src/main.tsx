import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { onTzChange } from './lib/tz'
import { realignActivityDates } from './modules/activities'
import { LockGate } from './features/lock/LockGate'
import { requestPersistenceIfInstalled } from './modules/pwa/storage'
import { deleteStaleProcessing, getDb } from './modules/storage'
import { initTheme } from './modules/theme'
import { flushDerived, warmDerived } from './modules/streams/derivedStore'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800.css'
import './styles/index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Elemen #root tidak ditemukan')
initTheme()

// 0.11.16: hasil olahan GPX yang tersimpan dimuat dulu (maks 1,5 dtk) agar Beranda tidak menghitung ulang semua rekaman
const render = () =>
  createRoot(root).render(
    <StrictMode>
      <LockGate>
        <App />
      </LockGate>
    </StrictMode>,
  )
void Promise.race([warmDerived(), new Promise((r) => setTimeout(r, 1500))]).then(render, render)
// tulis sisa hasil baru saat aplikasi ditutup/disembunyikan
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void flushDerived())
addEventListener('pagehide', () => void flushDerived())

void requestPersistenceIfInstalled()
void deleteStaleProcessing(getDb()).catch(() => {})
// 11J: tanggal lari mengikuti zona aplikasi — saat dibuka dan saat setelan zona diganti
const realign = () => void realignActivityDates(getDb()).catch(() => {})
realign()
onTzChange(realign)
