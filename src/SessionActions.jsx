import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CHOICES, useThemeChoice } from './theme.js'
import {
  MAX_CHOICES, REACTIONS, SCREENS, STYLES, settingsOfStyle, sortChoices, styleOf,
} from './reactions.js'

const I = {
  react: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" />,
  sound: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />,
  topic: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
  hidden: <path d="M4 4l16 16M10 5.2A9 9 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-2.6 3.7M6.5 7a13 13 0 0 0-4 5c1 2.5 4.5 7 9.5 7a9.5 9.5 0 0 0 4.5-1.2" />,
  look: <><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" className="pv-fill" /></>,
  full: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  pause: <path d="M9 6v12M15 6v12" />,
  play: <path d="M8 5l11 7-11 7z" />,
  stop: <><circle cx="12" cy="12" r="9" /><path d="M9 9h6v6H9z" /></>,
}
const Svg = ({ d, className = '' }) => <svg className={className} viewBox="0 0 24 24" aria-hidden="true">{d}</svg>
const Chev = () => <svg className="pv-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
const Tick = () => <svg className="pv-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>

const STYLE_HINTS = { sobre: 'Des mots, sans émoji', classique: 'Émojis et compteurs', anime: 'Réactions en mouvement' }
const SCREEN_HINTS = { animees: 'Émojis qui flottent à l’écran', discretes: 'Compteurs près des questions', masquees: 'Uniquement le classement' }
const LOOK_HINTS = { light: 'Par défaut', dark: 'Pour une salle peu éclairée', auto: 'Suit votre appareil' }
const LOOK_LABELS = { light: 'Clair', dark: 'Sombre', auto: 'Automatique' }

