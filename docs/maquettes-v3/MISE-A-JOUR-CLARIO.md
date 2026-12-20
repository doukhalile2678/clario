# Mise à jour globale de Clario AI

Cette consigne remplace les anciens lots 2 (la séance) et 3 (l'écran étudiant), ainsi que le petit ajout « mot qui change » sur la landing. Elle applique au vrai projet les maquettes validées le 15 décembre 2026.

Dossier des maquettes : `C:\Users\hp\Documents\Codex\Clario-Teacher-Prototype`

| Fichier | Référence pour |
|---|---|
| `index-menu-linear.html` | Tout l'espace prof : Mes salles, page de la salle, séance, QR, compte |
| `etudiant.html` | L'écran étudiant |
| `landing-animee.html` | La landing |
| `connexion.html` | La page de connexion prof |
| `confidentialite.html` | Le style de la page Confidentialité (le texte officiel reste celui de `src/Privacy.jsx`) |
| `logo-clario.html` | Le logo « C » validé : fixe, animé et écran de chargement |

Ignore `index.html`, `clario-logo.svg` (première version du logo), `animation-analyse-ia.html` (déjà intégrée dans `index-menu-linear.html`) et `apercu-telephone.html`.

## 1. Règles pour tous les lots

1. **Les maquettes donnent l'apparence, la place des éléments et les animations. Le vrai code garde la logique.** Les données des maquettes sont fausses. Ne copie jamais leur JavaScript de simulation : réécris en composants React branchés sur Supabase.
2. **Aucune fonction existante ne disparaît** parce qu'elle manque dans une maquette. La partie 2 dit où placer chacune.
3. Travaille sur une branche `refonte-v3`. Rien ne va sur `main` avant la fin du lot 5 et mon accord.
4. **Arrête-toi après chaque lot** : résumé court, captures dans `docs/audit-ux/v3/lotN/`, puis attends mon accord.
5. Aucune migration existante n'est modifiée. Une nouvelle migration est un nouveau fichier, relançable sans casse, compatible avec le site actuel (il utilise la même base). C'est moi qui la colle dans Supabase : dis-le-moi clairement et donne la requête de vérification.
6. Garde `user_id` illisible, les règles RLS, la modération, les limites de l'IA, l'essai et le transfert vers Google exactement comme aujourd'hui.
7. Pas de nouvelle dépendance sans me demander.
8. Textes : « vous » pour le prof, « tu » pour l'étudiant.
9. Tous les textes tiennent dans leur bloc. Aucun défilement horizontal à 1440, 1280, 1024, 768, 390, 360 et 320 px. Cibles de toucher d'au moins 44 px sur téléphone. Contraste lisible en clair et en sombre. « Réduire les animations » est respecté partout.
10. Après chaque lot : `npm.cmd run build` sans erreur, aucune erreur dans la console, et mise à jour de `docs/plan-clario.md`.

## 2. Ce qui existe dans l'app mais pas dans les maquettes

| Fonction à garder | Où la mettre |
|---|---|
| « Répondu » sur une question | Bouton principal de la carte question, à la place de « Répondre en direct ». La question traitée reste visible, plus discrète, avec « ✓ Répondue » |
| Retirer « Répondu », annuler un masquage | Message en bas avec « Annuler », comme aujourd'hui |
| Blocs « Organisation » et « Hors sujet » | Onglet Thèmes, sous les thèmes, repliés. « Remettre dans les questions » est gardé |
| Nombre de messages retirés par la modération | Actions de séance, dans « Questions masquées » |
| Plein écran | Actions de séance |
| Tester le son, volume | Actions de séance > Son |
| Nombre d'étudiants connectés | Sous le code, sur l'écran du QR, et dans la jauge |
| Attente entre deux analyses, minimum de 3 questions, limites, erreurs de l'IA | Texte court à côté du bouton « Analyser avec l'IA », jamais une fenêtre bloquante |
| Renommer, supprimer une salle, imprimer le QR | Menu ⋯ de la carte et de la page de la salle. La suppression demande une confirmation |
| Bandeau d'essai, « Enregistrer avec Google », fin d'essai en lecture seule | Un seul bandeau sous la barre du haut, dans le style des maquettes |
| Messages de retour de Google, transfert de la salle d'essai | Même bandeau |
| Étudiant : séance pas commencée, séance terminée, question refusée, connexion coupée | Même place que le bouton « Je suis perdu », textes actuels gardés |
| Étudiant : « Mes cours », saisie du code | Menu ☰ et page `/cours`, dans le nouveau style |
| Appui long pour réagir, vibrations | Identiques |

À ne **pas** reprendre des maquettes : le bouton prof « Rejoindre une salle » et « Modifier le thème » sur une question.

À **retirer** de l'app : tous les sons côté étudiant et leur réglage (le prof garde les siens). La vibration reste.

## 3. Les lots

### Lot 0 : état des lieux (aucune modification)

- `git status` et `git log` : dis-moi s'il y a du travail non commité ou non poussé. S'il y en a, arrête-toi et demande-moi quoi en faire.
- Lis `docs/plan-clario.md`, puis les maquettes en entier : ouvre-les dans un navigateur, en ordinateur et en téléphone, et clique partout.
- Donne-moi ton plan : fichiers touchés par lot, ce qui te paraît risqué, et toute contradiction entre les maquettes et le code.

### Lot 1 : base visuelle

- Reprends les variables de couleur de `index-menu-linear.html` (clair et sombre) comme **seule source** de couleurs pour toute l'app.
- Polices : DM Sans pour le texte, Manrope pour les titres, à la place d'Outfit et Inter.
- Logo « C » de `logo-clario.html`, tracés et animations identiques. Le C est recentré dans son carré (`viewBox="-11.4 0 100 100"`) : garde ce centrage pour toutes les icônes générées. Logo animé à l'ouverture de la landing. Écran de chargement : visible pendant le vrai chargement de l'app, sans jamais la retarder. Le même dessin sert pendant l'analyse IA.
- Cette décision remplace tous les autres logos (« Le déclic », « le i allumé »). Logo partout : barre du haut, favicon, icône Apple, manifeste, image de partage, impression du QR.
- Thème : **clair par défaut**. Choix Clair / Sombre / Auto pour le prof et pour l'étudiant, gardé sur l'appareil, sans éclair de l'autre thème au chargement.
- Composants communs : boutons, cartes, menus, fenêtres, messages.

### Lot 2 : espace prof

- **Mes salles** : cartes avec historique et nombre de questions, filtres, boutons alignés, vert réservé à « Reprendre ».
- **Création** : nom, sujet, style des réactions, puis le QR en grand avec le code dessous et « Commencer le cours ».
- **QR** : un clic sur le QR ouvre seulement le QR en grand avec le code, sans changer de page.
- **Séance** : jauge, code, questions et thèmes en onglets, et le bouton « Actions de séance » avec ses sous-menus comme dans la maquette. Sur téléphone, les sous-menus s'ouvrent dans le même panneau.
- **Analyse IA** : l'animation de la maquette, liée à la vraie réponse. Elle s'arrête proprement si l'IA échoue.
- **Navigation** : « Séance » n'apparaît que si une séance est ouverte. Quitter une séance propose : mettre en pause, terminer, ou rester.
- L'écran prof doit être entièrement utilisable sur téléphone.

**Pause d'une séance (nouvelle fonction, nouvelle migration `migration-pause.sql`)**

- `sessions.paused_at timestamptz`, null par défaut.
- Fonctions `pause_session(p_room_id)` et `resume_session(p_room_id)`, réservées au prof de la salle, avec les mêmes droits que `end_session`.
- Pendant la pause, la base refuse signaux, questions et réactions, avec un message clair. Pars des **dernières** versions de `fill_session_id` et `set_reaction` (migrations limites et réactions), pas des premières.
- `active_signals` ne renvoie rien pendant une pause.
- « Reprendre » rouvre la même séance, avec ses questions et ses thèmes. « Terminer » marche aussi depuis une pause.
- La pause ne prolonge pas les 3 h d'essai. Une séance d'essai en pause se ferme comme les autres à la fin de l'essai.
- L'étudiant voit « Séance en pause » en direct, sans recharger.

**Mon compte** (seulement pour un compte Google)

- Nom affiché : clé séparée dans les métadonnées du compte, pour que Google ne l'écrase pas à la prochaine connexion.
- Analyses utilisées aujourd'hui : vraie valeur de `get_analysis_status` ou équivalent.
- Style de réactions par défaut des nouvelles salles.
- « Supprimer mon compte » : fonction SQL réservée à son propre compte, qui efface les salles et tout leur contenu, après une confirmation explicite. Montre-moi la fonction avant que je l'exécute.

### Lot 3 : écran étudiant

- Reprends `etudiant.html` : en-tête, menu, onglets Aujourd'hui / Historique / Mes questions, grand bouton « Je suis perdu » **vert citron**, champ de question toujours visible même clavier ouvert et sur petit téléphone.
- États : séance en cours, en pause, pas commencée, terminée, connexion perdue.
- Sons retirés, vibrations gardées.
- « Mes cours » et la page du code passent dans le nouveau style.
- Un étudiant anonyme ne doit **jamais** être envoyé vers « Mes salles ».

### Lot 4 : connexion et confidentialité

- `/prof/connexion` comme `connexion.html`, avec la vraie connexion Google et tous les messages d'erreur actuels.
- `/confidentialite` dans le nouveau style. Garde le texte actuel et ajoute seulement ce qui change : la pause, le nom affiché et la suppression du compte depuis l'app. Mets la date à jour. Montre-moi ces phrases avant de valider.

### Lot 5 : landing, puis mise en ligne

- Reprends `landing-animee.html` en React, sections et animations comprises.
- Titre : « Sachez quand votre amphi » + « doute. », « a une question. », « décroche. », « est perdu. », « a compris. » avec la petite jauge dessous. Rien ne bouge autour du titre quand le mot change.
- Le bouton « Créer ma salle » lance le **vrai** parcours de `LandingHero.jsx` (essai, salle, séance, QR), pas la fenêtre de démonstration de la maquette.
- Le code étudiant utilise le vrai parcours pour rejoindre une salle, avec ses messages d'erreur.
- Les liens vont vers `/prof/connexion`, `/prof` et `/confidentialite`.
- **Captures** : refais toutes les images à partir de l'app finie, jamais de la maquette. Utilise une salle de test avec des questions inventées, sans vrai nom ni e-mail. Fichiers WebP dans `public/`, chargés seulement quand il le faut, avec leurs dimensions.
- Retire les composants et styles de l'ancienne landing devenus inutiles.
- Garde la redirection actuelle : un prof connecté arrive sur « Mes salles », un étudiant sur sa salle, et `/?code=` mène toujours à la salle.

**Avant la mise en ligne**, teste tout en local sur `http://localhost:5173` (adresse déjà autorisée pour Google) et donne-moi un tableau réussi / échoué :

1. Visiteur → Créer ma salle → QR → un étudiant rejoint avec le code, puis avec le lien du QR.
2. « Je suis perdu » : la jauge monte, puis redescend après 2 minutes.
3. Question, réaction, « Répondu » et notification chez l'étudiant.
4. Question insultante : jamais visible chez le prof ni chez les autres étudiants.
5. Analyse IA : thèmes, Organisation, Hors sujet, attente entre deux analyses.
6. Pause, reprise, fin de séance, historique.
7. Essai → Google : la salle est gardée.
8. Compte Google : renommer, réglages, suppression d'un compte **de test**.
9. Recharger la page à chaque étape. Couper puis remettre le réseau.
10. Clair et sombre, ordinateur et téléphone.

Quand je dis « mets en ligne » : fusionne dans `main`, pousse, attends « Ready » sur Vercel et refais les tests 1, 2, 3 et 7 avec moi sur le vrai site. Garde l'identifiant du dernier commit d'avant la fusion, pour pouvoir revenir en arrière.
