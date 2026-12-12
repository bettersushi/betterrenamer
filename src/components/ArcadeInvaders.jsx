import { useEffect, useRef, useState } from 'react'

/**
 * Mini sparatutto 8-bit orizzontale: la navicella sta a sinistra e spara da sola verso destra,
 * gli alieni marciano su e giù e a ogni bordo avanzano verso sinistra.
 * Controlli: dito / mouse sul riquadro (la navicella segue la Y), oppure frecce ↑ ↓ / W S.
 */

const W = 160
const H = 72
const HUD = 9 // fascia in alto per punteggio e vite

// Sprite originali 8×7 ('X' = pixel acceso)
const SHIP = [
  'XX......',
  'XXXX....',
  '.XXXXXX.',
  '.XXXXXXX',
  '.XXXXXX.',
  'XXXX....',
  'XX......',
]
const ALIENS = [
  [
    ['..XXXX..', '.XXXXXX.', 'XX.XX.XX', 'XXXXXXXX', '..X..X..', '.X.XX.X.', 'X......X'],
    ['..XXXX..', '.XXXXXX.', 'XX.XX.XX', 'XXXXXXXX', '.X.XX.X.', 'X......X', '.X....X.'],
  ],
  [
    ['.X....X.', '..XXXX..', '.XX.XX.X', 'XXXXXXXX', 'X.XXXX.X', 'X.X..X.X', '...XX...'],
    ['.X....X.', 'X.XXXX.X', 'XXX.XX.X', 'XXXXXXXX', '.XXXXXX.', '.X....X.', 'X......X'],
  ],
]
const ROW_COLORS = ['#f472b6', '#facc15', '#60a5fa', '#a78bfa']
const SHIP_COLOR = '#4ade80'

function drawSprite(ctx, rows, x, y, color) {
  ctx.fillStyle = color
  for (let j = 0; j < rows.length; j++) {
    const r = rows[j]
    for (let i = 0; i < r.length; i++) if (r[i] === 'X') ctx.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1)
  }
}

// Cifre 3×5 per l'HUD, così resta tutto in pixel
const DIGITS = {
  0: ['XXX', 'X.X', 'X.X', 'X.X', 'XXX'], 1: ['.X.', 'XX.', '.X.', '.X.', 'XXX'],
  2: ['XXX', '..X', 'XXX', 'X..', 'XXX'], 3: ['XXX', '..X', '.XX', '..X', 'XXX'],
  4: ['X.X', 'X.X', 'XXX', '..X', '..X'], 5: ['XXX', 'X..', 'XXX', '..X', 'XXX'],
  6: ['XXX', 'X..', 'XXX', 'X.X', 'XXX'], 7: ['XXX', '..X', '.X.', '.X.', '.X.'],
  8: ['XXX', 'X.X', 'XXX', 'X.X', 'XXX'], 9: ['XXX', 'X.X', 'XXX', '..X', 'XXX'],
}
function drawNumber(ctx, n, x, y, color) {
  String(n).split('').forEach((d, k) => drawSprite(ctx, DIGITS[d], x + k * 4, y, color))
}
const HEART = ['X.X', 'XXX', '.X.']

function newWave(level) {
  const aliens = []
  const cols = 3
  const rows = 4
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      aliens.push({ c, r, kind: (c + r) % 2, alive: true })
    }
  }
  return {
    aliens,
    ox: W + 4,          // la formazione entra da destra
    oy: HUD + 4,
    dir: 1,             // 1 = giù, -1 = su
    entering: true,
    speed: 10 + level * 3,
  }
}

function initState() {
  return {
    level: 0,
    score: 0,
    lives: 3,
    shipY: H / 2,
    targetY: H / 2,
    bullets: [],
    enemyBullets: [],
    cooldown: 0.4,
    enemyCooldown: 1.4,
    invuln: 0,
    frame: 0,
    frameT: 0,
    over: false,
    flash: 0,
    stars: Array.from({ length: 26 }, () => ({ x: Math.random() * W, y: HUD + Math.random() * (H - HUD), s: Math.random() < 0.3 ? 2 : 1 })),
    wave: newWave(0),
  }
}

