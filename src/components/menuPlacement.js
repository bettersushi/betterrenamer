// Su touch (telefono/tablet) i menu contestuali si aprono sempre al centro dello schermo,
// sopra uno sfondo scuro: un tocco fuori li chiude senza "cliccare" ciò che sta sotto.
// Su desktop restano accanto al puntatore.
export const centeredMenus = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches

export const menuBackdropStyle = {
  position: 'fixed', inset: 0, zIndex: 7000,
  background: 'rgba(0,0,0,0.38)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  padding: 'max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom))',
  animation: 'fpmFade 0.14s ease',
}

export const centeredMenuStyle = {
  position: 'relative', left: 'auto', top: 'auto',
  width: 'min(300px, 88vw)', maxHeight: '82dvh', overflowY: 'auto',
  background: 'var(--surface)', border: '1px solid var(--border)',
  borderRadius: 14, padding: 6,
  boxShadow: '0 16px 48px rgba(0,0,0,0.35)',
  animation: 'contextMenuIn 0.12s ease',
}
