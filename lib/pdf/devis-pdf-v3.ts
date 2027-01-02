/**
 * Devis PDF Generator V3 — extracted from DevisFactureForm.tsx
 * Full jsPDF + autoTable generator matching spec: devis_lepore_logo_arbre.pdf
 *
 * This file contains the pure PDF generation logic with zero React/component dependencies.
 * All data is passed via the PdfV3Input interface.
 */

import type { ProductLine, DevisAcompte, SignatureData, DechetsChantierInfo } from '@/lib/devis-types'
import { formatUnitForPdf, titleCaseAddress, getStatusLabel } from '@/lib/devis-utils'
import type { Locale } from '@/lib/i18n/config'
import { getMentionLegale } from '@/lib/tva-calculator'
import { computeFrTvaIntra } from '@/lib/tva-intra'
import { computeAcomptesAmounts, mulMoney } from '@/lib/money'
import { aUneRemiseDeLigne, texteRemiseLigne } from '@/lib/remise-commerciale'
import { formatPaymentDueDate as sharedFormatPaymentDueDate } from '@/lib/pdf/payment-due'
import { lireDateLocale } from '@/lib/agenda/dates'
import { DELAI_REVOCATION_TELECHARGEMENT_MS, ouvrirApercuOuTelecharger, telechargerParLien } from '@/lib/pdf/apercu-pdf'
import { COMPRESSION_PNG, fondBlancAvantJpeg } from '@/lib/pdf/images-pdf'
import type { ModeleDocument } from '@/lib/pdf/modeles-societes'
import { atcudImpresso, mencaoProgramaCertificado, type DadosCertificacaoPdf } from '@/lib/invoicexpress/societes'
import {
  COULEUR_ACCENT_PROVENCE_PRO,
  DECALAGE_EN_TETE_PROVENCE_PRO_MM,
  dessinerLogoProvencePro,
} from '@/lib/pdf/modele-provence-pro'

// ─── Types ───────────────────────────────────────────────

export interface PdfV3Artisan {
  id?: string
  logo_url?: string | null
  company_name?: string
  rm?: string | null
  rc_pro?: string | null
}

export interface PdfV3Photo {
  id: string
  url: string
  label?: string
  taken_at?: string
  lat?: number
  lng?: number
}

export interface PdfV3Rapport {
  rapportNumber: string
  interventionDate?: string
  startTime?: string
  endTime?: string
  motif?: string
  siteAddress?: string
}

export interface PdfV3PtFiscalData {
  docNumber: string
  hashDisplay: string
  atcudDisplay: string
  qrCodeString: string
  certNumber: string
}

export interface PdfV3Input {
  // Locale
  locale: Locale
  localeFormats: {
    currencyFormat: (n: number) => string
    taxLabel: string
  }
  t: (key: string) => string

  // Document
  docType: 'devis' | 'facture'
  docNumber: string
  docTitle: string
  docDate: string
  docValidity: number
  prestationDate: string
  executionDelay: string
  /** Sous-type facture (méthode pro 2026, cf. lib/devis-types.ts).
   *  Pilote le titre du PDF et les mentions légales :
   *    - 'standard' (défaut) : facture finale après prestation
   *    - 'acompte'           : versement avant prestation (TVA exigible à l'encaissement)
   *    - 'situation'         : facturation à l'avancement (BTP chantier long)
   *    - 'avoir'             : note de crédit (montants négatifs) sur facture émise */
  factureSubType?: 'standard' | 'acompte' | 'situation' | 'avoir'
  /** N° de situation BTP (1, 2, 3...) — affiché dans le titre si fourni. */
  situationNumber?: number
  /** Pourcentage d'avancement (0-100) — affiché en mention si fourni. */
  situationAvancement?: number
  /** N° d'ordre dans une série d'acomptes fractionnés (affiché « Acompte N°X sur Y »). */
  acompteOrdre?: number
  /** Nombre total d'acomptes prévus (« sur Y »). */
  acompteTotal?: number
  /** Pourcentage de la base TTC représenté par l'acompte (1-100). */
  acomptePourcentage?: number
  /** Numéro de la facture parente (FACT-YYYY-NNN) que l'acompte/avoir référence. */
  parentInvoiceNumber?: string
  /** Motif d'annulation/correction pour avoir (5-500 chars). */
  avoirMotif?: string

  // Company
  companyStatus: string
  companyName: string
  companySiret: string
  companyAddress: string
  companyRCS: string
  companyCapital: string
  companyPhone: string
  companyEmail: string
  tvaEnabled: boolean
  tvaNumber: string
  /** N° TVA intra du preneur (donneur d'ordre). Obligatoire en autoliquidation
   *  BTP (art. 242 nonies A I-3° annexe II CGI). Auto-calculé depuis le SIRET
   *  client si non fourni. */
  tvaIntraPreneur?: string
  /** Informations gestion déchets — art. D.541-45-1 C. env. (loi AGEC). */
  dechetsChantier?: DechetsChantierInfo
  /** Référence marché principal (autoliquidation BTP, loi 75-1334) — facultatif. */
  marchePrincipalRef?: string
  /** Maître d'ouvrage final (nom + adresse) — caractérisation sous-traitance. */
  maitreOuvrageFinal?: string
  insuranceName: string
  insuranceNumber: string
  insuranceCoverage: string
  insuranceType: 'rc_pro' | 'decennale' | 'both'
  // Éligibilité aux garanties 1792 (parfait achèvement / biennale / décennale).
  // Calculée par le caller à partir du corps de métier de l'artisan (cf.
  // lib/decennale-eligibility.ts). `'always'` (default) garde la mention
  // historique ; `'conditional'` et `'never'` adaptent legal3 pour les métiers
  // hors champ 1792 (élagage, nettoyage, déménagement…).
  decennaleEligibility?: 'always' | 'conditional' | 'never'
  mediatorName: string
  mediatorUrl: string
  isHorsEtablissement: boolean

  // Client
  clientName: string
  clientEmail: string
  clientAddress: string
  clientPhone: string
  clientSiret: string
  clientType: 'particulier' | 'professionnel'
  interventionAddress: string
  interventionBatiment: string
  interventionEtage: string
  interventionEspacesCommuns: string
  interventionExterieur: string

  // Company extras
  companyAPE: string

  // Payment
  paymentMode: string
  paymentDue: string
  paymentCondition: string
  discount: string
  penaltyRate: string
  recoveryFee: string
  iban: string
  bic: string

  // Lines & totals
  lines: ProductLine[]
  // Optional split rendering: when present, the PDF renders two separate tables
  // (Main d'oeuvre / Matériaux) instead of a single "lines" block.
  laborLines?: ProductLine[]
  materialLines?: ProductLine[]
  fraisLines?: ProductLine[]
  // BTP — noms personnalisés des 3 sections + masquage doux + tables custom additionnelles
  linesName?: string
  materialLinesName?: string
  fraisLinesName?: string
  materialLinesEnabled?: boolean
  fraisLinesEnabled?: boolean
  customTables?: { id: string; name: string; category?: 'labor' | 'material' | 'frais'; lines: ProductLine[] }[]
  /** HT net (remise globale déduite) : base de la TVA et du TOTAL. */
  subtotalHT: number
  totalTTC: number
  /**
   * Remise commerciale sur le total (lib/remise-commerciale.ts) : HT avant remise, montant et
   * libellé (« Remise commerciale (5 %) »). Absente : bloc des totaux inchangé.
   */
  totalHTBrut?: number
  remiseGlobale?: { montantHT: number; libelle: string; base?: number }
  // Ventilation TVA pré-calculée par le form (single source of truth) — élimine
  // le drift form ↔ PDF. Fallback sur recompute si non fourni (legacy).
  tvaBreakdown?: Array<{ rate: number; base: number; amount: number }>
  // Sous-traitance BTP autoliquidation (art. 283, 2 nonies CGI) : quand le
  // pro est sous-traitant, il NE collecte PAS la TVA — le donneur d'ordre
  // l'autoliquide. Mention obligatoire sur le devis/facture.
  // [LEGACY] Conservé pour rétro-compat ; la source de vérité est désormais
  // `regimeTva` ci-dessous.
  autoliquidationBTP?: boolean
  // Régime TVA au niveau document — source unique de vérité pour les mentions
  // légales et le calcul des totaux. Voir lib/tva-calculator.ts.
  //   classique           : TVA collectée par taux
  //   franchise_293b      : franchise en base, CGI art. 293 B (abrogé 1er sept 2026)
  //   autoliquidation_btp : sous-traitance BTP, CGI art. 283, 2 nonies
  regimeTva?: 'classique' | 'franchise_293b' | 'autoliquidation_btp'

  // Acomptes
  acomptesEnabled: boolean
  acomptes: DevisAcompte[]

  // Notes
  notes: string
  sourceDevisRef: string | null

  // Signature
  signatureData: SignatureData | null

  // Attached rapport & photos
  attachedRapport: PdfV3Rapport | null
  selectedPhotos: PdfV3Photo[]

  // Artisan (for logo refresh)
  artisan: PdfV3Artisan | null

  // PT fiscal (pre-registered)
  ptFiscalData: PdfV3PtFiscalData | null

  /**
   * Fatura certifiée par InvoiceXpress (lib/invoicexpress/societes.ts) : ATCUD juste au-dessus du QR, le QR, les 4
   * caractères de la signature suivis de « Processado por programa certificado n.º 192/AT » ; ATCUD au pied des autres
   * pages. Accepté seulement pour une fatura portugaise dont le numéro est celui d'InvoiceXpress.
   */
  certificacaoAt?: DadosCertificacaoPdf | null

  // Helpers passed from component (browser-dependent)
  svgToImageDataUrl: (svgString: string, width: number, height: number) => Promise<string>
  fetchFreshLogo: () => Promise<string | null>

  // Output mode: 'download' saves file, 'preview' opens in new tab, 'fichier' neither: the final file is returned
  // (téléchargement groupé des listes Devis et Factures, cf. lib/pdf/telechargement-groupe.ts)
  action?: 'download' | 'preview' | 'fichier'

  /** Modèle propre à une société (lib/pdf/modeles-societes.ts). Absent : modèle BTP par défaut. */
  modele?: ModeleDocument
}

// ─── Helpers ──────────────────────────────────────

/**
 * Remplace les caractères Unicode non supportés par helvetica (ISO-8859-1).
 * Empêche le rendu fantôme (ex. ᵉ rendu "l", ≤ rendu "d", ≥ rendu "e").
 *
 * Couvre :
 * - Superscripts → équivalent ASCII
 * - Symboles maths (≤≥≠≈) → ASCII
 * - Flèches (→←↔) → ASCII
 * - Cases à cocher (☐☑☒) → [ ]/[x]
 * - Zero-width spaces → supprimés
 * - Emojis (Unicode blocs 1F300-1FAFF, 2600-27BF) → supprimés
 *   (sinon helvetica rend des glyphes vides ou des caractères fantômes)
 * Exportée pour le gabarit Method Soluções (lib/pdf/modele-method-solucoes.ts), qui retombe sur helvetica
 * quand sa police ne se charge pas.
 */
export function sanitizeForHelvetica(s: string | null | undefined): string {
  if (!s) return ''
  return s
    .replace(/[ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ]/g, ch => ({ ᵃ:'a',ᵇ:'b',ᶜ:'c',ᵈ:'d',ᵉ:'e',ᶠ:'f',ᵍ:'g',ʰ:'h',ⁱ:'i',ʲ:'j',ᵏ:'k',ˡ:'l',ᵐ:'m',ⁿ:'n',ᵒ:'o',ᵖ:'p',ʳ:'r',ˢ:'s',ᵗ:'t',ᵘ:'u',ᵛ:'v',ʷ:'w',ˣ:'x',ʸ:'y',ᶻ:'z' } as Record<string,string>)[ch] || ch)
    .replace(/≤/g, '<=').replace(/≥/g, '>=')
    .replace(/≠/g, '!=').replace(/≈/g, '~=')
    .replace(/→/g, '->').replace(/←/g, '<-').replace(/↔/g, '<->')
    .replace(/[☑☒]/g, '[x]').replace(/☐/g, '[ ]')
    .replace(/[​-‍﻿]/g, '') // zero-width spaces
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/gu, '') // emojis
    // Strip control chars (0x00-0x08, 0x0B, 0x0C, 0x0E-0x1F) — peuvent corrompre
    // la structure PDF interne (parenthèses non balancées dans strings PDF).
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
}

/**
 * Découpe une adresse française en rue + code postal/ville.
 * Ex : "12 Boulevard Longchamp, 13001 Marseille"
 *   → { street: "12 Boulevard Longchamp", city: "13001 Marseille" }
 * Retourne city=null si aucun code postal 5 chiffres détecté.
 */
function splitAddress(addr: string): { street: string; city: string | null } {
  if (!addr) return { street: '', city: null }
  // Cherche un code postal 5 chiffres + ville (avec ou sans virgule avant)
  const m = addr.match(/^(.+?)[\s,]+(\d{5}\s+.+?)$/)
  if (!m) return { street: addr, city: null }
  const street = m[1].replace(/[\s,]+$/, '').trim()
  const city = m[2].trim()
  return { street, city }
}

/**
 * Registo d'une société portugaise pour le pied légal, saisi dans le champ « RCS / RM » :
 * « CRC do Porto, matrícula n.º … » → « Registo comercial : CRC do Porto, matrícula n.º … » ;
 * un texte qui porte déjà son libellé (Alvará…, Registo…, Conservatória…, Matrícula…) reste tel quel ;
 * un alvará sans libellé (n.º IMPIC, hors conservatória) devient « Alvará : … ». Un « RM » de tête
 * (préfixe français) est retiré ; un texte vide ou fait de points ne donne rien.
 */
export function mentionRegistoPt(registo: string): string {
  let texte = registo.trim().replace(/^RM\s+/i, '')
  while (texte.endsWith('.')) texte = texte.slice(0, -1).trimEnd()
  if (!texte) return ''
  if (/^(alvar[aá]|certificado|registo|conservat[oó]ria|matr[ií]cula)/i.test(texte)) return `${texte}.`
  if (/alvar[aá]|impic/i.test(texte) && !/\bCRC\b|conservat/i.test(texte)) return `Alvará : ${texte}.`
  return `Registo comercial : ${texte}.`
}

/**
 * Le champ « RCS / RM » d'une société portugaise porte son alvará (ou certificado IMPIC), et non son registo
 * comercial. L'alvará doit figurer sur les faturas, orçamentos et contrats d'une entreprise de construction
 * (Lei n.º 41/2015, art. 17.º, n.º 3) : le PDF le montre dans le cadre émetteur, le registo va au pied légal.
 */
export function estAlvaraPt(registo: string): boolean {
  // Alvará ou certificado IMPIC (titres habilitants de la Lei 41/2015), pas le registo comercial
  return /^(alvar[aá]|certificado)/i.test(mentionRegistoPt(registo))
}

/**
 * Mention RCS / RM d'une société française pour le pied légal (art. R. 123-237 C. com.) : « RCS Marseille :
 * 123456789 », « RM Aix-en-Provence : … ». Préfixe RCS ou RM déduit du statut quand la saisie n'en porte pas
 * (RCS et RM s'excluent : une SAS est au RCS, une EI artisanale au RM).
 */
export function mentionRcsRm(rcs: string, statut: string): string {
  let brut = rcs.trim()
  if (!brut) return ''
  if (!/\b(R\.?C\.?S\.?|RM)\b/i.test(brut)) {
    const commerciale = ['sas', 'sasu', 'sarl', 'eurl', 'sci', 'scp', 'sa', 'snc'].includes((statut || '').toLowerCase())
    brut = commerciale ? `RCS ${brut}` : `RM ${brut}`
  }
  if (brut.includes(' : ')) return brut
  // Mise en forme « RCS Ville : 123456789 » : type en tête, numéro, ville avant ou après le numéro.
  const type = /^(R\.?C\.?S\.?|RM)(?=\s|\d|$)/i.exec(brut)?.[1]
  if (!type) return brut
  const reste = brut.slice(type.length)
  // Numéro : chiffres séparés d'espaces quelconques (insécables d'un SIREN copié-collé comprises)
  const numero = /\d[\d\s]*\d/.exec(reste)
  if (!numero) return brut
  const ville = `${reste.slice(0, numero.index)} ${reste.slice(numero.index + numero[0].length)}`
    .replace(/\s+/g, ' ').trim().replace(/\.$/, '').trim()
  if (!/^[A-Za-zÀ-ÿ .-]*$/.test(ville)) return brut
  const num = numero[0].replace(/\s/g, '')
  return ville ? `${type} ${ville} : ${num}` : `${type} : ${num}`
}

/** Sigle de chaque forme juridique tel qu'il peut figurer dans la raison sociale (points retirés). */
// Seuls les sigles ou mots que la loi accepte comme indication de la forme : « EI » ou « entrepreneur
// individuel » (art. R. 526-27 C. com.), « Unipessoal » pour une sociedade unipessoal (art. 270.º-B CSC).
const SIGLES_FORME: Readonly<Record<string, RegExp>> = {
  lda: /\blda\b/i, unipessoal: /\bunipessoal\b/i, sa: /\bsa\b/i, sas: /\bsasu?\b/i, sarl: /\bsarl\b/i,
  eurl: /\beurl\b/i, ei: /\bei\b|entrepreneur individuel/i, eni: /\beni\b/i,
}

/**
 * Raison sociale suivie de sa forme juridique, sans doublon ni parenthèses imbriquées : « VITFIX CONSTRUÇÕES, LDA »
 * plutôt que « VITFIX CONSTRUÇÕES, LDA (Sociedade por Quotas (Lda.)) » (la firma porte déjà le tipo). Entrepreneur
 * individuel français : « Jean Martin EI », le sigle juste après le nom (art. R. 526-27 C. com.).
 */
export function raisonSocialeAvecForme(nom: string, codeStatut: string, libelleStatut: string): string {
  const code = (codeStatut || '').toLowerCase()
  const sigle = SIGLES_FORME[code]
  if (!libelleStatut || (sigle && sigle.test(nom.replace(/\./g, '')))) return nom
  if (code === 'ei' && /\(EI\)/.test(libelleStatut)) return `${nom} EI`
  return libelleStatut.includes('(') ? `${nom} — ${libelleStatut}` : `${nom} (${libelleStatut})`
}

/**
 * Intérêts de retard d'une fatura portugaise. Entre professionnels (transação comercial) : DL n.º 62/2013, taxa
 * supletiva (taux de référence BCE + 8 points, art. 4.º) et 40 € de frais de recouvrement (art. 7.º). Avec un
 * particulier ou un client qui n'est pas une entreprise, le DL 62/2013 ne s'applique pas : taxa legal civile
 * (art. 806.º do Código Civil). Avant : la règle professionnelle, 40 € compris, sur toutes les faturas.
 */
