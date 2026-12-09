import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { LivePage } from './LivePage.tsx'
import { LiveControlPage } from './LiveControlPage.tsx'
import { RemotePage } from './RemotePage.tsx'
import { isControlPage, isLivePage } from './lib/live.ts'
import { isRemotePage } from './lib/remote.ts'
import { registerSW } from 'virtual:pwa-register'

registerSW({ immediate: true })

const remote = isRemotePage()
if (remote) {
  // El control del celular es oscuro (auditorio con poca luz): también el fondo al estirar y la barra del navegador.
  document.documentElement.style.background = '#0b1220'
  document.body.style.background = '#0b1220'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#0b1220')
  document.title = 'Control remoto · Versículos'
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isLivePage() ? <LivePage /> : isControlPage() ? <LiveControlPage /> : remote ? <RemotePage /> : <App />}
  </StrictMode>,
)
