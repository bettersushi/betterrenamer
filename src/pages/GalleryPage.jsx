import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { getFolderInfo, listFilesRecursive } from '../drive'
import { buildGalleryHtml, downloadBlob } from '../galleryExport'
import './GalleryPage.css'

// Galleria GIF di una cartella Drive (sottocartelle incluse), aperta da
// /galleria/<folderId>. Le GIF si scaricano dal browser direttamente da Drive
// (niente proxy: le GIF possono superare il limite di risposta delle function)
// in modo lazy, max MAX_CONCURRENT alla volta, e diventano object URL.

const MAX_CONCURRENT = 4
const isGif = (f) => f.mimeType === 'image/gif' || /\.gif$/i.test(f.name || '')
const naturalSort = (a, b) => a.localeCompare(b, 'it', { numeric: true, sensitivity: 'base' })

export default function GalleryPage({ auth, onTokenRefresh }) {
  const { folderId } = useParams()
  const tokenRef = useRef(auth?.accessToken)
  tokenRef.current = auth?.accessToken
  const refreshRef = useRef(null)

  const [folderName, setFolderName] = useState('')
  const [groups, setGroups] = useState(null) // [{folderId, folderName, files}]
  const [status, setStatus] = useState('Carico la cartella…')
  const [error, setError] = useState('')
  const [srcs, setSrcs] = useState({}) // id -> objectURL | 'error'
  const [lightbox, setLightbox] = useState(null) // indice in allFiles
  const [copied, setCopied] = useState(false)

  // Rinnova il token una sola volta anche se più richieste ricevono 401 insieme.
  const refreshToken = useCallback(async () => {
    if (!refreshRef.current) {
      refreshRef.current = Promise.resolve(onTokenRefresh?.())
        .then(t => { if (t) tokenRef.current = t; return t })
        .finally(() => { setTimeout(() => { refreshRef.current = null }, 2000) })
    }
    return refreshRef.current
  }, [onTokenRefresh])

  const withAuth = useCallback(async (fn) => {
    try { return await fn(tokenRef.current) } catch (e) {
      if (e?.status !== 401) throw e
      const t = await refreshToken()
      if (!t) throw e
      return fn(t)
    }
  }, [refreshToken])

  // Caricamento elenco
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const info = await withAuth(t => getFolderInfo(t, folderId))
        if (cancelled) return
        setFolderName(info?.name || '')
        document.title = `GIF · ${info?.name || 'Galleria'}`
        const res = await withAuth(t => listFilesRecursive(t, folderId, info?.name || '', true,
          (name, n) => !cancelled && setStatus(`Cerco GIF… ${name} (${n} file)`)))
        if (cancelled) return
        const gs = res
          .map(g => ({ ...g, files: g.files.filter(isGif).sort((a, b) => naturalSort(a.name, b.name)) }))
          .filter(g => g.files.length > 0)
          .sort((a, b) => (a.folderId === folderId ? -1 : b.folderId === folderId ? 1 : naturalSort(a.folderName, b.folderName)))
        setGroups(gs)
      } catch (e) {
        if (!cancelled) setError(e?.status === 404 ? 'Cartella non trovata o non accessibile con questo account.' : (e?.message || 'Errore'))
      }
    })()
    return () => { cancelled = true }
  }, [folderId, withAuth])

  const allFiles = useMemo(() => (groups || []).flatMap(g => g.files), [groups])

  // ── Download lazy con coda a concorrenza limitata ──
  // queueRef: [{ id, y, x }] — si scarica sempre la più in alto (poi la più a sinistra),
  // così la pagina si riempie riga per riga. y = -Infinity per la lightbox (precedenza assoluta).
  const queueRef = useRef([])
  const pumpScheduled = useRef(false)
  const activeRef = useRef(0)
  const requestedRef = useRef(new Set())
  const urlsRef = useRef([])

  const fetchGif = useCallback((id) => withAuth(async (t) => {
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, {
      headers: { Authorization: `Bearer ${t}` },
    })
    if (r.status === 401) throw Object.assign(new Error('401'), { status: 401 })
    if (!r.ok) throw new Error(String(r.status))
    return r.blob()
  }), [withAuth])

  const pump = useCallback(() => {
    while (activeRef.current < MAX_CONCURRENT && queueRef.current.length) {
      queueRef.current.sort((a, b) => a.y - b.y || a.x - b.x)
      const { id } = queueRef.current.shift()
      activeRef.current++
      fetchGif(id)
        .then(blob => {
          const url = URL.createObjectURL(blob)
          urlsRef.current.push(url)
          setSrcs(s => ({ ...s, [id]: url }))
        })
        .catch(() => setSrcs(s => ({ ...s, [id]: 'error' })))
        .finally(() => { activeRef.current--; pump() })
    }
  }, [fetchGif])

  const request = useCallback((id, priority = false, pos = null) => {
    const y = priority ? -Infinity : (pos?.y ?? Infinity)
    const x = pos?.x ?? 0
    if (requestedRef.current.has(id)) {
      // già in coda: se serve subito (lightbox) passa davanti
      const q = queueRef.current.find(e => e.id === id)
      if (q && priority) q.y = -Infinity
      return
    }
    requestedRef.current.add(id)
    queueRef.current.push({ id, y, x })
    // Raccolgo tutte le caselle diventate visibili nello stesso momento prima di partire,
    // così l'ordine alto→basso vale anche per il primo gruppo.
    if (!pumpScheduled.current) {
      pumpScheduled.current = true
      requestAnimationFrame(() => { pumpScheduled.current = false; pump() })
    }
  }, [pump])

  useEffect(() => () => { urlsRef.current.forEach(u => URL.revokeObjectURL(u)) }, [])

  // ── Schermo intero al 100% del monitor (Fullscreen API; su iPhone solo a tutta finestra) ──
  const lbRef = useRef(null)
  const [full, setFull] = useState(false)
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement
  const toggleFull = useCallback(() => {
    const el = lbRef.current
    if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen)?.call(document); return }
    const req = el && (el.requestFullscreen || el.webkitRequestFullscreen)
    if (req) Promise.resolve(req.call(el)).catch(() => setFull(f => !f))
    else setFull(f => !f)
  }, [])
  useEffect(() => {
    const onFs = () => setFull(!!fsEl())
    document.addEventListener('fullscreenchange', onFs)
    document.addEventListener('webkitfullscreenchange', onFs)
    return () => { document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs) }
  }, [])
  const closeLightbox = useCallback(() => {
    if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)
    setFull(false)
    setLightbox(null)
  }, [])

  // ── Lightbox: tastiera ──
  useEffect(() => {
    if (lightbox == null) return
    const f = allFiles[lightbox]
    if (f) request(f.id, true)
    const next = allFiles[lightbox + 1]
    if (next) request(next.id)
    const onKey = (e) => {
      if (e.key === 'Escape') { if (!fsEl()) closeLightbox() }
      else if (e.key === 'f' || e.key === 'F') toggleFull()
      else if (e.key === 'ArrowRight') setLightbox(i => Math.min(allFiles.length - 1, i + 1))
      else if (e.key === 'ArrowLeft') setLightbox(i => Math.max(0, i - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox, allFiles, request, closeLightbox, toggleFull])

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { /* ignore */ }
  }

  const indexOf = useMemo(() => {
    const m = new Map(); allFiles.forEach((f, i) => m.set(f.id, i)); return m
  }, [allFiles])

  // ── Mosaico a colonne senza spazi: ogni GIF va nella colonna più corta ──
  const [cols, setCols] = useState(() => colsFor(window.innerWidth))
  useEffect(() => {
    const onResize = () => setCols(colsFor(window.innerWidth))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const columns = useMemo(() => {
    const out = Array.from({ length: cols }, () => ({ h: 0, files: [] }))
    for (const f of allFiles) {
      const c = out.reduce((min, col) => (col.h < min.h ? col : min), out[0])
      c.files.push(f)
      c.h += ratioOf(f)
    }
    return out
  }, [allFiles, cols])

  // Barra in alto: compare solo muovendo il mouse, poi sparisce
  const [chrome, setChrome] = useState(true)
  useEffect(() => {
    let t = setTimeout(() => setChrome(false), 2500)
    const onMove = () => { setChrome(true); clearTimeout(t); t = setTimeout(() => setChrome(false), 2500) }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('touchstart', onMove, { passive: true })
    return () => { clearTimeout(t); window.removeEventListener('mousemove', onMove); window.removeEventListener('touchstart', onMove) }
  }, [])

  // ── Esporta file .html autonomo (con password opzionale) ──
  const [exportOpen, setExportOpen] = useState(false)
  const [exporting, setExporting] = useState(null) // { phase, done, total } | null
  const srcsRef = useRef(srcs)
  srcsRef.current = srcs

  const runExport = async ({ password, remember }) => {
    if (remember && password) localStorage.setItem('br_gallery_pw', password)
    if (!remember) localStorage.removeItem('br_gallery_pw')
    const total = allFiles.length
    const blobs = new Array(total)
    let done = 0, failed = 0, next = 0
    setExporting({ phase: 'Scarico le GIF', done: 0, total })
    const worker = async () => {
      while (next < total) {
        const i = next++
        const f = allFiles[i]
        const cached = srcsRef.current[f.id]
        try {
          blobs[i] = cached && cached !== 'error' ? await (await fetch(cached)).blob() : await fetchGif(f.id)
        } catch { failed++ }
        done++
        setExporting({ phase: 'Scarico le GIF', done, total })
      }
    }
    try {
      await Promise.all(Array.from({ length: MAX_CONCURRENT }, worker))
      const entries = allFiles.map((file, i) => ({ file, blob: blobs[i] })).filter(e => e.blob)
      setExporting({ phase: password ? 'Cifro e creo il file' : 'Creo il file', done: 0, total: entries.length })
      const html = await buildGalleryHtml(folderName || 'Galleria GIF', entries, {
        password,
        onProgress: (d, t) => setExporting({ phase: password ? 'Cifro e creo il file' : 'Creo il file', done: d, total: t }),
      })
      downloadBlob(html, `${(folderName || 'Galleria GIF').replace(/[\\/:*?"<>|]/g, '_')} - GIF.html`)
      setExportOpen(false)
      if (failed) alert(`${failed} GIF non scaricate: il file contiene le altre ${entries.length}.`)
    } catch (e) {
      alert('Errore nella creazione del file: ' + (e?.message || e))
    } finally {
      setExporting(null)
    }
  }

  const lbFile = lightbox != null ? allFiles[lightbox] : null

  // ── Lightbox: gesti touch ── sinistra/destra = successiva/precedente, giù = chiudi.
  // La GIF segue il dito; in schermo intero con GIF più larga dello schermo, il cambio
  // scatta solo quando lo scorrimento è già al bordo.
  const stageRef = useRef(null)
  const gestureRef = useRef(null)
  const [drag, setDrag] = useState(null) // { dx, dy, axis }
  const [slide, setSlide] = useState(null) // carosello: { x, anim }
  const slideTo = (dir) => {
    const W = window.innerWidth
    setSlide({ x: -dir * W, anim: true })
    setTimeout(() => {
      setLightbox(i => Math.max(0, Math.min(allFiles.length - 1, i + dir)))
      setSlide({ x: dir * W, anim: false })
      requestAnimationFrame(() => requestAnimationFrame(() => setSlide({ x: 0, anim: true })))
      setTimeout(() => setSlide(null), 260)
    }, 170)
  }
  const onLbTouchStart = (e) => {
    if (e.touches.length !== 1) { gestureRef.current = null; setDrag(null); return }
    const t = e.touches[0]
    const st = stageRef.current
    const scrollable = st && st.scrollWidth > st.clientWidth + 2
    gestureRef.current = {
      x: t.clientX, y: t.clientY, time: Date.now(), axis: null,
      canPrev: lightbox > 0 && (!scrollable || st.scrollLeft <= 1),
      canNext: lightbox < allFiles.length - 1 && (!scrollable || st.scrollLeft + st.clientWidth >= st.scrollWidth - 1),
      canClose: !st || st.scrollHeight <= st.clientHeight + 2 || st.scrollTop <= 1,
    }
  }
  const onLbTouchMove = (e) => {
    const g = gestureRef.current
    if (!g) return
    if (e.touches.length > 1) { gestureRef.current = null; setDrag(null); return }
    const t = e.touches[0]
    const dx = t.clientX - g.x
    const dy = t.clientY - g.y
    if (!g.axis && Math.hypot(dx, dy) > 10) g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    if (g.axis === 'x' && ((dx < 0 && g.canNext) || (dx > 0 && g.canPrev))) setDrag({ dx, dy: 0, axis: 'x' })
    else if (g.axis === 'y' && dy > 0 && g.canClose) setDrag({ dx: 0, dy, axis: 'y' })
  }
  const onLbTouchEnd = () => {
    const g = gestureRef.current
    const d = drag
    gestureRef.current = null
    setDrag(null)
    if (!g || !d) return
    const fast = Date.now() - g.time < 300
    if (d.axis === 'x') {
      const passed = Math.abs(d.dx) > 70 || (fast && Math.abs(d.dx) > 35)
      if (!passed) return
      slideTo(d.dx < 0 ? 1 : -1)
    } else if (d.axis === 'y' && (d.dy > 110 || (fast && d.dy > 50))) {
      closeLightbox()
    }
  }

  return (
    <div className="gallery-page">
      <div className={`gallery-chrome${chrome || !groups ? ' visible' : ''}`}>
        <span className="gallery-chrome-title">
          {folderName || 'Galleria GIF'}{groups ? ` · ${allFiles.length} GIF` : ''}
        </span>
        {allFiles.length > 0 && <button className="gallery-btn" onClick={() => setExportOpen(true)}>Scarica HTML</button>}
        <button className="gallery-btn" onClick={copyLink}>{copied ? 'Link copiato ✓' : 'Copia link'}</button>
        <a className="gallery-btn" href="/search">Apri BR</a>
      </div>

      {error && <div className="gallery-empty">{error}</div>}
      {!error && !groups && <div className="gallery-empty"><span className="gallery-spinner" />{status}</div>}
      {!error && groups && allFiles.length === 0 && <div className="gallery-empty">Nessuna GIF in questa cartella.</div>}

      {allFiles.length > 0 && (
        <div className="gallery-mosaic">
          {columns.map((col, ci) => (
            <div key={ci} className="gallery-col">
              {col.files.map(f => (
                <GifCard key={f.id} file={f} src={srcs[f.id]} onVisible={request} onOpen={() => setLightbox(indexOf.get(f.id))} />
              ))}
            </div>
          ))}
        </div>
      )}

      {exportOpen && (
        <ExportDialog
          count={allFiles.length}
          totalBytes={allFiles.reduce((n, f) => n + (Number(f.size) || 0), 0)}
          progress={exporting}
          onCancel={() => !exporting && setExportOpen(false)}
          onConfirm={runExport}
        />
      )}

      {lbFile && (
        <div
          ref={lbRef}
          className={`gallery-lightbox${full ? ' full' : ''}`}
          onClick={closeLightbox}
          onTouchStart={onLbTouchStart}
          onTouchMove={onLbTouchMove}
          onTouchEnd={onLbTouchEnd}
          onTouchCancel={() => { gestureRef.current = null; setDrag(null) }}
          style={drag?.axis === 'y' ? { background: `rgba(0,0,0,${0.92 * Math.max(0.25, 1 - drag.dy / 400)})` } : undefined}
        >
          <div
            ref={stageRef}
            className="gallery-lb-stage"
            onClick={e => e.stopPropagation()}
            style={{
              transform: drag
                ? `translate(${drag.dx}px, ${drag.dy}px) scale(${drag.axis === 'y' ? 1 - Math.min(drag.dy, 400) / 2000 : 1})`
                : slide ? `translateX(${slide.x}px)` : 'none',
              transition: drag || (slide && !slide.anim) ? 'none' : slide ? 'transform 0.17s ease-in' : 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {srcs[lbFile.id] && srcs[lbFile.id] !== 'error'
              ? <img src={srcs[lbFile.id]} alt={lbFile.name} onDoubleClick={toggleFull} title="Doppio clic o F: schermo intero" />
              : srcs[lbFile.id] === 'error' ? <div className="gallery-lb-msg">Impossibile caricare la GIF</div>
              : <div className="gallery-lb-msg"><span className="gallery-spinner" />Carico…</div>}
          </div>
          <div className="gallery-lb-bar" onClick={e => e.stopPropagation()}>
            <span>{lbFile.name}</span>
            <span className="gallery-lb-idx">{lightbox + 1} / {allFiles.length}</span>
          </div>
          {lightbox > 0 && <button className="gallery-lb-nav prev" onClick={e => { e.stopPropagation(); setLightbox(i => i - 1) }} aria-label="Precedente">‹</button>}
          {lightbox < allFiles.length - 1 && <button className="gallery-lb-nav next" onClick={e => { e.stopPropagation(); setLightbox(i => i + 1) }} aria-label="Successiva">›</button>}
          <button className="gallery-lb-full" onClick={e => { e.stopPropagation(); toggleFull() }}
            aria-label={full ? 'Esci da schermo intero' : 'Schermo intero'} title={full ? 'Esci da schermo intero (F)' : 'Schermo intero al 100% (F)'}>
            {full
              ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6"/></svg>
              : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6"/></svg>}
          </button>
          <button className="gallery-lb-close" onClick={e => { e.stopPropagation(); closeLightbox() }} aria-label="Chiudi">✕</button>
        </div>
      )}
    </div>
  )
}

function ExportDialog({ count, totalBytes, progress, onCancel, onConfirm }) {
  const saved = localStorage.getItem('br_gallery_pw') || ''
  const [usePw, setUsePw] = useState(true)
  const [pw, setPw] = useState(saved)
  const [show, setShow] = useState(false)
  const [remember, setRemember] = useState(true)
  const mb = (totalBytes * 1.34) / 1048576 // base64 ≈ +34%
  const canGo = !progress && (!usePw || pw.length >= 4)

  return (
    <div className="gallery-dialog-backdrop" onClick={onCancel}>
      <form className="gallery-dialog" onClick={e => e.stopPropagation()}
        onSubmit={e => { e.preventDefault(); if (canGo) onConfirm({ password: usePw ? pw : '', remember: usePw && remember }) }}>
        <h3>Scarica pagina offline</h3>
        <p className="gallery-dialog-sub">
          Un unico file .html con tutte le {count} GIF dentro: si apre con doppio clic, anche senza internet.
          {totalBytes > 0 && <> Peso stimato: <b>{mb < 1 ? '<1' : Math.round(mb)} MB</b>.</>}
        </p>

        <label className="gallery-check">
          <input type="checkbox" checked={usePw} onChange={e => setUsePw(e.target.checked)} disabled={!!progress} />
          Proteggi con password
        </label>
        {usePw && (
          <>
            <div className="gallery-pw">
              <input type={show ? 'text' : 'password'} value={pw} onChange={e => setPw(e.target.value)}
                placeholder="Password (min 4 caratteri)" autoFocus disabled={!!progress}
                autoComplete="new-password" autoCapitalize="off" autoCorrect="off" spellCheck={false} name="br-gallery-file-pw" />
              <button type="button" onClick={() => setShow(v => !v)}>{show ? 'Nascondi' : 'Mostra'}</button>
            </div>
            <label className="gallery-check">
              <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} disabled={!!progress} />
              Ricorda questa password su questo browser
            </label>
          </>
        )}

        {progress ? (
          <div className="gallery-progress">
            <div className="gallery-progress-label">{progress.phase}… {progress.done}/{progress.total}</div>
            <div className="gallery-progress-bar"><span style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} /></div>
          </div>
        ) : (
          <div className="gallery-dialog-actions">
            <button type="button" className="gallery-btn" onClick={onCancel}>Annulla</button>
            <button type="submit" className="gallery-btn primary" disabled={!canGo}>Crea file</button>
          </div>
        )}
      </form>
    </div>
  )
}

// 5 colonne sui monitor grandi, poi a scalare fino a 2 su mobile
function colsFor(w) {
  if (w >= 1600) return 5
  if (w >= 1200) return 4
  if (w >= 800) return 3
  return 2
}

// altezza/larghezza dai metadati Drive (fallback 3:4 se mancano)
function ratioOf(f) {
  const w = f.imageMediaMetadata?.width, h = f.imageMediaMetadata?.height
  return w && h ? h / w : 0.75
}

function GifCard({ file, src, onVisible, onOpen }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el || src) return
    const io = new IntersectionObserver((entries) => {
      const e = entries.find(en => en.isIntersecting)
      if (!e) return
      // posizione assoluta nella pagina (il contenitore .gallery-page è quello che scorre)
      const scroller = el.closest('.gallery-page')
      onVisible(file.id, false, { y: e.boundingClientRect.top + (scroller?.scrollTop || 0), x: e.boundingClientRect.left })
      io.disconnect()
    }, { rootMargin: '400px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [file.id, src, onVisible])

  const ready = src && src !== 'error'
  const [natural, setNatural] = useState(null)
  const r = natural || ratioOf(file)
  return (
    <div ref={ref} className="gallery-card" onClick={onOpen} title={file.name} style={{ aspectRatio: `${1} / ${r}` }}>
      {ready
        ? <img src={src} alt={file.name} onLoad={e => { const im = e.currentTarget; if (!file.imageMediaMetadata?.width && im.naturalWidth) setNatural(im.naturalHeight / im.naturalWidth) }} />
        : file.thumbnailLink && src !== 'error'
          ? <img className="gallery-placeholder" src={file.thumbnailLink} alt="" referrerPolicy="no-referrer" />
          : <div className="gallery-skeleton">{src === 'error' ? 'Errore' : ''}</div>}
      {!ready && src !== 'error' && <span className="gallery-card-loader"><span className="gallery-spinner" /></span>}
    </div>
  )
}
