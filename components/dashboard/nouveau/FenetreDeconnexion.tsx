'use client'

import { useEffect, useRef, useState } from 'react'
import { LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { textesDeLaCoquille } from '@/components/dashboard/final/noms-menu'
import { garderLeFocusDans } from './garder-le-focus'

interface FenetreDeconnexionProps {
  isPt: boolean
  /** Nom du compte quitté (société ou artisan). */
  nomCompte: string
  annuler: () => void
  /** Déconnexion réelle (handleLogout du tableau de bord : alertes du téléphone annulées, session fermée). */
  confirmer: () => Promise<void> | void
  /** Design final de la société BTP : textes de sa maquette. */
  designFinal?: boolean
}

/** Confirmation de la déconnexion (nouveau design, comme la maquette) : rien ne se ferme sans ce second clic. */
export default function FenetreDeconnexion({ isPt, nomCompte, annuler, confirmer, designFinal = false }: Readonly<FenetreDeconnexionProps>) {
  const [enCours, setEnCours] = useState(false)
  // Déconnexions échouées : à chacune, « Annuler » reprend le focus (les boutons désactivés pendant l'essai l'ont perdu).
  const [echecs, setEchecs] = useState(0)
  const boutonAnnulerRef = useRef<HTMLButtonElement>(null)

  // Le focus va sur « Annuler » (la sortie sans risque) et revient où il était à la fermeture.
  useEffect(() => {
    const precedent = document.activeElement instanceof HTMLElement ? document.activeElement : null
    boutonAnnulerRef.current?.focus()
    return () => { if (precedent && document.contains(precedent)) precedent.focus() }
  }, [])

  useEffect(() => {
    if (echecs > 0) boutonAnnulerRef.current?.focus()
  }, [echecs])

  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => { if (e.key === 'Escape' && !enCours) annuler() }
    globalThis.addEventListener('keydown', surTouche)
    return () => globalThis.removeEventListener('keydown', surTouche)
  }, [annuler, enCours])

  const sortir = async () => {
    setEnCours(true)
    try {
      await confirmer()
    } catch {
      setEnCours(false)
      setEchecs(n => n + 1)
      toast.error(isPt ? 'Não foi possível terminar a sessão. Tente novamente.' : 'La déconnexion a échoué. Réessayez.')
    }
  }

  return (
    <div className="dn-modal" onMouseDown={e => { if (e.target === e.currentTarget && !enCours) annuler() }}>
      {/* tabIndex -1 : un clic dans la fenêtre hors des boutons y garde le focus, donc Tab et Échap. */}
      <div className="dn-modal-box" role="alertdialog" aria-modal="true" aria-labelledby="dn-modal-t" aria-describedby="dn-modal-d" tabIndex={-1} onKeyDown={garderLeFocusDans}>
        <span className="dn-modal-ic"><LogOut className="dn-i" aria-hidden="true" /></span>
        <h2 id="dn-modal-t">{isPt ? 'Terminar sessão?' : 'Se déconnecter ?'}</h2>
        <p id="dn-modal-d">
          {isPt ? `Vai sair da conta ${nomCompte} neste dispositivo.` : `Vous allez quitter le compte ${nomCompte} sur cet appareil.`}
        </p>
        <div className="dn-modal-a">
          <button type="button" className="dn-btn" ref={boutonAnnulerRef} onClick={annuler} disabled={enCours}>
            {isPt ? 'Cancelar' : 'Annuler'}
          </button>
          <button type="button" className="dn-btn dn-btn-red" onClick={() => void sortir()} disabled={enCours}>
            {textesDeLaCoquille(isPt, designFinal).sortir}
          </button>
        </div>
      </div>
    </div>
  )
}
