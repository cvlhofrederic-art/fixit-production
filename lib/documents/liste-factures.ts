/**
 * Règles des listes de factures (artisan, société BTP ; ancien écran et design final), sorties de FacturesSection le
 * 26/12/2026 sans changement : montant affiché, brouillon préparé pour un avoir, messages de refus.
 */
import { traducteurDevisBtp, type TraducteurDevisBtp } from '@/lib/devis-btp-traduction'
import type { DevisFactureData } from '@/lib/devis-types'
import { buildDocumentLines, negateDocumentLines, remisesEnPourcentage } from '@/lib/devis-totals'
import { adresseSiegeProfil } from '@/lib/btp/adresse-siege-courante'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { dateDuJourLocale } from '@/lib/documents/date-paiement'
import { MESSAGES_REFUS_DOCUMENTS, messageRefusDocuments } from '@/lib/documents/messages-refus'
import type { OrgRole } from '@/lib/hooks/useOrgRoleContext'
import { totauxDocumentComplet } from '@/lib/totaux-artisan'
import { computeTva, type TvaComputation, type TvaRegime } from '@/lib/tva-calculator'
import type { Artisan } from '@/lib/types'
import { renduComplet } from '@/lib/version-rendu'

/** Avoir demandé : total ou partiel, et pourquoi. */
export interface AvoirDemande {
  motif: string
  type: 'totale' | 'partielle'
}

/** A persisted document extends DevisFactureData with storage metadata */
export interface PersistedDocument extends Omit<Partial<DevisFactureData>, 'docType' | 'lines'> {
  docType: 'devis' | 'facture' | 'avoir'
  docNumber: string
  savedAt?: string
  status?: string
  sentAt?: string
  clientName?: string
  clientEmail?: string
  docDate?: string
  paymentDue?: string
  lines?: Array<{ totalHT?: number; [key: string]: unknown }>
  /** Facture (ou devis) dont l'acompte ou l'avoir dépend. */
  parentInvoiceNumber?: string
}

/**
 * Statuts qu'aucun bouton de la liste ne doit ramener à « envoyée » (statuts du navigateur et de la base) : avant le
 * 02/12/2026, « Marquer envoyée » et « E-mail » le faisaient sur une facture payée, qui perdait « Payée le … » et
 * retrouvait « Marquer payée » jusqu'au rechargement.
 */
export const STATUTS_APRES_ENVOI: ReadonlySet<string> = new Set(['paid', 'payee', 'cancelled', 'annule', 'refunded', 'rembourse', 'overdue', 'en_retard'])

/**
 * Société BTP : refus d'annuler une facture dont le numéro est porté par une autre facture de la liste. L'annulation
 * est envoyée au serveur avec le seul numéro : c'est l'autre facture qui serait annulée en base (relecture adverse du
 * lot numérotation, 16/11/2026).
 */
export const messageAnnulationNumeroEnDouble = (numero: string, tx: TraducteurDevisBtp): string =>
  tx("Deux factures portent le numéro {numero} : l'annulation est bloquée tant que ce numéro est en double, pour ne pas annuler la mauvaise.", { numero })

/**
 * Message d'un refus du serveur pour un paiement (fenêtre « Payée »), ou null quand la facture passe « payée » dans
 * ce navigateur seulement : titulaire ou artisan dont la facture n'est pas en base (synchro refusée), comme avant,
 * quand l'UPDATE du navigateur ne touchait aucune ligne. Code connu : traduit ; sans code : le texte du serveur,
 * en français, sauf sur un écran portugais, qui garde son propre message (`repli`).
 */
export function messageRefusPaiement(
  refus: { message: string; code?: string },
  contexte: { sousCompte: boolean; estPt: boolean; repli: string },
): string | null {
  if (refus.code === 'document_introuvable' && !contexte.sousCompte) return null
  if (refus.code && Object.hasOwn(MESSAGES_REFUS_DOCUMENTS, refus.code)) return messageRefusDocuments(refus, contexte.estPt)
  return !contexte.estPt && refus.message ? refus.message : contexte.repli
}

