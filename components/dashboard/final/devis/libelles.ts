import { estDevisBrouillon } from '@/hooks/dashboard/useDevis'
import { cleDocumentBtp } from '@/components/dashboard/documents/OutilsListeDocuments'
import { estDevisTerminal } from '@/components/dashboard/useDocumentCancel'
import type { DevisSuivi, EtatDevis } from '@/lib/btp/devis'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import type { TonStatut } from '../commun/Etiquettes'

type Mots = Readonly<{ fr: string; pt: string }>

export const ETATS: Readonly<Record<EtatDevis, Mots & { ton: TonStatut }>> = {
  brouillon: { fr: 'Brouillon', pt: 'Rascunho', ton: 'mute' },
  envoye: { fr: 'Envoyé', pt: 'Enviado', ton: 'info' },
  accepte: { fr: 'Accepté', pt: 'Aceite', ton: 'ok' },
  signe: { fr: 'Signé', pt: 'Assinado', ton: 'ok' },
  refuse: { fr: 'Refusé', pt: 'Recusado', ton: 'bad' },
  expire: { fr: 'Expiré', pt: 'Expirado', ton: 'mute' },
}

export const nomDe = (mots: Mots, isPt: boolean): string => (isPt ? mots.pt : mots.fr)

/** Nom d'un devis pour un lecteur d'écran : son numéro ; un brouillon n'en a pas, il se reconnaît à ses travaux ou à son client. */
export const nomDuDevis = ({ doc, objet, client }: DevisSuivi): string => (aNumeroDefinitif(doc) ? doc.docNumber ?? '' : objet || client)

/**
 * Ce qui distingue un devis des autres dans cette liste. Deux devis enregistrés par un ancien navigateur, sans identifiant
 * de base, peuvent porter le même numéro : la clé des listes les confondrait, et « Facturer » partirait sur le premier.
 */
export function cleDuDevis(doc: DevisDocument): string {
  const cle = cleDocumentBtp(doc)
  return cle.startsWith('id:') ? cle : [cle, doc.id || doc.savedAt].filter(Boolean).join(' ')
}

/** « 1 234 € HT », « 1 234 € s/ IVA ». */
export const horsTaxes = (montant: string, isPt: boolean): string => `${montant} ${isPt ? 's/ IVA' : 'HT'}`

/**
 * Ce que la liste fait d'un devis dont on ne veut plus. Un devis refusé ou expiré est clos : ni l'un ni l'autre. Un devis
 * que la base garde émis sous un numéro provisoire (« BR-… ») se lit comme un brouillon, mais elle refuserait de le
 * supprimer. Sans numéro, le serveur ne saurait pas lequel annuler ; sous un statut qu'il ne connaît pas, il refuserait.
 */
export function retraitPossible({ doc, etat }: DevisSuivi): 'suppression' | 'annulation' | null {
  if (estDevisTerminal(doc.status) || etat === 'refuse' || etat === 'expire') return null
  if (estDevisBrouillon(doc)) return etat === 'brouillon' ? 'suppression' : null
  return doc.docNumber ? 'annulation' : null
}
