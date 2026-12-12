/*
 * BR media service worker.
 * Serve i file di Drive (video, GIF, originali) DIRETTAMENTE da Google, senza passare dal
 * proxy Vercel: intercetta solo /__media/<fileId> e rifà la richiesta a googleapis aggiungendo
 * l'header Authorization (che <video>/<img> non possono mandare). Il token non finisce mai in un URL.
 *
 *   /__media/<id>              → stream (Range inoltrato: seek dei video ok)
 *   /__media/<id>?cache=<v>    → piccoli file immutabili (anteprime video BR): salvati in Cache Storage
 *
 * Il token arriva dalla pagina (postMessage). Se il worker è stato riavviato e non lo ricorda,
 * lo chiede alla pagina che ha fatto la richiesta. Con 401 chiede un token nuovo e riprova una volta.
 */

const MEDIA_PREFIX = '/__media/'
const THUMB_CACHE = 'br-media-thumbs-v1'
const THUMB_CACHE_MAX = 800
let token = null

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('message', event => {
  const data = event.data || {}
  if (data.type === 'br-media-token') token = data.token || null
})

function askClientForToken(clientId, fresh) {
  return new Promise(async resolve => {
    let client = clientId ? await self.clients.get(clientId) : null
    if (!client) {
      const all = await self.clients.matchAll({ type: 'window' })
      client = all[0]
    }
    if (!client) return resolve(null)
    const channel = new MessageChannel()
    const timer = setTimeout(() => resolve(null), fresh ? 15000 : 3000)
    channel.port1.onmessage = e => { clearTimeout(timer); resolve(e.data?.token || null) }
    client.postMessage({ type: 'br-media-need-token', fresh: !!fresh }, [channel.port2])
  })
}

// fetch verso Google con token; con 401 chiede un token nuovo e riprova una volta
async function authedFetch(url, headers, clientId) {
  if (!token) token = await askClientForToken(clientId, false)
  if (!token) return new Response('Token mancante', { status: 401 })
  const go = t => fetch(url, { headers: { ...headers, Authorization: `Bearer ${t}` }, mode: 'cors', credentials: 'omit' })
  let res = await go(token)
  if (res.status === 401) {
    const fresh = await askClientForToken(clientId, true)
    if (fresh) { token = fresh; res = await go(token) }
  }
  return res
}

// Dimensione e tipo del file (servono per costruire le risposte parziali dei video)
const metaCache = new Map()
async function fileMeta(fileId, clientId) {
  if (metaCache.has(fileId)) return metaCache.get(fileId)
  const res = await authedFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=size,mimeType&supportsAllDrives=true`, {}, clientId)
  if (!res.ok) return null
  const m = await res.json()
  const meta = { size: Number(m.size), mimeType: m.mimeType }
  if (Number.isFinite(meta.size) && meta.size > 0) {
    metaCache.set(fileId, meta)
    if (metaCache.size > 300) metaCache.delete(metaCache.keys().next().value)
    return meta
  }
  return null
}

const CHUNK = 6 * 1024 * 1024 // pezzi da max 6 MB: il player chiede i successivi da solo

async function driveFetch(fileId, request, clientId) {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`
  const range = request.headers.get('range')
  if (!range) return authedFetch(url, {}, clientId)

  // Richiesta parziale (video): Google non espone Content-Range via CORS, quindi la risposta
  // 206 la costruisco qui con i byte esatti richiesti e la dimensione letta dai metadati.
  const meta = await fileMeta(fileId, clientId)
  const m = /bytes=(\d*)-(\d*)/.exec(range)
  if (!meta || !m) return authedFetch(url, { Range: range }, clientId)
  const size = meta.size
  let start, end
  if (m[1] === '' && m[2] !== '') { // suffisso: ultimi N byte
    start = Math.max(0, size - Number(m[2]))
    end = size - 1
  } else {
    start = Number(m[1] || 0)
    end = m[2] !== '' ? Number(m[2]) : start + CHUNK - 1
  }
  end = Math.min(end, start + CHUNK - 1, size - 1)
  if (start >= size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  }
  const res = await authedFetch(url, { Range: `bytes=${start}-${end}` }, clientId)
  if (res.status === 200) return res // Google ha ignorato il range: file intero
  if (res.status !== 206) return res
  return new Response(res.body, {
    status: 206,
    headers: {
      'Content-Type': meta.mimeType || res.headers.get('content-type') || 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  })
}

async function trimCache(cache) {
  const keys = await cache.keys()
  if (keys.length <= THUMB_CACHE_MAX) return
  await Promise.all(keys.slice(0, keys.length - THUMB_CACHE_MAX).map(k => cache.delete(k)))
}

async function handle(event, url) {
  const fileId = decodeURIComponent(url.pathname.slice(MEDIA_PREFIX.length))
  const cacheVersion = url.searchParams.get('cache')

  if (cacheVersion !== null) {
    const cache = await caches.open(THUMB_CACHE)
    const key = `${MEDIA_PREFIX}${fileId}?cache=${cacheVersion}`
    const hit = await cache.match(key)
    if (hit) return hit
    const res = await driveFetch(fileId, event.request, event.clientId)
    if (res.ok && res.status === 200) {
      // Response dalla rete è "cors": la ricostruisco così si può salvare e riusare
      const body = await res.blob()
      const stored = new Response(body, { status: 200, headers: { 'Content-Type': res.headers.get('content-type') || 'image/jpeg' } })
      event.waitUntil(cache.put(key, stored.clone()).then(() => trimCache(cache)))
      return stored
    }
    return res
  }

  return driveFetch(fileId, event.request, event.clientId)
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(MEDIA_PREFIX)) return
  event.respondWith(handle(event, url).catch(e => new Response(String(e?.message || e), { status: 502 })))
})
