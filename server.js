/*
 * Server Node per BR fuori da Vercel (VPS netcup, dietro Caddy).
 * Replica quello che fa vercel.json:
 *  - header COOP/COEP su ogni risposta (servono a ffmpeg.wasm);
 *  - funzioni di api/ montate su /api/<nome>, stessa firma (req, res);
 *  - file statici da dist/, e fallback a index.html per le rotte della SPA
 *    (tutto ciò che non è api/, ffmpeg/, assets/ e non ha un'estensione).
 *
 * Avvio: node server.js  (porta da PORT, default 3000; variabili da .env o dall'ambiente)
 */
import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import enhance from './api/enhance.js'
import exchangeToken from './api/exchange-token.js'
import proxyImage from './api/proxy-image.js'
import proxyVideo from './api/proxy-video.js'
import refreshToken from './api/refresh-token.js'
import { lensLink, lensImage } from './api/lens.js'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(ROOT, process.env.DIST_DIR || 'dist')
const PORT = Number(process.env.PORT) || 3000

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 'loopback')

app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless')
  next()
})

// Su Vercel il body JSON arriva già parsato: qui lo facciamo noi
const api = express.Router()
api.use(express.json({ limit: '10mb' }))
api.use(express.urlencoded({ extended: false }))
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
api.all('/enhance', wrap(enhance))
api.all('/exchange-token', wrap(exchangeToken))
api.all('/proxy-image', wrap(proxyImage))
api.all('/proxy-video', wrap(proxyVideo))
api.all('/refresh-token', wrap(refreshToken))
// Google Lens: link pubblico temporaneo (5 min, solo in memoria) a una foto di Drive
api.post('/lens-link', wrap(lensLink))
api.get('/lens-img/:token', lensImage)
api.use((req, res) => res.status(404).json({ error: 'Not found' }))
app.use('/api', api)

app.use(express.static(DIST, {
  index: false,
  setHeaders(res, filePath) {
    const rel = path.relative(DIST, filePath)
    if (rel.startsWith('assets' + path.sep)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    } else {
      // index.html, media-sw.js, ffmpeg/…: sempre ricontrollati
      res.setHeader('Cache-Control', 'no-cache')
    }
  },
}))

// Fallback SPA: stesso criterio del rewrite di vercel.json
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next()
  const p = req.path
  if (/^\/(api|ffmpeg|assets)\//.test(p) || /\.[a-zA-Z0-9]+$/.test(p)) return next()
  res.setHeader('Cache-Control', 'no-cache')
  res.sendFile(path.join(DIST, 'index.html'))
})

app.use((err, req, res, next) => {
  console.error('[server]', req.method, req.path, err)
  if (res.headersSent) return res.destroy(err)
  res.status(500).json({ error: 'Errore interno' })
})

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[server] BR in ascolto su http://127.0.0.1:${PORT}`)
})
