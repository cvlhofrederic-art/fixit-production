'use client'

import { HardHat } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from './Champ'
import { nomCourt } from './formats'
import { estManque, phraseDuManque } from './manque'
import type { Obra, ObrasLues } from './useObras'

interface ChampChantierProps extends ObrasLues {
  /** Identifiant du chantier choisi, '' sans choix. */
  valeur: string
  onChoisir: (obra: Obra | undefined) => void
  required?: boolean
  /** Aucun chantier choisi au moment d'enregistrer : bord rouge. */
  enErreur?: boolean
  /** Première ligne, quand ne rien choisir est une réponse : « Aucun ». */
  sansChoix?: string
  /** Étiquette du champ, si ce n'est pas « Chantier ». */
  libelle?: string
  /** Phrase sous le champ, quand la liste des chantiers n'a rien à signaler. */
  aide?: string
  /** Nom montré pour un chantier choisi que cette liste ne contient pas ; sans lui, l'écran dirait qu'aucun n'est choisi. */
  horsListe?: string
}

/** Choix d'un chantier de la société dans une fenêtre, par son numéro et son nom. Les chantiers annulés viennent à la fin. */
export function ChampChantier({ obras, toutesLesObras, numeros, valeur, onChoisir, required, enErreur, sansChoix, libelle, aide, horsListe }: Readonly<ChampChantierProps>) {
  const isPt = useLocale() === 'pt'
  // Sans numéro, le nom entier : deux chantiers peuvent avoir les mêmes travaux.
  const nomDe = ({ id, titre }: Obra) => (numeros.has(id) ? `${numeros.get(id)} · ${nomCourt(titre)}` : titre)
  const choix = obras.map((obra) => ({ id: obra.id, nom: nomDe(obra), annulee: obra.statut === 'Annulé' }))
    .sort((a, b) => a.nom.localeCompare(b.nom, undefined, { numeric: true }))
  const options = (annulees: boolean) => choix.filter(({ annulee }) => annulee === annulees).map(({ id, nom }) => <option key={id} value={id}>{nom}</option>)
  const annulees = options(true)
  const aucun = isPt ? 'Nenhuma obra registada' : 'Aucun chantier enregistré'
  return (
    <Champ
      genre="liste" libelle={libelle ?? (isPt ? 'Obra' : 'Chantier')} icone={HardHat} couleur="y" required={required} enErreur={enErreur} value={valeur}
      aide={(obras.length === 0 && (estManque(toutesLesObras) ? phraseDuManque(toutesLesObras, isPt) : aucun)) || aide}
      onChange={(e) => onChoisir(obras.find(({ id }) => id === e.target.value))}
    >
      <option value="">{sansChoix ?? (isPt ? 'Selecionar uma obra...' : 'Sélectionner un chantier...')}</option>
      {horsListe && valeur && !choix.some(({ id }) => id === valeur) && <option value={valeur}>{horsListe}</option>}
      {options(false)}
      {annulees.length > 0 && <optgroup label={isPt ? 'Anuladas' : 'Annulés'}>{annulees}</optgroup>}
    </Champ>
  )
}
