import { estBrouillon, type Facture } from '@/lib/btp/factures'
import { etatDuDevis } from '@/lib/btp/devis'
import { estAnnule } from '@/lib/documents/liste-effective'
import type { DevisDocument } from '@/lib/documents/liste-devis'

/** Ce qu'une copie du navigateur ou une ligne de la liste dit d'un document. */
interface DocumentLu { id?: string; status?: string; docNumber?: string; docType?: string }

/** Un devis envoyé se corrige tant que le client n'a pas répondu et qu'il n'est pas annulé. */
const encoreEnvoye = (doc: DocumentLu): boolean => !estAnnule(doc) && etatDuDevis(doc as unknown as DevisDocument) === 'envoye'

/**
 * Version du document ouvert, écrite ailleurs (autre onglet, validation quittée avant sa réponse), qui interdit d'écrire
 * celle-ci : le brouillon a été émis, ou le devis envoyé qu'on corrige a eu sa réponse. Nulle si rien ne s'y oppose.
 * `emis` : ce qui est chargé dans l'éditeur a déjà son numéro.
 */
export function depassePar<D extends DocumentLu>(id: string | undefined, emis: boolean, versions: readonly D[]): D | null {
  // Sans identifiant, tous les anciens documents se ressembleraient.
  if (!id) return null
  return versions.find((doc) => doc.id === id && !estBrouillon(doc as unknown as Facture) && !(emis && encoreEnvoye(doc))) ?? null
}
