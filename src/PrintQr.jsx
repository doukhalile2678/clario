import { useEffect } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import ClarioLogo from './ClarioLogo.jsx'

/** Ouvre la page imprimable du QR d'une salle dans un nouvel onglet. */
export function openPrintQr(room) {
  const params = new URLSearchParams({ code: room.code, titre: room.titre })
  window.open(`/prof/qr?${params}`, '_blank', 'noopener')
}

// Page /prof/qr : titre de la salle, grand QR code (noir sur blanc) et code, prête à imprimer
export default function PrintQr() {
  const params = new URLSearchParams(window.location.search)
  const code = (params.get('code') ?? '').toUpperCase().slice(0, 12)
  const titre = (params.get('titre') ?? '').slice(0, 200)
  const joinUrl = `${window.location.origin}/?code=${encodeURIComponent(code)}`

  useEffect(() => {
    document.title = `QR code · ${titre || code}`
    const t = setTimeout(() => window.print(), 400)
    return () => clearTimeout(t)
  }, [code, titre])

  if (!code) return <main className="print-qr"><p>Code de salle manquant.</p></main>

  return (
    <main className="print-qr">
      <div className="print-qr-logo"><ClarioLogo size={26} theme="light" /></div>
      <h1>{titre}</h1>
      <p className="print-qr-hint">Scannez le QR code pour rejoindre la salle</p>
      <QRCodeSVG value={joinUrl} size={560} marginSize={2} bgColor="#FFFFFF" fgColor="#000000" />
      <p className="print-qr-or">ou entrez le code sur <b>{window.location.host}</b></p>
      <div className="print-qr-code">{code}</div>
      <button type="button" className="print-qr-btn" onClick={() => window.print()}>Imprimer</button>
    </main>
  )
}
