import DashboardPage from '../pages/DashboardPage'
import { useIsMobile } from '../hooks/useIsMobile'

// Mega-modale che ospita l'intera UI di DashboardPage (rename batch a pattern,
// coda, spostamento media) come "sotto-app" di Search, invece che come pagina
// a sé stante. initialFolder (singola) fa navigare la Dashboard dentro quella
// cartella; initialFolders (array, cartelle anche a rami diversi dell'albero,
// da checkbox sidebar) seleziona tutte insieme senza navigazione. In entrambi
// i casi la preview parte da sola (selezione fatta da Search prima di aprire).
export default function BetterRenamerModal({ auth, onLogout, isDark, onToggleTheme, colorScheme, onChangeScheme, onTokenRefresh, initialFolder = null, initialFolders = null, onClose }) {
  const isMobile = useIsMobile()
  return (
    <div style={overlay} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div style={isMobile ? frameMobile : frame} role="dialog" aria-label="Better Renamer">
        <DashboardPage
          auth={auth}
          onLogout={onLogout}
          isDark={isDark}
          onToggleTheme={onToggleTheme}
          colorScheme={colorScheme}
          onChangeScheme={onChangeScheme}
          onTokenRefresh={onTokenRefresh}
          embedded
          initialFolder={initialFolder}
          initialFolders={initialFolders}
          onClose={onClose}
        />
      </div>
    </div>
  )
}

const overlay = {
  position: 'fixed', inset: 0, zIndex: 5000,
  background: 'rgba(0,0,0,0.86)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
}
const frame = {
  // la sidebar cartelle ora è a comparsa: il modale può essere più compatto
  width: 'min(1180px, 94vw)', height: 'min(880px, 90vh)',
  background: 'var(--bg, #0b0b0c)',
  borderRadius: 12, overflow: 'hidden',
  boxShadow: '0 30px 90px rgba(0,0,0,0.5)',
  display: 'flex', flexDirection: 'column',
}
// Mobile: a tutto schermo (99vh su iOS supera l'area visibile)
const frameMobile = {
  width: '100vw', height: '100dvh',
  background: 'var(--bg, #0b0b0c)',
  borderRadius: 0, overflow: 'hidden',
  display: 'flex', flexDirection: 'column',
}
