import { useEffect, useRef, useState } from 'react'
import { updateFileContent, getFileMetadata, patchFileMetadata } from '../drive'
import CropEditor from './CropEditor'
import { useIsMobile } from '../hooks/useIsMobile'

export default function CropModal({ photo, accessToken, onClose, onDone }) {
  const editorRef = useRef(null)
  const [applying, setApplying] = useState(false)
  const [applyError, setApplyError] = useState('')
  const isMobile = useIsMobile()
  const rootRef = useRef(null)
  // Dentro il crop la pagina non si zooma mai: due dita = solo lo zoom della foto (gestito dall'editor)
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const twoFingers = (e) => { if (e.touches.length > 1) e.preventDefault() }
    const block = (e) => e.preventDefault()
    el.addEventListener('touchstart', twoFingers, { passive: false })
    el.addEventListener('touchmove', twoFingers, { passive: false })
    el.addEventListener('gesturestart', block)
    el.addEventListener('gesturechange', block)
    return () => {
      el.removeEventListener('touchstart', twoFingers)
      el.removeEventListener('touchmove', twoFingers)
      el.removeEventListener('gesturestart', block)
      el.removeEventListener('gesturechange', block)
    }
  }, [])

  const handleApply = async () => {
    setApplying(true); setApplyError('')
    try {
      const blob = await editorRef.current?.getCroppedBlob()
      if (!blob) throw new Error('Nessun ritaglio selezionato')
      await updateFileContent(accessToken, photo.id, blob, photo.mimeType || 'image/jpeg')
      if (photo.modifiedTime) {
        try { await patchFileMetadata(accessToken, photo.id, { modifiedTime: photo.modifiedTime }) } catch {}
      }
      // Fetch updated metadata to get fresh thumbnailLink from Drive
      let updatedMeta = null
      try { updatedMeta = await getFileMetadata(accessToken, photo.id) } catch {}
      onDone(photo.id, updatedMeta)
    } catch (e) {
      setApplyError(e.message)
      setApplying(false)
    }
  }

  // Mobile: a tutto schermo. Desktop: finestra grande. In entrambi la barra con i pulsanti
  // è fissa in basso e la foto prende tutto lo spazio che resta.
  const panel = isMobile
    ? { width: '100vw', height: '100dvh', borderRadius: 0 }
    : { width: 'min(1100px, 94vw)', height: 'min(900px, 94dvh)', borderRadius: 14 }
  const btn = isMobile
    ? { flex: 1, padding: '13px 14px', borderRadius: 12, fontSize: 15 }
    : { padding: '7px 16px', borderRadius: 8, fontSize: 13 }

  return (
    <div
      ref={rootRef}
      style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(0,0,0,0.88)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={e => { if (e.target === e.currentTarget && !applying) onClose() }}
    >
      <div style={{ ...panel, background: 'var(--surface)', boxShadow: '0 20px 60px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: isMobile ? 'max(10px, env(safe-area-inset-top)) 12px 8px' : '12px 16px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg>
          <span style={{ fontWeight: 600, fontSize: 14, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-primary)' }}>{photo.name}</span>
          <button onClick={onClose} disabled={applying} aria-label="Chiudi" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 18, lineHeight: 1, opacity: 0.7, padding: 6 }}>✕</button>
        </div>

        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <CropEditor ref={editorRef} photo={photo} maxWidth={1100} maxHeight={760} />
        </div>

        {/* Barra comandi fissa in basso */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, flexShrink: 0,
          padding: isMobile ? '10px 12px max(12px, env(safe-area-inset-bottom))' : '10px 16px',
          borderTop: '1px solid var(--border)', background: 'var(--surface)',
          flexWrap: 'wrap',
        }}>
          {applyError && <span style={{ fontSize: 12, color: '#ef4444', flexBasis: isMobile ? '100%' : 'auto', flex: isMobile ? undefined : 1 }}>{applyError}</span>}
          <button onClick={onClose} disabled={applying} style={{ ...btn, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'inherit' }}>
            Annulla
          </button>
          <button
            onClick={handleApply}
            disabled={applying}
            className="fab-gradient"
            style={{ ...btn, border: 'none', cursor: applying ? 'wait' : 'pointer', fontWeight: 600, fontFamily: 'inherit' }}
          >
            {applying ? 'Salvataggio...' : 'Applica crop'}
          </button>
        </div>
      </div>
    </div>
  )
}
