// =====================================================================
//  Sons de l'écran prof — Web Audio API, aucun fichier audio
//  Style « interface haut de gamme » : courts, doux, plutôt graves,
//  sinus et triangle uniquement, passe-bas, petite réverbération,
//  compresseur sur la sortie. Toutes les notes en pentatonique de do majeur.
// =====================================================================
const STORAGE_KEY = 'clario_sound'
const VOLUME_KEY = 'clario_sound_volume'
const MIN_GAP_MS = 120      // au plus un son toutes les 120 ms
const RANK_GAP_MS = 1000    // au plus un son de classement par seconde
const RANK_SOUNDS = new Set(['rise', 'first'])
const DEFAULT_VOLUME = 0.6
const MASTER_LEVEL = 0.55   // niveau général (plus bas qu'avant), multiplié par le curseur

// Pentatonique de do majeur (do, ré, mi, sol, la)
const N = {
  C3: 130.81, D3: 146.83, E3: 164.81, G3: 196.0, A3: 220.0,
  C4: 261.63, D4: 293.66, E4: 329.63, G4: 392.0, A4: 440.0,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0,
  C6: 1046.5, E6: 1318.51,
}

let ctx = null
let bus = null // { input, master }
let enabled = localStorage.getItem(STORAGE_KEY) !== 'off'
let volume = readVolume()
let lastAny = 0
let lastRank = 0

function readVolume() {
  const v = Number.parseFloat(localStorage.getItem(VOLUME_KEY))
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME
}

// Réponse impulsionnelle courte (≈ 0,7 s) générée en code : bruit qui s'éteint
function makeImpulse(c, seconds = 0.7, decay = 3.2) {
  const length = Math.floor(c.sampleRate * seconds)
  const buffer = c.createBuffer(2, length, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay)
  }
  return buffer
}

function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    // voix → master (volume) → passe-bas → (sec + réverbération) → compresseur → sortie
    const input = ctx.createGain()
    const master = ctx.createGain()
    master.gain.value = volume * MASTER_LEVEL
    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = 3800
    lowpass.Q.value = 0.5
    const reverb = ctx.createConvolver()
    reverb.buffer = makeImpulse(ctx)
    const wet = ctx.createGain()
    wet.gain.value = 0.16
    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -20
    compressor.knee.value = 24
    compressor.ratio.value = 4
    compressor.attack.value = 0.004
    compressor.release.value = 0.2

    input.connect(master).connect(lowpass)
    lowpass.connect(compressor)
    lowpass.connect(reverb).connect(wet).connect(compressor)
    compressor.connect(ctx.destination)
    bus = { input, master }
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

export function getVolume() {
  return volume
}

/** Volume de 0 à 1, mémorisé. */
export function setVolume(value) {
  volume = Math.min(1, Math.max(0, Number(value) || 0))
  localStorage.setItem(VOLUME_KEY, String(volume))
  if (ctx && bus) bus.master.gain.setTargetAtTime(volume * MASTER_LEVEL, ctx.currentTime, 0.03)
}

/**
 * Une note : attaque douce, fin progressive.
 * cutoff : filtre passe-bas propre à la note (plus bas = plus feutré / plus chaud).
 */
function note(c, { freq, type = 'sine', start = 0, dur = 0.18, gain = 0.12, attack = 0.012, cutoff = 2600 }) {
  const t = c.currentTime + start
  const osc = c.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  const filter = c.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = cutoff
  const amp = c.createGain()
  amp.gain.setValueAtTime(0, t)
  amp.gain.linearRampToValueAtTime(gain, t + attack)
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(filter).connect(amp).connect(bus.input)
  osc.start(t)
  osc.stop(t + dur + 0.05)
}

// Montée en cascade : une note par marche, un degré plus haut à chaque fois
const STEP_SCALE = [N.E4, N.G4, N.A4, N.C5, N.D5, N.E5, N.G5, N.A5, N.C6]

