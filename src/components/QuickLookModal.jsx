import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch'
import './QuickLookModal.css'
import { driveMediaUrl } from '../mediaStream'
import { MOBILE_QUERY } from '../hooks/useIsMobile'

function computeMasonryCols() {
  if (typeof window === 'undefined') return 3
  if (window.innerWidth <= 800) return 2
  if (window.innerWidth <= 1200) return 3
  return 4
}

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.avi', '.mkv', '.m4v', '.wmv', '.3gp', '.webm'])

function getExt(name) {
  return name?.includes('.') ? name.substring(name.lastIndexOf('.')).toLowerCase() : ''
}
function isVideo(file) {
  if (file.mimeType && file.mimeType.includes('video')) return true
  return VIDEO_EXTS.has(getExt(file.name))
}
function isGif(file) {
  return file?.mimeType === 'image/gif' || getExt(file?.name || '') === 'gif'
}
// File originali: diretti da Google tramite service worker (ripiego: proxy Vercel)
function imgSrc(file, token) {
  return driveMediaUrl(file.id, token, 'image')
}
function vidSrc(file, token) {
  return driveMediaUrl(file.id, token, 'video')
}
// Anteprima grande servita dal CDN di Google, già ridimensionata: compare subito
function bigThumb(file, size = 2000) {
  const t = file?.thumbnailLink
  if (!t) return null
  return /=s\d+/.test(t) ? t.replace(/=s\d+(-[^&]*)?$/, `=s${size}`) : t
}

const BtnIcon = ({ onClick, title, children }) => (
  <button
    onClick={e => { e.stopPropagation(); onClick() }}
    title={title}
    style={{
      width: 48, height: 48, borderRadius: '50%', border: 'none',
      background: 'rgba(0,0,0,0.62)', backdropFilter: 'blur(4px)',
      color: 'white', cursor: 'pointer',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 0, transition: 'background 0.12s, transform 0.1s',
    }}
    onMouseEnter={e => { e.currentTarget.style.background = 'rgba(0,0,0,0.88)'; e.currentTarget.style.transform = 'scale(1.1)' }}
    onMouseLeave={e => { e.currentTarget.style.background = 'rgba(0,0,0,0.62)'; e.currentTarget.style.transform = 'scale(1)' }}
  >
    {children}
  </button>
)

const ICrop = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>
  </svg>
)
const IEdit = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z"/>
  </svg>
)
const IExpand = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6"/></svg>
)
const IShrink = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6"/></svg>
)
const ILoop = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>
  </svg>
)
const IDownload = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
)
const ITrash = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
  </svg>
)
const ICopy = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
  </svg>
)
const IZoomIn = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>
  </svg>
)
const IZoomOut = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/>
  </svg>
)
const IWidthFit = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
  </svg>
)
const IWidthAlways = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <line x1="3" y1="12" x2="21" y2="12"/><polyline points="7 8 3 12 7 16"/><polyline points="17 8 21 12 17 16"/>
  </svg>
)

const Spinner = () => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 80, minHeight: 80 }}>
    <svg width="36" height="36" viewBox="0 0 36 36" fill="none" style={{ animation: 'ql-spin 0.9s linear infinite' }}>
      <circle cx="18" cy="18" r="14" stroke="rgba(255,255,255,0.12)" strokeWidth="3"/>
      <path d="M18 4a14 14 0 0 1 14 14" stroke="rgba(255,255,255,0.75)" strokeWidth="3" strokeLinecap="round"/>
    </svg>
  </div>
)

const ZOOM_STEP = 25
const ZOOM_MIN = 25
const ZOOM_MAX = 400

