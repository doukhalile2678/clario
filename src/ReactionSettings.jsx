import { useState } from 'react'
import {
  LABELS, MAX_CHOICES, REACTIONS, SCREENS, STYLES, reactionText, settingsOfStyle, sortChoices, styleOf,
} from './reactions.js'

/** Boutons à choix unique (un clic = appliqué). */
function Segmented({ label, options, value, onPick, disabled, describe = false }) {
  return (
    <div className="rx-group" role="radiogroup" aria-label={label}>
      <span className="rx-group-label">{label}</span>
      <div className={`rx-seg${describe ? ' rx-seg-described' : ''}`}>
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={value === o.key}
            className={`rx-opt${value === o.key ? ' is-on' : ''}`}
            onClick={() => { if (value !== o.key) onPick(o.key) }}
            disabled={disabled}
            title={o.hint}
          >
            <span className="rx-opt-label">{o.label}</span>
            {describe && o.hint && <span className="rx-opt-hint">{o.hint}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Aperçu de la barre de réactions de l'étudiant. */
export function ReactionPreview({ settings }) {
  return (
    <div className={`rx-preview${settings.labels === 'mot' ? ' is-words' : ''}`} aria-label="Aperçu côté étudiant">
      {settings.choices.map((id) => (
        <span key={id} className="rx-preview-item">{reactionText(id, settings.labels)}</span>
      ))}
    </div>
  )
}

/**
 * Réglage complet : style, réactions proposées (1 à 5), emojis ou mots, écran projeté.
 * Chaque clic est enregistré tout de suite (onSave renvoie un message d'erreur ou null).
 */
export function ReactionEditor({ settings, onSave, disabled = false, compact = false }) {
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const style = styleOf(settings)

  async function apply(next) {
    setError('')
    setSaved(false)
    const problem = await onSave(next)
    if (problem) setError(problem)
    else setSaved(true)
  }

  function toggle(id) {
    const on = settings.choices.includes(id)
    if (on && settings.choices.length <= 1) return
    if (!on && settings.choices.length >= MAX_CHOICES) return
    const choices = sortChoices(on ? settings.choices.filter((x) => x !== id) : [...settings.choices, id])
    apply({ ...settings, choices })
  }

  const full = settings.choices.length >= MAX_CHOICES
  return (
    <div className={`rx-editor${compact ? ' is-compact' : ''}`}>
      <Segmented
        label="Style"
        options={STYLES}
        value={style}
        onPick={(key) => apply(settingsOfStyle(key))}
        disabled={disabled}
        describe={!compact}
      />
      {!style && <p className="rx-custom-note">Personnalisé</p>}

      <div className="rx-group">
        <span className="rx-group-label">
          Réactions proposées aux étudiants <span className="rx-count">{settings.choices.length} / {MAX_CHOICES}</span>
        </span>
        <div className="rx-choices">
          {REACTIONS.map((r) => {
            const on = settings.choices.includes(r.id)
            const locked = disabled || (on && settings.choices.length <= 1) || (!on && full)
            return (
              <button
                key={r.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                className={`rx-choice${on ? ' is-on' : ''}`}
                onClick={() => toggle(r.id)}
                disabled={locked}
                title={!on && full ? `${MAX_CHOICES} réactions au plus` : on && settings.choices.length <= 1 ? 'Au moins une réaction' : undefined}
              >
                <span className="rx-choice-emoji" aria-hidden="true">{r.id}</span>
                <span className="rx-choice-word">{r.mot}</span>
              </button>
            )
          })}
        </div>
      </div>

      <Segmented
        label="Côté étudiant, afficher"
        options={LABELS}
        value={settings.labels}
        onPick={(labels) => apply({ ...settings, labels })}
        disabled={disabled}
      />
      <Segmented
        label="Sur l’écran projeté, les réactions sont"
        options={SCREENS}
        value={settings.screen}
        onPick={(screen) => apply({ ...settings, screen })}
        disabled={disabled}
        describe={!compact}
      />

      <div className="rx-group">
        <span className="rx-group-label">Aperçu côté étudiant</span>
        <ReactionPreview settings={settings} />
      </div>
      <p className="rx-status" role="status" aria-live="polite">
        {error ? <span className="pf-error">{error}</span> : saved ? 'Enregistré : les téléphones sont mis à jour.' : ''}
      </p>
    </div>
  )
}

/**
 * Panneau rapide de la séance : les 3 styles et les 3 affichages en un clic, sans
 * confirmation ; « Personnaliser… » ouvre l'éditeur complet par-dessus l'écran.
 */
export function ReactionQuickPanel({ settings, onSave, onCustomize, onError }) {
  const style = styleOf(settings)
  async function apply(next) {
    const problem = await onSave(next)
    if (problem) onError?.(problem)
  }
  return (
    <div className="rx-quick">
      <Segmented label="Style" options={STYLES} value={style} onPick={(key) => apply(settingsOfStyle(key))} />
      {!style && <p className="rx-custom-note">Personnalisé</p>}
      <Segmented label="Écran projeté" options={SCREENS} value={settings.screen} onPick={(screen) => apply({ ...settings, screen })} />
      <button type="button" className="rx-customize" onClick={onCustomize}>Personnaliser les réactions…</button>
    </div>
  )
}
