import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'

async function enableMocking() {
  if (import.meta.env.VITE_API_MODE !== 'mock') return
  const { worker } = await import('./mocks/browser')
  await worker.start({ quiet: true, onUnhandledFrame: 'bypass' })
}

enableMocking().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