function FilePreview({ file, token, loop = false, onLoopChange, big = false, swipeGateRef }) {
  const [ready, setReady] = useState(false)
  // fitted: l'originale è caricato E già adattato allo schermo → solo allora sostituisce l'anteprima
  // (prima l'anteprima spariva e l'originale entrava in dissolvenza: la foto "spariva e ricompariva")
  const [fitted, setFitted] = useState(false)
  const [realAspectRatio, setRealAspectRatio] = useState(null)
  // Loop video: preferenza ricordata; a fine riproduzione compare il tasto "Riproduci in loop"
  const [ended, setEnded] = useState(false)
  const videoElRef = useRef(null)
  useEffect(() => { setEnded(false) }, [file.id])
  const [naturalSize, setNaturalSize] = useState(null) // { w, h }
  const [scalePct, setScalePct] = useState(100)
  const [fitMode, setFitMode] = useState('contain') // 'contain' | 'width' | 'fill' | 'manual'
  const containerRef = useRef(null)
  const transformRef = useRef(null)
  const thumb = file.thumbnailLink || null
  const sharpThumb = bigThumb(file, 2000)
  const [origFailed, setOrigFailed] = useState(false)
  useEffect(() => { setOrigFailed(false) }, [file.id])

  useEffect(() => {
    setReady(false)
    setFitted(false)
    setNaturalSize(null)
    setScalePct(100)
    setFitMode('contain')
  }, [file.id])

  const isPortrait = naturalSize && naturalSize.h > naturalSize.w
  const computeFitScale = () => {
    const c = containerRef.current
    if (!c || !naturalSize) return 1
    const fit = Math.min(c.clientWidth / naturalSize.w, c.clientHeight / naturalSize.h)
    return big ? fit : Math.min(fit, 1) // "Grande": ingrandisce oltre la dimensione reale, senza crop
  }
  const computeWidthScale = () => {
    const c = containerRef.current
    if (!c || !naturalSize) return 1
    return c.clientWidth / naturalSize.w
  }
  const computeHeightScale = () => {
    const c = containerRef.current
    if (!c || !naturalSize) return 1
    return c.clientHeight / naturalSize.h
  }

  const applyScale = (scale, mode, animationTime = 200) => {
    // il minimo non deve impedire l'Adatta: su telefono le foto grandi stanno sotto il 25%
    const minS = Math.min(ZOOM_MIN / 100, computeFitScale())
    const clamped = Math.min(ZOOM_MAX / 100, Math.max(minS, scale))
    setFitMode(mode)
    transformRef.current?.centerView(clamped, animationTime)
  }

  const zoomIn = () => {
    const cur = (transformRef.current?.state || transformRef.current?.instance?.transformState)?.scale ?? 1
    applyScale(cur + ZOOM_STEP / 100, 'manual')
  }
  const zoomOut = () => {
    const cur = (transformRef.current?.state || transformRef.current?.instance?.transformState)?.scale ?? 1
    applyScale(cur - ZOOM_STEP / 100, 'manual')
  }
  const resetZoom = () => applyScale(computeFitScale(), 'contain')
  const toggleFullWidth = () => {
    if (fitMode === 'fill') { resetZoom(); return }
    applyScale(isPortrait ? computeHeightScale() : computeWidthScale(), 'fill')
  }
  const toggleFitWidth = () => {
    if (fitMode === 'width') { resetZoom(); return }
    applyScale(computeWidthScale(), 'width')
  }

  // Swipe tra i file (gestito da QuickLookModal): consentito se la foto non è ingrandita,
  // oppure se è ingrandita ma già al bordo nella direzione dello swipe (come Foto su iPhone).
  // Sui video non parte dalla barra dei controlli in basso.
  if (swipeGateRef) {
    swipeGateRef.current = (clientY) => {
      if (isVideo(file)) {
        const v = videoElRef.current?.getBoundingClientRect()
        if (v && clientY > v.bottom - 70) return { prev: false, next: false, close: false }
        return { prev: true, next: true, close: true }
      }
      const st = (transformRef.current?.state || transformRef.current?.instance?.transformState)
      const c = containerRef.current
      if (!st || !c || !naturalSize) return { prev: true, next: true, close: true }
      if (st.scale <= computeFitScale() * 1.02) return { prev: true, next: true, close: true }
      const contentW = naturalSize.w * st.scale
      return {
        close: st.positionY >= -2,                         // ingrandita: chiude solo se già in cima
        prev: st.positionX >= -2,                          // già al bordo sinistro → swipe a destra = precedente
        next: st.positionX + contentW <= c.clientWidth + 2, // già al bordo destro → swipe a sinistra = successiva
      }
    }
  }

  const handleImgLoad = (e) => {
    setReady(true)
    setNaturalSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
  }

  // applica il fit "Adatta" iniziale non appena conosciamo la dimensione nativa
  useEffect(() => {
    if (!naturalSize) return
    if (transformRef.current) applyScale(computeFitScale(), 'contain', 0)
    requestAnimationFrame(() => requestAnimationFrame(() => setFitted(true)))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [naturalSize])

  // Attivando/disattivando "Grande" il contenitore cambia misura: rifaccio l'Adatta
  useEffect(() => {
    if (!naturalSize || !transformRef.current) return
    const t = setTimeout(() => applyScale(computeFitScale(), 'contain', 150), 30)
    return () => clearTimeout(t)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [big])

  // ricalcola il fit attivo al resize della finestra (non per lo zoom manuale)
  useEffect(() => {
    const onResize = () => {
      if (fitMode === 'manual' || !naturalSize) return
      const scale = fitMode === 'width'
        ? computeWidthScale()
        : fitMode === 'fill'
          ? (isPortrait ? computeHeightScale() : computeWidthScale())
          : computeFitScale()
      transformRef.current?.centerView(scale, 0)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitMode, isPortrait, naturalSize])

  useEffect(() => {
    if (isVideo(file)) return
    const handler = (e) => {
      if (e.key === 'ArrowUp') { e.preventDefault(); zoomIn() }
      if (e.key === 'ArrowDown') { e.preventDefault(); zoomOut() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id])

  if (!token) {
    return (
      <iframe
        src={`https://drive.google.com/file/d/${file.id}/preview`}
        style={{ width: '100%', height: 'calc(100vh - 100px)', border: 'none', borderRadius: '8px', background: '#111', display: 'block' }}
        allow="autoplay"
        title={file.name}
      />
    )
  }

  if (isVideo(file)) {
    const vw = file.videoMediaMetadata?.width
    const vh = file.videoMediaMetadata?.height
    const aspectRatio = realAspectRatio || (vw && vh ? `${vw} / ${vh}` : undefined)
    return (
      <div style={big ? {
        // "Grande": il video riempie tutta l'area del QuickLook (contain: niente crop)
        position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: '100%', height: 'calc(100vh - 90px)',
      } : {
        position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%',
        ...(aspectRatio ? { aspectRatio, maxHeight: 'calc(100vh - 120px)', maxWidth: '100%' } : { height: 'calc(100vh - 120px)' }),
      }}>
        {!ready && thumb && (
          <img
            src={thumb}
            alt=""
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(2px)', transform: 'scale(1.02)', borderRadius: 8 }}
          />
        )}
        {!ready && <div style={{ position: 'relative', zIndex: 1 }}><Spinner /></div>}
        <video
          key={file.id}
          ref={videoElRef}
          src={vidSrc(file, token)}
          controls
          autoPlay
          loop={loop}
          onEnded={() => setEnded(true)}
          onPlay={() => setEnded(false)}
          onLoadedMetadata={e => {
            const v = e.currentTarget
            if (v.videoWidth && v.videoHeight) setRealAspectRatio(`${v.videoWidth} / ${v.videoHeight}`)
          }}
          onCanPlay={() => setReady(true)}
          style={big ? {
            width: '100%', height: '100%', objectFit: 'contain', borderRadius: 8,
            display: ready ? 'block' : 'none', position: 'relative', zIndex: 1,
          } : {
            maxWidth: '100%', maxHeight: 'calc(100vh - 120px)', borderRadius: 8, background: '#111',
            display: ready ? 'block' : 'none', position: 'relative', zIndex: 1,
            ...(aspectRatio ? { aspectRatio } : {}),
          }}
        />
        {ended && !loop && (
          <button
            onClick={e => {
              e.stopPropagation()
              onLoopChange?.(true)
              setEnded(false)
              const v = videoElRef.current
              if (v) { v.currentTime = 0; v.play().catch(() => {}) }
            }}
            style={{
              position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: 2,
              display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 999,
              border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 600,
              background: 'rgba(0,0,0,0.7)', color: 'white', backdropFilter: 'blur(6px)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
            }}
          >
            <ILoop /> Riproduci in loop
          </button>
        )}
      </div>
    )
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%', height: big ? 'calc(100vh - 90px)' : 'calc(100vh - 120px)', overflow: 'hidden', borderRadius: 8 }}>
      {/* anteprima grande e nitida di Google mentre arriva l'originale */}
      {!fitted && sharpThumb && (
        <img
          src={sharpThumb}
          alt=""
          referrerPolicy="no-referrer"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', borderRadius: 8, zIndex: 2 }}
        />
      )}
      {/* spinner over placeholder when no thumb */}
      {!ready && !thumb && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
          <Spinner />
        </div>
      )}
      <TransformWrapper
        key={file.id}
        ref={transformRef}
        initialScale={1}
        minScale={naturalSize ? Math.min(ZOOM_MIN / 100, computeFitScale()) : ZOOM_MIN / 100}
        maxScale={ZOOM_MAX / 100}
        centerOnInit
        limitToBounds
        wheel={{ disabled: true }}
        doubleClick={{ disabled: true }}
        onTransformed={(_ref, state) => setScalePct(Math.round(state.scale * 100))}
      >
        <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }}>
          <img
            src={origFailed && sharpThumb ? sharpThumb : imgSrc(file, token)}
            alt={file.name}
            onLoad={handleImgLoad}
            onError={() => { if (!origFailed && sharpThumb) setOrigFailed(true); else { setReady(true); setFitted(true) } }}
            draggable={false}
            style={{
              display: 'block',
              borderRadius: 8,
              opacity: fitted ? 1 : 0, // scambio istantaneo con l'anteprima (stessa foto, stessa posizione)
              cursor: 'grab',
            }}
          />
        </TransformComponent>
      </TransformWrapper>
      {ready && (
        <div className="ql-zoom-controls" onClick={e => e.stopPropagation()}>
          <button className="ql-zoom-btn" onClick={zoomOut} title="Riduci zoom"><IZoomOut /></button>
          <span className="ql-zoom-pct" onClick={resetZoom} title="Adatta alla finestra">{fitMode === 'manual' ? `${scalePct}%` : 'Originale'}</span>
          <button className="ql-zoom-btn" onClick={zoomIn} title="Aumenta zoom"><IZoomIn /></button>
          <span className="ql-zoom-sep" />
          <button className={`ql-zoom-btn${fitMode === 'fill' ? ' active' : ''}`} onClick={toggleFullWidth} title={isPortrait ? 'Altezza 100%' : 'Larghezza 100%'}><IWidthFit /></button>
          <button className={`ql-zoom-btn${fitMode === 'width' ? ' active' : ''}`} onClick={toggleFitWidth} title="Adatta larghezza (sempre 100%)"><IWidthAlways /></button>
        </div>
      )}
    </div>
  )
}

const IPlay = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="white">
    <path d="M8 5v14l11-7z" />
  </svg>
)

function FilePreviewGrid({ file, token, onClick }) {
  const [ready, setReady] = useState(false)
  const thumb = file.thumbnailLink || null

  if (!token) {
    return (
      <iframe
        src={`https://drive.google.com/file/d/${file.id}/preview`}
        style={{ width: '100%', height: 240, border: 'none', borderRadius: '8px', background: '#111', display: 'block' }}
        allow="autoplay"
        title={file.name}
      />
    )
  }

  if (isVideo(file)) {
    const vw = file.videoMediaMetadata?.width
    const vh = file.videoMediaMetadata?.height
    const aspectRatio = vw && vh ? `${vw} / ${vh}` : undefined
    return (
      <div
        onClick={onClick}
        style={{ position: 'relative', width: '100%', overflow: 'hidden', borderRadius: 8, cursor: 'pointer', ...(aspectRatio ? { aspectRatio } : { minHeight: 160 }) }}
      >
        {thumb ? (
          <img
            src={thumb}
            alt=""
            onLoad={() => setReady(true)}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }}
          />
        ) : (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#111' }}><Spinner /></div>
        )}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.18)' }}>
          <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <IPlay />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div onClick={onClick} style={{ position: 'relative', width: '100%', borderRadius: 8, overflow: 'hidden', cursor: 'pointer' }}>
      {!ready && thumb && (
        <img
          src={thumb}
          alt=""
          style={{ width: '100%', display: 'block', filter: 'blur(6px)', transform: 'scale(1.02)', borderRadius: 8, opacity: 0.5 }}
        />
      )}
      {!ready && !thumb && <Spinner />}
      {/* colonne: basta l'anteprima ridimensionata di Google; le GIF restano originali per animarsi */}
      <img
        key={file.id}
        src={!isGif(file) && bigThumb(file, 1000) ? bigThumb(file, 1000) : imgSrc(file, token)}
        alt={file.name}
        referrerPolicy="no-referrer"
        onLoad={() => setReady(true)}
        onError={() => setReady(true)}
        style={{ width: '100%', display: ready ? 'block' : 'none', borderRadius: 8 }}
      />
    </div>
  )
}

