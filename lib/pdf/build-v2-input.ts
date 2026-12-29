/**
 * Shared input builder for V2 PDF generator.
 * Eliminates duplication between handleTestPdfV2 and handlePreviewPdf in DevisFactureForm.
 *
 * V2 = PDF du formulaire artisan (DevisFactureForm), en français ou en portugais : entreprise individuelle (EI,
 *      auto-entrepreneur, ENI) ou société choisie dans ce formulaire (EURL, SARL, SAS, SA / Unipessoal, Lda, SA),
 *      qui imprime alors sa mention d'identification (`companyStatus`). Les sociétés BTP passent par le PDF V3.
 *
 * Calculs : centralisés via lib/money.ts (BOFiP §50, ROUND_HALF_UP).
 */

import type { DevisGeneratorInput, LigneDevis } from './devis-generator-v2'
import { lireDateLocale } from '@/lib/agenda/dates'
import { FRAIS_ANNEXES_CATEGORIES, type ProductLine, type DevisAcompte, type FraisAnnexeItem, type CustomTable } from '@/lib/devis-types'
import { sumMoney, computeAcomptesAmounts, mulMoney, round2 } from '@/lib/money'
import { appliquerRemiseGlobale, libelleRemiseGlobale, texteRemiseLigne } from '@/lib/remise-commerciale'
import { VERSION_RENDU_COMPLET } from '@/lib/version-rendu'

/** Unité d'un frais annexe dans la colonne Unité du PDF : forfait, heure et jour comme les prestations. */
const UNITE_FRAIS_PDF: Record<string, string> = { forfait: 'f', heure: 'h', jour: 'j' }

/** Même rendu que formatPrice du PDF V2 (« 1 234,56 € », espaces simples lisibles en Helvetica). */
const eurosPdf = (n: number): string =>
  `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\s/g, ' ')} €`

export interface BuildV2InputParams {
  // Artisan
  logoUrl: string | null
  companyName: string
  artisanCompanyName?: string
  companySiret: string
  artisanRm?: string | null
  companyAddress: string
  companyPhone: string
  companyEmail: string
  artisanRcPro?: string | null
  insuranceName: string | null
  insuranceNumber: string | null
  insuranceCoverage: string | null
  insuranceType: string | null
  tvaEnabled: boolean
  paymentMode: string
  paymentCondition: string
  /** Date d'échéance facture saisie manuellement par l'utilisateur (ISO
   *  YYYY-MM-DD). Sert d'override sur paymentCondition. Si vide, le PDF
   *  parse paymentCondition (ex: "60 jours") pour calculer l'échéance.
   *  Source unique de vérité : lib/pdf/payment-due.ts. */
  paymentDue?: string | null

  // Client
  clientName: string
  clientSiret: string | null
  clientAddress: string | null
  clientPhone: string | null
  clientEmail: string | null
  interventionAddress: string | null
  interventionBatiment: string | null
  interventionEtage: string | null
  interventionEspacesCommuns: string | null
  interventionExterieur: string | null

  // Document
  docType: 'devis' | 'facture'
  docNumber: string
  docTitle: string
  docDate: string
  docValidity: number
  executionDelay: string
  prestationDate: string
  /** Sous-type facture (méthode pro 2026, cf. lib/devis-types.ts). */
  factureSubType?: 'standard' | 'acompte' | 'situation' | 'avoir'
  situationNumber?: number
  situationAvancement?: number
  acompteOrdre?: number
  acompteTotal?: number
  acomptePourcentage?: number
  parentInvoiceNumber?: string
  avoirMotif?: string

