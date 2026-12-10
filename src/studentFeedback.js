// =====================================================================
//  Écran étudiant : vibrations et sons discrets (Web Audio API, sans fichier)
// =====================================================================
import { useEffect, useState } from 'react'

// ---------- Vibrations ----------
// Durées assez longues pour être senties sur Android / Samsung
const HAPTICS = {
  lost: [40, 60, 40],      // « Je suis perdu »
  react: 35,               // réaction posée
  send: 30,                // question envoyée
  longpress: 25,           // appui long qui ouvre la barre d'emojis
  answered: [30, 80, 30],  // « ✓ Ta question a été traitée »
  test: [50, 80, 50],      // bouton « Tester la vibration »
}

export const canVibrate = () => typeof navigator !== 'undefined' && 'vibrate' in navigator

/**
 * À appeler DIRECTEMENT dans le gestionnaire pointerdown / click, avant tout await :
 * sinon Chrome ignore la vibration. Renvoie true si le navigateur l'a acceptée.
 * Sans API (iPhone) : ne fait rien.
 */
export function haptic(type) {
  if (!canVibrate()) return false
  try {
    return navigator.vibrate(HAPTICS[type] ?? 30) === true
  } catch {
    return false
  }
}

// ---------- Sons ----------
const SOUND_KEY = 'clario_student_sound'          // 'on' | 'off' (défaut : on)
const NOTICE_KEY = 'clario_student_sound_notice'  // message « tes voisins… » déjà vu
const MASTER = 0.32                               // volume bas
const MIN_GAP_MS = 90

// Pentatonique de do majeur
const N = {
  C4: 261.63, E4: 329.63, G4: 392.0, A4: 440.0,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0, C6: 1046.5,
}

let ctx = null
let input = null
let enabled = readEnabled()
let lastPlay = 0
const listeners = new Set()     // changements on/off
const firstSoundListeners = new Set()

function readEnabled() {
  try { return localStorage.getItem(SOUND_KEY) !== 'off' } catch { return true }
}

function makeImpulse(c, seconds = 0.5, decay = 3.5) {
  const length = Math.floor(c.sampleRate * seconds)
  const buffer = c.createBuffer(2, length, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay)
  }
  return buffer
}

// Crée l'AudioContext (jamais si le son est coupé) : voix → volume → passe-bas → (sec + réverb) → compresseur
function getCtx() {
  if (!enabled) return null
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    input = ctx.createGain()
    input.gain.value = MASTER
    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = 3600
    const reverb = ctx.createConvolver()
    reverb.buffer = makeImpulse(ctx)
    const wet = ctx.createGain()
    wet.gain.value = 0.14
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -20
    comp.ratio.value = 4
    input.connect(lowpass)
    lowpass.connect(comp)
    lowpass.connect(reverb).connect(wet).connect(comp)
    comp.connect(ctx.destination)
  }
  return ctx
}

/** Au premier toucher : démarre l'audio (règle des navigateurs). Ne crée rien si le son est coupé. */
export function unlockAudio() {
  const c = getCtx()
  if (c && c.state === 'suspended') c.resume().catch(() => {})
}

function note(c, { freq, to, type = 'sine', start = 0, dur = 0.16, gain = 0.2, attack = 0.012, cutoff = 2600 }) {
  const t = c.currentTime + start
  const osc = c.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur * 0.8)
  const filter = c.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = cutoff
  const amp = c.createGain()
  amp.gain.setValueAtTime(0, t)
  amp.gain.linearRampToValueAtTime(gain, t + attack)
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(filter).connect(amp).connect(input)
  osc.start(t)
  osc.stop(t + dur + 0.05)
}

const REACT_PITCH = { '👍': N.C5, '🤯': N.A4, '🔥': N.E5, '💡': N.A5 }