export default function QuickLookModal({ files, auth, onClose, onPrev, onNext, currentIndex, total, onCrop, onRename, onDownload, onDelete, onDuplicate }) {
  const hasActions = onCrop || onRename || onDownload || onDelete || onDuplicate
  const token = auth?.accessToken || null
  // Loop video: preferenza ricordata tra un video e l'altro
  const [videoLoop, setVideoLoopState] = useState(() => localStorage.getItem('br_video_loop') === '1')
  const setVideoLoop = (v) => { setVideoLoopState(v); localStorage.setItem('br_video_loop', v ? '1' : '0') }
  const [masonryCols, setMasonryCols] = useState(() => computeMasonryCols())
  // "Grande" per video e GIF: riempie l'area del QuickLook (header e toolbar restano). Ricordato.
  const [bigMedia, setBigMediaState] = useState(() => localStorage.getItem('br_ql_big') === '1')
  const setBigMedia = (v) => { setBigMediaState(v); localStorage.setItem('br_ql_big', v ? '1' : '0') }
  const [focusedIndex, setFocusedIndex] = useState(null)

  const isGridFocused = files && files.length > 1 && focusedIndex !== null
  const hasNav = (onPrev && onNext && total > 1) || isGridFocused
  const activeFile = isGridFocused ? files[focusedIndex] : files?.[0]
  const curIdx = isGridFocused ? focusedIndex : currentIndex
  const totalCount = isGridFocused ? files.length : total
  const goPrev = isGridFocused ? () => setFocusedIndex(i => Math.max(0, i - 1)) : onPrev
  const goNext = isGridFocused ? () => setFocusedIndex(i => Math.min(files.length - 1, i + 1)) : onNext

  // Gesti con un dito: sinistra = successivo, destra = precedente, giù = chiudi.
  // Il contenuto segue il dito (solo nelle direzioni consentite dal gate di FilePreview).
  // Chiusura animata: il contenuto riscende verso il basso sfumando, poi si chiude davvero
  const [closing, setClosing] = useState(false)
  const closingRef = useRef(false)
  const requestClose = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    setClosing(true)
    const mobile = window.matchMedia(MOBILE_QUERY).matches
    setTimeout(() => onClose(), mobile ? 260 : 120)
  }, [onClose])

  // Mentre il QuickLook è aperto la pagina non deve fare "tira per aggiornare"
  useEffect(() => {
    document.documentElement.classList.add('ql-open')
    return () => document.documentElement.classList.remove('ql-open')
  }, [])

  // Mobile: la salita dal basso parte quando il primo contenuto è pronto (miniatura, foto o
  // video), altrimenti finirebbe a vuoto mentre la foto arriva dalla rete. Max 700 ms di attesa.
  const contentRef = useRef(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const el = contentRef.current
    if (!el) return
    const go = () => setShown(true)
    if ([...el.querySelectorAll('img')].some(i => i.complete && i.naturalWidth > 0)) { requestAnimationFrame(go); return }
    el.addEventListener('load', go, true)        // load non fa bubbling, ma passa in cattura
    el.addEventListener('loadeddata', go, true)
    const t = setTimeout(go, 700)
    return () => { el.removeEventListener('load', go, true); el.removeEventListener('loadeddata', go, true); clearTimeout(t) }
  }, [])

  const swipeGateRef = useRef(null)
  const swipeRef = useRef(null)
  const [swipeDrag, setSwipeDrag] = useState(null) // { dx, dy, axis }
  // Carosello: la foto esce dal lato dello swipe e la nuova entra dall'altro
  const [slide, setSlide] = useState(null) // { x, anim }
  const slideTo = (dir) => { // dir: 1 = successiva, -1 = precedente
    const W = window.innerWidth
    setSlide({ x: -dir * W, anim: true })
    setTimeout(() => {
      if (dir > 0) goNext(); else goPrev()
      setSlide({ x: dir * W, anim: false })
      requestAnimationFrame(() => requestAnimationFrame(() => setSlide({ x: 0, anim: true })))
      setTimeout(() => setSlide(null), 260)
    }, 170)
  }
  const onSwipeStart = (e) => {
    if (e.touches.length !== 1) { swipeRef.current = null; setSwipeDrag(null); return }
    const t = e.touches[0]
    const gate = swipeGateRef.current ? swipeGateRef.current(t.clientY) : { prev: true, next: true, close: true }
    if (!hasNav) { gate.prev = false; gate.next = false }
    if (curIdx <= 0) gate.prev = false                 // niente oltre la prima/ultima
    if (curIdx >= totalCount - 1) gate.next = false
    swipeRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), gate, axis: null }
  }
  const onSwipeMove = (e) => {
    const sw = swipeRef.current
    if (!sw) return
    if (e.touches.length > 1) { swipeRef.current = null; setSwipeDrag(null); return } // pinch
    const t = e.touches[0]
    const dx = t.clientX - sw.x
    const dy = t.clientY - sw.y
    if (!sw.axis && Math.hypot(dx, dy) > 10) sw.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    if (sw.axis === 'x' && ((dx < 0 && sw.gate.next) || (dx > 0 && sw.gate.prev))) setSwipeDrag({ dx, dy: 0, axis: 'x' })
    else if (sw.axis === 'y' && dy > 0 && sw.gate.close) setSwipeDrag({ dx: 0, dy, axis: 'y' })
    else setSwipeDrag(null)
  }
  const onSwipeEnd = (e) => {
    const sw = swipeRef.current
    swipeRef.current = null
    const d = swipeDrag
    setSwipeDrag(null)
    if (!sw || !d || e.touches.length > 0) return
    const fast = Date.now() - sw.time < 300
    if (d.axis === 'x') {
      if (Math.abs(d.dx) < 70 && !(fast && Math.abs(d.dx) > 35)) return
      slideTo(d.dx < 0 ? 1 : -1)
    } else if (d.axis === 'y' && (d.dy > 110 || (fast && d.dy > 50))) {
      requestClose()
    }
  }

  useEffect(() => { setFocusedIndex(null) }, [files])

  const activeIsZoomable = !!activeFile && (isVideo(activeFile) || isGif(activeFile))
  const isBig = bigMedia && activeIsZoomable

  useEffect(() => {
    const handler = (e) => {
      if (activeIsZoomable && (e.key === 'f' || e.key === 'F')) { e.preventDefault(); setBigMedia(!bigMedia); return }
      if (e.key === 'Escape' || e.key === ' ') { e.preventDefault(); requestClose() }
      if (hasNav && e.key === 'ArrowLeft') { e.preventDefault(); goPrev() }
      if (hasNav && e.key === 'ArrowRight') { e.preventDefault(); goNext() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestClose, goPrev, goNext, hasNav, bigMedia, activeIsZoomable])

  useEffect(() => {
    const onResize = () => setMasonryCols(computeMasonryCols())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const masonryColumns = useMemo(() => {
    const cols = Array.from({ length: masonryCols }, () => [])
    ;(files || []).forEach((file, idx) => cols[idx % masonryCols].push({ file, idx }))
    return cols
  }, [files, masonryCols])

  if (!files || files.length === 0) return null

  return (
    <div
      className={`ql-root${closing ? ' closing' : ''}`}
      onClick={e => { if (e.target === e.currentTarget) requestClose() }}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: `rgba(0,0,0,${closing ? 0 : swipeDrag?.axis === 'y' ? 0.85 * Math.max(0.2, 1 - swipeDrag.dy / 400) : 0.85})`,
        display: 'flex', flexDirection: 'column',
      }}
    >
      {/* Header */}
      <div
        onClick={e => e.stopPropagation()}
        className="ql-head"
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '10px 16px', background: 'rgba(0,0,0,0.6)', flexShrink: 0,
        }}
      >
        <div className="ql-head-left" style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
          {isGridFocused && (
            <button onClick={() => setFocusedIndex(null)} style={{ background: 'none', border: 'none', color: 'white', fontSize: '13px', cursor: 'pointer', opacity: 0.8, padding: '0 4px', display: 'flex', alignItems: 'center', gap: '4px' }}>← griglia</button>
          )}
          {hasNav && (
            <button className="ql-head-arrow" onClick={goPrev} style={{ background: 'none', border: 'none', color: 'white', fontSize: '18px', cursor: 'pointer', opacity: curIdx === 0 ? 0.3 : 0.8, padding: '0 4px' }}>←</button>
          )}
          {/* nome su una riga: se è lungo si scorre col dito (mobile) */}
          <span className="ql-head-name" style={{ color: 'white', fontSize: '13px', fontWeight: 500 }}>
            {activeFile?.name}
          </span>
          {hasNav && <span className="ql-head-count" style={{ color: 'rgba(255,255,255,0.4)', fontSize: '13px', flexShrink: 0, whiteSpace: 'nowrap' }}>{curIdx + 1} / {totalCount}</span>}
          {hasNav && (
            <button className="ql-head-arrow" onClick={goNext} style={{ background: 'none', border: 'none', color: 'white', fontSize: '18px', cursor: 'pointer', opacity: curIdx === totalCount - 1 ? 0.3 : 0.8, padding: '0 4px' }}>→</button>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0, marginLeft: 12 }}>
          <span className="ql-head-hint" style={{ color: 'rgba(255,255,255,0.4)', fontSize: '11px' }}>ESC per chiudere{hasNav ? ' · ← → naviga' : ''}{activeFile && !isVideo(activeFile) ? ' · ↑↓ zoom' : ''}</span>
          <button className="ql-head-close" onClick={requestClose} style={{ background: 'none', border: 'none', color: 'white', fontSize: '20px', cursor: 'pointer', lineHeight: 1, padding: '0 4px' }}>✕</button>
        </div>
      </div>

      {/* Content */}
      <div
        ref={contentRef}
        className={`ql-content${shown ? ' shown' : ''}${closing ? ' closing' : ''}`}
        onClick={e => { if (e.target === e.currentTarget) requestClose() }}
        style={{ flex: 1, overflow: 'auto', padding: '16px', display: 'flex', alignItems: (files.length > 1 && !isGridFocused) ? 'flex-start' : 'center', justifyContent: 'center' }}
      >
        {(files.length === 1 || isGridFocused) ? (
          <div
            className={`ql-img-wrap${isBig ? ' big' : ''}`}
            // fase di cattura: la libreria dello zoom blocca la propagazione dei touch sulla foto
            onTouchStartCapture={onSwipeStart}
            onTouchMoveCapture={onSwipeMove}
            onTouchEndCapture={onSwipeEnd}
            onTouchCancelCapture={() => { swipeRef.current = null; setSwipeDrag(null) }}
            // giù per chiudere: si muove tutto il riquadro
            style={{
              transform: swipeDrag?.axis === 'y'
                ? `translateY(${swipeDrag.dy}px) scale(${1 - Math.min(swipeDrag.dy, 400) / 2000})`
                : 'none',
              transition: swipeDrag?.axis === 'y' ? 'none' : 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* sinistra/destra e carosello: si muove solo la foto/video, il riquadro grigio resta fermo */}
            <div
              className="ql-slide"
              style={{
                width: '100%',
                transform: swipeDrag?.axis === 'x'
                  ? `translateX(${swipeDrag.dx}px)`
                  : slide ? `translateX(${slide.x}px)` : 'none',
                transition: swipeDrag?.axis === 'x' || (slide && !slide.anim) ? 'none' : slide ? 'transform 0.17s ease-in' : 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <FilePreview file={activeFile} token={token} loop={videoLoop} onLoopChange={setVideoLoop} big={isBig} swipeGateRef={swipeGateRef} />
            </div>
            {(hasActions || activeIsZoomable) && (
              <div className="ql-actions" onClick={e => e.stopPropagation()}>
                {activeIsZoomable && (
                  <div className="ql-round-group">
                    <button
                      className={`ql-loop-btn${isBig ? ' active' : ''}`}
                      onClick={e => { e.stopPropagation(); setBigMedia(!bigMedia) }}
                      title={isBig ? 'Dimensione normale (F)' : 'Ingrandisci a tutta area (F)'}
                    >
                      {isBig ? <IShrink /> : <IExpand />}
                    </button>
                    {isVideo(activeFile) && (
                      <button
                        className={`ql-loop-btn${videoLoop ? ' active' : ''}`}
                        onClick={e => { e.stopPropagation(); setVideoLoop(!videoLoop) }}
                        title={videoLoop ? 'Loop attivo: clicca per disattivare' : 'Ripeti in loop'}
                      >
                        <ILoop />
                      </button>
                    )}
                  </div>
                )}
                {onCrop && <BtnIcon onClick={onCrop} title="Ritaglia"><ICrop /></BtnIcon>}
                {onRename && <BtnIcon onClick={onRename} title="Rinomina"><IEdit /></BtnIcon>}
                {onDownload && <BtnIcon onClick={onDownload} title="Scarica"><IDownload /></BtnIcon>}
                {onDuplicate && <BtnIcon onClick={onDuplicate} title="Duplica"><ICopy /></BtnIcon>}
                {onDelete && <BtnIcon onClick={onDelete} title="Elimina"><ITrash /></BtnIcon>}
              </div>
            )}
          </div>
        ) : (
          <div className="ql-masonry">
            {masonryColumns.map((col, ci) => (
              <div className="ql-masonry-col" key={ci}>
                {col.map(({ file, idx }) => (
                  <div className="ql-masonry-item" key={file.id}>
                    <FilePreviewGrid file={file} token={token} onClick={() => setFocusedIndex(idx)} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Side nav arrows */}
      {hasNav && (
        <>
          <button
            onClick={e => { e.stopPropagation(); goPrev() }}
            style={{ position: 'fixed', left: 0, top: '50%', transform: 'translateY(-50%)', background: 'rgba(0,0,0,0.4)', border: 'none', color: 'white', fontSize: '28px', padding: '20px 14px', cursor: 'pointer', opacity: curIdx === 0 ? 0.2 : 0.7, borderRadius: '0 8px 8px 0', transition: 'opacity 0.15s' }}
          >‹</button>
          <button
            onClick={e => { e.stopPropagation(); goNext() }}
            style={{ position: 'fixed', right: 0, top: '50%', transform: 'translateY(-50%)', background: 'rgba(0,0,0,0.4)', border: 'none', color: 'white', fontSize: '28px', padding: '20px 14px', cursor: 'pointer', opacity: curIdx === totalCount - 1 ? 0.2 : 0.7, borderRadius: '8px 0 0 8px', transition: 'opacity 0.15s' }}
          >›</button>
        </>
      )}
    </div>
  )
}
