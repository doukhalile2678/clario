// =====================================================================
//  Écran étudiant : vibrations (aucun son côté étudiant depuis la refonte v3)
// =====================================================================

// ---------- Vibrations ----------
// Durées assez longues pour être senties sur Android / Samsung
const HAPTICS = {
  lost: [40, 60, 40],      // « Je suis perdu »
  react: 35,               // réaction posée
  send: 30,                // question envoyée
  longpress: 25,           // appui long qui ouvre la barre d'emojis
  answered: [30, 80, 30],  // « ✓ Le prof a répondu à ta question »
  test: [50, 80, 50],      // bouton « Tester la vibration »
}

export const canVibrate = () => typeof navigator !== 'undefined' && 'vibrate' in navigator

// ---------- iPhone : pas de navigator.vibrate ----------
// Astuce iOS 18 : activer par programme le <label> d'un <input type="checkbox" switch>
// produit un petit « tic » haptique. Seulement pour les gestes de l'étudiant.
const IOS_HAPTICS = new Set(['lost', 'send', 'react', 'longpress', 'test'])
let iosLabel = null

/** Le navigateur connaît l'interrupteur <input switch> (Safari 17.4+) et n'a pas navigator.vibrate. */
export const canIosHaptic = () =>
  typeof document !== 'undefined' && !canVibrate() && 'switch' in document.createElement('input')

function iosSwitchLabel() {
  if (iosLabel?.isConnected) return iosLabel
  const box = document.createElement('div')
  box.setAttribute('aria-hidden', 'true')
  // Hors de l'écran, invisible, jamais atteint au clavier ni par un lecteur d'écran
  box.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  input.id = 'clario-haptic-switch'
  input.tabIndex = -1
  const label = document.createElement('label')
  label.htmlFor = input.id
  label.tabIndex = -1
  box.append(input, label)
  document.body.appendChild(box)
  iosLabel = label
  return label
}

function iosHaptic() {
  try {
    iosSwitchLabel().click() // synchrone, dans le gestionnaire du toucher
    return true
  } catch {
    return false
  }
}

/**
 * À appeler DIRECTEMENT dans le gestionnaire pointerdown / click, avant tout await :
 * sinon Chrome ignore la vibration. Renvoie true si le retour haptique est parti.
 * Android : navigator.vibrate (inchangé). iPhone : petit « tic » (lost, send, react, test).
 * early : appel depuis pointerdown ; sur iPhone on attend le clic (vrai geste pour Safari).
 */
export function haptic(type, { early = false } = {}) {
  if (!canVibrate()) {
    if (early || !IOS_HAPTICS.has(type) || !canIosHaptic()) return false
    return iosHaptic()
  }
  // Pas encore touché la page (ex. « réponse du prof » à l'ouverture) : Chrome refuserait et
  // l'écrirait dans la console. On attend le premier toucher.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false
  try {
    return navigator.vibrate(HAPTICS[type] ?? 30) === true
  } catch {
    return false
  }
}
