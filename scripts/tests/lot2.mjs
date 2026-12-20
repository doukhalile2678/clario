// Lot 2 (refonte v3) : espace prof (Mes salles, salle, séance, pause, Mon compte) — captures et contrôles.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/lot2.mjs [http://localhost:5173] [--quick]
// Vérifie : défilement horizontal, erreurs console, contraste (texte opaque, animations terminées),
// cartes rognées, cibles tactiles, animations réduites. Supabase est simulé : aucune requête réelle.
// Attendu : le test « suppression indisponible » provoque un 404 (fonction delete-account non déployée).
import { sleep } from './chrome.mjs'
import { createAudit, WIDTHS as ALL } from './audit.mjs'
import { PROF, R1, R2, S1, STUDENT, defaultState, freshState, manyRoomsState, pausedState } from './fake-supabase.mjs'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const WIDTHS = process.argv.includes('--quick') ? [1280, 390] : ALL
const OUT = 'docs/audit-ux/v3/lot2'
const a = await createAudit({ out: OUT, base: BASE })
const { open, shoot, audit, check } = a

const T = (theme) => (theme === 'dark' ? 'sombre' : 'clair')
const prof = (theme, phase = 'cours') => ({ 'clario-theme-prof': theme, ...(phase ? { [`clario_phase_${S1}`]: phase } : {}) })
const student = (theme) => ({ 'clario-theme-etudiant': theme, clario_student_rooms: JSON.stringify([{ id: R1, titre: 'Algèbre linéaire — L1', code: 'ALG7Q2' }]) })
const SEANCE = `/prof/salles/${R1}/seance`

