// Gesti touch (telefono/tablet). Su desktop non cambia niente: qui si ascoltano solo eventi touch.
//
//  • Tocco singolo  → apre (click normale). Su foto/cartelle il click parte dopo TAP_DELAY_MS,
//                     per poter riconoscere il doppio tocco.
//  • Doppio tocco   → menu contestuale (un `contextmenu` sintetico alle coordinate del dito,
//                     gestito dagli stessi onContextMenu del tasto destro).
//  • Pressione lunga su un elemento draggable → trascinamento verso le cartelle, riusando gli stessi
//                     gestori HTML5 del desktop (dragstart / dragover / drop / dragend) con un
//                     DataTransfer sintetico. Vicino ai bordi la lista scorre da sola.
//
// I menu nativi di iOS/Android sulla pressione lunga (contextmenu, drag nativo) vengono bloccati.

const LONG_PRESS_MS = 380
const MOVE_TOLERANCE = 10
const TAP_DELAY_MS = 260
const DOUBLE_TAP_MS = 300
const DOUBLE_TAP_DIST = 30
const EDGE = 56 // px dal bordo del contenitore che fanno partire l'auto-scroll
// Dove il click viene ritardato per distinguere il doppio tocco
const DEFER_SELECTOR = '[data-photo-id], [data-folder-id], .tree-node'

