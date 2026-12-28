'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { rendreLeFocus } from './focus'

interface ConfirmationProps {
  question: string
  /** Bouton rouge : « Supprimer ». */
  action: string
  /** Le geste ; la question reste s'il échoue. */
  confirmer: () => Promise<unknown>
  annuler: () => void
  /** `mt-c` : dans la carte d'un écran, les boutons s'écartent de la question. */
  classe?: 'mt-c'
}

/** Question posée sur place, dans une fenêtre déjà ouverte ou dans une liste, avant de supprimer une de ses lignes. */
export function Confirmation({ question, action, confirmer, annuler, classe }: Readonly<ConfirmationProps>) {
  const isPt = useLocale() === 'pt'
  const id = useId()
  const bouton = useRef<HTMLButtonElement>(null)
  const [enCours, setEnCours] = useState(false)
  useLayoutEffect(() => {
    const depart = document.activeElement
    bouton.current?.focus()
    return () => rendreLeFocus(depart)
  }, [])

  const valider = async () => {
    if (enCours) return
    setEnCours(true)
    try {
      await confirmer()
    } finally {
      setEnCours(false)
    }
  }
  return (
    <div
      role="presentation"
      // Échap referme la question, pas la fenêtre.
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        if (!enCours) annuler()
      }}
    >
      <div className={classe} role="alertdialog" aria-labelledby={id}>
        <p className="cap" id={id}>{question}</p>
        <div className="gps-l">
          <button type="button" className="btn btn-sm del" aria-disabled={enCours} onClick={() => { void valider() }} ref={bouton}>{action}</button>
          <button type="button" className="btn btn-sm" disabled={enCours} onClick={annuler}>{isPt ? 'Cancelar' : 'Annuler'}</button>
        </div>
      </div>
    </div>
  )
}
