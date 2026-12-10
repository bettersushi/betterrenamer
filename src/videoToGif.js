import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile, toBlobURL } from '@ffmpeg/util'

// Limite oltre il quale un video non è considerato "breve" e viene saltato
export const GIF_MAX_DURATION_MS = 30000

export const GIF_DEFAULT_SETTINGS = { width: 480, fps: 15, loop: true }

export function isMp4(file) {
  if (!file) return false
  if (file.mimeType === 'video/mp4') return true
  return /\.mp4$/i.test(file.name || '')
}

export function isTooLongForGif(file) {
  const ms = Number(file?.videoMediaMetadata?.durationMillis)
  return Number.isFinite(ms) && ms > GIF_MAX_DURATION_MS
}

export function gifNameFor(videoName) {
  return /\.mp4$/i.test(videoName) ? videoName.replace(/\.mp4$/i, '.gif') : `${videoName}.gif`
}

// Istanza ffmpeg condivisa, caricata alla prima conversione (la coda gira fuori dai componenti)
let ffmpegPromise = null
function getFFmpeg() {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const ff = new FFmpeg()
      await ff.load({
        coreURL: await toBlobURL('/ffmpeg/ffmpeg-core.js', 'text/javascript'),
        wasmURL: await toBlobURL('/ffmpeg/ffmpeg-core.wasm', 'application/wasm'),
      })
      return ff
    })().catch(err => { ffmpegPromise = null; throw err })
  }
  return ffmpegPromise
}

// Mutex: la coda può avere 2 job in parallelo, ma ffmpeg.wasm esegue un comando alla volta
let lock = Promise.resolve()
function withFFmpegLock(fn) {
  const run = lock.then(fn, fn)
  lock = run.catch(() => {})
  return run
}

let uidCounter = 0

/**
 * Converte un MP4 (Blob) in GIF animata con palette ottimizzata.
 * settings: { width: number | 'orig', fps: number, loop: boolean }
 * onProgress: (0..1) => void
 */
export function convertMp4ToGif(blob, settings = GIF_DEFAULT_SETTINGS, onProgress) {
  const { width, fps, loop } = { ...GIF_DEFAULT_SETTINGS, ...settings }
  return withFFmpegLock(async () => {
    const ff = await getFFmpeg()
    const uid = `${Date.now().toString(36)}_${uidCounter++}`
    const inName = `gif_in_${uid}.mp4`
    const outName = `gif_out_${uid}.gif`

    const filters = [`fps=${fps}`]
    if (width !== 'orig') filters.push(`scale=${width}:-1:flags=lanczos`)
    const vf = `${filters.join(',')},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5`

    const progressHandler = ({ progress }) => {
      if (onProgress && Number.isFinite(progress)) onProgress(Math.max(0, Math.min(1, progress)))
    }
    ff.on('progress', progressHandler)
    try {
      await ff.writeFile(inName, await fetchFile(blob))
      const code = await ff.exec(['-y', '-i', inName, '-filter_complex', vf, '-loop', loop ? '0' : '-1', outName])
      if (code !== 0) throw new Error(`ffmpeg ha restituito il codice ${code}`)
      const data = await ff.readFile(outName)
      return new Blob([data], { type: 'image/gif' })
    } finally {
      ff.off('progress', progressHandler)
      try { await ff.deleteFile(inName) } catch {}
      try { await ff.deleteFile(outName) } catch {}
    }
  })
}
