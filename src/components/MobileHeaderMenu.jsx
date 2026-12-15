import { useEffect, useRef, useState } from 'react'
import { SCHEME_DOTS, SCHEME_LABELS } from './PalettePicker'
import { usePwaInstall, promptInstall } from '../pwaInstall'

// Mobile: le funzioni dell'header (macro strumenti, tema, colori, stato sistema)
// accorpate in un unico tasto "⋯" che apre un menu a comparsa.
const TOOLS = [
  { key: 'renamer', label: 'Better Renamer' },
  { key: 'batch', label: 'Better Batch' },
  { key: 'rules', label: 'Better Rules' },
]

export default function MobileHeaderMenu({ onTool, autoVideoThumbs, isDark, onToggleTheme, colorScheme, onChangeScheme, onShowStatus }) {
  const [open, setOpen] = useState(false)
  const [iosHint, setIosHint] = useState(false)
  const install = usePwaInstall()
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onDoc = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', onDoc)
    return () => document.removeEventListener('pointerdown', onDoc)
  }, [open])

  const run = fn => () => { setOpen(false); fn() }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className={`mobile-menu-btn${open ? ' active' : ''}`} onClick={() => setOpen(o => !o)} title="Menu" aria-label="Menu">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>
      </button>
      {open && (
        <div className="mobile-header-menu">
          <div className="mhm-section">Strumenti</div>
          {TOOLS.map(t => (
            <button key={t.key} className="mhm-item" onClick={run(() => onTool(t.key))}>{t.label}</button>
          ))}
          <button className="mhm-item" onClick={run(() => onTool('autoThumbs'))}>
            Anteprime video automatiche <span className={`mhm-pill${autoVideoThumbs ? ' on' : ''}`}>{autoVideoThumbs ? 'ON' : 'OFF'}</span>
          </button>

          <div className="mhm-divider" />
          <button className="mhm-item" onClick={onToggleTheme}>
            Tema <span className="mhm-pill">{isDark ? 'Scuro' : 'Chiaro'}</span>
          </button>

          <div className="mhm-section">Colori</div>
          <div className="mhm-colors">
            {Object.entries(SCHEME_DOTS).map(([key, color]) => (
              <button key={key} className={`mhm-color${colorScheme === key ? ' active' : ''}`} onClick={() => onChangeScheme(key)} title={SCHEME_LABELS[key]}>
                <span style={{ background: color, boxShadow: colorScheme === key ? `0 0 0 2px var(--surface), 0 0 0 4px ${color}` : '0 0 0 1.5px rgba(128,128,128,0.25)' }} />
                {SCHEME_LABELS[key]}
              </button>
            ))}
          </div>

          <div className="mhm-divider" />
          <button className="mhm-item" onClick={run(onShowStatus)}>Stato sistema</button>
          {install === 'prompt' && (
            <button className="mhm-item" onClick={run(promptInstall)}>Installa app</button>
          )}
          {install === 'ios' && (
            <button className="mhm-item" onClick={() => setIosHint(v => !v)}>Installa app</button>
          )}
          {install === 'ios' && iosHint && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '4px 12px 8px', lineHeight: 1.45 }}>
              In Safari tocca Condividi (□↑) e poi «Aggiungi alla schermata Home».
            </div>
          )}
        </div>
      )}
    </div>
  )
}