  // Lines
  lines: ProductLine[]
  // Matériaux + frais annexes : OBLIGATOIRE pour le calcul des acomptes
  // (sinon acompte 30% sur 1500 € HT = 300 € au lieu de 450 €).
  materialLines?: ProductLine[]
  fraisAnnexes?: FraisAnnexeItem[]
  // Tables custom (parité BTP V3) — sections de prestations supplémentaires
  // ajoutées dynamiquement par l'artisan. Lignes flattenées dans `lignes`
  // avec marker `section: 'custom_<tableId>'`. Inclues dans totalNet pour
  // calcul correct des acomptes.
  customTables?: CustomTable[]
  // Ventilation TVA pré-calculée par le form (single source of truth) — V2
  // l'utilisera pour afficher le détail TVA multi-taux quand auto-entrepreneur
  // bascule en TVA après dépassement du seuil 293 B.
  tvaBreakdown?: Array<{ rate: number; base: number; amount: number }>
  /**
   * Remise commerciale du document (`remiseGlobale` : en %, ou en € HT). Son montant est calculé
   * ici sur toutes les lignes (prestations, matériaux, frais annexes, tables), comme le
   * formulaire ; `tvaBreakdown` doit alors porter les bases remisées.
   */
  remiseGlobale?: unknown
  /** Escompte pour paiement anticipé à imprimer (documents enregistrés depuis la correction). */
  escompte?: string | null
  /**
   * Version du rendu du document (lib/version-rendu.ts). 2 : matériaux et frais annexes imprimés et
   * comptés dans les totaux, chacun dans sa section (comme les tables personnalisées), en-têtes HT et
   * lignes de TVA lisibles. Absente : PDF d'origine, à l'identique (sans matériaux ni frais).
   */
  versionRendu?: number

  // Acomptes
  acomptesEnabled: boolean
  acomptes: DevisAcompte[]

  // Notes & mediator
  notes: string
  mediatorName: string
  mediatorUrl: string

  // Flags
  isHorsEtablissement: boolean

  /**
   * Langue du PDF (04/12/2026) : celle de la fiche de l'artisan, à défaut celle de l'écran (lib/btp/langue-documents.ts).
   * Absente : français, comme avant (le PDF V2 ne recevait jamais de langue et sortait en français même sur /pt).
   */
  locale?: 'fr' | 'pt'

  /**
   * Statut juridique du document (codes du formulaire artisan : ei, ae, eurl, sarl, sas, sa / eni, unipessoal, lda, sa),
   * avec capital et immatriculation (04/12/2026). Société : le PDF imprime sa mention (« Plomberie Exemple, SARL au
   * capital de 5 000 €, RCS … »), comme le formulaire, au lieu de « Entrepreneur individuel (EI) » et du suffixe
   * « - EI ». Absent, entreprise individuelle ou document français d'avant le rendu complet : PDF inchangé.
   */
  companyStatus?: string
  companyCapital?: string
  companyRCS?: string
}

/**
 * Formes de société du formulaire artisan (lib/devis-utils.ts, getCompanyStatuses), sous leur nom sur le PDF : celui
 * de la mention du formulaire (locales, devis.legal.*Capital). Une forme garde son nom dans l'autre langue (une SARL
 * reste une SARL sur un orçamento) ; seule la SA a un nom par langue.
 */
const FORMES_SOCIETE: Readonly<Record<string, { fr: string; pt: string }>> = {
  eurl: { fr: 'EURL', pt: 'EURL' },
  sarl: { fr: 'SARL', pt: 'SARL' },
  sas: { fr: 'SAS', pt: 'SAS' },
  sa: { fr: 'SA', pt: 'Sociedade Anónima (SA)' },
  unipessoal: { fr: 'Unipessoal Lda.', pt: 'Unipessoal Lda.' },
  lda: { fr: 'Sociedade por Quotas (Lda.)', pt: 'Sociedade por Quotas (Lda.)' },
}

/**
 * Sigle de chaque forme tel que la dénomination peut déjà le porter (points retirés) : au Portugal la firma porte le
 * tipo (« Lda », « Unipessoal », « SA » : art. 200.º, 270.º-B et 275.º CSC). Même détection que le PDF BTP
 * (lib/pdf/devis-pdf-v3.ts, SIGLES_FORME), recopiée ici : le PDF artisan n'importe pas le PDF BTP.
 */
const SIGLES_FORME: Readonly<Record<string, RegExp>> = {
  lda: /\blda\b/i, unipessoal: /\bunipessoal\b/i, sa: /\bsa\b/i, sas: /\bsasu?\b/i, sarl: /\bsarl\b/i, eurl: /\beurl\b/i,
}