export function penalidadesAtrasoPt(entreEmpresas: boolean): string {
  return entreEmpresas
    ? 'Penalidades por atraso: juros de mora à taxa supletiva das transações comerciais (taxa de referência do BCE acrescida de 8 pontos percentuais) e indemnização de 40 € pelos custos de cobrança (Decreto-Lei n.º 62/2013, art. 4.º e 7.º).'
    : 'Penalidades por atraso: juros de mora à taxa legal em vigor (art. 806.º do Código Civil).'
}

/**
 * Garanties légales d'un document portugais. La garantia de defeitos de construção (art. 1225.º CC) ne vise que les
 * empreitadas d'ouvrages, comme l'art. 1792 du code civil français.
 */
export function garantiasLegaisPt(eligibilidade: PdfV3Input['decennaleEligibility']): string {
  if (eligibilidade === 'never') {
    return 'Prestação de serviços fora do âmbito do art. 1225.º do Código Civil. Responsabilidade contratual de direito comum (art. 798.º do Código Civil). Garantia de vícios ocultos (art. 913.º do Código Civil) aplicável aos bens fornecidos.'
  }
  if (eligibilidade === 'conditional') {
    return 'Garantia de defeitos de construção (art. 1225.º do Código Civil, 5 anos) aplicável apenas em caso de execução de obra. Para prestações de manutenção corrente : responsabilidade contratual de direito comum (art. 798.º do Código Civil). Garantia de vícios ocultos (art. 913.º do Código Civil).'
  }
  return 'Garantia de defeitos de construção : 5 anos (art. 1225.º do Código Civil). Garantia de vícios ocultos (art. 913.º do Código Civil).'
}

/** Typographie portugaise : pas d'espace avant les deux-points (« Morada: », « NIF: »). */
export function typographiePt(texte: string): string {
  // Le lookbehind ancre la suite d'espaces à son début : linéaire (sans lui, une longue suite d'espaces
  // sans « : » était parcourue depuis chaque position)
  return texte.replace(/(?<! ) +:(?=\s|$)/g, ':')
}

/**
 * Ce qui interdit d'imprimer ces données certifiées sur ce document, ou null. Fatura portugaise au modèle par défaut,
 * numéro identique à celui d'InvoiceXpress, ATCUD réel (jamais « N/D »), 4 caractères de signature, QR en PNG.
 */
export function problemaCertificacao(
  c: DadosCertificacaoPdf,
  doc: Pick<PdfV3Input, 'locale' | 'docType' | 'docNumber' | 'modele' | 'factureSubType' | 'totalTTC'>,
): string | null {
  if (doc.locale !== 'pt' || doc.docType !== 'facture') return 'apenas para faturas em português'
  if (doc.factureSubType === 'avoir') return 'notas de crédito não suportadas'
  if (doc.modele === 'method-solucoes') return 'modelo Method Soluções não suportado'
  if (!c.numero || c.numero !== doc.docNumber) return 'número diferente do do InvoiceXpress'
  // Le PDF imprime exactement la fatura certifiée : jamais un autre total sous son QR.
  if (!Number.isFinite(c.total) || Math.round(c.total * 100) !== Math.round(doc.totalTTC * 100)) return 'total diferente do do InvoiceXpress'
  if (!/^[A-Z0-9]{8,}-\d+$/i.test(c.atcud) || /^N\/?[AD]-/i.test(c.atcud)) return 'ATCUD inválido'
  if (!/^\S{4}$/.test(c.hash4)) return 'assinatura inválida'
  if (!c.qrPng.startsWith('data:image/png;base64,')) return 'código QR em falta'
  return null
}

/** Hauteur du bloc ATCUD + QR (30 mm) + mention du programme certifié, en mm. */
const ALTURA_BLOCO_CERTIFICACAO = 40

// ─── Main generator ──────────────────────────────────────

