// Fin automatique des séances (migration-duree-seance.sql) : bandeau « La séance se terminera à HH:MM »
// 10 min avant, bouton « Prolonger d'1 h » ; rien plus tôt, rien pour une salle d'essai.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/fin-seance.mjs [http://localhost:5173]
// Captures : docs/audit-ux/v3/fin-seance/
import { sleep } from './chrome.mjs'
import { createAudit } from './audit.mjs'
import { PROF, R1, S1, defaultState } from './fake-supabase.mjs'

const OUT = 'docs/audit-ux/v3/fin-seance'
const a = await createAudit({ out: OUT })
const { check } = a
const SEANCE = `/prof/salles/${R1}/seance`
const storage = (theme) => ({ 'clario-theme-prof': theme, [`clario_phase_${S1}`]: 'cours' })
const hhmm = (ms) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const BANNER = `document.querySelector('.pv-ending')?.textContent ?? ''`
const waitBanner = async (p) => { for (let t = 0; t < 8000 && !(await p.eval(BANNER)); t += 200) await sleep(200) }

function stateEndingIn(minutes, { trial = false } = {}) {
  const st = defaultState()
  st.sessions.find((s) => s.id === S1).auto_end_at = new Date(Date.now() + minutes * 60e3).toISOString()
  if (trial) Object.assign(st.rooms.find((r) => r.id === R1), { is_trial: true, trial_expires_at: new Date(Date.now() + 120 * 60e3).toISOString() })
  return st
}

// 1. Dans les 10 dernières minutes : bandeau, aux trois largeurs et dans les deux thèmes
for (const [width, theme] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [320, 'dark']]) {
  const st = stateEndingIn(6)
  const end = new Date(st.sessions.find((s) => s.id === S1).auto_end_at).getTime()
  const p = await a.open(SEANCE, { width, user: PROF, state: st, storage: storage(theme) })
  await waitBanner(p)
  const text = await p.eval(BANNER)
  check(text.includes(`La séance se terminera à ${hhmm(end)}`) && text.includes('Prolonger d’1 h'), `${width} ${theme} : bandeau « ${text} »`)
  const h = await p.eval(`document.querySelector('.pv-ending button')?.getBoundingClientRect().height ?? 0`)
  check(h >= 44, `${width} ${theme} : bouton de ${Math.round(h)} px de haut`)
  await a.audit(p, `bandeau-${width}-${theme}`, width)
  await a.shoot(p, `bandeau-${width}-${theme}`, { width, full: false })

  // Prolonger : une seule demande, la fin recule d'1 h, le bandeau disparaît
  if (width === 1280 && theme === 'light') {
    await a.tap(p, '.pv-ending button', 1500)
    await p.settle()
    check(p.fake && st.extended === 1, `prolonger : ${st.extended ?? 0} appel à extend_session`)
    check(!(await p.eval(BANNER)), 'prolonger : bandeau disparu (fin repoussée d’1 h)')
  }
  await p.close()
}

// 2. Plus de 10 minutes avant la fin : rien
{
  const p = await a.open(SEANCE, { width: 1280, user: PROF, state: stateEndingIn(30), storage: storage('light') })
  check(!(await p.eval(BANNER)), '30 min avant la fin : pas de bandeau')
  await p.close()
}
// 3. Salle d'essai : jamais de bandeau ni de prolongation (l'essai a sa propre fin)
{
  const p = await a.open(SEANCE, { width: 1280, user: PROF, state: stateEndingIn(6, { trial: true }), storage: storage('light') })
  check(!(await p.eval(BANNER)), 'salle d’essai : pas de bandeau')
  await p.close()
}

await a.close()
console.log(a.writeReport('Fin automatique des séances'))
