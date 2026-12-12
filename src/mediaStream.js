/*
 * Caricamento diretto dei file di Drive tramite service worker (public/media-sw.js).
 *
 * Prima: <video>/<img> → /api/proxy-* su Vercel (con il token nell'URL) → Google → Vercel → browser.
 * Ora:   <video>/<img> → /__media/<id> → service worker aggiunge il token nell'header → Google → browser.
 *
 * Se il service worker non è disponibile (browser vecchio, primo caricamento, disattivato con
 * localStorage br_media_sw = 'off') si torna automaticamente al proxy Vercel di prima.
 */

const SW_URL = '/media-sw.js'
let currentToken = null
let tokenRefresher = null // async () => nuovo token (fornito da App)
let refreshInFlight = null

const swDisabled = () => {
  try { return localStorage.getItem('br_media_sw') === 'off' } catch { return false }
}

export function mediaSwActive() {
  return typeof navigator !== 'undefined'
    && 'serviceWorker' in navigator
    && !!navigator.serviceWorker.controller
    && !swDisabled()
}

function postToken() {
  const c = typeof navigator !== 'undefined' && navigator.serviceWorker?.controller
  if (c) c.postMessage({ type: 'br-media-token', token: currentToken })
}

/** Da chiamare ogni volta che il token cambia (login, refresh, logout). */
export function setMediaToken(token, refresher) {
  currentToken = token || null
  if (refresher !== undefined) tokenRefresher = refresher
  postToken()
}

export function registerMediaServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  if (swDisabled()) {
    navigator.serviceWorker.getRegistrations?.().then(rs => rs.forEach(r => r.active?.scriptURL.endsWith(SW_URL) && r.unregister()))
    return
  }
  // Il worker chiede il token quando non lo ha (es. dopo essere stato riavviato dal browser)
  navigator.serviceWorker.addEventListener('message', async e => {
    if (e.data?.type !== 'br-media-need-token' || !e.ports?.[0]) return
    let t = currentToken
    if (e.data.fresh && tokenRefresher) {
      // più richieste con 401 insieme (es. seek video) → un solo rinnovo condiviso
      if (!refreshInFlight) refreshInFlight = Promise.resolve(tokenRefresher()).finally(() => { setTimeout(() => { refreshInFlight = null }, 2000) })
      try { t = (await refreshInFlight) || currentToken } catch { /* resta il vecchio */ }
    }
    e.ports[0].postMessage({ token: t })
  })
  navigator.serviceWorker.addEventListener('controllerchange', postToken)
  navigator.serviceWorker.register(SW_URL, { scope: '/' }).catch(err => console.warn('[media-sw] registrazione fallita', err))
}

/** URL per mostrare/riprodurre un file di Drive (video, GIF, immagine originale). */
export function driveMediaUrl(fileId, accessToken, kind = 'video') {
  if (!fileId) return null
  if (mediaSwActive()) return `/__media/${encodeURIComponent(fileId)}`
  const ep = kind === 'video' ? 'proxy-video' : 'proxy-image'
  return `/api/${ep}?id=${encodeURIComponent(fileId)}&token=${encodeURIComponent(accessToken || '')}`
}

/** URL per un file piccolo che cambia solo con la versione (anteprime video BR): messo in cache dal worker. */
export function driveCachedUrl(fileId, version, accessToken) {
  if (!fileId) return null
  if (mediaSwActive()) return `/__media/${encodeURIComponent(fileId)}?cache=${encodeURIComponent(version || '0')}`
  return `/api/proxy-image?id=${encodeURIComponent(fileId)}&token=${encodeURIComponent(accessToken || '')}&v=${encodeURIComponent(version || '')}`
}