/**
 * Mention d'identification d'un artisan en société (art. R. 123-238 C. com. ; art. 171.º du Código das Sociedades
 * Comerciais) : dénomination suivie de la forme, du capital et de l'immatriculation, avec les mots du formulaire —
 * « Plomberie Exemple, SARL au capital de 5 000 €, RCS Marseille 123 456 789. », « Canalizações Exemplo, Sociedade
 * por Quotas (Lda.) com capital social de 5.000 € — CRC Porto 500000000. ».
 * - Dénomination qui porte déjà sa forme (« DUPONT SARL », « Canalizações Silva, Lda. ») : forme non répétée.
 * - Capital saisi avec sa devise (« 5 000 € ») : devise retirée, jamais « € € ».
 * - Immatriculation française sans type : « RCS » devant (une société est au RCS), comme le PDF BTP.
 * - Donnée absente : rien d'imprimé à sa place (le contrôle de conformité du formulaire la réclame à l'artisan),
 *   jamais « non renseigné » sous les yeux du client.
 * '' pour une entreprise individuelle (EI, auto-entrepreneur, ENI) ou un statut inconnu.
 */
function mentionSociete(nom: string, statut: string | undefined, capital: string | undefined, rcs: string | undefined, pt: boolean): string {
  const code = String(statut || '').trim().toLowerCase()
  if (!Object.hasOwn(FORMES_SOCIETE, code)) return ''
  const forme = FORMES_SOCIETE[code][pt ? 'pt' : 'fr']
  const denomination = nom.trim()
  let identite = forme
  if (denomination) {
    identite = SIGLES_FORME[code].test(denomination.replace(/\./g, '')) ? denomination : denomination + ', ' + forme
  }
  // Chaîne déjà rognée : la devise est cherchée en fin de chaîne seulement, puis l'espace qui la précédait est retiré.
  const montant = String(capital || '').trim().replace(/(?:€|eur|euros?)\.?$/i, '').trim()
  let immatriculation = String(rcs || '').trim().replace(/\.$/, '')
  if (immatriculation && !pt && !/\b(R\.?C\.?S\.?|RM)\b/i.test(immatriculation)) immatriculation = 'RCS ' + immatriculation
  const texte = pt
    ? identite + (montant ? ' com capital social de ' + montant + ' €' : '') + (immatriculation ? ' — ' + immatriculation : '')
    : identite + (montant ? ' au capital de ' + montant + ' €' : '') + (immatriculation ? ', ' + immatriculation : '')
  // Un seul point final, même après « Lda. ».
  return texte.replace(/\.$/, '') + '.'
}

/** Numéro d'un brouillon sans numéro : séries portugaises ORC/FT (lib/numerotation-prefixes.ts) sur un document portugais. */
function numeroBrouillon(docType: 'devis' | 'facture', pt: boolean): string {
  if (docType === 'devis') return pt ? 'ORC-DRAFT' : 'DEVIS-DRAFT'
  return pt ? 'FT-DRAFT' : 'FACT-DRAFT'
}

/** Grand titre d'un document sans titre. */
function titreParDefaut(docType: 'devis' | 'facture', pt: boolean): string {
  if (docType === 'devis') return pt ? 'ORÇAMENTO' : 'DEVIS'
  return pt ? 'FATURA' : 'FACTURE'
}