const SOUNDS = {
  step: (c, { step = 0 } = {}) => {
    const freq = STEP_SCALE[Math.min(step, STEP_SCALE.length - 1)]
    note(c, { freq, dur: 0.12, gain: 0.05, attack: 0.01, cutoff: 2200 })
  },
  // 👍 grave et rond
  '👍': (c) => {
    note(c, { freq: N.G3, dur: 0.2, gain: 0.2, cutoff: 1200 })
    note(c, { freq: N.G4, dur: 0.12, gain: 0.04, cutoff: 1600 })
  },
  // 🤯 un peu plus marqué
  '🤯': (c) => {
    note(c, { freq: N.C4, type: 'triangle', dur: 0.24, gain: 0.16, attack: 0.008, cutoff: 1700 })
    note(c, { freq: N.C3, dur: 0.26, gain: 0.14, cutoff: 900 })
  },
  // 🔥 bref et chaud
  '🔥': (c) => {
    note(c, { freq: N.E4, type: 'triangle', dur: 0.09, gain: 0.15, attack: 0.006, cutoff: 1400 })
  },
  // 💡 cristallin mais doux
  '💡': (c) => {
    note(c, { freq: N.A5, dur: 0.28, gain: 0.08, attack: 0.01, cutoff: 3200 })
    note(c, { freq: N.E6, dur: 0.18, gain: 0.02, start: 0.01, cutoff: 3200 })
  },
  // 🙋 et 🔁 : doux, proches de 👍
  '🙋': (c) => {
    note(c, { freq: N.C4, dur: 0.18, gain: 0.16, cutoff: 1400 })
    note(c, { freq: N.C5, dur: 0.12, gain: 0.04, cutoff: 1800 })
  },
  '🔁': (c) => {
    note(c, { freq: N.A3, dur: 0.18, gain: 0.16, cutoff: 1300 })
    note(c, { freq: N.E4, dur: 0.12, gain: 0.05, start: 0.06, cutoff: 1600 })
  },
  // une question monte : deux notes montantes discrètes
  rise: (c) => {
    note(c, { freq: N.E4, dur: 0.12, gain: 0.08, cutoff: 1800 })
    note(c, { freq: N.A4, dur: 0.16, gain: 0.08, start: 0.09, cutoff: 1800 })
  },
  // une question passe première : accord doux de 3 notes égrenées
  first: (c) => {
    ;[N.C4, N.E4, N.G4].forEach((f, i) =>
      note(c, { freq: f, dur: 0.3, gain: 0.09, start: i * 0.07, attack: 0.015, cutoff: 2000 }))
  },
  // résultat de l'analyse : carillon doux de 2 notes
  tada: (c) => {
    note(c, { freq: N.G5, dur: 0.26, gain: 0.07, attack: 0.01, cutoff: 3000 })
    note(c, { freq: N.C6, dur: 0.3, gain: 0.07, start: 0.13, attack: 0.01, cutoff: 3000 })
  },
  // bouton « Tester le son »
  test: (c) => {
    SOUNDS['👍'](c)
    note(c, { freq: N.G5, dur: 0.26, gain: 0.06, start: 0.2, cutoff: 3000 })
    note(c, { freq: N.C6, dur: 0.3, gain: 0.06, start: 0.32, cutoff: 3000 })
  },
}

/** Joue un son (respecte le choix 🔊/🔇 et les limites de fréquence). */
export function play(name, { force = false, step = 0 } = {}) {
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
  SOUNDS[name](c, { step })
}

/** Souffle filtré très léger pendant le scan de l'IA. Renvoie la fonction qui l'arrête. */
export function startScan() {
  const c = enabled ? getCtx() : null
  if (!c) return () => {}
  if (c.state === 'suspended') c.resume()
  const t = c.currentTime

  // Bruit en boucle (2 s)
  const length = c.sampleRate * 2
  const buffer = c.createBuffer(1, length, c.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
  const noise = c.createBufferSource()
  noise.buffer = buffer
  noise.loop = true

  // Passe-bande doux qui se déplace lentement : un souffle
  const band = c.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 700
  band.Q.value = 0.8
  const lfo = c.createOscillator()
  lfo.type = 'sine'
  lfo.frequency.value = 0.35
  const lfoDepth = c.createGain()
  lfoDepth.gain.value = 260
  lfo.connect(lfoDepth).connect(band.frequency)

  const amp = c.createGain()
  amp.gain.setValueAtTime(0, t)
  amp.gain.linearRampToValueAtTime(0.05, t + 0.6)
  noise.connect(band).connect(amp).connect(bus.input)
  noise.start(t)
  lfo.start(t)

  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    const n = c.currentTime
    amp.gain.cancelScheduledValues(n)
    amp.gain.setValueAtTime(amp.gain.value, n)
    amp.gain.linearRampToValueAtTime(0, n + 0.35)
    noise.stop(n + 0.4)
    lfo.stop(n + 0.4)
  }
}
