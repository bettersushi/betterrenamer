import { useRef, useState, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react'

export function getLargeThumbUrl(thumbnailLink, size = 1600) {
  if (!thumbnailLink) return null
  return thumbnailLink.replace(/=s\d+$/, `=s${size}`).replace(/=s\d+-/, `=s${size}-`)
}

export const RATIOS = [
  { label: '9:16', w: 9, h: 16 },
  { label: '1:2',  w: 1, h: 2  },
  { label: '2:3',  w: 2, h: 3  },
  { label: '3:4',  w: 3, h: 4  },
  { label: '4:5',  w: 4, h: 5  },
  { label: '1:1',  w: 1, h: 1  },
  { label: '16:9', w: 16, h: 9 },
  { label: '2:1',  w: 2, h: 1  },
  { label: '3:2',  w: 3, h: 2  },
  { label: '4:3',  w: 4, h: 3  },
  { label: '5:4',  w: 5, h: 4  },
]

// Visual handle sizes in CSS pixels (not canvas pixels)
export const HANDLE_CSS = 18   // corner square size
// margine invisibile attorno al quadratino: più largo su touch
const HANDLE_PAD = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 12 : 4
export const HANDLE_HIT = 28   // corner hit zone
export const MOVE_R_CSS = 32   // center circle radius
const PAN_D_CSS = Math.round(MOVE_R_CSS * 2 * 0.64) // maniglia "sposta foto": 36% più piccola di quella centrale

// Icona della maniglia "sposta foto": immaginina vettoriale + 4 freccette verso gli angoli
function PanIcon({ size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="13" y="14" width="14" height="12" rx="1.6" strokeWidth="1.8" />
      <circle cx="17.3" cy="18.2" r="1.3" fill="currentColor" stroke="none" />
      <polyline points="14 25 19.5 20 23 23 25 21.3 27 23" strokeWidth="1.6" />
      <g strokeWidth="1.6">
        <line x1="10" y1="10" x2="5.5" y2="5.5" /><polyline points="5.5 9 5.5 5.5 9 5.5" />
        <line x1="30" y1="10" x2="34.5" y2="5.5" /><polyline points="31 5.5 34.5 5.5 34.5 9" />
        <line x1="10" y1="30" x2="5.5" y2="34.5" /><polyline points="5.5 31 5.5 34.5 9 34.5" />
        <line x1="30" y1="30" x2="34.5" y2="34.5" /><polyline points="34.5 31 34.5 34.5 31 34.5" />
      </g>
    </svg>
  )
}

export function RatioIcon({ w, h }) {
  const maxW = 16, maxH = 16
  const scale = Math.min(maxW / w, maxH / h)
  const rw = Math.round(w * scale), rh = Math.round(h * scale)
  const cx = 10, cy = 10
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
      <rect x={cx - rw/2} y={cy - rh/2} width={rw} height={rh} stroke="currentColor" strokeWidth="1.5" rx="1"/>
    </svg>
  )
}

export function getCursor(id) {
  if (id === 'tl' || id === 'br') return 'nwse-resize'
  if (id === 'tr' || id === 'bl') return 'nesw-resize'
  if (id === 'tm' || id === 'bm') return 'ns-resize'
  if (id === 'ml' || id === 'mr') return 'ew-resize'
  return 'move'
}

// Minimum scale to rotate a W x H rect by angleDeg around its center and still
// fully cover the original W x H bounds, for any angle in [-180, 180].
function coverScale(W, H, angleDeg) {
  const t = angleDeg * Math.PI / 180
  const c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t))
  return Math.max((W * c + H * s) / W, (H * c + W * s) / H)
}

