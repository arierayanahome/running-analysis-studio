import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { requestPersistenceIfInstalled } from './modules/pwa/storage'
import { deleteStaleProcessing, getDb } from './modules/storage'
import { initTheme } from './modules/theme'
import './styles/index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Elemen #root tidak ditemukan')
initTheme()

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

void requestPersistenceIfInstalled()
void deleteStaleProcessing(getDb()).catch(() => {})