const SOUNDS = {
  // « c'est noté » : deux notes douces et graves qui descendent
  lost: (c) => {
    note(c, { freq: N.E4, dur: 0.18, gain: 0.26, cutoff: 1500 })
    note(c, { freq: N.C4, dur: 0.26, gain: 0.26, start: 0.12, cutoff: 1300 })
  },
  // petit « envol » : deux notes montantes
  send: (c) => {
    note(c, { freq: N.G4, dur: 0.1, gain: 0.16, cutoff: 2400 })
    note(c, { freq: N.C5, dur: 0.16, gain: 0.16, start: 0.07, cutoff: 2600 })
  },
  // « tic » feutré, hauteur selon l'emoji
  react: (c, emoji) => {
    note(c, { freq: REACT_PITCH[emoji] ?? N.C5, type: 'triangle', dur: 0.09, gain: 0.18, attack: 0.006, cutoff: 2200 })
  },
  // réaction retirée : tic plus grave et plus court
  unreact: (c) => {
    note(c, { freq: N.C4, type: 'triangle', dur: 0.06, gain: 0.16, attack: 0.005, cutoff: 1400 })
  },
  // carillon doux de deux notes
  answered: (c) => {
    note(c, { freq: N.G5, dur: 0.24, gain: 0.12, cutoff: 3000 })
    note(c, { freq: N.C6, dur: 0.3, gain: 0.12, start: 0.12, cutoff: 3000 })
  },
  // séance qui démarre : une note douce montante
  start: (c) => note(c, { freq: N.G4, to: N.C5, dur: 0.3, gain: 0.16, attack: 0.03, cutoff: 2200 }),
  // séance qui se termine : une note douce descendante
  end: (c) => note(c, { freq: N.C5, to: N.G4, dur: 0.3, gain: 0.16, attack: 0.03, cutoff: 2000 }),
}

/**
 * Joue un son. Renvoie true s'il a vraiment été joué (audio démarré, son activé).
 * Le premier son joué déclenche une seule fois le message « Tes voisins peuvent entendre… ».
 */
export function playSound(name, arg) {
  const c = getCtx()
  if (!c || !SOUNDS[name]) return false
  if (c.state === 'suspended') c.resume().catch(() => {})
  if (c.state !== 'running') return false
  const now = performance.now()
  if (now - lastPlay < MIN_GAP_MS) return true
  lastPlay = now
  SOUNDS[name](c, arg)
  try {
    if (!localStorage.getItem(NOTICE_KEY)) {
      localStorage.setItem(NOTICE_KEY, '1')
      firstSoundListeners.forEach((fn) => fn())
    }
  } catch { /* ignoré */ }
  return true
}

export function isSoundOn() {
  return enabled
}

export function setSoundOn(value) {
  enabled = value
  try { localStorage.setItem(SOUND_KEY, value ? 'on' : 'off') } catch { /* ignoré */ }
  if (!value && ctx) ctx.suspend().catch(() => {})
  if (value) unlockAudio()
  listeners.forEach((fn) => fn(value))
}

/** Bouton 🔔 / 🔕 : état partagé + démarrage de l'audio au premier toucher. */
export function useStudentSound(active = true) {
  const [on, setOn] = useState(enabled)
  useEffect(() => {
    listeners.add(setOn)
    return () => listeners.delete(setOn)
  }, [])

  useEffect(() => {
    if (!active) return undefined
    // Premier toucher de l'étudiant : on démarre l'audio (si le son est activé)
    const events = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']
    const onGesture = () => {
      unlockAudio()
      if (ctx?.state === 'running' || !enabled) events.forEach((e) => document.removeEventListener(e, onGesture, true))
    }
    events.forEach((e) => document.addEventListener(e, onGesture, true))
    return () => events.forEach((e) => document.removeEventListener(e, onGesture, true))
  }, [active, on])

  return { on, toggle: () => setSoundOn(!enabled) }
}

/** Message affiché une seule fois, au premier son joué. */
export function useFirstSoundNotice() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    let timer = null
    const fn = () => {
      setShow(true)
      clearTimeout(timer)
      timer = setTimeout(() => setShow(false), 6000)
    }
    firstSoundListeners.add(fn)
    return () => {
      firstSoundListeners.delete(fn)
      clearTimeout(timer)
    }
  }, [])
  return [show, () => setShow(false)]
}
