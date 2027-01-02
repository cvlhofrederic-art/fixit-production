import { toast } from 'sonner'
import { useDevis } from '@/hooks/dashboard/useDevis'
import { texteDe, type DevisSuivi } from '@/lib/btp/devis'
import { modifierDocuments, type Facture } from '@/lib/btp/factures'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { useLocale } from '@/lib/i18n/context'
import type { Artisan, SavedDocument } from '@/lib/types'
import { ecrireOuRien, NON_ENREGISTRE } from '../commun/stockage'
import { uneSeuleEmission } from '../commun/uneSeuleEmission'

export interface EntreeDesGestes {
  artisan: Artisan
  /** Devis et factures lisibles de la société. */
  documents: Facture[]
  changerDocuments: (maj: (documents: SavedDocument[]) => SavedDocument[]) => void
}

/** Ce que le design final fait d'un devis enregistré, depuis sa liste ou depuis l'éditeur ouvert en lecture. */
export function useGestesDeDevis({ artisan, documents, changerDocuments, ouvrirEditeur }: EntreeDesGestes & { ouvrirEditeur: (doc?: DevisDocument) => void }) {
  const langue = useLocale() === 'pt' ? 'pt' : 'fr'
  const actions = useDevis({
    artisan, savedDocuments: documents as unknown as DevisDocument[], ouvrirEditeur, orgRole: 'pro_societe', useBtpDesign: true, copieFacultative: true,
    setSavedDocuments: (maj) => changerDocuments((avant) => modifierDocuments(avant, (lus) => {
      const devis = lus as unknown as DevisDocument[]
      return (typeof maj === 'function' ? maj(devis) : maj) as unknown as Facture[]
    })),
  })
  const emettre = (devis: DevisDocument, envoyer: () => Promise<boolean>) => uneSeuleEmission({
    compte: artisan.id, parent: devis, connus: documents as unknown as DevisDocument[], langue,
    ajouter: (emis) => changerDocuments((avant) => [...avant, ...emis as unknown as SavedDocument[]]),
  }, envoyer)
  // L'écran actuel lève sans rien dire quand le navigateur n'enregistre pas : ici, rien n'est montré comme fait.
  const enregistrerIci = (ecrire: () => void) => ecrireOuRien([`fixit_documents_${artisan.id}`, `fixit_drafts_${artisan.id}`], ecrire)
  return {
    ...actions, enregistrerIci,
    emettreFactureTotale: (devis: DevisDocument, ...suite: [dateFinTravaux?: string, proposerUnAcompte?: () => void]) => (
      emettre(devis, () => actions.emettreFactureTotale(devis, ...suite))
    ),
    emettreAcompte: (devis: DevisDocument, acompte: Parameters<typeof actions.emettreAcompte>[1]) => emettre(devis, () => actions.emettreAcompte(devis, acompte)),
    // Un brouillon n'a rien à envoyer : il s'émet dans l'éditeur. Sans destinataire, un message ouvert ne prouve aucun
    // envoi : l'état et la date d'envoi ne bougent pas.
    ecrireAuClient: ({ doc, etat }: DevisSuivi) => {
      if (etat === 'brouillon') ouvrirEditeur(doc)
      else if (!texteDe(doc.clientEmail)) actions.ouvrirEmail({ ...doc, clientEmail: '' })
      // Le client a répondu : le message part, l'état ne recule pas, même écrit avec un accent par un ancien document.
      else if (etat !== 'envoye') actions.ouvrirEmail(doc)
      else if (!enregistrerIci(() => actions.envoyerEmail(doc))) toast.error(NON_ENREGISTRE[langue])
    },
  }
}

export type GestesSurUnDevis = ReturnType<typeof useGestesDeDevis>
