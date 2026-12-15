// Lot 4 (refonte v3) : connexion prof et confidentialité — captures et contrôles.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/lot4.mjs [http://localhost:5173] [--quick]
// Vérifie : défilement horizontal, erreurs console, contraste (animations terminées), cartes rognées,
// cibles tactiles, animations réduites ; messages d'erreur du retour de Google ; liens de la page ;
// « 😊 + » sur la même ligne que le texte quand une question n'a aucune réaction (lot 3).
import { sleep } from './chrome.mjs'
import { createAudit, WIDTHS as ALL } from './audit.mjs'
import { R1, STUDENT, defaultState } from './fake-supabase.mjs'

// Bouton Google : charte « Sign in with Google » (clair / sombre), Roboto Medium, logo officiel
const GOOGLE = `(() => { const b = document.querySelector('.google-btn'); if (!b) return null; const s = getComputedStyle(b)
  return { text: b.textContent.trim(), bg: s.backgroundColor, border: s.borderTopColor, color: s.color, font: s.fontFamily.split(',')[0].replace(/["']/g, ''), weight: s.fontWeight,
    roboto: document.fonts.check('500 15px Roboto') && [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Roboto' && f.status === 'loaded'),
    h: Math.round(b.getBoundingClientRect().height), paths: [...b.querySelectorAll('svg path')].map((p) => p.getAttribute('fill')).join(' ') } })()`
const CHARTE = { light: ['rgb(255, 255, 255)', 'rgb(116, 119, 117)', 'rgb(31, 31, 31)'], dark: ['rgb(19, 19, 20)', 'rgb(142, 145, 143)', 'rgb(227, 227, 227)'] }
function checkGoogle(g, theme, where) {
  const [bg, border, color] = CHARTE[theme]
  check(!!g && g.text === 'Continuer avec Google' && g.bg === bg && g.border === border && g.color === color && g.font === 'Roboto' && g.weight === '500' && g.roboto && g.h >= 44 && g.paths === '#EA4335 #4285F4 #FBBC05 #34A853',
    `${where} : bouton Google officiel ${theme === 'dark' ? 'sombre' : 'clair'} (« ${g?.text} », fond ${g?.bg}, contour ${g?.border}, texte ${g?.color}, ${g?.font} ${g?.weight}${g?.roboto ? ' chargée' : ' NON chargée'}, ${g?.h} px, G 4 couleurs)`)
}
const TRIAL = { ...STUDENT, id: 'eeeeeeee-0000-4000-8000-000000000003', user_metadata: { clario_prof: true } }
const trialState = () => { const st = defaultState(); st.rooms = st.rooms.slice(0, 1).map((r) => ({ ...r, prof_id: TRIAL.id, is_trial: true, trial_expires_at: new Date(Date.now() + 2 * 3600e3).toISOString() })); return st }

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const WIDTHS = process.argv.includes('--quick') ? [1280, 390] : ALL
const OUT = 'docs/audit-ux/v3/lot4'
const a = await createAudit({ out: OUT, base: BASE })
const { open, shoot, audit, check } = a
const T = (scheme) => (scheme === 'dark' ? 'systeme-sombre' : 'clair')

// --- Pages, toutes les largeurs (toujours claires : pas de choix d'apparence sur ces pages) ------
const PAGES = [
  { name: 'connexion', path: '/prof/connexion' },
  { name: 'confidentialite', path: '/confidentialite' },
]
for (const pg of PAGES) {
  for (const scheme of ['light', 'dark']) {
    for (const width of WIDTHS) {
      if (scheme === 'dark' && width !== 1280 && width !== 390) continue
      const name = `${pg.name}-${T(scheme)}-${width}`
      const p = await open(pg.path, { width, user: null, colorScheme: scheme })
      await audit(p, name, width)
      await shoot(p, name, { width })
      if (pg.name === 'connexion' && scheme === 'light') {
        const h = await p.eval(`Math.round(document.querySelector('.google-btn span').getBoundingClientRect().height)`)
        check(h < 30, `${name} : « Continuer avec Google » sur une ligne (${h} px)`)
      }
      if (scheme === 'dark') check(await p.eval(`document.documentElement.dataset.theme === 'light'`), `${name} : page claire même si le système est en sombre`)
      await p.close()
    }
  }
  console.log('✓', pg.name)
}