export async function generateDevisPdfV3(
  input: PdfV3Input,
): Promise<{ filename: string; pdfArrayBuffer: ArrayBuffer; fichier: Uint8Array }> {
  // FR-V8 audit fix : garde stricte sur ptFiscalData. Vitfix n'est PAS certifié
  // AT (Decreto-Lei 28/2019). Émettre un PDF avec un certNumber arbitraire =
  // délit fiscal PT (1500-150 000€). Tant que la certification n'est pas
  // obtenue (cf. docs/integrations/pt-fatura-reactivation.md), on REFUSE
  // tout ptFiscalData passé par un caller (script, test, composant non-mis à jour).
  if (input.locale === 'pt' && input.ptFiscalData !== null && input.ptFiscalData !== undefined) {
    throw new Error(
      'PT fiscal data injection refused — Vitfix not AT-certified (Decreto-Lei 28/2019). ' +
      'See docs/integrations/pt-fatura-reactivation.md to lift this guard after certification.',
    )
  }
  // Fatura certifiée par InvoiceXpress : seules les données d'InvoiceXpress, sur le document qu'il a numéroté.
  const certificacao = input.certificacaoAt ?? null
  if (certificacao) {
    const problema = problemaCertificacao(certificacao, input)
    if (problema) throw new Error(`Fatura certificada recusada no PDF: ${problema}`)
  }

  // Dynamic imports (browser-only)
  let jsPDFMod: typeof import('jspdf'), autoTableModule: typeof import('jspdf-autotable')
  // Gabarits Method Soluções et Vitfix : leur module se charge avec jsPDF (même reprise en cas d'échec de chargement).
  // Le gabarit Vitfix a un module pour l'orçamento et un pour les factures (fatura, adiantamento, nota de crédito).
  // Document portugais au modèle par défaut : traduction des valeurs enregistrées en français
  // (lib/pdf/textes-pdf-v3-pt.ts) ; les deux gabarits les traduisent eux-mêmes.
  const avecMethod = input.modele === 'method-solucoes'
  const avecVitfix = input.modele === 'vitfix-orcamento'
  let moduleMethod: typeof import('@/lib/pdf/modele-method-solucoes') | null = null
  let moduleVitfix: typeof import('@/lib/pdf/modele-vitfix-orcamento') | null = null
  let moduleFaturaVitfix: typeof import('@/lib/pdf/modele-vitfix-fatura') | null = null
  let moduleTextesPt: typeof import('@/lib/pdf/textes-pdf-v3-pt') | null = null
  try {
    [jsPDFMod, autoTableModule, moduleMethod, moduleVitfix, moduleFaturaVitfix, moduleTextesPt] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
      avecMethod ? import('@/lib/pdf/modele-method-solucoes') : Promise.resolve(null),
      avecVitfix && input.docType === 'devis' ? import('@/lib/pdf/modele-vitfix-orcamento') : Promise.resolve(null),
      avecVitfix && input.docType === 'facture' ? import('@/lib/pdf/modele-vitfix-fatura') : Promise.resolve(null),
      input.locale === 'pt' && !avecMethod && !avecVitfix ? import('@/lib/pdf/textes-pdf-v3-pt') : Promise.resolve(null),
    ])
  } catch (chunkErr) {
    const retryKey = 'pdf_chunk_retry'
    if (!sessionStorage.getItem(retryKey)) {
      sessionStorage.setItem(retryKey, '1')
      window.location.reload()
    } else {
      sessionStorage.removeItem(retryKey)
      alert('Erreur de chargement PDF. Rechargez la page (Ctrl+R) et réessayez.')
    }
    throw new Error('PDF chunk load failed')
  }

  // Pre-sanitize : tous les champs textuels saisis par l'utilisateur passent par
  // sanitizeForHelvetica AVANT d'être utilisés. Évite emojis fantômes, glyphes
  // manquants, caractères Unicode hors ISO-8859-1 dans le PDF rendu.
  const _s = sanitizeForHelvetica
  const sanitizedInput: PdfV3Input = {
    ...input,
    // Identité doc
    docTitle: _s(input.docTitle),
    // Émetteur (entreprise) — tous les champs textuels libres ou semi-libres
    companyName: _s(input.companyName),
    companyAddress: _s(input.companyAddress),
    companyPhone: _s(input.companyPhone),
    companyEmail: _s(input.companyEmail),
    companySiret: _s(input.companySiret),
    companyRCS: _s(input.companyRCS),
    companyAPE: _s(input.companyAPE),
    companyCapital: _s(input.companyCapital),
    tvaNumber: _s(input.tvaNumber),
    tvaIntraPreneur: input.tvaIntraPreneur ? _s(input.tvaIntraPreneur) : undefined,
    marchePrincipalRef: input.marchePrincipalRef ? _s(input.marchePrincipalRef) : undefined,
    maitreOuvrageFinal: input.maitreOuvrageFinal ? _s(input.maitreOuvrageFinal) : undefined,
    dechetsChantier: input.dechetsChantier ? {
      nature: input.dechetsChantier.nature ? _s(input.dechetsChantier.nature) : undefined,
      quantiteEstimee: input.dechetsChantier.quantiteEstimee ? _s(input.dechetsChantier.quantiteEstimee) : undefined,
      unite: input.dechetsChantier.unite ? _s(input.dechetsChantier.unite) : undefined,
      installationNom: input.dechetsChantier.installationNom ? _s(input.dechetsChantier.installationNom) : undefined,
      installationAdresse: input.dechetsChantier.installationAdresse ? _s(input.dechetsChantier.installationAdresse) : undefined,
      modalitesTri: input.dechetsChantier.modalitesTri ? _s(input.dechetsChantier.modalitesTri) : undefined,
      coutGestion: input.dechetsChantier.coutGestion ? _s(input.dechetsChantier.coutGestion) : undefined,
    } : undefined,
    // Assurance / médiateur (insuranceType est un enum strict, pas user-typable)
    insuranceName: _s(input.insuranceName),
    insuranceNumber: _s(input.insuranceNumber),
    insuranceCoverage: _s(input.insuranceCoverage),
    mediatorName: _s(input.mediatorName),
    mediatorUrl: _s(input.mediatorUrl),
    // Destinataire (client) + lieu d'intervention
    clientName: _s(input.clientName),
    clientAddress: _s(input.clientAddress),
    clientPhone: _s(input.clientPhone),
    clientEmail: _s(input.clientEmail),
    clientSiret: _s(input.clientSiret),
    interventionAddress: _s(input.interventionAddress),
    interventionBatiment: _s(input.interventionBatiment),
    interventionEtage: _s(input.interventionEtage),
    interventionEspacesCommuns: _s(input.interventionEspacesCommuns),
    interventionExterieur: _s(input.interventionExterieur),
    // Paiement + délais (champs libres)
    paymentMode: _s(input.paymentMode),
    paymentDue: _s(input.paymentDue),
    paymentCondition: _s(input.paymentCondition),
    discount: _s(input.discount),
    penaltyRate: _s(input.penaltyRate),
    recoveryFee: _s(input.recoveryFee),
    executionDelay: _s(input.executionDelay),
    iban: _s(input.iban),
    bic: _s(input.bic),
    // Identifiants doc + référence source (peuvent contenir caractères exotiques)
    docNumber: _s(input.docNumber),
    sourceDevisRef: input.sourceDevisRef ? _s(input.sourceDevisRef) : null,
    // Sections custom BTP — noms saisis librement par l'utilisateur (peuvent
    // contenir emojis ou superscripts qui rendraient en cubes côté helvetica).
    linesName: input.linesName ? _s(input.linesName) : undefined,
    materialLinesName: input.materialLinesName ? _s(input.materialLinesName) : undefined,
    fraisLinesName: input.fraisLinesName ? _s(input.fraisLinesName) : undefined,
    customTables: input.customTables?.map(ct => ({ ...ct, name: _s(ct.name) })),
    // Rapport joint (motif + adresse chantier saisis dans rapport d'intervention)
    attachedRapport: input.attachedRapport ? {
      ...input.attachedRapport,
      rapportNumber: _s(input.attachedRapport.rapportNumber),
      motif: input.attachedRapport.motif ? _s(input.attachedRapport.motif) : undefined,
      siteAddress: input.attachedRapport.siteAddress ? _s(input.attachedRapport.siteAddress) : undefined,
    } : null,
    // Signature (signataire libre, timestamp string)
    signatureData: input.signatureData ? {
      ...input.signatureData,
      signataire: _s(input.signatureData.signataire),
      timestamp: _s(input.signatureData.timestamp),
    } : null,
    // Notes libres
    notes: _s(input.notes),
  }
  const {
    locale, localeFormats, t,
    docType, docNumber, docTitle, docDate, docValidity,
    prestationDate, executionDelay,
    factureSubType, situationNumber, situationAvancement,
    acompteOrdre, acompteTotal, acomptePourcentage, parentInvoiceNumber, avoirMotif,
    companyStatus, companyName, companySiret, companyAddress,
    companyRCS, companyCapital, companyPhone, companyEmail,
    tvaEnabled, tvaNumber, tvaIntraPreneur, dechetsChantier, marchePrincipalRef, maitreOuvrageFinal,
    insuranceName, insuranceNumber, insuranceCoverage, insuranceType,
    decennaleEligibility,
    mediatorName, mediatorUrl, isHorsEtablissement,
    clientName, clientEmail, clientAddress, clientPhone, clientSiret, clientType,
    interventionAddress, interventionBatiment, interventionEtage,
    interventionEspacesCommuns, interventionExterieur,
    companyAPE,
    paymentMode, paymentDue, paymentCondition, discount, penaltyRate, recoveryFee, iban, bic,
    lines, laborLines, materialLines, fraisLines, subtotalHT, totalTTC, tvaBreakdown: tvaBreakdownInput, autoliquidationBTP, regimeTva,
    totalHTBrut, remiseGlobale,
    linesName, materialLinesName, fraisLinesName, materialLinesEnabled, fraisLinesEnabled, customTables,
    acomptesEnabled, acomptes,
    notes, sourceDevisRef,
    signatureData, attachedRapport, selectedPhotos,
    ptFiscalData,
    svgToImageDataUrl, fetchFreshLogo,
  } = moduleTextesPt ? moduleTextesPt.portugaliserEntreeV3(sanitizedInput) : sanitizedInput

  // ─── Régime TVA effectif ───
  // Source unique de vérité : `regimeTva` (nouveau champ). Fallback rétro-compat :
  // `autoliquidationBTP` (legacy flag) → 'autoliquidation_btp', `!tvaEnabled` →
  // 'franchise_293b'. Par défaut 'classique'.
  const effectiveRegime: 'classique' | 'franchise_293b' | 'autoliquidation_btp' =
    regimeTva
      ?? (autoliquidationBTP ? 'autoliquidation_btp' : (tvaEnabled ? 'classique' : 'franchise_293b'))
  // showTva : true uniquement en régime classique. En franchise/autoliquidation,
  // pas de breakdown TVA, total = HT.
  const showTva = effectiveRegime === 'classique' && tvaEnabled
  // showTvaColumn : la colonne TVA % apparaît aussi en autoliquidation BTP,
  // affichée à 0 % pour rendre explicite l'absence de TVA collectée par
  // le sous-traitant (lecture client : pas d'ambiguïté entre franchise et
  // autoliq sur la facture). Franchise 293 B : colonne masquée car le
  // statut « non assujetti » impose la mention textuelle, pas une ligne 0 %.
  const showTvaColumn = showTva || effectiveRegime === 'autoliquidation_btp'
  // Mention légale obligatoire — source unique : lib/tva-calculator.ts (locale-aware).
  // FR : art. 293 B CGI / art. 283, 2 nonies CGI
  // PT : art. 53.º CIVA / art. 2.º n.º 1 al. j) CIVA (inversão do sujeito passivo)
  const regimeLegalMention: string | null = getMentionLegale(
    effectiveRegime,
    locale === 'pt' ? 'pt' : 'fr',
  )

  const { jsPDF } = jsPDFMod
  const autoTable = autoTableModule.default

  // ─── Gabarit Method Soluções (lib/pdf/modele-method-solucoes.ts) ───
  // Seule sa fiche reçoit `modele: 'method-solucoes'` : le document entier est dessiné par ce module,
  // avec les mêmes données. Toutes les autres sociétés continuent ci-dessous, sans changement.
  if (moduleMethod) {
    const pdfMethod = await moduleMethod.rendreDocumentMethodSolucoes(jsPDF, sanitizedInput)
    return livrerPdf(pdfMethod, moduleMethod.nomFichierMethodSolucoes(sanitizedInput), null, input.action)
  }

  // ─── Gabarit d'orçamento Vitfix (lib/pdf/modele-vitfix-orcamento.ts) ───
  // Seuls les devis de sa fiche : le document entier est dessiné par ce module, avec les mêmes données.
  if (moduleVitfix) {
    const pdfVitfix = await moduleVitfix.rendreOrcamentoVitfix(jsPDF, sanitizedInput)
    return livrerPdf(pdfVitfix, moduleVitfix.nomeFicheiroVitfix(sanitizedInput), null, input.action)
  }

  // ─── Factures au gabarit Vitfix (lib/pdf/modele-vitfix-fatura.ts) ───
  if (moduleFaturaVitfix) {
    const pdfFatura = await moduleFaturaVitfix.rendreFaturaVitfix(jsPDF, sanitizedInput)
    // Numéro d'InvoiceXpress (« FT 2026/12 ») : ni espace ni barre oblique dans un nom de fichier.
    const nome = moduleFaturaVitfix.nomeFicheiroFaturaVitfix(certificacao
      ? { ...sanitizedInput, docNumber: sanitizedInput.docNumber.replace(/\s+/g, '_').replace(/\//g, '-') }
      : sanitizedInput)
    return livrerPdf(pdfFatura, nome, null, input.action)
  }

  // ════════════════════════════════════════════════════════════════
  // DESIGN PDF V3
  // ════════════════════════════════════════════════════════════════
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageW = pdf.internal.pageSize.getWidth()   // 210mm
  const pageH = pdf.internal.pageSize.getHeight()   // 297mm

  // Document portugais : typographie portugaise, sans espace avant les deux-points (« Morada: »,
  // « NIF: »). Les libellés du générateur et les valeurs saisies suivent l'usage français
  // (« Morada : ») ; ils sont corrigés au moment d'écrire, une fois pour toutes. Les lignes déjà
  // coupées à la largeur ne peuvent que raccourcir (une espace en moins).
  if (locale === 'pt') {
    const ecrire = pdf.text.bind(pdf) as (texte: string | string[], ...suite: unknown[]) => typeof pdf
    pdf.text = ((texte: string | string[], ...suite: unknown[]) =>
      ecrire(Array.isArray(texte) ? texte.map(typographiePt) : typographiePt(texte), ...suite)) as unknown as typeof pdf.text
  }

  // ─── Modèle propre à Provence Pro (lib/pdf/modele-provence-pro.ts) ───
  // Seule sa fiche reçoit `modele: 'provence-pro'` : logo vectoriel centré en
  // haut de la première page, contenu décalé d'autant, filet rouge brique.
  // Pour toutes les autres sociétés, `pp` est faux et le rendu reste inchangé.
  const pp = input.modele === 'provence-pro'

  // ─── Couleurs spec ───
  const COLOR_TEXT = '#0D0D0D'
  const COLOR_TEXT_LIGHT = '#888888'
  const COLOR_BG_GRAY = '#F5F5F3'
  const COLOR_BORDER = '#E0E0DC'
  const COLOR_ACCENT = pp ? COULEUR_ACCENT_PROVENCE_PRO : '#E8A020'
  const COLOR_WHITE = '#FFFFFF'

  // ─── Marges (mm) ───
  const mL = 18.0
  const mR = 18.0
  const contentW = pageW - mL - mR  // ~174mm
  const xRight = pageW - mR          // 192mm
  let y = 0  // curseur vertical courant

  // ─── Helpers ───
  const dateLocaleStr = locale === 'pt' ? 'pt-PT' : 'fr-FR'
  const ptToMm = (pt: number) => pt / 2.835

  /**
   * Résout une date d'échéance de paiement depuis 3 formats possibles :
   *   1) ISO ("2026-06-15") — utilisée telle quelle
   *   2) Nombre de jours ("30", "60") — additionné à docDate
   *   3) Texte libre ("Comptant à réception", "30 jours") — extrait préfixe
   *      numérique, sinon affiche le texte tel quel
   * Sans ce helper, `new Date("Comptant à réception")` retourne « Invalid Date ».
   */
  // Helper partagé V2 + V3 — parse "X jours" / "X jours fin de mois" /
  // "Comptant à réception" / date ISO. Aligné art. L441-10 C. com.
  const formatPaymentDueDate = (raw: string): string =>
    sharedFormatPaymentDueDate(raw, docDate, dateLocaleStr)

  const drawHLine = (x1: number, yPos: number, x2: number, color = COLOR_BORDER, width = 0.18) => {
    pdf.setDrawColor(color); pdf.setLineWidth(width); pdf.line(x1, yPos, x2, yPos)
  }
  const drawVLine = (x: number, y1: number, y2: number, color = COLOR_BORDER, width = 0.18) => {
    pdf.setDrawColor(color); pdf.setLineWidth(width); pdf.line(x, y1, x, y2)
  }
  const checkPageBreak = (needed: number): boolean => {
    if (y + needed > pageH - 15) { pdf.addPage(); y = 18; return true }
    return false
  }

  // Fatura certifiée (InvoiceXpress) : « ATCUD:… » immédiatement au-dessus du QR (30 x 30 mm, à droite, loin des
  // bords), puis les 4 caractères de la signature et le programme certifié. Dessiné une fois, sur la dernière page
  // (FAQ de l'AT : QR sur la première ou la dernière page) ; les autres pages portent l'ATCUD à leur pied.
  let paginaCertificacao = 0
  const desenharBlocoCertificacao = (topo: number) => {
    if (!certificacao) return
    const lado = 30
    pdf.setFontSize(8); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(atcudImpresso(certificacao.atcud), xRight, topo + 3, { align: 'right' })
    pdf.addImage(certificacao.qrPng, 'PNG', xRight - lado, topo + 4.5, lado, lado)
    pdf.setFontSize(6.5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(mencaoProgramaCertificado(certificacao.hash4), xRight, topo + lado + 8.5, { align: 'right' })
    paginaCertificacao = pdf.getCurrentPageInfo().pageNumber
  }

  // ═══ 1. LOGO (coin haut-droit, bord droit aligné avec la fin de la ligne orange) ═══
  // Validation URL logo : 3 sources autorisées :
  //  1. Data URI image (data:image/png|jpeg|jpg|webp;base64,…) — embarqué dans
  //     profiles_artisan.logo_url, sans risque SSRF/XSS car contenu local.
  //     SVG REFUSÉ : peut contenir des scripts ou <foreignObject> malveillant.
  //  2. Blob URL (blob:…) — File API local, sans risque externe.
  //  3. HTTPS sur allowlist domaines (Supabase Storage, Vitfix CDN).
  //
  // Hotfix 04/05/2026 (post-audit) : ajout data: et blob: au check. Sans ça,
  // les logos stockés en data URI base64 dans profiles_artisan.logo_url étaient
  // rejetés silencieusement → logo disparu sur tous les PDF prod.
  const isProd = typeof process !== 'undefined' && process.env?.NODE_ENV === 'production'
  const ALLOWED_LOGO_DOMAINS = isProd
    ? ['supabase.co', 'supabase.io', 'vitfix.io', 'vitfix.pt']
    : ['supabase.co', 'supabase.io', 'vitfix.io', 'vitfix.pt', 'localhost', '127.0.0.1']
  const isLogoUrlAllowed = (url: string): boolean => {
    if (!url) return false
    // Data URI image (PNG/JPEG/WEBP/GIF), pas SVG (XSS vector)
    if (url.startsWith('data:image/')) {
      return /^data:image\/(png|jpe?g|webp|gif);(?:[a-z0-9-]+;)*base64,/i.test(url)
    }
    // Blob URL local (File API uploads)
    if (url.startsWith('blob:')) return true
    // HTTPS / HTTP sur allowlist domaines
    try {
      const parsed = new URL(url)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
      return ALLOWED_LOGO_DOMAINS.some(d => parsed.hostname === d || parsed.hostname.endsWith('.' + d))
    } catch {
      return false
    }
  }
  // Provence Pro : logo vectoriel centré, à la place du logo image en haut à droite.
  if (pp) dessinerLogoProvencePro(pdf, pageW)
  let logoUrl = pp ? null : await fetchFreshLogo()
  if (logoUrl && !isLogoUrlAllowed(logoUrl)) {
    if (process.env.NODE_ENV !== 'production') console.warn('[PDF V3] Logo URL rejected (not in allowlist)')
    logoUrl = null
  }
  if (logoUrl) {
    try {
      const logoImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => resolve(img)
        img.onerror = () => reject(new Error('Logo load failed'))
        img.src = logoUrl!
      })
      const canvas = document.createElement('canvas')
      const maxSize = 500
      const ratio = logoImg.width / logoImg.height
      canvas.width = Math.min(logoImg.width, maxSize)
      canvas.height = Math.round(canvas.width / ratio)
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.drawImage(logoImg, 0, 0, canvas.width, canvas.height)
        const logoData = canvas.toDataURL('image/png')
        // 23mm max box (65pt / 2.835)
        const logoMaxW = 23, logoMaxH = 23
        let lw = logoMaxW, lh = logoMaxH
        if (ratio > 1) { lh = lw / ratio } else { lw = lh * ratio }
        // Aligné à droite : bord droit du logo = pageW - mR (même axe que la ligne orange et les blocs)
        const logoX = pageW - mR - lw
        const logoY = 2.8
        pdf.addImage(logoData, 'PNG', logoX, logoY, lw, lh, undefined, COMPRESSION_PNG)
      }
    } catch {
      // pas de logo = on saute
    }
  }

  // ═══ 2. TITRE DOCUMENT (centré, contraint pour ne pas chevaucher le logo) ═══
  y = 25  // ~71pt du haut
  // Provence Pro : tout le contenu de la première page descend sous le logo centré.
  if (pp) y += DECALAGE_EN_TETE_PROVENCE_PRO_MM
  const displayDocNumber = ptFiscalData?.docNumber || docNumber
  // Le logo occupe ~23mm à droite (logoMaxW), placé à pageW - mR - lw.
  // Pour un titre centré sur pageW/2 sans chevauchement, on contraint la
  // largeur max à 2 × (pageW/2 - logoLeft) où logoLeft = pageW - mR - 23.
  // Soit titleMaxW = pageW - 2 × (mR + 23 + 5_buffer).
  const logoZoneW = 23 + 5 // logoMaxW + buffer visuel
  const titleMaxW = pageW - 2 * (mR + logoZoneW)
  pdf.setFontSize(16); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
  const rawTitle = docTitle || (docType === 'devis'
    ? (locale === 'pt' ? 'Orçamento' : 'Devis')
    : (locale === 'pt' ? 'Fatura' : 'Facture'))
  const safeTitle = sanitizeForHelvetica(rawTitle)
  // Réduit progressivement la taille de police jusqu'à ce que le titre tienne
  // sur 1 seule ligne dans la zone safe (sans chevaucher le logo).
  let titleSize = 16
  let titleLines = pdf.splitTextToSize(safeTitle, titleMaxW) as string[]
  while (titleLines.length > 1 && titleSize > 10) {
    titleSize -= 1
    pdf.setFontSize(titleSize)
    titleLines = pdf.splitTextToSize(safeTitle, titleMaxW) as string[]
  }
  pdf.text(titleLines, pageW / 2, y, { align: 'center' })
  // Hauteur ligne ~ size * 0.35mm + interligne
  y += titleLines.length * (titleSize * 0.4) + 2

  // Numéro document
  pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
  pdf.text(displayDocNumber, pageW / 2, y, { align: 'center' })
  y += 3

  // Label sous-type facture (méthode pro 2026) — mention légalement requise
  // pour acompte / situation / avoir :
  //  - acompte  : art. 289 CGI + BOFIP-TVA-DECLA-30-10-20 (TVA exigible à
  //               l'encaissement). Mention « FACTURE D'ACOMPTE » + N°X/Y si
  //               fractionnement (méthode pro BTP 2026).
  //  - situation: BOFIP BOI-TVA-CHAMP-10-30 §240 (chantier long, avancement %).
  //  - avoir    : BOI-TVA-DECLA-30-20-20-30 §70 + art. 272 CGI (rectification
  //               TVA collectée / déductible). Mention « AVOIR » + référence
  //               facture parente (méthode pro BTP 2026).
  // Standard et devis : aucun label additionnel.
  let subTypeLabel: string | null = null
  if (docType === 'facture' && factureSubType && factureSubType !== 'standard') {
    if (factureSubType === 'acompte') {
      const base = locale === 'pt' ? 'FATURA DE ADIANTAMENTO' : 'FACTURE D\'ACOMPTE'
      const ordreSuffix = (acompteOrdre && acompteTotal)
        ? (locale === 'pt' ? ` N.º ${acompteOrdre} de ${acompteTotal}` : ` N°${acompteOrdre} sur ${acompteTotal}`)
        : ''
      // Virgule décimale, comme le titre et les lignes de l'acompte (33,33 et non 33.33).
      const pctSuffix = acomptePourcentage != null ? ` — ${String(acomptePourcentage).replace('.', ',')}%` : ''
      // Mention du document source (méthode pro : un acompte référence toujours
      // la facture/le devis auquel il se rattache). Idem avoir → parentInvoiceNumber.
      // Le parent d'un acompte est un devis (série DEV-, ORC- au Portugal) ou une facture : le libellé le dit.
      const parentEstDevis = /^(?:DEV|ORC)-/i.test(String(parentInvoiceNumber || ''))
      const refLabel = locale === 'pt'
        ? (parentEstDevis ? 'sobre orçamento' : 'sobre fatura')
        : (parentEstDevis ? 'sur devis' : 'sur facture')
      const refSuffix = parentInvoiceNumber ? ` (${refLabel} ${parentInvoiceNumber})` : ''
      subTypeLabel = `${base}${ordreSuffix}${pctSuffix}${refSuffix}`
    } else if (factureSubType === 'situation') {
      subTypeLabel = `${locale === 'pt' ? 'FATURA DE SITUAÇÃO' : 'FACTURE DE SITUATION'}${situationNumber ? ` ${locale === 'pt' ? 'N.º' : 'N°'} ${situationNumber}` : ''}${situationAvancement != null ? ` — ${situationAvancement}%` : ''}`
    } else if (factureSubType === 'avoir') {
      const base = locale === 'pt' ? 'NOTA DE CRÉDITO' : 'AVOIR'
      subTypeLabel = parentInvoiceNumber
        ? `${base} ${locale === 'pt' ? 'sobre fatura' : 'sur facture'} ${parentInvoiceNumber}`
        : base
    }
  }
  if (subTypeLabel) {
    y += 2
    pdf.setFontSize(8); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(subTypeLabel, pageW / 2, y, { align: 'center' })
    y += 3
    // Pour les avoirs, on affiche aussi le motif d'annulation en petit gris
    // sous le label (preuve fiscale Code commerce L123-22).
    if (factureSubType === 'avoir' && avoirMotif) {
      pdf.setFontSize(7); pdf.setFont('helvetica', 'italic'); pdf.setTextColor(COLOR_TEXT_LIGHT)
      const motifLines = pdf.splitTextToSize(`${locale === 'pt' ? 'Motivo' : 'Motif'} : ${avoirMotif}`, pageW * 0.7) as string[]
      pdf.text(motifLines, pageW / 2, y, { align: 'center' })
      y += motifLines.length * 2.6 + 1
    }
  }

  // ── PT Fiscal: ATCUD + Hash ──
  if (ptFiscalData) {
    y += 1
    pdf.setFontSize(7); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#1D4ED8')
    pdf.text(ptFiscalData.atcudDisplay, pageW / 2, y, { align: 'center' })
    y += 3
    pdf.setFontSize(6); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
    pdf.text(`Hash: ${ptFiscalData.hashDisplay}`, pageW / 2, y, { align: 'center' })
    y += 3
  }

  // ═══ 3. LIGNE D'ACCENT OR ═══
  y += 1
  pdf.setFillColor(COLOR_ACCENT)
  pdf.rect(mL, y, contentW, ptToMm(3), 'F')  // ~1.06mm de haut
  y += ptToMm(3) + 5  // ~5mm gap

  // ═══ 4. BLOCS ÉMETTEUR & DESTINATAIRE ═══
  const gapBoxes = ptToMm(11)  // ~3.88mm gap
  const emBoxW = ptToMm(235.62)  // ~83.1mm
  const destBoxW = contentW - emBoxW - gapBoxes  // ~87mm
  const boxX_em = mL
  const boxX_dest = mL + emBoxW + gapBoxes
  const boxStartY = y
  const boxPadX = ptToMm(11)  // ~3.88mm padding intérieur
  const boxPadTop = ptToMm(12)  // ~4.23mm padding top (plus aéré)

  // ── Lignes de l'émetteur ──
  // Comme pour le destinataire, les mêmes lignes servent à mesurer l'encadré et à
  // le remplir. Avant, une adresse trop longue était rétrécie jusqu'à 8 pt puis
  // sortait de l'encadré sur la colonne du destinataire. Document portugais : elle
  // va à la ligne en 10 pt (demande de Frédéric du 28/11/2026). Document français :
  // rétrécie à 9 puis 8 pt comme avant, et à la ligne seulement au-delà. Le nom
  // n'était compté que sur 2 lignes (un 3e mangeait la marge, un 4e débordait).
  let ey = boxStartY + boxPadTop
  const emTx = boxX_em + boxPadX
  const emMaxW = emBoxW - boxPadX * 2

  pdf.setFontSize(10); pdf.setFont('helvetica', 'bold')
  const raisonSociale = raisonSocialeAvecForme(companyName, companyStatus, getStatusLabel(companyStatus, t))
  const nameLines = pdf.splitTextToSize(raisonSociale, emMaxW) as string[]
  pdf.setFont('helvetica', 'normal')
  const ligneAdresseEm = (texte: string): { lignes: string[]; taille: number } => {
    if (locale !== 'pt') {
      for (const taille of [10, 9, 8]) {
        pdf.setFontSize(taille)
        if (pdf.getTextWidth(texte) <= emMaxW) { pdf.setFontSize(10); return { lignes: [texte], taille } }
      }
      pdf.setFontSize(10)
    }
    return { lignes: pdf.splitTextToSize(texte, emMaxW) as string[], taille: 10 }
  }
  const lignesAdresseEm: Array<{ lignes: string[]; taille: number }> = []
  if (companyAddress) {
    const addrNorm = companyAddress !== companyAddress.toUpperCase() ? companyAddress : titleCaseAddress(companyAddress)
    const sp = splitAddress(addrNorm)
    lignesAdresseEm.push(ligneAdresseEm(`${locale === 'pt' ? 'Morada' : 'Adresse'} : ${sp.street}`))
    if (sp.city) lignesAdresseEm.push(ligneAdresseEm(`${locale === 'pt' ? 'Cidade' : 'Ville'} : ${sp.city}`))
  }
  // Cadre émetteur : identité et coordonnées. Registo / RCS-RM et capital social sont des mentions du pied
  // légal (FR : art. R. 123-237 C. com. ; PT : art. 171.º CSC), pas répétées ici (Frédéric, 28/11/2026).
  // Exception : l'alvará d'une entreprise de construction portugaise reste en vue (voir estAlvaraPt).
  const alvaraEncadre = locale === 'pt' && estAlvaraPt(companyRCS) ? mentionRegistoPt(companyRCS).replace(/\.$/, '') : ''
  // Coupé à la largeur du cadre comme la morada (un alvará avec classes et categorias dépasse une ligne)
  const lignesAlvara = alvaraEncadre ? ligneAdresseEm(alvaraEncadre) : null

  ey += ptToMm(18)  // label ÉMETTEUR
  // Nom : lignes réellement dessinées (2 étaient toujours réservées : un vide sous le cadre pour un nom court)
  ey += ptToMm(14) * nameLines.length + 1.5  // nom entreprise + espace après nom
  for (const { lignes } of lignesAdresseEm) ey += lignes.length * ptToMm(14)  // Adresse, Ville
  if (companyPhone) ey += ptToMm(14)
  if (companyEmail) ey += ptToMm(14)
  if (companySiret) ey += ptToMm(14)
  if (lignesAlvara) ey += lignesAlvara.lignes.length * ptToMm(14)
  if (tvaEnabled && tvaNumber) ey += ptToMm(14)
  if (companyAPE) ey += ptToMm(14)

  // ── Lignes du destinataire ──
  // La même liste sert à mesurer l'encadré et à le remplir. Avant, la mesure
  // comptait une seule ligne par adresse et oubliait la TVA intra de
  // l'autoliquidation (la fin du texte débordait sous l'encadré), et « Lieu : … »
  // n'était imprimé qu'avec une adresse d'intervention (l'information disparaissait).
  let dy2 = boxStartY + boxPadTop
  const destTx = boxX_dest + boxPadX
  const destMaxW = destBoxW - boxPadX * 2

  pdf.setFontSize(10); pdf.setFont('helvetica', 'bold')
  const destNomLignes = pdf.splitTextToSize(clientName || '---', destMaxW) as string[]
  pdf.setFont('helvetica', 'normal')
  // Chaque ligne est coupée à la largeur de l'encadré (Lieu, e-mail… longs ne
  // débordent plus à droite). `adresse` : dessinée en tableau de lignes comme avant.
  const lignesDest: Array<{ lignes: string[]; adresse: boolean }> = []
  const ajouterLigneDest = (texte: string, adresse = false) => {
    lignesDest.push({ lignes: pdf.splitTextToSize(texte, destMaxW) as string[], adresse })
  }
  // Ordre : Adresse → Ville → Intervention → Bât/Étage → Lieu → Tél → Email → SIRET → TVA intra
  if (clientAddress) {
    const sp = splitAddress(clientAddress)
    ajouterLigneDest(`${locale === 'pt' ? 'Morada' : 'Adresse'} : ${sp.street}`, true)
    if (sp.city) ajouterLigneDest(`${locale === 'pt' ? 'Cidade' : 'Ville'} : ${sp.city}`)
  }
  if (interventionAddress) {
    const sp = splitAddress(interventionAddress)
    ajouterLigneDest(`${locale === 'pt' ? 'Local' : 'Intervention'} : ${sp.street}`, true)
    if (sp.city) ajouterLigneDest(`${locale === 'pt' ? 'Cidade' : 'Ville'} : ${sp.city}`)
  }
  const batEtParts: string[] = []
  if (interventionBatiment) batEtParts.push(`${locale === 'pt' ? 'Edif.' : 'Bât.'} ${interventionBatiment}`)
  if (interventionEtage) batEtParts.push(`${locale === 'pt' ? 'Andar' : 'Étage'} ${interventionEtage}`)
  if (batEtParts.length > 0) ajouterLigneDest(batEtParts.join(' — '))
  if (interventionEspacesCommuns) {
    ajouterLigneDest(`${locale === 'pt' ? 'Local : Áreas comuns' : 'Lieu : Espaces communs'}, ${interventionEspacesCommuns}`)
  }
  if (interventionExterieur) {
    ajouterLigneDest(`${locale === 'pt' ? 'Local : Exterior' : 'Lieu : Extérieur'}, ${interventionExterieur}`)
  }
  if (clientPhone) ajouterLigneDest(`${locale === 'pt' ? 'Tel' : 'Tél'} : ${clientPhone}`)
  if (clientEmail) ajouterLigneDest(`${locale === 'pt' ? 'Email' : 'E-mail'} : ${clientEmail}`)
  if (clientSiret) ajouterLigneDest(`${locale === 'pt' ? 'NIF' : 'SIRET'} : ${clientSiret}`)
  // Autoliquidation BTP : n° TVA intra du preneur OBLIGATOIRE sur la facture
  // (art. 242 nonies A I-3° annexe II CGI). Champ saisi explicitement sinon
  // calcul auto depuis SIRET FR (algo officiel impots.gouv.fr).
  if (effectiveRegime === 'autoliquidation_btp') {
    const tvaIntraDest = tvaIntraPreneur || computeFrTvaIntra(clientSiret)
    if (tvaIntraDest) ajouterLigneDest(`${locale === 'pt' ? 'NIF intracom.' : 'TVA Intra.'} : ${tvaIntraDest}`)
  }

  dy2 += ptToMm(18)  // label DESTINATAIRE
  dy2 += destNomLignes.length * ptToMm(14) + 1.5  // nom client + espace après nom
  for (const l of lignesDest) dy2 += l.lignes.length * ptToMm(14)

  // Calculer la hauteur max et dessiner les encadrés
  const boxH = Math.max(ey, dy2) - boxStartY + boxPadTop
  pdf.setFillColor(COLOR_BG_GRAY); pdf.setDrawColor(COLOR_BORDER); pdf.setLineWidth(0.18)
  pdf.rect(boxX_em, boxStartY, emBoxW, boxH, 'FD')
  pdf.rect(boxX_dest, boxStartY, destBoxW, boxH, 'FD')

  // Émetteur
  let ey2 = boxStartY + boxPadTop
  pdf.setFontSize(7); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
  pdf.text(locale === 'pt' ? 'EMITENTE' : 'ÉMETTEUR', emTx, ey2)
  ey2 += ptToMm(18)
  pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
  pdf.text(nameLines, emTx, ey2)
  ey2 += nameLines.length * ptToMm(14) + 1.5  // léger espace après le nom
  pdf.setFontSize(10); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
  // Ordre : Adresse → Ville → Tél → Email → SIRET/NIF → Alvará (PT) → TVA → APE/CAE
  for (const { lignes, taille } of lignesAdresseEm) {
    pdf.setFontSize(taille)
    pdf.text(lignes.length > 1 ? lignes : lignes[0], emTx, ey2); ey2 += lignes.length * ptToMm(14)
    pdf.setFontSize(10)
  }
  // Helper : rendu d'une ligne d'identité avec ramping fontSize 10→9→8 si débordement
  // (évite que SIRET/RCS/TVA/APE/Email longs débordent à droite hors de l'encadré).
  const drawEmitterLine = (text: string) => {
    let fs = 10
    pdf.setFontSize(fs)
    if (pdf.getTextWidth(text) > emMaxW) { fs = 9; pdf.setFontSize(fs) }
    if (pdf.getTextWidth(text) > emMaxW) { fs = 8; pdf.setFontSize(fs) }
    if (pdf.getTextWidth(text) > emMaxW) { fs = 7; pdf.setFontSize(fs) }
    pdf.text(text, emTx, ey2); ey2 += ptToMm(14)
    pdf.setFontSize(10)
  }
  if (companyPhone) { drawEmitterLine(`${locale === 'pt' ? 'Tel' : 'Tél'} : ${companyPhone}`) }
  if (companyEmail) { drawEmitterLine(`${locale === 'pt' ? 'Email' : 'E-mail'} : ${companyEmail}`) }
  if (companySiret) { drawEmitterLine(`${locale === 'pt' ? 'NIF' : 'SIRET'} : ${companySiret}`) }
  if (lignesAlvara) {
    pdf.text(lignesAlvara.lignes.length > 1 ? lignesAlvara.lignes : lignesAlvara.lignes[0], emTx, ey2)
    ey2 += lignesAlvara.lignes.length * ptToMm(14)
  }
  if (tvaEnabled && tvaNumber) { drawEmitterLine(`${locale === 'pt' ? 'NIF intracom.' : 'TVA Intra.'} : ${tvaNumber}`) }
  if (companyAPE) { drawEmitterLine(`${locale === 'pt' ? 'CAE' : 'APE / NAF'} : ${companyAPE}`) }

  // Destinataire
  let dy3 = boxStartY + boxPadTop
  pdf.setFontSize(7); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
  pdf.text(locale === 'pt' ? 'DESTINATÁRIO' : 'DESTINATAIRE', destTx, dy3)
  dy3 += ptToMm(18)
  pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
  pdf.text(destNomLignes.length === 1 ? destNomLignes[0] : destNomLignes, destTx, dy3)
  dy3 += destNomLignes.length * ptToMm(14) + 1.5  // léger espace après le nom
  pdf.setFontSize(10); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
  for (const { lignes, adresse } of lignesDest) {
    pdf.text(adresse || lignes.length > 1 ? lignes : lignes[0], destTx, dy3); dy3 += lignes.length * ptToMm(14)
  }

  y = boxStartY + boxH + 4

  // ═══ 5. TABLEAU DES DATES ═══
  const dateBoxH = ptToMm(49)  // ~17.3mm
  const dateSepY = y + ptToMm(20)

  pdf.setFillColor(COLOR_BG_GRAY); pdf.setDrawColor(COLOR_BORDER); pdf.setLineWidth(0.18)
  pdf.rect(mL, y, contentW, dateBoxH, 'FD')

  const dateCols = docType === 'devis'
    ? [
        { label: locale === 'pt' ? 'DATA DE EMISSÃO' : 'DATE D\'ÉMISSION', value: docDate ? lireDateLocale(docDate).toLocaleDateString(dateLocaleStr) : '---' },
        { label: locale === 'pt' ? 'VALIDADE' : 'VALIDITÉ', value: docValidity ? `${docValidity} ${locale === 'pt' ? 'dias' : 'jours'}` : '---' },
        // Délai d'exécution + début du chantier : « À convenir » si vide
        // (cohérent : tant que rien n'est saisi, le devis ne fixe pas de date).
        // Sur un devis, prestationDate est la date de début du chantier saisie dans le formulaire (01/12/2026).
        { label: locale === 'pt' ? 'PRAZO DE EXECUÇÃO' : 'DÉLAI D\'EXÉCUTION', value: executionDelay || (locale === 'pt' ? 'A combinar' : 'À convenir') },
        { label: locale === 'pt' ? 'INÍCIO DA OBRA' : 'DÉBUT DES TRAVAUX', value: prestationDate ? lireDateLocale(prestationDate).toLocaleDateString(dateLocaleStr) : (locale === 'pt' ? 'A combinar' : 'À convenir') },
      ]
    : [
        { label: locale === 'pt' ? 'DATA DE EMISSÃO' : 'DATE D\'ÉMISSION', value: docDate ? lireDateLocale(docDate).toLocaleDateString(dateLocaleStr) : '---' },
        { label: locale === 'pt' ? 'DATA PRESTAÇÃO' : 'DATE PRESTATION', value: prestationDate ? lireDateLocale(prestationDate).toLocaleDateString(dateLocaleStr) : (locale === 'pt' ? 'A combinar' : 'À convenir') },
        { label: locale === 'pt' ? 'VENCIMENTO' : 'ÉCHÉANCE', value: formatPaymentDueDate(paymentDue) },
        { label: locale === 'pt' ? 'MODO PAGAMENTO' : 'MODE RÈGLEMENT', value: paymentMode || '---' },
      ]

  const colW = contentW / dateCols.length
  drawHLine(mL, dateSepY, xRight, COLOR_BORDER, 0.18)
  for (let i = 1; i < dateCols.length; i++) {
    drawVLine(mL + colW * i, y, y + dateBoxH, COLOR_BORDER, 0.18)
  }

  dateCols.forEach((c, i) => {
    const cx = mL + colW * i + colW / 2
    pdf.setFontSize(7); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
    pdf.text(c.label, cx, y + ptToMm(14), { align: 'center' })
  })
  dateCols.forEach((c, i) => {
    const cx = mL + colW * i + colW / 2
    pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(c.value, cx, dateSepY + ptToMm(17), { align: 'center' })
  })

  y += dateBoxH + 4

  // ═══ 6. TABLEAU PRESTATIONS (autoTable) ═══
  // Colonne TVA : visible en régime classique ET en autoliquidation BTP
  // (affichée à 0 % côté autoliq, voir showTvaColumn). En franchise 293 B,
  // colonne masquée — la mention textuelle « TVA non applicable, art. 293 B »
  // suffit (BOFiP BOI-TVA-DECLA-30-20 §50).
  const priceLabel = tvaEnabled ? t('devis.ht') : t('devis.ttc')
  // Colonne Remise : seulement si une ligne affichée porte une remise (lib/remise-commerciale.ts) ;
  // sinon tableau d'origine (documents sans remise rendus à l'identique).
  const showRemiseColumn = aUneRemiseDeLigne([
    ...(lines || []), ...(laborLines || []),
    ...(materialLinesEnabled === false ? [] : (materialLines || [])),
    ...(fraisLinesEnabled === false ? [] : (fraisLines || [])),
    ...(customTables || []).flatMap(tb => tb.lines || []),
  ].filter(l => l && (l.description || '').trim()))
  const libelleColonneRemise = locale === 'pt' ? 'Desconto' : 'Remise'
  const remiseHead = showRemiseColumn ? [libelleColonneRemise] : []
  // « Unidade » ne tient pas dans la colonne (8 % de la largeur) : coupé en « Unida / de ».
  const libelleColonneUnite = locale === 'pt' ? 'Unid.' : t('devis.unit')
  const tableHead = showTvaColumn
    ? [[t('devis.designation'), t('devis.qty'), libelleColonneUnite, `${t('devis.unitPrice')} ${priceLabel}`, ...remiseHead, `${localeFormats.taxLabel} %`, `${t('devis.total')} ${priceLabel}`]]
    : [[t('devis.designation'), t('devis.qty'), libelleColonneUnite, `${t('devis.unitPrice')} ${priceLabel}`, ...remiseHead, `${t('devis.total')} ${priceLabel}`]]

  // ═══ Méthode 100% pro 2026 : étapes en sub-rows distincts ═══
  // Pattern Codial / Mediabat / Onaya (BTP français premium) : au lieu d'agréger
  // motif + détail + N étapes dans UNE seule cellule autoTable (qui devient atomique
  // et bloque la pagination), chaque élément devient sa propre row autoTable :
  //
  //   parent  : motif + qté + unité + prix + TVA + total
  //   desc    : description complémentaire (lineDetail) — colonnes prix vides
  //   etape   : "N. {étape}" indentée — colonnes prix vides
  //
  // Bénéfice : autoTable peut paginer entre n'importe quelle sub-row → plus de gros
  // vide en bas de page. rowPageBreak:'avoid' continue à protéger chaque sub-row
  // individuelle (étape jamais coupée au milieu de son texte).
  type RowKind = 'parent' | 'desc' | 'etape'
  const colCount = (showTvaColumn ? 6 : 5) + (showRemiseColumn ? 1 : 0)
  const emptyCols = (text: string): string[] => {
    const r = Array(colCount).fill('')
    r[0] = text
    return r
  }

  const buildTableBody = (srcLines: ProductLine[]): { rows: any[][]; rowKinds: RowKind[] } => {
    const rows: any[][] = []
    const rowKinds: RowKind[] = []

    for (const l of srcLines.filter(l => l.description.trim())) {
      const unitStr = formatUnitForPdf(l.unit, l.customUnit)
      const cleanDesc = sanitizeForHelvetica(l.description.replace(/\s*\[[^\]]*\]/g, '').trim())
      const parts = cleanDesc.split('\n')
      const title = parts[0]
      let detail = parts.slice(1).join('\n').trim()

      // Strip étapes du detail si elles sont dupliquées (legacy : description peut
      // contenir les étapes jointes par ' → ').
      if (l.etapes && l.etapes.length > 0) {
        const sortedEtapes = [...l.etapes].sort((a, b) => a.ordre - b.ordre).filter(e => e.designation.trim())
        if (sortedEtapes.length > 0) {
          const arrowJoined = sortedEtapes.map(e => e.designation.trim()).join(' → ')
          if (detail === arrowJoined) detail = ''
          else if (detail.includes(arrowJoined)) detail = detail.replace(arrowJoined, '').trim()
        }
      }

      // 1. Row parent (motif + colonnes prix complètes)
      const parentRow: any[] = [title, String(l.qty), unitStr, localeFormats.currencyFormat(l.priceHT)]
      // Remise de la ligne (« -10 % », « -150,00 € ») : le total de la ligne est déjà net.
      if (showRemiseColumn) parentRow.push(texteRemiseLigne(l.remise, localeFormats.currencyFormat, mulMoney(l.qty || 0, l.priceHT || 0)))
      // Autoliquidation : TVA forcée à 0 % sur toutes les lignes (le donneur
      // d'ordre l'autoliquide). Le tvaRate state-side peut rester à 20/10 si
      // l'artisan a basculé en autoliq après saisie — on n'affiche jamais sa
      // valeur dans ce régime.
      if (showTvaColumn) {
        parentRow.push(effectiveRegime === 'autoliquidation_btp' ? '0 %' : `${l.tvaRate}%`)
      }
      parentRow.push(localeFormats.currencyFormat(l.totalHT))
      rows.push(parentRow)
      rowKinds.push('parent')

      // 2. Row détail (continuation du motif si multi-ligne dans description)
      if (detail) {
        rows.push(emptyCols(detail))
        rowKinds.push('desc')
      }

      // 3. Row description complémentaire (lineDetail)
      const lineDetail = sanitizeForHelvetica((l.lineDetail || '').trim())
      if (lineDetail) {
        rows.push(emptyCols(lineDetail))
        rowKinds.push('desc')
      }

      // 4. Rows étapes (1 row par étape, numérotées) — descriptives uniquement, pas de prix
      if (l.etapes && l.etapes.length > 0) {
        const sortedEtapes = [...l.etapes].sort((a, b) => a.ordre - b.ordre).filter(e => e.designation.trim())
        sortedEtapes.forEach((e, i) => {
          const etapeText = `${i + 1}. ${sanitizeForHelvetica(e.designation)}`
          rows.push(emptyCols(etapeText))
          rowKinds.push('etape')
        })
      }
    }

    if (rows.length === 0) {
      rows.push(emptyCols(t('devis.noLinesMessage')))
      rowKinds.push('parent')
    }
    return { rows, rowKinds }
  }

  // Mesure la hauteur de la 1re row (parent) pour décider du saut de page avant
  // un nouveau label de section. Avec le refactor sub-rows, la parent row est
  // beaucoup plus petite (juste le motif sur 1-2 lignes) → moins d'espace requis →
  // plus de chance de remplir la fin de page courante avec au moins le début de la
  // nouvelle section.
  const partDesignation = showRemiseColumn ? 0.30 : 0.35
  const descColW = contentW * partDesignation - 6 // largeur utile colonne Désignation
  const measureRowHeight = (l: ProductLine): number => {
    const cleanDesc = sanitizeForHelvetica(l.description.replace(/\s*\[[^\]]*\]/g, '').trim())
    const title = cleanDesc.split('\n')[0]
    pdf.setFontSize(10)
    const dims = pdf.getTextDimensions(title, { maxWidth: descColW })
    const minBody = ptToMm(22) // minCellHeight body
    return Math.max(minBody, dims.h + 5)
  }

  const colStyles: Record<number, { cellWidth: number; halign: string }> = {}
  const headColStyles: Record<number, { halign: string }> = {}
  if (!showRemiseColumn) {
    // Disposition d'origine (documents sans remise de ligne).
    colStyles[0] = { cellWidth: contentW * 0.35, halign: 'left' }
    colStyles[1] = { cellWidth: contentW * 0.07, halign: 'center' }
    colStyles[2] = { cellWidth: contentW * 0.08, halign: 'center' }
    colStyles[3] = { cellWidth: contentW * 0.19, halign: 'center' }
    if (showTvaColumn) {
      colStyles[4] = { cellWidth: contentW * 0.10, halign: 'center' }
      colStyles[5] = { cellWidth: contentW * 0.21, halign: 'right' }
    } else {
      colStyles[4] = { cellWidth: contentW * 0.31, halign: 'right' }
    }
  } else {
    // Colonne Remise après le prix unitaire : 14 % (24,4 mm), corps en 8,5 pt (didParseCell) pour qu'une
    // remise « -123 456,78 € » tienne sur une ligne (sinon autoTable la coupe à l'espace des milliers).
    colStyles[0] = { cellWidth: contentW * 0.30, halign: 'left' }
    colStyles[1] = { cellWidth: contentW * 0.07, halign: 'center' }
    colStyles[2] = { cellWidth: contentW * 0.08, halign: 'center' }
    colStyles[3] = { cellWidth: contentW * 0.15, halign: 'center' }
    colStyles[4] = { cellWidth: contentW * 0.14, halign: 'center' }
    if (showTvaColumn) {
      colStyles[5] = { cellWidth: contentW * 0.09, halign: 'center' }
      colStyles[6] = { cellWidth: contentW * 0.17, halign: 'right' }
    } else {
      colStyles[5] = { cellWidth: contentW * 0.26, halign: 'right' }
    }
  }
  for (const [index, style] of Object.entries(colStyles)) {
    headColStyles[Number(index)] = { halign: Number(index) === 0 ? 'left' : style.halign }
  }

  const renderTable = (
    body: any[][],
    startY: number,
    sectionName?: string,
    rowKinds?: RowKind[],
  ) => {
    // PAGINATION TABLE — fix bug 04/05/2026 (rapport audit utilisateur)
    //
    // Évolution :
    //   v1 (PR #110) : showHead:'everyPage' + post-process pour effacer head
    //                  orphelin (page sans row parent). Mais quand un nouveau
    //                  parent apparaissait sur la page d'overflow (cas CUISINE
    //                  ligne 1 sur page 3 + ligne 2 page 4), le head était
    //                  redessiné en top de page 4 sans label de section visible
    //                  → head dupliqué à l'œil, trompeur pour le client.
    //   v2 (ici)     : showHead:'firstPage'. Head dessiné uniquement sur la
    //                  première page de chaque table. Les rows de continuation
    //                  (desc/etape ET nouveaux parents) coulent sans head
    //                  dupliqué. autoTable préserve l'alignement des colonnes
    //                  entre pages, donc les valeurs (qty/unit/price/tva/total)
    //                  restent lisibles colonne par colonne sans header répété.
    //                  C'est le comportement « 1 head par table », typo classique
    //                  utilisée par Stripe Invoicing, Pennylane, Tipee.
    const startPageNum = pdf.getNumberOfPages()
    autoTable(pdf, {
      head: tableHead,
      body,
      startY,
      // top: 12mm sur pages overflow = marge top standard PDF (10mm) + 2mm
      // de respiration. Body coule directement depuis y=12 (pas de head sur
      // pages d'overflow).
      margin: { left: mL, right: mR, top: 12 },
      // 'firstPage' : head dessiné uniquement sur la première page de la
      // table. Évite le head dupliqué + orphelin sur pages d'overflow.
      showHead: 'firstPage',
      theme: 'plain',
      rowPageBreak: 'avoid',
      headStyles: {
        fillColor: [13, 13, 13],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
        cellPadding: { top: 3, bottom: 3, left: 3, right: 3 },
        halign: 'left',
        // Réduit de 29pt → 16pt pour densifier le tableau sans creuser de blanc
        // entre le head et la 1re ligne. Suffit pour fontSize 8 + paddings 3+3.
        minCellHeight: ptToMm(16),
      },
      bodyStyles: {
        fontSize: 10,
        cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 },
        textColor: [13, 13, 13],
        lineWidth: 0,
        // Réduit de 32pt → 22pt : minimum pour 1 ligne fontSize 10 + paddings.
        // Plus dense visuellement, gagne ~3mm par ligne single-line.
        minCellHeight: ptToMm(22),
        // Fond gris uniforme pour toutes les lignes (pas d'alternance blanc/gris
        // qui rendait incohérentes les sections multi-lignes comme CUISINE).
        fillColor: [245, 245, 243],
      },
      columnStyles: colStyles as any,
      tableLineColor: [224, 224, 220],
      tableLineWidth: 0,
      didParseCell: (data: any) => {
        if (data.section === 'head' && headColStyles[data.column.index]) {
          data.cell.styles.halign = headColStyles[data.column.index].halign
        }
        if (data.section === 'body') {
          const lastCol = colCount - 1
          const kind: RowKind | undefined = rowKinds?.[data.row.index]
          // Style des sub-rows (description et étapes) : police plus petite,
          // padding compact, indentation à gauche pour bien distinguer la
          // hiérarchie visuelle parent / enfant.
          if (kind === 'desc') {
            // Alignement pixel-perfect : même cellPadding.left (3) que la row parent
            // pour que la description commence exactement sous le motif. La
            // différenciation visuelle est assurée par fontSize 9 + italique +
            // couleur gris foncé (#555).
            data.cell.styles.fontSize = 9
            data.cell.styles.fontStyle = 'italic'
            data.cell.styles.textColor = [85, 85, 85]
            data.cell.styles.minCellHeight = 0
            data.cell.styles.cellPadding = { top: 1, bottom: 1, left: 3, right: 3 }
          } else if (kind === 'etape') {
            // Alignement pixel-perfect : même cellPadding.left que parent. La
            // numérotation "1." "2." "3." en début de texte indique déjà la
            // hiérarchie d'étape, pas besoin d'indentation supplémentaire.
            data.cell.styles.fontSize = 9
            data.cell.styles.textColor = [40, 40, 40]
            data.cell.styles.minCellHeight = 0
            data.cell.styles.cellPadding = { top: 1, bottom: 1, left: 3, right: 3 }
          } else if (kind === 'parent' || !kind) {
            // Total HT en gras (dernière colonne) — uniquement sur les rows parent
            if (data.column.index === lastCol) {
              data.cell.styles.fontStyle = 'bold'
            }
            // Colonne Remise : 8,5 pt pour tenir sur une ligne (voir colStyles).
            if (showRemiseColumn && data.column.index === 4) {
              data.cell.styles.fontSize = 8.5
            }
          }
        }
      },
    })

    // Pas de post-process : avec showHead:'firstPage', autoTable ne dessine
    // le head que sur la 1re page → aucun head orphelin à effacer, aucun
    // label "(suite)" à ajouter. Les rows de continuation coulent naturellement
    // sous y=12 (margin.top). startPageNum reste tracké pour debug futur.
    void startPageNum
  }

  const drawSectionLabel = (label: string) => {
    // Léger espace au-dessus du label pour respirer après la section précédente
    y += ptToMm(2)
    pdf.setFontSize(9); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(label, mL, y + ptToMm(10))
    // Espace entre le label et le head du tableau (1.5 mm de plus qu'avant)
    y += ptToMm(17)
  }

  // Dynamic-section mode : noms personnalisés (linesName/materialLinesName/fraisLinesName), masquage doux
  // (materialLinesEnabled/fraisLinesEnabled) et tables custom additionnelles (customTables).
  const defaultLaborLabel = locale === 'pt' ? 'Mão de obra' : "Main d'œuvre"
  const defaultMaterialLabel = locale === 'pt' ? 'Materiais' : 'Matériaux'
  const defaultFraisLabel = locale === 'pt' ? 'Despesas acessórias' : 'Frais annexes'

  type RenderedSection = { name: string; rows: ProductLine[] }
  const sections: RenderedSection[] = []

  // Helper : une ligne est "remplie" si sa description (après trim) est non-vide.
  // Nullish-safe : si `l` ou `l.description` est manquant (cas localStorage
  // corrompu ou migration partielle), on ne throw pas — on considère la
  // ligne comme vide. Avant ce guard, une ligne {description: undefined}
  // faisait throw `l.description.trim is not a function` → PDF en erreur
  // OU section silencieusement ignorée selon le path.
  const hasFilled = (arr: ProductLine[] | undefined): boolean =>
    Array.isArray(arr) && arr.some(l => l && typeof l.description === 'string' && l.description.trim().length > 0)

  if (hasFilled(laborLines)) {
    sections.push({ name: linesName || defaultLaborLabel, rows: laborLines as ProductLine[] })
  }
  if (materialLinesEnabled !== false && hasFilled(materialLines)) {
    sections.push({ name: materialLinesName || defaultMaterialLabel, rows: materialLines as ProductLine[] })
  }
  if (fraisLinesEnabled !== false && hasFilled(fraisLines)) {
    sections.push({ name: fraisLinesName || defaultFraisLabel, rows: fraisLines as ProductLine[] })
  }
  if (customTables && customTables.length > 0) {
    for (const ct of customTables) {
      if (ct && hasFilled(ct.lines)) {
        sections.push({ name: ct.name || (locale === 'pt' ? 'Secção' : 'Section'), rows: ct.lines as ProductLine[] })
      }
    }
  }

  if (sections.length > 1) {
    // Méthode pro : mesure RÉELLE de la 1re ligne via pdf.getTextDimensions
    // (au lieu d'estimer avec une formule chars/mm imprécise). Garantit que le
    // saut de page se déclenche au mm près — pas d'orphelin ET pas de gros vide.
    // Couple "label + head + 1re ligne" = équivalent du "Keep with next" Word.
    const labelH = 6
    const headH = 12
    for (const s of sections) {
      const firstRowH = s.rows.length > 0 ? measureRowHeight(s.rows[0]) : ptToMm(22)
      const minNeeded = labelH + headH + firstRowH + 2 // +2mm marge sécurité
      checkPageBreak(minNeeded)
      drawSectionLabel(s.name)
      // Passe le sectionName pour que renderTable puisse redessiner le titre
      // "(suite)" sur les pages débordées via didDrawPage.
      const built = buildTableBody(s.rows)
      renderTable(built.rows, y, s.name, built.rowKinds)
      y = (pdf as any).lastAutoTable.finalY + ptToMm(10)
    }
  } else if (sections.length === 1) {
    // Une seule section : rendu sans label de section (comportement historique)
    const built = buildTableBody(sections[0].rows)
    renderTable(built.rows, y, undefined, built.rowKinds)
  } else {
    // Aucune des sections enrichies n'a de contenu → fallback sur le tableau "lines" classique
    const built = buildTableBody(lines)
    renderTable(built.rows, y, undefined, built.rowKinds)
  }

  y = (pdf as any).lastAutoTable.finalY

  // ═══ 7. SOUS-TOTAL + TVA ═══
  // Pre-calcul du nombre de taux TVA distincts pour estimer la hauteur du bloc
  // totaux et éviter qu'il déborde sur les mentions légales / le footer (bug
  // visible : TOTAL TTC clippé en bas de page sur devis multi-sections).
  const tvaRatesPreview = showTva
    ? new Set(
        (sections.length > 0 ? sections.flatMap(s => s.rows) : lines)
          .filter(l => l.description.trim() && l.tvaRate > 0)
          .map(l => l.tvaRate),
      )
    : new Set<number>()
  const stH = ptToMm(27)
  const totH = ptToMm(27)
  // Remise commerciale globale : « Remise commerciale (5 %) » puis « Total HT net ».
  const avecRemiseGlobale = !!remiseGlobale && remiseGlobale.montantHT !== 0
  // Base de la remise différente du sous-total (facture de solde : acomptes déduits) : on l'indique.
  let mentionBaseRemise = ''
  if (avecRemiseGlobale && remiseGlobale?.base !== undefined && remiseGlobale.base !== (totalHTBrut ?? subtotalHT)) {
    // Valeur absolue : sur l'avoir d'une facture de solde, la base est négative.
    const base = localeFormats.currencyFormat(Math.abs(remiseGlobale.base))
    mentionBaseRemise = locale === 'pt'
      ? `sobre ${base} de trabalhos, antes dos adiantamentos`
      : `sur ${base} de travaux, avant acomptes déduits`
  }
  const totalsBlockH =
    stH +                                // Sous-total HT
    (avecRemiseGlobale ? 12 : 0) +       // Remise commerciale + Total HT net
    (mentionBaseRemise ? 4 : 0) +        // Base de la remise (facture de solde)
    tvaRatesPreview.size * 6 +           // 1 ligne par taux TVA (>0%)
    (discount ? 6 : 0) +                 // Remise (si présente)
    4 +                                  // Gap entre sous-total et TOTAL
    totH +                               // Bloc TOTAL TTC / TOTAL NET
    6                                    // Marge basse après TOTAL
  // checkPageBreak avant le bloc totaux : si pas la place sur la page courante,
  // on saute à la page suivante (sinon collision avec footer + mentions légales).
  checkPageBreak(totalsBlockH)
  pdf.setFillColor(COLOR_BG_GRAY); pdf.setDrawColor(COLOR_BORDER); pdf.setLineWidth(0.18)
  pdf.rect(mL, y, contentW, stH, 'FD')

  // Mention légale courte dans la barre sous-total : selon régime, on indique
  // l'absence de TVA et la base réglementaire (franchise 293 B vs autoliquidation
  // 283-2 nonies). En régime classique, rien.
  if (regimeLegalMention) {
    pdf.setFontSize(7.5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
    pdf.text(regimeLegalMention, mL + boxPadX, y + stH / 2 + 1)
  }

  pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
  const stLabel = showTva ? (locale === 'pt' ? 'Subtotal s/IVA' : 'Sous-total HT') : (locale === 'pt' ? 'Subtotal' : 'Sous-total')
  pdf.text(stLabel, xRight - 60, y + stH / 2 + 1)
  pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
  // Document remisé : la barre porte le HT avant remise, le HT net suit la ligne de remise.
  const sousTotalAffiche = avecRemiseGlobale ? (totalHTBrut ?? subtotalHT) : subtotalHT
  pdf.text(localeFormats.currencyFormat(sousTotalAffiche), xRight - boxPadX, y + stH / 2 + 1, { align: 'right' })

  y += stH

  if (avecRemiseGlobale && remiseGlobale) {
    // Libellés 15 mm plus à gauche que les lignes TVA : « Remise commerciale (x %) » est trop long
    // pour tenir avant un montant à cinq chiffres.
    const xLibelleRemise = xRight - 75
    pdf.setFillColor(COLOR_WHITE)
    pdf.rect(mL + contentW / 2, y, contentW / 2, 12, 'F')
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(sanitizeForHelvetica(remiseGlobale.libelle), xLibelleRemise, y + 4)
    pdf.text(localeFormats.currencyFormat(-remiseGlobale.montantHT), xRight - boxPadX, y + 4, { align: 'right' })
    y += 6
    // Facture de solde : la remise porte sur les travaux, les acomptes déduits viennent après.
    if (mentionBaseRemise) {
      pdf.setFillColor(COLOR_WHITE)
      pdf.rect(mL + contentW / 2, y, contentW / 2, 4, 'F')
      pdf.setTextColor(COLOR_TEXT_LIGHT)
      // Police réduite au besoin pour tenir entre le libellé et la marge droite.
      const texteBase = sanitizeForHelvetica(mentionBaseRemise)
      let taille = 7.5
      pdf.setFontSize(taille)
      while (taille > 5.5 && pdf.getTextWidth(texteBase) > xRight - xLibelleRemise) {
        taille -= 0.5
        pdf.setFontSize(taille)
      }
      pdf.text(texteBase, xLibelleRemise, y + 2.5)
      pdf.setFontSize(9); pdf.setTextColor(COLOR_TEXT)
      y += 4
    }
    pdf.setFont('helvetica', 'bold')
    const libellesNet = locale === 'pt' ? { ht: 'Total s/IVA líquido', net: 'Total líquido' } : { ht: 'Total HT net', net: 'Total net' }
    const netLabel = showTva ? libellesNet.ht : libellesNet.net
    pdf.text(netLabel, xLibelleRemise, y + 4)
    pdf.text(localeFormats.currencyFormat(subtotalHT), xRight - boxPadX, y + 4, { align: 'right' })
    y += 6
  }

  // Détail TVA par taux — single source of truth : on utilise tvaBreakdown
  // calculé par le form (avec arrondi BOFiP par taux après agrégation des
  // bases). Élimine le drift form ↔ PDF observé sur 50+ lignes.
  // Fallback : si pas de tvaBreakdown fourni (legacy callers), on recalcule
  // avec la même logique d'arrondi par taux.
  if (showTva) {
    let breakdown: Array<{ rate: number; base: number; amount: number }> = []
    if (tvaBreakdownInput && tvaBreakdownInput.length > 0) {
      breakdown = tvaBreakdownInput
    } else {
      const tvaByRate = new Map<number, { base: number; amount: number }>()
      const allTvaLines: ProductLine[] = sections.length > 0
        ? sections.flatMap(s => s.rows)
        : lines
      allTvaLines.filter(l => l.description.trim()).forEach(l => {
        const cur = tvaByRate.get(l.tvaRate) || { base: 0, amount: 0 }
        // Base = somme HT par taux, arrondi à chaque ajout (anti-drift IEEE)
        cur.base = Math.round((cur.base + (l.totalHT || 0)) * 100) / 100
        tvaByRate.set(l.tvaRate, cur)
      })
      // Calcul amount = base × taux / 100 UNE FOIS par taux (pas par ligne)
      tvaByRate.forEach((v, rate) => {
        v.amount = Math.round(v.base * rate) / 100
      })
      breakdown = Array.from(tvaByRate.entries())
        .map(([rate, { base, amount }]) => ({ rate, base, amount }))
        .sort((a, b) => b.rate - a.rate)
    }
    breakdown.forEach(({ rate, base, amount }) => {
      if (rate === 0) return
      pdf.setFillColor(COLOR_WHITE)
      pdf.rect(mL + contentW / 2, y, contentW / 2, 6, 'F')
      pdf.setFontSize(8); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
      const tvaPrefix = locale === 'pt' ? 'IVA' : 'TVA'
      const tvaSep = locale === 'pt' ? 's/' : 'sur'
      pdf.text(`${tvaPrefix} ${rate}% ${tvaSep} ${localeFormats.currencyFormat(base)}`, xRight - 60, y + 4)
      pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
      pdf.text(localeFormats.currencyFormat(amount), xRight - boxPadX, y + 4, { align: 'right' })
      y += 6
    })
  }

  // Remise — extrait le montant numérique pour le déduire du TOTAL.
  // Format accepté : "100", "100€", "100 €", "100,50 €", "100.50".
  // Si parse échoue (chaîne libre type "Remise commerciale"), on n'applique
  // pas de déduction (juste l'affichage informatif — comportement legacy).
  let discountAmount = 0
  if (discount) {
    const parsed = parseFloat(String(discount).replace(',', '.').replace(/[^\d.-]/g, ''))
    if (Number.isFinite(parsed) && parsed > 0) discountAmount = parsed
    pdf.setFillColor(COLOR_WHITE)
    pdf.rect(mL + contentW / 2, y, contentW / 2, 6, 'F')
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(locale === 'pt' ? 'Desconto' : 'Remise', xRight - 60, y + 4)
    pdf.setFont('helvetica', 'bold')
    pdf.text(`-${discount}`, xRight - boxPadX, y + 4, { align: 'right' })
    y += 6
  }

  // ═══ 8. BLOC TOTAL NET ═══
  y += 4

  // Le TOTAL affiché DÉDUIT effectivement la remise — sinon le client lit
  // "Remise -500€" puis "TOTAL 12 500€" alors qu'il devrait payer 12 000€
  // (bug audit 03/05/2026 finding CRITIQUE #6 + ÉLEVÉ).
  // NB : pas de Math.max(0, …) — un avoir (note de crédit) a un total négatif
  // par construction (cf. Task #1 intégration mode AVOIR BTP).
  const totalRaw = showTva ? totalTTC : subtotalHT
  const totalVal = Math.round((totalRaw - discountAmount) * 100) / 100
  const totBoxX = boxX_dest
  const totBoxW = destBoxW
  // totH déjà déclaré plus haut (estimation totalsBlockH)

  pdf.setFillColor(COLOR_BG_GRAY)
  pdf.rect(totBoxX, y, totBoxW, totH, 'F')
  pdf.setFontSize(12); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
  const totalLabel = showTva ? (locale === 'pt' ? 'TOTAL c/IVA' : 'TOTAL TTC') : (locale === 'pt' ? 'TOTAL' : 'TOTAL NET')
  pdf.text(totalLabel, totBoxX + boxPadX, y + totH / 2 + 1.5)
  pdf.text(localeFormats.currencyFormat(totalVal), totBoxX + totBoxW - boxPadX, y + totH / 2 + 1.5, { align: 'right' })

  y += totH + 6

  // ═══ 9. CONDITIONS + BON POUR ACCORD + ACOMPTES (devis) ou RÈGLEMENT (facture) ═══
  // Pré-calcul de la hauteur réelle du bloc CONDITIONS+SIGNATURE pour éviter
  // que le bloc déborde en bas de page (CRITIQUE audit). Le bloc gris de
  // signature s'étend sur toute la hauteur du contenu Conditions ; une longue
  // liste de pénalités/escompte/notes peut le pousser au-delà des mentions
  // légales. checkPageBreak dynamique selon longueur réelle.
  if (docType === 'devis') {
    const condX = mL
    const condW = emBoxW
    const sigX = boxX_dest
    const sigW = destBoxW

    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    const validityStr = docValidity ? `${docValidity} ${locale === 'pt' ? 'dias' : 'jours'}` : `30 ${locale === 'pt' ? 'dias' : 'jours'}`
    const condTextLines = [
      t('devis.pdf.validityCondition').replace('{validity}', validityStr),
      ...(executionDelay ? [t('devis.pdf.executionDelayCondition').replace('{delay}', executionDelay)] : []),
      t('devis.pdf.amendmentClause'),
      ...(paymentMode ? [t('devis.pdf.paymentModeCondition').replace('{mode}', paymentMode)] : []),
      ...(paymentCondition ? [paymentCondition] : []),
      ...(penaltyRate ? [`${locale === 'pt' ? 'Penalidades por atraso' : 'Pénalités de retard'} : ${penaltyRate}`] : []),
      ...(recoveryFee && clientType !== 'particulier'
        ? [`${locale === 'pt' ? 'Indemnização forfetária por despesas de cobrança' : 'Indemnité forfaitaire de recouvrement'} : ${recoveryFee}`]
        : []),
    ]
    // RIB rendu comme bloc distinct sous les notes (bug 04/05/2026 : avant
    // l'IBAN était une ligne au milieu des conditions, peu lisible et peu pro).
    // Aujourd'hui : label gras « RIB & coordonnées bancaires » + IBAN + BIC,
    // chargé depuis le profil paramètres entreprise.
    const ribTitle = locale === 'pt' ? 'IBAN & dados bancários' : 'RIB & coordonnées bancaires'
    const ribLines: string[] = []
    if (iban) ribLines.push(`IBAN : ${iban}`)
    if (bic) ribLines.push(`BIC : ${bic}`)

    // ── Pré-mesure CÔTÉ GAUCHE — CONDITIONS + notes + RIB ──
    let leftColH = 12 // titre CONDITIONS + gap
    condTextLines.forEach(line => {
      const wrapped = pdf.splitTextToSize(line, condW - 4)
      leftColH += wrapped.length * ptToMm(13)
    })
    if (notes) {
      const noteWrappedMeasure = pdf.splitTextToSize(notes, condW - 4)
      leftColH += 2 + noteWrappedMeasure.length * ptToMm(13)
    }
    if (ribLines.length > 0) {
      leftColH += 6 + ptToMm(13) + ribLines.length * ptToMm(13)
    }

    // ── Pré-mesure CÔTÉ DROIT — BON POUR ACCORD (hauteur naturelle) ──
    // Bug 06/05/2026 : avant, sigContentH était forcé à max(leftColH, 46).
    // Conséquence : ajouter le RIB côté gauche étirait artificiellement la
    // signature côté droit, ce qui poussait le bloc ÉCHÉANCIER DE PAIEMENT
    // (rendu juste sous la signature) hors de la page → saut de page parasite.
    // Fix : la signature a sa propre hauteur naturelle, indépendante de la
    // colonne gauche. Les deux colonnes ne se synchronisent qu'au départ
    // (condStartY) et à l'arrivée (y final = max des deux bas).
    const approvalText = locale === 'pt'
      ? 'Orçamento recebido antes da execução dos trabalhos, lido e aprovado, bom para acordo.'
      : 'Devis reçu avant exécution des travaux, lu et approuvé, bon pour accord.'
    const appWrappedMeasure = pdf.splitTextToSize(approvalText, sigW - boxPadX * 2)
    let sigNaturalH = 12 + appWrappedMeasure.length * ptToMm(13) + 4
    if (signatureData) {
      const sigImgW_m = sigW - boxPadX * 2 - 10
      const sigImgH_m = sigImgW_m * (140 / 400)
      sigNaturalH += sigImgH_m + 2 + 8 + 5 // image + signataire + timestamp + hash/eIDAS
    } else {
      sigNaturalH += ptToMm(18) + ptToMm(13) // Date placeholder + ligne Signature
    }
    sigNaturalH += 4 // marge basse interne au bloc gris
    const sigBoxH = Math.max(sigNaturalH, 46)

    // ── Pré-mesure CÔTÉ DROIT BAS — ÉCHÉANCIER DE PAIEMENT ──
    const validAcomptes = (acomptesEnabled && acomptes.length > 0)
      ? acomptes.filter(ac => ac.pourcentage > 0)
      : []
    const acBlockH = validAcomptes.length > 0
      ? 12 + validAcomptes.length * ptToMm(13) + 4
      : 0

    // Hauteur totale = max des deux colonnes. Single page-break check pour
    // garder l'ensemble cohérent (CONDITIONS et BON POUR ACCORD démarrent
    // toujours à la même y). +6 mm de marge sécurité.
    const rightColH = sigBoxH + (acBlockH > 0 ? 4 + acBlockH : 0)
    const bothColsH = Math.max(leftColH, rightColH)
    checkPageBreak(bothColsH + 6)

    const condStartY = y
    pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(locale === 'pt' ? 'CONDIÇÕES' : 'CONDITIONS', condX, condStartY + 5)
    let cy = condStartY + 12

    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    condTextLines.forEach(line => {
      const wrapped = pdf.splitTextToSize(line, condW - 4)
      pdf.text(wrapped, condX, cy)
      cy += wrapped.length * ptToMm(13)
    })
    if (notes) {
      cy += 2
      pdf.setFont('helvetica', 'italic')
      const noteWrapped = pdf.splitTextToSize(notes, condW - 4)
      pdf.text(noteWrapped, condX, cy)
      cy += noteWrapped.length * ptToMm(13)
    }
    // ── RIB & coordonnées bancaires (sous les notes, colonne gauche) ──
    // Style aligné sur les autres section headers : UPPERCASE + fontSize 9.5
    // (= même hiérarchie que « BON POUR ACCORD » dans le bloc droit symétrique).
    if (ribLines.length > 0) {
      cy += 6
      pdf.setFontSize(9.5); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
      pdf.text(ribTitle.toUpperCase(), condX, cy)
      cy += ptToMm(13)
      pdf.setFontSize(9); pdf.setFont('helvetica', 'normal')
      ribLines.forEach(line => {
        pdf.text(line, condX, cy)
        cy += ptToMm(13)
      })
    }

    // ── BON POUR ACCORD (côté droit, hauteur naturelle) ──
    pdf.setFillColor(COLOR_BG_GRAY); pdf.setDrawColor(COLOR_BORDER); pdf.setLineWidth(0.18)
    pdf.rect(sigX, condStartY, sigW, sigBoxH, 'FD')

    pdf.setFontSize(9.5); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(locale === 'pt' ? 'ACEITAÇÃO DO ORÇAMENTO' : 'BON POUR ACCORD', sigX + boxPadX, condStartY + 5)

    let sy = condStartY + 12
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    const appWrapped = pdf.splitTextToSize(approvalText, sigW - boxPadX * 2)
    pdf.text(appWrapped, sigX + boxPadX, sy)
    sy += appWrapped.length * ptToMm(13) + 4

    if (signatureData) {
      try {
        const sigImgDataUrl = await svgToImageDataUrl(signatureData.svg_data, 400, 140)
        const sigImgW = sigW - boxPadX * 2 - 10
        const sigImgH = sigImgW * (140 / 400)
        pdf.addImage(sigImgDataUrl, 'PNG', sigX + boxPadX, sy, sigImgW, sigImgH, undefined, COMPRESSION_PNG)
        sy += sigImgH + 2
        pdf.setFontSize(7); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
        pdf.text(signatureData.signataire, sigX + boxPadX, sy)
        pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
        pdf.text(new Date(signatureData.timestamp).toLocaleString(dateLocaleStr), sigX + boxPadX, sy + 3)
        sy += 8
        pdf.setFontSize(4.5); pdf.setTextColor('#9CA3AF')
        pdf.text(`SHA-256: ${signatureData.hash_sha256.substring(0, 32)}...`, sigX + boxPadX, sy)
        pdf.text(locale === 'pt' ? 'Assinatura eletrónica simples art. 25.1 eIDAS' : 'Signature électronique simple art. 25.1 eIDAS', sigX + boxPadX, sy + 2.5)
      } catch {
        pdf.setFontSize(9); pdf.setTextColor(COLOR_TEXT)
        pdf.text(signatureData.signataire, sigX + boxPadX, sy)
      }
    } else {
      pdf.text(`${locale === 'pt' ? 'Data' : 'Date'} : ___ / ___ / ______`, sigX + boxPadX, sy)
      sy += ptToMm(18)
      pdf.text(locale === 'pt' ? 'Assinatura :' : 'Signature :', sigX + boxPadX, sy)
    }

    // ── ÉCHÉANCIER DE PAIEMENT (côté droit, sous BON POUR ACCORD) ──
    // Position déterministe : juste sous la signature, sans dépendre de la
    // hauteur du bloc CONDITIONS. La page-break a déjà été checkée plus haut
    // pour l'ensemble des deux colonnes.
    if (validAcomptes.length > 0) {
      const acompteTotal = showTva ? totalTTC : subtotalHT
      // Calcul des montants via helper computeAcomptesAmounts (lib/money.ts) :
      // si Σ pourcentages === 100 %, le dernier acompte absorbe le résidu
      // d'arrondi pour garantir Σ montants === total au centime près
      // (convention comptable EBP/Sage/Henrri). Sans ça, l'écart de 0,01 €
      // observé sur DEV-2026-002 (50+30+20 % de 733,33 € = 733,34 €) restait.
      const acompteAmounts = computeAcomptesAmounts(
        acompteTotal,
        validAcomptes.map(ac => ({ pourcentage: ac.pourcentage })),
      )
      const acY = condStartY + sigBoxH + 4
      pdf.setFillColor(COLOR_BG_GRAY); pdf.setDrawColor(COLOR_BORDER); pdf.setLineWidth(0.18)
      pdf.rect(sigX, acY, sigW, acBlockH, 'FD')
      pdf.setFontSize(9); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
      pdf.text(locale === 'pt' ? 'PAGAMENTO FASEADO' : 'ÉCHÉANCIER DE PAIEMENT', sigX + boxPadX, acY + 5)
      let ay = acY + 12
      pdf.setFontSize(8); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
      validAcomptes.forEach((ac, idx) => {
        const montant = acompteAmounts[idx] ?? 0
        const label = ac.label || `${locale === 'pt' ? 'Adiantamento' : 'Acompte'} ${ac.ordre}`
        pdf.text(`${label} : ${ac.pourcentage}% ${ac.declencheur}`, sigX + boxPadX, ay)
        pdf.setFont('helvetica', 'bold')
        pdf.text(localeFormats.currencyFormat(montant), sigX + sigW - boxPadX, ay, { align: 'right' })
        pdf.setFont('helvetica', 'normal')
        ay += ptToMm(13)
      })
    }

    // y final = bas le plus bas des deux colonnes + marge
    y = condStartY + bothColsH + 4

  } else if (docType === 'facture') {
    // ── Section RÈGLEMENT pour facture ──
    const payLines: string[] = []
    // Document portugais, escompte de la liste du formulaire (déjà traduit) : « sem desconto » n'est
    // plus imprimé deux fois (avant : « Aucun escompte accordé… » en tête puis « Sem desconto… ») ; un
    // escompte accordé n'est plus suivi de la phrase par défaut qui le contredit. Texte libre : comme avant.
    const escompteListe = moduleTextesPt ? moduleTextesPt.escompteDaLista(paymentCondition) : null
    if (paymentCondition && escompteListe !== 'aucun') payLines.push(paymentCondition)
    if (paymentMode) payLines.push(t('devis.pdf.paymentModeLabel').replace('{mode}', paymentMode))
    if (paymentDue) payLines.push(t('devis.pdf.paymentDueLabel').replace('{date}', formatPaymentDueDate(paymentDue)))
    if (iban) payLines.push(bic ? t('devis.pdf.ibanBicLabel').replace('{iban}', iban).replace('{bic}', bic) : t('devis.pdf.ibanLabel').replace('{iban}', iban))
    payLines.push(locale === 'pt' ? penalidadesAtrasoPt(clientType === 'professionnel') : t('devis.pdf.latePenalties'))
    if (discount) payLines.push(t('devis.pdf.earlyDiscountYes').replace('{discount}', discount))
    else if (escompteListe !== 'accorde') payLines.push(t('devis.pdf.earlyDiscountNo'))
    if (sourceDevisRef) {
      const datePart = prestationDate ? ` ${locale === 'pt' ? 'com data de' : 'en date du'} ${lireDateLocale(prestationDate).toLocaleDateString(dateLocaleStr)}` : ''
      payLines.push(t('devis.pdf.invoiceFromDevis').replace('{ref}', sourceDevisRef).replace('{date}', datePart))
    } else if (notes && (notes.includes('Réf. devis') || notes.includes('Ref. orçamento'))) {
      const devisRef = notes.match(/(?:Réf\. devis|Ref\. orçamento)\s*:\s*([^\n]+)/)?.[1]?.trim()
      if (devisRef) payLines.push(t('devis.pdf.invoiceFromDevis').replace('{ref}', devisRef).replace('{date}', ''))
    }
    payLines.push(t('devis.pdf.contestationClause'))

    // Pré-mesure AVANT le rect : si le bloc CONDITIONS déborde sous la marge
    // bottom (pageH - 15), checkPageBreak saute en page suivante. Sinon le
    // rect + texte se superposent au footer "Page X/Y" (régression observée
    // FACT-2026-002 : ligne contestationClause poussait sous le footer).
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal')
    let measuredH = 10
    payLines.forEach(line => {
      const wrapped = pdf.splitTextToSize(line, contentW - 8)
      measuredH += wrapped.length * ptToMm(13) + 0.5
    })
    const condH = Math.max(measuredH + 2, 20)
    checkPageBreak(condH + 4)
    const condStartY = y

    pdf.setFillColor(COLOR_BG_GRAY); pdf.setDrawColor(COLOR_BORDER); pdf.setLineWidth(0.18)
    pdf.rect(mL, condStartY, contentW, condH, 'FD')

    pdf.setFontSize(9.5); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(locale === 'pt' ? 'CONDIÇÕES DE PAGAMENTO' : 'CONDITIONS DE RÈGLEMENT', mL + boxPadX, condStartY + 5)

    let cy = condStartY + 12
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    payLines.forEach(line => {
      const wrapped = pdf.splitTextToSize(line, contentW - boxPadX * 2)
      pdf.text(wrapped, mL + boxPadX, cy)
      cy += wrapped.length * ptToMm(13) + 0.5
    })
    y = condStartY + condH + 4
  }

  // ═══ 10. RAPPORT JOINT (optionnel) ═══
  // Bug critique audit : `if (attachedRapport && !checkPageBreak(20))` →
  // checkPageBreak retourne true SI un saut a eu lieu, donc `!checkPageBreak`
  // = false dès qu'un saut est nécessaire, et le rapport entier est SKIP
  // silencieusement (+ page blanche orpheline créée par le saut). Logique
  // inversée. Fix : checkPageBreak inconditionnel, puis rendu.
  if (attachedRapport) {
    checkPageBreak(20)
    pdf.setFillColor(COLOR_BG_GRAY); pdf.setDrawColor(COLOR_BORDER); pdf.setLineWidth(0.18)
    const rapportTextLines: string[] = []
    rapportTextLines.push(t('devis.pdf.attachedReport').replace('{number}', attachedRapport.rapportNumber))
    if (attachedRapport.interventionDate) rapportTextLines.push(t('devis.pdf.reportDate').replace('{date}', lireDateLocale(attachedRapport.interventionDate).toLocaleDateString(dateLocaleStr)) + (attachedRapport.startTime ? ` ${locale === 'pt' ? 'das' : 'de'} ${attachedRapport.startTime}` : '') + (attachedRapport.endTime ? ` ${locale === 'pt' ? 'às' : 'à'} ${attachedRapport.endTime}` : ''))
    if (attachedRapport.motif) rapportTextLines.push(t('devis.pdf.reportMotif').replace('{motif}', attachedRapport.motif))
    if (attachedRapport.siteAddress) rapportTextLines.push(t('devis.pdf.reportLocation').replace('{location}', attachedRapport.siteAddress))
    const rapH = rapportTextLines.length * 4 + 4
    pdf.rect(mL, y, contentW, rapH, 'FD')
    pdf.setFontSize(7); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(rapportTextLines[0], mL + boxPadX, y + 4)
    pdf.setFont('helvetica', 'normal')
    rapportTextLines.slice(1).forEach((rl, i) => pdf.text(rl, mL + boxPadX, y + 4 + (i + 1) * 3.5))
    y += rapH + 4
  }

  // ═══ 11. PT FISCAL: QR CODE + CERTIFICATION ═══
  if (ptFiscalData) {
    checkPageBreak(35)
    const qrSize = 28
    const qrX = pageW - mR - qrSize
    const qrY = y
    try {
      const QRCode = (await import('qrcode')).default
      const qrDataUrl = await QRCode.toDataURL(ptFiscalData.qrCodeString, { width: 200, margin: 1, errorCorrectionLevel: 'M' })
      pdf.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize)
    } catch {
      pdf.setDrawColor(COLOR_BORDER); pdf.setLineWidth(0.3)
      pdf.rect(qrX, qrY, qrSize, qrSize)
      pdf.setFontSize(5); pdf.setTextColor(COLOR_TEXT_LIGHT)
      pdf.text('QR Code', qrX + qrSize / 2, qrY + qrSize / 2, { align: 'center' })
    }
    const certY = qrY + 2
    pdf.setFontSize(6); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#1D4ED8')
    pdf.text(ptFiscalData.atcudDisplay, mL, certY)
    pdf.setFontSize(5.5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
    pdf.text(`Hash: ${ptFiscalData.hashDisplay}`, mL, certY + 3.5)
    pdf.text(`Processado por programa certificado n.º ${ptFiscalData.certNumber}`, mL, certY + 7)
    pdf.text('Vitfix Pro — https://vitfix.pt', mL, certY + 10.5)
    y = qrY + qrSize + 4
  }

  // ═══ 12. MENTIONS LÉGALES ═══
  checkPageBreak(10)
  drawHLine(mL, y, xRight, COLOR_BORDER, 0.18)
  y += 3

  pdf.setFontSize(6.5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)

  const isParticulier = clientType === 'particulier'
  const isPro = !isParticulier // professionnel, SCI, syndic

  // 1. Identification + statut juridique + forme juridique à côté du nom
  let legal1 = `${raisonSocialeAvecForme(companyName, companyStatus, getStatusLabel(companyStatus, t))}.`
  if (companyStatus === 'ei' && locale !== 'pt') legal1 += ' Loi n° 2022-172 du 14 février 2022.'
  if (companySiret) legal1 += locale === 'pt' ? ` NIF : ${companySiret}.` : ` SIRET : ${companySiret}.`
  // Registre, ici seulement (plus dans le cadre émetteur) : RCS / RM en France (art. R. 123-237 C. com.),
  // conservatória et n.º de matrícula au Portugal (art. 171.º CSC) ; l'alvará portugais est dans le cadre.
  let registre = ''
  if (locale !== 'pt') registre = mentionRcsRm(companyRCS, companyStatus)
  else if (!estAlvaraPt(companyRCS)) registre = mentionRegistoPt(companyRCS).replace(/\.$/, '')
  if (registre) legal1 += ` ${registre}.`
  if (companyAPE) legal1 += locale === 'pt' ? ` CAE : ${companyAPE}.` : ` APE : ${companyAPE}.`

  // 2. Mention TVA / IVA — pilotée par le régime effectif et locale-aware
  // (source unique : lib/tva-calculator.ts/getMentionLegale). La mention est
  // OBLIGATOIRE pour que la facture soit conforme (FR : requalification +
  // amende 50 % des droits ; PT : sanção prévia ao abrigo do RGIT).
  //
  //   FR : art. 293 B CGI / art. 283, 2 nonies CGI
  //   PT : art. 53.º CIVA / art. 2.º n.º 1 al. j) CIVA (inversão do sujeito passivo)
  const localeForMention = locale === 'pt' ? 'pt' : 'fr'
  if (effectiveRegime === 'autoliquidation_btp') {
    // En autoliquidation, le prestataire DOIT être assujetti — donc le numéro
    // intracom est requis et apposé en plus de la mention légale du régime.
    if (tvaNumber) {
      legal1 += locale === 'pt' ? ` NIF intracomunitário : ${tvaNumber}.` : ` TVA intracommunautaire : ${tvaNumber}.`
    }
    const mention = getMentionLegale('autoliquidation_btp', localeForMention)
    if (mention) legal1 += ` ${mention}`
    // Caractérisation sous-traitance (loi n°75-1334 du 31/12/1975).
    // L'autoliquidation BTP n'est valide qu'en cadre de sous-traitance avec
    // un donneur d'ordre assujetti à la TVA et un marché principal identifié.
    // En cas de contrôle fiscal, ces mentions caractérisent la sous-traitance
    // et sécurisent l'autoliquidation.
    if (locale !== 'pt' && clientName) {
      legal1 += ` Cadre de sous-traitance (loi n° 75-1334 du 31/12/1975) : prestation réalisée en sous-traitance pour le compte de ${clientName}.`
      if (marchePrincipalRef) {
        legal1 += ` Marché principal : ${marchePrincipalRef}.`
      }
      const mo = maitreOuvrageFinal || interventionAddress
      if (mo) {
        legal1 += ` Maître d'ouvrage final / lieu d'exécution : ${mo}.`
      }
    }
  } else if (effectiveRegime === 'franchise_293b') {
    const mention = getMentionLegale('franchise_293b', localeForMention)
    if (mention) legal1 += ` ${mention}`
  } else if (tvaNumber) {
    // Régime classique
    legal1 += locale === 'pt' ? ` NIF intracomunitário : ${tvaNumber}.` : ` TVA intracommunautaire : ${tvaNumber}.`
  }

  // TVA taux réduit (remplace CERFA supprimé fév. 2025 par mention simplifiée
  // sur devis + facture, loi de finances 2025 art. 41). Mention conforme aux
  // 3 critères BOI-TVA-LIQ-30-20-90 + engagement signature client.
  // Itère sur les sections rendues (sections.flatMap) pour BTP multi-sections,
  // pas sur `lines` legacy qui peut être incomplet.
  if (showTva && locale !== 'pt') {
    const allRenderedLines = (input.laborLines && input.laborLines.length > 0)
      || (input.materialLines && input.materialLines.length > 0)
      || (input.fraisLines && input.fraisLines.length > 0)
      || (input.customTables && input.customTables.length > 0)
      ? [
          ...(input.laborLines || []),
          ...(input.materialLines || []),
          ...(input.fraisLines || []),
          ...((input.customTables || []).flatMap(ct => ct.lines || [])),
        ]
      : lines
    const usedRates = new Set(allRenderedLines.filter(l => l.description.trim()).map(l => l.tvaRate))
    if (usedRates.has(5.5)) {
      legal1 += ' Travaux de rénovation énergétique sur un local affecté à l\'habitation, achevé depuis plus de 2 ans, ne concourant ni à la production d\'un immeuble neuf au sens du II de l\'article 257 du CGI, ni à une augmentation de la surface de plancher de plus de 10 %. Taux réduit 5,5 % (art. 278-0 bis A CGI). Le client certifie l\'exactitude de ces déclarations en signant le présent document (loi de finances 2025, art. 41).'
    }
    if (usedRates.has(10)) {
      legal1 += ' Travaux d\'amélioration, de transformation, d\'aménagement ou d\'entretien sur un local affecté à l\'habitation, achevé depuis plus de 2 ans, ne concourant ni à la production d\'un immeuble neuf au sens du II de l\'article 257 du CGI, ni à une augmentation de la surface de plancher de plus de 10 %. Taux réduit 10 % (art. 279-0 bis CGI). Le client certifie l\'exactitude de ces déclarations en signant le présent document (loi de finances 2025, art. 41).'
    }
    // Cohabitation 20 % + (10 % ou 5,5 %) : mention art. 30-00 A annexe IV CGI
    // pour expliquer pourquoi la fourniture spécifique reste au taux normal
    // (électroménager, mobilier, etc.).
    if (usedRates.has(20) && (usedRates.has(10) || usedRates.has(5.5))) {
      legal1 += ' Fournitures d\'équipements ménagers, mobilier ou matériels exclus du taux réduit (art. 30-00 A annexe IV CGI), facturés au taux normal de 20 %.'
    }
  }

  // Capital social
  if (companyCapital) legal1 += ` Capital social : ${companyCapital} EUR.`

  // 3. Assurance (art. L. 243-2 C. assurances)
  if (insuranceName) {
    if (locale === 'pt') {
      const insLabel = insuranceType === 'rc_pro' ? 'RC Pro' : insuranceType === 'decennale' ? 'Decenal' : 'RC Pro + Decenal'
      legal1 += ` Seguro ${insLabel} ${insuranceName}, apólice n.º ${insuranceNumber || 'N/A'}, cobertura ${insuranceCoverage || 'Portugal continental'}.`
    } else {
      const insLabel = insuranceType === 'rc_pro' ? 'RC Pro' : insuranceType === 'decennale' ? 'Décennale' : 'RC Pro + Décennale'
      legal1 += ` Assurance ${insLabel} : ${insuranceName}, contrat n° ${insuranceNumber || 'N/A'}, couverture ${insuranceCoverage || 'France métropolitaine'} (art. L. 243-2 C. assurances).`
    }
  }

  // 4. Devis / Orçamento — base légale adaptée selon contexte
  let legal2 = ''
  if (docType === 'devis') {
    legal2 = locale === 'pt'
      ? 'Orçamento gratuito, conforme o artigo 8.º da Lei n.º 24/96.'
      // Information précontractuelle générale (art. L.111-1 C. conso.) + arrêté
      // 24/01/2017 si dépannage/réparation/entretien. La mention couvre les
      // deux cas usage (rénovation programmée + dépannage).
      : 'Devis gratuit (art. L.111-1 C. conso.). Pour les prestations de dépannage, réparation et entretien : arrêté du 24 janvier 2017.'
  } else {
    // Facture — date d'échéance précise OBLIGATOIRE B2B (art. L.441-9 4° C. com.)
    // Utilise le helper `formatPaymentDueDate` (3 formats supportés : ISO, jours,
    // texte libre). Évite les « Invalid Date » sur saisies type "Comptant à réception".
    const dueDateStr = formatPaymentDueDate(paymentDue)
    if (locale === 'pt') {
      const juros = clientType === 'professionnel'
        ? 'taxa supletiva das transações comerciais (DL n.º 62/2013)'
        : 'taxa legal em vigor (art. 806.º do Código Civil)'
      legal2 = `Condições de pagamento : vencimento ${dueDateStr}. Modo : ${paymentMode || '---'}. Penalidades por atraso : juros de mora à ${juros}.`
    } else {
      legal2 = `Conditions de paiement : date d'échéance ${dueDateStr} (art. L.441-9 C. com.). Règlement : ${paymentMode || '---'}.`
    }
  }

  // 5. Pénalités de retard et recouvrement (toujours mentionner, conditionné B2B / B2C)
  if (locale !== 'pt') {
    if (isPro) {
      // B2B : art. L. 441-10 C. com. + indemnité forfaitaire 40 € (art. D. 441-5 C. com.)
      legal2 += ` Pénalités de retard : ${penaltyRate || '3 fois le taux d\'intérêt légal en vigueur'} (art. L. 441-10 C. com.). Indemnité forfaitaire de recouvrement : 40 € (art. D. 441-5 C. com.).`
      // Escompte facture B2B obligatoire (art. L.441-9 al. 4 C. com.) — mention
      // même négative ("aucun escompte") est obligatoire sur la facture.
      if (docType === 'facture') {
        legal2 += ' Aucun escompte accordé pour paiement anticipé (art. L.441-9 al. 4 C. com.).'
      }
    } else {
      // B2C : pénalités contractuelles, pas d'indemnité forfaitaire obligatoire
      legal2 += ` Pénalités de retard : ${penaltyRate || '3 fois le taux d\'intérêt légal en vigueur'}.`
    }
  }

  // 6. Rétractation (particuliers uniquement, FR, hors établissement)
  // Art. L. 221-18 C. conso. — construction exclue au PT (DL 24/2014, art. 4.º, n.º 1, al. f)
  if (docType === 'devis' && isHorsEtablissement && isParticulier && locale !== 'pt') {
    legal2 += ' Droit de rétractation : 14 jours calendaires (art. L. 221-18 C. conso.). Aucun paiement exigible avant 7 jours (art. L. 221-10 C. conso.), sauf travaux urgents (plafond 200 € TTC).'
  }

  // 7. Garanties légales — adaptées au corps de métier de l'artisan.
  // Les articles 1792 / 1792-3 / 1792-6 C. civ. ne s'appliquent qu'aux
  // ouvrages de construction (Cass. 3e civ., 4 nov. 2010, n° 09-68.949 :
  // élagage = entretien, hors champ 1792). Pour les prestations de service
  // (élagage, nettoyage, déménagement…) on bascule sur la responsabilité
  // contractuelle de droit commun (art. 1231-1 C. civ.).
  let legal3 = ''
  if (locale === 'pt') {
    legal3 += garantiasLegaisPt(decennaleEligibility)
  } else {
    if (decennaleEligibility === 'never') {
      legal3 += "Prestation de service hors champ d'application de l'art. 1792 C. civ. (garanties de parfait achèvement, biennale et décennale réservées aux ouvrages de construction). Responsabilité contractuelle de droit commun (art. 1231-1 C. civ.). Garantie des vices cachés (art. 1641 C. civ.) applicable aux biens fournis."
    } else if (decennaleEligibility === 'conditional') {
      legal3 += "Garanties légales applicables uniquement aux travaux constituant un ouvrage au sens de l'art. 1792 C. civ. : parfait achèvement 1 an (art. 1792-6), bon fonctionnement 2 ans (art. 1792-3), décennale 10 ans (art. 1792). Pour les prestations d'entretien courant : responsabilité contractuelle de droit commun (art. 1231-1 C. civ.)."
    } else {
      legal3 += 'Garanties légales : parfait achèvement 1 an (art. 1792-6 C. civ.), bon fonctionnement 2 ans (art. 1792-3 C. civ.), décennale 10 ans (art. 1792 C. civ.).'
    }
  }

  // 8. Médiation de la consommation (particuliers uniquement, art. L. 612-1 C. conso.)
  // Ne s'affiche que si le médiateur est explicitement renseigné — choix de
  // l'artisan (non bloquant à la génération).
  if (isParticulier && mediatorName) {
    if (locale === 'pt') {
      legal3 += ` Resolução alternativa de litígios (Lei n.º 144/2015) : ${mediatorName}${mediatorUrl ? `, ${mediatorUrl}` : ''}.`
    } else {
      legal3 += ` Médiation de la consommation (art. L. 612-1 C. conso.) : ${mediatorName}${mediatorUrl ? `, ${mediatorUrl}` : ''}.`
    }
  }

  // 9. Loi AGEC — gestion des déchets de chantier (FR uniquement).
  // Le décret 2020-1817 (art. D.541-45-1 C. env.) impose 4 infos précises
  // dans le devis : nature, quantité estimée, installation collecte, modalités
  // de tri (+ coût). Si l'utilisateur a renseigné le bloc dechetsChantier,
  // on émet la mention structurée conforme. Sinon fallback mention courte
  // L.541-21-2-1 (acceptable mais moins défensif au contrôle).
  // S'applique aux devis construction/rénovation/démolition/jardinage —
  // pas aux prestations service pures (decennaleEligibility === 'never').
  if (locale !== 'pt' && decennaleEligibility !== 'never') {
    const d = dechetsChantier
    const hasDetails = d && (d.nature || d.quantiteEstimee || d.installationNom || d.modalitesTri)
    if (hasDetails) {
      const qty = d!.quantiteEstimee && d!.unite
        ? `${d!.quantiteEstimee} ${d!.unite}`
        : (d!.quantiteEstimee || (d!.unite || 'non estimée'))
      const installation = d!.installationNom
        ? (d!.installationAdresse ? `${d!.installationNom}, ${d!.installationAdresse}` : d!.installationNom)
        : 'à définir avant intervention'
      legal3 += ' Gestion des déchets de chantier (loi AGEC, art. D.541-45-1 C. env.) :'
      legal3 += ` nature : ${d!.nature || 'inertes et non dangereux non inertes'} ; `
      legal3 += `quantité estimée : ${qty} ; `
      legal3 += `installation de collecte/traitement : ${installation} ; `
      legal3 += `modalités de tri : ${d!.modalitesTri || 'tri sélectif sur chantier'} ; `
      legal3 += `coût : ${d!.coutGestion || 'inclus dans la prestation'}.`
    } else {
      legal3 += ' Conformément à l\'art. L.541-21-2-1 C. env. (loi AGEC), les déchets de chantier seront évacués vers des installations de traitement agréées. Coût de gestion inclus dans la prestation.'
    }
  }

  // Fatura certifiée : le document est traité par InvoiceXpress (mention du programme certifié près du QR) ; la
  // phrase « gerado por Vitfix Pro » laisserait croire que Vitfix Pro est le programme certifié.
  const legal4 = certificacao
    ? ''
    : locale === 'pt'
      ? `Documento gerado por Vitfix Pro em ${new Date().toLocaleDateString(dateLocaleStr)}.`
      : `Document généré par Vitfix Pro le ${new Date().toLocaleDateString(dateLocaleStr)}.`

  const fullLegal = [legal1, legal2, legal3, legal4].join(' ').trimEnd()
  const legalW = ptFiscalData ? contentW - 32 : contentW
  const legalWrapped = pdf.splitTextToSize(fullLegal, legalW)
  const legalHeight = legalWrapped.length * ptToMm(10)
  // Pratique pro : les mentions légales sont collées au PIED de page (juste au
  // dessus du footer "Page X/Y" + ref devis), pas flottantes après l'échéancier.
  // Convention SaaS B2B (Stripe Invoicing, QuickBooks) + lecture client : le bloc
  // légal sert de "fin de document" naturelle. Si pas la place sur la page
  // courante, on crée une page suivante et on positionne tout en bas dessus.
  const legalBottomMargin = 6 // 6mm = au-dessus du footer "Page X/Y" (3.2mm)
  const legalTargetY = pageH - legalBottomMargin - legalHeight
  // Fatura certifiée sans annexe de photos : le bloc ATCUD + QR se place au-dessus des mentions, sur la même page,
  // qui est alors la dernière. Avec une annexe, il est dessiné après elle (plus bas).
  const blocoAntesDasMencoes = !!certificacao && selectedPhotos.length === 0
  const reservaBloco = blocoAntesDasMencoes ? ALTURA_BLOCO_CERTIFICACAO + 2 : 0
  if (y + reservaBloco > legalTargetY - 2) {
    pdf.addPage()
    y = 18
  }
  if (blocoAntesDasMencoes) desenharBlocoCertificacao(y)
  pdf.text(legalWrapped, mL, pageH - legalBottomMargin - legalHeight)
  y = pageH - legalBottomMargin

  // ═══ PAGE — RÉTRACTATION PT (DL 24/2014) ═══
  if (docType === 'devis' && isHorsEtablissement && isParticulier && locale === 'pt') {
    pdf.addPage()
    let ry = 8

    pdf.setFillColor(COLOR_ACCENT)
    pdf.rect(mL, ry, contentW, ptToMm(3), 'F')
    ry += ptToMm(3) + 8

    pdf.setFontSize(12); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    // Texte accentué (il était écrit sans accents : « RESOLUCAO », « dispoe », « Nao ») :
    // ces lettres font partie de l'encodage WinAnsi de la police helvetica du PDF.
    pdf.text('DIREITO DE LIVRE RESOLUÇÃO', mL, ry)
    ry += 5
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    pdf.text('Art. 10.º do Decreto-Lei n.º 24/2014', mL, ry)
    ry += 8

    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    const ptRetTexts = [
      'O cliente dispõe de um prazo de 14 dias de calendário, a contar da assinatura do presente orçamento, para exercer o seu direito de livre resolução, sem necessidade de justificação nem de pagamento de penalidades.',
      'Para exercer este direito, o cliente pode utilizar o formulário abaixo ou enviar qualquer declaração inequívoca em que manifeste a sua vontade de resolver o contrato.',
      // Pas de délai de 7 jours sans paiement au Portugal (règle française, art. L. 221-10 C. conso.) : le
      // DL 24/2014 prévoit le paiement proportionnel des travaux commencés à la demande du client (art. 15.º).
      'Se o cliente pedir expressamente que os trabalhos comecem durante este prazo e depois resolver o contrato, paga um montante proporcional ao que tiver sido efetivamente prestado até à comunicação da resolução (art. 15.º do Decreto-Lei n.º 24/2014).',
    ]
    ptRetTexts.forEach(txt => {
      const wrapped = pdf.splitTextToSize(txt, contentW)
      pdf.text(wrapped, mL, ry)
      ry += wrapped.length * ptToMm(13) + 4
    })

    ry += 2
    pdf.setFontSize(9); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text('Renúncia ao prazo de livre resolução (art. 17.º DL 24/2014)', mL, ry)
    ry += 5
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    const renunciaText = 'Caso o cliente solicite expressamente o início dos trabalhos antes do termo do prazo de 14 dias de livre resolução, declara reconhecer que perderá esse direito assim que o serviço for integralmente prestado (art. 17.º n.º 1 al. a) DL 24/2014).'
    const renunciaWrapped = pdf.splitTextToSize(renunciaText, contentW)
    pdf.text(renunciaWrapped, mL, ry)
    ry += renunciaWrapped.length * ptToMm(13) + 6

    // Checkboxes
    pdf.setDrawColor(COLOR_TEXT); pdf.setLineWidth(0.3)
    pdf.rect(mL, ry - 2.5, 3, 3)
    pdf.setFontSize(9); pdf.setFont('helvetica', 'bold')
    pdf.text('Sim, solicito o início imediato e renuncio ao prazo.', mL + 5, ry)
    pdf.rect(xRight - 18, ry - 2.5, 3, 3)
    pdf.text('Não.', xRight - 14, ry)
    ry += 12

    // Formulário
    pdf.setFillColor(COLOR_ACCENT)
    pdf.rect(mL, ry, contentW, 8, 'F')
    pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_WHITE)
    pdf.text('FORMULÁRIO DE LIVRE RESOLUÇÃO', mL + boxPadX, ry + 5.5)
    ry += 12

    pdf.setFontSize(9); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    const ptFormAttention = `À atenção de: ${companyName}, ${companyAddress}`
    if (companyPhone) {
      pdf.text(`${ptFormAttention} -- Tel.: ${companyPhone}`, mL + boxPadX, ry)
      ry += 5
      if (companyEmail) { pdf.text(`Email: ${companyEmail}`, mL + boxPadX, ry); ry += 6 }
    } else {
      pdf.text(ptFormAttention, mL + boxPadX, ry); ry += 6
    }

    pdf.setFont('helvetica', 'normal')
    pdf.text('Pela presente notifico a minha resolução do contrato relativo à prestação de serviços supra.', mL + boxPadX, ry)
    ry += 8

    const ptFormFields = [
      'Encomendado em / recebido em :',
      'Nome do cliente :',
      'Morada :',
      'Data : ___ / ___ / ______',
      'Assinatura :',
    ]
    ptFormFields.forEach(f => {
      pdf.text(f, mL + boxPadX, ry)
      if (!f.startsWith('Data') && !f.startsWith('Assinatura')) {
        const fw = pdf.getTextWidth(f) + 2
        drawHLine(mL + boxPadX + fw, ry + 0.5, xRight - boxPadX, COLOR_BORDER, 0.2)
      }
      ry += 8
    })
  }

  // ═══ PAGE — RÉTRACTATION FR (L. 221-18 C. conso.) ═══
  if (docType === 'devis' && isHorsEtablissement && isParticulier && locale !== 'pt') {
    pdf.addPage()
    let ry = 8

    pdf.setFillColor(COLOR_ACCENT)
    pdf.rect(mL, ry, contentW, ptToMm(3), 'F')
    ry += ptToMm(3) + 8

    pdf.setFontSize(12); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text('DROIT DE RÉTRACTATION', mL, ry)
    ry += 5
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    pdf.text('Article L. 221-18 du Code de la consommation', mL, ry)
    ry += 8

    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    const retTexts = [
      t('devis.pdf.withdrawalText1'),
      t('devis.pdf.withdrawalText2'),
      t('devis.pdf.withdrawalPayment'),
    ]
    retTexts.forEach(txt => {
      const wrapped = pdf.splitTextToSize(txt, contentW)
      pdf.text(wrapped, mL, ry)
      ry += wrapped.length * ptToMm(13) + 4
    })

    ry += 4

    pdf.setFillColor(COLOR_TEXT)
    pdf.rect(mL, ry, contentW, 8, 'F')
    pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_WHITE)
    pdf.text('FORMULAIRE DE RÉTRACTATION', mL + boxPadX, ry + 5.5)
    ry += 12

    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT)
    const formAttention = `À l'attention de : ${companyName}, ${companyAddress}`
    pdf.setFont('helvetica', 'normal')
    const attParts = formAttention.split(companyName)
    pdf.text(attParts[0], mL + boxPadX, ry)
    const atW = pdf.getTextWidth(attParts[0])
    pdf.setFont('helvetica', 'bold')
    pdf.text(`${companyName}${attParts[1] || ''}`, mL + boxPadX + atW, ry)
    ry += 6

    pdf.setFont('helvetica', 'normal')
    const noticeText = 'Je notifie par la présente ma rétractation du contrat portant sur la prestation de services ci-dessus.'
    pdf.text(noticeText, mL + boxPadX, ry)
    ry += 8

    const formFields = [
      'Commandé le / reçu le :',
      'Nom du client :',
      'Adresse :',
      'Date : ___ / ___ / ______',
      'Signature :',
    ]
    formFields.forEach(f => {
      pdf.text(f, mL + boxPadX, ry)
      if (!f.startsWith('Date') && !f.startsWith('Signature')) {
        const fw = pdf.getTextWidth(f) + 2
        drawHLine(mL + boxPadX + fw, ry + 0.5, xRight - boxPadX, COLOR_BORDER, 0.2)
      }
      ry += 8
    })
  }

  // ═══ ANNEXE PHOTOS CHANTIER ═══
  if (selectedPhotos.length > 0) {
    const loadImage = (url: string): Promise<HTMLImageElement> => {
      return new Promise((resolve, reject) => {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => resolve(img)
        img.onerror = () => reject(new Error('Image load failed'))
        img.src = url
      })
    }

    pdf.addPage()
    let py = 18
    pdf.setFillColor(COLOR_ACCENT)
    pdf.rect(mL, py - 4, contentW, ptToMm(3), 'F')
    py += 2
    pdf.setFontSize(9); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(COLOR_TEXT)
    pdf.text(`${docType === 'devis' ? t('devis.devisTab') : t('devis.factureTab')} ${docNumber} — ${t('devis.pdf.annexePhotos')}`, pageW / 2, py, { align: 'center' })
    py += 5
    pdf.setFontSize(7); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
    pdf.text(t('devis.pdf.photosGeotagged').replace('{count}', String(selectedPhotos.length)), pageW / 2, py, { align: 'center' })
    py += 8

    const photoW = (contentW - 6) / 2
    const photoH = 60
    const photoGap = 4
    let col2 = 0

    for (let i = 0; i < selectedPhotos.length; i++) {
      const photo = selectedPhotos[i]

      if (py + photoH + 12 > pageH - 10 && col2 === 0) {
        pdf.addPage()
        py = 18
        pdf.setFontSize(7); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
        pdf.text(`${docType === 'devis' ? t('devis.devisTab') : t('devis.factureTab')} ${docNumber} — ${t('devis.pdf.annexePhotosSuite')}`, pageW / 2, py, { align: 'center' })
        py += 8
      }

      const x = mL + col2 * (photoW + photoGap)

      try {
        const img = await loadImage(photo.url)
        pdf.setDrawColor('#E5E7EB'); pdf.setLineWidth(0.3)
        pdf.roundedRect(x, py, photoW, photoH + 10, 1.5, 1.5, 'S')

        const imgRatio = img.width / img.height
        let drawW = photoW - 4
        let drawH = photoH - 2
        if (imgRatio > drawW / drawH) {
          drawH = drawW / imgRatio
        } else {
          drawW = drawH * imgRatio
        }
        const imgX = x + (photoW - drawW) / 2
        const imgY = py + 1 + (photoH - 2 - drawH) / 2

        const canvas = document.createElement('canvas')
        const maxRes = 2400
        canvas.width = Math.min(img.width, maxRes)
        canvas.height = Math.round(canvas.width / imgRatio)
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          fondBlancAvantJpeg(ctx, canvas.width, canvas.height)
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          const imgData = canvas.toDataURL('image/jpeg', 0.92)
          pdf.addImage(imgData, 'JPEG', imgX, imgY, drawW, drawH)
        }

        const infoY = py + photoH + 1
        pdf.setFontSize(5.5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor('#6B7280')
        const dateStr = photo.taken_at ? new Date(photo.taken_at).toLocaleString(dateLocaleStr) : 'N/D'
        pdf.text(`${locale === 'pt' ? 'Data' : 'Date'} : ${dateStr}`, x + 2, infoY + 2)
        if (photo.lat && photo.lng) {
          pdf.text(`GPS : ${Number(photo.lat).toFixed(5)}, ${Number(photo.lng).toFixed(5)}`, x + 2, infoY + 5.5)
        }
        if (photo.label) {
          pdf.setFont('helvetica', 'bold')
          // UTF-8 safe truncation : Array.from itère par code points (évite couper un emoji en 2)
          const labelClean = sanitizeForHelvetica(photo.label)
          const labelChars = Array.from(labelClean)
          const labelTrunc = labelChars.length > 35 ? labelChars.slice(0, 35).join('') + '...' : labelClean
          pdf.text(labelTrunc, x + photoW / 2, infoY + 2, { align: 'center' })
        }
      } catch {
        pdf.setFillColor('#F3F4F6')
        pdf.roundedRect(x, py, photoW, photoH + 10, 1.5, 1.5, 'FD')
        pdf.setFontSize(7); pdf.setTextColor('#9CA3AF')
        pdf.text(t('devis.pdf.photoNotAvailable'), x + photoW / 2, py + photoH / 2, { align: 'center' })
      }

      col2++
      if (col2 >= 2) {
        col2 = 0
        py += photoH + 12 + photoGap
      }
    }
  }

  // Fatura certifiée avec une annexe de photos : le bloc ATCUD + QR sur une dernière page à lui.
  if (certificacao && selectedPhotos.length > 0) {
    pdf.addPage()
    desenharBlocoCertificacao(18)
  }

  // ─── Page numbers + référence devis (pied de page) ───
  // Le n° de devis est répété sur chaque page (à gauche) en complément du
  // "Page X/Y" (à droite). Pratique standard SaaS pro 2026 + utile pour
  // contrôles fiscaux : chaque page reste identifiable même imprimée séparément.
  const totalPgs = pdf.getNumberOfPages()
  const footerDocRef = ptFiscalData?.docNumber || docNumber
  for (let p = 1; p <= totalPgs; p++) {
    pdf.setPage(p)
    pdf.setFontSize(8); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(COLOR_TEXT_LIGHT)
    pdf.text(footerDocRef, mL, pageH - 3.2)
    // Fatura certifiée : l'ATCUD sur toutes les pages (FAQ 4325 de l'AT) ; sur celle du QR, il est au-dessus du QR.
    if (certificacao && p !== paginaCertificacao) {
      pdf.text(atcudImpresso(certificacao.atcud), pageW / 2, pageH - 3.2, { align: 'center' })
    }
    pdf.text(`${locale === 'pt' ? 'Página' : 'Page'} ${p}/${totalPgs}`, xRight - 2, pageH - 3.2, { align: 'right' })
  }

  // ─── Save / Preview ───
  const safeName = clientName.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_À-ÿ]/g, '') || 'Client'
  const fileLabel = docType === 'devis' ? (locale === 'pt' ? 'Orcamento' : 'Devis') : (locale === 'pt' ? 'Fatura' : 'Facture')
  const fileDocNumber = (locale === 'pt' && ptFiscalData?.docNumber)
    ? ptFiscalData.docNumber.replace(/\s+/g, '_').replace(/\//g, '-')
    // Numéro d'InvoiceXpress (« FT 2026/12 ») : ni espace ni barre oblique dans un nom de fichier.
    : certificacao ? docNumber.replace(/\s+/g, '_').replace(/\//g, '-') : docNumber
  const filename = `${fileLabel}_${fileDocNumber}_${safeName}.pdf`

  // ═══ Factur-X (PDF/A-3 + XML CII embarqué) — facture B2B FR uniquement ═══
  // Réforme e-facturation française : septembre 2026 réception obligatoire,
  // 2027 émission obligatoire pour toutes entreprises FR. Format = Factur-X
  // 1.0.07 (PDF/A-3 + XML CII EN 16931 BASIC profile).
  //
  // ATTENTION : NEXT_PUBLIC_FEATURE_FACTURX est inliné par Next.js au build.
  // Activer/désactiver cette feature nécessite un REBUILD + REDEPLOY, pas
  // juste un wrangler secret put. Le commentaire d'origine PR #103 affirmait
  // à tort qu'on pouvait toggle live — corrigé hotfix audit 04/05/2026.
  //
  // Conditions d'activation strictes :
  //  - docType === 'facture' (pas un devis — un devis n'est pas une "Invoice"
  //    au sens CII, le mapper retournerait TypeCode 325 mort-né)
  //  - locale === 'fr' (réforme française uniquement)
  //  - tvaEnabled (XML CII exige TVA structurée)
  //  - clientType === 'professionnel' (B2B)
  const facturXEnabled = (
    typeof process !== 'undefined' &&
    process.env?.NEXT_PUBLIC_FEATURE_FACTURX === 'true'
  )
  const shouldEmbedFacturX = facturXEnabled
    && docType === 'facture'
    && locale === 'fr'
    && tvaEnabled
    && effectiveRegime === 'classique'  // CII reverse-charge mapping non implémenté V1 — skip XML en autoliquidation
    && clientType === 'professionnel'
    // Remise commerciale : remises EN 16931 (pied et lignes) pas encore écrites dans le XML — plutôt
    // un PDF simple qu'une facture électronique aux montants faux.
    && !avecRemiseGlobale && !showRemiseColumn

  let outputBytes: Uint8Array | null = null
  if (shouldEmbedFacturX) {
    try {
      const [{ embedFacturX }, { generateFacturXML }] = await Promise.all([
        import('@/lib/facturx'),
        import('@/lib/facturx-mapper'),
      ])
      const pdfArrayBuffer = pdf.output('arraybuffer') as ArrayBuffer
      const pdfBytes = new Uint8Array(pdfArrayBuffer)
      // Mapping vers FacturXMappingInput (type strict — un champ manquant
      // serait une erreur TypeScript à la compilation, pas un crash runtime).
      // Hotfix audit 04/05/2026 : retrait du cast `as unknown as` qui
      // masquait des champs manquants → crash silencieux en prod.
      const facturXData = {
        docNumber,
        docDate,
        docType: docType as 'devis' | 'facture',
        paymentDue,
        notes: notes || undefined,
        // Émetteur
        companyName,
        companySiret,
        companyAddress,
        companyEmail,
        tvaEnabled,
        tvaNumber: tvaNumber || undefined,
        // Destinataire
        clientName,
        clientSiret: clientSiret || undefined,
        clientAddress,
        clientEmail: clientEmail || undefined,
        // BT-10 BuyerReference (obligatoire BASIC FR-PPF) — fallback sur
        // SIRET client puis email puis 'N/A' (géré dans le mapper).
        buyerReference: clientSiret || clientEmail || undefined,
        // Paiement
        paymentMode: paymentMode || undefined,
        iban: iban || undefined,
        bic: bic || undefined,
        // Lignes (mapping minimal)
        lines: lines.filter(l => l.description.trim()).map(l => ({
          description: l.description,
          qty: l.qty,
          unit: l.unit,
          priceHT: l.priceHT,
          totalHT: l.totalHT,
          tvaRate: l.tvaRate,
        })),
      }
      const xml = generateFacturXML(facturXData)
      outputBytes = await embedFacturX(pdfBytes, xml)
    } catch (e) {
      // Fallback : si l'embedding échoue, on conserve le PDF jsPDF normal.
      // L'erreur ne doit pas bloquer la facturation MAIS doit remonter en
      // Sentry — sinon en septembre 2026 (réception obligatoire), on aurait
      // 0 % de Factur-X généré sans aucune trace.
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[PDF V3] Factur-X embedding failed, falling back to plain PDF:', e)
      }
      try {
        const Sentry = await import('@sentry/nextjs')
        Sentry.captureException(e, {
          tags: { agent_type: 'facturx', stage: 'embed' },
          extra: { docNumber, clientType, locale },
        })
      } catch { /* Sentry indisponible — pas bloquant */ }
      outputBytes = null
    }
  }

  return livrerPdf(pdf, filename, outputBytes, input.action)
}

