// =====================================================================
//  Sons de l'écran prof — Web Audio API, aucun fichier audio
// =====================================================================
const STORAGE_KEY = 'clario_sound'
const MIN_GAP_MS = 120      // au plus un son toutes les 120 ms
const RANK_GAP_MS = 1000    // au plus un son de classement par seconde
const RANK_SOUNDS = new Set(['rise', 'first'])

let ctx = null
let enabled = localStorage.getItem(STORAGE_KEY) !== 'off'
let lastAny = 0
let lastRank = 0

function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
  }
  return ctx
}

/** À appeler lors d'un geste de l'utilisateur (clic) : débloque l'audio du navigateur. */
export function unlock() {
  const c = getCtx()
  if (c && c.state === 'suspended') c.resume()
}

export function isEnabled() {
  return enabled
}

export function setEnabled(value) {
  enabled = value
  localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off')
  if (value) unlock()
}

// Une note courte avec attaque et extinction douces
function tone(c, { freq, to, type = 'sine', start = 0, dur = 0.15, gain = 0.1 }) {
  const t = c.currentTime + start
  const osc = c.createOscillator()
  const amp = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur)
  amp.gain.setValueAtTime(0.0001, t)
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.012)
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(amp).connect(c.destination)
  osc.start(t)
  osc.stop(t + dur + 0.03)
}

const SOUNDS = {
  // pop
  '👍': (c) => tone(c, { freq: 520, to: 880, dur: 0.09, gain: 0.12 }),
  // grave
  '🤯': (c) => tone(c, { freq: 190, to: 95, type: 'triangle', dur: 0.32, gain: 0.16 }),
  // vif
  '🔥': (c) => {
    tone(c, { freq: 880, to: 1480, type: 'triangle', dur: 0.08, gain: 0.07 })
    tone(c, { freq: 1320, to: 1980, type: 'triangle', start: 0.05, dur: 0.08, gain: 0.05 })
  },
  // ding
  '💡': (c) => {
    tone(c, { freq: 1318.5, dur: 0.55, gain: 0.08 })
    tone(c, { freq: 2637, dur: 0.3, gain: 0.025 })
  },
  // une question monte au classement
  rise: (c) => tone(c, { freq: 440, to: 880, type: 'triangle', dur: 0.28, gain: 0.09 }),
  // une question passe première : petite fanfare
  first: (c) => {
    ;[523.25, 659.25, 783.99].forEach((f, i) =>
      tone(c, { freq: f, type: 'triangle', start: i * 0.09, dur: 0.12, gain: 0.09 }))
    tone(c, { freq: 1046.5, type: 'triangle', start: 0.27, dur: 0.45, gain: 0.1 })
  },
  // résultat de l'analyse
  tada: (c) => {
    tone(c, { freq: 783.99, type: 'triangle', dur: 0.1, gain: 0.09 })
    tone(c, { freq: 1046.5, type: 'triangle', start: 0.12, dur: 0.5, gain: 0.08 })
    tone(c, { freq: 1318.5, type: 'triangle', start: 0.12, dur: 0.5, gain: 0.05 })
  },
  // bouton « Tester le son »
  test: (c) => {
    tone(c, { freq: 520, to: 880, dur: 0.09, gain: 0.12 })
    tone(c, { freq: 1318.5, start: 0.18, dur: 0.5, gain: 0.08 })
  },
}

/** Joue un son (respecte le choix 🔊/🔇 et les limites de fréquence). */
export function play(name, { force = false } = {}) {
  if (!enabled && !force) return
  const c = getCtx()
  if (!c || !SOUNDS[name]) return
  if (c.state === 'suspended') c.resume()
  const now = performance.now()
  if (!force && now - lastAny < MIN_GAP_MS) return
  if (RANK_SOUNDS.has(name)) {
    if (now - lastRank < RANK_GAP_MS) return
    lastRank = now
  }
  lastAny = now
  SOUNDS[name](c)
}

/** Son discret et continu pendant le scan de l'IA. Renvoie la fonction qui l'arrête. */
export function startScan() {
  const c = enabled ? getCtx() : null
  if (!c) return () => {}
  if (c.state === 'suspended') c.resume()
  const t = c.currentTime
  const osc = c.createOscillator()
  osc.type = 'sine'
  osc.frequency.value = 330
  const lfo = c.createOscillator()
  lfo.frequency.value = 0.55
  const lfoDepth = c.createGain()
  lfoDepth.gain.value = 55
  lfo.connect(lfoDepth).connect(osc.frequency)
  const amp = c.createGain()
  amp.gain.setValueAtTime(0.0001, t)
  amp.gain.exponentialRampToValueAtTime(0.022, t + 0.4)
  osc.connect(amp).connect(c.destination)
  osc.start(t)
  lfo.start(t)
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    const n = c.currentTime
    amp.gain.cancelScheduledValues(n)
    amp.gain.setValueAtTime(Math.max(amp.gain.value, 0.0001), n)
    amp.gain.exponentialRampToValueAtTime(0.0001, n + 0.25)
    osc.stop(n + 0.3)
    lfo.stop(n + 0.3)
  }
}
