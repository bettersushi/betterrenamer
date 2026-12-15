import { useEffect, useRef, useState } from 'react'

/**
 * Mini sparatutto 8-bit orizzontale: la navicella sta a sinistra e spara da sola verso destra,
 * gli alieni marciano su e giù e a ogni bordo avanzano verso sinistra.
 * Controlli: dito / mouse sul riquadro (la navicella segue la Y), oppure frecce ↑ ↓ / W S.
 *
 * Power-up: ogni POWERUP_EVERY alieni eliminati (ondata = 12) ne cade una capsula che scorre
 * verso sinistra: la raccogli toccandola con la navicella. Arma per WEAPON_TIME secondi;
 * con meno di 3 vite a volte è un cuore. Presa la stessa arma, il tempo si allunga.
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

// ── Power-up ──
const POWERUP_EVERY = 10 // ~1 per ondata, ma cade in un punto diverso ogni volta
const WEAPON_TIME = 10   // secondi
const WEAPON_EXTEND = 6  // secondi in più se riprendi la stessa arma
const LETTERS = {
  D: ['XX.', 'X.X', 'X.X', 'X.X', 'XX.'],
  S: ['XXX', 'X..', 'XXX', '..X', 'XXX'],
  L: ['X..', 'X..', 'X..', 'X..', 'XXX'],
  R: ['XX.', 'X.X', 'XX.', 'X.X', 'X.X'],
}
// D = doppio, S = ventaglio, L = laser perforante, R = raffica
const WEAPONS = {
  D: { color: '#38bdf8', cooldown: 0.34, max: 6 },
  S: { color: '#fb923c', cooldown: 0.42, max: 9 },
  L: { color: '#e879f9', cooldown: 0.5, max: 3 },
  R: { color: '#facc15', cooldown: 0.14, max: 7 },
}
const WEAPON_KEYS = Object.keys(WEAPONS)
const HEART_BIG = ['.X.X.', 'XXXXX', 'XXXXX', '.XXX.', '..X..']

function pickPowerup(s) {
  if (s.lives < 3 && Math.random() < 0.25) return 'H'
  // evita di ridare subito l'arma che hai già (se non è appena scaduta)
  const pool = WEAPON_KEYS.filter(k => k !== s.weapon)
  return pool[Math.floor(Math.random() * pool.length)]
}

function fireVolley(s) {
  const y = Math.round(s.shipY)
  const w = s.weapon
  if (w === 'D') {
    s.bullets.push({ x: 12, y: y - 2, vy: 0 }, { x: 12, y: y + 2, vy: 0 })
  } else if (w === 'S') {
    s.bullets.push({ x: 12, y, vy: 0 }, { x: 12, y, vy: -38 }, { x: 12, y, vy: 38 })
  } else if (w === 'L') {
    s.bullets.push({ x: 12, y, vy: 0, laser: true })
  } else {
    s.bullets.push({ x: 12, y, vy: 0 })
  }
}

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
    kills: 0,
    weapon: null,      // 'D' | 'S' | 'L' | 'R' | null
    weaponT: 0,
    powerups: [],      // capsule in volo { x, y, t, kind }
    pickupFlash: 0,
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

      // arma attiva
      if (s.weapon) { s.weaponT -= dt; if (s.weaponT <= 0) { s.weapon = null; s.weaponT = 0 } }
      if (s.pickupFlash > 0) s.pickupFlash -= dt

      // fuoco automatico
      s.cooldown -= dt
      const wpn = s.weapon ? WEAPONS[s.weapon] : { cooldown: 0.38, max: 3 }
      if (s.cooldown <= 0 && s.bullets.length < wpn.max) {
        fireVolley(s)
        s.cooldown = wpn.cooldown
      }
      s.bullets.forEach(b => { b.x += (b.laser ? 170 : 130) * dt; b.y += (b.vy || 0) * dt })
      s.bullets = s.bullets.filter(b => b.x < W && b.y > HUD && b.y < H)

      // capsule power-up: scorrono verso sinistra ondeggiando
      s.powerups.forEach(p => { p.t += dt; p.x -= 22 * dt; p.y = p.y0 + Math.sin(p.t * 4) * 3 })
      s.powerups = s.powerups.filter(p => {
        if (p.x <= 10 && p.x + 7 >= 2 && Math.abs(p.y + 3 - s.shipY) <= 6) {
          if (p.kind === 'H') s.lives = Math.min(3, s.lives + 1)
          else if (s.weapon === p.kind) s.weaponT += WEAPON_EXTEND
          else { s.weapon = p.kind; s.weaponT = WEAPON_TIME }
          s.pickupFlash = 0.25
          return false
        }
        return p.x > -8
      })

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
        const len = b.laser ? 8 : 3
        const half = b.laser ? 1 : 0
        for (const a of alive) {
          if (!a.alive) continue
          const ax = wv.ox + a.c * 13
          const ay = wv.oy + a.r * 11
          if (b.x + len >= ax && b.x <= ax + 8 && b.y + half >= ay && b.y - half <= ay + 7) {
            a.alive = false
            s.score += 10 * (s.level + 1)
            s.kills += 1
            if (s.kills % POWERUP_EVERY === 0) {
              s.powerups.push({ x: ax, y: ay, y0: ay, t: 0, kind: pickPowerup(s) })
            }
            if (!b.laser) return false // il laser attraversa tutta la fila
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
      // arma attiva: lettera + barra del tempo rimasto (lampeggia negli ultimi 2 s)
      if (s.weapon && !(s.weaponT < 2 && Math.floor(s.weaponT * 8) % 2 === 0)) {
        const c = WEAPONS[s.weapon].color
        drawSprite(ctx, LETTERS[s.weapon], W / 2 + 12, 2, c)
        ctx.fillStyle = '#1c1940'
        ctx.fillRect(W / 2 + 17, 4, 20, 2)
        ctx.fillStyle = c
        ctx.fillRect(W / 2 + 17, 4, Math.max(1, Math.round(20 * Math.min(1, s.weaponT / WEAPON_TIME))), 2)
      }

      // alieni
      const wv = s.wave
      wv.aliens.forEach(a => {
        if (!a.alive) return
        drawSprite(ctx, ALIENS[a.kind][s.frame], wv.ox + a.c * 13, wv.oy + a.r * 11, ROW_COLORS[a.r % ROW_COLORS.length])
      })

      // capsule power-up (bordo che lampeggia)
      s.powerups.forEach(p => {
        const x = Math.round(p.x), y = Math.round(p.y)
        const blink = Math.floor(p.t * 8) % 2 === 0
        if (p.kind === 'H') {
          drawSprite(ctx, HEART_BIG, x + 1, y + 1, blink ? '#f87171' : '#fecaca')
          return
        }
        const c = WEAPONS[p.kind].color
        ctx.fillStyle = blink ? c : '#ffffff'
        ctx.fillRect(x + 1, y, 5, 1); ctx.fillRect(x + 1, y + 6, 5, 1)
        ctx.fillRect(x, y + 1, 1, 5); ctx.fillRect(x + 6, y + 1, 1, 5)
        drawSprite(ctx, LETTERS[p.kind], x + 2, y + 1, c)
      })

      // proiettili
      s.bullets.forEach(b => {
        if (b.laser) {
          ctx.fillStyle = WEAPONS.L.color
          ctx.fillRect(Math.round(b.x), Math.round(b.y) - 1, 8, 3)
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(Math.round(b.x), Math.round(b.y), 8, 1)
        } else {
          ctx.fillStyle = s.weapon ? WEAPONS[s.weapon].color : '#ffffff'
          ctx.fillRect(Math.round(b.x), Math.round(b.y), 3, 1)
        }
      })
      ctx.fillStyle = '#f87171'
      s.enemyBullets.forEach(b => ctx.fillRect(Math.round(b.x), Math.round(b.y), 2, 2))

      // navicella (lampeggia se appena colpita)
      if (!(s.invuln > 0 && Math.floor(s.invuln * 10) % 2 === 0)) {
        drawSprite(ctx, SHIP, 2, s.shipY - 3.5, s.pickupFlash > 0 ? '#ffffff' : (s.weapon ? WEAPONS[s.weapon].color : SHIP_COLOR))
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
