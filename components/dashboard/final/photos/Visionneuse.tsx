'use client'

import { useLocale } from '@/lib/i18n/context'
import { PhotoEnGrand } from '../commun/PhotoEnGrand'
import type { LignePhoto } from './lignes'

/** Photo de la galerie en grand, avec son chantier, sa date et sa position. */
export default function Visionneuse({ ligne, fermer }: Readonly<{ ligne: LignePhoto; fermer: () => void }>) {
  const isPt = useLocale() === 'pt'
  const { url, titre, dateEtHeure, position, rendezVous } = ligne
  const details = [rendezVous?.nom ?? (isPt ? 'Não associada' : 'Non associée'), dateEtHeure, position].filter((detail): detail is string => Boolean(detail))
  return <PhotoEnGrand url={url} titre={titre} details={details} fermer={fermer} />
}
