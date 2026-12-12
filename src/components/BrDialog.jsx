import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './BrDialog.css'

/**
 * Dialog dell'app al posto di window.prompt / window.confirm.
 * - input: { placeholder, defaultValue, suggestion } → mostra un campo; onConfirm riceve il valore.
 *   suggestion: a campo vuoto compare dentro l'input una chip grigia; il click scrive
 *   "<suggestion> - " e lascia il cursore in fondo (es. nome della cartella madre)
 *   multiple: true → pulsante accanto al campo per l'inserimento multiplo: ogni Tab (o virgola)
 *   trasforma il testo in una chip; il prefisso <suggestion> si può togliere con un click.
 *   In quel caso onConfirm riceve un ARRAY di nomi completi ("<suggestion> - <nome>").
 *   fixedPrefix: testo fisso davanti al campo (non modificabile), aggiunto al valore confermato
 * - overlayToggle: chiave localStorage → icona in alto a destra che accende/spegne il velo
 *   scuro dietro al dialog (per vedere cosa c'è sotto); la scelta viene ricordata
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
  overlayToggle,
  children,
  onConfirm,
  onCancel,
}) {
  const [value, setValue] = useState(input?.defaultValue || '')
  const [multi, setMulti] = useState(!!input?.startMulti) // startMulti: apre già nell'inserimento multiplo
  const [veil, setVeil] = useState(() => !overlayToggle || localStorage.getItem(overlayToggle) !== 'off')
  const toggleVeil = () => setVeil(v => { localStorage.setItem(overlayToggle, v ? 'off' : 'on'); return !v })
  const [chips, setChips] = useState([])
  const [usePrefix, setUsePrefix] = useState(!!input?.suggestion)
  const fullName = n => (usePrefix && input?.suggestion ? `${input.suggestion} - ${n}` : n)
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

  const focusInput = () => requestAnimationFrame(() => inputRef.current?.focus())
  const addChip = raw => {
    const n = raw.trim().replace(/,+$/, '').trim()
    if (n) setChips(c => (c.includes(n) ? c : [...c, n]))
    setValue('')
  }
  const multiNames = () => {
    const all = [...chips]
    const pending = value.trim()
    if (pending && !all.includes(pending)) all.push(pending)
    return all
  }
  const toggleMulti = () => {
    if (!multi) {
      // il testo già scritto (senza prefisso) diventa la prima chip
      let v = value.trim()
      const pre = input.suggestion ? `${input.suggestion} - ` : null
      if (pre && v.startsWith(pre.trim())) v = v.slice(pre.trim().length).replace(/^\s*-\s*/, '')
      setChips(v ? [v] : [])
      setValue('')
      setMulti(true)
    } else {
      setValue(chips.length ? fullName(chips[0]) : value)
      setChips([])
      setMulti(false)
    }
    focusInput()
  }

  const multiCount = multi ? multiNames().length : 0
  const canConfirm = !busy && (!input || (multi ? multiCount > 0 : value.trim().length > 0))

  const confirm = async () => {
    if (!canConfirm) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm(!input ? undefined : multi ? multiNames().map(fullName) : (input.fixedPrefix || '') + value.trim())
    } catch (e) {
      setError(e?.message || String(e))
      setBusy(false)
    }
  }

  useEffect(() => {
    // azioni pericolose: focus su Annulla, così un Invio di troppo non conferma
    const t = setTimeout(() => {
      // un campo nei children ha già il focus (autoFocus): non rubarglielo
      const a = document.activeElement
      if (!input && a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.closest('.brd-panel')) return
      input ? inputRef.current?.select() : (danger ? cancelRef : confirmRef).current?.focus()
    }, 30)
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
    <div className={`brd-overlay${veil ? '' : ' clear'}`} onMouseDown={e => { if (e.target === e.currentTarget && !busy) onCancel() }}>
      <div className={`brd-panel${danger ? ' danger' : ''}${input?.multiple ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        {overlayToggle && (
          <button
            type="button"
            className={`brd-veil-toggle${veil ? '' : ' off'}`}
            onClick={toggleVeil}
            title={veil ? 'Togli lo sfondo scuro (vedi cosa c\'è sotto)' : 'Rimetti lo sfondo scuro'}
            aria-pressed={!veil}
          >
            {veil
              ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>}
          </button>
        )}
        <div className="brd-head">
          {icon && <div className="brd-icon">{icon}</div>}
          <div className="brd-title">{title}</div>
        </div>
        {message && <div className="brd-message">{message}</div>}
        {input && !multi && (
          <div className="brd-input-row">
          <div className={`brd-input-wrap${input.fixedPrefix ? ' prefixed' : ''}`}>
          {input.fixedPrefix && <span className="brd-fixed-prefix">{input.fixedPrefix.trim()}</span>}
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
          {input.multiple && (
            <button type="button" className="brd-multi-toggle" onMouseDown={e => e.preventDefault()} onClick={toggleMulti} disabled={busy} title="Più cartelle insieme">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 9a2 2 0 0 1 2-2h3l2 2h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9z"/><path d="M7 5V4a2 2 0 0 1 2-2h3l2 2h6a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1"/></svg>
              <span>più</span>
            </button>
          )}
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
          </div>
        )}
        {input && multi && (
          <div className="brd-input-row">
          <div className="brd-input-wrap">
          <div className="brd-multi" onMouseDown={e => { if (e.target === e.currentTarget) { e.preventDefault(); focusInput() } }}>
            {input.suggestion && (
              <button
                type="button"
                className={`brd-chip prefix${usePrefix ? '' : ' off'}`}
                onMouseDown={e => e.preventDefault()}
                onClick={() => setUsePrefix(p => !p)}
                title={usePrefix ? 'Prefisso attivo: clic per toglierlo' : 'Prefisso spento: clic per rimetterlo'}
              >
                <span className="brd-chip-text">{input.suggestion}</span>&nbsp;–
              </button>
            )}
            {chips.map(c => (
              <span key={c} className="brd-chip">
                <span className="brd-chip-text">{c}</span>
                <button type="button" className="brd-chip-x" onMouseDown={e => e.preventDefault()} onClick={() => setChips(cs => cs.filter(x => x !== c))} aria-label={`Togli ${c}`}>×</button>
              </span>
            ))}
            <input
              ref={inputRef}
              className="brd-multi-input"
              value={value}
              placeholder={chips.length ? '' : 'Scrivi un nome e premi Tab, poi il successivo…'}
              onChange={e => { const v = e.target.value; if (v.endsWith(',')) addChip(v); else setValue(v) }}
              onKeyDown={e => {
                if (e.key === 'Tab' && !e.shiftKey && value.trim()) { e.preventDefault(); addChip(value) }
                else if (e.key === 'Enter') { e.preventDefault(); confirm() }
                else if (e.key === 'Backspace' && !value && chips.length) { e.preventDefault(); setChips(cs => cs.slice(0, -1)) }
              }}
              disabled={busy}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <button type="button" className="brd-multi-toggle active" onMouseDown={e => e.preventDefault()} onClick={toggleMulti} disabled={busy} title="Torna a un nome solo">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>
            <span>una</span>
          </button>
          </div>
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
            {busy ? 'Attendi…' : multi ? `Crea ${multiCount || ''} ${multiCount === 1 ? 'cartella' : 'cartelle'}`.replace('  ', ' ') : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
