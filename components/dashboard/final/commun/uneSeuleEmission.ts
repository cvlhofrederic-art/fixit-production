import { toast } from 'sonner'
import { documentsLisibles } from '@/lib/btp/factures'
import { NON_ENREGISTRE } from './stockage'

/** Ce qu'un document dit de lui, et de celui dont il vient. */
interface DocumentEmis {
  id?: string
  status?: string
  docType?: string
  docNumber?: string
  parentInvoiceNumber?: string
  sourceDevisNumber?: string
  sourceDevisId?: string
}

const MESSAGES = {
  fr: {
    enCours: "Un document est déjà en cours d'émission. Réessayez dans un instant.",
    ailleurs: (surUnDevis: boolean, numeros: string) =>
      `Un document vient d'être émis sur ${surUnDevis ? 'ce devis' : 'cette facture'} dans une autre fenêtre (${numeros}) : vérifiez les montants avant d'émettre.`,
  },
  pt: {
    enCours: 'Já está a ser emitido um documento. Tente novamente dentro de instantes.',
    ailleurs: (surUnDevis: boolean, numeros: string) =>
      `Acabou de ser emitido um documento sobre ${surUnDevis ? 'este orçamento' : 'esta fatura'} noutra janela (${numeros}): verifique os valores antes de emitir.`,
  },
} as const

/** Hors de l'écran : son propre verrou disparaît avec lui, alors que l'envoi continue si l'on quitte la liste. */
let emissionEnCours = false

interface Emission<D extends object> {
  /** Compte dont ce navigateur garde les documents. */
  compte: string
  /** Devis ou facture sur quoi le document est émis. */
  parent: D
  /** Documents que l'écran connaît : les montants annoncés en viennent. */
  connus: readonly D[]
  /** Fait entrer dans la liste ce qu'une autre fenêtre a émis. */
  ajouter: (documents: D[]) => void
  langue: 'fr' | 'pt'
}

/**
 * Une facture ou un acompte à la fois dans ce navigateur, même si l'écran est quitté puis rouvert pendant l'envoi, ou ouvert
 * dans deux onglets : chaque document émis prend un numéro officiel qu'on ne peut pas rendre. Un document émis depuis un
 * autre poste, lui, ne se voit qu'après une nouvelle lecture de la base.
 */
export async function uneSeuleEmission<D extends object>(emission: Emission<D>, emettre: () => Promise<boolean>): Promise<boolean> {
  const { enCours } = MESSAGES[emission.langue]
  if (emissionEnCours) {
    toast.error(enCours)
    return false
  }
  emissionEnCours = true
  let partie = false
  try {
    return await entreOnglets(`vitfix-emission-${emission.compte}`, (libre) => {
      if (!libre) {
        toast.error(enCours)
        return Promise.resolve(false)
      }
      if (emisAilleurs(emission)) return Promise.resolve(false)
      partie = true
      return emettre()
    })
  } catch (error_) {
    // Une émission qui échoue en route est l'affaire de sa fenêtre.
    if (partie) throw error_
    // Le navigateur refuse son verrou ou sa copie quand le stockage du site est bloqué : rien n'est parti.
    console.error('[documents] émission arrêtée avant l’envoi :', error_)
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

/** Vrai si un autre onglet a émis, sur le même document, une pièce que l'écran ne connaît pas : elle entre dans la liste, et rien ne part. */
function emisAilleurs<D extends object>({ compte, parent, connus, ajouter, langue }: Emission<D>): boolean {
  const nouveaux = documentsDuNavigateur(compte).filter((doc) => estEmisSur(doc, parent) && !connus.some((connu) => estLeMeme(connu, doc)))
  if (nouveaux.length === 0) return false
  ajouter(nouveaux as D[])
  toast.error(MESSAGES[langue].ailleurs(estUnDevis(parent), nouveaux.map(({ docNumber }) => docNumber).join(', ')))
  return true
}

/** Documents émis que garde ce navigateur, ceux d'un autre onglet compris. */
export function documentsDuNavigateur(compte: string): DocumentEmis[] {
  const enregistres = localStorage.getItem(`fixit_documents_${compte}`)
  try {
    const lus: unknown = JSON.parse(enregistres ?? '[]')
    return Array.isArray(lus) ? documentsLisibles(lus) : []
  } catch (error_) {
    // Copie abîmée : elle n'apprend rien de plus que la liste, venue de la base.
    console.warn('[documents] copie des documents émis illisible :', error_)
    return []
  }
}

const estUnDevis = ({ docType }: DocumentEmis): boolean => docType === 'devis'

/** Facture, acompte ou avoir émis sur ce devis ; acompte ou avoir émis sur cette facture. */
function estEmisSur(doc: DocumentEmis, parent: DocumentEmis): boolean {
  if (estUnDevis(doc) || !doc.docNumber) return false
  if (doc.parentInvoiceNumber === parent.docNumber) return true
  return estUnDevis(parent) && (doc.sourceDevisNumber === parent.docNumber || (parent.id !== undefined && doc.sourceDevisId === parent.id))
}

/** Même numéro : la copie d'un ancien navigateur ne porte pas l'identifiant de la base. */
const estLeMeme = (un: DocumentEmis, autre: DocumentEmis): boolean =>
  !estUnDevis(un) && (un.docNumber === autre.docNumber || (un.id !== undefined && un.id === autre.id))
