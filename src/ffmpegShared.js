import { FFmpeg } from '@ffmpeg/ffmpeg'
import { toBlobURL } from '@ffmpeg/util'

// Istanza ffmpeg condivisa dai job in coda (GIF, anteprime), caricata alla prima richiesta
let ffmpegPromise = null
export function getFFmpeg() {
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

// Mutex: ffmpeg.wasm esegue un comando alla volta e il filesystem virtuale è condiviso
let lock = Promise.resolve()
export function withFFmpegLock(fn) {
  const run = lock.then(fn, fn)
  lock = run.catch(() => {})
  return run
}

let uidCounter = 0
export const ffUid = () => `${Date.now().toString(36)}_${uidCounter++}`
