import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { onTzChange } from './lib/tz'
import { realignActivityDates } from './modules/activities'
import { LockGate } from './features/lock/LockGate'
import { requestPersistenceIfInstalled } from './modules/pwa/storage'
import { deleteStaleProcessing, getDb } from './modules/storage'
import { initTheme } from './modules/theme'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800.css'
import './styles/index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Elemen #root tidak ditemukan')
initTheme()

createRoot(root).render(
  <StrictMode>
    <LockGate>
      <App />
    </LockGate>
  </StrictMode>,
)

void requestPersistenceIfInstalled()
void deleteStaleProcessing(getDb()).catch(() => {})
// 11J: tanggal lari mengikuti zona aplikasi — saat dibuka dan saat setelan zona diganti
const realign = () => void realignActivityDates(getDb()).catch(() => {})
realign()
onTzChange(realign)
