// Pressione prolungata = tasto destro, su tutti i dispositivi touch.
// iOS non genera mai `contextmenu`; Android lo genera ma spesso con il menu nativo
// dell'immagine. Qui, dopo LONG_PRESS_MS senza movimento, si invia un `contextmenu`
// sintetico (bolle fino ai gestori onContextMenu di React) alle coordinate del dito.
// Se qualcuno lo gestisce (preventDefault), il tap che segue viene annullato così da
// non aprire per sbaglio la foto/cartella sotto il dito.

const LONG_PRESS_MS = 500
const MOVE_TOLERANCE = 10

export function installLongPressContextMenu() {
  if (typeof window === 'undefined' || window.__brLongPressInstalled) return
  window.__brLongPressInstalled = true

  let timer = null
  let start = null // { x, y, target }
  let handled = false
  let suppressClickUntil = 0

  const isEditable = (el) => el?.closest?.('input, textarea, select, [contenteditable="true"]')

  const cancel = () => { clearTimeout(timer); timer = null }

  document.addEventListener('touchstart', (e) => {
    cancel()
    handled = false
    if (e.touches.length !== 1 || isEditable(e.target)) { start = null; return }
    const t = e.touches[0]
    start = { x: t.clientX, y: t.clientY, target: e.target }
    timer = setTimeout(() => {
      timer = null
      if (!start) return
      const ev = new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, view: window,
        clientX: start.x, clientY: start.y, screenX: start.x, screenY: start.y, button: 2,
      })
      start.target.dispatchEvent(ev)
      if (ev.defaultPrevented) {
        handled = true
        navigator.vibrate?.(12)
      }
    }, LONG_PRESS_MS)
  }, { passive: true, capture: true })

  document.addEventListener('touchmove', (e) => {
    if (!start) return
    const t = e.touches[0]
    if (Math.abs(t.clientX - start.x) > MOVE_TOLERANCE || Math.abs(t.clientY - start.y) > MOVE_TOLERANCE) {
      cancel(); start = null
    }
  }, { passive: true, capture: true })

  const end = (e) => {
    cancel()
    start = null
    if (handled) {
      handled = false
      suppressClickUntil = Date.now() + 700
      if (e.cancelable) e.preventDefault() // niente mousedown/click emulati dopo il menu
    }
  }
  document.addEventListener('touchend', end, { passive: false, capture: true })
  document.addEventListener('touchcancel', end, { passive: false, capture: true })

  // Android: il contextmenu nativo arriva da solo durante la pressione → non duplicarlo
  document.addEventListener('contextmenu', (e) => {
    if (e.isTrusted && start) { cancel(); handled = true }
  }, { capture: true })

  document.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); suppressClickUntil = 0 }
  }, { capture: true })
}
