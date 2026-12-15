import { useEffect, useRef, useState } from 'react'
import { fetchFolderTooltipItems } from '../drive'
import { driveMediaUrl } from '../mediaStream'
import './FolderPreviewModal.css'

// Anteprime del contenuto di una cartella, al centro dello schermo su 3 colonne.
// Aperto dal tasto "occhio" delle cartelle (sostituisce il tooltip in hover su touch).
// Nessun limite: l'elenco dei file arriva tutto (solo metadati), le miniature si
// mostrano a blocchi di BATCH man mano che si scorre.
const BATCH = 12

export default function FolderPreviewModal({ folder, accessToken, onClose, onOpenFolder }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState(false)
  const [viewer, setViewer] = useState(null) // indice (nella lista dei file visualizzabili) aperto a tutto schermo
  const [shown, setShown] = useState(BATCH)
  // Nomi dei file sopra le miniature: attivabili/disattivabili, la scelta resta salvata
  const [showNames, setShowNames] = useState(() => localStorage.getItem('br_fpm_names') !== '0')
  const toggleNames = () => setShowNames(v => { localStorage.setItem('br_fpm_names', v ? '0' : '1'); return !v })
  const bodyRef = useRef(null)
  const sentinelRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    setShown(BATCH)
    fetchFolderTooltipItems(accessToken, folder.id, Infinity)
      .then(r => { if (!cancelled) setItems(r) })
      .catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true }
  }, [accessToken, folder.id])

  useEffect(() => {
    const onKey = e => {
      if (e.key !== 'Escape') return
      if (viewer != null) setViewer(null) // Esc chiude prima la foto, poi il modale
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, viewer])

  // Caricamento progressivo: quando il fondo della griglia si avvicina, altri BATCH elementi
  const hasMore = !!items && shown < items.length
  useEffect(() => {
    const el = sentinelRef.current
    if (!hasMore || !el) return
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) setShown(n => n + BATCH)
    }, { root: bodyRef.current, rootMargin: '0px 0px 400px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, shown])

  // Swipe verso il basso per chiudere: parte dalla testata, o dalla griglia se è già in cima
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const swipe = useRef(null) // { y, armed }
  const CLOSE_AT = 110
  const onPanelTouchStart = e => {
    if (leaving || e.touches.length > 1) return
    const fromHead = !!e.target.closest('.fpm-head')
    const atTop = (bodyRef.current?.scrollTop || 0) <= 0
    swipe.current = (fromHead || atTop) ? { y: e.touches[0].clientY, armed: false } : null
  }
  const onPanelTouchMove = e => {
    const sw = swipe.current
    if (!sw) return
    const dy = e.touches[0].clientY - sw.y
    if (!sw.armed) {
      if (dy < -4) { swipe.current = null; return } // verso l'alto: è uno scroll normale
      if (dy < 8) return
      sw.armed = true
      setDragging(true)
    }
    setDragY(Math.max(0, dy))
  }
  const onPanelTouchEnd = () => {
    const sw = swipe.current
    swipe.current = null
    if (!sw?.armed) return
    setDragging(false)
    if (dragY > CLOSE_AT) {
      setLeaving(true)
      setDragY(window.innerHeight)
      setTimeout(onClose, 220)
    } else setDragY(0)
  }
  const panelStyle = (dragY || dragging) ? {
    transform: `translateY(${dragY}px)`,
    transition: dragging ? 'none' : 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
  } : undefined
  const overlayStyle = dragY ? { opacity: Math.max(0.2, 1 - dragY / 500) } : undefined

  const sharp = url => url ? url.replace(/=s\d+$/, '=s400') : url
  const viewable = items ? items.filter(canView) : []

  return (
    <div className="fpm-overlay" style={overlayStyle} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div
        className="fpm-panel"
        role="dialog"
        aria-label={`Anteprime di ${folder.name}`}
        style={panelStyle}
        onTouchStart={onPanelTouchStart}
        onTouchMove={onPanelTouchMove}
        onTouchEnd={onPanelTouchEnd}
        onTouchCancel={onPanelTouchEnd}
      >
        <div className="fpm-head">
          <svg width="16" height="16" viewBox="0 0 24 24" fill={folder.folderColorRgb || '#f59e0b'} stroke="none"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>
          <div className="fpm-title">
            <span className="fpm-name">{folder.name}</span>
            <span className="fpm-count">
              {items === null && !error ? 'Caricamento…' : error ? 'Impossibile caricare le anteprime' : `${items.length} file`}
            </span>
          </div>
          <button
            className={`fpm-icon-btn${showNames ? ' active' : ''}`}
            onClick={toggleNames}
            title={showNames ? 'Nascondi i nomi dei file' : 'Mostra i nomi dei file'}
            aria-label={showNames ? 'Nascondi i nomi dei file' : 'Mostra i nomi dei file'}
            aria-pressed={showNames}
          >
            {/* "Aa" con riga sotto = nomi in sovraimpressione */}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3 16 7 6 11 16" /><line x1="4.5" y1="12.5" x2="9.5" y2="12.5" />
              <path d="M17.5 16v-4.2a2.3 2.3 0 0 0-4.3-1.1" /><path d="M17.5 13.4h-2.2a1.6 1.6 0 1 0 0 3.2c1.2 0 2.2-.8 2.2-2" />
              <line x1="3" y1="20" x2="21" y2="20" />
              {!showNames && <line x1="4" y1="3" x2="20" y2="21" />}
            </svg>
          </button>
          <button
            className="fpm-icon-btn"
            onClick={() => { onClose(); onOpenFolder(folder) }}
            title="Apri cartella"
            aria-label="Apri cartella"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
              <polyline points="10 10 14 13 10 16" />
            </svg>
          </button>
          <button className="fpm-close" onClick={onClose} aria-label="Chiudi">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div className="fpm-body" ref={bodyRef}>
          {items === null && !error && (
            <div className="fpm-grid">{Array.from({ length: 9 }, (_, i) => <div key={i} className="fpm-cell skeleton" />)}</div>
          )}
          {items && items.length === 0 && <div className="fpm-empty">Nessun file in questa cartella</div>}
          {items && items.length > 0 && (
            <div className="fpm-grid">
              {items.slice(0, shown).map(it => (
                <div key={it.id || it.name} className={`fpm-cell${canView(it) ? ' clickable' : ''}`} title={it.name} onClick={() => { if (canView(it)) setViewer(viewable.indexOf(it)) }}>
                  {it.thumb
                    ? <img src={sharp(it.thumb)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    : <div className="fpm-noimg">{(it.name.split('.').pop() || '').toUpperCase()}</div>}
                  {isVid(it) && (
                    <span className="fpm-play" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                    </span>
                  )}
                  {showNames && <span className="fpm-cell-name">{it.name}</span>}
                </div>
              ))}
              {hasMore && Array.from({ length: Math.min(3, items.length - shown) }, (_, i) => (
                <div key={`more-${i}`} ref={i === 0 ? sentinelRef : undefined} className="fpm-cell skeleton" />
              ))}
            </div>
          )}
        </div>
      </div>
      {viewer != null && viewable[viewer] && (
        <PhotoViewer
          items={viewable}
          index={viewer}
          onIndex={setViewer}
          accessToken={accessToken}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  )
}

// Foto a tutto schermo sopra il modale anteprime: ✕ in alto a destra o swipe verso il basso.
const isVid = it => (it?.mimeType || '').startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(it?.name || '')
const isGifItem = it => it?.mimeType === 'image/gif' || /\.gif$/i.test(it?.name || '')
const canView = it => !!it?.id && (!!it.thumb || isVid(it) || isGifItem(it))

// Drive: thumbnailLink termina con =s220 → stessa immagine a 2000px; altri URL invariati
const bigThumb = it => it?.thumb ? (/=s\d+$/.test(it.thumb) ? it.thumb.replace(/=s\d+$/, '=s2000') : it.thumb) : null
const bigSrc = (it, accessToken) => isGifItem(it) ? driveMediaUrl(it.id, accessToken, 'image') : bigThumb(it)
// Per lo zoom: la stessa anteprima Drive a 4000px (se l'originale è più piccolo, Google dà quello)
const zoomSrc = it => it?.thumb && /=s\d+$/.test(it.thumb) && !isGifItem(it) ? it.thumb.replace(/=s\d+$/, '=s4000') : null

const ZOOM = 2.5
const SIDE = 0.3          // fascia sinistra/destra (30% della larghezza) = foto precedente/successiva
const DOUBLE_MS = 300
const SWIPE_X = 60

// Foto/GIF/video a tutto schermo sopra il modale.
//  • clic/tocco sul 30% sinistro o destro → foto precedente/successiva (anche ← → e swipe laterale)
//  • doppio clic/tocco nella fascia centrale → zoom 2,5× nel punto toccato (anche oltre lo schermo),
//    poi si trascina per spostarsi; altro doppio clic → torna 1×
//  • ✕ in alto a destra o swipe verso il basso → chiude
export function PhotoViewer({ items, index, onIndex, accessToken, onClose }) {
  const item = items[index]
  const video = isVid(item)
  const hasPrev = index > 0
  const hasNext = index < items.length - 1
  const videoRef = useRef(null)
  const imgRef = useRef(null)
  const [dy, setDy] = useState(0)
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [zoom, setZoom] = useState(null) // { tx, ty } quando zoomato
  const [hiRes, setHiRes] = useState(null) // anteprima 4000px, caricata al primo zoom
  const gesture = useRef(null) // { x, y, axis, tx0, ty0 }
  const lastTap = useRef(null)
  const moved = useRef(false)
  const CLOSE_AT = 110

  // cambio foto: si riparte da 1×, senza spostamenti
  useEffect(() => { setLoaded(false); setZoom(null); setHiRes(null); setDx(0); setDy(0) }, [index])

  // zoomando, carica la versione più nitida e la sostituisce appena pronta (stesso riquadro a schermo)
  useEffect(() => {
    if (!zoom || hiRes) return
    const src = zoomSrc(item)
    if (!src) return
    let alive = true
    const im = new Image()
    im.referrerPolicy = 'no-referrer'
    im.onload = () => { if (alive) setHiRes(src) }
    im.src = src
    return () => { alive = false }
  }, [zoom, hiRes, item])

  // precarica le vicine
  useEffect(() => {
    ;[items[index - 1], items[index + 1]].forEach(it => {
      if (!it || isVid(it)) return
      const src = bigSrc(it, accessToken)
      if (src) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = src }
    })
  }, [index, items, accessToken])

  const go = (d) => {
    const n = index + d
    if (n < 0 || n >= items.length) return
    onIndex(n)
  }

  useEffect(() => {
    const onKey = e => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Uscita: la foto scivola giù fuori dallo schermo, poi si chiude
  const close = () => {
    if (leaving) return
    setLeaving(true)
    setDragging(false)
    setDy(window.innerHeight)
    setTimeout(onClose, 240)
  }

  // Limiti dello spostamento da zoomato: si può arrivare a vedere ogni bordo della foto ingrandita
  const clampPan = (tx, ty) => {
    const el = imgRef.current
    if (!el) return { tx, ty }
    const w = el.offsetWidth * ZOOM, h = el.offsetHeight * ZOOM
    const lx = Math.max(0, (w - window.innerWidth) / 2 + 24)
    const ly = Math.max(0, (h - window.innerHeight) / 2 + 24)
    return { tx: Math.max(-lx, Math.min(lx, tx)), ty: Math.max(-ly, Math.min(ly, ty)) }
  }

  const toggleZoom = (x, y) => {
    if (zoom) { setZoom(null); return }
    const el = imgRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    // il punto toccato resta sotto il dito: t = -(p - centro) * (ZOOM - 1)
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2
    setZoom(clampPan(-(x - cx) * (ZOOM - 1), -(y - cy) * (ZOOM - 1)))
  }

  // ── Puntatore (dito o mouse): swipe giù = chiudi, swipe laterale = naviga, da zoomato = sposta ──
  const onPointerDown = e => {
    if (leaving || e.target.closest('.fpm-viewer-close')) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // sui video lo swipe non parte dalla barra dei controlli in basso
    const v = videoRef.current?.getBoundingClientRect()
    if (v && e.clientY > v.bottom - 70) { gesture.current = null; return }
    moved.current = false
    gesture.current = { x: e.clientX, y: e.clientY, axis: null, tx0: zoom?.tx || 0, ty0: zoom?.ty || 0, id: e.pointerId }
  }
  const onPointerMove = e => {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    const mx = e.clientX - g.x, my = e.clientY - g.y
    if (!g.axis) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
      g.axis = zoom ? 'pan' : (Math.abs(mx) > Math.abs(my) ? 'x' : 'y')
      moved.current = true
      setDragging(true)
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
    }
    if (g.axis === 'pan') setZoom(clampPan(g.tx0 + mx, g.ty0 + my))
    else if (g.axis === 'x') {
      // resistenza ai bordi (prima/ultima foto)
      const edge = (mx > 0 && !hasPrev) || (mx < 0 && !hasNext)
      setDx(edge ? mx / 4 : mx)
    } else setDy(Math.max(0, my)) // solo verso il basso
  }
  const onPointerUp = e => {
    const g = gesture.current
    gesture.current = null
    if (!g || g.id !== e.pointerId) return
    setDragging(false)
    if (g.axis === 'y') {
      if (dy > CLOSE_AT) close()
      else setDy(0)
    } else if (g.axis === 'x') {
      if (dx <= -SWIPE_X && hasNext) go(1)
      else if (dx >= SWIPE_X && hasPrev) go(-1)
      setDx(0)
    }
  }

  // ── Clic/tocco: lati = naviga, centro = doppio per zoom ──
  const onClick = e => {
    if (moved.current) { moved.current = false; return }
    if (e.target.closest('.fpm-viewer-close')) return
    const x = e.clientX, y = e.clientY
    const W = window.innerWidth
    const zone = x < W * SIDE ? 'left' : x > W * (1 - SIDE) ? 'right' : 'center'
    if (video && e.target === videoRef.current) {
      // sul video: al centro e sulla barra dei controlli il clic resta del player
      const v = videoRef.current.getBoundingClientRect()
      if (zone === 'center' || y > v.bottom - 70) return
    }
    if (!zoom && zone === 'left') { go(-1); return }
    if (!zoom && zone === 'right') { go(1); return }
    if (video) return
    const now = Date.now()
    const lt = lastTap.current
    if (lt && now - lt.t < DOUBLE_MS && Math.abs(lt.x - x) < 40 && Math.abs(lt.y - y) < 40) {
      lastTap.current = null
      toggleZoom(x, y)
    } else {
      lastTap.current = { t: now, x, y }
    }
  }

  const fade = Math.max(0, 1 - dy / 400)
  const transition = dragging ? 'none' : 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)'
  const imgStyle = zoom
    ? { transform: `translate(${zoom.tx}px, ${zoom.ty}px) scale(${ZOOM})`, transition, cursor: dragging ? 'grabbing' : 'grab' }
    : { transform: `translate(${dx}px, ${dy}px) scale(${1 - Math.min(dy, 400) / 2000})`, transition }

  const big = bigSrc(item, accessToken)
  const thumbBig = bigThumb(item)

  return (
    <div
      className={`fpm-viewer${zoom ? ' zoomed' : ''}`}
      style={{ background: `rgba(0,0,0,${0.92 * fade})`, transition: dragging ? 'none' : 'background 0.24s ease' }}
      onClick={onClick}
      onDoubleClick={e => e.preventDefault()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <button className="fpm-viewer-close" onClick={close} aria-label="Chiudi foto">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
      {!zoom && hasPrev && <span className="fpm-viewer-nav left" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg></span>}
      {!zoom && hasNext && <span className="fpm-viewer-nav right" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg></span>}
      {/* entra dal basso (swipe al contrario); dentro, la foto segue il dito */}
      <div className="fpm-viewer-stage">
        {video ? (
          // video vero: diretto da Google (service worker), parte da solo, con i controlli
          <video
            key={item.id}
            ref={videoRef}
            className="fpm-viewer-img fpm-viewer-video"
            src={driveMediaUrl(item.id, accessToken, 'video')}
            poster={thumbBig || undefined}
            controls
            autoPlay
            playsInline
            style={imgStyle}
          />
        ) : (
          <>
            {!loaded && item.thumb && <img key={`ph-${item.id}`} className="fpm-viewer-img placeholder" src={item.thumb} alt="" referrerPolicy="no-referrer" style={imgStyle} draggable={false} />}
            <img
              key={item.id}
              ref={imgRef}
              className="fpm-viewer-img"
              src={hiRes || big}
              alt={item.name}
              referrerPolicy="no-referrer"
              onLoad={() => setLoaded(true)}
              onError={() => setLoaded(true)}
              style={{ ...imgStyle, display: loaded ? 'block' : 'none' }}
              draggable={false}
            />
          </>
        )}
      </div>
      <div className="fpm-viewer-name" style={{ opacity: fade }}>
        {item.name}
        {items.length > 1 && <span className="fpm-viewer-pos">{index + 1} / {items.length}</span>}
      </div>
    </div>
  )
}
