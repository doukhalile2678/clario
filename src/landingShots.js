// Images de la landing (public/landing/), prises sur l'appli finie avec une salle de test inventée.
// Fichier réécrit par scripts/tests/landing-shots.mjs (tailles, recadrages, points touchés) : ne pas modifier à la main.

export const HERO_FRAMES = [
  { src: '/landing/prof-analyse.webp', width: 1440, height: 900, pos: '74%', alt: 'Écran prof de Clario : 43 % de perdus et quatre thèmes regroupés par l’IA' },
  { src: '/landing/prof-qr.webp', width: 1440, height: 900, pos: '50%', alt: 'Écran prof de Clario : le QR code et le code de la salle' },
  { src: '/landing/prof-perdus.webp', width: 1440, height: 900, pos: '0%', alt: 'Écran prof de Clario : 12 étudiants sur 28 sont perdus, cinq questions reçues' },
  { src: '/landing/prof-ia.webp', width: 1440, height: 900, pos: '78%', alt: 'Écran prof de Clario : l’IA analyse les questions' },
]

export const ZOOMS = [
  { src: '/landing/zoom-jauge.webp', width: 570, height: 1170, alt: 'Jauge de compréhension : 43 % de perdus, 12 étudiants sur 28' },
  { src: '/landing/zoom-themes.webp', width: 816, height: 1150, alt: 'Thèmes regroupés par l’IA, du plus urgent au moins urgent' },
]

// tap : point touché avant d'afficher l'image (en % de l'écran), caption : légende sous le téléphone
export const PHONE_FRAMES = [
  { src: '/landing/etudiant-1.webp', width: 620, height: 1342, alt: 'Écran étudiant de Clario avec le grand bouton Je suis perdu', caption: 'L’écran d’un étudiant pendant le cours', hold: 1900 },
  { src: '/landing/etudiant-2.webp', width: 620, height: 1342, alt: 'Le signal est envoyé, le prof est prévenu', caption: 'Un appui : le prof est prévenu', tap: [50, 47], hold: 2600 },
  { src: '/landing/etudiant-3.webp', width: 620, height: 1342, alt: 'L’étudiant écrit sa question anonyme', caption: 'Il écrit sa question, sans son nom', hold: 1900 },
  { src: '/landing/etudiant-4.webp', width: 620, height: 1342, alt: 'Sa question apparaît dans la liste', caption: 'Il écrit sa question, sans son nom', tap: [83.6, 46.3], hold: 1300 },
  { src: '/landing/etudiant-5.webp', width: 620, height: 1342, alt: 'Sept étudiants ont la même question', caption: '7 étudiants avaient la même question', hold: 2600 },
  { src: '/landing/etudiant-6.webp', width: 620, height: 1342, alt: 'Le prof a répondu à la question', caption: 'Le prof y a répondu', hold: 2600 },
  { src: '/landing/etudiant-7.webp', width: 620, height: 1342, alt: 'L’onglet Mes questions : question répondue', caption: 'Il retrouve toutes ses questions', tap: [79.9, 24.2], hold: 3200 },
]
