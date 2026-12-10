import { useEffect, useRef, useState } from 'react'
import { setFileThumbnail } from '../drive'

const MAX_THUMB_WIDTH = 1600
const MAX_THUMB_BYTES = 1.9 * 1024 * 1024
const MIN_CROP = 12 // px a schermo
const RATIOS = [
  { label: 'Libero', r: null },
  { label: '1:1', r: 1 },
  { label: '4:5', r: 4 / 5 },
  { label: '9:16', r: 9 / 16 },
  { label: '16:9', r: 16 / 9 },
]

function fmt(s) {
  if (!Number.isFinite(s)) return '0:00.0'
  const m = Math.floor(s / 60)
  return `${m}:${(s % 60).toFixed(1).padStart(4, '0')}`
}

// Rettangolo di crop più grande possibile con quel rapporto, centrato
function centeredRect(W, H, ratio) {
  if (!ratio) return { x: 0, y: 0, w: W, h: H }
  let w = W, h = W / ratio
  if (h > H) { h = H; w = H * ratio }
  return { x: (W - w) / 2, y: (H - h) / 2, w, h }
}

// Cattura il fotogramma corrente ritagliato (coordinate a schermo → pixel nativi), JPEG ≤ 2 MB
async function captureCropped(video, rect, displayW, displayH) {
  const sx = video.videoWidth / displayW
  const sy = video.videoHeight / displayH
  const src = { x: rect.x * sx, y: rect.y * sy, w: rect.w * sx, h: rect.h * sy }
  let outW = Math.round(Math.min(src.w, MAX_THUMB_WIDTH))
  let quality = 0.88
  for (let i = 0; i < 6; i++) {
    const outH = Math.max(2, Math.round(src.h * (outW / src.w)))
    const c = document.createElement('canvas')
    c.width = Math.max(2, outW)
    c.height = outH
    c.getContext('2d').drawImage(video, src.x, src.y, src.w, src.h, 0, 0, c.width, c.height)
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality))
    if (!blob) throw new Error('Impossibile catturare il fotogramma')
    if (blob.size <= MAX_THUMB_BYTES) return blob
    quality = Math.max(0.6, quality - 0.08)
    outW = Math.round(outW * 0.85)
  }
  throw new Error('Anteprima troppo pesante')
}

/**
 * Dialog anteprima video: "Rigenera veloce" (job in coda) oppure "Personalizza"
 * (scegli il fotogramma sulla barra e ritaglia trascinando sulla mini anteprima).
 * Scrive solo l'anteprima Drive (contentHints): il video non viene modificato.
 */
