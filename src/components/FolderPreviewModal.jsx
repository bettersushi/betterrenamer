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
  const [viewer, setViewer] = useState(null) // elemento aperto a tutto schermo
  const [shown, setShown] = useState(BATCH)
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
      if (viewer) setViewer(null) // Esc chiude prima la foto, poi il modale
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
          <button className="fpm-open" onClick={() => { onClose(); onOpenFolder(folder) }}>Apri cartella</button>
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
                <div key={it.id || it.name} className={`fpm-cell${canView(it) ? ' clickable' : ''}`} title={it.name} onClick={() => { if (canView(it)) setViewer(it) }}>
                  {it.thumb
                    ? <img src={sharp(it.thumb)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    : <div className="fpm-noimg">{(it.name.split('.').pop() || '').toUpperCase()}</div>}
                  {isVid(it) && (
                    <span className="fpm-play" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                    </span>
                  )}
                  <span className="fpm-cell-name">{it.name}</span>
                </div>
              ))}
              {hasMore && Array.from({ length: Math.min(3, items.length - shown) }, (_, i) => (
                <div key={`more-${i}`} ref={i === 0 ? sentinelRef : undefined} className="fpm-cell skeleton" />
              ))}
            </div>
          )}
        </div>
      </div>
      {viewer && <PhotoViewer item={viewer} accessToken={accessToken} onClose={() => setViewer(null)} />}
    </div>
  )
}

// Foto a tutto schermo sopra il modale anteprime: ✕ in alto a destra o swipe verso il basso.
const isVid = it => (it?.mimeType || '').startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(it?.name || '')
const isGifItem = it => it?.mimeType === 'image/gif' || /\.gif$/i.test(it?.name || '')
const canView = it => !!it?.id && (!!it.thumb || isVid(it) || isGifItem(it))

// Foto/GIF/video a tutto schermo sopra il modale: ✕ in alto a destra o swipe verso il basso.
function PhotoViewer({ item, accessToken, onClose }) {
  const video = isVid(item)
  const gif = isGifItem(item)
  const videoRef = useRef(null)
  const [dy, setDy] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const startY = useRef(null)
  const [leaving, setLeaving] = useState(false)
  const CLOSE_AT = 110

  // Uscita: la foto scivola giù fuori dallo schermo, poi si chiude
  const close = () => {
    if (leaving) return
    setLeaving(true)
    setDragging(false)
    setDy(window.innerHeight)
    setTimeout(onClose, 240)
  }

  // Drive: thumbnailLink termina con =s220 → stessa immagine a 2000px; altri URL invariati
  const thumbBig = item.thumb ? (/=s\d+$/.test(item.thumb) ? item.thumb.replace(/=s\d+$/, '=s2000') : item.thumb) : null
  // GIF: l'originale animato (la miniatura di Google è ferma); foto: anteprima 2000px
  const big = gif ? driveMediaUrl(item.id, accessToken, 'image') : thumbBig

  const onStart = e => {
    // sui video lo swipe non parte dalla barra dei controlli in basso
    const v = videoRef.current?.getBoundingClientRect()
    if (v && e.touches[0].clientY > v.bottom - 70) { startY.current = null; return }
    startY.current = e.touches[0].clientY
    setDragging(true)
  }
  const onMove = e => {
    if (startY.current == null) return
    setDy(Math.max(0, e.touches[0].clientY - startY.current)) // solo verso il basso
  }
  const onEnd = () => {
    setDragging(false)
    startY.current = null
    if (dy > CLOSE_AT) close()
    else setDy(0)
  }

  const fade = Math.max(0, 1 - dy / 400)
  const imgStyle = {
    transform: `translateY(${dy}px) scale(${1 - Math.min(dy, 400) / 2000})`,
    transition: dragging ? 'none' : 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
  }

  return (
    <div
      className="fpm-viewer"
      style={{ background: `rgba(0,0,0,${0.92 * fade})`, transition: dragging ? 'none' : 'background 0.24s ease' }}
      onClick={e => { if (e.target === e.currentTarget || e.target.classList.contains('fpm-viewer-stage')) close() }}
      onTouchStart={onStart}
      onTouchMove={onMove}
      onTouchEnd={onEnd}
      onTouchCancel={onEnd}
    >
      <button className="fpm-viewer-close" onClick={close} aria-label="Chiudi foto">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
      {/* entra dal basso (swipe al contrario); dentro, la foto segue il dito */}
      <div className="fpm-viewer-stage">
        {video ? (
          // video vero: diretto da Google (service worker), parte da solo, con i controlli
          <video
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
            {!loaded && item.thumb && <img className="fpm-viewer-img placeholder" src={item.thumb} alt="" referrerPolicy="no-referrer" style={imgStyle} draggable={false} />}
            <img
              className="fpm-viewer-img"
              src={big}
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
      <div className="fpm-viewer-name" style={{ opacity: fade }}>{item.name}</div>
    </div>
  )
}
