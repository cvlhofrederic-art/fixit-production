import { jourLocal } from '@/lib/btp/accueil'
import { clientDe, jourDe, somme, statutLisible, travauxDe, type FacturePainel } from '@/lib/btp/painel'
import { natureDuPaiement, type NatureDuPaiement } from '@/lib/btp/recettes'
import { avantLaFinDu } from '@/lib/btp/statistiques'
import { estAnnule, estDocumentEmis, numeroDe, parentDe, sousTypeDe, type FactureLisible } from '@/lib/documents/liste-effective'
import type { CartePipeline, EtapePipeline } from '@/lib/documents/pipeline'
import { docRevenueHT } from '@/lib/stats-doc-total'
import type { SavedDocument } from '@/lib/types'
import { dateDeCle } from '@/lib/agenda/dates'
import type { TonStatut } from '../commun/Etiquettes'
import { statutSansAccents } from '../commun/etatsDesDocuments'
import { ABSENT, joursEntre } from '../commun/formats'

/** Écran, et droit du compte, d'où viennent les cartes d'une étape. */
export type Famille = 'devis' | 'factures'

export interface Etape {
  id: EtapePipeline
  pt: string
  fr: string
  ton: TonStatut
  famille: Famille
}

/** Les sept colonnes. Aucun statut du logiciel ne remplit « En attente » ni « Chantier en cours » : elles restent vides. */
export const ETAPES: readonly Etape[] = [
  { id: 'draft', pt: 'Para enviar', fr: 'À envoyer', ton: 'mute', famille: 'devis' },
  { id: 'sent', pt: 'Enviado', fr: 'Envoyé', ton: 'info', famille: 'devis' },
  { id: 'waiting', pt: 'Em espera', fr: 'En attente', ton: 'warn', famille: 'devis' },
  { id: 'signed', pt: 'Pedido assinado', fr: 'Demande signée', ton: 'ok', famille: 'devis' },
  { id: 'building', pt: 'Obra em curso', fr: 'Chantier en cours', ton: 'yel', famille: 'devis' },
  { id: 'invoiced', pt: 'Situação / Fatura', fr: 'Situation / Facture', ton: 'info', famille: 'factures' },
  { id: 'paid', pt: 'Pago', fr: 'Payé', ton: 'ok', famille: 'factures' },
]

const EN_NEGOCIATION: ReadonlySet<EtapePipeline> = new Set(['draft', 'sent', 'waiting'])

/** Au-delà de ce nombre de jours sans réponse, un devis envoyé est à relancer. */
export const DELAI_DE_RELANCE = 15

// ── Lecture ──────────────────────────────────────────────────────────────────

const texte = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur).trim() : '')

/**
 * Statut d'un document, avec les règles du Tableau de bord : une facture remboursée ne compte plus, et un numéro de brouillon
 * (« BR-… ») reste un brouillon même marqué envoyé. D'anciens statuts ont des accents (« refusé »), ou manquent.
 */
function statutDe(doc: SavedDocument): string {
  const { status } = statutLisible({ ...doc, status: statutSansAccents(doc.status) } as FacturePainel)
  return estDocumentEmis({ docNumber: texte(doc.docNumber), status }) ? String(status) : 'brouillon'
}

/** Une facture porte aussi son sous-type et le numéro du document qu'elle suit. */
type DocumentLu = SavedDocument & FactureLisible
const estAvoir = (doc: DocumentLu): boolean => sousTypeDe(doc) === 'avoir'

/** Les documents que le rangement sait lire. Une ligne vide est écartée : elle empêcherait de ranger toutes les autres. */
export function documentsLisibles(documents: readonly (SavedDocument | null | undefined)[]): SavedDocument[] {
  const lus: DocumentLu[] = documents.filter((doc): doc is SavedDocument => typeof doc === 'object' && doc !== null)
    .map((doc) => ({ ...doc, docType: doc.docType ?? doc.type, docNumber: texte(doc.docNumber), status: statutDe(doc) }))
  // L'avoir d'une facture déjà payée se retire de l'argent reçu : la facture n'a plus de reste dont le retirer.
  const payees = new Set(lus.filter((doc) => doc.status === 'paid' && doc.docNumber !== '').map(numeroDe))
  return lus.map((doc) => (estAvoir(doc) && payees.has(parentDe(doc)) && estDocumentEmis(doc) && !estAnnule(doc) ? { ...doc, status: 'paid' } : doc))
}

/** Montant hors taxes, celui des autres écrans finaux ; illisible, il ne fausse pas le total. */
export function montantHT(doc: SavedDocument): number {
  const montant = docRevenueHT(doc)
  return Number.isFinite(montant) ? montant : 0
}

// ── Affaires ─────────────────────────────────────────────────────────────────

