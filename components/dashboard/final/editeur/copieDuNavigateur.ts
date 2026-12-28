import { dedupeDocsByIdentity, optionsFusionPourRole } from '@/lib/devis-utils'
import type { SavedDocument } from '@/lib/types'

const lire = (cle: string): SavedDocument[] => JSON.parse(localStorage.getItem(cle) || '[]') as SavedDocument[]

/** Documents de la page, avec ce que l'éditeur vient d'enregistrer dans ce navigateur : même fusion que les listes. */
export function avecLaCopie(avant: SavedDocument[], compte: string): SavedDocument[] {
  return dedupeDocsByIdentity(avant, [...lire(`fixit_documents_${compte}`), ...lire(`fixit_drafts_${compte}`)], optionsFusionPourRole('pro_societe'))
}
