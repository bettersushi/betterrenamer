// Ricerca inversa con Google Lens partendo da una foto di Drive (solo server Node/VPS).
// Lens vuole un URL pubblico, le foto di Drive sono private: il server scarica una
// versione ridotta (max 1600px) e la tiene IN MEMORIA per 16 secondi dietro un link
// casuale e non indovinabile. Poi scade e sparisce. Niente su disco.
import { randomBytes } from 'node:crypto'

const TTL_MS = 16 * 1000 // giusto il tempo che Lens scarichi la foto
const MAX_ITEMS = 30
const MAX_BYTES = 10 * 1024 * 1024
const store = new Map() // token -> { buf, type, expires }

function sweep() {
  const now = Date.now()
  for (const [k, v] of store) if (v.expires < now) store.delete(k)
  while (store.size > MAX_ITEMS) store.delete(store.keys().next().value)
}

// POST /api/lens-link { fileId, accessToken } → { url } (URL pubblico temporaneo)
export async function lensLink(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const { fileId, accessToken } = req.body || {}
  if (!fileId || !accessToken) return res.status(400).json({ error: 'Missing fileId or accessToken' })
  const auth = { Authorization: `Bearer ${accessToken}` }

  // miniatura grande di Drive (va bene anche per i video: è un fotogramma)
  const meta = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=thumbnailLink`,
    { headers: auth }
  )
  if (!meta.ok) return res.status(meta.status).json({ error: 'File non accessibile' })
  const { thumbnailLink } = await meta.json()

  let img
  if (thumbnailLink) {
    img = await fetch(thumbnailLink.replace(/=s\d+$/, '=s1600'), { headers: auth })
    if (!img.ok) img = await fetch(thumbnailLink.replace(/=s\d+$/, '=s1600'))
  }
  // Solo la miniatura generata da Google: è ricodificata e non porta i metadati EXIF
  // dell'originale (GPS, fotocamera, data). L'originale non si usa mai.
  if (!img || !img.ok) return res.status(422).json({ error: 'Nessuna immagine da cercare per questo file' })

  const buf = Buffer.from(await img.arrayBuffer())
  if (buf.length > MAX_BYTES) return res.status(413).json({ error: 'Immagine troppo grande' })

  sweep()
  const token = randomBytes(18).toString('base64url')
  // nessun nome file né id di Drive nel link: solo un token casuale
  store.set(token, { buf, type: img.headers.get('content-type') || 'image/jpeg', expires: Date.now() + TTL_MS })

  const origin = `${req.protocol}://${req.get('host')}`
  return res.status(200).json({ url: `${origin}/api/lens-img/${token}.jpg`, expiresIn: TTL_MS / 1000 })
}

// GET /api/lens-img/:token.jpg → l'immagine finché non scade
export function lensImage(req, res) {
  sweep()
  const token = String(req.params.token || '').replace(/\.jpg$/, '')
  const item = store.get(token)
  if (!item) return res.status(404).end('Scaduto')
  res.setHeader('Content-Type', item.type)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Robots-Tag', 'noindex')
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
  res.end(item.buf)
}

// Su Vercel ogni file di api/ diventa una funzione: lì questa non può funzionare
// (la memoria non resta tra una richiesta e l'altra), quindi risponde 501.
export default function handler(req, res) {
  res.status(501).json({ error: 'Disponibile solo sul server VPS' })
}
