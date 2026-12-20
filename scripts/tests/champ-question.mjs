// Champ de question de l'étudiant : grandit de 1 à 5 lignes puis défile, Entrée envoie,
// « Envoyer » aligné en bas, compteur près de la limite, visible clavier ouvert, clair et sombre.
//   npm.cmd run dev, puis : node scripts/tests/champ-question.mjs [http://localhost:5173]
// Supabase est simulé : aucune requête réelle.
import { sleep } from './chrome.mjs'
import { createAudit } from './audit.mjs'
import { R1, STUDENT, defaultState } from './fake-supabase.mjs'

const OUT = 'docs/audit-ux/v3/champ-question'
const a = await createAudit({ out: OUT })
const { open, audit, check, tap } = a
const storage = (theme) => ({ 'clario-theme-etudiant': theme, clario_student_rooms: JSON.stringify([{ id: R1, titre: 'Algèbre linéaire — L1', code: 'ALG7Q2' }]) })

const LONG = 'Je ne comprends pas pourquoi une matrice symétrique réelle est toujours diagonalisable dans une base orthonormée, alors que d’autres matrices ne le sont pas'
const MEDIUM = 'Pourquoi une matrice symétrique réelle est toujours diagonalisable, alors que d’autres matrices ne le sont pas ?'
const field = (p) => p.eval(`(() => {
  const t = document.querySelector('.ask-form textarea'), b = document.querySelector('.ask-form button')
  const r = t.getBoundingClientRect(), rb = b.getBoundingClientRect(), s = getComputedStyle(t)
  const c = document.querySelector('.ask-count')
  return { h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), btnBottom: Math.round(rb.bottom), btnH: Math.round(rb.height),
    lines: Math.round((t.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)) / parseFloat(s.lineHeight)),
    scrolls: t.scrollHeight > t.clientHeight + 1, overflowY: s.overflowY, len: t.value.length, value: t.value,
    count: c ? c.textContent.trim() : null, countMax: !!c?.classList.contains('is-max'), vh: innerHeight }
})()`)
async function ready(p) {
  for (let t = 0; t < 60000 && !(await p.eval(`!!document.querySelector('.ask-form textarea')`)); t += 300) await sleep(300)
  await p.settle()
}
async function setText(p, text) {
  await p.eval(`(() => { const t = document.querySelector('.ask-form textarea'); t.focus(); t.select() })()`)
  await p.send('Input.insertText', { text }); await sleep(350)
}

for (const theme of ['light', 'dark']) {
  const T = theme === 'dark' ? 'sombre' : 'clair'
  for (const [w, h] of [[320, 568], [390, 844]]) {
    const name = `${T}-${w}`
    const p = await open('/s/ALG7Q2', { width: w, height: h, user: STUDENT, storage: storage(theme), state: defaultState() })
    await ready(p)
    const f0 = await field(p)
    check(f0.h === 52 && f0.lines === 1, `[${name}] vide : 1 ligne, ${f0.h} px`)

    // Clavier ouvert (≈ 45 % de la hauteur) : champ en vue, « Je suis perdu » réduit
    await p.eval(`document.querySelector('.ask-form textarea').focus()`); await sleep(300)
    await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: Math.round(h * 0.45), deviceScaleFactor: 1, mobile: true })
    await sleep(600)

    // Longue question : le champ grandit, rien ne déborde, « Envoyer » aligné en bas
    await setText(p, w <= 320 ? 'Pourquoi une matrice symétrique réelle est toujours diagonalisable ?' : MEDIUM)
    const f1 = await field(p)
    const lost = await p.eval(`({ h: Math.round(document.querySelector('.st-lost').getBoundingClientRect().height), typing: document.querySelector('.st').classList.contains('is-typing') })`)
    check(f1.lines >= 2 && f1.lines <= 5 && !f1.scrolls, `[${name}] longue question (${f1.len} car.) : ${f1.lines} lignes, tout le texte visible sans défiler (${f1.h} px)`)
    check(Math.abs(f1.bottom - f1.btnBottom) <= 1 && f1.btnH === 52, `[${name}] « Envoyer » aligné en bas du champ (${f1.bottom} / ${f1.btnBottom})`)
    check(f1.top >= 0 && f1.bottom <= f1.vh, `[${name}] clavier ouvert : champ en vue (${f1.top}–${f1.bottom} / ${f1.vh})`)
    check(lost.typing && lost.h === 64, `[${name}] clavier ouvert : « Je suis perdu » réduit à ${lost.h} px`)
    await p.shot(`${OUT}/${name}-longue-question.png`)

    // Au-delà de 5 lignes : hauteur plafonnée, le champ défile ; compteur près de la limite
    await setText(p, `${LONG} ${LONG} ${LONG}`.slice(0, 430))
    const f2 = await field(p)
    check(f2.lines === 5 && f2.scrolls && f2.overflowY === 'auto', `[${name}] ${f2.len} car. : plafonné à 5 lignes (${f2.h} px), puis défile`)
    check(f2.count === '430 / 500' && !f2.countMax, `[${name}] compteur près de la limite : « ${f2.count} »`)
    check(f2.top >= 0 && f2.bottom <= f2.vh, `[${name}] 5 lignes, clavier ouvert : champ en vue (${f2.top}–${f2.bottom} / ${f2.vh})`)
    await p.shot(`${OUT}/${name}-cinq-lignes.png`)
    await setText(p, 'x'.repeat(520))
    const f3 = await field(p)
    check(f3.len === 500 && f3.count === '500 / 500' && f3.countMax, `[${name}] limite gardée : ${f3.len} car., « ${f3.count} » en rouge`)
    await setText(p, 'Question courte ?')
    const f4 = await field(p)
    check(f4.count === null && f4.lines === 1, `[${name}] texte court : pas de compteur, revient à 1 ligne`)

    // Retour à la ligne collé → espace ; Entrée envoie la question
    await setText(p, 'Première partie\nseconde partie ?')
    const f5 = await field(p)
    check(f5.value === 'Première partie seconde partie ?', `[${name}] retour à la ligne collé → espace (« ${f5.value} »)`)
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await sleep(1500)
    const sent = await p.eval(`({ value: document.querySelector('.ask-form textarea').value, listed: [...document.querySelectorAll('.q-item')].some((q) => q.innerText.includes('Première partie seconde partie ?')) })`)
    check(sent.value === '' && sent.listed, `[${name}] Entrée envoie : champ vidé, question dans la liste`)

    // Contraste, débordement, cibles (champ vide puis rempli, clavier fermé)
    await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true })
    await setText(p, LONG); await sleep(400)
    await audit(p, name, w, { contrast: true })
    await p.close()
  }
}

// Ordinateur : mêmes règles
{
  const p = await open('/s/ALG7Q2', { width: 1280, user: STUDENT, storage: storage('light'), state: defaultState() })
  await ready(p)
  await setText(p, `${LONG} ${LONG}`)
  const f = await field(p)
  check(f.lines >= 2 && f.lines <= 5 && Math.abs(f.bottom - f.btnBottom) <= 1, `[clair-1280] ${f.lines} lignes, « Envoyer » aligné en bas`)
  await p.shot(`${OUT}/clair-1280.png`)
  await audit(p, 'clair-1280', 1280)
  await p.close()
}

await a.close()
const report = a.writeReport('Champ de question')
console.log(report)
process.exit(/✗/.test(report) || /\((?!0\))\d+( écrans)?\)/.test(report.split('## Requêtes')[0].split('## Contrôles')[1] ?? '') ? 1 : 0)
