import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from './supabase.js'
import Logo from './Logo.jsx'
import { authErrorMessage, MIN_PASSWORD } from './authErrors.js'
import usePageTitle from './pageTitle.js'

// Page /prof/reset : ouverte depuis le lien de l'email « Mot de passe oublié ? »
export default function ResetPassword() {
  const navigate = useNavigate()
  usePageTitle('Nouveau mot de passe')
  const [status, setStatus] = useState('checking') // checking | ready | invalid | done
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const valid = (session) => session && !session.user.is_anonymous
    // supabase-js lit le lien (#access_token… ou ?code=…) et ouvre une session de récupération
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (valid(session)) setStatus('ready')
    })
    const linkError = /error_description|error_code/.test(window.location.hash + window.location.search)
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (valid(session)) return setStatus('ready')
      if (linkError) return setStatus('invalid')
      setTimeout(() => setStatus((s) => (s === 'checking' ? 'invalid' : s)), 2000)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (password.length < MIN_PASSWORD) return setError(`Le mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.`)
    if (password !== confirm) return setError('Les deux mots de passe ne sont pas identiques.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(authErrorMessage(error))
    setStatus('done')
    setTimeout(() => navigate('/prof', { replace: true }), 1500)
  }

  return (
    <main className="page">
      <Logo size="lg" />
      <p className="page-kicker">Nouveau mot de passe</p>

      {status === 'checking' && <p className="info">Vérification du lien…</p>}

      {status === 'invalid' && (
        <div className="card">
          <p className="error">Ce lien a expiré ou n'est plus valide.</p>
          <p className="info">Retourne sur la page de connexion et clique de nouveau sur « Mot de passe oublié ? ».</p>
          <Link className="discreet" to="/prof/connexion">← Retour à la connexion</Link>
        </div>
      )}

      {status === 'ready' && (
        <form className="card" onSubmit={submit}>
          <label>
            Nouveau mot de passe
            <input type="password" required minLength={MIN_PASSWORD} autoComplete="new-password"
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label>
            Confirmer le mot de passe
            <input type="password" required minLength={MIN_PASSWORD} autoComplete="new-password"
              value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          <p className="field-hint">{MIN_PASSWORD} caractères minimum.</p>
          {error && <p className="error">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer le mot de passe'}</button>
        </form>
      )}

      {status === 'done' && <p className="info">Mot de passe modifié ✔ Redirection vers ton espace prof…</p>}
    </main>
  )
}
