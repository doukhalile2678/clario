// Captures de la landing téléphone (public/landing/tel-*.webp), prises EN TÉLÉPHONE (320 px, densité 2)
// sur l'appli finie avec une salle de test inventée. Fichier réécrit par scripts/tests/landing-phone-shots.mjs :
// ne pas modifier à la main. shotWidth : largeur de l'image en px CSS de l'appli ; minText : plus petit texte de l'appli dans l'image (px CSS).

export const PHONE_SHOTS = {
  qr: { src: '/landing/tel-qr.webp', width: 608, height: 1036, alt: "Écran du prof sur téléphone : le QR code, le code de la salle PRG4KX et « Commencer le cours »", caption: "Juste après « Créer ma salle »", shotWidth: 304, minText: 15 },
  prof: { src: '/landing/tel-prof.webp', width: 608, height: 1078, alt: "Écran du prof sur téléphone : 12 étudiants sur 28 perdus (43 %), puis les thèmes, « La pile d’appels » à traiter en premier", caption: "", shotWidth: 304, minText: 12 },
  etudiant: { src: '/landing/tel-etudiant.webp', width: 608, height: 998, alt: "Écran de l’étudiant sur téléphone : le nom du cours, le grand bouton « Je suis perdu » et le champ « Question anonyme »", caption: "", shotWidth: 304, minText: 13 },
}