export default function VideoThumbPickerModal({ file, auth, onClose, onQuick, onSaved }) {
  const [custom, setCustom] = useState(false)
  const videoRef = useRef(null)
  const stageRef = useRef(null)
  const dragRef = useRef(null)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [ready, setReady] = useState(false)
  const [videoError, setVideoError] = useState('')
  const [box, setBox] = useState(null)   // dimensioni a schermo del video {w,h}
  const [rect, setRect] = useState(null) // crop a schermo {x,y,w,h}
  const [ratio, setRatio] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const videoSrc = `/api/proxy-video?id=${encodeURIComponent(file.id)}&token=${encodeURIComponent(auth.accessToken)}`

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  // Misura il video a schermo e (re)imposta il crop quando cambia la dimensione
  const measure = () => {
    const v = videoRef.current
    if (!v || !v.clientWidth) return
    const b = { w: v.clientWidth, h: v.clientHeight }
    if (box && box.w === b.w && box.h === b.h) return
    setBox(b)
    setRect(centeredRect(b.w, b.h, ratio))
  }
  useEffect(() => {
    if (!custom) return
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  })

  const seek = (t) => {
    const v = videoRef.current
    if (!v) return
    const clamped = Math.max(0, Math.min(duration || 0, t))
    v.currentTime = clamped
    setTime(clamped)
  }

  const pickRatio = (r) => {
    setRatio(r)
    if (box) setRect(centeredRect(box.w, box.h, r))
  }

  // ── Crop: trascina fuori dal riquadro per disegnarne uno nuovo, dentro per spostarlo ──
  const pointFromEvent = (e) => {
    const b = stageRef.current.getBoundingClientRect()
    return { x: Math.max(0, Math.min(box.w, e.clientX - b.left)), y: Math.max(0, Math.min(box.h, e.clientY - b.top)) }
  }
  const onPointerDown = (e) => {
    if (!box) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = pointFromEvent(e)
    const inside = rect && p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h
    dragRef.current = inside
      ? { mode: 'move', start: p, orig: rect }
      : { mode: 'draw', start: p }
  }
  const onPointerMove = (e) => {
    const d = dragRef.current
    if (!d || !box) return
    const p = pointFromEvent(e)
    if (d.mode === 'move') {
      const x = Math.max(0, Math.min(box.w - d.orig.w, d.orig.x + p.x - d.start.x))
      const y = Math.max(0, Math.min(box.h - d.orig.h, d.orig.y + p.y - d.start.y))
      setRect({ ...d.orig, x, y })
      return
    }
    let w = Math.abs(p.x - d.start.x)
    let h = Math.abs(p.y - d.start.y)
    if (ratio) {
      if (w / h > ratio) w = h * ratio; else h = w / ratio
    }
    const x = p.x < d.start.x ? d.start.x - w : d.start.x
    const y = p.y < d.start.y ? d.start.y - h : d.start.y
    const nx = Math.max(0, x), ny = Math.max(0, y)
    const nw = Math.min(w, box.w - nx), nh = Math.min(h, box.h - ny)
    if (nw >= MIN_CROP && nh >= MIN_CROP) setRect({ x: nx, y: ny, w: nw, h: nh })
  }
  const onPointerUp = () => { dragRef.current = null }

  const save = async () => {
    const v = videoRef.current
    if (!v || !rect || !box) return
    setSaving(true); setError('')
    try {
      v.pause()
      const jpeg = await captureCropped(v, rect, box.w, box.h)
      await setFileThumbnail(auth.accessToken, file.id, jpeg)
      onSaved(file.id, URL.createObjectURL(jpeg))
    } catch (e) {
      setError(e.message)
      setSaving(false)
    }
  }

  const btn = { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer', fontSize: 12.5, fontFamily: 'inherit' }
  const btnPrimary = { ...btn, border: 'none', background: 'var(--primary)', color: 'white', fontWeight: 600 }
  const chip = (active) => ({ ...btn, padding: '3px 9px', fontSize: 11.5, borderColor: active ? 'var(--primary)' : 'var(--border)', color: active ? 'var(--primary)' : 'var(--text-secondary)', fontWeight: active ? 600 : 400 })
  const stepBtn = { ...btn, padding: '3px 8px', fontSize: 11.5 }

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(3px)' }}
      onClick={e => { if (e.target === e.currentTarget && !saving) onClose() }}
    >
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16,
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)', padding: 16,
        width: custom ? 'min(560px, 94vw)' : 'min(340px, 94vw)',
        transition: 'width 0.22s ease', maxHeight: '94vh', overflow: 'auto',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Anteprima video</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file.name}</div>
          </div>
          <button onClick={onClose} disabled={saving} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 16, lineHeight: 1 }}>✕</button>
        </div>

        {!custom ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button style={{ ...btnPrimary, padding: '9px 12px', textAlign: 'left' }} onClick={onQuick}>
              ⚡ Rigenera veloce
              <div style={{ fontSize: 11, fontWeight: 400, opacity: 0.85, marginTop: 2 }}>Fotogramma intorno al secondo 1, in coda</div>
            </button>
            <button style={{ ...btn, padding: '9px 12px', textAlign: 'left' }} onClick={() => setCustom(true)}>
              ✂︎ Personalizza
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>Scegli il fotogramma e ritaglia</div>
            </button>
            {file.thumbnailLink && (
              <div style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.45, marginTop: 2 }}>
                Questo video ha già un’anteprima Drive: Drive potrebbe continuare a usare la sua.
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* Mini anteprima con crop trascinando */}
            <div style={{ background: '#000', borderRadius: 10, display: 'flex', justifyContent: 'center', overflow: 'hidden' }}>
              <div
                ref={stageRef}
                style={{ position: 'relative', lineHeight: 0, touchAction: 'none', cursor: 'crosshair', userSelect: 'none' }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              >
                <video
                  ref={videoRef}
                  src={videoSrc}
                  preload="auto"
                  muted
                  playsInline
                  style={{ maxWidth: '100%', maxHeight: '46vh', display: 'block', pointerEvents: 'none' }}
                  onLoadedMetadata={e => { const v = e.currentTarget; setDuration(v.duration); const t = Math.min(1, v.duration / 10); v.currentTime = t; setTime(t) }}
                  onLoadedData={measure}
                  onSeeked={() => { setReady(true); measure() }}
                  onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
                  onError={() => setVideoError('Il browser non riesce a riprodurre questo video: usa "Rigenera veloce", che prova anche con ffmpeg.')}
                />
                {rect && box && (
                  <>
                    {/* oscura l'esterno del ritaglio */}
                    <div style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h, boxShadow: '0 0 0 9999px rgba(0,0,0,0.5)', outline: '2px solid white', borderRadius: 2, cursor: 'move', pointerEvents: 'none' }} />
                  </>
                )}
              </div>
            </div>

            {videoError ? (
              <div style={{ fontSize: 12, color: '#ef4444' }}>{videoError}</div>
            ) : (
              <>
                {/* Barra fotogramma */}
                <input
                  type="range" min={0} max={duration || 0} step={0.01} value={time}
                  onChange={e => seek(Number(e.target.value))}
                  disabled={!duration}
                  style={{ width: '100%', accentColor: 'var(--primary)', margin: 0 }}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <button style={stepBtn} onClick={() => seek(time - 1 / 30)} title="Fotogramma precedente">‹</button>
                  <button style={stepBtn} onClick={() => seek(time + 1 / 30)} title="Fotogramma successivo">›</button>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>{fmt(time)} / {fmt(duration)}</span>
                  <div style={{ flex: 1 }} />
                  {RATIOS.map(r => (
                    <button key={r.label} style={chip(ratio === r.r)} onClick={() => pickRatio(r.r)}>{r.label}</button>
                  ))}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>Trascina sull’anteprima per ritagliare, trascina dentro il riquadro per spostarlo.</div>
              </>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              {error && <span style={{ fontSize: 12, color: '#ef4444', flex: 1 }}>{error}</span>}
              <div style={{ flex: error ? 0 : 1 }} />
              <button style={btn} disabled={saving} onClick={() => { setCustom(false); setRect(null); setBox(null); setReady(false) }}>Indietro</button>
              <button style={{ ...btnPrimary, opacity: ready && rect && !videoError ? 1 : 0.5, cursor: saving ? 'wait' : 'pointer' }} disabled={!ready || !rect || !!videoError || saving} onClick={save}>
                {saving ? 'Salvataggio...' : 'Salva anteprima'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
