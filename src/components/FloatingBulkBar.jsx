import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

const POSITION_KEY = 'br_bulk_bar_position'
const SNAP_TRANSITION = 'top 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)'
const MARGIN_TOP = 16    // distanza dall'inizio dell'area di navigazione
const MARGIN_BOTTOM = 24 // distanza dal fondo della finestra

// Limiti verticali dell'area in cui si naviga (sotto header e toolbar)
function getArea(areaSelector) {
  const el = areaSelector ? document.querySelector(areaSelector) : null
  const r = el?.getBoundingClientRect()
  const top = r && r.height > 0 ? Math.max(0, r.top) : 0
  const bottom = r && r.height > 0 ? Math.min(window.innerHeight, r.bottom) : window.innerHeight
  return { top, bottom }
}

function topFor(position, h, area) {
  const minTop = area.top + MARGIN_TOP
  const maxTop = Math.max(minTop, window.innerHeight - MARGIN_BOTTOM - h)
  if (position === 'top') return minTop
  if (position === 'bottom') return maxTop
  const center = (area.top + area.bottom) / 2 - h / 2
  return Math.min(maxTop, Math.max(minTop, center))
}

/**
 * Toolbar verticale floating (bordo destro) spostabile trascinando la maniglia:
 * al rilascio si aggancia in alto, al centro o in basso dell'area di navigazione.
 */
export default function FloatingBulkBar({ areaSelector, children }) {
  const barRef = useRef(null)
  const [position, setPositionRaw] = useState(() => localStorage.getItem(POSITION_KEY) || 'center')
  const setPosition = (p) => { setPositionRaw(p); localStorage.setItem(POSITION_KEY, p) }
  const [top, setTop] = useState(null)
  const [dragTop, setDragTop] = useState(null)
  const dragState = useRef(null)

  const recompute = useCallback(() => {
    const bar = barRef.current
    if (!bar) return
    setTop(topFor(position, bar.offsetHeight, getArea(areaSelector)))
  }, [position, areaSelector])

  // Ricalcola su resize finestra e quando cambia l'altezza della barra (voci che compaiono/spariscono)
  useLayoutEffect(() => {
    recompute()
    const ro = new ResizeObserver(recompute)
    if (barRef.current) ro.observe(barRef.current)
    window.addEventListener('resize', recompute)
    return () => { ro.disconnect(); window.removeEventListener('resize', recompute) }
  }, [recompute])

  const onHandleDown = (e) => {
    const bar = barRef.current
    if (!bar) return
    e.preventDefault()
    const rect = bar.getBoundingClientRect()
    const clientY = e.touches ? e.touches[0].clientY : e.clientY
    dragState.current = { startY: clientY, startTop: rect.top, currentTop: rect.top, h: rect.height, moved: false }
    setDragTop(rect.top)
  }

  useEffect(() => {
    const onMove = (e) => {
      const ds = dragState.current
      if (!ds) return
      const clientY = e.touches ? e.touches[0].clientY : e.clientY
      const dy = clientY - ds.startY
      if (Math.abs(dy) > 4) ds.moved = true
      ds.currentTop = Math.max(0, Math.min(window.innerHeight - ds.h, ds.startTop + dy))
      setDragTop(ds.currentTop)
    }
    const onUp = () => {
      const ds = dragState.current
      if (!ds) return
      dragState.current = null
      setDragTop(null)
      if (!ds.moved) return
      const area = getArea(areaSelector)
      const mid = ds.currentTop + ds.h / 2
      let nearest = 'center', best = Infinity
      for (const p of ['top', 'center', 'bottom']) {
        const d = Math.abs(mid - (topFor(p, ds.h, area) + ds.h / 2))
        if (d < best) { best = d; nearest = p }
      }
      setPosition(nearest)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onUp)
    }
  }, [areaSelector])

  const dragging = dragTop !== null
  return (
    <div
      ref={barRef}
      className="bulk-action-bar"
      style={{
        top: dragging ? dragTop : (top ?? '50%'),
        transform: top === null && !dragging ? 'translateY(-50%)' : 'none',
        transition: dragging ? 'none' : SNAP_TRANSITION,
        boxShadow: dragging ? '0 14px 40px rgba(0,0,0,0.32)' : undefined,
      }}
    >
      <div
        className="bulk-handle"
        onMouseDown={onHandleDown}
        onTouchStart={onHandleDown}
        title="Trascina per spostare (alto, centro, basso)"
        style={{ cursor: dragging ? 'grabbing' : 'grab' }}
      >
        <span />
      </div>
      {children}
    </div>
  )
}
