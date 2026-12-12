import { useEffect, useState } from 'react'
import NameTag from './NameTag'

// Easter egg della sidebar: un nome cartella compare "sbagliato" nel font monospace del
// percorso MS-DOS, con lettere casuali che si sistemano da sinistra a destra in 0,6–1,8 s,
// dietro il cursore a blocco che lampeggia. Le lettere già sistemate tornano nel font normale.

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#$%&@*+=?<>/\\'
const randGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]
const scramble = chars => chars.map(c => (c === ' ' ? ' ' : randGlyph())).join('')

/**
 * Sceglie a caso quali elementi di una lista appena caricata faranno il giochino:
 * a volte nessuno, altrimenti 1, 2 o al massimo 3.
 */
let lastPick = 0
export function pickGlitchIds(ids) {
  const out = new Set()
  // Non si guarda "riduci movimento": è solo testo che cambia, nessun movimento sullo schermo
  if (!ids?.length || Math.random() < 0.35) return out
  // Più liste comparse insieme (es. albero ripristinato): il giochino tocca solo alla prima
  const now = Date.now()
  if (now - lastPick < 800) return out
  lastPick = now
  // Di solito 1, a volte 2, raramente 3
  const r = Math.random()
  const k = Math.min(ids.length, r < 0.55 ? 1 : r < 0.85 ? 2 : 3)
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
    const duration = 600 + Math.random() * 1200 // 0,6–1,8 s, diverso per ogni nome
    const delay = Math.random() * 350
    let start = null, iv
    const t = setTimeout(() => {
      start = performance.now()
      iv = setInterval(() => {
        const p = Math.min(1, (performance.now() - start) / duration)
        const done = Math.floor(p * chars.length)
        if (p >= 1) { clearInterval(iv); setState(null); return }
        setState({ done, noise: scramble(chars.slice(done)) })
      }, 45)
    }, delay)
    return () => { clearTimeout(t); clearInterval(iv) }
    // solo al montaggio: il giochino parte quando la lista compare
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!state) return <NameTag text={text} />
  return (
    <>
      {chars.slice(0, state.done).join('')}
      <span className="glitch-mono">{state.noise}</span>
      <span className="glitch-cursor" aria-hidden="true" />
    </>
  )
}
