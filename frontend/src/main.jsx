import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { registerServiceWorker } from './utils/webPushClient'
import { startVersionReload } from './utils/versionReload'

registerServiceWorker().then((registration) => {
  // Ask the browser to look for a new service worker every 10 minutes.
  if (registration) window.setInterval(() => registration.update().catch(() => {}), 10 * 60 * 1000)
}).catch(() => {})
startVersionReload()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
