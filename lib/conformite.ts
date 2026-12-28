import { paysOuLangue } from '@/lib/btp/pays-societe'
import type { Country } from '@/lib/config/companyTypes'
import { resolveCategoriesWithNafFallback } from '@/lib/naf-to-categories'
import type { Artisan } from '@/lib/types'
import { getWalletDocuments, type WalletDocConfig, type WalletDocObtenir } from '@/lib/walletConformite'
import { documentPtEnFrancais, getWalletDocumentsPt } from '@/lib/wallet-conformite-pt'

/**
 * Conformité d'une entreprise (Kbis, assurances, attestations) : documents demandés, documents déposés, envoi et lecture
 * d'un fichier. Partagé par l'écran actuel, de tous les métiers, et par celui du design final (société BTP).
 */

export type RoleConformite = 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire'

/** Document déposé, tel que le navigateur le garde : `fixit_wallet_<fiche>`, une clé par type de document. */
export interface DocumentDepose {
  url?: string
  expiryDate?: string
  uploadedAt?: string
  name?: string
}
export type DocumentsDeposes = Record<string, DocumentDepose>

/** Ce que POST /api/wallet-scan a lu dans un PDF. */
export interface LectureDocument {
  docType?: string
  confidence?: number
  antiFraud?: {
    suspicious?: boolean
    reasons?: string[]
    nameMatch?: boolean
    nameOnDoc?: string
    siretMatch?: boolean | null
    dateValid?: boolean
    typeCorrect?: boolean
  }
  extractedData?: {
    insurerName?: string
    contractNumber?: string
    validTo?: string
    [key: string]: unknown
  }
}

// Documents supplémentaires spécifiques aux sociétés (en plus des docs communs + métier)
const DOCS_SOCIETE_EXTRA: WalletDocConfig[] = [
  {
    id: 'statuts_societe',
    nom: 'Statuts de la société',
    description: 'Document constitutif de la société (SARL, SAS, EURL…)',
    obligatoire: true,
    validite: 'Permanent',
    icon: '📜',
    obtenir: {
      label: 'Obtenir ce document',
      lien: 'https://www.infogreffe.fr',
      note: 'Déposés au greffe du tribunal de commerce lors de la création',
    },
  },
  {
    id: 'attestation_fiscale',
    nom: 'Attestation de régularité fiscale (DGFiP)',
    description: 'Prouve que la société est à jour de ses obligations fiscales',
    obligatoire: true,
    validite: '1 an',
    icon: '🏛️',
    obtenir: {
      label: 'Obtenir ce document',
      lien: 'https://www.impots.gouv.fr/professionnel/services/votre-compte-fiscal-professionnel',
      note: 'Disponible dans votre espace professionnel sur impots.gouv.fr',
    },
  },
]

/** Lien pour obtenir un document, choisi d'après la forme juridique de la fiche ; null si le document n'en a aucun. */
export function lienPourObtenir(o: WalletDocObtenir, legalForm: string | null): string | null {
  // Lien unique → toujours celui-là
  if (o.lien) return o.lien

  const lf = (legalForm || '').toLowerCase()
  const contient = (...mots: string[]) => mots.some(mot => lf.includes(mot))
  const isSociete = contient('sarl', 'sas', 'eurl', 'sa ', 'sci', 'société', 'societe')
  const isAuto = contient('auto', 'micro')
  const isEI = lf === 'ei' || contient('individuel', 'artisan', ' ei', 'personne physique')

  // Le lien de la forme juridique, sinon le premier qui existe.
  const candidats = [
    isSociete && o.lien_societe,
    isAuto && (o.lien_autoentrepreneur || o.lien_independant),
    isEI && (o.lien_artisan || o.lien_independant),
    o.lien_independant, o.lien_artisan, o.lien_autoentrepreneur, o.lien_societe,
  ]
  return candidats.find((lien): lien is string => !!lien) ?? null
}

export interface EntreeDocumentsDemandes {
  artisan: Artisan
  orgRole: RoleConformite
  /** Pays de la fiche d'une société BTP, dont il donne les documents ; absent pour l'artisan, qui suit la langue. */
  pays?: Country
  isPt: boolean
}

export interface DocumentsDemandes {
  liste: WalletDocConfig[]
  /** Vrai : la liste est celle du Portugal. */
  portugais: boolean
  metierLabel: string | null
  /** Métier inconnu : seuls les documents communs sont demandés. */
  fallback: boolean
  legalForm: string | null
}