const CropEditor = forwardRef(function CropEditor({ photo, maxWidth = 1100, maxHeight = 760, compact = false }, ref) {
  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const stageRef = useRef(null)
  const [stage, setStage] = useState(null) // spazio disponibile per la foto {w,h} (solo modalità piena)
  // Vista zoomata (pinch / Ctrl+rotella): trasformazione CSS del canvas, translate(tx,ty) scale(s) con origine 0 0.
  // Il ritaglio (rect) resta in pixel del canvas: zoomare dentro il riquadro = ritaglio più stretto.
  const [view, setView] = useState({ s: 1, tx: 0, ty: 0 })
  const viewRef = useRef(view)
  useEffect(() => { viewRef.current = view }, [view])
  const pinch = useRef(null)
  const imgRef = useRef(null)
  const [imgLoaded, setImgLoaded] = useState(false)
  const [imgError, setImgError] = useState(false)
  const [rect, setRect] = useState(null)      // in canvas pixels
  const [cssRect, setCssRect] = useState(null) // in CSS pixels (for overlay)
  const [activeRatio, setActiveRatio] = useState(null)
  const [angle, setAngle] = useState(0) // straighten angle in degrees, -180..180
  const dragState = useRef(null)
  const canvasDims = useRef({ w: 0, h: 0 })
  const activeRatioRef = useRef(null)
  const rectRef = useRef(null)
  const angleRef = useRef(0)

  useEffect(() => { activeRatioRef.current = activeRatio }, [activeRatio])
  useEffect(() => { rectRef.current = rect }, [rect])
  useEffect(() => { angleRef.current = angle }, [angle])

  // Load image
  useEffect(() => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => { imgRef.current = img; setImgLoaded(true); setAngle(0) }
    img.onerror = () => setImgError(true)
    img.src = `/api/proxy-image?url=${encodeURIComponent(getLargeThumbUrl(photo.thumbnailLink, 1600))}`
  }, [photo.thumbnailLink])

  // Init canvas size when image loads
  useEffect(() => {
    if (!imgLoaded || !canvasRef.current) return
    const canvas = canvasRef.current
    const img = imgRef.current
    const maxW = Math.min(maxWidth, 1100)
    const maxH = Math.min(maxHeight, 760)
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, compact ? Infinity : 1)
    const cw = Math.round(img.naturalWidth * scale)
    const ch = Math.round(img.naturalHeight * scale)
    canvas.width = cw
    canvas.height = ch
    canvasDims.current = { w: cw, h: ch }
    const margin = compact ? Math.max(6, Math.round(cw * 0.04)) : 20
    const initialRect = { x: margin, y: margin, w: cw - margin * 2, h: ch - margin * 2 }
    setRect(initialRect)
    setAngle(0)
  }, [imgLoaded, maxWidth, maxHeight, compact])

  // Compute cssRect whenever rect changes (for overlay positioning)
  const syncCssRect = useCallback(() => {
    if (!canvasRef.current || !rectRef.current) return
    const r = rectRef.current
    const b = canvasRef.current.getBoundingClientRect()
    const wrapB = wrapRef.current.getBoundingClientRect()
    const pr = canvasDims.current.w / b.width
    setCssRect({
      left:   b.left - wrapB.left + r.x / pr,
      top:    b.top  - wrapB.top  + r.y / pr,
      width:  r.w / pr,
      height: r.h / pr,
    })
  }, [])

  // Modalità piena: la foto occupa tutto lo spazio tra i comandi e la barra in basso
  useEffect(() => {
    if (compact) return
    const el = stageRef.current
    if (!el) return
    const measure = () => {
      const cs = getComputedStyle(el)
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
      setStage(prev => (prev && prev.w === w && prev.h === h) ? prev : { w: Math.max(40, w), h: Math.max(40, h) })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [compact, imgLoaded])
  // la foto cambia dimensione a schermo → riposiziona le maniglie
  useEffect(() => { setView({ s: 1, tx: 0, ty: 0 }); requestAnimationFrame(syncCssRect) }, [stage, syncCssRect])

  // Draw canvas whenever rect/activeRatio changes
  useEffect(() => {
    if (!imgLoaded || !rect || !canvasRef.current) return
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const img = imgRef.current
    const { w: cw, h: ch } = canvasDims.current
    const { x, y, w, h } = rect

    ctx.clearRect(0, 0, cw, ch)
    ctx.save()
    ctx.translate(cw / 2, ch / 2)
    ctx.rotate(angle * Math.PI / 180)
    const rs = coverScale(cw, ch, angle)
    ctx.drawImage(img, -cw * rs / 2, -ch * rs / 2, cw * rs, ch * rs)
    ctx.restore()

    // Darken outside crop
    ctx.fillStyle = 'rgba(0,0,0,0.52)'
    ctx.fillRect(0, 0, cw, y)
    ctx.fillRect(0, y + h, cw, ch - y - h)
    ctx.fillRect(0, y, x, h)
    ctx.fillRect(x + w, y, cw - x - w, h)

    // Rule-of-thirds grid
    const vs = viewRef.current.s || 1 // linee della stessa finezza anche da zoomati
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'
    ctx.lineWidth = 1 / vs
    for (let i = 1; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(x + w * i / 3, y); ctx.lineTo(x + w * i / 3, y + h); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(x, y + h * i / 3); ctx.lineTo(x + w, y + h * i / 3); ctx.stroke()
    }

    // Border
    ctx.strokeStyle = 'white'
    ctx.lineWidth = (compact ? 1.5 : 2) / vs
    ctx.strokeRect(x, y, w, h)

    syncCssRect()
  }, [imgLoaded, rect, activeRatio, syncCssRect, compact, angle, view])

  // ── Zoom dentro il ritaglio ──────────────────────────────────
  // Il riquadro a schermo (frame) resta fermo; la foto si ingrandisce sotto. Il punto della foto
  // sotto le dita (o sotto il cursore) resta lì; il ritaglio = ciò che finisce dentro il frame.
  const MAX_VIEW = 8
  const layoutBox = () => {
    const c = canvasRef.current
    const w = wrapRef.current
    if (!c || !w) return null
    const wb = w.getBoundingClientRect()
    // posizione del canvas senza trasformazione: offset dentro il wrap
    return { x: wb.left + c.offsetLeft, y: wb.top + c.offsetTop, W: c.offsetWidth, H: c.offsetHeight }
  }
  const beginZoom = (mx, my) => {
    const L = layoutBox()
    const r = rectRef.current
    if (!L || !r) return null
    const v = viewRef.current
    const k = canvasDims.current.w / L.W // px canvas per px CSS (non scalati)
    // frame a schermo del ritaglio attuale
    const F = { x: L.x + v.tx + v.s * r.x / k, y: L.y + v.ty + v.s * r.y / k, w: v.s * r.w / k, h: v.s * r.h / k }
    // punto della foto (CSS, non scalato) sotto il centro del gesto
    const q = { x: (mx - L.x - v.tx) / v.s, y: (my - L.y - v.ty) / v.s }
    return { L, k, F, q, s0: v.s }
  }
  const applyZoom = (z, s, mx, my) => {
    const { L, k, F, q } = z
    // si può anche rimpicciolire la foto sotto il riquadro (= ritaglio più largo), finché lo copre tutto
    const sMin = Math.max(F.w / L.W, F.h / L.H)
    s = Math.max(sMin, Math.min(MAX_VIEW, s))
    let tx = mx - L.x - s * q.x
    let ty = my - L.y - s * q.y
    // la foto deve sempre coprire tutto il frame
    tx = Math.min(F.x - L.x, Math.max(F.x + F.w - L.x - s * L.W, tx))
    ty = Math.min(F.y - L.y, Math.max(F.y + F.h - L.y - s * L.H, ty))
    viewRef.current = { s, tx, ty } // subito: eventi ravvicinati partono dal valore aggiornato
    setView(viewRef.current)
    const { w: cw, h: ch } = canvasDims.current
    const nr = {
      x: Math.max(0, (F.x - L.x - tx) / s * k),
      y: Math.max(0, (F.y - L.y - ty) / s * k),
      w: F.w / s * k,
      h: F.h / s * k,
    }
    nr.w = Math.min(nr.w, cw - nr.x)
    nr.h = Math.min(nr.h, ch - nr.y)
    rectRef.current = nr
    setRect(nr)
  }
  const resetView = () => { viewRef.current = { s: 1, tx: 0, ty: 0 }; setView(viewRef.current) }

  // Pinch con due dita: eventi touch nativi, non passivi, così il browser non zooma la pagina
  // (su iPhone Safari touch-action non basta: serve preventDefault su touch e "gesture*").
  useEffect(() => {
    const el = stageRef.current
    if (!el || compact) return
    const mid = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 })
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1
    const onStart = (e) => {
      if (e.touches.length < 2) return
      e.preventDefault()
      dragState.current = null // il primo dito aveva iniziato un trascinamento: annullato
      const m = mid(e.touches)
      const z = beginZoom(m.x, m.y)
      pinch.current = z ? { ...z, d0: dist(e.touches) } : null
    }
    const onMove = (e) => {
      if (e.touches.length >= 2) {
        e.preventDefault()
        const z = pinch.current
        if (!z) return
        const m = mid(e.touches)
        applyZoom(z, z.s0 * dist(e.touches) / z.d0, m.x, m.y)
      } else if (dragState.current || panDrag.current) {
        e.preventDefault() // un dito che trascina il riquadro: niente scroll né "trascina per ricaricare"
      }
    }
    const onEnd = (e) => { if (e.touches.length < 2) pinch.current = null }
    const block = (e) => e.preventDefault() // Safari: gesturestart/gesturechange = zoom della pagina
    el.addEventListener('touchstart', onStart, { passive: false })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    el.addEventListener('gesturestart', block)
    el.addEventListener('gesturechange', block)
    el.addEventListener('gestureend', block)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
      el.removeEventListener('gesturestart', block)
      el.removeEventListener('gesturechange', block)
      el.removeEventListener('gestureend', block)
    }
  })

  // Maniglia "sposta foto": con un dito (o il mouse) la foto scorre sotto il riquadro fermo,
  // come il pizzico ma senza cambiare zoom
  const panDrag = useRef(null)
  const startPan = (e) => {
    e.preventDefault()
    e.stopPropagation()
    dragState.current = null
    const z = beginZoom(e.clientX, e.clientY)
    if (z) panDrag.current = { z, id: e.pointerId }
  }
  useEffect(() => {
    const move = (e) => {
      const p = panDrag.current
      if (!p || p.id !== e.pointerId || pinch.current) return
      e.preventDefault()
      applyZoom(p.z, p.z.s0, e.clientX, e.clientY)
    }
    const up = (e) => { if (panDrag.current?.id === e.pointerId) panDrag.current = null }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  })

  // Desktop: pizzico sul trackpad (arriva come rotella + Ctrl) o Ctrl/⌘ + rotella
  useEffect(() => {
    const el = stageRef.current
    if (!el || compact) return
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const z = beginZoom(e.clientX, e.clientY)
      if (!z) return
      applyZoom(z, z.s0 * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  const clampRect = useCallback((r, ratio) => {
    const { w: cw, h: ch } = canvasDims.current
    let w = Math.max(20, r.w)
    let h = Math.max(20, r.h)
    if (ratio) {
      // Shrink proportionally on both axes so the locked aspect ratio survives
      // clamping against the canvas bounds, instead of clamping w/h independently.
      const scale = Math.min(cw / w, ch / h, 1)
      w *= scale
      h *= scale
    } else {
      w = Math.min(w, cw)
      h = Math.min(h, ch)
    }
    return {
      x: Math.max(0, Math.min(r.x, cw - w)),
      y: Math.max(0, Math.min(r.y, ch - h)),
      w, h,
    }
  }, [])

  const handleRatioClick = useCallback((ratio) => {
    const toggling = activeRatioRef.current?.label === ratio.label
    setActiveRatio(toggling ? null : ratio)
    setView({ s: 1, tx: 0, ty: 0 })
    if (!toggling) {
      setRect(() => {
        const { w: cw, h: ch } = canvasDims.current
        if (!cw) return null
        const targetR = ratio.w / ratio.h
        let rw, rh
        if (cw / ch >= targetR) { rh = ch; rw = rh * targetR }
        else { rw = cw; rh = rw / targetR }
        rw = Math.round(rw); rh = Math.round(rh)
        if (rw >= cw - 1) rw = cw
        if (rh >= ch - 1) rh = ch
        const rx = rw === cw ? 0 : Math.round((cw - rw) / 2)
        const ry = rh === ch ? 0 : Math.round((ch - rh) / 2)
        return clampRect({ x: rx, y: ry, w: rw, h: rh }, ratio)
      })
    }
  }, [clampRect])

  const getCanvasXY = (e) => {
    const canvas = canvasRef.current
    const b = canvas.getBoundingClientRect()
    const pr = canvas.width / b.width
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    const clientY = e.touches ? e.touches[0].clientY : e.clientY
    return { x: (clientX - b.left) * pr, y: (clientY - b.top) * pr }
  }

  // Expose for overlay drag handlers
  const startDrag = useCallback((type, handle, e) => {
    e.preventDefault()
    e.stopPropagation()
    const { x, y } = getCanvasXY(e)
    const r = rectRef.current
    dragState.current = { type, handle: handle || type, startX: x, startY: y, origRect: { ...r } }
  }, [])

  const onCanvasMouseDown = (e) => {
    if (!rect) return
    e.preventDefault()
    const { x, y } = getCanvasXY(e)
    const r = rect
    const ratio = activeRatioRef.current

    if (ratio) {
      // In ratio mode: only allow drag from inside to move (corners handled by HTML overlay)
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        dragState.current = { type: 'move', handle: 'move', startX: x, startY: y, origRect: { ...r } }
      }
      return
    }

    // Free mode: check for resize handles (8 zones) or new draw
    const hw = 20  // hit window in canvas px (scaled)
    const handles8 = [
      { id: 'tl', cx: r.x,       cy: r.y       },
      { id: 'tm', cx: r.x+r.w/2, cy: r.y       },
      { id: 'tr', cx: r.x+r.w,   cy: r.y       },
      { id: 'ml', cx: r.x,       cy: r.y+r.h/2 },
      { id: 'mr', cx: r.x+r.w,   cy: r.y+r.h/2 },
      { id: 'bl', cx: r.x,       cy: r.y+r.h   },
      { id: 'bm', cx: r.x+r.w/2, cy: r.y+r.h   },
      { id: 'br', cx: r.x+r.w,   cy: r.y+r.h   },
    ]
    const hit = handles8.find(h => Math.abs(x - h.cx) <= hw && Math.abs(y - h.cy) <= hw)
    if (hit) {
      dragState.current = { type: 'handle', handle: hit.id, startX: x, startY: y, origRect: { ...r } }
    } else if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      dragState.current = { type: 'move', handle: 'move', startX: x, startY: y, origRect: { ...r } }
    } else {
      dragState.current = { type: 'new', startX: x, startY: y }
    }
  }

  const onMouseMove = useCallback((e) => {
    if (!dragState.current) return
    const { x, y } = getCanvasXY(e)
    const ds = dragState.current
    const dx = x - ds.startX, dy = y - ds.startY
    const ratio = activeRatioRef.current

    if (ds.type === 'new') {
      const rx = Math.min(ds.startX, x), ry = Math.min(ds.startY, y)
      setRect(clampRect({ x: rx, y: ry, w: Math.abs(x - ds.startX), h: Math.abs(y - ds.startY) }))
      return
    }

    if (ds.type === 'move') {
      setRect(clampRect({ ...ds.origRect, x: ds.origRect.x + dx, y: ds.origRect.y + dy }, ratio))
      return
    }

    // Handle resize
    let { x: rx, y: ry, w: rw, h: rh } = ds.origRect
    const h = ds.handle

    if (ratio) {
      const targetR = ratio.w / ratio.h
      // Project drag onto ratio diagonal for proportional resize
      const diagLen = Math.sqrt(ratio.w ** 2 + ratio.h ** 2)
      const signX = (h === 'tr' || h === 'br') ? 1 : -1
      const signY = (h === 'bl' || h === 'br') ? 1 : -1
      const delta = dx * (ratio.w / diagLen) * signX + dy * (ratio.h / diagLen) * signY
      const newW = Math.max(20, rw + delta)
      const newH = newW / targetR
      if (h === 'tl' || h === 'tr') ry = (ry + rh) - newH
      if (h === 'tl' || h === 'bl') rx = (rx + rw) - newW
      setRect(clampRect({ x: rx, y: ry, w: newW, h: newH }, ratio))
      return
    }

    if (h === 'tl') { rx+=dx; ry+=dy; rw-=dx; rh-=dy }
    else if (h === 'tm') { ry+=dy; rh-=dy }
    else if (h === 'tr') { ry+=dy; rw+=dx; rh-=dy }
    else if (h === 'ml') { rx+=dx; rw-=dx }
    else if (h === 'mr') { rw+=dx }
    else if (h === 'bl') { rx+=dx; rw-=dx; rh+=dy }
    else if (h === 'bm') { rh+=dy }
    else if (h === 'br') { rw+=dx; rh+=dy }
    setRect(clampRect({ x: rx, y: ry, w: rw, h: rh }))
  }, [clampRect])

  const onMouseUp = useCallback(() => { dragState.current = null }, [])

  // Eventi pointer: stesso codice per mouse, dito e penna (su touch prima non si poteva trascinare)
  useEffect(() => {
    const move = (e) => { if (dragState.current && !pinch.current) { e.preventDefault(); onMouseMove(e) } }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', onMouseUp)
    window.addEventListener('pointercancel', onMouseUp)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', onMouseUp)
      window.removeEventListener('pointercancel', onMouseUp)
    }
  }, [onMouseMove, onMouseUp])

  useImperativeHandle(ref, () => ({
    getCroppedBlob: async () => {
      if (!rectRef.current || !imgRef.current) return null
      const r = rectRef.current
      const img = imgRef.current
      const { w: cw, h: ch } = canvasDims.current
      const nw = img.naturalWidth, nh = img.naturalHeight
      const scaleX = nw / cw
      const scaleY = nh / ch

      const a = angleRef.current
      const rotated = new OffscreenCanvas(nw, nh)
      const rctx = rotated.getContext('2d')
      rctx.translate(nw / 2, nh / 2)
      rctx.rotate(a * Math.PI / 180)
      const rs = coverScale(nw, nh, a)
      rctx.drawImage(img, -nw * rs / 2, -nh * rs / 2, nw * rs, nh * rs)

      const offscreen = new OffscreenCanvas(Math.round(r.w * scaleX), Math.round(r.h * scaleY))
      const ctx2 = offscreen.getContext('2d')
      ctx2.drawImage(rotated, r.x * scaleX, r.y * scaleY, r.w * scaleX, r.h * scaleY, 0, 0, offscreen.width, offscreen.height)
      return offscreen.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
    },
    hasImage: () => imgLoaded && !imgError,
  }), [imgLoaded, imgError])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', flex: 1, minHeight: 0 }}>
      {/* Ratio bar */}
      {/* Formati: una sola riga che scorre in orizzontale */}
      <div className="crop-ratio-row" style={{ display: 'flex', gap: 4, padding: compact ? '4px 6px' : '8px 12px', flexShrink: 0, flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}>
        {RATIOS.map(r => (
          <button key={r.label} title={r.label} onClick={() => handleRatioClick(r)} style={{
            flexShrink: 0,
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
            padding: compact ? '2px 4px' : '4px 6px', borderRadius: 6, border: '1px solid',
            borderColor: activeRatio?.label === r.label ? 'var(--primary)' : 'var(--border)',
            background: activeRatio?.label === r.label ? 'color-mix(in srgb, var(--primary) 12%, transparent)' : 'transparent',
            color: activeRatio?.label === r.label ? 'var(--primary)' : 'var(--text-secondary)',
            cursor: 'pointer', fontSize: compact ? 8 : 9, fontWeight: 600, transition: 'all 0.12s',
          }}>
            {!compact && <RatioIcon w={r.w} h={r.h} />}
            {r.label}
          </button>
        ))}
      </div>

      {/* Straighten slider */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: compact ? '2px 6px' : '4px 14px', flexShrink: 0 }}>
        <span style={{ fontSize: compact ? 8 : 10, color: 'var(--text-secondary)', fontWeight: 600 }}>Raddrizza</span>
        <input
          type="range" min={-180} max={180} step={0.1} value={angle}
          onChange={e => setAngle(parseFloat(e.target.value))}
          style={{ flex: 1, accentColor: 'var(--primary)', height: compact ? 14 : 18 }}
        />
        <span style={{ fontSize: compact ? 8 : 10, color: 'var(--text-secondary)', minWidth: compact ? 28 : 34, textAlign: 'right' }}>
          {angle.toFixed(1)}°
        </span>
        <button onClick={() => setAngle(0)} disabled={angle === 0} title="Reset" style={{
          border: '1px solid var(--border)', borderRadius: 6, background: 'transparent',
          color: angle === 0 ? 'var(--text-muted)' : 'var(--primary)',
          fontSize: compact ? 8 : 9, fontWeight: 600, padding: compact ? '2px 4px' : '3px 6px',
          cursor: angle === 0 ? 'default' : 'pointer',
        }}>Reset</button>
      </div>

      {/* Canvas + overlay */}
      <div
        ref={stageRef}
        style={{ flex: 1, minHeight: compact ? 100 : 0, overflow: compact ? 'auto' : 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: compact ? 8 : 'clamp(18px, 4vw, 44px)', position: 'relative', touchAction: compact ? undefined : 'none' }}
      >
        {!compact && Math.abs(view.s - 1) > 0.01 && (
          <button
            onClick={resetView}
            style={{ position: 'absolute', top: 8, right: 10, zIndex: 20, padding: '4px 10px', borderRadius: 999, border: '1px solid var(--border)', background: 'color-mix(in srgb, var(--surface) 85%, transparent)', color: 'var(--text-secondary)', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}
          >
            {view.s.toFixed(1)}× · Adatta
          </button>
        )}
        {imgError ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Impossibile caricare l'immagine</div>
        ) : !imgLoaded ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Caricamento...</div>
        ) : (
          <div ref={wrapRef} style={{ position: 'relative', display: 'inline-block', lineHeight: 0, touchAction: 'none', WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none' }}>
            <canvas
              ref={canvasRef}
              style={{
                display: 'block', cursor: 'crosshair', userSelect: 'none', touchAction: 'none',
                transformOrigin: '0 0',
                transform: view.s !== 1 || view.tx || view.ty ? `translate(${view.tx}px, ${view.ty}px) scale(${view.s})` : undefined,
                maxWidth: !compact && stage ? stage.w : '100%',
                maxHeight: compact ? '100%' : (stage ? stage.h : '68vh'),
              }}
              onPointerDown={onCanvasMouseDown}
            />

            {/* HTML overlay handles — positioned in CSS pixels */}
            {cssRect && (
              <>
                {(activeRatio ? [
                  { id: 'tl', left: cssRect.left - HANDLE_CSS/2, top: cssRect.top - HANDLE_CSS/2 },
                  { id: 'tr', left: cssRect.left + cssRect.width - HANDLE_CSS/2, top: cssRect.top - HANDLE_CSS/2 },
                  { id: 'bl', left: cssRect.left - HANDLE_CSS/2, top: cssRect.top + cssRect.height - HANDLE_CSS/2 },
                  { id: 'br', left: cssRect.left + cssRect.width - HANDLE_CSS/2, top: cssRect.top + cssRect.height - HANDLE_CSS/2 },
                ] : [
                  { id: 'tl', left: cssRect.left - HANDLE_CSS/2, top: cssRect.top - HANDLE_CSS/2 },
                  { id: 'tm', left: cssRect.left + cssRect.width/2 - HANDLE_CSS/2, top: cssRect.top - HANDLE_CSS/2 },
                  { id: 'tr', left: cssRect.left + cssRect.width - HANDLE_CSS/2, top: cssRect.top - HANDLE_CSS/2 },
                  { id: 'ml', left: cssRect.left - HANDLE_CSS/2, top: cssRect.top + cssRect.height/2 - HANDLE_CSS/2 },
                  { id: 'mr', left: cssRect.left + cssRect.width - HANDLE_CSS/2, top: cssRect.top + cssRect.height/2 - HANDLE_CSS/2 },
                  { id: 'bl', left: cssRect.left - HANDLE_CSS/2, top: cssRect.top + cssRect.height - HANDLE_CSS/2 },
                  { id: 'bm', left: cssRect.left + cssRect.width/2 - HANDLE_CSS/2, top: cssRect.top + cssRect.height - HANDLE_CSS/2 },
                  { id: 'br', left: cssRect.left + cssRect.width - HANDLE_CSS/2, top: cssRect.top + cssRect.height - HANDLE_CSS/2 },
                ]).map(({ id, left, top }) => (
                  // area di presa più grande del quadratino (comoda col dito), quadratino visibile al centro
                  <div
                    key={id}
                    onPointerDown={e => startDrag('handle', id, e)}
                    style={{
                      position: 'absolute',
                      left: left - HANDLE_PAD, top: top - HANDLE_PAD,
                      width: HANDLE_CSS + HANDLE_PAD * 2, height: HANDLE_CSS + HANDLE_PAD * 2,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      cursor: getCursor(id),
                      zIndex: 11,
                      touchAction: 'none',
                    }}
                  >
                    <div style={{
                      width: HANDLE_CSS, height: HANDLE_CSS,
                      background: 'white',
                      border: '2px solid rgba(0,0,0,0.4)',
                      borderRadius: 3,
                      boxShadow: '0 1px 4px rgba(0,0,0,0.5)',
                      pointerEvents: 'none',
                    }} />
                  </div>
                ))}

                {activeRatio && (
                  <div
                    onPointerDown={e => startDrag('move', 'move', e)}
                    style={{
                      position: 'absolute',
                      left: cssRect.left + cssRect.width/2 - MOVE_R_CSS,
                      top:  cssRect.top  + cssRect.height/2 - MOVE_R_CSS,
                      width: MOVE_R_CSS * 2, height: MOVE_R_CSS * 2,
                      borderRadius: '50%',
                      background: 'rgba(255,255,255,0.22)',
                      border: '2px solid white',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
                      cursor: 'move',
                      zIndex: 10,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: MOVE_R_CSS * 0.8,
                      color: 'white',
                      userSelect: 'none',
                      touchAction: 'none',
                    }}
                  >
                    ⠿
                  </div>
                )}

                {/* Sposta la foto dentro il riquadro: sotto la maniglia centrale (o al centro se non c'è) */}
                {(() => {
                  const cx = cssRect.left + cssRect.width / 2
                  const cy = activeRatio
                    ? cssRect.top + cssRect.height / 2 + MOVE_R_CSS + 8 + PAN_D_CSS / 2
                    : cssRect.top + cssRect.height / 2
                  return (
                    <div
                      onPointerDown={startPan}
                      title="Trascina per spostare la foto dentro il ritaglio"
                      style={{
                        position: 'absolute',
                        left: cx - PAN_D_CSS / 2, top: cy - PAN_D_CSS / 2,
                        width: PAN_D_CSS, height: PAN_D_CSS,
                        borderRadius: '50%',
                        background: 'rgba(255,255,255,0.18)',
                        border: '1.5px solid rgba(255,255,255,0.9)',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
                        color: 'white',
                        cursor: 'grab',
                        zIndex: 10,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        touchAction: 'none', userSelect: 'none',
                      }}
                    >
                      <PanIcon size={PAN_D_CSS - 6} />
                    </div>
                  )
                })()}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
})

export default CropEditor
