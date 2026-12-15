// "Installa app" (PWA): Chrome/Edge su Android e desktop offrono l'installazione con l'evento
// beforeinstallprompt, che va catturato subito (main.jsx) e usato dopo, al clic dell'utente.
// iOS non lo supporta: lì si installa da Safari → Condividi → "Aggiungi alla schermata Home".
import { useEffect, useState } from 'react'

let deferredPrompt = null
const listeners = new Set()
const notify = () => listeners.forEach(fn => fn())

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true)

export const isIOS = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

export function installPwaCapture() {
  if (typeof window === 'undefined' || window.__brPwaCapture) return
  window.__brPwaCapture = true
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // niente mini-banner automatico: lo offriamo noi nel menu
    deferredPrompt = e
    notify()
  })
  window.addEventListener('appinstalled', () => { deferredPrompt = null; notify() })
}

export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable'
  const p = deferredPrompt
  deferredPrompt = null
  notify()
  p.prompt()
  const { outcome } = await p.userChoice
  return outcome
}

/**
 * mode: 'prompt' (si può installare con un clic), 'ios' (istruzioni Safari), null (già installata / non disponibile)
 */
export function usePwaInstall() {
  const [, force] = useState(0)
  useEffect(() => {
    const fn = () => force(n => n + 1)
    listeners.add(fn)
    return () => listeners.delete(fn)
  }, [])
  if (isStandalone()) return null
  if (deferredPrompt) return 'prompt'
  if (isIOS()) return 'ios'
  return null
}
