import { toast } from 'sonner'
import { useFactures, type EntreeFactures } from '@/hooks/dashboard/useFactures'
import { estReglee, modifierDocuments, type Facture } from '@/lib/btp/factures'
import type { PersistedDocument } from '@/lib/documents/liste-factures'
import { useLocale } from '@/lib/i18n/context'
import type { SavedDocument } from '@/lib/types'
import { ecrireOuRien, NON_ENREGISTRE } from '../commun/stockage'
import { uneSeuleEmission } from '../commun/uneSeuleEmission'
import type { EntreeDesGestes } from '../devis/useGestesDeDevis'

/** Ce que le design final fait d'une facture enregistrée, depuis sa liste ou depuis l'éditeur ouvert en lecture. */
export function useGestesDeFacture({ artisan, documents, changerDocuments, ouvrirEditeur }: EntreeDesGestes & { ouvrirEditeur: EntreeFactures['openFactureForm'] }) {
  const langue = useLocale() === 'pt' ? 'pt' : 'fr'
  const actions = useFactures({
    artisan, savedDocuments: documents, openFactureForm: ouvrirEditeur, orgRole: 'pro_societe', useBtpDesign: true,
    setSavedDocuments: (maj) => changerDocuments((avant) => modifierDocuments(avant, (lus) => (typeof maj === 'function' ? maj(lus) : maj) as Facture[])),
  })
  // L'écran actuel lève sans rien dire quand le navigateur n'enregistre pas : ici, rien n'est montré comme fait.
  const enregistrerIci = (ecrire: () => void) => ecrireOuRien([`fixit_documents_${artisan.id}`, `fixit_drafts_${artisan.id}`], ecrire)
  const noterLEnvoi = (noter: () => void) => {
    if (!enregistrerIci(noter)) toast.error(NON_ENREGISTRE[langue])
  }
  return {
    ...actions, enregistrerIci, noterLEnvoi,
    emettreAcompte: (facture: PersistedDocument, acompte: Parameters<typeof actions.emettreAcompte>[1]) => uneSeuleEmission({
      compte: artisan.id, parent: facture as Facture, connus: documents, langue,
      ajouter: (emis) => changerDocuments((avant) => [...avant, ...emis as unknown as SavedDocument[]]),
    }, () => actions.emettreAcompte(facture, acompte)),
    // Sans destinataire, un message ouvert ne prouve aucun envoi : l'état et la date d'envoi ne bougent pas.
    ecrireAuClient: (doc: Facture) => {
      if (!doc.clientEmail?.trim()) actions.ouvrirEmail({ ...doc, clientEmail: '' })
      // Un ancien document s'écrit « payé » : le message part, l'état ne recule pas.
      else if (estReglee(doc)) actions.ouvrirEmail(doc)
      else noterLEnvoi(() => actions.envoyerEmail(doc))
    },
  }
}

export type GestesSurUneFacture = ReturnType<typeof useGestesDeFacture>
