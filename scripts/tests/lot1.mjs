// Lot 1 (refonte v3) : captures clair/sombre à toutes les largeurs + vérifications.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/lot1.mjs [http://localhost:5173] [--quick]
// Vérifie : défilement horizontal, erreurs console, contraste du texte, cartes rognées, cibles tactiles,
// thème posé avant le premier rendu (pas d'éclair), choix Clair/Sombre/Auto gardé, animations réduites.
// Supabase est simulé (scripts/tests/fake-supabase.mjs) : aucune requête vers le vrai serveur.
import { sleep } from './chrome.mjs'
import { createAudit, WIDTHS as ALL } from './audit.mjs'
import { PROF, R1, S1, STUDENT } from './fake-supabase.mjs'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const WIDTHS = process.argv.includes('--quick') ? [1280, 390] : ALL
const OUT = 'docs/audit-ux/v3/lot1'
const a = await createAudit({ out: OUT, base: BASE })
const { open, shoot, audit, check } = a

const profTheme = (theme) => ({ 'clario-theme-prof': theme, [`clario_phase_${S1}`]: 'cours' })
const studentTheme = (theme) => ({ 'clario-theme-etudiant': theme, clario_student_rooms: JSON.stringify([{ id: R1, titre: 'Algèbre linéaire — L1', code: 'ALG7Q2' }]) })

const PAGES = [
  { name: 'landing', path: '/', themes: ['light'] },
  { name: 'connexion', path: '/prof/connexion', themes: ['light'] },
  { name: 'confidentialite', path: '/confidentialite', themes: ['light'] },
  { name: 'qr-imprimable', path: `/prof/qr?code=ALG7Q2&titre=${encodeURIComponent('Algèbre linéaire — L1')}`, themes: ['light'] },
  { name: 'mes-salles', path: '/prof', user: PROF, storage: profTheme, themes: ['light', 'dark'] },
  { name: 'salle', path: `/prof/salles/${R1}`, user: PROF, storage: profTheme, themes: ['light', 'dark'] },
  { name: 'seance', path: `/prof/salles/${R1}/seance`, user: PROF, storage: profTheme, themes: ['light', 'dark'] },
  { name: 'etudiant-salle', path: '/s/ALG7Q2', user: STUDENT, storage: studentTheme, themes: ['light', 'dark'] },
  { name: 'etudiant-cours', path: '/cours', user: STUDENT, storage: studentTheme, themes: ['light', 'dark'] },
]

for (const pg of PAGES) {
  for (const theme of pg.themes) {
    for (const width of WIDTHS) {
      const name = `${pg.name}-${theme === 'dark' ? 'sombre' : 'clair'}-${width}`
      const p = await open(pg.path, { width, user: pg.user, storage: pg.storage?.(theme) ?? {} })
      await audit(p, name, width)
      await shoot(p, name, { width })
      await p.close()
    }
  }
  console.log('✓', pg.name)
}

// Séance au moment du QR projeté (phase « accueil »)
for (const width of [1440, 390]) {
  for (const theme of ['light', 'dark']) {
    const name = `seance-qr-${theme === 'dark' ? 'sombre' : 'clair'}-${width}`
    const p = await open(`/prof/salles/${R1}/seance`, { width, user: PROF, storage: { 'clario-theme-prof': theme } })
    await audit(p, name, width); await shoot(p, name, { width, full: false }); await p.close()
  }
}
// Menus ouverts (prof : Apparence dans le menu du compte ; étudiant : bouton thème)
for (const width of [1280, 390]) {
  for (const theme of ['light', 'dark']) {
    const t = theme === 'dark' ? 'sombre' : 'clair'
    let p = await open('/prof', { width, user: PROF, storage: profTheme(theme) })
    await p.click('.menu-button', 300); await audit(p, `menu-prof-${t}-${width}`, width); await shoot(p, `menu-prof-${t}-${width}`, { width, full: false }); await p.close()
    p = await open('/s/ALG7Q2', { width, user: STUDENT, storage: studentTheme(theme) })
    await p.click('.menu-button', 300); await audit(p, `menu-etudiant-${t}-${width}`, width); await shoot(p, `menu-etudiant-${t}-${width}`, { width, full: false }); await p.close()
  }
}
// Écran de chargement (HTML seul, avant le JavaScript)
{
  const p = await a.browser.page({ width: 390, height: 844, mobile: true })
  await p.send('Emulation.setScriptExecutionDisabled', { value: true })
  await p.goto(BASE + '/prof', 800)
  await p.shot(`${OUT}/chargement-390.png`); await p.close()
}

// --- Thème ------------------------------------------------------------------------------------
{
  let p = await open('/prof', { user: PROF, storage: profTheme('dark') })
  let first = await p.eval('window.__first')
  check(first?.theme === 'dark' && first?.boot, `Prof sombre posé avant React (thème au 1er rendu : ${first?.theme}, --bg ${first?.bg})`)
  await p.close()
  p = await open('/s/ALG7Q2', { user: STUDENT, storage: studentTheme('dark') })
  first = await p.eval('window.__first')
  check(first?.theme === 'dark', `Étudiant sombre posé avant React (${first?.theme})`)
  await p.close()
  p = await open('/prof', { user: PROF, storage: profTheme('auto'), colorScheme: 'dark' })
  first = await p.eval('window.__first')
  check(first?.theme === 'dark', `Auto + système sombre → sombre dès le 1er rendu (${first?.theme})`)
  await p.close()
  p = await open('/', { storage: profTheme('dark') })
  check(await p.eval('document.documentElement.dataset.theme') === 'light', 'Accueil reste clair avec un prof en sombre')
  await p.close()
  p = await open('/prof', { user: PROF, storage: profTheme('light') })
  await p.click('.menu-button', 400)
  await p.eval(`[...document.querySelectorAll('.look button')].find((b) => /sombre/i.test(b.textContent)).click()`)
  await sleep(300)
  const afterClick = await p.eval('[document.documentElement.dataset.theme, localStorage.getItem("clario-theme-prof"), document.querySelector(\'meta[name="theme-color"]\').content]')
  await p.goto(BASE + '/prof', 1500)
  const afterReload = await p.eval('window.__first?.theme')
  await p.goto(BASE + '/s/ALG7Q2', 1500)
  const studentSide = await p.eval('document.documentElement.dataset.theme')
  check(afterClick[0] === 'dark' && afterClick[1] === 'dark' && afterReload === 'dark',
    `Menu prof → Sombre : ${afterClick.join(', ')} ; après rechargement : ${afterReload}`)
  check(studentSide === 'light', `Côté étudiant non touché par le choix du prof (${studentSide})`)
  await p.close()
  for (const path of ['/', `/prof/salles/${R1}/seance`]) {
    p = await open(path, { reducedMotion: true, user: path === '/' ? null : PROF, storage: profTheme('light') })
    const moving = await p.eval(`[...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.02 && s.animationIterationCount !== '0' }).map((e) => e.className.baseVal ?? e.className).slice(0, 6)`)
    check(moving.length === 0, `Animations réduites sur ${path} (${moving.length ? moving.join(', ') : 'aucune animation'})`)
    await p.close()
  }
}

await a.close()
console.log(a.writeReport('Lot 1'))
