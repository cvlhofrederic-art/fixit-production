'use client'

import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { couperUnMotLong } from '../commun/classes'
import { Categorie, Tuile } from '../commun/Etiquettes'
import { ETIQUETTES, type Apparence } from './apparences'
import { useDicionario } from './contexte'

interface CadreDeFicheProps {
  apparence: Apparence
  /** Domaine de la situation, ou famille du matériau. */
  rangement?: string
  titre: string
  resume: ReactNode
  retour: () => void
  /** À droite de « Voltar ». */
  action?: ReactNode
  children: ReactNode
}

/** Fiche ouverte à la place des listes : retour, tuile, titre et résumé, puis son contenu. */
export function CadreDeFiche({ apparence, rangement, titre, resume, retour, action, children }: Readonly<CadreDeFicheProps>) {
  const { libelles } = useDicionario()
  return (
    <article className="card dm-f">
      <div className="dm-top">
        <button type="button" className="btn btn-sm" data-retour="" onClick={retour}><ArrowLeft className="i" aria-hidden="true" />{libelles.retour}</button>
        {action}
      </div>
      <header className="dm-cab">
        <Tuile {...apparence} grande />
        <div>
          {rangement && <Categorie teinte={ETIQUETTES[apparence.teinte]}>{rangement}</Categorie>}
          <h2 style={couperUnMotLong(titre)}>{titre}</h2>
          <p>{resume}</p>
        </div>
      </header>
      {children}
    </article>
  )
}
