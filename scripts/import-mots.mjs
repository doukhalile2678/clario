// =====================================================================
//  Import de la liste des mots (docs/moderation/mots.csv) → SQL à coller dans Supabase
//
//  Usage : node scripts/import-mots.mjs [chemin/vers/mots.csv]
//  Écrit supabase/import-mots.sql : à coller dans Supabase > SQL Editor > Run.
//  (La clé du projet côté appli ne peut pas écrire dans ces tables : c'est voulu.)
//
//  Sans doublon : un mot déjà en base n'est pas recopié (seul son mode est mis à jour).
//  Relançable autant de fois que voulu. Ne supprime jamais un mot déjà en base.
// =====================================================================
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const src = resolve(process.argv[2] ?? resolve(root, 'docs/moderation/mots.csv'))
const out = resolve(root, 'supabase/import-mots.sql')

const MODES = new Set(['mot', 'partout', 'autorise'])
const LANGUES = new Set(['fr', 'en', 'ar', 'hassaniya', 'latin'])

/** Une ligne CSV : virgules, champs éventuellement entre guillemets ("a, b" ; "" = guillemet). */
function parseLine(line) {
  const cells = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { cells.push(cur); cur = '' }
    else cur += ch
  }
  cells.push(cur)
  return cells.map((s) => s.trim())
}

// Comparaison grossière pour repérer les doublons dans le fichier (la base fait la vraie normalisation)
const key = (s) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ')
const sql = (s) => `'${s.replace(/'/g, "''")}'`

const lines = readFileSync(src, 'utf8').replace(/^﻿/, '').split(/\r?\n/)
const banned = new Map() // key(mot)|langue → { mot, mode, langue }
const allowed = new Map() // key(mot) → mot
const problems = []

lines.forEach((raw, i) => {
  const n = i + 1
  const line = raw.trim()
  if (!line || line.startsWith('#')) return
  const [mot = '', modeRaw = '', langueRaw = ''] = parseLine(line)
  if (n === 1 || (mot === 'mot' && modeRaw === 'mode')) return // en-tête
  const mode = modeRaw.toLowerCase().replace('autorisé', 'autorise')
  const langue = langueRaw.toLowerCase()
  if (!mot) return problems.push(`ligne ${n} : mot vide`)
  if (!MODES.has(mode)) return problems.push(`ligne ${n} : mode « ${modeRaw} » inconnu (mot, partout ou autorise)`)
  if (mode === 'autorise') {
    if (!allowed.has(key(mot))) allowed.set(key(mot), mot)
    return
  }
  if (!LANGUES.has(langue)) return problems.push(`ligne ${n} : langue « ${langueRaw} » inconnue (fr, en, ar, hassaniya)`)
  const k = `${key(mot)}|${langue}`
  const prev = banned.get(k)
  if (prev && prev.mode !== mode) problems.push(`ligne ${n} : « ${mot} » est déjà dans la liste en mode ${prev.mode}`)
  if (!prev) banned.set(k, { mot, mode, langue })
})

for (const { mot } of banned.values()) {
  if (allowed.has(key(mot))) problems.push(`« ${mot} » est à la fois bloqué et autorisé`)
}

if (problems.length) {
  console.error(`\n  ✖ ${problems.length} problème(s) dans ${src} :`)
  for (const p of problems) console.error(`    - ${p}`)
  console.error('  Rien n\'a été écrit.\n')
  process.exit(1)
}

const rows = [...banned.values()]
const parts = [
  '-- Généré par scripts/import-mots.mjs depuis docs/moderation/mots.csv : ne pas modifier à la main.',
  '-- À coller dans Supabase > SQL Editor > Run (après migration-insultes-3.sql). Relançable.',
  '',
  'insert into public.banned_words (mot, mode, langue) values',
  rows.map((r) => `  (${sql(r.mot)}, ${sql(r.mode)}, ${sql(r.langue)})`).join(',\n'),
  'on conflict (mot, langue) do update set mode = excluded.mode;',
  '',
]
if (allowed.size) {
  parts.push(
    'insert into public.allowed_words (mot) values',
    [...allowed.values()].map((m) => `  (${sql(m)})`).join(',\n'),
    'on conflict (mot) do nothing;',
    '',
  )
}
parts.push(
  '-- Résultat : nombre de mots par langue et par mode, puis nombre d\'exceptions',
  'select langue, mode, count(*) as mots from public.banned_words group by 1, 2',
  'union all',
  "select 'autorises', '', count(*) from public.allowed_words",
  'order by 1, 2;',
  '',
)
writeFileSync(out, parts.join('\n'))

const byLang = {}
for (const r of rows) byLang[r.langue] = (byLang[r.langue] ?? 0) + 1
console.log(`\n  ✔ ${rows.length} mots bloqués (${Object.entries(byLang).map(([l, c]) => `${l} ${c}`).join(', ')}), ${allowed.size} exceptions`)
console.log(`  ✔ Écrit : ${out}`)
console.log('  ➜ À coller dans Supabase > SQL Editor > Run.\n')
