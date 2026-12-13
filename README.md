# Clario AI

**L'assistant IA qui dit au prof ce que la salle n'a pas compris.**

👉 https://clario-plum.vercel.app

## Le problème
Dans un amphi de 200, personne n'ose lever la main pour dire qu'il est perdu. Le prof découvre trop tard ce qui n'est pas passé.

## La solution
Le prof ouvre une salle et projette un QR code. Les étudiants la rejoignent sans compte et, **de façon anonyme** :
- appuient sur « Je suis perdu 😵 » : une jauge en anneau montre en direct la part de la salle qui décroche ;
- posent leurs questions et réagissent avec 👍 🤯 🔥 💡 : un mur classe les questions par priorité ;
- en un clic, **l'IA regroupe les questions par thème** et indique quoi réexpliquer en premier.

## Tester
1. Ouvrir https://clario-plum.vercel.app
2. « Créer une salle maintenant, sans compte » (essai), ou « Continuer avec Google »
3. Créer une salle (en essai, l'enregistrer ensuite avec Google pour la garder)
4. Scanner le QR code avec un téléphone pour rejoindre la salle comme étudiant

## Fonctionnalités Supabase utilisées
- **Auth** : connexion anonyme pour les étudiants et pour le prof en essai, Google pour le prof (liaison d'identité : l'essai garde ses salles).
- **Realtime** : signaux, questions, réactions et thèmes arrivent en direct sur l'écran projeté.
- **Row Level Security** et **droits par colonne** : chaque salle est cloisonnée, l'auteur d'une question n'est lisible par personne.
- **Postgres** : vue `active_signals`, fonctions `join_room`, `get_room_reactions`, `set_reaction`.
- **Edge Function** `analyze-questions` : appelle Groq (API compatible OpenAI) pour regrouper les questions par thème.

## Stack
Vite + React · supabase-js · qrcode.react · Supabase (Postgres, Auth, Realtime, Edge Functions) · Groq · Vercel

## Lancer en local
```
npm.cmd install
npm.cmd run dev
```
Le schéma de la base est dans `supabase/clario.sql`, la fonction IA dans `supabase/functions/analyze-questions/index.ts`.