// --- États : retours de Google en erreur, à 1280 et 390 -------------------------------------------
const RETURNS = [
  ['retour-google-annule', '?error=access_denied&error_description=The+user+denied+access', /Connexion Google annulée/],
  ['retour-google-desactive', '#error=server_error&error_code=provider_disabled&error_description=Unsupported+provider', /pas encore activée/],
  ['retour-google-trop', '?error=server_error&error_code=over_request_rate_limit&error_description=Rate+limit', /Trop de tentatives/],
]
for (const [scene, query, re] of RETURNS) {
  for (const width of [1280, 390]) {
    const name = `${scene}-clair-${width}`
    const p = await open('/prof/connexion' + query, { width, user: null })
    await audit(p, name, width)
    await shoot(p, name, { width, full: false })
    const text = await p.eval(`document.querySelector('.app-notice')?.textContent ?? ''`)
    check(re.test(text), `${name} : message « ${text.replace(/×$/, '').trim()} »`)
    check(!(await p.eval(`/error/.test(location.href)`)), `${name} : l'erreur est retirée de l'adresse`)
    await p.close()
  }
}

// --- Contrôles ------------------------------------------------------------------------------------
{
  // Liens de la page de connexion
  let p = await open('/prof/connexion', { width: 390, user: null })
  const links = await p.eval(`Object.fromEntries([...document.querySelectorAll('.pg a')].map((x) => [x.textContent.trim(), x.getAttribute('href')]))`)
  for (const [label, href] of [['← Accueil', '/'], ['Créer un cours sans compte', '/'], ['Je suis étudiant', '/cours'], ['Confidentialité', '/confidentialite']]) {
    check(links[label] === href, `Connexion : « ${label} » → ${links[label]}`)
  }
  await sleep(300)
  checkGoogle(await p.eval(GOOGLE), 'light', 'Connexion')
  // « Je suis étudiant » mène à la saisie du code
  await p.eval(`[...document.querySelectorAll('.pg-end a')].find((x) => /étudiant/.test(x.textContent)).click()`)
  await sleep(800); await p.settle()
  const st = await p.eval(`({ path: location.pathname, code: !!document.querySelector('.code-input') })`)
  check(st.path === '/cours' && st.code, `« Je suis étudiant » → ${st.path}, champ du code affiché`)
  await p.close()

  // Étudiant anonyme qui ouvre la connexion prof : la page reste la connexion (jamais « Mes salles »)
  p = await open('/prof/connexion', { width: 390, user: STUDENT })
  const where = await p.eval(`({ path: location.pathname, login: !!document.querySelector('.pg-login') })`)
  check(where.path === '/prof/connexion' && where.login, `Étudiant anonyme sur /prof/connexion → ${where.path} (connexion affichée)`)
  await p.close()

  // Bandeau d'essai : même bouton officiel, version sombre en thème sombre
  for (const theme of ['light', 'dark']) {
    for (const width of [1280, 390]) {
      const name = `bandeau-essai-${theme === 'dark' ? 'sombre' : 'clair'}-${width}`
      p = await open('/prof', { width, user: TRIAL, state: trialState(), storage: { 'clario-theme-prof': theme } })
      for (let i = 0; i < 40 && !(await p.eval(`!!document.querySelector('.pf-trial .google-btn')`)); i++) await sleep(200)
      await sleep(300)
      checkGoogle(await p.eval(GOOGLE), theme, name)
      await audit(p, name, width)
      await shoot(p, name, { width, full: false })
      await p.close()
    }
  }

  // Lien retour de la confidentialité
  p = await open('/confidentialite', { width: 390, user: null })
  const back = await p.eval(`document.querySelector('.pg-back')?.getAttribute('href')`)
  check(back === '/', `Confidentialité : « ← Accueil » → ${back}`)
  const txt = (await p.eval(`document.querySelector('.legal-body').innerText`)).replace(/ /g, ' ')
  for (const [label, ok] of [
    ['pause (séance, salles, essai)', /Pendant une pause, aucune question/.test(txt) && /dernière reprise/.test(txt) && /Une pause ne prolonge pas ces 3 heures/.test(txt)],
    ['nom affiché', /Nom affiché : dans « Mon compte »/.test(txt)],
    ['suppression du compte, journal des analyses excepté', /« Supprimer mon compte » efface aussitôt/.test(txt) && /sauf le journal des analyses de l’IA, gardé sans nom ni e-mail/.test(txt)],
    ['journal effacé après 90 jours (analyse + durée de conservation)', (txt.match(/90 jours/g) ?? []).length >= 2],
    ['plus de « son, volume » côté étudiant', !/préférences \(son, volume\)/.test(txt) && /choix d’apparence \(clair, sombre ou auto\)/.test(txt)],
    ['plus de Google Fonts', !/Google Fonts/.test(txt)],
    ['« Analyser avec l’IA »', /« Analyser avec l’IA »/.test(txt)],
    ['date du 15 décembre 2026', /Dernière mise à jour : 15 décembre 2026/.test(txt)],
  ]) check(ok, `Confidentialité : ${label}`)
  await p.close()

  // Animations réduites
  for (const path of ['/prof/connexion', '/confidentialite']) {
    p = await open(path, { reducedMotion: true, width: 390, user: null })
    const moving = await p.eval(`[...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.02 && s.animationIterationCount !== '0' }).map((e) => e.className.baseVal ?? e.className).slice(0, 6)`)
    check(moving.length === 0, `Animations réduites : ${path} (${moving.length ? moving.join(', ') : 'aucune animation'})`)
    await p.close()
  }

  // Ajustement du lot 3 : « 😊 + » à droite du texte tant qu'il n'y a aucune réaction
  for (const width of [390, 320, 1280]) {
    for (const theme of ['light', 'dark']) {
      const name = `etudiant-reactions-compactes-${theme === 'dark' ? 'sombre' : 'clair'}-${width}`
      p = await open('/s/ALG7Q2', { width, user: STUDENT, state: defaultState(), storage: { 'clario-theme-etudiant': theme, clario_student_rooms: JSON.stringify([{ id: R1, titre: 'Algèbre linéaire — L1', code: 'ALG7Q2' }]) } })
      for (let i = 0; i < 40 && !(await p.eval(`!!document.querySelector('.st .q-item')`)); i++) await sleep(200)
      await p.eval(`document.querySelector('.q-list')?.scrollIntoView({ block: 'start' })`); await sleep(400)
      const r = await p.eval(`[...document.querySelectorAll('.st .q-item')].map((li) => {
        const t = li.querySelector('.q-text').getBoundingClientRect(), b = li.querySelector('.react-btn')?.getBoundingClientRect()
        return { compact: li.classList.contains('is-compact'), chips: li.querySelectorAll('.chip').length,
          sameLine: b ? b.left >= t.right - 1 && b.top < t.bottom && b.bottom > t.top : null, w: b ? Math.round(b.width) : 0, h: b ? Math.round(b.height) : 0 }
      })`)
      const bare = r.filter((x) => x.chips === 0), withChips = r.filter((x) => x.chips > 0)
      check(bare.length > 0 && bare.every((x) => x.compact && x.sameLine && x.h >= 44 && x.w >= 44),
        `${name} : sans réaction, « 😊 + » à droite du texte (${bare.length} cartes, ${bare[0]?.w}×${bare[0]?.h} px)`)
      check(withChips.length > 0 && withChips.every((x) => !x.compact && x.sameLine === false),
        `${name} : avec réactions, ligne des réactions comme avant (${withChips.length} cartes)`)
      await audit(p, name, width)
      await p.shot(`${OUT}/${name}.png`)
      // Première réaction posée : la carte retrouve la ligne des réactions
      if (width === 390 && theme === 'light') {
        await a.tap(p, '.q-item.is-compact .react-btn', 700)
        await a.tap(p, '.react-opt', 1200); await p.settle()
        const first = await p.eval(`(() => { const li = document.querySelector('.st .q-item'); return { compact: li.classList.contains('is-compact'), chips: li.querySelectorAll('.chip').length } })()`)
        check(!first.compact && first.chips === 1, `${name} : après la première réaction, ligne des réactions revenue (${first.chips} réaction)`)
        await p.shot(`${OUT}/etudiant-premiere-reaction-clair-390.png`)
      }
      await p.close()
    }
  }
}

await a.close()
console.log(a.writeReport('Lot 4'))
