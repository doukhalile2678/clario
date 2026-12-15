/*
 * Clario : thème posé AVANT le premier affichage (aucun éclair de l'autre thème).
 * Chargé en tête de index.html, sans « defer » : il s'exécute avant que la page s'affiche.
 * Fichier séparé (pas de script en ligne) : la CSP de vercel.json n'a pas à changer.
 * Même logique que src/theme.js (espaceDeLAdresse) : garder les deux en phase.
 *
 * Choix gardé sur l'appareil, séparément pour le prof et pour l'étudiant :
 *   clario-theme-prof / clario-theme-etudiant = 'light' | 'dark' | 'auto' (absent = clair)
 * Ancien réglage étudiant (clario_student_theme = 'dark' | 'light') repris s'il existe.
 * Pages sans choix (accueil, connexion, confidentialité, QR imprimable) : toujours claires.
 */
(function () {
  var d = document.documentElement
  var dark = false
  try {
    var path = location.pathname.replace(/\/+$/, '') || '/'
    var space = null
    if (path === '/prof' || path.indexOf('/prof/salles') === 0) space = 'prof'
    else if (path === '/cours' || path.indexOf('/s/') === 0) space = 'etudiant'
    else if (path === '/' && /[?&]code=/.test(location.search)) space = 'etudiant'
    // Adresse du site : la page va sans doute renvoyer vers le dernier espace utilisé
    else if (path === '/') space = localStorage.getItem('clario-espace')
    if (space === 'prof' || space === 'etudiant') {
      var v = localStorage.getItem('clario-theme-' + space)
      if (!v && space === 'etudiant') v = localStorage.getItem('clario_student_theme')
      dark = v === 'dark' || (v === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
    }
  } catch (e) { /* stockage bloqué : thème clair */ }
  d.setAttribute('data-theme', dark ? 'dark' : 'light')
  // Barre du navigateur (téléphone) de la couleur du fond, lue dans les couleurs de index.html
  var meta = document.querySelector('meta[name=theme-color]')
  if (meta) {
    var bg = getComputedStyle(d).getPropertyValue('--bg').trim()
    if (bg) meta.setAttribute('content', bg)
  }
})()
