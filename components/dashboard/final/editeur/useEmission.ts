import { useRef } from 'react'
import { toast } from 'sonner'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import type { DocumentInitial } from '@/hooks/dashboard/devis-btp/types'
import type { Facture } from '@/lib/btp/factures'
import type { SavedDocument } from '@/lib/types'
import { documentsDuNavigateur, uneSeuleEmission } from '../commun/uneSeuleEmission'
import { depassePar } from './depasse'

/** Bulle « déjà émis » : la suivante la remplace. */
export const DEJA_EMIS = 'btp-document-deja-emis'

interface EntreeEmission {
  ed: EditeurDevisBtp
  compte: string
  ouvert: DocumentInitial | null
  /** Le document chargé dans l'éditeur a déjà son numéro : le valider à nouveau n'en prend pas d'autre. */
  dejaEmis: boolean
  documents: readonly Facture[]
  modifierDocuments: (maj: (documents: SavedDocument[]) => SavedDocument[]) => void
  isPt: boolean
  /** Le document a été émis, ou a eu sa réponse, dans un autre onglet : la liste doit le reprendre. */
  emisAilleurs: (id: string) => void
}

/** Le document sur quoi celui-ci est émis : son devis, ou la facture qu'il corrige ou complète. */
function parentDe({ docId, parentInvoiceNumber }: EditeurDevisBtp, ouvert: DocumentInitial | null): Facture {
  const { sourceDevisNumber, sourceDevisId } = (ouvert ?? {}) as { sourceDevisNumber?: string; sourceDevisId?: string }
  // Sans document d'origine, un numéro qu'aucun autre ne peut citer : le vide serait cité par toutes les factures simples.
  const parent = sourceDevisNumber
    ? { docType: 'devis', id: sourceDevisId, docNumber: sourceDevisNumber }
    : { docType: 'facture', id: docId, docNumber: parentInvoiceNumber.trim() || docId }
  return parent as unknown as Facture
}

/**
 * « Valider et enregistrer » : un seul numéro et un seul document, même à deux clics, dans deux onglets, ou si l'écran est
 * quitté avant la réponse. `noter` reçoit chaque document que l'éditeur vient d'écrire : émis, la validation a abouti.
 */
export function useEmission({ ed, compte, ouvert, dejaEmis, documents, modifierDocuments, isPt, emisAilleurs }: EntreeEmission) {
  const enCours = useRef(false)
  const emis = useRef(false)

  const ecritDansUnAutreOnglet = (): boolean => {
    const autre = depassePar(ed.docId, dejaEmis, [...documentsDuNavigateur(compte), ...documents])
    if (!autre) return false
    // Devis envoyé dont l'état a changé : l'éditeur le dit en repartant de cette version.
    if (!dejaEmis) toast.error(isPt
      ? `Este documento já foi emitido noutra janela, com o n.º ${autre.docNumber}: não foi emitido outra vez.`
      : `Ce document a déjà été émis dans une autre fenêtre, sous le n° ${autre.docNumber} : il n'a pas été émis une seconde fois.`, { id: DEJA_EMIS })
    emisAilleurs(ed.docId)
    return true
  }

  const valider = async (): Promise<boolean> => {
    if (enCours.current) return false
    enCours.current = true
    emis.current = false
    try {
      return await uneSeuleEmission<Facture>({
        compte, parent: parentDe(ed, ouvert), connus: documents, langue: isPt ? 'pt' : 'fr',
        ajouter: (nouveaux) => modifierDocuments((avant) => [...avant, ...nouveaux as unknown as SavedDocument[]]),
      }, async () => {
        if (ecritDansUnAutreOnglet()) return false
        await ed.saveAndSend()
        return emis.current
      })
    } finally {
      enCours.current = false
    }
  }
  return { valider, noter: ({ status }: { status?: string }) => { if (enCours.current && status !== 'brouillon') emis.current = true } }
}
