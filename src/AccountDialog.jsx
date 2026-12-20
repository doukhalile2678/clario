import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from './supabase.js'
import { Dialog } from './ui.jsx'
import { useProf } from './auth.jsx'
import { defaultStyleOf } from './profRooms.js'
import { StyleChoice } from './RoomDialogs.jsx'

const CONTACT = 'mba.clario.ai@gmail.com'
// Doit être identique à la constante de supabase/functions/delete-account
const DELETE_CONFIRM = 'SUPPRIMER-MON-COMPTE'

/** Analyses IA utilisées aujourd'hui (get_my_usage, migration-compte.sql). null : inconnu. */
function useUsage(open) {
  const [usage, setUsage] = useState(null)
  useEffect(() => {
    if (!open) return undefined
    let alive = true
    supabase.rpc('get_my_usage').then(({ data, error }) => {
      if (alive) setUsage(error || !data ? { missing: true } : data)
    })
    return () => { alive = false }
  }, [open])
  return usage
}

/** Message clair d'une erreur de l'Edge Function delete-account. */
async function deleteErrorText(error) {
  const status = error?.context?.status
  let text = ''
  try { const body = await error.context?.json(); text = body?.error ?? '' } catch { /* réponse non JSON */ }
  // 404 : la fonction n'existe pas (pas encore déployée)
  if (status === 404) {
    return `La suppression du compte n’est pas encore disponible. Écrivez-nous à ${CONTACT} : nous la faisons pour vous.`
  }
  // Aucune réponse lisible (réseau coupé, requête bloquée) : ce n'est pas « indisponible »
  if (!status) return 'Connexion impossible : rien n’a été supprimé. Vérifiez votre réseau et réessayez.'
  return text || 'Erreur du serveur : rien n’a été supprimé, réessayez dans un instant.'
}

/**
 * « Mon compte » (compte Google seulement) : nom affiché, analyses du jour, style des nouvelles
 * salles, liens, et la suppression du compte avec une confirmation explicite.
 */
export default function AccountDialog({ open, onClose }) {
  const { displayName, email, meta } = useProf()
  const navigate = useNavigate()
  const usage = useUsage(open)
  const [name, setName] = useState('')
  const [style, setStyle] = useState('classique')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null) // { type: 'ok' | 'error', text }
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  // Valeurs du compte à chaque ouverture
  useEffect(() => {
    if (!open) return
    setName(displayName)
    setStyle(defaultStyleOf(meta))
    setMessage(null)
    setConfirmDelete(false)
    setDeleteError('')
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e) {
    e.preventDefault()
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40)
    setSaving(true)
    setMessage(null)
    const { error } = await supabase.auth.updateUser({ data: { display_name: clean || null, default_reaction_style: style } })
    setSaving(false)
    setMessage(error ? { type: 'error', text: `Non enregistré : ${error.message}` } : { type: 'ok', text: 'Enregistré.' })
  }

  async function remove() {
    setDeleting(true)
    setDeleteError('')
    const { error } = await supabase.functions.invoke('delete-account', { body: { confirm: DELETE_CONFIRM } })
    if (error) {
      setDeleting(false)
      setDeleteError(await deleteErrorText(error))
      return
    }
    // Compte supprimé : la session de cet appareil n'a plus de sens
    await supabase.auth.signOut({ scope: 'local' })
    onClose()
    navigate('/', { replace: true })
  }

  const usageText = usage == null ? '…' : usage.missing ? '—' : `${usage.used} sur ${usage.limit}`

  return (
    <Dialog open={open} onClose={onClose} title="Mon compte" labelId="pv-account-title" className="pv-account-dlg">
      <form onSubmit={save}>
        <label className="pv-label" htmlFor="pv-acc-name">Nom affiché</label>
        <input
          id="pv-acc-name"
          className="pv-input"
          maxLength={40}
          autoComplete="name"
          dir="auto"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="pv-acc-line">
          <span>Compte Google<small>{email}</small></span>
        </div>
        <div className="pv-acc-line">
          <span>Analyses IA aujourd’hui<small>Le compteur repart à zéro chaque jour</small></span>
          <b>{usageText}</b>
        </div>
        <fieldset className="pv-fieldset">
          <legend className="pv-label">Style des réactions de mes nouvelles salles</legend>
          <StyleChoice name="pv-def-style" value={style} onChange={setStyle} />
        </fieldset>
        <button type="submit" className="btn primary wide pv-acc-save" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
        <p className={`pv-acc-msg${message?.type === 'error' ? ' is-error' : ''}`} role={message?.type === 'error' ? 'alert' : 'status'}>
          {message?.text ?? ''}
        </p>
        <div className="pv-acc-links">
          <a href={`mailto:${CONTACT}`}>Nous écrire</a>
          <Link to="/confidentialite" onClick={onClose}>Confidentialité</Link>
          <button type="button" className="is-danger" onClick={() => setConfirmDelete(true)} aria-expanded={confirmDelete}>
            Supprimer mon compte
          </button>
        </div>
        {confirmDelete && (
          <div className="pv-acc-del" role="group" aria-labelledby="pv-del-title">
            <p>
              <b id="pv-del-title">Supprimer définitivement votre compte ?</b>
              Vos salles, leurs séances, leurs questions et leurs thèmes seront effacés, et les codes de vos salles ne marcheront plus. Cette action ne peut pas être annulée.
            </p>
            <div className="pv-duo">
              <button type="button" className="btn" onClick={() => { setConfirmDelete(false); setDeleteError('') }} disabled={deleting} autoFocus>Garder mon compte</button>
              <button type="button" className="btn stop" onClick={remove} disabled={deleting}>
                {deleting ? 'Suppression…' : 'Supprimer'}
              </button>
            </div>
            {deleteError && <p className="pv-acc-del-error" role="alert" ref={(el) => { const box = el?.closest('.dlg'); if (box) box.scrollTop = box.scrollHeight }}>{deleteError}</p>}
          </div>
        )}
      </form>
    </Dialog>
  )
}
