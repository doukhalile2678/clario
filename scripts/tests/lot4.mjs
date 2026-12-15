// Lot 4 (refonte v3) : connexion prof et confidentialité — captures et contrôles.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/lot4.mjs [http://localhost:5173] [--quick]
// Vérifie : défilement horizontal, erreurs console, contraste (animations terminées), cartes rognées,
// cibles tactiles, animations réduites ; messages d'erreur du retour de Google ; liens de la page ;
// « 😊 + » sur la même ligne que le texte quand une question n'a aucune réaction (lot 3).
import { sleep } from './chrome.mjs'
import { createAudit, WIDTHS as ALL } from './audit.mjs'
import { R1, STUDENT, defaultState } from './fake-supabase.mjs'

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
  const g = await p.eval(`(() => { const b = document.querySelector('.google-btn'); const s = getComputedStyle(b); return { text: b.textContent.trim(), bg: s.backgroundColor, h: Math.round(b.getBoundingClientRect().height), logo: !!b.querySelector('svg') } })()`)
  check(g.text === 'Continuer avec Google' && g.bg === 'rgb(201, 243, 106)' && g.h >= 56 && g.logo, `Bouton « ${g.text} » vert citron (${g.bg}), ${g.h} px, logo Google gardé`)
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

  // Lien retour de la confidentialité
  p = await open('/confidentialite', { width: 390, user: null })
  const back = await p.eval(`document.querySelector('.pg-back')?.getAttribute('href')`)
  check(back === '/', `Confidentialité : « ← Accueil » → ${back}`)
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