/** Choix avec coche (une valeur parmi plusieurs, ou un interrupteur). */
function Pick({ on, label, hint, onClick, disabled }) {
  return (
    <button type="button" className={`pv-am-row${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick} disabled={disabled}>
      <span>{label}{hint && <small>{hint}</small>}</span>
      <Tick />
    </button>
  )
}

/**
 * Élément qui ouvre un sous-menu : à droite sur ordinateur (à gauche s'il manque de place),
 * dans le même panneau sur téléphone.
 */
function Sub({ id, open, onToggle, icon, label, value, danger = false, children }) {
  const panel = useRef(null)
  const [left, setLeft] = useState(false)
  useLayoutEffect(() => {
    if (!open) { setLeft(false); return }
    const el = panel.current
    if (!el || getComputedStyle(el).position !== 'absolute') return
    const r = el.getBoundingClientRect()
    if (r.right > window.innerWidth - 8) setLeft(true)
  }, [open])
  return (
    <div className={`pv-am-item${open ? ' open' : ''}`}>
      <button
        type="button"
        className={`pv-am-row${danger ? ' pv-am-danger' : ''}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
      >
        {icon && <Svg d={icon} />}
        <span>{label}</span>
        {value != null && <span className="pv-am-val">{value}</span>}
        <Chev />
      </button>
      {open && <div id={id} ref={panel} className={`pv-am pv-am-sub${left ? ' to-left' : ''}`}>{children}</div>}
    </div>
  )
}

/**
 * « Actions de séance » : Réactions, Son, Sujet du jour, Questions masquées (et messages retirés
 * par la modération), Apparence, Plein écran, Pause ou Reprise, Terminer (confirmation dans le menu).
 * open / sub : état du menu, tenu par l'écran de séance (le sujet du jour s'ouvre aussi depuis l'en-tête).
 */
export default function SessionActions({
  state, setState,
  reactionSettings, onSaveReactions, onCustomizeReactions, onError,
  soundOn, volume, onToggleSound, onVolume, onTestSound,
  subject, onSaveSubject,
  hiddenQuestions, moderated, onUnhide,
  onFullscreen, paused, onPause, onResume, onEnd, ending,
}) {
  const root = useRef(null)
  const { open, sub, sub2 } = state
  const close = () => setState({ open: false, sub: null, sub2: null })
  const toggleSub = (key) => setState((s) => ({ ...s, sub: s.sub === key ? null : key, sub2: null }))
  const toggleSub2 = (key) => setState((s) => ({ ...s, sub2: s.sub2 === key ? null : key }))
  const [look, setLook] = useThemeChoice('prof')

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!root.current?.contains(e.target)) close() }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      close()
      root.current?.querySelector('.pv-actions-btn')?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  async function apply(next) {
    const problem = await onSaveReactions(next)
    if (problem) onError?.(`Réactions non modifiées : ${problem}`)
  }
  function toggleChoice(id) {
    const on = reactionSettings.choices.includes(id)
    if (on && reactionSettings.choices.length <= 1) return
    if (!on && reactionSettings.choices.length >= MAX_CHOICES) return
    apply({ ...reactionSettings, choices: sortChoices(on ? reactionSettings.choices.filter((x) => x !== id) : [...reactionSettings.choices, id]) })
  }

  const style = styleOf(reactionSettings)
  const styleLabel = STYLES.find((s) => s.key === style)?.label ?? 'Personnalisé'
  const screenLabel = SCREENS.find((s) => s.key === reactionSettings.screen)?.label ?? ''

  return (
    <div className={`pv-actions${open ? ' is-open' : ''}`} ref={root}>
      <button
        type="button"
        className="btn pv-actions-btn"
        aria-expanded={open}
        aria-controls="pv-actions-menu"
        onClick={() => (open ? close() : setState({ open: true, sub: null, sub2: null }))}
      >
        <span>Actions<span className="pv-lg"> de séance</span></span>
        <svg className="pv-down" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="pv-am pv-am-root" id="pv-actions-menu" role="group" aria-label="Actions de séance">
          <div className="pv-sheet-head">
            <b>Actions de séance</b>
            <button type="button" onClick={close} aria-label="Fermer">×</button>
          </div>

          {onSaveReactions && (
            <Sub id="pv-am-reactions" open={sub === 'reactions'} onToggle={() => toggleSub('reactions')} icon={I.react} label="Réactions" value={styleLabel}>
              <p className="pv-am-label">Style des réactions</p>
              {STYLES.map((s) => (
                <Pick key={s.key} on={style === s.key} label={s.label} hint={STYLE_HINTS[s.key]} onClick={() => style !== s.key && apply(settingsOfStyle(s.key))} />
              ))}
              <div className="pv-am-sep" />
              <Sub id="pv-am-choices" open={sub2 === 'choices'} onToggle={() => toggleSub2('choices')} label="Réactions proposées" value={`${reactionSettings.choices.length} / ${MAX_CHOICES}`}>
                <p className="pv-am-label">Ce que l’étudiant peut envoyer</p>
                {REACTIONS.map((r) => {
                  const on = reactionSettings.choices.includes(r.id)
                  const locked = (on && reactionSettings.choices.length <= 1) || (!on && reactionSettings.choices.length >= MAX_CHOICES)
                  return <Pick key={r.id} on={on} label={<><span className="pv-emoji" aria-hidden="true">{r.id}</span>{r.mot}</>} onClick={() => toggleChoice(r.id)} disabled={locked} />
                })}
              </Sub>
              <Sub id="pv-am-screen" open={sub2 === 'screen'} onToggle={() => toggleSub2('screen')} label="Sur l’écran projeté" value={screenLabel}>
                {SCREENS.map((s) => (
                  <Pick key={s.key} on={reactionSettings.screen === s.key} label={s.label} hint={SCREEN_HINTS[s.key]}
                    onClick={() => reactionSettings.screen !== s.key && apply({ ...reactionSettings, screen: s.key })} />
                ))}
              </Sub>
              <button type="button" className="pv-am-row" onClick={() => { close(); onCustomizeReactions() }}>
                <span>Personnaliser…<small>Émojis ou mots, aperçu côté étudiant</small></span>
              </button>
            </Sub>
          )}

          <Sub id="pv-am-sound" open={sub === 'sound'} onToggle={() => toggleSub('sound')} icon={I.sound} label="Son" value={soundOn ? `${Math.round(volume * 100)} %` : 'Coupé'}>
            <Pick on={soundOn} label="Son de la salle" hint={soundOn ? 'Activé' : 'Coupé'} onClick={onToggleSound} />
            <div className="pv-am-pad">
              <label className="pv-label" htmlFor="pv-volume">Volume · {Math.round(volume * 100)} %</label>
              <input
                id="pv-volume"
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={volume}
                disabled={!soundOn}
                onChange={(e) => onVolume(Number(e.target.value), false)}
                onPointerUp={() => onVolume(volume, true)}
                onKeyUp={() => onVolume(volume, true)}
              />
            </div>
            <button type="button" className="pv-am-row" onClick={onTestSound}><span>Tester le son</span></button>
          </Sub>

          <Sub id="pv-am-topic" open={sub === 'topic'} onToggle={() => toggleSub('topic')} icon={I.topic} label="Sujet du jour">
            <SubjectForm subject={subject} onSave={onSaveSubject} onDone={close} />
          </Sub>

          <Sub id="pv-am-hidden" open={sub === 'hidden'} onToggle={() => toggleSub('hidden')} icon={I.hidden} label="Questions masquées" value={hiddenQuestions.length}>
            {hiddenQuestions.length === 0
              ? <p className="pv-am-note">Aucune question masquée.</p>
              : (
                <ul className="pv-am-list">
                  {hiddenQuestions.map((q) => (
                    <li key={q.id} className="pv-am-q">
                      <span dir="auto">{q.texte}</span>
                      <button type="button" className="btn" onClick={() => onUnhide(q)}>Réafficher</button>
                    </li>
                  ))}
                </ul>
              )}
            <p className="pv-am-note">
              {moderated > 0
                ? `${moderated} message${moderated > 1 ? 's' : ''} retiré${moderated > 1 ? 's' : ''} par la modération (jamais affichés).`
                : 'Aucun message retiré par la modération.'}
            </p>
          </Sub>

          <Sub id="pv-am-look" open={sub === 'look'} onToggle={() => toggleSub('look')} icon={I.look} label="Apparence" value={LOOK_LABELS[look]}>
            {CHOICES.map((c) => (
              <Pick key={c.value} on={look === c.value} label={LOOK_LABELS[c.value]} hint={LOOK_HINTS[c.value]} onClick={() => setLook(c.value)} />
            ))}
          </Sub>

          <button type="button" className="pv-am-row pv-am-full" onClick={() => { close(); onFullscreen() }}>
            <Svg d={I.full} /><span>Plein écran</span>
          </button>

          <div className="pv-am-sep" />
          {paused ? (
            <button type="button" className="pv-am-row" onClick={() => { close(); onResume() }}>
              <Svg d={I.play} /><span>Reprendre la séance</span>
            </button>
          ) : (
            <button type="button" className="pv-am-row" onClick={() => { close(); onPause() }}>
              <Svg d={I.pause} /><span>Mettre en pause</span>
            </button>
          )}
          <div className="pv-am-sep" />

          <Sub id="pv-am-end" open={sub === 'end'} onToggle={() => toggleSub('end')} icon={I.stop} label="Terminer la séance" danger>
            <div className="pv-am-pad">
              <b>Terminer la séance ?</b>
              <p>Les étudiants ne pourront plus envoyer de questions ni réagir. Tout reste dans l’historique de la salle.</p>
              <div className="pv-duo">
                <button type="button" className="btn" onClick={() => toggleSub('end')} disabled={ending}>Continuer</button>
                <button type="button" className="btn stop" onClick={onEnd} disabled={ending}>{ending ? 'Fin…' : 'Terminer'}</button>
              </div>
            </div>
          </Sub>
        </div>
      )}
    </div>
  )
}

// ---------- Sujet du jour (facultatif, 120 caractères au plus, vérifié par le serveur) ----------
function SubjectForm({ subject, onSave, onDone }) {
  const [draft, setDraft] = useState(subject ?? '')
  const [saving, setSaving] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    const ok = await onSave(draft)
    setSaving(false)
    if (ok) onDone()
  }

  return (
    <form className="pv-am-pad" onSubmit={submit}>
      <label className="pv-label" htmlFor="pv-am-topic-in">Sujet du jour</label>
      <input
        id="pv-am-topic-in"
        className="pv-input"
        type="text"
        dir="auto"
        maxLength={120}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Ex. : Récursivité et pile d’appels"
        disabled={saving}
        autoFocus
      />
      <p className="pv-am-note">Visible par les étudiants. Aide l’IA à repérer le hors sujet.</p>
      <button type="submit" className="btn wide" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>
  )
}
