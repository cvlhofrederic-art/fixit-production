import { toast } from 'sonner'
import { documentsLisibles } from '@/lib/btp/factures'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { NON_ENREGISTRE } from '../commun/stockage'

const MESSAGES = {
  fr: {
    enCours: "Un document est déjà en cours d'émission. Réessayez dans un instant.",
    ailleurs: (numeros: string) => `Un document vient d'être émis sur ce devis dans une autre fenêtre (${numeros}) : vérifiez les montants avant d'émettre.`,
  },
  pt: {
    enCours: 'Já está a ser emitido um documento. Tente novamente dentro de instantes.',
    ailleurs: (numeros: string) => `Acabou de ser emitido um documento sobre este orçamento noutra janela (${numeros}): verifique os valores antes de emitir.`,
  },
} as const

/** Hors de l'écran : le verrou de useDevis disparaît avec lui, alors que l'envoi continue si l'on quitte la liste. */
let emissionEnCours = false

interface Emission {
  /** Compte dont ce navigateur garde les documents. */
  compte: string
  devis: DevisDocument
  /** Documents que l'écran connaît : les montants annoncés en viennent. */
  connus: readonly DevisDocument[]
  /** Fait entrer dans la liste ce qu'une autre fenêtre a émis. */
  ajouter: (documents: DevisDocument[]) => void
  langue: 'fr' | 'pt'
}

/**
 * Une facture ou un acompte à la fois dans ce navigateur, même si l'écran est quitté puis rouvert pendant l'envoi, ou ouvert
 * dans deux onglets : chaque document émis prend un numéro officiel qu'on ne peut pas rendre. Un document émis depuis un
 * autre poste, lui, ne se voit qu'après une nouvelle lecture de la base.
 */
export async function uneSeuleEmission(emission: Emission, emettre: () => Promise<boolean>): Promise<boolean> {
  const { enCours } = MESSAGES[emission.langue]
  if (emissionEnCours) {
    toast.error(enCours)
    return false
  }
  emissionEnCours = true
  try {
    return await entreOnglets(`vitfix-emission-${emission.compte}`, (libre) => {
      if (libre) return emisAilleurs(emission) ? Promise.resolve(false) : emettre()
      toast.error(enCours)
      return Promise.resolve(false)
    })
  } catch (error_) {
    // Le navigateur refuse son verrou ou sa copie quand le stockage du site est bloqué : rien n'est parti.
    console.error('[devis] émission arrêtée avant l’envoi :', error_)
    toast.error(NON_ENREGISTRE[emission.langue])
    return false
  } finally {
    emissionEnCours = false
  }
}

/** Un ancien navigateur n'a pas de verrou entre onglets : reste celui de l'onglet, et la relecture de la copie commune. */
async function entreOnglets(nom: string, faire: (libre: boolean) => Promise<boolean>): Promise<boolean> {
  const { locks } = navigator as { locks?: LockManager }
  return locks ? locks.request(nom, { ifAvailable: true }, (verrou) => faire(verrou !== null)) : faire(true)
}

/** Vrai si un autre onglet a émis, sur ce devis, un document que l'écran ne connaît pas : il entre dans la liste, et rien ne part. */
function emisAilleurs({ compte, devis, connus, ajouter, langue }: Emission): boolean {
  const nouveaux = documentsDuNavigateur(compte).filter((doc) => estSurLeDevis(doc, devis) && !connus.some((connu) => estLeMeme(connu, doc)))
  if (nouveaux.length === 0) return false
  ajouter(nouveaux)
  toast.error(MESSAGES[langue].ailleurs(nouveaux.map(({ docNumber }) => docNumber).join(', ')))
  return true
}

function documentsDuNavigateur(compte: string): DevisDocument[] {
  const enregistres = localStorage.getItem(`fixit_documents_${compte}`)
  try {
    const lus: unknown = JSON.parse(enregistres ?? '[]')
    return Array.isArray(lus) ? documentsLisibles(lus) as unknown as DevisDocument[] : []
  } catch (error_) {
    // Copie abîmée : elle n'apprend rien de plus que la liste, venue de la base.
    console.warn('[devis] copie des documents émis illisible :', error_)
    return []
  }
}

type Lien = DevisDocument & { sourceDevisNumber?: string; sourceDevisId?: string }

/** Facture, acompte ou avoir émis sur ce devis. */
function estSurLeDevis(doc: Lien, devis: DevisDocument): boolean {
  if (doc.docType === 'devis' || !doc.docNumber) return false
  return doc.sourceDevisNumber === devis.docNumber || doc.parentInvoiceNumber === devis.docNumber || (devis.id !== undefined && doc.sourceDevisId === devis.id)
}

/** Même numéro : la copie d'un ancien navigateur ne porte pas l'identifiant de la base. */
const estLeMeme = (un: DevisDocument, autre: DevisDocument): boolean =>
  un.docType !== 'devis' && (un.docNumber === autre.docNumber || (un.id !== undefined && un.id === autre.id))