/** Clique le premier élément `sel` dont le texte correspond à `re`. */
async function clickText(p, sel, re, wait = 450) {
  const ok = await p.eval(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => ${re}.test(x.textContent)); if (!e) return false; e.click(); return true })()`)
  if (!ok) throw new Error(`introuvable : ${sel} ${re}`)
  await sleep(wait); await p.settle()
}

/** Attend qu'un élément soit présent (au plus 8 s). */
async function waitFor(p, sel) {
  for (let i = 0; i < 40 && !(await p.eval(`!!document.querySelector(${JSON.stringify(sel)})`)); i++) await sleep(200)
}

/** Onglet Questions (sous 1280 px, l'onglet Thèmes est ouvert quand une analyse existe). */
async function showQuestions(p) {
  if (await p.eval("!!document.querySelector('#pv-tab-q')?.offsetParent")) { await p.click('#pv-tab-q', 300); await p.settle() }
}

// --- Pages, clair et sombre, toutes les largeurs -------------------------------------------------
const PAGES = [
  { name: 'mes-salles', path: '/prof' },
  { name: 'mes-salles-9', path: '/prof', state: manyRoomsState },
  { name: 'salle-en-cours', path: `/prof/salles/${R1}` },
  { name: 'salle-sans-seance', path: `/prof/salles/${R2}` },
  { name: 'seance', path: SEANCE },
  { name: 'seance-sans-analyse', path: SEANCE, state: freshState },
  { name: 'seance-pause', path: SEANCE, state: pausedState },
  { name: 'etudiant-pause', path: '/s/ALG7Q2', state: pausedState, user: STUDENT, storage: student },
]
for (const pg of PAGES) {
  for (const theme of ['light', 'dark']) {
    for (const width of WIDTHS) {
      const name = `${pg.name}-${T(theme)}-${width}`
      const p = await open(pg.path, { width, user: pg.user ?? PROF, state: (pg.state ?? defaultState)(), storage: (pg.storage ?? prof)(theme) })
      await audit(p, name, width)
      await shoot(p, name, { width })
      await p.close()
    }
  }
  console.log('✓', pg.name)
}

// --- Fenêtres, menus et états passagers, à 1280 et 390 -------------------------------------------
const SCENES = [
  ['qr-depart', SEANCE, {}, async () => {}, { phase: null }],
  ['menu-compte', '/prof', {}, (p) => p.click('.pv-avatar')],
  ['mon-compte', '/prof', {}, async (p) => { await p.click('.pv-avatar'); await clickText(p, '.menu-item', /Mon compte/) }],
  ['suppression', '/prof', {}, async (p) => {
    await p.click('.pv-avatar'); await clickText(p, '.menu-item', /Mon compte/); await clickText(p, 'button', /Supprimer mon compte/)
  }],
  ['suppression-indisponible', '/prof', {}, async (p) => {
    await p.click('.pv-avatar'); await clickText(p, '.menu-item', /Mon compte/); await clickText(p, 'button', /Supprimer mon compte/)
    await clickText(p, '.btn.stop', /Supprimer/, 900)
  }],
  ['creer-salle', '/prof', {}, (p) => clickText(p, 'button', /Créer une salle/)],
  ['menu-salle', '/prof', {}, (p) => p.click('.pv-room-menu .pv-icon-btn')],
  ['qr-salle', '/prof', {}, (p) => p.click('button.pv-code')],
  ['actions', SEANCE, {}, (p) => p.click('.pv-actions-btn')],
  ['actions-reactions', SEANCE, {}, async (p) => { await p.click('.pv-actions-btn'); await p.click('[aria-controls="pv-am-reactions"]') }],
  ['actions-proposees', SEANCE, {}, async (p) => {
    await p.click('.pv-actions-btn'); await p.click('[aria-controls="pv-am-reactions"]'); await p.click('[aria-controls="pv-am-choices"]')
  }],
  ['actions-son', SEANCE, {}, async (p) => { await p.click('.pv-actions-btn'); await p.click('[aria-controls="pv-am-sound"]') }],
  ['actions-sujet', SEANCE, {}, async (p) => { await p.click('.pv-actions-btn'); await p.click('[aria-controls="pv-am-topic"]') }],
  ['actions-masquees', SEANCE, {}, async (p) => { await p.click('.pv-actions-btn'); await p.click('[aria-controls="pv-am-hidden"]') }],
  ['terminer', SEANCE, {}, (p) => p.click('.pv-end-btn')],
  ['quitter-seance', SEANCE, {}, (p) => p.click('.pv-back')],
  ['analyse-en-cours', SEANCE, { analyzeDelay: 15000 }, async (p) => { await p.click('.pv-analyze', 900); await p.settle() }],
  ['analyse-echec', SEANCE, { analyzeFail: true }, async (p) => { await p.click('.pv-analyze', 900); await sleep(2500); await p.settle() }],
  ['menu-question', SEANCE, {}, async (p) => { await showQuestions(p); await p.click('.wall-item .card-more') }],
  ['menu-question-clic-droit', SEANCE, {}, async (p) => { await showQuestions(p); await p.eval("document.querySelectorAll('.wall-item')[1].querySelector('.wall-text').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }))"); await sleep(400); await p.settle() }],
  ['toast-annuler', SEANCE, {}, async (p) => { await showQuestions(p); await clickText(p, '.wall-acts button', /^Répondu$/) }],
]
for (const [scene, path, extra, act, opt = {}] of SCENES) {
  for (const width of [1280, 390]) {
    for (const theme of ['light', 'dark']) {
      const name = `${scene}-${T(theme)}-${width}`
      const state = Object.assign(defaultState(), extra)
      const p = await open(path, { width, user: PROF, state, storage: prof(theme, 'phase' in opt ? opt.phase : 'cours') })
      await waitFor(p, opt.ready ?? (path === '/prof' ? '.pv-avatar' : '.pv-actions-btn'))
      try { await act(p) } catch (e) { check(false, `${name} : ${e.message}`) }
      // Réponses d'erreur voulues : delete-account non déployée (404), analyse en échec simulé (503).
      const expected = { 'suppression-indisponible': /delete-account/, 'analyse-echec': /analyze-questions/ }[scene]
      if (expected) p.errors.splice(0, p.errors.length, ...p.errors.filter((x) => !expected.test(x)))
      await audit(p, name, width)
      await shoot(p, name, { width, full: false })
      if (scene === 'suppression-indisponible') {
        const msg = await p.eval(`document.body.innerText.includes('pas encore disponible')`)
        check(msg, `${name} : message « pas encore disponible » affiché`)
      }
      if (scene === 'analyse-echec') {
        const t = await p.eval(`document.querySelector('.pv-ai-text')?.textContent ?? ''`)
        check(/indisponible|réessayez/i.test(t), `${name} : erreur à côté du bouton (« ${t.slice(0, 60)} »)`)
      }
      await p.close()
    }
  }
  console.log('✓', scene)
}

// --- Contrôles ------------------------------------------------------------------------------------
{
  // Mes salles : recherche seulement au-delà de 6 salles
  let p = await open('/prof', { user: PROF, storage: prof('light') })
  check(!(await p.eval(`!!document.querySelector('.pv-search')`)), 'Mes salles (3 salles) : pas de recherche ni de filtres')
  check(!(await p.eval(`/Rejoindre/.test(document.body.innerText)`)), 'Mes salles : pas de « Rejoindre une salle »')
  await p.close()
  p = await open('/prof', { user: PROF, state: manyRoomsState(), storage: prof('light') })
  check(await p.eval(`!!document.querySelector('.pv-search')`), 'Mes salles (9 salles) : recherche et filtres présents')
  await p.close()
  // Salle sans séance : ni « Afficher le QR » ni code cliquable
  p = await open(`/prof/salles/${R2}`, { user: PROF, storage: prof('light') })
  check(!(await p.eval(`/Afficher le QR/.test(document.body.innerText)`)), 'Salle sans séance : pas de « Afficher le QR »')
  await p.close()
  p = await open('/prof', { user: PROF, storage: prof('light') })
  const codes = await p.eval(`[...document.querySelectorAll('.pv-code')].map((e) => e.tagName + ':' + e.textContent)`)
  check(codes.filter((c) => c.startsWith('BUTTON')).length === 1, `Mes salles : seul le code de la salle ouverte est cliquable (${codes.join(', ')})`)
  await p.close()
  // Séance : onglets sous 1280, Questions par défaut sans analyse ; côte à côte à 1280
  p = await open(SEANCE, { width: 1024, user: PROF, state: freshState(), storage: prof('light') })
  const sel = await p.eval(`document.querySelector('.pv-tabs [aria-selected=true]')?.textContent ?? ''`)
  check(/Questions/.test(sel), `Séance 1024 sans analyse : onglet Questions ouvert (${sel})`)
  await p.close()
  p = await open(SEANCE, { width: 1280, user: PROF, storage: prof('light') })
  const side = await p.eval(`(() => { const q = document.querySelector('.pv-col-q')?.getBoundingClientRect(), t = document.querySelector('.pv-col-t')?.getBoundingClientRect(); return !!(q && t && q.width && t.width && t.left > q.left && Math.abs(t.top - q.top) < 40) })()`)
  check(side, 'Séance 1280 : Questions et Thèmes côte à côte')
  const names = await p.eval(`[...document.querySelectorAll('button')].map((b) => b.textContent).filter((t) => /Analy/.test(t))`)
  check(names.every((t) => /Analyser avec l.IA/.test(t)), `Bouton IA nommé « Analyser avec l’IA » (${names.join(' | ')})`)
  // Thème « À traiter en premier » entièrement visible et opaque
  const card = await p.eval(`(() => { const e = [...document.querySelectorAll('.pv-col-t *')].find((x) => /traiter en premier/i.test(x.textContent) && x.children.length === 0); if (!e) return null; const c = e.closest('.pv-theme') ?? e; const r = c.getBoundingClientRect(), z = c.closest('.pv-col-t').getBoundingClientRect(); let op = 1; for (let x = e; x; x = x.parentElement) op *= Number(getComputedStyle(x).opacity); return { inside: r.left >= z.left - 1 && r.right <= z.right + 1, op } })()`)
  check(card && card.inside && card.op === 1, `Carte « À traiter en premier » visible et opaque (${JSON.stringify(card)})`)
  await p.close()
  // Lisibilité (retours du 15 décembre) : un seul bouton visible par question, un seul titre,
  // nom et code une seule fois sur la page de la salle, pas de chiffres vides sur les cartes
  for (const w of [1280, 390]) {
    p = await open(SEANCE, { width: w, user: PROF, storage: prof('light') })
    if (w < 1280) { await p.click('#pv-tab-q', 300); await p.settle() }
    const per = await p.eval(`[...document.querySelectorAll('.wall-item')].map((li) => [...li.querySelectorAll('button')].filter((b) => b.offsetParent && !b.classList.contains('card-more')).length)`)
    check(per.length > 0 && per.every((n) => n === 1), `Séance ${w} : un seul bouton visible par question (${per.join(',')}), « Masquer » dans ⋯`)
    const titles = await p.eval(`[...document.querySelectorAll('h1,h2,h3')].filter((h) => h.offsetParent && /\\d+ questions?\\b/.test(h.textContent)).map((h) => h.textContent.trim())`)
    check(titles.length === 1, `Séance ${w} : un seul titre de questions (${titles.join(' | ')})`)
    await p.close()
    p = await open(`/prof/salles/${R1}`, { width: w, user: PROF, storage: prof('light') })
    const txt = await p.eval(`document.querySelector('main').innerText`)
    const count = (re) => (txt.match(re) ?? []).length
    check(count(/Algèbre linéaire — L1/g) === 1 && count(/ALG7Q2/g) === 1 && !/Salle professeur|Gérez votre salle/i.test(txt),
      `Salle ${w} : nom ${count(/Algèbre linéaire — L1/g)} fois, code ${count(/ALG7Q2/g)} fois, sans « Salle professeur » ni « Gérez votre salle »`)
    await p.close()
  }
  p = await open('/prof', { user: PROF, state: manyRoomsState(), storage: prof('light') })
  const empty = await p.eval(`[...document.querySelectorAll('.pv-room')].filter((c) => /Aucune séance/.test(c.innerText)).map((c) => !!c.querySelector('.pv-stats'))`)
  check(empty.length > 0 && empty.every((x) => !x), `Mes salles : ${empty.length} salles sans séance, sans bloc de chiffres`)
  await p.close()
  // Pause : bandeau, bouton IA non lime, étudiant sans formulaire
  p = await open(SEANCE, { width: 1280, user: PROF, state: pausedState(), storage: prof('light') })
  check(await p.eval(`/Séance en pause/.test(document.body.innerText)`), 'Séance en pause : bandeau affiché')
  check(!(await p.eval(`document.querySelector('.pv-analyze')?.classList.contains('primary')`)), 'Séance en pause : « Analyser avec l’IA » sans lime')
  await p.close()
  p = await open('/s/ALG7Q2', { width: 390, user: STUDENT, state: pausedState(), storage: student('light') })
  for (let t = 0; t < 20000 && !(await p.eval(`!!document.querySelector('.st-state')`)); t += 300) await sleep(300)
  check(await p.eval(`!!document.querySelector('.st-state.is-paused') && !document.querySelector('.ask-form')`), 'Étudiant en pause : message, pas de formulaire')
  await p.close()
  // Animations réduites (pages et menus ouverts)
  for (const [path, act, label] of [
    ['/prof', null, '/prof'], [`/prof/salles/${R1}`, null, 'salle'], [SEANCE, null, 'séance'],
    [SEANCE, (q) => q.click('.pv-actions-btn'), 'Actions ouvert'], [SEANCE, (q) => q.click('.pv-back'), 'Quitter la séance'],
  ]) {
    p = await open(path, { reducedMotion: true, user: PROF, storage: prof('light') })
    if (act) { await act(p); await sleep(300) }
    const moving = await p.eval(`[...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.02 && s.animationIterationCount !== '0' && !e.closest('.cl-loader') }).map((e) => e.className.baseVal ?? e.className).slice(0, 6)`)
    check(moving.length === 0, `Animations réduites : ${label} (${moving.length ? moving.join(', ') : 'aucune animation'})`)
    await p.close()
  }
}

await a.close()
console.log(a.writeReport('Lot 2'))
