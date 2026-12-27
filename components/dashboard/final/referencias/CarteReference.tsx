'use client'

import type { MouseEvent } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { COUPER } from '../commun/classes'
import { useImageDePhoto } from '../commun/useImageDePhoto'
import { ajouteEn, horsTaxe, type LigneReference } from './lignes'

interface CarteReferenceProps {
  ligne: LigneReference
  agrandir: (ligne: LigneReference) => void
  /** Absent pour un compte qui ne peut pas modifier les références. */
  retirer?: (ligne: LigneReference, croix: HTMLElement) => void
}

/** Une référence de la grille : sa photo, sa catégorie, pour qui et pour quel montant. */
export default function CarteReference({ ligne, agrandir, retirer }: Readonly<CarteReferenceProps>) {
  const isPt = useLocale() === 'pt'
  const { id, url, titre, nomCategorie, teinte, maitreOuvrage, montant, ajout } = ligne
  const image = useImageDePhoto(url, '')
  const surLeRetrait = (e: MouseEvent<HTMLButtonElement>) => retirer?.(ligne, e.currentTarget)
  return (
    <figure className="rf-c">
      <button
        type="button" className={`rf-img ph-img ${image.cadre}`} aria-label={`${isPt ? 'Ampliar' : 'Agrandir'} ${titre}`}
        title={ajout ? ajouteEn(ajout, isPt) : undefined} onClick={() => agrandir(ligne)}
      >
        {image.contenu}
      </button>
      {retirer && id && (
        // Dans la feuille, la croix n'apparaît qu'au survol : une tablette avec souris, ou un œil distrait, ne la trouverait pas.
        <button
          type="button" className="rf-x" style={{ opacity: 1 }} aria-label={`${isPt ? 'Retirar' : 'Retirer'} ${titre}`}
          title={isPt ? 'Retirar a referência' : 'Retirer la référence'} onClick={surLeRetrait}
        >
          ✕
        </button>
      )}
      <figcaption style={COUPER}>
        <b>{titre}</b>
        <span className={`rf-cat tom tom-${teinte}`}>{nomCategorie}</span>
        <small>
          <span>{maitreOuvrage ?? (isPt ? 'Dono de obra não indicado' : "Maître d'ouvrage non indiqué")}</span>
          {montant && <> · <b>{horsTaxe(montant, isPt)}</b></>}
        </small>
      </figcaption>
    </figure>
  )
}
