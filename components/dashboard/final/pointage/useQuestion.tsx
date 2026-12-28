'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { MapPin } from 'lucide-react'
import { Fenetre } from '../commun/Fenetre'
import { nomDeLEcran, phrase } from './lignes'

interface QuestionPosee {
  texte: string
  repondre: (oui: boolean) => void
}

/**
 * Une question à laquelle un geste attend la réponse, dans une fenêtre. Écran quitté sans répondre : c'est non.
 */
export function useQuestion({ titre, action, isPt }: { titre: string; action: string; isPt: boolean }): { demander: (texte: string) => Promise<boolean>; fenetre: ReactNode } {
  const [posee, setPosee] = useState<QuestionPosee>()
  const enAttente = useRef<QuestionPosee>(undefined)
  useEffect(() => () => enAttente.current?.repondre(false), [])
  const demander = useCallback((texte: string) => new Promise<boolean>((resoudre) => {
    // Une seule question à la fois : la précédente, sans réponse, vaut non.
    enAttente.current?.repondre(false)
    const question: QuestionPosee = { texte, repondre: resoudre }
    enAttente.current = question
    setPosee(question)
  }), [])
  const repondre = (oui: boolean) => {
    enAttente.current = undefined
    setPosee(undefined)
    posee?.repondre(oui)
  }
  return {
    demander,
    fenetre: posee && (
      <Fenetre
        icone={MapPin} couleur="p" ecran={nomDeLEcran(isPt)} titre={titre} action={action} avecAnnuler fermer={() => repondre(false)} valider={() => repondre(true)}
      >
        {posee.texte.split('\n\n').map((ligne) => <p className="dlg-p" key={ligne}>{phrase(ligne)}</p>)}
      </Fenetre>
    ),
  }
}
