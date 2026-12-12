import { useEffect, useState } from 'react'
import { GIF_DEFAULT_SETTINGS, isTooLongForGif } from '../videoToGif'

const IGif = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M9 10H7.5A1.5 1.5 0 0 0 6 11.5v1A1.5 1.5 0 0 0 7.5 14H9v-2H8"/><line x1="12" y1="10" x2="12" y2="14"/><path d="M18 10h-3v4"/><line x1="15" y1="12" x2="17" y2="12"/></svg>
const IClose = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>

const WIDTHS = [{ v: 480, l: '480 px' }, { v: 720, l: '720 px' }, { v: 'orig', l: 'Originale' }]
const FPS = [10, 15, 24]

/**
 * Dialog per convertire MP4 brevi in GIF, eseguito in coda.
 * source: { files: [...] } (selezione) oppure { folder: { id, name } } (cartella, ricorsiva)
 */
export default function GifConvertModal({ source, onClose, onConfirm }) {
  const [settings, setSettings] = useState(GIF_DEFAULT_SETTINGS)

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const files = source.files || null
  const tooLong = files ? files.filter(isTooLongForGif).length : 0
  const convertible = files ? files.length - tooLong : null

  const chip = (active) => ({
    padding: '5px 11px', fontSize: 12, borderRadius: 7, cursor: 'pointer', fontFamily: 'inherit',
    border: `1px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
    background: active ? 'color-mix(in srgb, var(--primary) 12%, transparent)' : 'none',
    color: active ? 'var(--primary)' : 'var(--text-primary)', fontWeight: active ? 600 : 400,
  })
  const label = { fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.4 }

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div style={{ background: 'var(--surface)', borderRadius: 16, padding: '20px 22px', width: '92vw', maxWidth: 420, boxShadow: '0 20px 60px rgba(0,0,0,0.25)', border: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div style={{ width: 34, height: 34, borderRadius: 8, background: 'color-mix(in srgb, var(--primary) 12%, transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)', flexShrink: 0 }}>
            <IGif />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Converti video in GIF</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {files
                ? `${convertible} MP4 da convertire${tooLong ? `, ${tooLong} oltre 30s verranno saltati` : ''}`
                : source.folders
                  ? `Tutti gli MP4 in ${source.folders.length} cartelle e sottocartelle (oltre 30s saltati)`
                  : `Tutti gli MP4 in "${source.folder.name}" e sottocartelle (oltre 30s saltati)`}
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4, borderRadius: 6, display: 'flex', alignItems: 'center' }}>
            <IClose />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div style={label}>Larghezza</div>
            <div style={{ display: 'flex', gap: 6 }}>
              {WIDTHS.map(w => (
                <button key={w.v} style={chip(settings.width === w.v)} onClick={() => setSettings(s => ({ ...s, width: w.v }))}>{w.l}</button>
              ))}
            </div>
          </div>
          <div>
            <div style={label}>Fotogrammi al secondo</div>
            <div style={{ display: 'flex', gap: 6 }}>
              {FPS.map(f => (
                <button key={f} style={chip(settings.fps === f)} onClick={() => setSettings(s => ({ ...s, fps: f }))}>{f} fps</button>
              ))}
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-primary)', cursor: 'pointer' }}>
            <input type="checkbox" checked={settings.loop} onChange={e => setSettings(s => ({ ...s, loop: e.target.checked }))} />
            Ripeti in loop
          </label>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Le GIF vengono salvate in <strong>"&lt;cartella&gt; Gif"</strong> (accanto a "… Vid" se il video è lì). Gli MP4 originali restano dove sono.
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
          <button className="btn-secondary" onClick={onClose}>Annulla</button>
          <button className="btn-primary" disabled={files !== null && convertible === 0} onClick={() => onConfirm(settings)}>
            Metti in coda
          </button>
        </div>
      </div>
    </div>
  )
}
