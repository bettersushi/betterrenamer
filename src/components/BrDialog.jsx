import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './BrDialog.css'

/**
 * Dialog dell'app al posto di window.prompt / window.confirm.
 * - input: { placeholder, defaultValue, suggestion } → mostra un campo; onConfirm riceve il valore.
 *   suggestion: a campo vuoto compare dentro l'input una chip grigia; il click scrive
 *   "<suggestion> - " e lascia il cursore in fondo (es. nome della cartella madre)
 * - children: contenuto libero fra testo e pulsanti (es. il mini-gioco)
 * - onConfirm può essere async: il pulsante resta in attesa e un errore lanciato viene mostrato
 */
export default function BrDialog({
  title,
  message,
  icon,
  danger = false,
  confirmLabel = 'Conferma',
  cancelLabel = 'Annulla',
  input,
  children,
  onConfirm,
  onCancel,
}) {
  const [value, setValue] = useState(input?.defaultValue || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const inputRef = useRef(null)
  const confirmRef = useRef(null)
  const cancelRef = useRef(null)

  // Scrive "<suggestion> - " nel campo e mette il cursore in fondo (chip o tasto Tab)
  const applySuggestion = () => {
    const v = `${input.suggestion} - `
    setValue(v)
    requestAnimationFrame(() => { const el = inputRef.current; if (el) { el.focus(); el.setSelectionRange(v.length, v.length) } })
  }

  const canConfirm = !busy && (!input || value.trim().length > 0)

  const confirm = async () => {
    if (!canConfirm) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm(input ? value.trim() : undefined)
    } catch (e) {
      setError(e?.message || String(e))
      setBusy(false)
    }
  }

  useEffect(() => {
    // azioni pericolose: focus su Annulla, così un Invio di troppo non conferma
    const t = setTimeout(() => (input ? inputRef.current?.select() : (danger ? cancelRef : confirmRef).current?.focus()), 30)
    return () => clearTimeout(t)
    // solo all'apertura: rifarlo a ogni render riselezionerebbe il testo mentre si scrive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); if (!busy) onCancel() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onCancel])

  return createPortal(
    <div className="brd-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onCancel() }}>
      <div className={`brd-panel${danger ? ' danger' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="brd-head">
          {icon && <div className="brd-icon">{icon}</div>}
          <div className="brd-title">{title}</div>
        </div>
        {message && <div className="brd-message">{message}</div>}
        {input && (
          <div className="brd-input-wrap">
          <input
            ref={inputRef}
            className="brd-input"
            value={value}
            placeholder={input.suggestion && !value ? '' : input.placeholder}
            onChange={e => setValue(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); confirm() }
              // Tab a campo vuoto: inserisce il prefisso suggerito invece di passare al pulsante
              else if (e.key === 'Tab' && !e.shiftKey && input.suggestion && !value) { e.preventDefault(); applySuggestion() }
            }}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
          />
          {input.suggestion && !value && !busy && (
            <button
              type="button"
              className="brd-suggest"
              title={`Inizia con "${input.suggestion} - " (Tab)`}
              onMouseDown={e => e.preventDefault()} // il focus resta nel campo
              onClick={applySuggestion}
            >
              <span className="brd-suggest-text">{input.suggestion}</span>
              <span className="brd-suggest-dash">&nbsp;–</span>
              <kbd className="brd-suggest-key">Tab</kbd>
            </button>
          )}
          </div>
        )}
        {children && <div className="brd-extra">{children}</div>}
        {error && <div className="brd-error">{error}</div>}
        <div className="brd-actions">
          <button ref={cancelRef} className="brd-btn" onClick={onCancel} disabled={busy}>{cancelLabel}</button>
          <button
            ref={confirmRef}
            className={`brd-btn primary${danger ? ' danger' : ''}`}
            onClick={confirm}
            disabled={!canConfirm}
          >
            {busy ? 'Attendi…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