/**
 * Montant TTC de la colonne « Montant TTC » de la liste V5 (aussi cherchable dans la recherche).
 * Respecte les 3 régimes TVA (cf. lib/tva-calculator.ts) :
 *   - classique           : TTC = HT + TVA par taux
 *   - franchise_293b      : TTC = HT (pas de TVA, art. 293 B CGI)
 *   - autoliquidation_btp : TTC = HT (TVA due par le preneur, art. 283-2 nonies)
 * Fallback rétro-compat : si regimeTva absent, dérive depuis
 * autoliquidationBTP (legacy flag) ou tvaEnabled (franchise quand false).
 * filter(Boolean) protège contre les lignes null/undefined (localStorage
 * corrompu après flow Facturer interrompu, cf. plan Phase 3).
 */
export const totalTtcListe = (doc: PersistedDocument, orgRole: OrgRole | undefined): number => totauxDeLaListe(doc, orgRole).totalTTC

/** Hors taxes, TVA par taux et TTC d'un document : ceux que montrent la liste et le PDF. */
export function totauxDeLaListe(doc: PersistedDocument, orgRole: OrgRole | undefined): TvaComputation {
  // Document artisan au rendu complet (lib/version-rendu.ts) : toutes ses lignes, matériaux et frais
  // annexes compris (TVA des frais à leur taux), comme le formulaire et le PDF. Document d'avant la
  // correction : calcul d'origine ci-dessous, inchangé.
  if (orgRole !== 'pro_societe' && renduComplet(doc)) {
    return totauxDocumentComplet(doc as unknown as Record<string, unknown>)
  }
  return tvaDuDocument(doc, orgRole)
}

/** Les mêmes montants par le calcul d'origine, selon le régime du document : société BTP, et document artisan d'avant la correction. */
export function tvaDuDocument(doc: PersistedDocument, orgRole: OrgRole | undefined): TvaComputation {
  const docRec = doc as {
    regimeTva?: TvaRegime
    regime_tva?: TvaRegime
    autoliquidationBTP?: boolean
    tvaEnabled?: boolean
  }
  const tvaEnabled = docRec.tvaEnabled !== false
  const regimeSansDrapeau: TvaRegime = tvaEnabled ? 'classique' : 'franchise_293b'
  const effectiveRegime: TvaRegime =
    docRec.regimeTva
    ?? docRec.regime_tva
    ?? (docRec.autoliquidationBTP ? 'autoliquidation_btp' : regimeSansDrapeau)
  // Collect lines from both flat lines[] and BTP customTables[].lines[]
  const flatLines = Array.isArray(doc.lines) ? doc.lines.filter(Boolean) : []
  const customTables = (doc as unknown as Record<string, unknown>).customTables as Array<{ lines?: Array<Record<string, unknown>> }> | undefined
  const tableLines = Array.isArray(customTables)
    ? customTables.flatMap(t => Array.isArray(t.lines) ? t.lines.filter(Boolean) : [])
    : []
  // Combine flat lines and customTables lines (BTP docs use both)
  // BTP : même périmètre que le PDF et la base (Matériaux et Frais compris). Sans cela,
  // une facture de solde — dont la déduction des acomptes est une table — s'afficherait
  // sans ces sections, jusqu'à un montant négatif. Artisan : calcul historique inchangé.
  const allLines: unknown[] = orgRole === 'pro_societe'
    ? buildDocumentLines(doc as unknown as Parameters<typeof buildDocumentLines>[0])
    : [...flatLines, ...tableLines]
  return computeTva({
    regime: effectiveRegime,
    lines: allLines
      .filter((l): l is { totalHT?: number; tvaRate?: number; horsRemise?: boolean } => l !== null && typeof l === 'object')
      .map(l => ({
        totalHT: (l.totalHT as number) || 0,
        tvaRate: ((l as { tvaRate?: number }).tvaRate as number) ?? 20,
        horsRemise: l.horsRemise === true,
      })),
    // Remise globale (lib/remise-commerciale.ts) : absente → total inchangé.
    remiseGlobale: (doc as unknown as Record<string, unknown>).remiseGlobale,
  })
}