export function installTouchGestures() {
  if (typeof window === 'undefined' || window.__brTouchGesturesInstalled) return
  window.__brTouchGesturesInstalled = true

  let start = null        // { x, y, t, target }
  let longTimer = null
  let touchActive = false
  let drag = null         // trascinamento in corso
  let pendingTap = null   // { target, x, y, timer, key }
  let lastTap = null      // { x, y, t } per il doppio tocco sugli elementi non ritardati
  let suppressClickUntil = 0

  const isEditable = (el) => el?.closest?.('input, textarea, select, [contenteditable="true"]')
  const near = (a, b) => Math.abs(a.x - b.x) < DOUBLE_TAP_DIST && Math.abs(a.y - b.y) < DOUBLE_TAP_DIST

  const openMenu = (target, x, y) => {
    const ev = new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, view: window,
      clientX: x, clientY: y, screenX: x, screenY: y, button: 2,
    })
    target.dispatchEvent(ev)
    // il click del secondo tocco si blocca solo se un menu si è aperto davvero:
    // altrimenti resta libero (es. doppio tocco per lo zoom nel visore foto)
    if (ev.defaultPrevented) {
      navigator.vibrate?.(12)
      suppressClickUntil = Date.now() + 500
    }
    return ev.defaultPrevented
  }

  const fireClick = (target, x, y) => {
    target.dispatchEvent(new MouseEvent('click', {
      bubbles: true, cancelable: true, view: window,
      clientX: x, clientY: y, screenX: x, screenY: y, button: 0, detail: 1,
    }))
  }

  // ── Trascinamento ─────────────────────────────────────────────
  const makeDragEvent = (type, dt, x, y, relatedTarget = null) => {
    try {
      return new DragEvent(type, { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, dataTransfer: dt, relatedTarget })
    } catch {
      return null
    }
  }

  const buildGhost = (sourceEl, imageEl) => {
    const wrap = document.createElement('div')
    wrap.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;will-change:transform;opacity:0.92;filter:drop-shadow(0 8px 20px rgba(0,0,0,0.35));'
    let node
    if (imageEl) {
      node = imageEl.cloneNode(true)
      node.style.position = 'static'
      node.style.left = node.style.top = ''
      node.style.margin = '0'
    } else {
      const r = sourceEl.getBoundingClientRect()
      const scale = Math.min(1, 110 / Math.max(r.width, r.height, 1))
      node = sourceEl.cloneNode(true)
      node.style.width = `${r.width}px`
      node.style.height = `${r.height}px`
      node.style.margin = '0'
      node.style.transform = `scale(${scale})`
      node.style.transformOrigin = 'top left'
      wrap.style.width = `${r.width * scale}px`
      wrap.style.height = `${r.height * scale}px`
      wrap.style.overflow = 'hidden'
      wrap.style.borderRadius = '10px'
    }
    wrap.appendChild(node)
    document.body.appendChild(wrap)
    return wrap
  }

  const scrollableAncestor = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const s = getComputedStyle(n)
      if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return n
    }
    return null
  }

  const beginDrag = (sourceEl, x, y) => {
    let dt
    try { dt = new DataTransfer() } catch { return false }
    let image = null
    let offset = { x: 40, y: 40 }
    // I gestori desktop chiamano setDragImage con il loro "mucchietto" di foto: lo riuso come fantasma
    dt.setDragImage = (el, ox, oy) => { image = el ? el.cloneNode(true) : null; offset = { x: ox || 0, y: oy || 0 } }
    const ev = makeDragEvent('dragstart', dt, x, y)
    if (!ev) return false
    sourceEl.dispatchEvent(ev)
    if (ev.defaultPrevented) return false
    const ghost = buildGhost(sourceEl, image)
    if (!image) offset = { x: ghost.offsetWidth / 2, y: ghost.offsetHeight / 2 }
    drag = { source: sourceEl, dt, ghost, offset, over: null, accepted: false, x, y, raf: 0 }
    moveGhost(x, y)
    navigator.vibrate?.(15)
    autoScrollLoop()
    return true
  }

  const moveGhost = (x, y) => {
    drag.ghost.style.transform = `translate(${x - drag.offset.x}px, ${y - drag.offset.y}px)`
  }

  const updateOver = () => {
    const { x, y, dt } = drag
    const el = document.elementFromPoint(x, y)
    if (el !== drag.over) {
      if (drag.over) drag.over.dispatchEvent(makeDragEvent('dragleave', dt, x, y, el))
      if (el) el.dispatchEvent(makeDragEvent('dragenter', dt, x, y, drag.over))
      drag.over = el
    }
    if (el) {
      const ov = makeDragEvent('dragover', dt, x, y)
      el.dispatchEvent(ov)
      drag.accepted = ov.defaultPrevented
    } else {
      drag.accepted = false
    }
  }

  const autoScrollLoop = () => {
    if (!drag) return
    const el = document.elementFromPoint(drag.x, drag.y)
    const sc = el && scrollableAncestor(el)
    if (sc) {
      const r = sc.getBoundingClientRect()
      let dy = 0
      if (drag.y < r.top + EDGE) dy = -Math.ceil((r.top + EDGE - drag.y) / 4)
      else if (drag.y > r.bottom - EDGE) dy = Math.ceil((drag.y - (r.bottom - EDGE)) / 4)
      if (dy) { sc.scrollTop += dy; updateOver() }
    }
    drag.raf = requestAnimationFrame(autoScrollLoop)
  }

  const endDrag = (cancelled) => {
    const d = drag
    drag = null
    cancelAnimationFrame(d.raf)
    d.ghost.remove()
    if (!cancelled && d.over && d.accepted) {
      d.over.dispatchEvent(makeDragEvent('drop', d.dt, d.x, d.y))
    } else if (d.over) {
      d.over.dispatchEvent(makeDragEvent('dragleave', d.dt, d.x, d.y, null))
    }
    d.source.dispatchEvent(makeDragEvent('dragend', d.dt, d.x, d.y))
    suppressClickUntil = Date.now() + 600
  }

  // ── Touch ─────────────────────────────────────────────────────
  const cancelLong = () => { clearTimeout(longTimer); longTimer = null }

  document.addEventListener('touchstart', (e) => {
    cancelLong()
    touchActive = true
    if (e.touches.length !== 1 || isEditable(e.target)) { start = null; return }
    const t = e.touches[0]
    start = { x: t.clientX, y: t.clientY, t: Date.now(), target: e.target, moved: false }
    const draggable = e.target.closest?.('[draggable="true"]')
    if (draggable) {
      longTimer = setTimeout(() => {
        longTimer = null
        if (!start || start.moved) return
        if (pendingTap) { clearTimeout(pendingTap.timer); pendingTap = null }
        beginDrag(draggable, start.x, start.y)
      }, LONG_PRESS_MS)
    }
  }, { passive: true, capture: true })

  document.addEventListener('touchmove', (e) => {
    const t = e.touches[0]
    if (drag) {
      if (e.cancelable) e.preventDefault() // niente scroll della pagina mentre si trascina
      drag.x = t.clientX
      drag.y = t.clientY
      moveGhost(drag.x, drag.y)
      updateOver()
      return
    }
    if (!start) return
    if (Math.abs(t.clientX - start.x) > MOVE_TOLERANCE || Math.abs(t.clientY - start.y) > MOVE_TOLERANCE) {
      start.moved = true
      cancelLong()
    }
  }, { passive: false, capture: true })

  document.addEventListener('touchend', (e) => {
    cancelLong()
    touchActive = e.touches.length > 0
    if (drag) {
      if (e.cancelable) e.preventDefault()
      endDrag(false)
      start = null
      return
    }
    const s = start
    start = null
    if (!s || s.moved || Date.now() - s.t > LONG_PRESS_MS) return
    const now = Date.now()
    const deferEl = s.target.closest?.(DEFER_SELECTOR)

    // Secondo tocco su un elemento in attesa → menu
    if (pendingTap && deferEl && pendingTap.key === deferEl && near(pendingTap, s)) {
      clearTimeout(pendingTap.timer)
      pendingTap = null
      if (e.cancelable) e.preventDefault()
      openMenu(s.target, s.x, s.y)
      return
    }
    if (pendingTap) { // tocco altrove: il tocco in attesa parte subito
      const p = pendingTap
      clearTimeout(p.timer)
      pendingTap = null
      fireClick(p.target, p.x, p.y)
    }

    if (deferEl) {
      if (e.cancelable) e.preventDefault() // il click lo mandiamo noi, se non arriva il secondo tocco
      // chiude eventuali menu aperti (ascoltano mousedown fuori da sé)
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window, clientX: s.x, clientY: s.y }))
      const p = { target: s.target, key: deferEl, x: s.x, y: s.y }
      p.timer = setTimeout(() => { if (pendingTap === p) { pendingTap = null; fireClick(p.target, p.x, p.y) } }, TAP_DELAY_MS)
      pendingTap = p
      lastTap = null
      return
    }

    // Elementi normali: il click resta immediato; il doppio tocco apre il menu se qualcuno lo gestisce
    if (lastTap && now - lastTap.t < DOUBLE_TAP_MS && near(lastTap, s)) {
      lastTap = null
      openMenu(s.target, s.x, s.y)
      return
    }
    lastTap = { x: s.x, y: s.y, t: now }
  }, { passive: false, capture: true })

  document.addEventListener('touchcancel', () => {
    cancelLong()
    touchActive = false
    start = null
    if (drag) endDrag(true)
  }, { capture: true })

  // Pressione lunga: niente menu nativo (Android) né menu dell'app; solo il trascinamento
  document.addEventListener('contextmenu', (e) => {
    if (e.isTrusted && touchActive) { e.preventDefault(); e.stopPropagation() }
  }, { capture: true })

  // Niente drag nativo di iOS/Android: lo gestiamo noi con il DataTransfer sintetico
  document.addEventListener('dragstart', (e) => {
    if (e.isTrusted && touchActive) e.preventDefault()
  }, { capture: true })

  document.addEventListener('click', (e) => {
    if (e.isTrusted && Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); suppressClickUntil = 0 }
  }, { capture: true })
}
