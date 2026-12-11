# Audit de Clario AI — 11 décembre 2026

Audit complet avant présentation à un professionnel : base Supabase (SQL), Edge Function,
secrets, front-end React, qualité, déploiement.

**Légende** : 🔴 critique (sécurité, perte de données, appli cassée) · 🟠 important · 🟡 mineur
**Statut** : ✅ corrigé dans ce commit · ⏳ corrigé, action manuelle requise · — non traité (🟡 : liste seulement)

## Résumé

| | Nombre | Statut |
|---|---|---|
| 🔴 Critique | 0 | Aucune faille critique trouvée |
| 🟠 Important | 7 | Tous corrigés (3 demandent de coller `supabase/migration-audit.sql`, 1 de redéployer l'Edge Function) |
| 🟡 Mineur | 30 | Listés ci-dessous, non modifiés |

**Le cloisonnement des données est solide.** RLS activée sur toutes les tables, `user_id` illisible
par l'appli, questions masquées invisibles pour les étudiants, salles cloisonnées, étudiants
anonymes incapables de créer une salle, fonctions `SECURITY DEFINER` toutes protégées. Les
manques concernaient surtout les **limites anti-spam** (signaux, réactions, codes de salle),
les **messages d'erreur trop bavards** de l'Edge Function et l'**absence de filet de sécurité**
(ErrorBoundary, en-têtes HTTP).

### Actions manuelles après ce commit
1. Attendre que Vercel ait mis en ligne le nouveau front, **puis** coller `supabase/migration-audit.sql`
   dans Supabase > SQL Editor > Run (l'ordre compte : voir 🟠 3).
2. Redéployer l'Edge Function `analyze-questions` (coller le nouveau `index.ts`).
3. Optionnel : lancer le bloc « Vérification » en commentaire à la fin de `migration-audit.sql`.

---

## A. Sécurité des données (Supabase)

### Ce qui a été vérifié et qui est correct ✔
| Point | Résultat |
|---|---|
| RLS sur toutes les tables | ✔ `rooms`, `room_members`, `signals`, `questions`, `reactions`, `themes`, `sessions`, `room_creation_log` (et les nouvelles `reaction_log`, `join_failures`) |
| Droits par défaut de Supabase | ✔ `revoke all … from anon, authenticated` sur chaque table, puis droits rendus colonne par colonne |
| `user_id` jamais lisible par un étudiant | ✔ `questions.user_id` et `reactions.user_id` exclus des `grant select (…)` ; `get_my_questions` filtre sur `auth.uid()` sans renvoyer `user_id` |
| Questions masquées | ✔ politique `questions_select` : membre **et** `hidden_at is null` ; `get_room_reactions` et `set_reaction` les excluent aussi |
| Salle d'un autre | ✔ lecture réservée aux membres et au prof (`is_room_member` / `is_room_prof`) ; thèmes et signaux réservés au prof |
| Prof qui modifie la salle d'un autre | ✔ impossible : `rooms_update_prof` / `rooms_delete_prof` sur `prof_id = auth.uid()`, et seul `titre` est modifiable |
| Étudiant anonyme qui crée une salle | ✔ impossible : `rooms_insert_prof` exige `is_anonymous = false` ; 10 salles / 24 h au plus par prof |
| Fonctions `SECURITY DEFINER` | ✔ toutes ont `set search_path = public`, vérifient l'appelant (`is_room_prof`, `is_room_member`, `auth.uid()`) ; `EXECUTE` retiré à `public`/`anon` (et à `authenticated` pour les triggers et `claim_analysis`) |
| Vue `active_signals` | ✔ `security_invoker = true` (seul le prof de la salle voit les signaux) |
| Anti-spam questions / salles / analyse IA | ✔ en base : 1 question / 15 s et 20 / séance ; 10 salles / 24 h ; 1 analyse / 20 s par séance |
| Séance terminée | ✔ trigger `fill_session_id` : insertion refusée hors séance ; `session_id` jamais choisi par l'appli |

### 🟠 1. Signaux « je suis perdu » sans aucune limite — ⏳
- **Fichiers** : `supabase/clario.sql` (table `signals`), `src/Student.jsx:339`
- **Problème** : ni l'interface ni la base ne limitent les envois. Un étudiant (ou un script) peut
  insérer des milliers de lignes par minute : la table grossit sans fin et chaque insertion
  réveille l'écran du prof via Realtime.
- **Correction** (`migration-audit.sql` §1) : trigger `signals_rate_limit`. Un signal du même étudiant
  dans la même salle moins de 5 s après le précédent est **ignoré sans erreur**. Rien ne change
  pour l'utilisateur : la jauge garde le signal précédent, encore frais, et l'appli affiche toujours
  « Signal envoyé ».

### 🟠 2. Réactions sans limite — ⏳
- **Fichiers** : `supabase/migration-moderation.sql` (`set_reaction`), `src/StudentQuestions.jsx:80`
- **Problème** : un étudiant peut ajouter / changer des réactions en boucle. Sur l'écran projeté,
  chaque réaction fait s'envoler un emoji et joue un son : un seul plaisantin peut perturber tout l'amphi.
- **Correction** (`migration-audit.sql` §2) : trigger `reactions_rate_limit`, au plus 10 ajouts ou
  changements par 10 s et par étudiant (largement au-dessus d'un usage normal). Au-delà, message
  « Doucement : attends quelques secondes avant de réagir à nouveau. ». Les retraits ne sont pas
  comptés, donc la suppression d'une salle ou d'une question n'est jamais bloquée.

### 🟠 3. Codes de salle devinables à la chaîne — ⏳ + ✅
- **Fichiers** : `supabase/clario.sql` (`join_room`), `src/studentRooms.js`
- **Problème** : `join_room` accepte un nombre illimité d'essais. Un script peut tester des codes
  jusqu'à tomber sur une salle existante, la rejoindre, lire ses questions et y écrire.
- **Correction** (`migration-audit.sql` §3) : au plus 20 codes inconnus par 10 minutes et par compte.
  Avec la limite de création de comptes anonymes de Supabase (par adresse IP), deviner un code
  devient très lent. Un code inconnu ne lève plus d'erreur côté base (sinon l'essai ne serait pas
  enregistré) : la fonction ne renvoie aucune ligne, et le front affiche le même message qu'avant,
  « Code de salle inconnu : XXXXXX » (`src/studentRooms.js`, et `scripts/simulate-cours.js`).
- **Ordre important** : le front corrigé accepte l'ancienne et la nouvelle version de `join_room`.
  Collez le SQL **après** la mise en ligne Vercel, sinon l'ancien front prendrait un code inconnu
  pour une salle rejointe.

### 🟡 Mineurs (non modifiés)
| # | Fichier | Explication | Correction proposée |
|---|---|---|---|
| 1 | `src/presence.js`, `src/realtime.js` | Les canaux Realtime **Presence** et **Broadcast** (`presence-room-…`, `room-nudge-…`) sont publics : quelqu'un qui connaît l'identifiant de la salle (un membre) peut gonfler le compteur « présents » ou envoyer des « relis les données » en boucle. Aucune donnée ne circule dans ces messages. | Canaux privés (`config: { private: true }`) + politiques RLS sur `realtime.messages` (Realtime Authorization) : présence pour les membres, broadcast pour le prof. À faire en même temps côté front et SQL. |
| 2 | `supabase/clario.sql` §8 | `questions` et `reactions` sont publiées dans Realtime. Realtime applique les droits par colonne, donc `user_id` ne doit pas apparaître dans les messages. | **À confirmer par un test** : s'abonner en étudiant à `postgres_changes` sur `questions` et vérifier que le message ne contient pas `user_id`. |
| 3 | `supabase/clario.sql` §4 | Le prof peut lire `signals.user_id` et `room_members.user_id`. Ce sont des identifiants anonymes, sans lien possible avec l'auteur d'une question. | Acceptable (la vue `active_signals` en a besoin). À documenter. |
| 4 | `supabase/clario.sql`, `migration-seances.sql` | Un étudiant membre peut lire `rooms.prof_id` et toutes les colonnes de `sessions` (`last_analysis_at`, `peak_lost_pct`). Rien de sensible. | Droits par colonne (`grant select (id, code, titre, created_at)`), comme pour `questions`. |
| 5 | `supabase/clario.sql:366` | `is_room_member` / `is_room_prof` restent exécutables par `anon` (droit `PUBLIC` par défaut). Sans danger : elles ne répondent que sur `auth.uid()`. | `revoke execute … from public, anon`. |
| 6 | tous les SQL | `set search_path = public` : correct. Le linter Supabase recommande `set search_path = ''` (les noms sont déjà tous préfixés par `public.`). | Passer à `''` lors d'une prochaine migration. |
| 7 | `supabase/clario.sql:13` | `generate_room_code` utilise `random()`, qui n'est pas cryptographique. | `gen_random_bytes()` (pgcrypto, déjà installé). |
| 8 | Supabase > Auth | La protection anti-spam repose aussi sur le coût de créer des comptes anonymes. | Activer le CAPTCHA (Turnstile) pour les connexions anonymes et vérifier les limites d'Auth. |
| 9 | `supabase/*.sql` | Les fichiers décrivent la base attendue ; l'audit ne peut pas lire la base réelle. | Lancer le bloc « Vérification » de `migration-audit.sql` (tables sans RLS, fonctions sans `search_path`, vues sans `security_invoker`). |
| 10 | `signals` | La table des signaux n'est jamais purgée (seules les 2 dernières minutes servent en direct). | Purge planifiée (pg_cron) des signaux de plus de N mois, si l'historique n'en a pas besoin. |

---

## B. Edge Function `analyze-questions`

### Ce qui est correct ✔
- **JWT vérifié** (`admin.auth.getUser(token)`) et **appelant = prof de la salle** (`room.prof_id === userId`) ; un étudiant reçoit 403.
- **Limite de fréquence** : `claim_analysis` (1 analyse / 20 s par séance, atomique).
- **Délai** : appel Groq coupé à 30 s (`AbortController`).
- **Clé service role** : utilisée seulement côté serveur, jamais renvoyée ; la clé Groq n'est jamais renvoyée ni journalisée.
- **Instructions cachées dans les questions** (prompt injection) : consigne système explicite,
  questions entre balises `<questions>`, et surtout **sortie validée**. L'IA ne renvoie que des numéros
  de questions, vérifiés un par un ; les titres et résumés sont tronqués et affichés comme texte.
- Questions masquées exclues de l'analyse.

### 🟠 4. Messages d'erreur trop bavards — ⏳ (redéployer la fonction)
- **Fichier** : `supabase/functions/analyze-questions/index.ts`
- **Problème** : les erreurs renvoyées au navigateur contenaient des détails internes : noms des
  secrets manquants (renvoyés **avant même** la vérification du JWT, donc à n'importe qui), messages
  bruts de Postgres, réponse brute de Groq, nom du modèle, message d'exception.
- **Correction** : le navigateur reçoit un message simple (« Erreur du serveur : réessayez dans un
  instant. », « Le service d'analyse est momentanément indisponible. »). Le détail part dans les
  journaux de la fonction (Supabase > Edge Functions > Logs). Les messages utiles au prof sont gardés :
  délai dépassé, limite Groq atteinte, pas de séance en cours, accès refusé.

### 🟡 Mineurs
| # | Fichier | Explication | Correction proposée |
|---|---|---|---|
| 11 | `index.ts:11` | CORS `Access-Control-Allow-Origin: *`. Risque faible : l'accès se fait par jeton, pas par cookie. | Limiter à `https://clario-plum.vercel.app` (et `http://localhost:5173` en dev). |
| 12 | `index.ts:181` | Une question contenant `</questions>` peut « fermer » la balise de données. La sortie validée limite fortement l'effet. | Retirer `<` et `>` du texte des questions avant l'envoi à l'IA. |
| 13 | `index.ts:228-240` | Insertion des nouveaux thèmes puis suppression des anciens en deux requêtes : si la seconde échoue, il y a des doublons. | Une fonction SQL transactionnelle `replace_themes(session_id, jsonb)`. |
| 14 | `index.ts:145-146` | 404 « Salle introuvable » ou 403 : permet de savoir si un identifiant de salle existe (identifiants UUID, impossibles à deviner). | Répondre 403 dans les deux cas. |

---

## C. Secrets

### Ce qui a été vérifié ✔
- **Code, `index.html`, `public/`, `docs/`, `scripts/`** : aucune clé Groq (`gsk_…`), aucune clé
  service role / secrète (`sb_secret_…`, JWT `service_role`), aucun mot de passe.
- **Historique Git complet** (`git log --all -p`, 38 commits) : aucune clé, aucune URL de projet
  Supabase, aucun fichier `.env` jamais suivi.
- **Front** : seules `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` sont lues. La valeur dans `.env`
  est bien une clé **publishable** (`sb_publishable_…`). La mention `sb_secret_` du bundle vient du
  code de la bibliothèque supabase-js, pas d'une clé.
- **README** : aucun secret.

### 🟠 5. `.gitignore` incomplet — ✅
- **Fichier** : `.gitignore`
- **Problème** : seul `.env` était ignoré. Un `.env.local` ou `.env.production` (noms courants avec
  Vite et Vercel) aurait été ajouté au prochain `git add .`.
- **Correction** : `.env.*` et `*.local` ignorés (un futur `.env.example` reste autorisé).

---

## D. Front-end

### Ce qui est correct ✔
- **XSS** : aucun `dangerouslySetInnerHTML` ni `innerHTML`. Questions, titres de salle, thèmes IA et
  noms affichés passent tous par JSX, qui les échappe et les affiche comme du texte.
- **Code de développement** : le `PerformanceObserver` de layout-shift (`src/layoutShiftLog.js`) et
  tous les `console.*` sont limités à `import.meta.env.DEV`.
- **Nettoyage** : chaque canal Realtime (`removeChannel`), présence (`untrack`), `setInterval`,
  écouteur d'événement et observer est nettoyé au démontage (vérifié dans les 50 fichiers de `src/`).
- **Appels Supabase** : chaque appel teste `error` et affiche un message (pas d'écran blanc sur une erreur réseau).
- **Restes** : pas de compte démo ; `useDemoSimulation` sert uniquement aux animations de la landing,
  sans compte ni base. Aucun module orphelin ; toutes les dépendances sont utilisées.

### 🟠 6. Pas d'ErrorBoundary global — ✅
- **Fichiers** : `src/main.jsx`, nouveau `src/ErrorBoundary.jsx`
- **Problème** : une erreur d'affichage inattendue dans n'importe quel composant donnait une page
  entièrement blanche.
- **Correction** : un ErrorBoundary entoure toute l'appli et affiche le logo, « Oups, un problème
  d'affichage » et un bouton « Recharger la page ». Il ne s'affiche qu'en cas de plantage :
  rien ne change autrement.

### 🟡 Mineurs
| # | Fichier | Explication | Correction proposée |
|---|---|---|---|
| 15 | `Student.jsx:341`, `StudentQuestions.jsx:61,83`, `profRooms.js`, `Prof.jsx`, `useRoomSessions.js`… | Les messages bruts de Supabase sont affichés (ex. « Erreur : new row violates row-level security policy »). | Une fonction `friendlyError(error)` comme `authErrors.js`, avec repli sur « Problème de connexion, réessaie ». |
| 16 | `StudentQuestions.jsx:180`, `ResetPassword.jsx:28,43` | Trois `setTimeout` non annulés au démontage (mise à jour ou navigation après avoir quitté la page). Sans conséquence visible. | Les ranger dans un `useRef` et les annuler dans le nettoyage. |
| 17 | `auth.jsx:13` | `getSession()` sans `.catch` : en cas d'échec, « Chargement… » reste affiché. | `.catch(() => setState({ user: null, loading: false }))`. |
| 18 | `ProfRoomHub.jsx:20` | La salle est lue par son identifiant sans filtrer `prof_id`. Un prof qui aurait rejoint la salle d'un collègue comme étudiant verrait la page prof, sans pouvoir agir (la base refuse tout). | Ajouter `.eq('prof_id', user.id)`. |
| 19 | `appLike.js` | Sélection de texte et menu contextuel bloqués sur les écrans étudiant (voulu, pour l'effet « appli ») : gênant pour copier ou pour certaines aides techniques. | Garder la sélection dans les champs et les questions. |

---

## E. Qualité

### Ce qui a été vérifié ✔
- `npm.cmd audit` : **0 vulnérabilité**.
- Dépendances : toutes utilisées (`framer-motion`, `qrcode.react`, `react-router-dom`, `@supabase/supabase-js`).
- **Routes** : `/`, `/cours`, `/s/:code`, `/prof/connexion`, `/prof/reset`, `/prof/qr`, `/prof`,
  `/prof/salles/:id`, `/prof/salles/:id/seance` ; page 404 pour le reste. Les pages prof non connecté
  redirigent vers `/prof/connexion`, avec retour à la page demandée. La redirection après connexion
  utilise l'état du routeur, pas l'adresse : pas de redirection ouverte.
- **Accessibilité** : tous les boutons d'icône ont un `aria-label` (son, ⋯, ✓, ⊘, séances). Une règle
  globale `prefers-reduced-motion` coupe animations et transitions ; framer-motion (`useReducedMotion`)
  et l'intro de la landing la respectent aussi.

### 🟡 Mineurs
| # | Fichier | Explication | Correction proposée |
|---|---|---|---|
| 20 | build | Avertissement Vite : bundle JS de 781 Ko (239 Ko gzip) > 500 Ko. | `React.lazy` pour les pages prof et la landing (un étudiant ne charge pas l'écran prof), ou `manualChunks`. |
| 21 | `public/brand/og-image.png` | 400 Ko (chargée seulement par les réseaux sociaux). | Compresser (≈ 100 Ko) ou passer en JPEG. |
| 22 | `index.html` | Google Fonts : Outfit en 6 graisses + Inter en 3. | Ne charger que les graisses utilisées. |
| 23 | `styles.css:378, 488, 1642, 1647`, transitions `box-shadow`/`background-color`, `LandingIntro.jsx` (`mask-position`) | Quelques animations ne se limitent pas à transform/opacity. Pas de recalcul de mise en page, mais un repeint. | Remplacer les halos `box-shadow` par un pseudo-élément animé en `transform`/`opacity`. |
| 24 | `Student.jsx:383`, `Prof.jsx:32` | Onglets `role="tab"` sans `aria-controls` ni navigation aux flèches (ils restent accessibles avec Tab). | Ajouter `aria-controls`/`role="tabpanel"` et les flèches ←/→. |
| 25 | — | **Contrastes** : couleurs principales vérifiées (texte gris `#9CA0A7` sur `#0B0B0C` ≈ 7,5:1), mais pas toutes les couleurs des thèmes clair et sombre. | Passe Lighthouse / axe sur chaque écran. |
| 26 | — | **Responsive** non testé dans un navigateur pendant cet audit. | Vérifier à la main : téléphone (375×667), 1024×768 et 1280×720 (écran projeté), grand écran (1920×1080). |
| 27 | `package.json` | Ni linter ni tests (le code contient des commentaires `eslint-disable`, mais ESLint n'est pas installé). | Ajouter ESLint (`eslint-plugin-react-hooks`) et un script `lint`. |

---

## F. Déploiement

### 🟠 7. Aucun en-tête de sécurité HTTP — ✅
- **Fichier** : `vercel.json`
- **Problème** : le site pouvait être affiché dans une iframe d'un autre site (clickjacking) et
  n'envoyait ni `nosniff`, ni politique de référent, ni `Permissions-Policy`.
- **Correction** : la réécriture des routes est inchangée, et ces en-têtes sont ajoutés sur toutes les pages :
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), fullscreen=(self)`.
  - `fullscreen=(self)` : le bouton « Plein écran » de l'écran prof en a besoin.
  - `vibrate` n'est **pas** une directive reconnue de `Permissions-Policy` (le navigateur l'ignorerait
    en affichant un avertissement) : la vibration étudiante n'est pas concernée et continue de fonctionner.
  - L'impression du QR s'ouvre dans un nouvel onglet, pas dans une iframe : `DENY` ne la gêne pas.
  - HSTS est déjà ajouté par Vercel.

### Ce qui est correct ✔
- `index.html` : `lang="fr"`, `title`, `description`, `og:title`/`og:description`/`og:url`,
  `og:image` en adresse absolue 1200×630, carte Twitter, favicons SVG + ICO, `apple-touch-icon`,
  `theme-color`, manifeste (`public/site.webmanifest` avec icônes 192, 512 et maskable).

### 🟡 Mineurs
| # | Fichier | Explication | Correction proposée |
|---|---|---|---|
| 28 | `vercel.json` | Une adresse inconnue renvoie le code HTTP 200 (page 404 dessinée par React) : « soft 404 » pour les moteurs de recherche. | Acceptable pour une appli monopage ; sinon lister les routes dans les réécritures. |
| 29 | `index.html` | Pas de `og:site_name`, `og:locale`, ni `<noscript>`. | Ajouter `og:site_name="Clario AI"`, `og:locale="fr_FR"` et un message `<noscript>`. |
| 30 | `README.md` | Lien de test `/prof?mode=signup` ancien (il redirige encore) ; fonctionnalités récentes absentes (séances, historique, modération, « Mes questions », anti-spam, pic de perdus) ; « Lancer en local » sans `.env.example` ni ordre des migrations SQL. | Mettre à jour : lien `/prof/connexion?mode=inscription`, liste des fonctionnalités, `.env.example`, ordre `clario.sql` → `migration-seances.sql` → `migration-moderation.sql` → `migration-mes-questions.sql` → `migration-design-prof.sql` → `migration-audit.sql`. |

Hors liste : `docs/landing-reference.html` (référence de design) est suivi dans Git, et
`docs/ecrans-prof/` et `docs/logo/` ne le sont pas. À garder ou retirer selon ce qu'on veut montrer.