/** Documents demandés à une entreprise, d'après son pays, ses métiers et sa forme juridique. */
export function documentsDemandes({ artisan, orgRole, pays, isPt }: EntreeDocumentsDemandes): DocumentsDemandes {
  // Docs dynamiques selon le/les métier(s) de l'artisan — tri intelligent par corps de métier
  // artisan.categories est un tableau de slugs ex: ['espaces-verts', 'nettoyage']
  // Si vide mais NAF disponible (cas des sociétés inscrites avant l'auto-pré-sélection NAF),
  // on dérive les catégories depuis le code NAF pour faire apparaître les bons docs (ex. décennale).
  const fiche = artisan as unknown as { categories?: string | string[]; naf_code?: string; legal_form?: string } | undefined
  const categories = resolveCategoriesWithNafFallback(fiche?.categories ?? artisan?.category, fiche?.naf_code)
  const legalForm = fiche?.legal_form || null

  // Portugal : jeu de documents portugais (lib/wallet-conformite-pt.ts), le même pour l'artisan et la société BTP,
  // plus l'habilitation IMPIC et le plan de sécurité pour le bâtiment, et le pacte social pour la société BTP.
  if (paysOuLangue(pays, isPt) === 'PT') {
    const { docs, fallback } = getWalletDocumentsPt({ categories, legalForm, societeBtp: orgRole === 'pro_societe' })
    return { liste: isPt ? docs : docs.map(documentPtEnFrancais), portugais: true, metierLabel: null, fallback, legalForm }
  }
  const { docs, metierLabel, fallback } = getWalletDocuments(categories.length > 0 ? categories : undefined)
  // Société et artisan : les docs société extra non déjà présents (Statuts + Attestation fiscale)
  const extra = orgRole === 'pro_societe' || orgRole === 'artisan' ? DOCS_SOCIETE_EXTRA : []
  const liste = [...docs, ...extra.filter(un => !docs.some(d => d.id === un.id))]
  return { liste, portugais: false, metierLabel, fallback, legalForm }
}

export const cleDesDocuments = (artisan: Pick<Artisan, 'id'> | undefined): string => `fixit_wallet_${artisan?.id}`

/** Anciens identifiants (avant refacto dynamique) ; le passeport prévention est fusionné dans la carte BTP. */
const LEGACY_MAP: Record<string, string> = {
  assurance_decennale: 'decennale',
  carte_pro_btp: 'carte_btp',
  passeport_prevention: 'carte_btp',
}

/** Documents gardés dans ce navigateur, sous leurs clés d'aujourd'hui ; aucun s'ils ne se lisent pas. */
export function lireDocumentsDeposes(cle: string): DocumentsDeposes {
  if (typeof window === 'undefined') return {}
  try {
    const migrated = { ...JSON.parse(localStorage.getItem(cle) || '{}') }
    for (const [oldKey, newKey] of Object.entries(LEGACY_MAP)) {
      if (migrated[oldKey] && !migrated[newKey]) {
        migrated[newKey] = migrated[oldKey]
        delete migrated[oldKey]
      }
    }
    return migrated
  } catch { return {} }
}

export type EtatDocument = 'missing' | 'valid' | 'expiring' | 'expired'

/** Un document expire bientôt à moins de 60 jours de sa date ; sans date, il est valide. */
export function etatDuDocument(doc: DocumentDepose | undefined): EtatDocument {
  if (!doc?.url) return 'missing'
  if (!doc.expiryDate) return 'valid'
  const diff = (new Date(doc.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  if (diff < 0) return 'expired'
  if (diff < 60) return 'expiring'
  return 'valid'
}

const autorisation = (jeton: string | undefined): Record<string, string> => (jeton ? { 'Authorization': `Bearer ${jeton}` } : {})

/** Envoie un fichier sur le serveur ; rend son adresse, ou undefined s'il est refusé. */
export async function envoyerFichier(ficheId: string, docKey: string, file: File, jeton?: string): Promise<string | undefined> {
  const fd = new FormData()
  fd.append('file', file)
  fd.append('bucket', 'artisan-documents')
  fd.append('folder', `wallet/${ficheId}/${docKey}`)
  const res = await fetch('/api/upload', { method: 'POST', headers: autorisation(jeton), body: fd })
  const data = await res.json()
  return data.url || undefined
}

export const estPdf = (file: File): boolean => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')

/** Fait lire un PDF par le serveur (type, nom, dates) ; undefined s'il ne rend aucune lecture. */
export async function lirePdf(ficheId: string, docKey: string, file: File, jeton?: string): Promise<LectureDocument | undefined> {
  const reader = new FileReader()
  const base64 = await new Promise<string>((resolve) => {
    reader.onload = () => {
      const result = reader.result as string
      resolve(result.split(',')[1] || result) // Retirer le prefix data:...
    }
    reader.readAsDataURL(file)
  })
  const res = await fetch('/api/wallet-scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...autorisation(jeton) },
    body: JSON.stringify({ fileBase64: base64, fileName: file.name, docKey, artisanId: ficheId }),
  })
  const data = await res.json()
  return data.scan || undefined
}