export default function ArcadeInvaders() {
  const canvasRef = useRef(null)
  const stateRef = useRef(initState())
  const keys = useRef({ up: false, down: false })
  const [over, setOver] = useState(false)
  const [started, setStarted] = useState(false)

  const restart = () => {
    stateRef.current = initState()
    setOver(false)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = false
    let raf
    let last = performance.now()

    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const s = stateRef.current

      if (!s.over) update(s, dt)
      render(ctx, s)
      if (s.over && !over) setOver(true)
      raf = requestAnimationFrame(step)
    }

    const update = (s, dt) => {
      // stelle che scorrono verso sinistra (senso di marcia orizzontale)
      s.stars.forEach(st => { st.x -= (st.s === 2 ? 14 : 7) * dt; if (st.x < 0) { st.x = W; st.y = HUD + Math.random() * (H - HUD) } })

      // navicella
      if (keys.current.up) s.targetY -= 70 * dt
      if (keys.current.down) s.targetY += 70 * dt
      s.targetY = Math.max(HUD + 4, Math.min(H - 4, s.targetY))
      s.shipY += (s.targetY - s.shipY) * Math.min(1, dt * 14)
      if (s.invuln > 0) s.invuln -= dt
      if (s.flash > 0) s.flash -= dt

      // fuoco automatico
      s.cooldown -= dt
      if (s.cooldown <= 0 && s.bullets.length < 3) {
        s.bullets.push({ x: 12, y: Math.round(s.shipY) })
        s.cooldown = 0.38
      }
      s.bullets.forEach(b => { b.x += 130 * dt })
      s.bullets = s.bullets.filter(b => b.x < W)

      // formazione aliena
      const wv = s.wave
      const alive = wv.aliens.filter(a => a.alive)
      s.frameT += dt
      if (s.frameT > 0.35) { s.frameT = 0; s.frame ^= 1 }

      if (wv.entering) {
        wv.ox -= 40 * dt
        if (wv.ox <= W - 46) wv.entering = false
      } else {
        const speed = wv.speed * (1 + (12 - alive.length) * 0.12)
        wv.oy += wv.dir * speed * dt
        const ys = alive.map(a => wv.oy + a.r * 11)
        const top = Math.min(...ys)
        const bottom = Math.max(...ys) + 7
        if ((wv.dir > 0 && bottom >= H - 1) || (wv.dir < 0 && top <= HUD + 1)) {
          wv.dir *= -1
          wv.ox -= 4 // a ogni bordo avanzano verso la navicella
        }
      }

      // colpi alieni dalla colonna più a sinistra di ogni riga
      s.enemyCooldown -= dt
      if (!wv.entering && s.enemyCooldown <= 0 && alive.length) {
        const shooter = alive[Math.floor(Math.random() * alive.length)]
        s.enemyBullets.push({ x: wv.ox + shooter.c * 13, y: wv.oy + shooter.r * 11 + 3 })
        s.enemyCooldown = Math.max(0.5, 1.4 - s.level * 0.15) * (0.6 + Math.random() * 0.8)
      }
      s.enemyBullets.forEach(b => { b.x -= (55 + s.level * 6) * dt })
      s.enemyBullets = s.enemyBullets.filter(b => b.x > -4)

      // collisioni: proiettili → alieni
      s.bullets = s.bullets.filter(b => {
        for (const a of alive) {
          if (!a.alive) continue
          const ax = wv.ox + a.c * 13
          const ay = wv.oy + a.r * 11
          if (b.x + 3 >= ax && b.x <= ax + 8 && b.y >= ay && b.y <= ay + 7) {
            a.alive = false
            s.score += 10 * (s.level + 1)
            return false
          }
        }
        return true
      })

      // colpi alieni → navicella
      const sy = s.shipY - 3.5
      s.enemyBullets = s.enemyBullets.filter(b => {
        if (s.invuln <= 0 && b.x <= 10 && b.x >= 2 && b.y >= sy && b.y <= sy + 7) {
          s.lives -= 1
          s.invuln = 1.2
          s.flash = 0.15
          return false
        }
        return true
      })

      const stillAlive = wv.aliens.filter(a => a.alive)
      if (!stillAlive.length) {
        s.level += 1
        s.wave = newWave(s.level)
        s.enemyBullets = []
      } else if (Math.min(...stillAlive.map(a => wv.ox + a.c * 13)) <= 12) {
        s.lives = 0 // invasione: arrivati alla navicella
      }
      if (s.lives <= 0) s.over = true
    }

    const render = (ctx, s) => {
      ctx.fillStyle = s.flash > 0 ? '#3b0d1a' : '#0d0b1e'
      ctx.fillRect(0, 0, W, H)
      s.stars.forEach(st => { ctx.fillStyle = st.s === 2 ? '#6b6b9a' : '#34345a'; ctx.fillRect(Math.round(st.x), Math.round(st.y), 1, 1) })

      // HUD
      ctx.fillStyle = '#1c1940'
      ctx.fillRect(0, HUD - 1, W, 1)
      drawNumber(ctx, s.score, 3, 2, '#e5e7eb')
      for (let i = 0; i < s.lives; i++) drawSprite(ctx, HEART, W - 6 - i * 5, 3, '#f87171')
      drawNumber(ctx, s.level + 1, W / 2 - 2, 2, '#4ade80')

      // alieni
      const wv = s.wave
      wv.aliens.forEach(a => {
        if (!a.alive) return
        drawSprite(ctx, ALIENS[a.kind][s.frame], wv.ox + a.c * 13, wv.oy + a.r * 11, ROW_COLORS[a.r % ROW_COLORS.length])
      })

      // proiettili
      ctx.fillStyle = '#ffffff'
      s.bullets.forEach(b => ctx.fillRect(Math.round(b.x), Math.round(b.y), 3, 1))
      ctx.fillStyle = '#f87171'
      s.enemyBullets.forEach(b => ctx.fillRect(Math.round(b.x), Math.round(b.y), 2, 2))

      // navicella (lampeggia se appena colpita)
      if (!(s.invuln > 0 && Math.floor(s.invuln * 10) % 2 === 0)) {
        drawSprite(ctx, SHIP, 2, s.shipY - 3.5, SHIP_COLOR)
      }

      if (s.over) {
        ctx.fillStyle = 'rgba(13, 11, 30, 0.72)'
        ctx.fillRect(0, HUD, W, H - HUD)
      }
    }

    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [over])

  // Tastiera: ↑ ↓ / W S (Invio ed Esc restano al dialog)
  useEffect(() => {
    const down = e => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { keys.current.up = true; setStarted(true); e.preventDefault() }
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { keys.current.down = true; setStarted(true); e.preventDefault() }
    }
    const up = e => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.current.up = false
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.current.down = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [])

  // Dito / mouse: la navicella segue la Y del puntatore
  const onPointer = e => {
    const r = canvasRef.current.getBoundingClientRect()
    stateRef.current.targetY = ((e.clientY - r.top) / r.height) * H
    if (!started) setStarted(true)
  }

  return (
    <div
      className="arcade-wrap"
      onPointerMove={onPointer}
      onPointerDown={e => { if (over) restart(); else onPointer(e) }}
    >
      <canvas ref={canvasRef} className="arcade-canvas" width={W} height={H} />
      {over ? (
        <div className="arcade-hint" style={{ bottom: '38%', fontSize: 12, color: '#f9fafb' }}>
          GAME OVER · {stateRef.current.score} PUNTI<br />
          <span style={{ fontSize: 10, color: 'rgba(229,231,235,0.6)' }}>tocca per rigiocare</span>
        </div>
      ) : !started && (
        <div className="arcade-hint">muovi il dito o ↑ ↓ per guidare la navicella</div>
      )}
    </div>
  )
}
