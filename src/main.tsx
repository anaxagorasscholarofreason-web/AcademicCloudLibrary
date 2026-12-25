import './i18n'
import { useTranslation } from 'react-i18next'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import './visual-identity.css'
import './liquid-glass.css'
import './safe-area.css'
import './mobile-performance.css'
import App from './app/App'

function LocalizedApp() {
  useTranslation()
  return <App/>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocalizedApp />
  </StrictMode>,
)
