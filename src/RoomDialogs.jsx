import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Dialog } from './ui.jsx'
import Menu, { MenuItem, MenuSeparator } from './Menu.jsx'
import { openPrintQr } from './PrintQr.jsx'
import { deleteRoom, renameRoom } from './profRooms.js'
import { STYLES } from './reactions.js'
import { useRoomPresence } from './presence.js'
import { uncoverWhenPainted } from './coverScreen.js'

const STYLE_HINTS = { sobre: 'Des mots, sans émoji', classique: 'Émojis et compteurs', anime: 'Émojis en mouvement' }

/**
 * Menu ⋯ d'une salle (carte de « Mes salles », page de la salle) : Renommer, Imprimer le QR,
 * Supprimer (avec confirmation). onRenamed(titre), onDeleted() : après réussite.
 */
export function RoomMenu({ room, onRenamed, onDeleted, disabled = false, className = '' }) {
  const [dialog, setDialog] = useState(null) // 'rename' | 'delete' | null
  return (
    <>
      <Menu label={`Actions de la salle ${room.titre}`} className={`pv-room-menu ${className}`} buttonClassName="pv-icon-btn">
        {(close) => (
          <>
            <MenuItem close={close} onClick={() => setDialog('rename')} disabled={disabled}>Renommer</MenuItem>
            <MenuItem close={close} onClick={() => openPrintQr(room)}>Imprimer le QR</MenuItem>
            <MenuSeparator />
            <MenuItem close={close} danger onClick={() => setDialog('delete')}>Supprimer la salle</MenuItem>
          </>
        )}
      </Menu>
      <RenameDialog room={room} open={dialog === 'rename'} onClose={() => setDialog(null)} onDone={onRenamed} />
      <DeleteDialog room={room} open={dialog === 'delete'} onClose={() => setDialog(null)} onDone={onDeleted} />
    </>
  )
}

function RenameDialog({ room, open, onClose, onDone }) {
  const [value, setValue] = useState(room.titre)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setValue(room.titre); setError('') } }, [open, room.titre])

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    const { titre, error: problem } = await renameRoom(room, value)
    setBusy(false)
    if (problem) return setError(problem)
    onDone?.(titre)
    onClose()
  }

  return (
    <Dialog open={open} onClose={onClose} title="Renommer la salle" labelId={`pv-rename-${room.id}`}>
      <form onSubmit={submit}>
        <label className="pv-label" htmlFor={`pv-rename-in-${room.id}`}>Nom du cours</label>
        <input
          id={`pv-rename-in-${room.id}`}
          className="pv-input"
          dir="auto"
          maxLength={200}
          value={value}
          onChange={(e) => { setValue(e.target.value); setError('') }}
          autoFocus
        />
        {error && <p className="pv-error" role="alert">{error}</p>}
        <button type="submit" className="btn primary wide" disabled={busy || !value.trim()}>
          {busy ? 'Enregistrement…' : 'Renommer'}
        </button>
      </form>
    </Dialog>
  )
}

function DeleteDialog({ room, open, onClose, onDone }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) setError('') }, [open])

  async function confirm() {
    setBusy(true)
    const problem = await deleteRoom(room)
    setBusy(false)
    if (problem) return setError(problem)
    onClose()
    onDone?.()
  }

  return (
    <Dialog open={open} onClose={onClose} title="Supprimer la salle ?" labelId={`pv-delete-${room.id}`}>
      <p className="pv-dlg-text">
        « <bdi>{room.titre}</bdi> » : toutes ses séances, questions, réactions et thèmes seront supprimés définitivement.
        Le code <b>{room.code}</b> ne fonctionnera plus.
      </p>
      {error && <p className="pv-error" role="alert">{error}</p>}
      <div className="pv-duo">
        <button type="button" className="btn" onClick={onClose} disabled={busy} autoFocus>Garder la salle</button>
        <button type="button" className="btn stop" onClick={confirm} disabled={busy}>{busy ? 'Suppression…' : 'Supprimer'}</button>
      </div>
    </Dialog>
  )
}

/** Choix du style des réactions (fenêtre de création, « Mon compte »). */
export function StyleChoice({ name, value, onChange }) {
  return (
    <div className="pv-styles">
      {STYLES.map((s) => (
        <label key={s.key}>
          <input type="radio" name={name} value={s.key} checked={value === s.key} onChange={() => onChange(s.key)} />
          <span>{s.label}<small>{STYLE_HINTS[s.key]}</small></span>
        </label>
      ))}
    </div>
  )
}

/**
 * QR code en grand, par-dessus l'écran, avec le code et le nombre d'étudiants connectés.
 * fresh : juste après le démarrage (« Commencer le cours → » ferme seulement le QR) ;
 * sinon un clic n'importe où ou Échap le ferme.
 */
export function QrFull({ code, count = null, fresh = false, onClose, onStart }) {
  const ref = useRef(null)
  const url = `${window.location.origin}/?code=${code}`
  const close = useRef(null)
  close.current = fresh ? onStart : onClose
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close.current?.() }
    document.addEventListener('keydown', onKey)
    ref.current?.querySelector('button')?.focus({ preventScroll: true })
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  // Arrivée après « Créer ma salle » / « Démarrer » : l'écran de transition s'efface sur le QR
  useEffect(() => uncoverWhenPainted(ref.current), [])

  return (
    <div
      ref={ref}
      className={`pv-qr-full${fresh ? ' is-fresh' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="QR code de la salle"
      onClick={fresh ? undefined : onClose}
    >
      {!fresh && <button type="button" className="pv-qr-close" onClick={onClose} aria-label="Fermer">×</button>}
      <div className="pv-qr-big">
        <QRCodeSVG value={url} size={512} marginSize={2} bgColor="#ffffff" fgColor="#17251f" />
      </div>
      <div className="pv-qr-code" aria-label={`Code ${code.split('').join(' ')}`}>{code}</div>
      <p className="pv-qr-host">sur <b>{window.location.host}</b>
        {count !== null && <> · <span className="pv-qr-count">{count} étudiant{count > 1 ? 's' : ''} connecté{count > 1 ? 's' : ''}</span></>}
      </p>
      {fresh && (
        <button type="button" className="btn primary pv-qr-start" onClick={onStart}>Commencer le cours →</button>
      )}
    </div>
  )
}

/** QR en grand d'une salle hors de l'écran de séance (« Mes salles », page de la salle). */
export function RoomQr({ room, onClose }) {
  const presence = useRoomPresence(room.id)
  return <QrFull code={room.code} count={presence.available ? presence.count : null} onClose={onClose} />
}
