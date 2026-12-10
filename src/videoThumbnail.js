import { fetchFile } from '@ffmpeg/util'
import { getFFmpeg, withFFmpegLock, ffUid } from './ffmpegShared'
import { downloadFileBlob } from './drive'

const VIDEO_EXT = /\.(mp4|mov|avi|mkv|m4v|wmv|3gp|webm)$/i
const MAX_WIDTH = 1280
// Oltre questa dimensione non scarichiamo il file intero per ffmpeg (memoria del browser)
const FFMPEG_MAX_BYTES = 300 * 1024 * 1024

export function isVideo(file) {
  return !!file && ((file.mimeType || '').startsWith('video/') || VIDEO_EXT.test(file.name || ''))
}

// Video senza anteprima: né anteprima BR (appProperties.brThumb) né Drive, oppure anteprima che non si carica (brokenIds)
export function needsVideoThumbnail(file, brokenIds) {
  if (!isVideo(file)) return false
  if (brokenIds?.has(file.id)) return true
  return !file.appProperties?.brThumb && !file.thumbnailLink
}

function seekTime(durationSec) {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0
  return Math.min(1, durationSec / 10)
}

function canvasToJpeg(source, srcW, srcH) {
  const scale = Math.min(1, MAX_WIDTH / srcW)
  const w = Math.max(2, Math.round(srcW * scale))
  const h = Math.max(2, Math.round(srcH * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d').drawImage(source, 0, 0, w, h)
  return new Promise((resolve, reject) => {
    canvas.toBlob(b => b ? resolve(b) : reject(new Error('Impossibile creare il JPEG')), 'image/jpeg', 0.85)
  })
}

// Via veloce: il browser legge solo l'inizio del video tramite il proxy (Range), senza scaricarlo tutto
function frameViaVideoElement(fileId, accessToken, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video')
    let finished = false
    const done = (err, blob) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      v.removeAttribute('src')
      try { v.load() } catch {}
      err ? reject(err) : resolve(blob)
    }
    const timer = setTimeout(() => done(new Error('Timeout lettura video')), timeoutMs)
    v.muted = true
    v.playsInline = true
    v.preload = 'auto'
    v.onerror = () => done(new Error('Il browser non riesce a leggere questo video'))
    v.onloadedmetadata = () => { v.currentTime = seekTime(v.duration) }
    v.onseeked = () => {
      if (!v.videoWidth || !v.videoHeight) return done(new Error('Nessun fotogramma video'))
      canvasToJpeg(v, v.videoWidth, v.videoHeight).then(b => done(null, b), e => done(e))
    }
    v.src = `/api/proxy-video?id=${encodeURIComponent(fileId)}&token=${encodeURIComponent(accessToken)}`
  })
}

// Ripiego: ffmpeg.wasm per codec che il browser non decodifica (scarica il file intero)
async function frameViaFFmpeg(file, accessToken) {
  const size = Number(file.size)
  if (Number.isFinite(size) && size > FFMPEG_MAX_BYTES) {
    throw new Error('Video troppo grande per la conversione nel browser')
  }
  const blob = await downloadFileBlob(accessToken, file.id)
  const durationSec = Number(file.videoMediaMetadata?.durationMillis) / 1000
  return withFFmpegLock(async () => {
    const ff = await getFFmpeg()
    const uid = ffUid()
    const inName = `thumb_in_${uid}`
    const outName = `thumb_out_${uid}.jpg`
    try {
      await ff.writeFile(inName, await fetchFile(blob))
      const vf = `scale='min(${MAX_WIDTH},iw)':-2,format=yuvj420p`
      const attempt = async (seekArgs) => {
        try { await ff.deleteFile(outName) } catch {}
        const code = await ff.exec(['-y', ...seekArgs, '-i', inName, '-frames:v', '1', '-vf', vf, '-q:v', '3', outName])
        if (code !== 0) return null
        try {
          const data = await ff.readFile(outName)
          return data && data.length > 0 ? new Blob([data], { type: 'image/jpeg' }) : null
        } catch { return null }
      }
      // Prima circa al secondo 1; se il seek va oltre la fine, ripiega sul primo fotogramma
      const jpeg = (await attempt(['-ss', String(seekTime(durationSec))])) || (await attempt([]))
      if (!jpeg) throw new Error('ffmpeg non riesce a estrarre il fotogramma')
      return jpeg
    } finally {
      try { await ff.deleteFile(inName) } catch {}
      try { await ff.deleteFile(outName) } catch {}
    }
  })
}

/**
 * Estrae un fotogramma JPEG (circa al secondo 1) da un video Drive.
 * Prova prima il browser, poi ffmpeg. Solo lettura: non modifica il file.
 */
export async function extractVideoFrame(file, accessToken) {
  try {
    return await frameViaVideoElement(file.id, accessToken)
  } catch (firstErr) {
    try {
      return await frameViaFFmpeg(file, accessToken)
    } catch (err) {
      if (err.status === 401) throw err
      throw new Error(`${err.message} (browser: ${firstErr.message})`)
    }
  }
}
