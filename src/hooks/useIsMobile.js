import { useEffect, useState } from 'react'

// true sotto i 768px di larghezza (telefoni, tablet piccoli in verticale) OPPURE schermo touch
// basso (telefono girato in orizzontale: largo ~850-930px ma alto <500px; i tablet restano esclusi).
// Segue i cambi di orientamento/ridimensionamento.
export const MOBILE_QUERY = '(max-width: 768px), (pointer: coarse) and (max-height: 500px)'

export function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches)
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY)
    const onChange = e => setIsMobile(e.matches)
    mq.addEventListener('change', onChange)
    setIsMobile(mq.matches)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return isMobile
}

// true solo con un puntatore vero (mouse/trackpad). Su touch (telefoni, tablet)
// mouseenter scatta al tap: i tooltip a comparsa in hover vanno disattivati.
export function canHover() {
  return typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches
}
