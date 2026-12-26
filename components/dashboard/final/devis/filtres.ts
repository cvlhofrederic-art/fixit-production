import { estGagne, type DevisSuivi } from '@/lib/btp/devis'
import type { FiltreStatutDevis } from '@/lib/documents/liste-devis'
import type { Filtre } from '../commun/BarreOutils'

/** Une règle par filtre, dans l'ordre de la rangée. Un devis expiré n'est ni un brouillon ni un refus : « Tous » et « Aucun brouillon » le gardent. */
const REGLES: ReadonlyArray<readonly [id: FiltreStatutDevis, fr: string, pt: string, garde: (devis: DevisSuivi) => boolean]> = [
  ['tous', 'Tous', 'Todos', () => true],
  ['horsBrouillons', 'Aucun brouillon', 'Sem rascunhos', ({ etat }) => etat !== 'brouillon'],
  ['brouillons', 'Brouillons', 'Rascunhos', ({ etat }) => etat === 'brouillon'],
  ['envoyes', 'Envoyés', 'Enviados', ({ etat }) => etat === 'envoye'],
  ['acceptes', 'Acceptés', 'Aceites', (devis) => estGagne(devis)],
  ['refuses', 'Refusés', 'Recusados', ({ etat }) => etat === 'refuse'],
]

/** Devis gardés par le filtre, et ce que chaque filtre montrerait. */
export function filtrer(devis: readonly DevisSuivi[], filtre: FiltreStatutDevis, isPt: boolean) {
  const garde = REGLES.find(([id]) => id === filtre)?.[3] ?? (() => true)
  return {
    devis: devis.filter((un) => garde(un)),
    choix: REGLES.map(([id, fr, pt, retient]): Filtre<FiltreStatutDevis> => ({ id, libelle: isPt ? pt : fr, nombre: devis.filter((un) => retient(un)).length })),
  }
}