/**
 * Titre et notes d'un avoir, dans la langue des documents de la société (lib/btp/langue-documents.ts), jamais dans
 * celle de l'écran : société portugaise → nota de crédito en portugais, sans les références au CGI français ;
 * société française → texte d'origine, à l'identique. Le motif saisi est repris tel quel.
 */
function redactionAvoir(
  langue: 'fr' | 'pt',
  numeroFacture: string,
  p: AvoirDemande,
): { docTitle: string; notes: string } {
  const tx = traducteurDevisBtp(langue)
  const valeurs = { numero: numeroFacture, motif: p.motif }
  if (p.type === 'partielle') {
    return {
      docTitle: tx('AVOIR sur facture {numero} (annulation partielle)', valeurs),
      notes: tx("Avoir (note de crédit) émis en annulation partielle de la facture {numero}. Motif : {motif}. Conformément à l'art. 272 CGI + BOI-TVA-DECLA-30-20-20-30 §70 (rectification TVA collectée par l'émetteur / déductible par le preneur).", valeurs),
    }
  }
  return {
    docTitle: tx('AVOIR sur facture {numero}', valeurs),
    notes: tx("Avoir (note de crédit) émis en annulation totale de la facture {numero}. Motif : {motif}. Conformément à l'art. 272 CGI + BOI-TVA-DECLA-30-20-20-30 §70 (rectification TVA collectée par l'émetteur / déductible par le preneur).", valeurs),
  }
}

/** Brouillon d'avoir d'une facture, à ouvrir dans l'éditeur : son numéro est tiré à l'enregistrement. */
export function buildAvoirPrefill(parent: PersistedDocument, p: AvoirDemande, artisan: Artisan, locale: string): PersistedDocument {
  // Négation complète (× -1) de TOUTES les collections monétaires via la
  // source unique. Avant : seuls lines+materialLines étaient négativés ;
  // customTables (corps d'état) et fraisLines restaient positifs → l'avoir
  // ne soldait pas la facture BTP (total faux, voire positif). Même faille
  // que l'acompte, même remède (cf. scaleDocumentLines, PR #396).
  // Remises en euros passées en pourcentages équivalents : un avoir partiel (lignes retirées,
  // quantités réduites) reste juste ; l'avoir total reste l'opposé exact (lib/devis-totals.ts).
  const negated = remisesEnPourcentage(negateDocumentLines(parent as unknown as Parameters<typeof negateDocumentLines>[0]))
  const parentAny = parent as unknown as Record<string, unknown>
  // Titre et notes imprimés : langue des documents de la société (seule une société BTP a le bouton « → Avoir »).
  const redaction = redactionAvoir(langueDocumentsBtp(artisan, locale), parent.docNumber, p)
  const adresseSiege = adresseSiegeProfil(artisan)
  return {
    ...negated,
    id: undefined,
    // docType 'facture' + factureSubType 'avoir' (même schéma que l'acompte).
    // L'avoir vit dans la table `factures` (il n'y a pas de table `avoirs`).
    // Avec docType 'avoir', syncDocumentToSupabase le routait vers la table
    // `devis` → perte du lien légal avoir↔facture (avoir_de_facture_id) et
    // pollution des agrégats devis. Audit 2026-06-05.
    docType: 'facture',
    docNumber: '',
    status: 'brouillon',
    savedAt: undefined,
    sentAt: undefined,
    docDate: dateDuJourLocale(),
    docTitle: redaction.docTitle,
    factureSubType: 'avoir',
    parentInvoiceNumber: parent.docNumber,
    avoirDeFactureId: (parentAny.id as string | undefined) ?? parent.docNumber,
    avoirMotif: p.motif,
    // Escompte du PDF artisan (lib/escompte-pdf.ts) : l'avoir imprime ce que sa facture imprimait.
    escompteSurPdf: parentAny.escompteSurPdf === true,
    acomptesEnabled: false,
    acomptes: [],
    notes: redaction.notes,
    // Adresse du siège du profil au jour de l'avoir, pas celle figée dans la facture (siège transféré depuis).
    ...(adresseSiege ? { companyAddress: adresseSiege } : {}),
  } as unknown as PersistedDocument
}

