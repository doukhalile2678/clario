import { Component } from 'react'
import ClarioLogo from './ClarioLogo.jsx'

/**
 * Filet de sécurité global : une erreur d'affichage inattendue montre un message
 * et un bouton pour recharger, au lieu d'un écran blanc.
 */
export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) console.error('[Clario] erreur d’affichage :', error, info?.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="page not-found" role="alert">
        <ClarioLogo size={28} />
        <h1 className="rooms-title">Oups, un problème d’affichage</h1>
        <p className="info">Recharge la page pour continuer. Tes données ne sont pas perdues.</p>
        <button type="button" onClick={() => window.location.reload()}>
          Recharger la page
        </button>
      </main>
    )
  }
}