/**
 * Sortie du PDF selon l'action : aperçu dans un onglet, téléchargement, ou rien ('fichier' : téléchargement
 * groupé des listes Devis et Factures, l'appelant reçoit le fichier). `outputBytes` : PDF/A-3 Factur-X s'il a
 * été produit, sinon null.
 */
function livrerPdf(
  pdf: import('jspdf').jsPDF,
  filename: string,
  outputBytes: Uint8Array | null,
  action: PdfV3Input['action'],
): { filename: string; pdfArrayBuffer: ArrayBuffer; fichier: Uint8Array } {
  if (action === 'fichier') {
    // Téléchargement groupé : rien n'est ouvert ni téléchargé ici, l'appelant reçoit le fichier final (retour).
  } else if (action === 'preview') {
    // Use a named blob so the browser's PDF viewer shows the real filename
    // (not a UUID) when the user downloads from preview
    const blob = outputBytes
      ? new Blob([new Uint8Array(outputBytes)], { type: 'application/pdf' })
      : pdf.output('blob')
    const namedFile = new File([blob], filename, { type: 'application/pdf' })
    // Aperçu dans un nouvel onglet ; fenêtre bloquée ou window.open remplacé par une extension qui lève ou rejette
    // (Sentry Y, 28/10/2026) → téléchargement par lien. L'URL blob est révoquée après usage (60 s pour l'aperçu).
    ouvrirApercuOuTelecharger(namedFile, filename)
  } else if (outputBytes) {
    // Téléchargement direct du PDF/A-3 Factur-X
    const blob = new Blob([new Uint8Array(outputBytes)], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    telechargerParLien(url, filename)
    setTimeout(() => URL.revokeObjectURL(url), DELAI_REVOCATION_TELECHARGEMENT_MS)
  } else {
    pdf.save(filename)
  }

  const pdfArrayBuffer = pdf.output('arraybuffer') as ArrayBuffer
  // `fichier` : le fichier tel qu'il est téléchargé — PDF/A-3 Factur-X quand le XML est embarqué, sinon le PDF jsPDF.
  return { filename, pdfArrayBuffer, fichier: outputBytes ?? new Uint8Array(pdfArrayBuffer) }
}