/** Une carte du pipeline, prête à montrer. */
export interface Affaire {
  /** Unique : un numéro ne fait qu'une carte par étape. */
  cle: string
  etape: EtapePipeline
  client: string
  /** Ce que règle une facture, écrit devant son objet comme dans la maquette ; null pour un devis. */
  nature: NatureDuPaiement | null
  /** Vide si le document ne nomme aucun travail. */
  objet: string
  montant: number
  /** Jour du document, sinon celui de son enregistrement ; null s'il n'en porte aucun. */
  jour: string | null
  /** Jours écoulés depuis l'envoi d'un devis sans réponse ; null pour les autres affaires, ou sans date. */
  attente: number | null
}

/** Les travaux que nomme le titre du document, sinon sa première ligne écrite. */
function objetDe(doc: SavedDocument): string {
  const { docTitle } = doc as { docTitle?: unknown }
  const lignes = Array.isArray(doc.lines) ? doc.lines.map((ligne) => ligne?.description) : []
  return [travauxDe({ docTitle: texte(docTitle) }), doc.title, doc.description, ...lignes].map(texte).find(Boolean) ?? ''
}

const DE_FACTURATION: ReadonlySet<EtapePipeline> = new Set(ETAPES.filter(({ famille }) => famille === 'factures').map(({ id }) => id))

/** Une facture déjà réglée en partie par ses propres acomptes est la « finale », comme celle qui suit les acomptes de son devis. */
function natureDe({ stage, doc }: CartePipeline, factures: readonly SavedDocument[]): NatureDuPaiement | null {
  if (!DE_FACTURATION.has(stage)) return null
  const nature = natureDuPaiement(doc as FacturePainel, factures as readonly FacturePainel[])
  return nature.genre === 'solde' ? { genre: 'finale' } : nature
}

/** Jour de l'envoi, sinon la date du devis : d'anciens devis n'ont pas gardé leur envoi. */
function envoyeLe(doc: SavedDocument): string | null {
  const envoi = jourDe(doc.sentAt) === null ? null : new Date(String(doc.sentAt))
  return envoi === null || Number.isNaN(envoi.getTime()) ? jourDe(doc.docDate) : jourLocal(envoi)
}

function attenteDe({ stage, doc }: CartePipeline, aujourdhui: Date): number | null {
  const jour = stage === 'sent' ? envoyeLe(doc) : null
  return jour === null ? null : joursEntre(dateDeCle(jour), aujourdhui)
}

/**
 * Les affaires, de la plus récente à la plus ancienne ; celles d'un même jour dans l'ordre de leurs numéros, comme la maquette.
 * `documents` : devis et factures de la page, dont dépend la nature d'une facture.
 */
export function affairesDe(cartes: readonly CartePipeline[], documents: readonly SavedDocument[], aujourdhui: Date): Affaire[] {
  const factures = documents.filter(({ docType }) => docType === 'facture')
  return cartes
    .map((carte) => ({ carte, jour: jourDe(carte.doc.docDate) ?? jourDe(carte.doc.savedAt) }))
    .sort((a, b) => (b.jour ?? '').localeCompare(a.jour ?? '') || a.carte.ref.localeCompare(b.carte.ref, 'fr', { numeric: true }))
    .map(({ carte, jour }) => ({
      cle: `${carte.stage}-${carte.ref}`, etape: carte.stage, montant: carte.montant, jour,
      client: texte(clientDe(carte.doc)) || ABSENT, nature: natureDe(carte, factures), objet: objetDe(carte.doc), attente: attenteDe(carte, aujourdhui),
    }))
}

export const totalDe = (affaires: readonly Affaire[]): number => somme(affaires.map(({ montant }) => montant))
/** Affaires venues des devis, ou des factures. */
export const deLaFamille = (affaires: readonly Affaire[], famille: Famille): Affaire[] =>
  affaires.filter(({ etape }) => DE_FACTURATION.has(etape) === (famille === 'factures'))
export const dansLEtape = (affaires: readonly Affaire[], etape: EtapePipeline): Affaire[] => affaires.filter((affaire) => affaire.etape === etape)
export const estARelancer = ({ attente }: Affaire): boolean => attente !== null && attente > DELAI_DE_RELANCE

/** Affaires en cours, la plus grosse d'abord. */
export const enNegociation = (affaires: readonly Affaire[]): Affaire[] =>
  affaires.filter(({ etape }) => EN_NEGOCIATION.has(etape)).sort((a, b) => b.montant - a.montant)

/** Total signé à la fin de chaque mois, à la date du devis : celle de la signature n'est pas enregistrée. Le dernier mois compte tout. */
export const signeParMois = (signees: readonly Affaire[], mois: readonly Date[]): number[] =>
  mois.map((_, i) => totalDe(signees.filter(({ jour }) => avantLaFinDu(mois, i)(jour))))
