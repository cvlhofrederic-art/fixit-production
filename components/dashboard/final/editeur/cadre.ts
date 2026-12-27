// Ce que la page de l'éditeur donne à ses deux colonnes : sections à gauche (sections/), cartes à droite (cote/).
import { createContext, useContext } from 'react'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import type { Facture } from '@/lib/btp/factures'
import type { Artisan, SavedDocument } from '@/lib/types'
import type { DroitsDuCompte } from '../commun/droits'

/** Sections de la colonne de gauche, dans l'ordre de la page. */
export type CleDeSection =
  | 'type' | 'objet' | 'entreprise' | 'assurance' | 'client' | 'document' | 'lignes' | 'phases' | 'paiement' | 'garanties'
  | 'notes' | 'joints' | 'dechets'

/** Vrai : complète. Faux : à compléter. Nul : facultative. */
export type EtatDeSection = boolean | null

export interface Cadre {
  /** Saisie, calculs, brouillon automatique, numéro et PDF, partagés avec le formulaire actuel. */
  ed: EditeurDevisBtp
  artisan: Artisan
  /** Une section ne montre d'un autre écran (chantiers, clients, factures) que ce que ce compte peut y lire. */
  droits: DroitsDuCompte
  /** Devis et factures de la société : clients récents, facture d'origine d'un avoir. */
  documents: readonly SavedDocument[]
  /** Le document ouvert, tel que sa liste le connaît ; nul pour un document neuf. */
  doc: Facture | null
  /** Document émis ou compte sans droit d'écriture : tout se lit, rien ne se remplit. */
  lecture: boolean
  etats: Readonly<Record<CleDeSection, EtatDeSection>>
  /** Une section repliable est dépliée ; toujours vrai pour les autres. */
  ouverte: (cle: CleDeSection) => boolean
  basculer: (cle: CleDeSection) => void
  /** Montre la section, la déplie, et place le clavier sur son premier champ vide. */
  allerA: (cle: CleDeSection) => void
}

export const CadreDeLEditeur = createContext<Cadre | null>(null)

/** L'éditeur ouvert, pour une section ou une carte. */
export function useCadre(): Cadre {
  const cadre = useContext(CadreDeLEditeur)
  if (!cadre) throw new Error("Section affichée hors de l'éditeur")
  return cadre
}

/** Texte d'un champ vide : son exemple en saisie, « non renseigné » en lecture. */
export function inviteDuChamp(lecture: boolean, isPt: boolean, exemple?: string): string | undefined {
  if (!lecture) return exemple
  return isPt ? 'por indicar' : 'non renseigné'
}
