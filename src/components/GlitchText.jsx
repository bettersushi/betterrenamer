import { useEffect, useState } from 'react'

// Easter egg della sidebar: un nome cartella compare "sbagliato" nel font monospace del
// percorso MS-DOS, con lettere casuali che si sistemano da sinistra a destra in 1–3 s,
// dietro il cursore a blocco che lampeggia. Le lettere già sistemate tornano nel font normale.

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#$%&@*+=?<>/\\'
const randGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]
const scramble = chars => chars.map(c => (c === ' ' ? ' ' : randGlyph())).join('')

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Sceglie a caso quali elementi di una lista appena caricata faranno il giochino:
 * a volte nessuno, altrimenti 1, 2 o al massimo 3.
 */
export function pickGlitchIds(ids) {
  const out = new Set()
  if (!ids?.length || reducedMotion() || Math.random() < 0.35) return out
  const k = Math.min(ids.length, 1 + Math.floor(Math.random() * 3))
  const pool = [...ids]
  while (out.size < k) out.add(pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
  return out
}

export default function GlitchText({ text, active }) {
  const chars = Array.from(text || '')
  const [state, setState] = useState(() =>
    active ? { done: 0, noise: scramble(chars) } : null
  )

  useEffect(() => {
    if (!active || !chars.length) { setState(null); return }
    const duration = 1000 + Math.random() * 2000 // 1–3 s
    const delay = Math.random() * 250
    let start = null, iv
    const t = setTimeout(() => {
      start = performance.now()
      iv = setInterval(() => {
        const p = Math.min(1, (performance.now() - start) / duration)
        const done = Math.floor(p * chars.length)
        if (p >= 1) { clearInterval(iv); setState(null); return }
        setState({ done, noise: scramble(chars.slice(done)) })
      }, 55)
    }, delay)
    return () => { clearTimeout(t); clearInterval(iv) }
    // solo al montaggio: il giochino parte quando la lista compare
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!state) return text
  return (
    <>
      {chars.slice(0, state.done).join('')}
      <span className="glitch-mono">{state.noise}</span>
      <span className="glitch-cursor" aria-hidden="true" />
    </>
  )
}