export function buildV2Input(
  params: BuildV2InputParams,
  overrides?: { numero?: string }
): DevisGeneratorInput {
  const {
    logoUrl, companyName, artisanCompanyName, companySiret,
    artisanRm, companyAddress, companyPhone, companyEmail, artisanRcPro,
    insuranceName, insuranceNumber, insuranceCoverage, insuranceType,
    tvaEnabled, paymentMode, paymentCondition, paymentDue,
    clientName, clientSiret, clientAddress, clientPhone, clientEmail,
    interventionAddress, interventionBatiment, interventionEtage, interventionEspacesCommuns, interventionExterieur,
    docType, docNumber, docTitle, docDate, docValidity, executionDelay, prestationDate,
    factureSubType, situationNumber, situationAvancement,
    acompteOrdre, acompteTotal, acomptePourcentage, parentInvoiceNumber, avoirMotif,
    lines, materialLines, fraisAnnexes, customTables, tvaBreakdown,
    remiseGlobale, escompte, versionRendu,
    acomptesEnabled, acomptes, notes, mediatorName, mediatorUrl,
    isHorsEtablissement, locale, companyStatus, companyCapital, companyRCS,
  } = params
  // Document portugais (04/12/2026) : replis et libellés calculés ici en portugais ; français inchangé sinon.
  const pt = locale === 'pt'
  // Document au rendu complet : matériaux et frais annexes imprimés et comptés (sinon PDF d'origine).
  const renduComplet = (versionRendu ?? 0) >= VERSION_RENDU_COMPLET
  // Mention d'un artisan en société : document au rendu complet, ou document portugais même sans la marque (le
  // formulaire portugais ne la posait pas avant le 04/12/2026, jour où son PDF est passé du français au portugais).
  // Un document français d'avant garde son PDF à l'identique (lib/version-rendu.ts).
  const mentionStatut = renduComplet || pt
    ? mentionSociete(companyName || artisanCompanyName || '', companyStatus, companyCapital, companyRCS, pt)
    : ''

  // Total HT global incluant labor + materials + frais annexes — utilisé
  // pour calculer les acomptes correctement. La V2 d'origine excluait
  // matériaux/frais, ce qui sous-calculait les acomptes (cf. audit MOY-9).
  // Ligne imprimée : désignation saisie. Au rendu complet, aussi une ligne chiffrée sans désignation :
  // le formulaire, la liste et la base la comptent, le PDF l'imprime donc sous un libellé de repli
  // (sinon sa TVA apparaissait sans elle et le total différait de celui de la liste).
  const imprimee = (designation: string | undefined, montant: number | undefined): boolean =>
    (designation || '').trim() !== '' || (renduComplet && (montant || 0) !== 0)
  const validLabor = lines.filter(l => imprimee(l.description, l.totalHT))
  const validMaterials = (materialLines || []).filter(l => imprimee(l.description, l.totalHT))
  const validFrais = (fraisAnnexes || []).filter(f => imprimee(f.designation, f.total_ht))
  // Lignes des tables custom (flattenées avec un marker section pour le PDF)
  const validCustomTables = (customTables || []).map(t => ({
    ...t,
    lines: t.lines.filter(l => imprimee(l.description, l.totalHT)),
  })).filter(t => t.lines.length > 0)
  const validCustomLines = validCustomTables.flatMap(t => t.lines)
  const totalNet = sumMoney([
    ...validLabor.map(l => l.totalHT || 0),
    ...validMaterials.map(l => l.totalHT || 0),
    ...validFrais.map(f => f.total_ht || 0),
    ...validCustomLines.map(l => l.totalHT || 0),
  ])
  // Remise commerciale globale : même périmètre que le formulaire, la liste et la synchro, soit toutes
  // les lignes chiffrées, même sans désignation (elles comptent dans la TVA ; seul un document au rendu
  // complet les imprime, cf. `imprimee`).
  // Sans remise, ce calcul n'est pas utilisé : documents sans remise inchangés.
  const remise = appliquerRemiseGlobale([
    ...[...lines, ...(materialLines || []), ...(customTables || []).flatMap(t => t.lines || [])]
      .filter(Boolean)
      .map(l => ({ totalHT: l.totalHT || 0, tvaRate: l.tvaRate || 0 })),
    ...(fraisAnnexes || []).filter(Boolean).map(f => ({ totalHT: f.total_ht || 0, tvaRate: f.tva_applicable || 0 })),
  ], remiseGlobale)
  // Acomptes répartis avec le dernier qui rattrape le résidu d'arrondi
  // (convention comptable Henrri/EBP/Sage). Évite que la somme des acomptes
  // diffère du TOTAL TTC à 1-2 cents près. Document remisé : sur le net remisé.
  // Document remisé : HT net du calcul commun (centimes ligne par ligne), comme le formulaire et la base.
  const totalHTAcomptes = remise.remiseHT ? remise.totalHT : totalNet
  // Base des acomptes. Document au rendu complet : le total que le PDF imprime (TTC quand la TVA s'applique, même
  // calcul que son bloc des totaux), comme le formulaire et le PDF BTP ; l'échéancier imprime alors le pourcentage à
  // côté du montant (04/12/2026). Document d'avant : HT, PDF identique à celui d'avant (lib/version-rendu.ts).
  const tvaDuDocument = sumMoney((tvaBreakdown ?? []).map(t => t.amount))
  const totalAcomptes = renduComplet ? round2(totalHTAcomptes + tvaDuDocument) : totalHTAcomptes
  const acomptesAmounts = acomptesEnabled
    ? computeAcomptesAmounts(totalAcomptes, acomptes)
    : []

  // Sections du PDF : tables personnalisées ; au rendu complet, aussi les matériaux et les frais annexes.
  const avecSections = validCustomTables.length > 0
    || (renduComplet && (validMaterials.length > 0 || validFrais.length > 0))
  // Ligne de prestation, de matériau ou de table personnalisée telle que le PDF l'imprime. `repli` :
  // libellé d'une ligne chiffrée sans désignation (rendu complet seulement, cf. `imprimee`).
  const lignePdf = (l: ProductLine, section: string | null, repli = pt ? 'Serviço' : 'Prestation'): LigneDevis => ({
    designation: (l.description || '').trim() ? l.description : repli,
    lineDetail: l.lineDetail || undefined,
    quantite: l.qty,
    unite: l.unit || 'u',
    prix_unitaire: l.priceHT,
    total: l.totalHT,
    remise: texteRemiseLigne(l.remise, eurosPdf, mulMoney(l.qty || 0, l.priceHT || 0)) || undefined,
    section,
    etapes: (l.etapes || []).filter(e => e.designation.trim()).sort((a, b) => a.ordre - b.ordre).map(e => ({
      ordre: e.ordre,
      designation: e.designation,
    })),
  })
  // Frais annexe (déplacement, location, péage…) : montant `total_ht`, prix unitaire `prix_unitaire_ht`.
  const lignePdfFrais = (f: FraisAnnexeItem): LigneDevis => ({
    designation: (f.designation || '').trim()
      ? f.designation
      : pt ? 'Despesa acessória' : (FRAIS_ANNEXES_CATEGORIES.find(c => c.value === f.categorie)?.label || 'Frais annexe'),
    quantite: f.quantite,
    unite: UNITE_FRAIS_PDF[f.unite] || f.unite || 'u',
    prix_unitaire: f.prix_unitaire_ht,
    total: f.total_ht,
    section: 'frais_annexes',
  })

  return {
    artisan: {
      logo_url: logoUrl,
      nom: companyName || artisanCompanyName || '',
      siret: companySiret || '',
      rm: artisanRm || null,
      adresse: companyAddress || '',
      telephone: companyPhone || '',
      email: companyEmail || '',
      rc_pro: artisanRcPro || null,
      insurance_name: insuranceName || null,
      insurance_number: insuranceNumber || null,
      insurance_coverage: insuranceCoverage || null,
      insurance_type: (insuranceType as 'rc_pro' | 'decennale' | 'both' | null) || null,
      tva_mention: tvaEnabled ? 'TVA applicable' : 'TVA non applicable, article 293 B du CGI.',
      // Société : mention d'identification du formulaire ; entreprise individuelle : absente (mention EI du PDF).
      ...(mentionStatut ? { mention_societe: mentionStatut } : {}),
      mode_paiement: paymentMode || 'Virement bancaire',
      condition_paiement: paymentCondition || null,
    },
    client: {
      nom: clientName || '',
      siret: clientSiret || null,
      adresse: clientAddress || null,
      telephone: clientPhone || null,
      email: clientEmail || null,
      intervention_adresse: interventionAddress || null,
      intervention_batiment: interventionBatiment || null,
      intervention_etage: interventionEtage || null,
      intervention_espaces_communs: interventionEspacesCommuns || null,
      intervention_exterieur: interventionExterieur || null,
    },
    devis: {
      numero: overrides?.numero || docNumber || numeroBrouillon(docType, pt),
      titre: docTitle || titreParDefaut(docType, pt),
      date_emission: lireDateLocale(docDate),
      validite_jours: docValidity || 30,
      delai_execution: executionDelay || (pt ? 'A combinar' : 'À convenir'),
      date_prestation: prestationDate ? lireDateLocale(prestationDate) : null,
      docType,
      factureSubType,
      situationNumber,
      situationAvancement,
      // Métadonnées acompte/avoir pour le label réglementaire (cf. subTypeLabel V2).
      acompteOrdre,
      acompteTotal,
      acomptePourcentage,
      parentInvoiceNumber,
      avoirMotif,
      // Échéance facture (art. L441-10 C. com.) : on priorise paymentDue
      // (date ISO override manuel) puis paymentCondition (texte dropdown,
      // "60 jours date facture" etc.). Le helper computeEcheanceDate gère
      // les 3 formats. Pour devis, ignoré (utilise validite_jours).
      paymentDue: paymentDue || paymentCondition || null,
    },
    // mode_affichage : passe en 'sections' s'il y a des tables custom non vides
    // → le PDF V2 groupe les lignes par section (cf. devis-generator-v2.ts).
    // Sinon, comportement classique 'bloc' (toutes les lignes dans une seule table).
    // Document au rendu complet : matériaux et frais annexes ont aussi leur section.
    mode_affichage: avecSections ? ('sections' as const) : ('bloc' as const),
    lignes: [
      // Lignes principales (labor) — section null/'labor' selon mode
      ...validLabor.map(l => lignePdf(l, avecSections ? 'labor' : null)),
      // Document au rendu complet : matériaux puis frais annexes, dans l'ordre du formulaire.
      ...(renduComplet ? validMaterials.map(l => lignePdf(l, 'materiaux', pt ? 'Material' : 'Matériau')) : []),
      ...(renduComplet ? validFrais.map(lignePdfFrais) : []),
      // Lignes des tables custom — flattenées avec marker section `custom_<id>`.
      // Le generator V2 lit ce marker dans SECTION_LABELS pour afficher le nom
      // personnalisé de la table comme titre de section.
      ...validCustomTables.flatMap(tbl => tbl.lines.map(l => lignePdf(l, `custom_${tbl.id}`))),
    ],
    // Custom section labels — utilisés par le PDF V2 pour libeller les sections
    // dynamiques (au-delà des labels figés labor/material/frais).
    customSectionLabels: validCustomTables.length > 0
      ? Object.fromEntries(validCustomTables.map(t => [`custom_${t.id}`, t.name]))
      : undefined,
    acomptes: acomptesEnabled ? acomptes.map((ac, i) => ({
      label: ac.label,
      // Le dernier acompte absorbe le résidu d'arrondi (cf. acomptesAmounts).
      montant: acomptesAmounts[i] ?? 0,
      // Document au rendu complet : pourcentage imprimé dans l'échéancier (« Acompte 1 : 30% À la signature »), comme
      // le PDF BTP (04/12/2026) ; document d'avant : absent, PDF identique (ses montants sont sur le HT).
      ...(renduComplet && ac.pourcentage ? { pourcentage: ac.pourcentage } : {}),
      declencheur: ac.declencheur,
      statut: 'en attente' as const,
    })) : undefined,
    notes: notes || undefined,
    mediateur: mediatorName || undefined,
    mediateur_url: mediatorUrl || undefined,
    isHorsEtablissement,
    // Absente : PDF français, identique à celui d'avant.
    ...(locale === 'pt' ? { locale } : {}),
    tvaBreakdown: tvaBreakdown && tvaBreakdown.length > 0 ? tvaBreakdown : undefined,
    // Absents sans remise ni escompte saisi : PDF identique à celui d'avant.
    // HT brut et net du calcul commun (centimes ligne par ligne, toutes les lignes du document) : le
    // PDF les reprend tels quels, comme le formulaire, la liste et la synchro.
    ...(remise.remiseHT !== 0
      ? { remiseGlobale: { montantHT: remise.remiseHT, libelle: libelleRemiseGlobale(remiseGlobale, pt ? 'pt' : 'fr'), totalBrutHT: remise.totalBrutHT, totalHT: remise.totalHT } }
      : {}),
    ...(escompte && escompte.trim() ? { escompte: escompte.trim() } : {}),
    // Absente sur un document d'avant la correction : PDF identique à celui d'avant.
    ...(renduComplet ? { versionRendu } : {}),
  }
}
