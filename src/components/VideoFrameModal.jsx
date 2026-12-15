import { useEffect, useRef, useState } from 'react'
import { driveMediaUrl } from '../mediaStream'
import { captureVideoElementFrame, saveFrameNextToVideo, announceSavedFrame, frameFileName } from '../videoThumbnail'

function fmt(s) {
  if (!Number.isFinite(s)) return '0:00.0'
  const m = Math.floor(s / 60)
  return `${m}:${(s % 60).toFixed(1).padStart(4, '0')}`
}

/**
 * Estrai fotogramma → JPG nella stessa cartella del video ("nomevideo.jpg").
 * Un video: scegli il fotogramma (barra, ‹ ›, Primo / Metà) e salvi.
 * Più video: Primo o Metà per tutti, in coda (onEnqueue).
 */
export default function VideoFrameModal({ files, auth, onClose, onEnqueue }) {
  const single = files.length === 1
  const file = files[0]
  const videoRef = useRef(null)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [ready, setReady] = useState(false)
  const [videoError, setVideoError] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const seek = (t) => {
    const v = videoRef.current
    if (!v) return
    const clamped = Math.max(0, Math.min(duration || 0, t))
    v.currentTime = clamped
    setTime(clamped)
  }

  const save = async () => {
    const v = videoRef.current
    if (!v) return
    setSaving(true); setError('')
    try {
      v.pause()
      const jpeg = await captureVideoElementFrame(v)
      const created = await saveFrameNextToVideo(auth.accessToken, file, jpeg)
      announceSavedFrame(file.id, created, jpeg)
      onClose()
    } catch (e) {
      setError(e.message)
      setSaving(false)
    }
  }

  const btn = { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer', fontSize: 12.5, fontFamily: 'inherit' }
  const btnPrimary = { ...btn, border: 'none', background: 'var(--primary)', color: 'white', fontWeight: 600 }
  const stepBtn = { ...btn, padding: '3px 8px', fontSize: 11.5 }

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(3px)' }}
      onClick={e => { if (e.target === e.currentTarget && !saving) onClose() }}
    >
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16,
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)', padding: 16,
        width: single ? 'min(560px, 94vw)' : 'min(340px, 94vw)', maxHeight: '94vh', overflow: 'auto',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><line x1="7" y1="4" x2="7" y2="20"/><line x1="17" y1="4" x2="17" y2="20"/></svg>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Estrai fotogramma</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {single ? `→ ${frameFileName(file.name)} nella stessa cartella` : `${files.length} video → un JPG accanto a ciascuno`}
            </div>
          </div>
          <button onClick={onClose} disabled={saving} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 16, lineHeight: 1 }}>✕</button>
        </div>

        {!single ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button style={{ ...btnPrimary, padding: '9px 12px', textAlign: 'left' }} onClick={() => { onEnqueue('first'); onClose() }}>
              ⏮ Primo fotogramma
              <div style={{ fontSize: 11, fontWeight: 400, opacity: 0.85, marginTop: 2 }}>In coda, un JPG per ogni video</div>
            </button>
            <button style={{ ...btn, padding: '9px 12px', textAlign: 'left' }} onClick={() => { onEnqueue('middle'); onClose() }}>
              ◐ Fotogramma a metà
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>In coda, un JPG per ogni video</div>
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ background: '#000', borderRadius: 10, display: 'flex', justifyContent: 'center', overflow: 'hidden' }}>
              <video
                ref={videoRef}
                src={driveMediaUrl(file.id, auth.accessToken, 'video')}
                preload="auto"
                muted
                playsInline
                style={{ maxWidth: '100%', maxHeight: '50vh', display: 'block' }}
                onLoadedMetadata={e => { const v = e.currentTarget; setDuration(v.duration); v.currentTime = 0.001; setTime(0) }}
                onSeeked={() => setReady(true)}
                onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
                onError={() => setVideoError('Il browser non riesce a leggere questo video. Selezionalo insieme ad altri (o da solo) e usa "Primo" / "Metà": in coda prova anche con ffmpeg.')}
              />
            </div>

            {videoError ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 12, color: '#ef4444' }}>{videoError}</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button style={btn} onClick={() => { onEnqueue('first'); onClose() }}>⏮ Primo (in coda)</button>
                  <button style={btn} onClick={() => { onEnqueue('middle'); onClose() }}>◐ Metà (in coda)</button>
                </div>
              </div>
            ) : (
              <>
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
                  <button style={stepBtn} onClick={() => seek(0.001)} disabled={!duration}>⏮ Primo</button>
                  <button style={stepBtn} onClick={() => seek(duration / 2)} disabled={!duration}>◐ Metà</button>
                </div>
              </>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              {error && <span style={{ fontSize: 12, color: '#ef4444', flex: 1 }}>{error}</span>}
              <div style={{ flex: error ? 0 : 1 }} />
              <button style={btn} disabled={saving} onClick={onClose}>Annulla</button>
              <button style={{ ...btnPrimary, opacity: ready && !videoError ? 1 : 0.5, cursor: saving ? 'wait' : 'pointer' }} disabled={!ready || !!videoError || saving} onClick={save}>
                {saving ? 'Salvataggio...' : 'Salva JPG'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
