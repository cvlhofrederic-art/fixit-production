'use client'

/**
 * DevisFactureFormBTP — Formulaire devis pixel-perfect calqué sur la maquette
 * `vitfix_btp_dashboardpro_v8_settings.html` (id `pg-devis`).
 *
 * Spécifique au rôle `pro_societe` (compte BTP super admin). Le composant
 * standard `DevisFactureForm` reste utilisé pour les artisans / conciergerie
 * / gestionnaire — aucune régression sur ces parcours.
 *
 * Persistance compatible avec la liste V5 (`DevisSection.tsx`) :
 * - `localStorage["fixit_documents_<artisan.id>"]`  → devis envoyés/finalisés
 * - `localStorage["fixit_drafts_<artisan.id>"]`     → brouillons
 * - même shape que `DevisFactureForm` (docNumber, docTitle, lines, status…)
 *
 * Les helpers PDF (jsPDF V3) sont mutualisés avec le composant standard via
 * `lib/pdf/build-v2-input.ts` + `lib/pdf/devis-pdf-v3.ts`.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react'
import NextImage from 'next/image'
import { toast } from 'sonner'
import {
  type ProductLine,
  type DevisAcompte,
  type DevisEtape,
  type DevisFactureFormProps,
  type ServiceBasic,
} from '@/lib/devis-types'
import { titleCaseAddress, stableDocId, isStableDocId } from '@/lib/devis-utils'
import { ID_TABLE_ACOMPTES_DEDUITS } from '@/lib/facture-depuis-devis'
import { codeStatutJuridiqueBtp, couvertureAssuranceBtp, documentExistant, mentionIdentificationBtp, statutAvecCapitalSocial, statutJuridiqueInitialBtp, statutPortugais } from '@/lib/statut-juridique-btp'
import { estClientProfessionnel, formaterImmatriculationRcs, ligneTvaHorsClassique } from '@/lib/devis-btp-affichage'
import { decouperAdresse, libellePrixCatalogue, lignePreremplie, montantEstUnTotal, prixUniqueDuCatalogue, uniteDuCatalogue } from '@/lib/devis-prerempli'
import { montantAnnonce, prestationAuPrixClient } from '@/lib/prix-client'
import { descriptionAvecFourchette } from '@/lib/service-utils'
import { fmtQty, fmtN, fmtN4 } from '@/lib/devis-format'
import { svgToImageDataUrl } from '@/lib/signature-canvas'
import {
  messageEmissionArretee, NumerotationIndisponibleError, placePourEmettre, StockageNavigateurPleinError,
} from '@/lib/emission-hors-serveur'
import { refusDeNumerotation } from '@/lib/doc-number'
import { DecimalInput } from '@/components/common/DecimalInput'
import { ChampRemiseGlobale, ChampRemiseLigne } from '@/components/devis/RemiseCommerciale'
import {
  libelleRemiseGlobale, lignesALEchelle, lignesApresRemiseGlobale, lireRemise, montantNetLigne, remiseALEchelle, type Remise,
} from '@/lib/remise-commerciale'
import { buildDocumentLines } from '@/lib/devis-totals'
import { generateDevisPdfV3 } from '@/lib/pdf/devis-pdf-v3'
import type { PdfV3Photo } from '@/lib/pdf/devis-pdf-v3'
import { modeleDocumentSociete } from '@/lib/pdf/modeles-societes'
import { dateDuJourLocale } from '@/lib/documents/date-paiement'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { getDecennaleEligibility } from '@/lib/decennale-eligibility'
import {
  sumMoney,
  round2,
  parseDecimalInput,
  parseDecimalInput4,
  computeAcomptesAmounts,
  assertInvoiceInvariant,
} from '@/lib/money'
import { champsDocumentBtp, formatDelaiExecution } from '@/lib/devis-btp-libelles'
import {
  computeTva,
  validateRegime,
  REGIME_ERROR_MESSAGES,
  localeTva,
  tauxTvaParDefaut,
  tauxTvaSelecteur,
  type TvaRegime,
} from '@/lib/tva-calculator'
import * as Sentry from '@sentry/nextjs'
import { useTranslation, useLocale, traducteurPour } from '@/lib/i18n/context'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { ChantierSelect } from '@/components/dashboard/btp/ChantierSelect'
import { phrasePhotosAnnexePt, traducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { supabase } from '@/lib/supabase'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import { syncDocumentSafe } from '@/lib/document-sync'
import { aNumeroDefinitif, estDocumentEmis } from '@/lib/documents/liste-effective'
import { avecListes } from '@/lib/rapports-listes'
import { lireCatalogueBTPNavigateur } from '@/lib/btp/catalogue-prestations'
import { ribAffiche, ribDuDocument, type InfosPaiement } from '@/lib/rib-profil'
import { dateDuDocument, factureEmise } from '@/lib/documents/date-facture'
import RentabiliteDevisModal from '@/components/dashboard/btp/RentabiliteDevisModal'

/* ─────────────────────────────────────────────────────────────────
   CONSTANTES
   ───────────────────────────────────────────────────────────────── */

const STATUTS_JURIDIQUES = [
  'Entreprise Individuelle (EI)',
  'EURL',
  'SARL',
  'SAS',
  'SASU',
  'SA',
  'Auto-entrepreneur',
] as const

// Unités BTP complètes — alignées avec le catalogue prestations (UNITES_DEVIS)
const UNITES_TABLEAU = [
  // Géométrie
  { value: 'm2',       label: 'm² — Mètre carré' },
  { value: 'ml',       label: 'ml — Mètre linéaire' },
  { value: 'm',        label: 'm — Mètre' },
  { value: 'm3',       label: 'm³ — Mètre cube' },
  // Comptage
  { value: 'u',        label: 'u — Unité' },
  { value: 'pce',      label: 'pce — Pièce' },
  { value: 'ens',      label: 'ens — Ensemble' },
  { value: 'lot',      label: 'lot — Lot' },
  { value: 'pt',       label: 'pt — Point' },
  // Poids / volume liquide
  { value: 'kg',       label: 'kg — Kilogramme' },
  { value: 't',        label: 't — Tonne' },
  { value: 'L',        label: 'L — Litre' },
  // Conditionnement chantier
  { value: 'sac',      label: 'sac — Sac' },
  { value: 'rl',       label: 'rl — Rouleau' },
  { value: 'palette',  label: 'palette' },
  { value: 'benne',    label: 'benne' },
  { value: 'camion',   label: 'camion' },
  // Temps
  { value: 'h',        label: 'h — Heure' },
  { value: 'j',        label: 'j — Jour' },
  { value: 'sem',      label: 'sem — Semaine' },
  // Facturation
  { value: 'f',        label: 'f — Forfait' },
] as const

// Mapping catalogue BTP → devis (identifiants courts). Partagé entre
// l'aliment allServices et selectMotif (étapes).
const UNIT_CATALOGUE_TO_DEVIS: Record<string, string> = {
  'm²': 'm2', 'm2': 'm2', 'ml': 'ml', 'm': 'm', 'm³': 'm3', 'm3': 'm3',
  'u': 'u', 'pce': 'pce', 'ens': 'ens', 'lot': 'lot', 'pt': 'pt',
  'kg': 'kg', 't': 't', 'L': 'L', 'l': 'L',
  'sac': 'sac', 'rl': 'rl', 'palette': 'palette', 'benne': 'benne', 'camion': 'camion',
  'h': 'h', 'jour': 'j', 'j': 'j', 'semaine': 'sem', 'sem': 'sem',
  'forfait': 'f', 'f': 'f',
}
function mapCatalogueUnit(u?: string): string {
  if (!u) return 'u'
  return UNIT_CATALOGUE_TO_DEVIS[u] || 'u'
}

/** Élément du catalogue du module Prestations, tel que le formulaire le lit (lib/btp/catalogue-prestations.ts). */
interface ElementCatalogueFormulaire {
  id: number
  name: string
  type: string
  description?: string
  price?: { min?: number; max?: number }
  unit?: string
  etapes?: Array<string | { label: string; price?: number; unit?: string }>
}

const DECLENCHEURS_ACOMPTE = [
  'À la signature',
  'Au démarrage',
  'À mi-chantier',
  'À la livraison',
  '30 jours',
  '60 jours',
] as const

// Plafond espèces : variable selon statut client (B2C 1 000 €, B2B 3 000 €,
// touriste non résident fiscal FR 15 000 €). Mention générique pour ne pas
// induire en erreur — l'artisan reste responsable du respect du plafond.
// Ref : art. L.112-6 C. monétaire et financier + décret 2015-741.
const MODES_PAIEMENT = [
  'Virement bancaire',
  'Chèque',
  'Carte bancaire',
  'Espèces (selon plafond légal applicable)',
  'Prélèvement SEPA',
] as const

const DELAIS_PAIEMENT = [
  'Comptant à réception',
  '30 jours',
  '45 jours fin de mois',
  '60 jours',
] as const

const ESCOMPTES = [
  'Aucun escompte accordé pour paiement anticipé',
  '1 % pour paiement à 10 jours',
  '2 % pour paiement comptant',
] as const

const TYPES_ASSURANCE = [
  { value: 'rc_pro',    label: 'RC Professionnelle' },
  { value: 'decennale', label: 'Décennale' },
  { value: 'both',      label: 'RC Pro + Décennale' },
] as const

/* ─────────────────────────────────────────────────────────────────
   HELPERS
   ───────────────────────────────────────────────────────────────── */

const fmt = (n: number) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

/** Nom d'un élément du catalogue dans les listes : son prix repris par la ligne, sinon sa fourchette ; sur devis, rien. */
const nomEtPrixCatalogue = (s: ServiceBasic) => {
  const prix = libellePrixCatalogue(s, fmt)
  return prix ? `${s.name} — ${prix}` : s.name
}

/**
 * Largeurs des colonnes des tableaux de lignes (Désignation, Qté, Unité, Prix, [Remise], TVA,
 * Total HT, Total TTC, suppression). Sans colonne Remise (Portugal, hors de ce lot) : largeurs
 * d'origine. `derniere` : 4 % pour les tableaux fixes, 6 % pour les tables personnalisées.
 * TVA à 12 % (accord de Frédéric du 13/11/2026) : à 8 %, le sélecteur ne montrait que sa flèche
 * (taux illisible) ; 4 points pris sur la désignation. Taux lisible dès 1 280 px de large.
 */
function largeursColonnes(avecRemise: boolean, derniere: string): Array<{ cle: string; largeur: string }> {
  const colonnes = (largeurs: string[], cles: string[]) => cles.map((cle, i) => ({ cle, largeur: largeurs[i] }))
  if (!avecRemise) {
    return colonnes(['28%', '7%', '11%', '12%', '8%', '14%', '14%', derniere],
      ['designation', 'quantite', 'unite', 'prix', 'tva', 'total-ht', 'total-ttc', 'action'])
  }
  return colonnes([derniere === '6%' ? '18%' : '20%', '7%', '9%', '11%', '11%', '12%', '13%', '13%', derniere],
    ['designation', 'quantite', 'unite', 'prix', 'remise', 'tva', 'total-ht', 'total-ttc', 'action'])
}

// Mode « Acompte » du formulaire : lignes et remises en euros mises à la même échelle que les prix
// (lib/remise-commerciale.ts ; une remise en % ne bouge pas).
const scaleRemise = remiseALEchelle
const scaleLinesBy = (arr: ProductLine[], r: number): ProductLine[] => lignesALEchelle(arr, r)

// fmtN / fmtN4 / fmtQty : extraits dans lib/devis-format.ts (partagés avec le
// formulaire artisan, audit 2026-06-10). fmt (€) reste local (non mutualisé).

// DecimalInput : extrait dans components/common/DecimalInput.tsx (partagé avec
// le formulaire artisan, audit 2026-06-10). Gagne au passage le select() au
// focus (saisie par-dessus sans effacer) — harmonisation UX autorisée par Frédéric.

// Numéro légal : du serveur seulement (route /api/doc-number, puis fonction next_doc_number). Le compteur du
// navigateur (localFallbackDocNumber), que le serveur ignore, n'est plus utilisé ici : il pouvait donner le même
// numéro à deux factures (audit du 11/11/2026, constat documents-cycle-1). Sans numéro du serveur, le document reste
// un brouillon (lib/emission-hors-serveur.ts).

// Identité document : UUID stable via stableDocId() (lib/devis-utils). Un
// brouillon n'a PAS de numéro (numéro légal tiré à la validation seulement) ;
// l'identité de la ligne EST l'id, donc deux brouillons ne s'écrasent jamais.

/* ─────────────────────────────────────────────────────────────────
   COMPOSANT
   ───────────────────────────────────────────────────────────────── */

export default function DevisFactureFormBTP({
  artisan,
  services,
  bookings,
  initialDocType = 'devis',
  initialData,
  onBack,
  onSave,
}: DevisFactureFormProps) {
  const today = dateDuJourLocale()
  const { t } = useTranslation()
  const locale = useLocale()
  // Textes de l'écran en portugais sur /pt (lib/devis-btp-traduction.ts) ; en français, rendu identique à avant.
  // Les valeurs enregistrées (mode et délai de paiement, escompte, déclencheur d'acompte…) restent en français :
  // les PDF et le calcul de l'échéance les lisent ainsi.
  const tx = useMemo(() => traducteurDevisBtp(locale), [locale])
  // Langue du DOCUMENT : celle de la fiche de la société, pas celle de l'écran (lib/btp/langue-documents.ts). Pays de
  // TVA, valeurs par défaut, mentions légales et PDF la suivent ; libellés, aides et messages restent dans la langue de
  // l'écran (tx, locale). Une société française ouverte sur /pt garde des devis et factures français (constat du
  // 27/11/2026), une société portugaise ouverte sur /fr des orçamentos et faturas portugais.
  const langueDoc = langueDocumentsBtp(artisan, locale)
  const txDoc = useMemo(() => traducteurDevisBtp(langueDoc), [langueDoc])
  // Taux de TVA du pays (lib/tva-calculator.ts) : une ligne neuve part à 23 % pour une société portugaise et propose
  // 23, 13, 6 et 0 % ; en France, 20 % et 20, 10, 5,5 et 0 % comme avant. Une ligne enregistrée garde son taux.
  const paysTva = localeTva(langueDoc)
  const tauxTvaDefaut = tauxTvaParDefaut(paysTva)
  // Première ligne d'une table ajoutée : 10 % en France (comportement antérieur), le taux normal au Portugal.
  const tauxTvaTableAjoutee = paysTva === 'pt' ? tauxTvaDefaut : 10

  /* ──────── State ──────── */
  const [docType, setDocType] = useState<'devis' | 'facture'>(
    (initialData?.docType as 'devis' | 'facture') || initialDocType
  )
  // Numéro de document : initialement vide ou hérité de initialData. La séquence
  // continue (RPC `next_doc_number`) est appelée à la première sauvegarde via
  // `fetchDocNumber()`. Évite : doublons localStorage entre devices, trous dans
  // la séquence (art. 242 nonies A I 2° CGI), préfixes mélangés DEV/FACT.
  const [docNumber, setDocNumber] = useState<string>(initialData?.docNumber || '')
  // Document émis, ou déjà au numéro d'une série (DEV, FACT…) : son type ne change plus (25/12/2026). L'onglet faisait
  // d'un devis validé une facture à son numéro, à sa date et à sa place. Statut lu sur le document ouvert : choisir le
  // sous-type « Acompte » vide le numéro.
  const typeFige = estDocumentEmis(initialData) || aNumeroDefinitif({ docNumber })
  /** Onglet de l'autre type quand celui du document est figé : grisé, la raison au survol. Un ancien avoir (type « avoir ») vaut facture. */
  const ongletFige = (type: 'devis' | 'facture') => (typeFige && (docType === 'devis') !== (type === 'devis')
    ? { disabled: true, title: tx('Document déjà numéroté ou envoyé : son type ne change plus. Pour facturer un devis, utilisez « Facturer » dans la liste.') }
    : {})
  /**
   * Onglets : l'autre type est un autre document, avec son identifiant et sa date. Avec un seul identifiant, le brouillon
   * de devis enregistré remplaçait celui de la facture au rechargement (la liste réunit devis et factures par identifiant).
   */
  const changerDeType = (type: 'devis' | 'facture') => {
    if ((docType === 'devis') !== (type === 'devis')) {
      setDocId(autreDoc.id)
      // Brouillon de devis d'un autre jour : la facture se date du jour (antidatage interdit, initialBtpDocDate).
      setDocDate(autreDoc.date ?? (type === 'facture' ? today : docDate))
      setAutreDoc({ id: docId, date: docDate })
    }
    setDocType(type)
  }
  /**
   * Chantier auquel ce document est rattaché (colonne `chantier_id`, migration 060).
   *
   * Jusqu'au 26/11/2026 ce formulaire ignorait entièrement ce champ. Or `buildPayload` est une liste explicite :
   * tout champ absent est perdu à l'enregistrement, et l'upsert de `/api/devis/sync` écrit la ligne ENTIÈRE. Un
   * devis rattaché depuis l'écran Chantiers était donc DÉLIÉ en silence à la première retouche — et le CA par
   * chantier de l'écran Rentabilité, qui n'impute que les documents rattachés, restait à 0 €.
   */
  const [chantierId, setChantierId] = useState<string>((initialData as { chantierId?: string } | undefined)?.chantierId || '')
  /**
   * Le sélecteur de chantier a été touché pendant cette saisie. Sans cela, un document dont la copie ne connaît pas
   * son chantier envoyait « aucun chantier » (chaîne vide) et la synchronisation le DÉLIAIT : copie en mémoire lue
   * avant un rattachement fait dans l'écran Obras (« Associar orçamento », obra créée depuis ce devis), puis rouvert
   * ici, l'enregistrement automatique d'un brouillon suffisait (relecture adverse du 28/11/2026). Le vide ne part
   * plus que s'il a été choisi.
   */
  const chantierChoisiRef = React.useRef(false)
  const docNumberRef = React.useRef<string>(initialData?.docNumber || '')
  // Identité stable de la ligne (UUID). initialData.id prime (doc existant, ou
  // adopté depuis le cloud au hydrate) ; sinon nouvel UUID = nouveau document.
  const [docId, setDocId] = useState<string>(() => (initialData as { id?: string } | undefined)?.id || stableDocId())
  // Document de l'autre onglet : son identifiant, et sa date s'il a déjà été affiché (voir changerDeType).
  const [autreDoc, setAutreDoc] = useState<{ id: string; date?: string }>(() => ({ id: stableDocId() }))
  const [docTitle, setDocTitle] = useState(initialData?.docTitle || '')

  // Entreprise
  // Champ verrouillé, « défini à l'inscription » : forme du profil, sauf document déjà enregistré (figée avec lui ;
  // une société portugaise ne garde jamais l'EI de ses premiers documents : statutJuridiqueDocumentBtp)
  const [statutJuridique, setStatutJuridique] = useState(() =>
    statutJuridiqueInitialBtp(initialData, artisan?.legal_form))
  const [companyName, setCompanyName] = useState(initialData?.companyName || artisan?.company_name || '')
  const [companySiret, setCompanySiret] = useState(initialData?.companySiret || artisan?.siret || '')
  // L'adresse arrive parfois en MAJ depuis le Kbis (KINNOVA GROUP 115 RUE …).
  // titleCaseAddress no-op si déjà en casse mixte → safe pour les saisies utilisateur.
  const [companyAddress, setCompanyAddress] = useState(
    titleCaseAddress(initialData?.companyAddress || (artisan as { company_address?: string })?.company_address || artisan?.address || '')
  )
  // BTP — champs légaux : priorité initialData → DB (artisan) → localStorage → ''
  // Saisis une fois dans Mon profil, persistés en DB, repris ici sans re-saisie.
  const [companyRCS, setCompanyRCS] = useState(() => {
    if (initialData?.companyRCS) return initialData.companyRCS
    if ((artisan as { rcs_number?: string })?.rcs_number) return (artisan as { rcs_number?: string }).rcs_number!
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { companyRCS?: string }) => d.companyRCS)
      if (last?.companyRCS) return last.companyRCS
    } catch { /* ignore */ }
    return ''
  })
  const [companyPhone, setCompanyPhone] = useState(initialData?.companyPhone || artisan?.phone || '')
  const [companyEmail, setCompanyEmail] = useState(initialData?.companyEmail || artisan?.email || '')
  const [tvaNumber, setTvaNumber] = useState(() => {
    if (initialData?.tvaNumber) return initialData.tvaNumber
    if ((artisan as { tva_intra?: string })?.tva_intra) return (artisan as { tva_intra?: string }).tva_intra!
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { tvaNumber?: string }) => d.tvaNumber)
      if (last?.tvaNumber) return last.tvaNumber
    } catch { /* ignore */ }
    return ''
  })
  const [companyAPE, setCompanyAPE] = useState(() => {
    if ((initialData as { companyAPE?: string })?.companyAPE) return (initialData as { companyAPE?: string }).companyAPE!
    if ((artisan as { ape_code?: string })?.ape_code) return (artisan as { ape_code?: string }).ape_code!
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { companyAPE?: string }) => d.companyAPE)
      if (last?.companyAPE) return last.companyAPE
    } catch { /* ignore */ }
    return ''
  })
  const [companyCapital, setCompanyCapital] = useState(() => {
    if (initialData?.companyCapital) return initialData.companyCapital
    if ((artisan as { share_capital?: string })?.share_capital) return (artisan as { share_capital?: string }).share_capital!
    // Cherche le capital dans les derniers documents créés
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { companyCapital?: string }) => d.companyCapital)
      if (last?.companyCapital) return last.companyCapital
    } catch { /* ignore */ }
    return ''
  })

  // Assurance & Médiation — fallback depuis derniers documents
  const [insuranceType, setInsuranceType] = useState<'rc_pro' | 'decennale' | 'both'>(() => {
    if (initialData?.insuranceType) return initialData.insuranceType
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { insuranceType?: string }) => d.insuranceType)
      if (last?.insuranceType) return last.insuranceType as 'rc_pro' | 'decennale' | 'both'
    } catch { /* ignore */ }
    const artisanType = (artisan as unknown as { insurance_type?: string })?.insurance_type
    if (artisanType === 'rc_pro' || artisanType === 'decennale' || artisanType === 'both') {
      return artisanType
    }
    return 'rc_pro'
  })
  // BTP — Assurance & Médiateur : priorité initialData → artisan (DB) → localStorage → default.
  // Profil = source de vérité ; localStorage reste un dernier filet de secours pour les anciens devis.
  const _artA = artisan as unknown as Record<string, string | undefined>
  const [insuranceName, setInsuranceName] = useState(() => {
    if (initialData?.insuranceName) return initialData.insuranceName
    if (_artA?.insurance_name) return _artA.insurance_name
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { insuranceName?: string }) => d.insuranceName)
      if (last?.insuranceName) return last.insuranceName
    } catch { /* ignore */ }
    return ''
  })
  const [insuranceNumber, setInsuranceNumber] = useState(() => {
    if (initialData?.insuranceNumber) return initialData.insuranceNumber
    if (_artA?.insurance_number) return _artA.insurance_number
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { insuranceNumber?: string }) => d.insuranceNumber)
      if (last?.insuranceNumber) return last.insuranceNumber
    } catch { /* ignore */ }
    return ''
  })
  const [insuranceCoverage, setInsuranceCoverage] = useState(() => {
    // Société portugaise : « France métropolitaine » (défaut de la fiche, recopié dans ses documents) n'est jamais
    // sa couverture, la source suivante est lue (couvertureAssuranceBtp) ; société française : comme avant.
    const couverture = (saisie?: string | null) => couvertureAssuranceBtp(saisie, artisan?.legal_form)
    if (couverture(initialData?.insuranceCoverage)) return couverture(initialData?.insuranceCoverage)
    if (couverture(_artA?.insurance_coverage)) return couverture(_artA?.insurance_coverage)
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { insuranceCoverage?: string }) => couverture(d.insuranceCoverage))
      if (last?.insuranceCoverage) return last.insuranceCoverage
    } catch { /* ignore */ }
    return langueDoc === 'pt' || statutPortugais(artisan?.legal_form) ? 'Portugal continental' : 'France métropolitaine'
  })
  const [mediatorName, setMediatorName] = useState(() => {
    if (initialData?.mediatorName) return initialData.mediatorName
    if (_artA?.mediator_name) return _artA.mediator_name
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { mediatorName?: string }) => d.mediatorName)
      if (last?.mediatorName) return last.mediatorName
    } catch { /* ignore */ }
    return ''
  })
  const [mediatorUrl, setMediatorUrl] = useState(() => {
    if (initialData?.mediatorUrl) return initialData.mediatorUrl
    if (_artA?.mediator_url) return _artA.mediator_url
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const last = [...docs, ...drafts].find((d: { mediatorUrl?: string }) => d.mediatorUrl)
      if (last?.mediatorUrl) return last.mediatorUrl
    } catch { /* ignore */ }
    return ''
  })

  // TVA
  const [tvaEnabled] = useState(true) // Sociétés pro : TVA obligatoire
  // Régime TVA appliqué au document — source unique de vérité.
  //   classique           : assujetti normal, TVA collectée par taux
  //   autoliquidation_btp : sous-traitance BTP (CGI art. 283, 2 nonies)
  //                         La TVA est due par le donneur d'ordre. Mention obligatoire,
  //                         lignes forcées à 0 %, total = HT.
  //   franchise_293b      : franchise en base (CGI art. 293 B). Non exposé côté BTP
  //                         pour V1 (rare pour BTP pros, CA > seuil), mais supporté
  //                         par le module si jamais activé via initialData.
  // Migration douce : si initialData a l'ancien flag boolean `autoliquidationBTP`,
  // on convertit en régime.
  const [regimeTva, setRegimeTva] = useState<TvaRegime>(() => {
    const initData = initialData as { regimeTva?: TvaRegime; autoliquidationBTP?: boolean }
    if (initData?.regimeTva && ['classique', 'franchise_293b', 'autoliquidation_btp'].includes(initData.regimeTva)) {
      return initData.regimeTva
    }
    if (initData?.autoliquidationBTP) return 'autoliquidation_btp'
    return 'classique'
  })
  // Dérivé pour rétro-compat avec le PDF V3 (lib/pdf/devis-pdf-v3.ts utilise
  // `autoliquidationBTP` comme flag, on garde ce nom dans le payload).
  const autoliquidationBTP = regimeTva === 'autoliquidation_btp'

  // Client
  const [clientType, setClientType] = useState<'particulier' | 'professionnel'>(
    (initialData?.clientType as 'particulier' | 'professionnel') || 'particulier'
  )
  const [clientName, setClientName] = useState(initialData?.clientName || '')
  const [clientEmail, setClientEmail] = useState(initialData?.clientEmail || '')
  const [clientPhone, setClientPhone] = useState(initialData?.clientPhone || '')
  const [clientSiret, setClientSiret] = useState(initialData?.clientSiret || '')
  const [clientAddress, setClientAddress] = useState(initialData?.clientAddress || '')
  // BTP — identité et adresse client détaillées (pré-remplies depuis la base clients)
  // Document neuf prérempli d'une adresse sur une seule ligne (agenda, Fixy, ancienne fiche client), sans les champs
  // détaillés : elle y est découpée (rue, code postal, ville, pays ; lib/devis-prerempli.ts). Ces champs, obligatoires,
  // restaient vides (09/12/2026). Un document numéroté garde ce qu'il porte ; un brouillon enregistré à l'adresse
  // « Portugal » (le pays seul y était recopié) s'ouvre sans rue. Le pays de cette adresse passe devant celui reçu avec
  // elle (bouton « Devis » d'une fiche client), que la base clients met à « France » par défaut : il en retirait
  // « Portugal ».
  const [adresseDecoupee] = useState(() => {
    const init = initialData as Record<string, unknown> | undefined
    const detaillee = ['clientStreet', 'clientFloor', 'clientApartmentNumber', 'clientPostalCode', 'clientCity']
      .some((cle) => typeof init?.[cle] === 'string' && (init[cle] as string).trim() !== '')
    const uneLigne = typeof initialData?.clientAddress === 'string' ? initialData.clientAddress.trim() : ''
    return !detaillee && !initialData?.docNumber && uneLigne ? decouperAdresse(uneLigne) : null
  })
  const [clientFirstName, setClientFirstName] = useState((initialData as Record<string, unknown>)?.clientFirstName as string || '')
  const [clientLastName, setClientLastName] = useState((initialData as Record<string, unknown>)?.clientLastName as string || '')
  const [clientStreet, setClientStreet] = useState((initialData as Record<string, unknown>)?.clientStreet as string || adresseDecoupee?.rue || '')
  const [clientFloor, setClientFloor] = useState((initialData as Record<string, unknown>)?.clientFloor as string || '')
  const [clientApartmentNumber, setClientApartmentNumber] = useState((initialData as Record<string, unknown>)?.clientApartmentNumber as string || '')
  const [clientPostalCode, setClientPostalCode] = useState((initialData as Record<string, unknown>)?.clientPostalCode as string || adresseDecoupee?.codePostal || '')
  const [clientCity, setClientCity] = useState((initialData as Record<string, unknown>)?.clientCity as string || adresseDecoupee?.ville || '')
  const [clientCountry, setClientCountry] = useState(adresseDecoupee?.pays || ((initialData as Record<string, unknown>)?.clientCountry as string) || (langueDoc === 'pt' ? 'Portugal' : 'France'))

  // BTP — composer clientName à partir de prénom+nom (B2C uniquement)
  // Le PDF V3 utilise clientName ; les champs détaillés sont aussi persistés à part pour la base clients
  useEffect(() => {
    if (clientType !== 'particulier') return
    const composed = `${clientFirstName} ${clientLastName}`.trim()
    if (composed) setClientName(composed)
  }, [clientFirstName, clientLastName, clientType])

  // BTP — composer clientAddress à partir des champs adresse détaillés (rue, étage, app, CP, ville, pays)
  // Champs détaillés vidés : l'adresse que cet effet avait composée est vidée aussi (elle restait sur le PDF,
  // 09/12/2026). Une adresse venue d'ailleurs reste telle quelle : reçue sans champ détaillé (le pays seul), ou apportée
  // par le client importé de la base (selectClient).
  const adresseComposee = React.useRef<string | null>(null)
  // Document déjà enregistré (documentExistant ; un duplicata est neuf) avec ses propres champs détaillés : son adresse
  // reste celle qu'il porte tant que ces champs sont ceux qu'il a enregistrés. Composée avant le 18/12/2026, elle écrit
  // le pays en français, « Autre » compris : recomposée à l'ouverture, elle changeait (sauvegarde automatique, PDF d'un
  // document émis).
  const champsAdresse = [clientStreet, clientFloor, clientApartmentNumber, clientPostalCode, clientCity, clientCountry].join('\n')
  const [adresseEnregistree] = useState(() => {
    const adresse = initialData?.clientAddress || ''
    return documentExistant(initialData) && !adresseDecoupee && adresse.trim()
      ? { adresse, champs: champsAdresse }
      : null
  })
  useEffect(() => {
    const parts: string[] = []
    if (clientStreet.trim()) parts.push(clientStreet.trim())
    const fa = [
      clientFloor.trim() ? `Étage ${clientFloor.trim()}` : '',
      clientApartmentNumber.trim() ? `Apt ${clientApartmentNumber.trim()}` : '',
    ].filter(Boolean).join(' ')
    if (fa) parts.push(fa)
    const cityLine = [clientPostalCode.trim(), clientCity.trim()].filter(Boolean).join(' ')
    if (cityLine) parts.push(cityLine)
    // Pays dans la langue du document (txDoc) : « Suíça » sur un orçamento, « Suisse » sur un devis ; la valeur du
    // sélecteur reste française. Ni la France, omise depuis l'origine, ni « Autre », qui n'est pas un pays (18/12/2026).
    const pays = clientCountry.trim()
    if (pays && pays !== 'France' && pays !== 'Autre') parts.push(txDoc(pays))
    // Le pays seul n'est pas une adresse : sans rue, étage, appartement, code postal ni ville, l'adresse reçue reste
    // telle quelle (elle devenait « Portugal » pour une société portugaise, 09/12/2026).
    const adresseDetaillee = Boolean(clientStreet.trim() || fa || cityLine)
    if (adresseDetaillee && adresseEnregistree?.champs === champsAdresse) {
      adresseComposee.current = adresseEnregistree.adresse
      setClientAddress(adresseEnregistree.adresse)
    } else if (adresseDetaillee) {
      const composee = parts.join(', ')
      adresseComposee.current = composee
      setClientAddress(composee)
    } else if (adresseComposee.current !== null) {
      const derniere = adresseComposee.current
      adresseComposee.current = null
      setClientAddress((actuelle) => (actuelle === derniere ? '' : actuelle))
    }
  }, [clientStreet, clientFloor, clientApartmentNumber, clientPostalCode, clientCity, clientCountry, champsAdresse, adresseEnregistree, txDoc])

  const [interventionAddress, setInterventionAddress] = useState(initialData?.interventionAddress || '')
  const [interventionBatiment, setInterventionBatiment] = useState(initialData?.interventionBatiment || '')
  const [interventionEtage, setInterventionEtage] = useState(initialData?.interventionEtage || '')
  const [interventionEspacesCommuns, setInterventionEspacesCommuns] = useState(initialData?.interventionEspacesCommuns || '')
  const [interventionExterieur, setInterventionExterieur] = useState(initialData?.interventionExterieur || '')
  const [ordreDeService, setOrdreDeService] = useState(initialData?.ordreDeService || '')

  // Document
  // Antidatage interdit (art. 1737-II CGI, pénalité jusqu'à 50 %) : une facture
  // brouillon (issue d'une conversion devis → facture) ne peut hériter du
  // docDate du devis. Date d'émission = today (art. 289 CGI + pratique Henrri/
  // EBP/Pennylane/Sage). Préserve la date d'origine pour les factures déjà
  // émises — historisation comptable (arrêté 22 mars 2017).
  const [docDate, setDocDate] = useState(() => dateDuDocument(initialData ?? {}, today))
  const [docValidity, setDocValidity] = useState<number>(initialData?.docValidity || 30)
  const [executionDelayDays, setExecutionDelayDays] = useState<number>(initialData?.executionDelayDays || 0)
  const [executionDelayType, setExecutionDelayType] = useState<string>(initialData?.executionDelayType || 'ouvres')
  // Sous-type facture (méthode pro 2026, cf. lib/devis-types.ts).
  // 'standard'  = après prestation (cas général)
  // 'acompte'   = versement avant prestation (TVA exigible à l'encaissement)
  // 'situation' = facturation à l'avancement (BTP chantier long)
  // 'avoir'     = note de crédit annulant tout ou partie d'une facture émise
  type FactureSubType = 'standard' | 'acompte' | 'situation' | 'avoir'
  const initialSubType = ((initialData as { factureSubType?: FactureSubType } | undefined)?.factureSubType) || 'standard'
  const [factureSubType, setFactureSubType] = useState<FactureSubType>(initialSubType)
  const [situationNumber, setSituationNumber] = useState<number | undefined>(
    (initialData as { situationNumber?: number } | undefined)?.situationNumber
  )
  const [situationAvancement, setSituationAvancement] = useState<number | undefined>(
    (initialData as { situationAvancement?: number } | undefined)?.situationAvancement
  )
  // ─── Champs spécifiques acompte fractionné ───
  const [acompteOrdre, setAcompteOrdre] = useState<number | undefined>(
    (initialData as { acompteOrdre?: number } | undefined)?.acompteOrdre
  )
  const [acompteTotal, setAcompteTotal] = useState<number | undefined>(
    (initialData as { acompteTotal?: number } | undefined)?.acompteTotal
  )
  const [acomptePourcentage, setAcomptePourcentage] = useState<number | undefined>(
    (initialData as { acomptePourcentage?: number } | undefined)?.acomptePourcentage
  )
  // ─── Champs spécifiques avoir ───
  const [parentInvoiceNumber, setParentInvoiceNumber] = useState<string>(
    ((initialData as { parentInvoiceNumber?: string } | undefined)?.parentInvoiceNumber) || ''
  )
  const [avoirMotif, setAvoirMotif] = useState<string>(
    ((initialData as { avoirMotif?: string } | undefined)?.avoirMotif) || ''
  )
  // Parser prix HT — autorise les valeurs négatives en mode AVOIR (annulation).
  // Référencé par tous les inputs de prix unitaire HT (labor, matériaux, frais,
  // custom tables) pour respecter la sémantique de l'avoir (montants négatifs).
  const priceHtParser = React.useMemo(
    () => (v: string | number) => parseDecimalInput4(v, undefined, { allowNegative: factureSubType === 'avoir' }),
    [factureSubType],
  )
  // Table « Acomptes déjà facturés (à déduire) » d'une facture de solde : montants négatifs.
  // Sans cela, retoucher une déduction la remettrait à 0 sans pouvoir la ressaisir.
  const priceHtParserDeduction = React.useMemo(
    () => (v: string | number) => parseDecimalInput4(v, undefined, { allowNegative: true }),
    [],
  )
  // Date de prestation (différente de la date d'émission, date de rédaction du document). Sur un devis, c'est le
  // début du chantier (libellé « Début du chantier » / « Início da obra » depuis le 01/12/2026), repris par Obras
  // comme début de l'obra importée ; sur une facture, la date de la prestation. Optionnelle : si vide, le PDF par
  // défaut affiche "À convenir" (même logique que executionDelay vide).
  const [prestationDate, setPrestationDate] = useState<string>(initialData?.prestationDate || '')
  // Début du chantier lu par l'aperçu des mentions (jj/mm/aaaa, comme le PDF) ; '' si aucune date valide.
  const debutChantierAffiche = /^\d{4}-\d{2}-\d{2}$/.test(prestationDate) ? prestationDate.split('-').reverse().join('/') : ''

  // RIB & coordonnées bancaires — chargés depuis le profil paramètres entreprise
  // (/api/artisan-payment-info) puis injectés dans le PDF V3 (au pied du document
  // sous les notes). Bug 04/05/2026 : avant, l'IBAN était hardcodé '' lors de la
  // génération PDF → rien ne s'affichait malgré le toggle « RIB ajouté
  // automatiquement ». Fix : fetch async au montage du form.
  // Les cases « Afficher sur les devis » et « Afficher sur les factures » du profil sont suivies (lib/rib-profil.ts).
  const [infosPaiement, setInfosPaiement] = useState<InfosPaiement | null>(null)
  const ribProfil = infosPaiement && ribDuDocument(infosPaiement, docType)
  const ribMasque = infosPaiement !== null && !ribAffiche(infosPaiement, docType)
  const profileIban = ribProfil?.iban ?? ''
  const profileBic = ribProfil?.bic ?? ''
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) return
        const res = await fetch('/api/artisan-payment-info', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (!res.ok) return
        const data = await res.json() as InfosPaiement
        if (!cancelled) setInfosPaiement(data)
      } catch (e) {
        // Silent fail — le PDF se génère sans IBAN si l'API échoue.
        console.warn('[BTP form] Loading payment info failed:', e)
      }
    })()
    return () => { cancelled = true }
  }, [])

  // Lignes prestations
  const [lines, setLines] = useState<ProductLine[]>(
    initialData?.lines && initialData.lines.length > 0
      ? initialData.lines
      : [{ id: 1, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }]
  )
  // Lignes matériaux (section séparée)
  //
  // Bug fix 2026-05-12 : avant, ces 2 useState ignoraient `initialData` et
  // partaient toujours sur un placeholder vide. Symptôme reporté : "quand
  // j'enregistre le devis et que je le rouvre, la table matériaux et frais
  // annexes qui étaient remplis disparaissent". Résultat en cascade : si
  // l'utilisateur cliquait Aperçu après réouverture, le PDF V3 ne voyait que
  // des lignes vides → section "Frais annexes" absente du PDF, identique pour
  // matériaux. Fix : hydrater depuis `initialData.materialLines` /
  // `.fraisLines` au mount (même pattern que `lines` ligne 476).
  const _initialMaterial = (initialData as { materialLines?: ProductLine[] } | undefined)?.materialLines
  const _initialFrais = (initialData as { fraisLines?: ProductLine[] } | undefined)?.fraisLines
  const [materialLines, setMaterialLines] = useState<ProductLine[]>(
    Array.isArray(_initialMaterial) && _initialMaterial.length > 0
      ? _initialMaterial
      : [{ id: 1, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }]
  )
  // Lignes frais annexes (déplacements, etc.)
  const [fraisLines, setFraisLines] = useState<ProductLine[]>(
    Array.isArray(_initialFrais) && _initialFrais.length > 0
      ? _initialFrais
      : [{ id: 1, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }]
  )

  // Tables BTP : noms personnalisables, désactivation douce et tables custom additionnelles.
  // L'artisan peut renommer un titre, masquer Matériaux/Frais (la 1ère reste obligatoire),
  // ou créer ses propres sections (corps d'état, sous-traitants, etc.).
  const _initialTables = initialData as Record<string, unknown> | undefined
  const [linesName, setLinesName] = useState<string>((_initialTables?.linesName as string) || (langueDoc === 'pt' ? 'Mão de obra' : "Main d'œuvre"))
  const [materialLinesName, setMaterialLinesName] = useState<string>((_initialTables?.materialLinesName as string) || (langueDoc === 'pt' ? 'Materiais' : 'Matériaux'))
  const [fraisLinesName, setFraisLinesName] = useState<string>((_initialTables?.fraisLinesName as string) || (langueDoc === 'pt' ? 'Despesas acessórias' : 'Frais annexes'))
  const [materialLinesEnabled, setMaterialLinesEnabled] = useState<boolean>(
    typeof _initialTables?.materialLinesEnabled === 'boolean' ? (_initialTables.materialLinesEnabled as boolean) : true
  )
  const [fraisLinesEnabled, setFraisLinesEnabled] = useState<boolean>(
    typeof _initialTables?.fraisLinesEnabled === 'boolean' ? (_initialTables.fraisLinesEnabled as boolean) : true
  )
  const [customTables, setCustomTables] = useState<{ id: string; name: string; category?: 'labor' | 'material' | 'frais'; lines: ProductLine[] }[]>(
    Array.isArray(_initialTables?.customTables) ? (_initialTables.customTables as { id: string; name: string; category?: 'labor' | 'material' | 'frais'; lines: ProductLine[] }[]) : []
  )
  const [showAddTableMenu, setShowAddTableMenu] = useState(false)
  // Modal "Nouvelle table custom" — remplace l'ancien window.prompt() natif
  // (bloquant, non stylable, non automatable). Pattern SaaS pro 2026 : modal React.
  const [newTableModal, setNewTableModal] = useState<{ open: boolean; cat: 'labor' | 'material' | 'frais'; catLabel: string; name: string }>({
    open: false, cat: 'labor', catLabel: "Main d'œuvre", name: '',
  })

  // Dropdown prestation ouvert (lineId ou null)
  const [openPrestaDrop, setOpenPrestaDrop] = useState<number | null>(null)
  useEffect(() => {
    if (!openPrestaDrop) return
    const close = () => setOpenPrestaDrop(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [openPrestaDrop])

  // Acomptes — load saved defaults from localStorage when no initialData.
  // Défaut activé seulement sur DEVIS : l'échéancier se définit au devis. Une
  // facture créée directement (sans devis source) ne porte pas d'échéancier ;
  // une facture issue d'un devis hérite de `initialData.acomptesEnabled`.
  const [acomptesEnabled, setAcomptesEnabled] = useState(initialData?.acomptesEnabled ?? (docType === 'devis'))
  const [acomptes, setAcomptes] = useState<DevisAcompte[]>(() => {
    if (initialData?.acomptes && initialData.acomptes.length > 0) return initialData.acomptes
    try {
      const saved = localStorage.getItem(`fixit_echeancier_default_${artisan?.id || 'default'}`)
      if (saved) {
        const parsed = JSON.parse(saved) as Array<{ label: string; pourcentage: number }>
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((p, i) => ({
            id: `a${i + 1}`,
            ordre: i + 1,
            label: `Acompte ${i + 1}`,
            pourcentage: p.pourcentage,
            declencheur: p.label,
          }))
        }
      }
    } catch { /* ignore corrupt data */ }
    return [{ id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 30, declencheur: 'À la signature' }]
  })

  // Modalités paiement
  const [paymentMode, setPaymentMode] = useState(initialData?.paymentMode || 'Virement bancaire')
  const [paymentDelay, setPaymentDelay] = useState((initialData as { paymentDelay?: string })?.paymentDelay || 'Comptant à réception')
  const [penaltyRate, setPenaltyRate] = useState((initialData as { penaltyRate?: string })?.penaltyRate || (langueDoc === 'pt' ? 'Taxa de juro legal em vigor' : "3 × taux d'intérêt légal en vigueur"))
  const [recoveryFee, setRecoveryFee] = useState((initialData as { recoveryFee?: string })?.recoveryFee || (langueDoc === 'pt' ? '40 € (apenas B2B)' : '40 € (BtoB uniquement)'))
  const [escompte, setEscompte] = useState((initialData as { escompte?: string })?.escompte || ESCOMPTES[0])
  // Remise commerciale sur le total (lib/remise-commerciale.ts), en % ou en € HT. Saisie pour une
  // société française seulement (le Portugal relève d'un autre droit, hors de ce lot) ; une remise posée en
  // français reste appliquée, affichée et enregistrée si le document est rouvert en portugais.
  const remiseDisponible = langueDoc !== 'pt'
  const [remiseGlobale, setRemiseGlobale] = useState<Remise | undefined>(
    () => lireRemise((initialData as { remiseGlobale?: unknown } | undefined)?.remiseGlobale) ?? undefined,
  )
  const langueRemise = langueDoc

  // Notes
  const [notes, setNotes] = useState(initialData?.notes || '')

  // Caractérisation sous-traitance — affichés uniquement en autoliquidation BTP
  // (loi n° 75-1334 du 31/12/1975). Facultatifs mais recommandés pour
  // sécuriser le devis en cas de contrôle fiscal.
  const [marchePrincipalRef, setMarchePrincipalRef] = useState<string>(
    ((initialData as { marchePrincipalRef?: string })?.marchePrincipalRef) || '',
  )
  const [maitreOuvrageFinal, setMaitreOuvrageFinal] = useState<string>(
    ((initialData as { maitreOuvrageFinal?: string })?.maitreOuvrageFinal) || '',
  )

  // Gestion des déchets de chantier (loi AGEC, décret 2020-1817).
  // Art. D.541-45-1 C. env. impose 4 infos précises dans le devis BTP.
  // Pré-rempli avec defaults raisonnables — utilisateur affine selon chantier.
  const [dechetsChantier, setDechetsChantier] = useState<{
    nature: string
    quantiteEstimee: string
    unite: string
    installationNom: string
    installationAdresse: string
    modalitesTri: string
    coutGestion: string
  }>(() => {
    const init = (initialData as { dechetsChantier?: Record<string, string> })?.dechetsChantier || {}
    return {
      nature: init.nature || 'Inertes et non dangereux non inertes',
      quantiteEstimee: init.quantiteEstimee || '',
      unite: init.unite || 'm³',
      installationNom: init.installationNom || '',
      installationAdresse: init.installationAdresse || '',
      modalitesTri: init.modalitesTri || (langueDoc === 'pt' ? 'Triagem seletiva em obra (perigosos separados dos inertes e dos não perigosos)' : 'Tri sélectif sur chantier (dangereux séparés des inertes et non dangereux)'),
      coutGestion: init.coutGestion || (langueDoc === 'pt' ? 'Incluído na prestação' : 'Inclus dans la prestation'),
    }
  })
  const [dechetsExpanded, setDechetsExpanded] = useState<boolean>(false)

  // Rapport d'intervention joint
  const [attachedRapportId, setAttachedRapportId] = useState<string | null>(null)
  const [availableRapports, setAvailableRapports] = useState<Record<string, unknown>[]>([])

  // Photos chantier
  const [availablePhotos, setAvailablePhotos] = useState<Array<{
    id: string; url: string; label?: string; taken_at?: string;
    lat?: number; lng?: number; booking_id?: string
  }>>([])
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set())
  const [photosLoading, setPhotosLoading] = useState(false)

  // Import intervention sélectionnée
  const [selectedBookingId, setSelectedBookingId] = useState('')

  // Import devis fournisseur
  const [supplierScanning, setSupplierScanning] = useState(false)

  // Saving / loading flags
  const [saving, setSaving] = useState(false)
  // Autosave : timestamp du dernier enregistrement automatique du brouillon
  // (affiché en libellé discret « Enregistré » près du bouton brouillon).
  const [lastAutosaveAt, setLastAutosaveAt] = useState<number | null>(null)
  const [pdfLoading, setPdfLoading] = useState(false)

  // Modals
  const [showClientPicker, setShowClientPicker] = useState(false)
  const [clientDb, setClientDb] = useState<Array<{ id: string; name: string; email?: string; phone?: string; siret?: string; mainAddress?: string; address?: string; interventionAddresses?: Array<{ id: string; label: string; address: string }> }>>([])
  const [clientDbSearch, setClientDbSearch] = useState('')
  const [clientDbLoading, setClientDbLoading] = useState(false)
  const [selectedClientInterventionAddresses, setSelectedClientInterventionAddresses] = useState<Array<{ id: string; label: string; address: string }>>([])

  /* ──────── Prestations BTP (merge Supabase services + localStorage catalogue) ──────── */

  // Catalogue du module Prestations, lu une fois : la liste des prestations, celle des matériaux et les étapes reprises
  // viennent de la même lecture (sinon une ligne pourrait recevoir le nom d'une prestation et les étapes d'une autre).
  // Clé du module, à défaut l'ancienne copie ; rien d'enregistré : aucun catalogue, jamais d'exemple (catalogue vierge
  // à la création du compte, demande de Frédéric du 17/11/2026). Lecture seule, rien n'est écrit (constat
  // stockage-local-miroir-10, lib/btp/catalogue-prestations.ts).
  const catalogueBTP = useMemo(() => lireCatalogueBTPNavigateur<ElementCatalogueFormulaire>(artisan?.id), [artisan?.id])

  const allServices = useMemo(() => {
    const supaServices: ServiceBasic[] = (services as ServiceBasic[]) || []
    const localPrest: ServiceBasic[] = catalogueBTP
      .filter(p => p.type === 'prest')
      .map(p => {
        // Unité du catalogue → identifiant court du devis (UNIT_CATALOGUE_TO_DEVIS), notée pour selectMotif
        const descWithUnit = `${p.description || ''} [unit:${mapCatalogueUnit(p.unit)}]`.trim()
        // Fourchette du module (minimum, maximum), lue comme celle des prestations publiées (prixUniqueDuCatalogue).
        return {
          id: `btp_${p.id}`,
          name: p.name,
          price_ht: p.price?.min || 0,
          price_ttc: p.price?.max || 0,
          description: descWithUnit,
        }
      })

    const names = new Set(supaServices.map(s => s.name.toLowerCase()))
    return [...supaServices, ...localPrest.filter(lp => !names.has(lp.name.toLowerCase()))]
  }, [services, catalogueBTP])

  // Matériaux du même catalogue (type === 'mat'). Leur fourchette est notée dans l'étiquette de la description, comme
  // celle d'une prestation publiée : la liste l'affiche (nomEtPrixCatalogue) ; price_ht est le prix que la ligne
  // reprend, une fourchette ou « sur devis » restant à chiffrer (prixUniqueDuCatalogue).
  const allMaterials = useMemo(() => catalogueBTP
    .filter(p => p.type === 'mat')
    .map(p => {
      const description = descriptionAvecFourchette('', { unit: mapCatalogueUnit(p.unit), min: p.price?.min || 0, max: p.price?.max || 0 })
      return { id: `btp_mat_${p.id}`, name: p.name, description, price_ht: prixUniqueDuCatalogue({ description }) }
    }), [catalogueBTP])

  /* ──────── Calculs ──────── */

  // Recalcule totalHT à chaque modif d'une ligne — `mulMoney` arrondit à 2
  // décimales et garantit l'absence de drift IEEE 754 (cf. lib/money.ts).
  const recalcLine = useCallback((line: ProductLine): ProductLine => {
    // Remise de la ligne déduite (lib/remise-commerciale.ts) ; sans remise : quantité × prix.
    const totalHT = montantNetLigne(line.qty || 0, line.priceHT || 0, line.remise)
    return { ...line, totalHT }
  }, [])

  // Ligne remisée : TOTAL HT / TOTAL TTC calculés (prix × quantité − remise), non saisissables —
  // on modifie alors le prix, la quantité ou la remise.
  // Styles en ligne : ces cellules sont rendues hors de l'arbre JSX du formulaire, la feuille
  // `.dv-presta-table td` (styled-jsx) ne s'y applique pas. Padding aligné sur le texte des champs.
  const STYLE_TOTAL_REMISE: React.CSSProperties = {
    textAlign: 'right', verticalAlign: 'top', padding: '13px 8px 6px', borderBottom: '1px solid #F0F0F0',
    fontWeight: 600, color: '#1a1a1a', fontVariantNumeric: 'tabular-nums', fontSize: 12,
  }
  const cellulesTotauxRemises = (lineHT: number, lineTTC: number) => (
    <>
      <td style={STYLE_TOTAL_REMISE} title={tx('Total après remise')}>{fmtN(lineHT)}</td>
      <td style={STYLE_TOTAL_REMISE} title={tx('Total après remise')}>{fmtN(lineTTC)}</td>
    </>
  )

  /**
   * Récupère le prochain numéro de document via la séquence atomique serveur
   * (art. 242 nonies A I 2° CGI : numérotation continue, sans rupture).
   *
   * Deux sources, toutes deux sur le serveur :
   * 1. API HTTP /api/doc-number (avec rate limit + auth Bearer)
   * 2. RPC Supabase `next_doc_number` (SECURITY DEFINER)
   * Sans numéro de l'une ou de l'autre : NumerotationIndisponibleError. Plus de compteur du navigateur (il pouvait
   * diverger entre appareils et donner le même numéro à deux factures) : le document reste un brouillon.
   *
   * Préfixes selon docType : DEV-/FACT-/AV-. La séquence est PAR docType,
   * pas partagée — devis et factures ont leur compteur indépendant.
   */
  const fetchDocNumber = useCallback(async (): Promise<string> => {
    if (docNumberRef.current) return docNumberRef.current
    const year = new Date().getFullYear()
    // Sous-type 'avoir' (méthode pro BTP 2026) → préfixe AV-YYYY-NNN même si
    // docType reste 'facture' côté form. Sinon préfixe FACT-/DEV- selon docType.
    // Série de numérotation dédiée selon le sous-type (méthode pro) :
    //   facture + avoir   → 'avoir'   (AV-)
    //   facture + acompte → 'acompte' (AC-)  ← ne consomme plus la séquence FACT-
    //   sinon             → docType   (DEV-/FACT-)
    const rpcDocType: 'devis' | 'facture' | 'avoir' | 'acompte' =
      docType === 'facture' && factureSubType === 'avoir' ? 'avoir'
      : docType === 'facture' && factureSubType === 'acompte' ? 'acompte'
      : docType

    // 1) API HTTP avec Bearer token. Un refus de la route (rôle, société non résolue, droits momentanément illisibles)
    // est définitif pour ce document, comme dans lib/doc-number.ts : retenu ici et relancé après le `try`, sans RPC
    // (une exception levée dedans serait avalée par son `catch`).
    let refuseParLeServeur = false
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const authHeader: Record<string, string> = session?.access_token
        ? { 'Authorization': `Bearer ${session.access_token}` }
        : {}
      const res = await fetch('/api/doc-number', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ docType: rpcDocType, year }),
      })
      if (res.ok) {
        const { number } = await res.json()
        if (number) {
          docNumberRef.current = String(number)
          setDocNumber(String(number))
          return String(number)
        }
      }
      refuseParLeServeur = await refusDeNumerotation(res)
      console.warn(refuseParLeServeur
        ? '[DevisBTP] /api/doc-number a refusé le numéro : le document reste un brouillon'
        : '[DevisBTP] /api/doc-number sans numéro, appel direct de next_doc_number', res.status)
    } catch (err) {
      console.warn('[DevisBTP] /api/doc-number injoignable, appel direct de next_doc_number', err)
    }
    if (refuseParLeServeur) throw new NumerotationIndisponibleError()

    // 2) RPC Supabase direct
    // ⚠️ next_doc_number exige auth.uid() = p_artisan_user_id → UID D'AUTH
    // (artisan.user_id), pas l'id PROFIL (artisan.id, réservé au fallback local).
    // Ancien bug : artisan.id ici → 'unauthorized' → fallback → collisions
    // cross-device. Cf. lib/doc-number.ts + DevisFactureForm.tsx (alignés).
    //
    // JAMAIS pour un salarié invité : la fonction SQL accepte tout membre actif de la société SANS regarder son
    // rôle. Un conducteur de travaux (factures en lecture) ou un comptable (devis en lecture) y obtiendrait un
    // numéro refusé par la route juste au-dessus, et le compteur de la société serait incrémenté pour rien.
    try {
      if (artisan?.user_id && !estSousCompteSociete(artisan)) {
        const { data, error } = await supabase.rpc('next_doc_number', {
          p_artisan_user_id: artisan.user_id,
          p_doc_type: rpcDocType,
          p_year: year,
        })
        if (!error && data) {
          const number = String(data)
          docNumberRef.current = number
          setDocNumber(number)
          return number
        }
        console.warn('[DevisBTP] next_doc_number sans numéro', error?.message)
      }
    } catch (err) {
      console.warn('[DevisBTP] next_doc_number injoignable', err)
    }

    // 3) Aucun numéro du serveur : pas de numéro tiré du navigateur, le document reste un brouillon (saveAndSend).
    throw new NumerotationIndisponibleError()
  }, [artisan, docType, factureSubType])

  // Méthode pro (modèle Stripe) : un brouillon n'a PAS de numéro. docNumber reste
  // vide tant que le document n'est pas validé ; le numéro légal (DEV-/FACT-/AV-/
  // AC-) est tiré de next_doc_number UNIQUEMENT à l'émission (saveAndSend).
  // L'identité de la ligne est portée par docId (UUID stable) → aucun numéro
  // provisoire nécessaire. L'affichage « Brouillon » (docNumber vide) est géré
  // par les listes V5 (DevisSection / FacturesSection).

  const totaux = useMemo(() => {
    // Source unique de vérité : `buildDocumentLines` (lib/devis-totals.ts)
    // applique le filtrage des sections masquées (materialLinesEnabled /
    // fraisLinesEnabled === false) et l'aplatissement customTables. Tout
    // autre site (PDF, dashboard, API sync) passe par le même helper —
    // aucune divergence possible entre RÉSUMÉ affiché et total persisté.
    const allLines = buildDocumentLines({
      lines, materialLines, fraisLines, customTables,
      materialLinesEnabled, fraisLinesEnabled, remiseGlobale,
    }) as typeof lines
    // Montant d'une ligne : quantité × prix arrondi par ligne (norme BOFiP
    // BOI-TVA-DECLA-30-20-20 §50), remise de la ligne déduite.
    const montantLigne = (l: ProductLine) => montantNetLigne(l.qty || 0, l.priceHT || 0, l.remise)
    // Sous-total via centimes entiers (sumMoney), avant la remise commerciale globale.
    const subTotalBrut = sumMoney(allLines.map(montantLigne))
    // Portugal : une ligne vide (sans désignation ni montant, au taux par défaut 23 %) ne fait pas apparaître
    // « IVA 23 % 0,00 € » à côté des vrais taux (6 % d'une rénovation, 20 % d'un document d'avant), comme le PDF
    // téléchargé depuis la liste (lib/pdf/download-saved-devis.ts) ; un document encore vide garde sa ligne à 23 %.
    // France : calcul inchangé.
    const ligneVide = (l: ProductLine) => !(l.description || '').trim() && montantLigne(l) === 0
    const lignesTva = paysTva === 'pt' && allLines.some(l => !ligneVide(l)) ? allLines.filter(l => !ligneVide(l)) : allLines

    // Source unique de vérité : lib/tva-calculator.ts
    // En franchise/autoliquidation, la TVA est forcée à 0 (override silencieux
    // des tvaRate ligne par ligne) et le total est égal au HT. Les mentions
    // légales et le label de total final ("TOTAL NET" vs "TOTAL TTC") sont
    // également décidés par computeTva(). La remise globale y est répartie
    // entre les taux avant la TVA ; les lignes de déduction d'acompte
    // (horsRemise) restent hors de sa base.
    const tva = computeTva({
      regime: regimeTva,
      lines: lignesTva.map(l => ({
        totalHT: montantLigne(l),
        tvaRate: l.tvaRate || 0,
        horsRemise: l.horsRemise === true,
      })),
      remiseGlobale: remiseGlobale,
    })
    const remise = tva.remiseHT
    const totalHT = round2(subTotalBrut - remise)
    const tvaBreakdown = tva.breakdown
    const tvaEntries = tvaBreakdown.map(b => [b.rate, b.amount] as [number, number])
    const totalTva = tva.totalTVA
    const totalTTC = tva.totalTTC

    // Invariant fiscal — log Sentry si drift > 0,01 € (régime classique uniquement,
    // les autres régimes ont totalTva=0 par définition).
    if (regimeTva === 'classique' && !tva.invariantOk) {
      const inv = assertInvoiceInvariant(totalHT, totalTva, totalTTC)
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[BTP totaux] invariant cassé', { totalHT, totalTva, totalTTC, delta: inv.delta })
      }
      try {
        Sentry.captureMessage('invoice-invariant-broken-btp', {
          level: 'warning',
          extra: { totalHT, totalTva, totalTTC, delta: inv.delta, tvaBreakdownCount: tvaBreakdown.length },
        })
      } catch { /* Sentry indisponible — pas bloquant */ }
    }

    // Lignes vues par le champ de la remise globale (conversions, saisie « en € TTC »), montants nets des
    // remises de ligne : la base d'une remise active, donc les déductions d'acompte d'une facture de solde
    // hors remise même avant qu'une remise soit posée (sinon la base changerait à la première frappe).
    const lignesRemise = (buildDocumentLines({
      lines, materialLines, fraisLines, customTables,
      materialLinesEnabled, fraisLinesEnabled, remiseGlobale,
    }, { deductionsHorsRemise: true }) as typeof lines)
      .map(l => ({ totalHT: montantLigne(l), tvaRate: l.tvaRate || 0, horsRemise: l.horsRemise === true }))
    // Base de la remise globale : les travaux, sans les déductions d'acompte d'une facture de solde.
    const baseRemise = tva.baseRemiseHT
    return { subTotalBrut, remise, totalHT, tvaEntries, tvaBreakdown, totalTva, totalTTC, totalLabel: tva.totalLabel, lignesRemise, baseRemise }
  }, [lines, materialLines, fraisLines, materialLinesEnabled, fraisLinesEnabled, customTables, regimeTva, remiseGlobale, paysTva])
  // Autoliquidation ou franchise : pas de taux à afficher dans le résumé (il montrait « TVA 20 % » à 0,00 €)
  const ligneTvaResume = ligneTvaHorsClassique(regimeTva)

  /* ──────── Conformité légale (checklist sidebar) ──────── */

  const conformite = useMemo(() => {
    return {
      // Sur /pt, le champ s'appelle NIF (9 chiffres) : accepté, comme le SIRET d'une société française (14)
      siret: langueDoc === 'pt' ? [9, 14].includes(companySiret.replace(/\s/g, '').length) : companySiret.replace(/\s/g, '').length === 14,
      rcs: companyRCS.trim().length > 0,
      assurance: insuranceName.trim().length > 0 && insuranceNumber.trim().length > 0,
      mediateur: mediatorName.trim().length > 0 && mediatorUrl.trim().length > 0,
      client: clientName.trim().length > 0,
      prestations: [
        ...lines,
        ...(materialLinesEnabled ? materialLines : []),
        ...(fraisLinesEnabled ? fraisLines : []),
        ...customTables.flatMap(t => t.lines || []),
      ].some((l) => (l.description || '').trim().length > 0 && l.priceHT > 0),
      penalites: true, // mention auto dans bloc légal
      escompte: true,  // mention auto dans bloc légal
    }
  }, [companySiret, companyRCS, insuranceName, insuranceNumber, mediatorName, mediatorUrl, clientName, lines, materialLines, fraisLines, langueDoc])

  /* ──────── Handlers tableau prestations ──────── */

  const addLine = () => {
    const nextId = Math.max(0, ...lines.map((l) => l.id)) + 1
    setLines([...lines, { id: nextId, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }])
  }

  const removeLine = (id: number) => {
    if (lines.length === 1) {
      toast.error(tx('Au moins une ligne est requise'))
      return
    }
    // Supprimer uniquement la première occurrence par index : si des IDs dupliqués
    // existent (imports multiples, drafts restaurés), on ne supprime qu'une ligne
    setLines(prev => {
      const idx = prev.findIndex((l) => l.id === id)
      if (idx < 0) return prev
      return prev.filter((_, i) => i !== idx)
    })
  }

  const updateLine = (id: number, patch: Partial<ProductLine>) => {
    setLines(lines.map((l) => (l.id === id ? recalcLine({ ...l, ...patch }) : l)))
  }

  /* ──────── Handlers matériaux ──────── */

  const addMaterialLine = () => {
    const nextId = Math.max(0, ...materialLines.map((l) => l.id)) + 1
    setMaterialLines([...materialLines, { id: nextId, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }])
  }

  const removeMaterialLine = (id: number) => {
    // UX pro 2026 : si on supprime la dernière ligne d'une table optionnelle,
    // on désactive toute la table au lieu d'afficher une erreur. L'utilisateur
    // peut toujours réactiver via "+ Ajouter une table → Réactiver Matériaux".
    if (materialLines.length === 1) {
      setMaterialLinesEnabled(false)
      toast.success(tx('Section Matériaux masquée (réactivable via + Ajouter une table)'))
      return
    }
    // Suppression par index : robuste aux IDs dupliqués (cf. removeLine)
    setMaterialLines(prev => {
      const idx = prev.findIndex((l) => l.id === id)
      if (idx < 0) return prev
      return prev.filter((_, i) => i !== idx)
    })
  }

  const updateMaterialLine = (id: number, patch: Partial<ProductLine>) => {
    setMaterialLines(materialLines.map((l) => (l.id === id ? recalcLine({ ...l, ...patch }) : l)))
  }

  /* ──────── Handlers frais annexes ──────── */

  const addFraisLine = () => {
    const nextId = Math.max(0, ...fraisLines.map((l) => l.id)) + 1
    setFraisLines([...fraisLines, { id: nextId, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }])
  }

  const removeFraisLine = (id: number) => {
    // UX pro 2026 : dernière ligne supprimée → désactive la section Frais annexes
    // (réactivable via "+ Ajouter une table → Réactiver Frais annexes").
    if (fraisLines.length === 1) {
      setFraisLinesEnabled(false)
      toast.success(tx('Section Frais annexes masquée (réactivable via + Ajouter une table)'))
      return
    }
    setFraisLines(prev => {
      const idx = prev.findIndex((l) => l.id === id)
      if (idx < 0) return prev
      return prev.filter((_, i) => i !== idx)
    })
  }

  const updateFraisLine = (id: number, patch: Partial<ProductLine>) => {
    setFraisLines(fraisLines.map((l) => (l.id === id ? recalcLine({ ...l, ...patch }) : l)))
  }

  /* ──────── Helpers tables custom (corps d'état, sous-traitance, etc.) ──────── */

  const updateCustomTableName = (tableId: string, name: string) => {
    setCustomTables(prev => prev.map(t => t.id === tableId ? { ...t, name } : t))
  }

  const removeCustomTable = (tableId: string) => {
    setCustomTables(prev => prev.filter(t => t.id !== tableId))
  }

  const addCustomLine = (tableId: string) => {
    setCustomTables(prev => prev.map(t => {
      if (t.id !== tableId) return t
      const nextId = (t.lines?.reduce((m, l) => Math.max(m, l.id), 0) || 0) + 1
      return { ...t, lines: [...(t.lines || []), { id: nextId, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }] }
    }))
  }

  const removeCustomLine = (tableId: string, lineId: number) => {
    // UX pro 2026 : dernière ligne supprimée → supprime toute la table custom
    // (cohérent avec Matériaux/Frais qui se désactivent dans le même cas).
    setCustomTables(prev => {
      const target = prev.find(t => t.id === tableId)
      if (!target) return prev
      const remainingLines = (target.lines || []).filter(l => l.id !== lineId)
      if (remainingLines.length === 0) {
        toast.success(tx('Section "{nom}" supprimée', { nom: target.name }))
        return prev.filter(t => t.id !== tableId)
      }
      return prev.map(t => t.id === tableId ? { ...t, lines: remainingLines } : t)
    })
  }

  const updateCustomLine = (tableId: string, lineId: number, patch: Partial<ProductLine>) => {
    setCustomTables(prev => prev.map(t => {
      if (t.id !== tableId) return t
      return { ...t, lines: (t.lines || []).map(l => l.id === lineId ? recalcLine({ ...l, ...patch }) : l) }
    }))
  }

  /* ──────── Import devis fournisseur (PDF → lignes matériaux) ──────── */

  const supplierFileRef = useCallback((input: HTMLInputElement | null) => {
    if (input) input.value = ''
  }, [])

  const handleSupplierImport = useCallback(async (file: File) => {
    if (!file) return
    setSupplierScanning(true)

    try {
      // Convert file to base64 image — for PDF we render page 1 via canvas
      let imageBase64: string
      let mimeType = file.type || 'image/jpeg'

      if (file.type === 'application/pdf') {
        // Use pdfjs to render first page as image
        // pdf.js 6 : build « legacy » (la build moderne appelle Math.sumPrecise / Uint8Array.toHex sans garde) ;
        // public/pdf.worker.min.mjs est copié depuis legacy/build, à la version exacte de package.json.
        const arrayBuffer = await file.arrayBuffer()
        const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs')
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
        const page = await pdf.getPage(1)
        const viewport = page.getViewport({ scale: 2.0 })
        const canvas = document.createElement('canvas')
        canvas.width = viewport.width
        canvas.height = viewport.height
        const ctx = canvas.getContext('2d')!
        await page.render({ canvas, canvasContext: ctx, viewport }).promise
        imageBase64 = canvas.toDataURL('image/png')
        mimeType = 'image/png'
      } else {
        // Image file — read as data URL
        imageBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result as string)
          reader.onerror = reject
          reader.readAsDataURL(file)
        })
      }

      // Bearer requis (cf. /api/supplier-invoice-scan/route.ts getAuthUser)
      const { data: { session } } = await supabase.auth.getSession()
      const scanAuthHeader: Record<string, string> = session?.access_token
        ? { 'Authorization': `Bearer ${session.access_token}` }
        : {}
      const res = await fetch('/api/supplier-invoice-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...scanAuthHeader },
        // Pays des taux : une facture portugaise est lue aux taux d'IVA portugais (23 % par défaut)
        body: JSON.stringify({ image_base64: imageBase64, mime_type: mimeType, pays: paysTva }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || `HTTP ${res.status}`)
      }

      const { result, error } = await res.json()
      if (error) {
        toast.error(tx('Analyse échouée : {erreur}', { erreur: String(error) }))
        return
      }

      if (!result?.lines?.length) {
        toast.error(tx('Aucune ligne de matériau détectée dans ce document'))
        return
      }

      // Inject lines into materialLines
      const baseId = Math.max(0, ...materialLines.map(l => l.id)) + 1
      const newLines: ProductLine[] = result.lines.map((sl: { name: string; qty: number; unit: string; unitPriceHT: number; tvaRate: number }, i: number) => ({
        id: baseId + i,
        description: sl.name,
        qty: sl.qty,
        unit: sl.unit,
        priceHT: sl.unitPriceHT,
        tvaRate: sl.tvaRate,
        // Arrondi au centime comme toute autre ligne (recalcLine) : un total non arrondi faisait
        // diverger d'un centime le total enregistré et le total affiché.
        totalHT: montantNetLigne(sl.qty, sl.unitPriceHT),
      }))

      // Replace empty first line or append
      const hasOnlyEmptyLine = materialLines.length === 1 && !materialLines[0].description.trim() && materialLines[0].priceHT === 0
      setMaterialLines(hasOnlyEmptyLine ? newLines : [...materialLines, ...newLines])

      const confEmoji = result.confidence === 'haute' ? '🟢' : result.confidence === 'moyenne' ? '🟡' : '🔴'
      toast.success(`${confEmoji} ${tx('{nombre} matériaux importés', { nombre: result.lines.length })}${result.supplier ? ` — ${result.supplier}` : ''}`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('[DevisBTP] supplier import failed', err)
      toast.error(tx('Erreur import : {erreur}', { erreur: msg }))
    } finally {
      setSupplierScanning(false)
    }
  }, [materialLines, tx, paysTva])

  /* ──────── Handlers acomptes ──────── */

  const addAcompte = () => {
    const nextOrdre = acomptes.length + 1
    setAcomptes([
      ...acomptes,
      {
        id: `a${Date.now()}`,
        ordre: nextOrdre,
        label: `Acompte ${nextOrdre}`,
        pourcentage: 0,
        declencheur: 'À la livraison',
      },
    ])
  }

  const updateAcompte = (id: string, patch: Partial<DevisAcompte>) => {
    setAcomptes(acomptes.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  }

  const removeAcompte = (id: string) => {
    setAcomptes(acomptes.filter((a) => a.id !== id))
  }

  const saveEcheancierAsDefault = () => {
    try {
      const toSave = acomptes
        .filter((a) => a.pourcentage > 0)
        .map((a) => ({ label: a.declencheur, pourcentage: a.pourcentage }))
      localStorage.setItem(`fixit_echeancier_default_${artisan?.id || 'default'}`, JSON.stringify(toSave))
      toast.success(tx('Échéancier enregistré comme défaut'))
    } catch (err) {
      console.warn('[DevisBTP] écheancier save failed', err)
      toast.error(tx('Impossible d\'enregistrer l\'échéancier'))
    }
  }

  const totalAcomptePct = acomptes.reduce((s, a) => s + (a.pourcentage || 0), 0)

  /* ──────── Import client ──────── */

  // Clients saisis à la main (localStorage `fixit_manual_clients_<artisan.id>`), lus à part de l'appel réseau
  // pour rester proposés quand /api/artisan-clients échoue. Ne lève jamais : localStorage inaccessible ou JSON
  // illisible → aucun client manuel.
  const lireClientsManuels = (artisanId: string): typeof clientDb => {
    try {
      const brut = localStorage.getItem(`fixit_manual_clients_${artisanId}`)
      if (!brut) return []
      const clients = JSON.parse(brut)
      if (!Array.isArray(clients)) throw new Error('liste attendue')
      return clients
    } catch (e: unknown) {
      console.warn('[DevisBTP] clients manuels illisibles :', e instanceof Error ? e.message : e)
      return []
    }
  }

  const openClientPicker = async () => {
    if (!artisan?.id) return
    setShowClientPicker(true)
    setClientDbLoading(true)
    setClientDbSearch('')
    const clientsManuels = lireClientsManuels(artisan.id)
    try {
      // Appel authentifié (Bearer) comme les autres routes du dashboard : un fetch nu recevait 401 (lot 4 Sentry
      // du 28/10/2026). Un 403 (compte sans fiche artisan) n'a pas de clients enregistrés : clients manuels seuls.
      const res = await fetchAuthentifie(`/api/artisan-clients?artisan_id=${artisan.id}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok && res.status !== 403) throw new Error(data.error || `HTTP ${res.status}`)
      const authClients = (data.clients || []).map((c: Record<string, unknown>) => ({ ...c }))
      setClientDb([...authClients, ...clientsManuels])
    } catch (e: unknown) {
      console.warn('[DevisBTP] clients non chargés :', e instanceof Error ? e.message : e)
      toast.error(tx('Impossible de charger vos clients enregistrés'))
      // Appel en échec (500, 429, réseau) : les clients saisis à la main restent proposés.
      setClientDb(clientsManuels)
    }
    setClientDbLoading(false)
  }

  const selectClient = (c: typeof clientDb[0]) => {
    setClientName(c.name || '')
    setClientEmail(c.email || '')
    setClientPhone(c.phone || '')
    setClientSiret(c.siret || '')
    // BTP — pré-remplir les champs détaillés s'ils existent (clients créés avec le nouveau format)
    const cAny = c as Record<string, unknown>
    // Fiche sans champs détaillés (client d'un rendez-vous, ancienne fiche) : son adresse sur une ligne y est découpée,
    // comme celle d'un document prérempli (adresseDecoupee). Ces champs, obligatoires, restaient vides à l'import, et
    // l'effet de composition vidait l'adresse du document s'ils avaient été remplis avant (09/12/2026).
    const ficheDetaillee = ['street', 'floor', 'apartmentNumber', 'postalCode', 'city']
      .some((cle) => typeof cAny[cle] === 'string' && (cAny[cle] as string).trim() !== '')
    const adresseFiche = (c.mainAddress || c.address || '').trim()
    const decoupee = !ficheDetaillee && adresseFiche ? decouperAdresse(adresseFiche) : null
    // Fiche qui donne une rue, un étage, un appartement, un code postal ou une ville : l'adresse du document est
    // composée de ces champs (effet plus haut), pays dans la langue du document. Recopiée, celle de la fiche (pays en
    // français, « Autre ») restait quand ces champs étaient déjà à l'écran : client importé deux fois (18/12/2026).
    if (!ficheDetaillee && !decoupee?.rue && !decoupee?.codePostal && !decoupee?.ville) {
      setClientAddress(c.mainAddress || c.address || '')
    }
    // Même règle que la base clients (type B2B ou SIRET) : un client pro passe en « Professionnel »,
    // avec raison sociale et SIRET ; le type restait sur « Particulier » à l'import.
    setClientType(estClientProfessionnel(cAny) ? 'professionnel' : 'particulier')
    setClientFirstName((cAny.firstName as string) || '')
    setClientLastName((cAny.lastName as string) || '')
    setClientStreet((cAny.street as string) || decoupee?.rue || '')
    setClientFloor((cAny.floor as string) || '')
    setClientApartmentNumber((cAny.apartmentNumber as string) || '')
    setClientPostalCode((cAny.postalCode as string) || decoupee?.codePostal || '')
    setClientCity((cAny.city as string) || decoupee?.ville || '')
    // Fiche sans champs détaillés : le pays de son adresse passe devant le sien, que la base clients met à « France »
    // par défaut (components/dashboard/ClientsSection.tsx) ; il retirait « Portugal » de l'adresse (09/12/2026).
    setClientCountry(decoupee?.pays || (cAny.country as string) || (langueDoc === 'pt' ? 'Portugal' : 'France'))
    // Charger la liste des lieux d'intervention enregistrés pour ce client
    setSelectedClientInterventionAddresses(c.interventionAddresses || [])
    // Réinitialiser les champs lieu d'intervention (l'artisan choisira dans le dropdown)
    setInterventionAddress('')
    setInterventionBatiment('')
    setInterventionEtage('')
    setInterventionEspacesCommuns('')
    setInterventionExterieur('')
    setShowClientPicker(false)
  }

  /* ──────── Import depuis intervention (booking confirmé/terminé) ──────── */

  const importableBookings = useMemo(() => {
    return (bookings || [])
      .filter((b) => ['confirmed', 'completed', 'terminé', 'confirmé'].includes((b.status || '').toLowerCase()))
      .slice(0, 20)
  }, [bookings])

  const importFromBooking = (bookingId: string) => {
    const b = bookings.find((x) => x.id === bookingId)
    if (!b) return
    setClientName(b.client_name || clientName)
    setInterventionAddress(b.address || interventionAddress)
    if (b.services?.name) {
      // Utiliser setState fonctionnel : calcule l'ID sur l'état frais, évite les
      // collisions d'ID entre imports successifs (bug : suppression groupée à la croix)
      setLines(prev => {
        const filtered = prev.filter((l) => l.description.trim().length > 0)
        const nextId = Math.max(0, ...prev.map((l) => Number(l.id) || 0)) + 1
        // Part hors taxe du montant annoncé au client (lib/prix-client.ts) : le devis retombe dessus, au forfait si c'est un
        // total, sinon à l'unité du catalogue. Sans montant (quantité non donnée) : son prix unique, sinon 0, à chiffrer. Comme
        // « Faire un devis » dans l'agenda.
        const montantTtc = montantAnnonce(b)
        const prestation = services.find((s) => s.id === b.service_id)
        const { priceHT, totalHT } = lignePreremplie({ id: nextId, description: b.services!.name, tauxTva: tauxTvaDefaut, montantTtc, prestation })
        const newLine: ProductLine = {
          id: nextId,
          description: b.services!.name,
          qty: 1,
          unit: !prestation || montantEstUnTotal(b, prestationAuPrixClient(prestation, artisan)) ? 'f' : uniteDuCatalogue(prestation),
          priceHT,
          tvaRate: tauxTvaDefaut,
          totalHT,
        }
        return [...filtered, newLine]
      })
    }
    // Notes complémentaires : laisser vide par défaut, l'artisan les remplit s'il veut
    toast.success(tx('Pré-rempli depuis l\'intervention'))
  }

  /* ──────── Sauvegarde ──────── */

  const buildPayload = useCallback(() => {
    return {
      id: docId,
      docType,
      docNumber,
      docTitle,
      docDate,
      docValidity,
      executionDelayDays,
      executionDelayType,
      prestationDate,
      factureSubType,
      situationNumber,
      situationAvancement,
      // Acompte fractionné (méthode pro BTP 2026)
      acompteOrdre,
      acompteTotal,
      acomptePourcentage,
      // Avoir / note de crédit
      parentInvoiceNumber: parentInvoiceNumber || undefined,
      avoirMotif: avoirMotif || undefined,
      // Entreprise
      companyStatus: statutJuridique,
      companyName,
      companySiret,
      companyAddress,
      companyRCS,
      companyCapital,
      companyPhone,
      companyEmail,
      tvaEnabled,
      tvaNumber,
      companyAPE,
      // Assurance
      insuranceType,
      insuranceName,
      insuranceNumber,
      insuranceCoverage,
      mediatorName,
      mediatorUrl,
      isHorsEtablissement: clientType === 'particulier',
      // Client
      clientType,
      clientName,
      clientEmail,
      clientPhone,
      clientSiret,
      clientAddress,
      // BTP — champs identité et adresse détaillés (persistés pour l'édition et la base clients)
      clientFirstName,
      clientLastName,
      clientStreet,
      clientFloor,
      clientApartmentNumber,
      clientPostalCode,
      clientCity,
      clientCountry,
      interventionAddress,
      interventionBatiment,
      interventionEtage,
      interventionEspacesCommuns,
      interventionExterieur,
      ordreDeService,
      // Lignes — les sections masquées sont persistées vides pour exclure
      // leurs montants du total côté API et de la liste devis (bug : sinon
      // les sections cachées étaient sommées par computeDocumentTotalHtCents
      // et le total enregistré ne correspondait pas au RÉSUMÉ affiché).
      lines,
      materialLines: materialLinesEnabled ? materialLines : [],
      fraisLines: fraisLinesEnabled ? fraisLines : [],
      // BTP — tables personnalisables (noms, masquage doux, tables custom additionnelles)
      linesName,
      materialLinesName,
      fraisLinesName,
      materialLinesEnabled,
      fraisLinesEnabled,
      customTables,
      // Acomptes
      acomptesEnabled,
      acomptes,
      // Lien devis → facture (méthode pro 2026) : conserve la référence du devis
      // source à travers l'émission, pour la traçabilité et l'échéancier d'acomptes.
      sourceDevisNumber: (initialData as { sourceDevisNumber?: string } | undefined)?.sourceDevisNumber,
      sourceDevisId: (initialData as { sourceDevisId?: string } | undefined)?.sourceDevisId,
      // Paiement
      paymentMode,
      paymentDelay,
      penaltyRate,
      recoveryFee,
      escompte,
      // Remise commerciale sur le total (lib/remise-commerciale.ts) — absente sans remise.
      remiseGlobale: remiseGlobale,
      // Régime TVA — source unique de vérité pour le PDF et la sync DB
      regimeTva,
      // Rétro-compat : flag boolean utilisé par PDF V3 (devis-pdf-v3.ts)
      autoliquidationBTP,
      // SIREN du donneur d'ordre (extrait du SIRET, 9 premiers chiffres) —
      // requis pour la mention autoliquidation. Persisté pour ré-affichage
      // dans la liste factures et export CA3 ultérieur.
      clientSiren: (clientSiret || '').replace(/\s/g, '').slice(0, 9) || undefined,
      // Gestion des déchets (loi AGEC art. D.541-45-1 C. env.)
      dechetsChantier,
      // Caractérisation sous-traitance (loi n°75-1334 du 31/12/1975)
      marchePrincipalRef,
      maitreOuvrageFinal,
      // N° TVA intracommunautaire émetteur (snapshot) — obligatoire pour
      // autoliquidation BTP.
      tvaIntraEmetteur: tvaNumber || undefined,
      // RIB & coordonnées bancaires — verrouillés au moment de l'émission.
      // Sans persistance, le téléchargement depuis la liste devis ne disposait
      // pas de l'IBAN (form fetch /api/artisan-payment-info au montage, mais le
      // payload sauvegardé n'incluait pas iban/bic) → RIB visible en aperçu,
      // absent en download. Bug 06/05/2026.
      iban: profileIban,
      bic: profileBic,
      // Notes
      notes,
      // Rattachement au chantier. Sans cette ligne, l'enregistrement effaçait la liaison : voir l'état plus haut.
      //
      // Un chantier choisi part tel quel. La chaîne vide part seulement si elle a été CHOISIE dans le sélecteur :
      // c'est le seul moyen de délier (aucun autre écran ne le sait, et la clé étrangère sans ON DELETE rendrait
      // le chantier impossible à supprimer). Un vide jamais touché reste absent du corps JSON (`undefined`) : la
      // route ne touche pas la colonne, et un rattachement que cette copie ignore n'est plus défait.
      chantierId: chantierId || (chantierChoisiRef.current ? '' : undefined),
    }
  }, [
    initialData, docId, docNumber, docType, docTitle, docDate, docValidity, executionDelayDays, executionDelayType, prestationDate, chantierId,
    statutJuridique, companyName, companySiret, companyAddress, companyRCS, companyCapital, companyPhone, companyEmail,
    tvaEnabled, tvaNumber, companyAPE,
    insuranceType, insuranceName, insuranceNumber, insuranceCoverage, mediatorName, mediatorUrl,
    clientName, clientEmail, clientPhone, clientSiret, clientAddress, clientType,
    clientFirstName, clientLastName, clientStreet, clientFloor, clientApartmentNumber, clientPostalCode, clientCity, clientCountry,
    interventionAddress, interventionBatiment, interventionEtage, interventionEspacesCommuns, interventionExterieur, ordreDeService,
    lines, materialLines, fraisLines,
    linesName, materialLinesName, fraisLinesName, materialLinesEnabled, fraisLinesEnabled, customTables,
    acomptesEnabled, acomptes,
    paymentMode, paymentDelay, penaltyRate, recoveryFee, escompte, autoliquidationBTP, regimeTva, remiseGlobale,
    profileIban, profileBic,
    notes, dechetsChantier, marchePrincipalRef, maitreOuvrageFinal,
    // Sous-type facture + champs acompte fractionné + avoir (méthode pro BTP 2026)
    factureSubType, situationNumber, situationAvancement,
    acompteOrdre, acompteTotal, acomptePourcentage,
    parentInvoiceNumber, avoirMotif,
  ])

  /* ──────── Validation régime TVA (garde-fous légaux) ──────── */
  // Hard blocks avant émission : empêche les configurations interdites
  // qui exposeraient à une redevabilité indue (art. 283-3 CGI).
  const regimeValidationErrors = useMemo(() => {
    return validateRegime({
      regime: regimeTva,
      // Inferred — pour V1 BTP on traite comme assujetti normal. Si jamais le
      // settings_btp.regime_tva = franchise est fetched plus tard, on l'aligne.
      issuerRegime: 'assujetti_normal',
      clientType,
      clientSiren: (clientSiret || '').replace(/\s/g, '').slice(0, 9),
      emitterTvaIntra: tvaNumber,
    })
  }, [regimeTva, clientType, clientSiret, tvaNumber])

  const blockSaveOnRegimeErrors = useCallback((): boolean => {
    if (regimeValidationErrors.length === 0) return false
    // On affiche TOUTES les erreurs pour que l'utilisateur corrige en une fois.
    regimeValidationErrors.forEach(err => {
      toast.error(tx(REGIME_ERROR_MESSAGES[err]))
    })
    return true
  }, [regimeValidationErrors, tx])

  /* ──────── Conversion acompte (auto X %, méthode pro) ────────
     Clic « Acompte » dans le sélecteur de type → pourcentage 50 % par défaut +
     lignes mises à l'échelle (×%) + numéro en série dédiée AC-. On mémorise les
     lignes PLEINES avant mise à l'échelle pour pouvoir restaurer (zéro double-
     scaling, zéro dérive d'arrondi) si l'utilisateur ressort du mode acompte. */
  const acompteScaledRef = React.useRef(false)
  const acompteOriginalRef = React.useRef<{
    lines: ProductLine[]; materialLines: ProductLine[]; fraisLines: ProductLine[]
    customTables: { id: string; name: string; category?: 'labor' | 'material' | 'frais'; lines: ProductLine[] }[]
    remiseGlobale: Remise | undefined
  } | null>(null)

  // Met les lignes à l'échelle pct/100 à partir des lignes PLEINES mémorisées.
  const applyAcompteScale = useCallback((pct: number) => {
    if (!acompteOriginalRef.current) {
      acompteOriginalRef.current = {
        lines: lines.map((l) => ({ ...l })),
        materialLines: materialLines.map((l) => ({ ...l })),
        fraisLines: fraisLines.map((l) => ({ ...l })),
        customTables: customTables.map((t) => ({ ...t, lines: t.lines.map((l) => ({ ...l })) })),
        remiseGlobale,
      }
    }
    const o = acompteOriginalRef.current
    const r = (pct || 0) / 100
    setLines(scaleLinesBy(o.lines, r))
    setMaterialLines(scaleLinesBy(o.materialLines, r))
    setFraisLines(scaleLinesBy(o.fraisLines, r))
    setCustomTables(o.customTables.map((t) => ({ ...t, lines: scaleLinesBy(t.lines, r) })))
    setRemiseGlobale(scaleRemise(o.remiseGlobale, r))
    acompteScaledRef.current = true
  }, [lines, materialLines, fraisLines, customTables, remiseGlobale])

  const restoreAcompteOriginal = useCallback(() => {
    const o = acompteOriginalRef.current
    if (!o) return
    setLines(o.lines); setMaterialLines(o.materialLines); setFraisLines(o.fraisLines); setCustomTables(o.customTables)
    setRemiseGlobale(o.remiseGlobale)
    acompteScaledRef.current = false
    acompteOriginalRef.current = null
  }, [])

  const handleSelectSubType = useCallback((st: FactureSubType) => {
    const wasAcompte = factureSubType === 'acompte'
    if (st === 'acompte' && !wasAcompte) {
      const pct = acomptePourcentage ?? 50
      if (acomptePourcentage == null) setAcomptePourcentage(50)
      applyAcompteScale(pct)
      // Mention du document source : le doc ouvert (facture/devis) devient le
      // parent de l'acompte → rendu PDF « (sur facture …) » + traçabilité.
      const sourceNum = (initialData as { docNumber?: string } | undefined)?.docNumber
      if (sourceNum && !parentInvoiceNumber) setParentInvoiceNumber(sourceNum)
      // Acompte = document INDÉPENDANT : on lui attribue un nouveau numéro
      // provisoire BR- (la facture/devis source garde le sien, jamais écrasé).
      // Le vrai numéro AC- est attribué à la validation (saveAndSend).
      docNumberRef.current = ''; setDocNumber('')
    } else if (st !== 'acompte' && wasAcompte) {
      if (acompteScaledRef.current) restoreAcompteOriginal()
      docNumberRef.current = ''; setDocNumber('')
    }
    setFactureSubType(st)
  }, [factureSubType, acomptePourcentage, applyAcompteScale, restoreAcompteOriginal, initialData, parentInvoiceNumber])

  const saveDraft = (opts?: { silent?: boolean }) => {
    if (!artisan?.id) {
      if (!opts?.silent) toast.error(tx('Compte non identifié'))
      return
    }
    if (!opts?.silent) setSaving(true)
    try {
      // Statut effectif :
      //   - Nouveau doc (jamais émis)        → 'brouillon'
      //   - Doc déjà émis (envoye/signe/...) → conserve le statut courant
      //     pour éviter le rejet 409 "Invalid status transition" côté sync API
      //     (transitions descendantes interdites par doc-status-transition).
      //     Le user "modifie" un devis envoyé sans le rétrograder en brouillon.
      const existingStatus = (initialData as { status?: string } | undefined)?.status
      const isExistingEmitted = existingStatus && existingStatus !== 'brouillon' && existingStatus !== 'draft'
      const effectiveStatus = isExistingEmitted ? existingStatus : 'brouillon'

      const payload = {
        ...buildPayload(), status: effectiveStatus, savedAt: new Date().toISOString(),
        // Moment de l'émission gardé : sans lui, une facture émise passe pour une facture à émettre, datée du jour. Un
        // devis émis basculé en facture n'a pas émis cette facture : elle ne reprend pas le sien.
        ...(isExistingEmitted && initialData?.docType === docType ? { sentAt: (initialData as { sentAt?: string }).sentAt } : {}),
      }

      if (isExistingEmitted) {
        // Mise à jour d'un devis déjà émis : écrit dans `fixit_documents_<id>`
        // (pas dans drafts) pour rester cohérent avec la liste affichée.
        const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan.id}`) || '[]')
        const filtered = docs.filter((d: { id?: string }) => d.id !== payload.id)
        filtered.push(payload)
        localStorage.setItem(`fixit_documents_${artisan.id}`, JSON.stringify(filtered))
      } else {
        const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan.id}`) || '[]')
        const filtered = drafts.filter((d: { id?: string }) => d.id !== payload.id)
        filtered.push(payload)
        localStorage.setItem(`fixit_drafts_${artisan.id}`, JSON.stringify(filtered))
      }
      // Ancien brouillon à identifiant horodaté et sans numéro (conversion devis → facture
      // d'avant, duplication) : la synchronisation exige un UUID ou un numéro et répondrait 400
      // (« Document invalide — sync refusée »). Il reste local jusqu'à sa validation, qui lui
      // attribue un numéro.
      if (isStableDocId(payload.id) || payload.docNumber) {
        // Fiche de la SOCIÉTÉ pour un salarié invité : /api/devis/sync n'accepte qu'un `profiles_artisan.id` de
        // sa société. Avec `artisan.id` (son compte), chaque enregistrement répondait 403 APRÈS avoir consommé
        // un numéro légal — un trou définitif dans la série du gérant, et un écran qui disait « enregistré ».
        void syncDocumentSafe(payload as Record<string, unknown>, idFicheDocuments(artisan) || artisan.id)
      }
      if (opts?.silent) {
        setLastAutosaveAt(Date.now())
      } else {
        toast.success(isExistingEmitted ? (docType === 'facture' ? tx('Facture mise à jour') : tx('Devis mis à jour')) : tx('Brouillon enregistré'))
      }
      onSave?.(payload as never)
    } catch (err) {
      console.error('[DevisBTP] saveDraft failed', err)
      if (!opts?.silent) toast.error(tx('Impossible d\'enregistrer le brouillon'))
    } finally {
      if (!opts?.silent) setSaving(false)
    }
  }

  // ── Autosave (méthode pro Stripe) ──
  // Enregistre le brouillon 1,5 s après la dernière modification, en silence
  // (ni toast ni spinner). Jamais de saisie perdue, même sans clic « Enregistrer ».
  // Ne touche JAMAIS un document déjà émis (status ≠ brouillon/draft) ni un
  // formulaire vide. saveDraft écrit localStorage + sync cloud via l'id stable.
  // Déclencheur : le contenu que le brouillon enregistre (buildPayload), et non une liste de champs
  // tenue à la main — elle oubliait les tables personnalisées, l'adresse, les notes, les acomptes…
  // (saisie perdue si l'utilisateur quittait sans « Enregistrer »). Le numéro n'est pas une saisie.
  const contenuBrouillon = JSON.stringify({ ...buildPayload(), docNumber: undefined })
  const saveDraftRef = React.useRef(saveDraft)
  saveDraftRef.current = saveDraft
  useEffect(() => {
    const st = (initialData as { status?: string } | undefined)?.status
    const isEmitted = !!st && st !== 'brouillon' && st !== 'draft'
    if (isEmitted || !artisan?.id) return
    const hasContent = clientName.trim().length > 0 ||
      [...lines, ...materialLines, ...fraisLines, ...customTables.flatMap((tbl) => tbl.lines || [])]
        .some((l) => (l.description || '').trim().length > 0)
    if (!hasContent) return
    const t = setTimeout(() => { saveDraftRef.current({ silent: true }) }, 1500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contenuBrouillon])

  const saveAndSend = async () => {
    if (!artisan?.id) return
    if (!clientName.trim()) { toast.error(tx('Renseignez le nom du client')); return }
    // Avoir : prix négatifs autorisés (annulation). Le check ≠ 0 reste.
    const isAvoir = factureSubType === 'avoir'
    const hasChiffredLine = [...lines, ...materialLines, ...fraisLines].some((l) =>
      (l.description || '').trim().length > 0 && (isAvoir ? l.priceHT !== 0 : l.priceHT > 0),
    )
    if (!hasChiffredLine) {
      toast.error(isAvoir
        ? tx('Ajoutez au moins une ligne avec un montant négatif (annulation)')
        : tx('Ajoutez au moins une prestation ou un matériau chiffré'),
      )
      return
    }
    if (isAvoir) {
      if (!parentInvoiceNumber.trim()) {
        toast.error(tx('Renseignez le numéro de la facture annulée par cet avoir')); return
      }
      if (avoirMotif.trim().length < 5 || avoirMotif.trim().length > 500) {
        toast.error(tx('Motif d\'annulation requis (5–500 caractères, preuve fiscale L123-22)')); return
      }
    }
    // Hard block : régime TVA incohérent (autoliquidation B2C, SIREN absent, etc.)
    // Bloque l'émission pour éviter une redevabilité indue (art. 283-3 CGI).
    if (blockSaveOnRegimeErrors()) return
    setSaving(true)
    try {
      // ── Attribution du numéro DÉFINITIF (méthode pro) ──
      // Jusqu'ici le document portait un numéro provisoire BR-AAAA-NNN (non
      // comptable). C'est SEULEMENT ici, à la validation, qu'on consomme le vrai
      // numéro de séquence (next_doc_number serveur, jamais un compteur du navigateur) —
      // d'où une numérotation comptable continue, sans trou (242 nonies A I 2°).
      // Un brouillon ouvert puis abandonné ne consomme donc aucun numéro légal.
      const provisional = docNumberRef.current || docNumber
      let finalNumber = provisional
      if (!provisional || provisional.toUpperCase().startsWith('BR-')) {
        const sujet = docType === 'facture' ? 'facture' : 'devis'
        // Les messages détaillés (lib/emission-hors-serveur.ts) sont en français seulement : en portugais, le message
        // traduit « Impossible de valider… » du formulaire, comme dans DevisSection.
        const enPortugais = locale === 'pt'
        // Place dans le navigateur vérifiée AVANT de consommer un numéro du serveur : un stockage plein faisait
        // échouer l'enregistrement après coup, et le numéro tiré était perdu (trou dans la série).
        if (!placePourEmettre(`fixit_documents_${artisan.id}`, buildPayload())) {
          toast.error(enPortugais
            ? (docType === 'facture' ? tx('Impossible de valider la facture') : tx('Impossible de valider le devis'))
            : messageEmissionArretee(new StockageNavigateurPleinError(), sujet, 'validation'))
          return
        }
        docNumberRef.current = '' // purge le provisoire pour forcer le vrai numéro
        try {
          finalNumber = await fetchDocNumber()
        } catch (err) {
          // Serveur muet : aucun numéro attribué, le document reste un brouillon (enregistré par la sauvegarde
          // automatique) et l'utilisateur le lit.
          const message = enPortugais ? null : messageEmissionArretee(err, sujet, 'validation')
          if (!message) throw err
          toast.error(message)
          return
        }
      }
      // Facture déjà émise, validée une nouvelle fois sous le même numéro : son émission reste celle d'origine, et une
      // facture payée ne redevient pas « envoyée ». Un devis émis basculé en facture n'est pas une facture émise.
      const origine = initialData as { docType?: string; docNumber?: string; status?: string; sentAt?: string } | undefined
      const dejaEmise = docType === 'facture' && origine?.docType === 'facture' && origine.docNumber === finalNumber && factureEmise(origine)
      const maintenant = new Date().toISOString()
      const payload = {
        ...buildPayload(), docNumber: finalNumber, savedAt: maintenant,
        status: dejaEmise ? origine.status : 'envoye', sentAt: dejaEmise ? origine.sentAt : maintenant,
      }
      // Identité = id stable : le doc passe de brouillon (sans numéro) à émis
      // (numéro légal attribué). On déduplique par id — retiré des brouillons,
      // (ré)inséré dans les documents émis.
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan.id}`) || '[]')
      const filtered = docs.filter((d: { id?: string }) => d.id !== payload.id)
      filtered.push(payload)
      localStorage.setItem(`fixit_documents_${artisan.id}`, JSON.stringify(filtered))
      // Fiche de la SOCIÉTÉ pour un salarié invité (voir saveDraft) ; les clés du navigateur ci-dessus restent
      // les siennes.
      void syncDocumentSafe(payload as Record<string, unknown>, idFicheDocuments(artisan) || artisan.id)
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan.id}`) || '[]')
      const newDrafts = drafts.filter((d: { id?: string }) => d.id !== payload.id)
      localStorage.setItem(`fixit_drafts_${artisan.id}`, JSON.stringify(newDrafts))
      toast.success(docType === 'facture' ? tx('Facture validée') : tx('Devis validé'))
      onSave?.(payload as never)
      onBack()
    } catch (err) {
      console.error('[DevisBTP] saveAndSend failed', err)
      toast.error(docType === 'facture' ? tx('Impossible de valider la facture') : tx('Impossible de valider le devis'))
    } finally {
      setSaving(false)
    }
  }

  /* ──────── Génération PDF ──────── */

  /* ──────── Rapports & Photos — chargement ──────── */

  // Derived rapport object for PDF
  const attachedRapport = useMemo(() => {
    if (!attachedRapportId) return null
    const r = availableRapports.find((rap: Record<string, unknown>) => rap.id === attachedRapportId)
    if (!r) return null
    return {
      rapportNumber: (r.rapportNumber as string) || '',
      interventionDate: (r.interventionDate as string) || undefined,
      startTime: (r.startTime as string) || undefined,
      endTime: (r.endTime as string) || undefined,
      motif: (r.motif as string) || undefined,
      siteAddress: (r.siteAddress as string) || undefined,
    }
  }, [attachedRapportId, availableRapports])

  // Derived selected photos for PDF
  const selectedPhotos: PdfV3Photo[] = useMemo(() => {
    return availablePhotos.filter(p => selectedPhotoIds.has(p.id)).map(p => ({
      id: p.id, url: p.url, label: p.label, taken_at: p.taken_at, lat: p.lat, lng: p.lng,
    }))
  }, [availablePhotos, selectedPhotoIds])

  const togglePhotoSelection = useCallback((photoId: string) => {
    setSelectedPhotoIds(prev => {
      const next = new Set(prev)
      if (next.has(photoId)) next.delete(photoId); else next.add(photoId)
      return next
    })
  }, [])

  // Load rapports from localStorage
  useEffect(() => {
    if (typeof window === 'undefined' || !artisan?.id) return
    try {
      const rapports = JSON.parse(localStorage.getItem(`fixit_rapports_${artisan.id}`) || '[]')
      setAvailableRapports(rapports.map(avecListes))
    } catch { setAvailableRapports([]) }
  }, [artisan?.id])

  // Load photos from API
  useEffect(() => {
    if (!artisan?.id) return
    const fetchPhotos = async () => {
      setPhotosLoading(true)
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) { setPhotosLoading(false); return }
        const res = await fetch(`/api/artisan-photos?artisan_id=${artisan.id}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (res.ok) { const json = await res.json(); setAvailablePhotos(json.data || []) }
      } catch { /* pas de photos = pas grave */ }
      setPhotosLoading(false)
    }
    fetchPhotos()
  }, [artisan?.id])

  /* ──────── Motif/Service selector ──────── */

  const selectMotif = useCallback(async (lineId: number, serviceId: string) => {
    if (serviceId === 'custom' || !serviceId) {
      if (serviceId === 'custom') setLines(prev => prev.map(l => l.id === lineId ? { ...l, description: '' } : l))
      return
    }
    const service = allServices.find(s => s.id === serviceId)
    if (!service) return

    // Le catalogue enregistre une fourchette (minimum dans price_ht, maximum dans price_ttc) : un prix unique est repris
    // tel quel ; une fourchette ou « sur devis » reste à chiffrer, comme sur les lignes préremplies (lib/devis-prerempli.ts).
    const price = prixUniqueDuCatalogue(service)
    // Parse unit from description metadata [unit:m2]
    const descRaw = service.description || ''
    const unitMatch = descRaw.match(/\[unit:(\w+)\]/)
    let serviceUnit = unitMatch ? unitMatch[1] : 'u'
    if (!unitMatch) {
      const name = service.name.toLowerCase()
      if (name.includes('m²') || name.includes('m2') || name.includes('carrelage') || name.includes('peinture')) serviceUnit = 'm2'
      else if (name.includes('ml') || name.includes('mètre linéaire')) serviceUnit = 'ml'
      else if (name.includes('m³') || name.includes('m3')) serviceUnit = 'm3'
      else if (name.includes('heure') || name.includes('/h')) serviceUnit = 'h'
      else if (name.includes('jour')) serviceUnit = 'j'
      else if (name.includes('forfait')) serviceUnit = 'f'
    }

    // Fetch etapes + description: try API first, then fallback to localStorage BTP prestations
    let copiedEtapes: DevisEtape[] = []
    let prestDescription = ''
    if (serviceId.startsWith('btp_')) {
      // Prestation du catalogue de la société : description et étapes prises dans la lecture qui a produit la liste
      // (catalogueBTP), donc celles de la prestation choisie.
      try {
        const numId = parseInt(serviceId.replace('btp_', ''), 10)
        const prest = catalogueBTP.find(p => p.id === numId)
        if (prest?.description) prestDescription = prest.description
        if (prest?.etapes?.length) {
          copiedEtapes = prest.etapes.map((et, i) => {
            // Backward compat: old format was string[], new is {label, price?, unit?}[]
            const label = typeof et === 'string' ? et : et.label
            const price = typeof et === 'string' ? undefined : et.price
            const unit = typeof et === 'string' ? undefined : et.unit
            return {
              id: `etape_${Date.now()}_${i}`,
              ordre: i + 1,
              designation: label,
              ...(price != null ? { prixHT: price } : {}),
              ...(unit ? { unit: mapCatalogueUnit(unit) } : {}),
            }
          })
        }
      } catch (erreur) {
        // Étapes mal formées dans le catalogue : la ligne reprend la prestation sans elles, comme avant.
        console.warn('[devis BTP] étapes du catalogue illisibles :', erreur)
      }
    } else {
      try {
        const res = await fetch(`/api/service-etapes?service_id=${serviceId}`)
        const json = await res.json()
        if (json.etapes?.length) {
          copiedEtapes = json.etapes.map((et: { id: string; ordre: number; designation: string }, i: number) => ({
            id: `etape_${Date.now()}_${i}`, ordre: i + 1,
            designation: et.designation, source_etape_id: et.id,
          }))
        }
      } catch { /* pas d'étapes = pas grave */ }
    }

    // Only put the service name in the description field (title).
    // Description goes to lineDetail, étapes as structured data.
    setLines(prev => prev.map(line => {
      if (line.id !== lineId) return line
      return { ...line, description: service.name, lineDetail: prestDescription || line.lineDetail || '',
               unit: serviceUnit, priceHT: price,
               // Total = quantité déjà saisie × prix (et non 1 × prix), remise de la ligne déduite :
               // sinon le total stocké diverge du total affiché et part tel quel dans la liste, la
               // base et le PDF téléchargé.
               tvaRate: tauxTvaDefaut, totalHT: montantNetLigne(line.qty || 0, price, line.remise),
               etapes: copiedEtapes.length > 0 ? copiedEtapes : undefined }
    }))
  }, [allServices, catalogueBTP, tauxTvaDefaut])

  // svgToImageDataUrl : extrait dans lib/signature-canvas.ts (partagé avec le
  // formulaire artisan, audit 2026-06-10).

  const generatePdf = async (action: 'preview' | 'download') => {
    setPdfLoading(true)
    try {
      // Délai, titre par défaut, type de client et rétractation : mêmes règles que
      // le téléchargement depuis la liste (lib/devis-btp-libelles.ts). Sans délai,
      // executionDelay est vide et le PDF affiche lui-même « À convenir » / « A combinar ».
      // Type de client : SIRET 14 chiffres + checksum Luhn valide → client
      // forcément pro (hotfix audit 04/05/2026 : avant, un faux "12345678901234"
      // forçait pro et supprimait la rétractation 14 jours, art. L.221-18 C. conso.).
      const champs = champsDocumentBtp({
        locale: langueDoc, docType, docNumber, docTitle, factureSubType,
        executionDelayDays, executionDelayType, clientType, clientSiret,
      })
      const validLabor = lines.filter(l => (l.description || '').trim())
      // Si la section Matériaux/Frais est désactivée par l'utilisateur (toggle),
      // ses lignes ne doivent PAS compter dans les totaux — sinon mismatch entre
      // Sous-total HT (calc form) et détail TVA (qui itère seulement sur les
      // sections rendues côté PDF). Bug visible : "TVA 10% sur 62 927,28 €" ne
      // tombait pas juste car les lignes désactivées étaient incluses dans HT
      // mais exclues du breakdown TVA. Fix : aligner les deux logiques.
      const validMaterials = materialLinesEnabled
        ? materialLines.filter(l => (l.description || '').trim())
        : []
      const validFrais = fraisLinesEnabled
        ? fraisLines.filter(l => (l.description || '').trim())
        : []
      const validCustom = customTables.flatMap(t => (t.lines || []).filter(l => (l.description || '').trim()))
      const validLines = [...validLabor, ...validMaterials, ...validFrais, ...validCustom]

      // Diagnostic Sentry — capture la forme des sections envoyées au PDF V3
      // pour identifier les bugs "section manquante" en prod sans PII des lignes.
      // Niveau breadcrumb : visible uniquement quand un autre event (toast erreur)
      // est capturé. Empêche le spam Sentry sur génération normale.
      Sentry.addBreadcrumb({
        category: 'pdf-v3',
        level: 'info',
        message: 'generatePdf sections',
        data: {
          action,
          laborCount: validLabor.length,
          materialCount: validMaterials.length,
          fraisCount: validFrais.length,
          customCount: validCustom.length,
          materialEnabled: materialLinesEnabled,
          fraisEnabled: fraisLinesEnabled,
          customTablesNames: customTables.map(t => t.name).slice(0, 10),
        },
      })
      // Source unique de vérité : `totaux` useMemo (ligne 592+) calcule
      // déjà subtotalHT, ventilation TVA et TTC avec les helpers money.ts
      // (arrondi BOFiP, sans drift IEEE 754). Plus de recalcul ad-hoc ici
      // qui divergerait du form display ou du PDF (cf. audit 03/05/2026).
      const totalNet = totaux.totalHT
      const totalTTCcalc = totaux.totalTTC
      const currencyFormat = (n: number) => {
        const formatted = n.toLocaleString(langueDoc === 'pt' ? 'pt-PT' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        // Replace narrow no-break space (\u202F) and no-break space (\u00A0)
        // with regular space — jsPDF's helvetica font renders them as '/'
        return formatted.replace(/[\u202F\u00A0]/g, ' ') + ' €'
      }

      // Map display label → internal code for V3 generator (formes portugaises comprises)
      const statusCode = codeStatutJuridiqueBtp(statutJuridique)

      await generateDevisPdfV3({
        action,
        // Langue de la société (langueDoc), et les libellés du PDF avec elle : jamais ceux de l'écran.
        locale: langueDoc,
        localeFormats: { currencyFormat, taxLabel: langueDoc === 'pt' ? 'IVA' : 'TVA' },
        t: langueDoc === locale ? t : traducteurPour(langueDoc),
        docType, docNumber, docTitle: champs.docTitle, docDate, docValidity,
        // Date de prestation : utilise la valeur saisie par l'utilisateur, ou
        // chaîne vide si non renseignée → le PDF affichera "À convenir" (cf.
        // logique dans devis-pdf-v3.ts ligne 577 et 581).
        prestationDate: prestationDate || '',
        executionDelay: champs.executionDelay,
        // Sous-type facture (méthode pro 2026) — pilote label PDF
        factureSubType, situationNumber, situationAvancement,
        // Acompte fractionné + avoir (label PDF, mentions légales)
        acompteOrdre, acompteTotal, acomptePourcentage,
        parentInvoiceNumber: parentInvoiceNumber || undefined,
        avoirMotif: avoirMotif || undefined,
        companyStatus: statusCode,
        companyName, companySiret, companyAddress, companyRCS: companyRCS || '', companyCapital: companyCapital || '',
        companyPhone, companyEmail,
        tvaEnabled, tvaNumber: tvaNumber || '', companyAPE: companyAPE || '',
        insuranceName: insuranceName || '', insuranceNumber: insuranceNumber || '', insuranceCoverage: insuranceCoverage || '', insuranceType,
        decennaleEligibility: getDecennaleEligibility(
          ((artisan as { categories?: string[] })?.categories) ?? ((artisan as { type_activite?: string })?.type_activite) ?? null,
        ),
        mediatorName: mediatorName || '', mediatorUrl: mediatorUrl || '', isHorsEtablissement: champs.isHorsEtablissement,
        clientName: clientName || '', clientEmail: clientEmail || '', clientAddress: clientAddress || '', clientPhone: clientPhone || '', clientSiret: clientSiret || '', clientType: champs.clientType,
        interventionAddress: interventionAddress || '', interventionBatiment: interventionBatiment || '', interventionEtage: interventionEtage || '',
        interventionEspacesCommuns: interventionEspacesCommuns || '', interventionExterieur: interventionExterieur || '',
        paymentMode: paymentMode || 'Virement bancaire',
        paymentDue: paymentDelay || '30 jours',
        paymentCondition: escompte || '', discount: '', penaltyRate: penaltyRate || '', recoveryFee: recoveryFee || '',
        // RIB chargé depuis le profil paramètres entreprise (cf. useEffect plus haut).
        iban: profileIban, bic: profileBic,
        lines: validLines.length > 0 ? validLines : lines,
        laborLines: validLabor,
        materialLines: validMaterials,
        fraisLines: validFrais,
        // BTP — noms personnalisés et tables custom
        linesName,
        materialLinesName,
        fraisLinesName,
        materialLinesEnabled,
        fraisLinesEnabled,
        customTables: customTables.map(t => ({
          id: t.id,
          name: t.name,
          lines: (t.lines || []).filter(l => (l.description || '').trim().length > 0),
        })).filter(t => t.lines.length > 0),
        subtotalHT: totalNet,
        totalTTC: tvaEnabled ? totalTTCcalc : totalNet,
        // Remise commerciale : HT avant remise et ligne « Remise commerciale (x %) » du PDF.
        ...(totaux.remise !== 0
          ? { totalHTBrut: totaux.subTotalBrut, remiseGlobale: { montantHT: totaux.remise, libelle: libelleRemiseGlobale(remiseGlobale, langueRemise), base: totaux.baseRemise } }
          : {}),
        // Ventilation TVA pré-calculée — le PDF V3 ne recalcule plus, élimine
        // le drift form ↔ PDF observé sur 50+ lignes.
        // computeTva() retourne breakdown=[] en franchise/autoliquidation,
        // donc on transmet de la même manière (undefined si pas de breakdown).
        tvaBreakdown: totaux.tvaBreakdown.length > 0 ? totaux.tvaBreakdown : undefined,
        // Régime TVA — source de vérité pour les mentions PDF (PDF V3 lit ce
        // champ pour conditionner mention 293 B / 283-2 nonies et label total).
        regimeTva,
        // Rétro-compat : flag boolean lu par PDF V3 actuellement.
        autoliquidationBTP,
        // TVA intra du preneur — affichée dans bloc DESTINATAIRE en autoliq
        // (art. 242 nonies A I-3° annexe II CGI). Si non saisi explicitement,
        // PDF V3 calcule auto depuis SIRET FR.
        tvaIntraPreneur: ((initialData as { tvaIntraPreneur?: string })?.tvaIntraPreneur) || undefined,
        // Loi AGEC — gestion des déchets (D.541-45-1 C. env.). PDF V3 émet
        // mention structurée si au moins un champ rempli, sinon mention courte.
        dechetsChantier,
        // Caractérisation sous-traitance — PDF V3 ajoute un bloc dans legal1
        // uniquement quand regimeTva === 'autoliquidation_btp'. Facultatifs.
        marchePrincipalRef,
        maitreOuvrageFinal,
        acomptesEnabled: acomptesEnabled || false,
        acomptes: acomptes || [],
        notes: notes || '', sourceDevisRef: null,
        signatureData: null, attachedRapport, selectedPhotos,
        artisan: artisan ? {
          // Fiche de la SOCIÉTÉ pour un salarié invité (lib/documents/identite-documents.ts).
          id: idFicheDocuments(artisan),
          logo_url: ((artisan as Record<string, unknown>).logo_url as string) || undefined,
          company_name: artisan.company_name || undefined,
          rm: companyRCS || undefined,
          rc_pro: insuranceNumber || undefined,
        } : null,
        // Modèle propre à la société (Provence Pro, Method Soluções) ; sinon modèle BTP par défaut
        modele: modeleDocumentSociete(idFicheDocuments(artisan)),
        ptFiscalData: null,
        svgToImageDataUrl,
        fetchFreshLogo: async () => {
          try {
            const { data: freshA } = await supabase.from('profiles_artisan').select('logo_url').eq('id', idFicheDocuments(artisan)).single()
            return (freshA?.logo_url as string) || null
          } catch { return null }
        },
      })

      toast.success(action === 'download' ? tx('PDF téléchargé') : tx('PDF généré'))
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('[DevisBTP] PDF failed', err)
      // Lot 6 Sentry du 28/10/2026 : l'échec est remonté avec l'action et le type de document, et affiché.
      Sentry.captureException(err, { tags: { pdf_action: action, doc_type: docType } })
      toast.error(tx('Erreur PDF : {erreur}', { erreur: msg }))
    } finally {
      setPdfLoading(false)
    }
  }

  /* ──────── Rentabilité (placeholder) ──────── */
  const [showRentaModal, setShowRentaModal] = useState(false)
  const [showImportList, setShowImportList] = useState(false)

  /* ──────── Effect : pré-remplir docTitle si initialData ──────── */
  useEffect(() => {
    if (initialData?.docTitle) setDocTitle(initialData.docTitle)
  }, [initialData?.docTitle])

  /* ─────────────────────────────────────────────────────────────────
     RENDU
     ───────────────────────────────────────────────────────────────── */

  return (
    <div className="dvbtp-root">
      {/* ============ STYLES `.dv-*` (issus de la maquette HTML) ============ */}
      <style jsx>{`
        .dvbtp-root {
          --primary-yellow: var(--tv-primary-fill, #FFC107);
          --primary-yellow-dark: var(--tv-primary, #FFA000);
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif;
          font-size: 13px;
          color: #1a1a1a;
          background: #FAFAFA;
          padding: 14px;
          min-height: 100%;
        }

        /* Top bar */
        .devis-top-bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.25rem; flex-wrap: wrap; gap: 10px; }
        .devis-back { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: #666; cursor: pointer; font-weight: 500; border: none; background: none; font-family: inherit; padding: 0; }
        .devis-back:hover { color: var(--primary-yellow-dark); }
        .devis-top-title { font-size: 17px; font-weight: 600; color: #1a1a1a; }
        .dv-doc-num { font-size: 11px; color: #999; font-weight: 500; padding: 3px 8px; background: #F5F5F5; border-radius: 3px; font-variant-numeric: tabular-nums; }
        .devis-top-right { display: flex; align-items: center; gap: 8px; }
        .devis-top-btn { padding: 6px 14px; border-radius: 4px; font-size: 12px; font-weight: 600; cursor: pointer; border: 1px solid #E0E0E0; background: #fff; color: #555; font-family: inherit; transition: all .15s; }
        .devis-top-btn:hover { background: #F5F5F5; }
        .devis-top-btn.cta { background: #2E7D32; color: #fff; border-color: #2E7D32; }
        .devis-top-btn.cta:hover { background: #256d29; }
        .devis-top-btn:disabled { opacity: .5; cursor: not-allowed; }
        .dv-doc-type-switch { display: inline-flex; background: #F0F0F0; border-radius: 6px; padding: 3px; gap: 2px; }
        .dv-doc-type-switch button { border: none; background: none; padding: 5px 12px; font-size: 11px; font-weight: 600; color: #888; cursor: pointer; border-radius: 4px; font-family: inherit; transition: all .15s; }
        .dv-doc-type-switch button.active { background: #fff; color: var(--primary-yellow-dark); box-shadow: 0 1px 3px rgba(0,0,0,.08); }
        .dv-doc-type-switch button:not(.active):hover { color: #555; }
        .dv-doc-type-switch button:disabled { opacity: .5; cursor: not-allowed; }

        /* Layout */
        .devis-layout { display: grid; grid-template-columns: 1fr 320px; gap: 1.25rem; align-items: start; }
        @media (max-width: 1100px) { .devis-layout { grid-template-columns: 1fr; } }

        /* Sections */
        .dv-section { background: #fff; border: 1px solid #E8E8E8; border-radius: 8px; padding: 1.25rem; margin-bottom: 1rem; }
        .dv-section-t { font-size: 13px; font-weight: 700; text-transform: uppercase; color: #1a1a1a; margin-bottom: .85rem; letter-spacing: .2px; }
        .dv-section-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: .85rem; gap: 1rem; flex-wrap: wrap; }
        .dv-section-head .dv-section-t { margin-bottom: 0; }

        /* Form groups */
        .dv-row { display: grid; grid-template-columns: 1fr 1fr; gap: .85rem; margin-bottom: .85rem; }
        .dv-row.col3 { grid-template-columns: 1fr 1fr 1fr; }
        .dv-row.col1 { grid-template-columns: 1fr; }
        .dv-fg { display: flex; flex-direction: column; gap: 6px; }
        .dv-fg label { font-size: 11px; font-weight: 600; color: #444; }
        .dv-fg label .req { color: #E53935; }
        .dv-fg input, .dv-fg select, .dv-fg textarea {
          width: 100%; padding: 8px 10px; border: 1px solid #E0E0E0; border-radius: 5px;
          font-size: 12px; font-family: inherit; background: #fff; color: #333; transition: border-color .15s;
        }
        .dv-fg input:focus, .dv-fg select:focus, .dv-fg textarea:focus {
          outline: none; border-color: var(--primary-yellow); box-shadow: 0 0 0 2px var(--tv-primary-light, rgba(255,193,7,.12));
        }
        .dv-fg textarea { min-height: 70px; resize: vertical; }
        .dv-fg input::placeholder, .dv-fg textarea::placeholder { color: #BBB; }

        /* Masquer les flèches spinner des inputs number */
        input[type="number"]::-webkit-outer-spin-button,
        input[type="number"]::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
        input[type="number"] { -moz-appearance: textfield; appearance: textfield; }

        /* Alertes */
        .dv-alert { padding: .7rem 1rem; border-radius: 6px; font-size: 12px; line-height: 1.5; margin-bottom: 1rem; }
        .dv-alert.green  { background: #E8F5E9; color: #2E7D32; border-left: 3px solid #4CAF50; }
        .dv-alert.orange { background: #FFF3E0; color: #E65100; border-left: 3px solid #FF9800; }
        .dv-alert.red    { background: #FFEBEE; color: #C62828; border-left: 3px solid #E53935; }
        .dv-alert.blue   { background: #E3F2FD; color: #1565C0; border-left: 3px solid #2196F3; }
        .dv-alert.yellow { background: #FFF8E1; color: #8B7D00; border-left: 3px solid #FFC107; }
        .dv-alert strong { font-weight: 700; }

        /* Toggle row */
        .dv-toggle-row { display: flex; align-items: center; gap: 10px; padding: .6rem 0; }
        .dv-toggle-label { font-size: 12px; color: #444; font-weight: 600; }
        .dv-toggle-sub { font-size: 11px; color: #999; }
        .tgl { position: relative; display: inline-block; width: 38px; height: 22px; flex-shrink: 0; }
        .tgl input { opacity: 0; width: 0; height: 0; }
        .tgl .sl { position: absolute; cursor: pointer; inset: 0; background: #ccc; transition: .2s; border-radius: 22px; }
        .tgl .sl::before { position: absolute; content: ''; height: 16px; width: 16px; left: 3px; top: 3px; background: white; transition: .2s; border-radius: 50%; }
        .tgl input:checked + .sl { background: var(--tv-toggle-on, var(--primary-yellow)); }
        .tgl input:checked + .sl::before { transform: translateX(16px); }

        /* Import card */
        .dv-import-card { background: linear-gradient(180deg, #FFFBEF 0%, var(--tv-primary-bg, #FFF8E1) 100%); border: 1px solid #F5C741; border-radius: 8px; padding: 1rem 1.1rem; margin-top: .5rem; }
        .dv-import-trigger { background: #fff; border: 1px solid #E0E0E0; border-radius: 6px; padding: 10px 22px; font-size: 13px; font-weight: 600; color: #7A5C00; cursor: pointer; transition: all .15s; }
        .dv-import-trigger:hover { border-color: #F5A623; background: #FFFBF0; }
        .dv-import-close { background: none; border: none; font-size: 11px; color: #999; cursor: pointer; margin-top: 8px; padding: 4px 0; }
        .dv-import-close:hover { color: #666; }
        .dv-import-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: .3rem; }
        .dv-import-title { font-size: 13px; font-weight: 700; color: #7A5C00; letter-spacing: .2px; }
        .dv-import-badge { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .4px; background: var(--primary-yellow); color: #5A4500; padding: 3px 8px; border-radius: 10px; }
        .dv-import-sub { font-size: 11px; color: #8B7D00; margin-bottom: .75rem; line-height: 1.4; }
        .dv-import-empty { text-align: center; padding: .85rem; background: rgba(255,255,255,.6); border: 1px dashed #E6C04A; border-radius: 6px; color: #8B7D00; font-size: 12px; }
        .dv-import-empty strong { color: #5A4500; display: block; margin-bottom: 2px; }
        .dv-import-empty .hint { display: block; font-size: 11px; color: #A89000; font-style: italic; }
        .dv-import-list { display: flex; flex-direction: column; gap: 4px; max-height: 200px; overflow-y: auto; }
        .dv-import-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; background: rgba(255,255,255,.85); border: 1px solid #F5C741; border-radius: 5px; cursor: pointer; transition: background .15s; }
        .dv-import-item:hover { background: #fff; }
        .dv-import-item .nm { font-size: 12px; font-weight: 600; color: #5A4500; }
        .dv-import-item .meta { font-size: 11px; color: #A89000; }

        /* Info strip */
        .dv-info-strip { display: flex; align-items: center; gap: 10px; padding: .7rem .85rem; background: #F5F5F5; border-radius: 6px; border-left: 3px solid #BDBDBD; }
        .dv-info-strip .ico { width: 28px; height: 28px; border-radius: 50%; background: #E8E8E8; display: flex; align-items: center; justify-content: center; font-size: 14px; color: #666; flex-shrink: 0; }
        .dv-info-strip .txt { flex: 1; }
        .dv-info-strip .ttl { font-size: 12px; font-weight: 600; color: #333; }
        .dv-info-strip .sub { font-size: 11px; color: #888; line-height: 1.4; margin-top: 1px; }

        /* Tableau prestations */
        .dv-presta-table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: .6rem; table-layout: fixed; }
        .dv-presta-table th { text-align: left; padding: 6px 8px; font-size: 10px; font-weight: 700; text-transform: uppercase; color: #999; border-bottom: 2px solid #E8E8E8; letter-spacing: .2px; white-space: nowrap; }
        .dv-presta-table td { padding: 6px 8px; border-bottom: 1px solid #F0F0F0; vertical-align: top !important; }
        .dv-presta-table :global(input), .dv-presta-table :global(select) { padding: 6px 8px; border: 1px solid #E0E0E0; border-radius: 4px; font-size: 12px; font-family: inherit; width: 100%; box-sizing: border-box; }
        .dv-presta-table :global(input:focus), .dv-presta-table :global(select:focus) { outline: none; border-color: var(--primary-yellow); }
        .dv-presta-table td.amount { font-weight: 600; text-align: right; color: #1a1a1a; font-variant-numeric: tabular-nums; }
        .dv-presta-table .col-ht { background: #FAFAFA; }
        .dv-presta-del { width: 28px; height: 28px; border-radius: 4px; border: 1px solid #FFCDD2; background: #fff; color: #E53935; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 14px; transition: all .15s; }
        .dv-presta-del:hover { background: #FFEBEE; }
        .dv-add-line { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: #666; cursor: pointer; padding: 8px 14px; border: 1px dashed #D0D0D0; border-radius: 5px; background: #fff; font-family: inherit; font-weight: 600; letter-spacing: .2px; transition: all .15s; margin-top: 4px; }
        .dv-add-line:hover { color: var(--tv-primary, #F57C00); border-color: var(--tv-primary-border, #FFC107); background: #FFFBF0; }
        .dv-scanner-btn { display: inline-flex; align-items: center; gap: 5px; padding: 8px 14px; border-radius: 5px; background: var(--primary-yellow); border: none; color: #333; font-size: 12px; font-weight: 600; cursor: pointer; font-family: inherit; }
        .dv-scanner-btn:hover { background: var(--tv-primary-fill-hover, #FFB800); }

        /* Acomptes */
        .dv-acompte-row { display: grid; grid-template-columns: 1fr 64px 110px 28px; align-items: center; gap: 6px; margin-bottom: .5rem; }
        .dv-acompte-row select { min-width: 0; width: 100%; padding: 7px 10px; border: 1px solid #E0E0E0; border-radius: 5px; font-size: 12px; font-family: inherit; }
        .dv-acompte-input-pct { display: flex; align-items: center; border: 1px solid #E0E0E0; border-radius: 5px; background: #fff; width: 64px; }
        .dv-acompte-input-pct input { border: none !important; outline: none; text-align: center; padding: 4px 0 4px 6px; font-size: 12px; font-family: inherit; width: 36px; min-width: 0; background: transparent; -moz-appearance: textfield; }
        .dv-acompte-input-pct input::-webkit-inner-spin-button, .dv-acompte-input-pct input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
        .dv-acompte-input-pct input:focus { box-shadow: none; }
        .dv-acompte-input-pct span { font-size: 12px; color: #333; padding-right: 6px; }
        .dv-acompte-eq { font-size: 12px; color: #888; font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; overflow: hidden; text-overflow: ellipsis; }
        .dv-acompte-del { width: 24px; height: 24px; border-radius: 50%; border: 1px solid #E0E0E0; background: none; cursor: pointer; color: #999; font-size: 14px; display: flex; align-items: center; justify-content: center; }
        .dv-acompte-del:hover { border-color: #E53935; color: #E53935; background: #FFEBEE; }
        .dv-echelon-warning { font-size: 12px; font-weight: 600; margin-top: .65rem; padding: .5rem .75rem; border-radius: 5px; }
        .dv-echelon-warning.orange { background: #FFF3E0; color: #E65100; border-left: 3px solid #FF9800; }
        .dv-echelon-warning.green  { background: #E8F5E9; color: #2E7D32; border-left: 3px solid #4CAF50; }
        .dv-echelon-warning .sub { font-size: 11px; font-weight: 400; color: #888; display: block; margin-top: 2px; }

        /* Mentions légales */
        .dv-mentions { font-size: 11px; color: #888; line-height: 1.6; padding: .75rem; background: #FAFAFA; border-radius: 6px; }

        /* Btn link client */
        .btn-link-client { display: inline-flex; align-items: center; gap: 5px; padding: 6px 12px; border-radius: 5px; background: #fff; border: 1px solid var(--primary-yellow); color: var(--primary-yellow-dark); font-size: 11px; font-weight: 600; cursor: pointer; font-family: inherit; transition: all .15s; }
        .btn-link-client:hover { background: var(--tv-primary-bg, #FFF8E1); }

        /* Sidebar */
        .dv-sidebar { position: sticky; top: 0; }
        .dv-sidebar-card { background: #fff; border: 1px solid #E8E8E8; border-radius: 8px; padding: 1rem; margin-bottom: .85rem; }
        .dv-sidebar-t { font-size: 11px; font-weight: 700; text-transform: uppercase; color: #1a1a1a; margin-bottom: .75rem; letter-spacing: .2px; }

        .dv-resume-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 1rem; padding: .35rem 0; font-size: 12px; color: #555; }
        .dv-resume-row > span:last-child { font-variant-numeric: tabular-nums; text-align: right; min-width: 80px; }
        .dv-resume-row.subtotal { border-top: 1px dashed #E0E0E0; padding-top: .5rem; margin-top: .25rem; font-weight: 600; color: #1a1a1a; }
        .dv-remise-globale { padding: .3rem 0 .15rem; }
        .dv-remise-globale :global(input), .dv-remise-globale :global(select) { padding: 6px 8px; border: 1px solid #E0E0E0; border-radius: 4px; font-size: 12px; font-family: inherit; box-sizing: border-box; background: #fff; }
        .dv-remise-globale :global(input:focus), .dv-remise-globale :global(select:focus) { outline: none; border-color: var(--primary-yellow); }
        .dv-resume-row.tva { color: #888; font-size: 11px; padding: .2rem 0; }
        .dv-resume-row.tva-total { font-weight: 600; color: #555; }
        .dv-resume-row.total { background: var(--primary-yellow); color: #333; font-weight: 700; font-size: 13px; padding: .55rem .7rem; border-radius: 5px; margin-top: .5rem; }

        .dv-conf-status { font-size: 12px; color: #888; margin-bottom: .65rem; padding-bottom: .5rem; border-bottom: 1px solid #F0F0F0; }
        .dv-conf-item { display: flex; align-items: center; justify-content: space-between; padding: .3rem .4rem; margin: 0 -.4rem; font-size: 12px; color: #555; cursor: pointer; border-radius: 4px; }
        .dv-conf-item:hover { background: #FAFAFA; }
        .dv-conf-x { color: #E53935; font-weight: 700; font-size: 13px; }
        .dv-conf-check { color: #4CAF50; font-weight: 700; font-size: 13px; }

        .dv-sidebar-btn { width: 100%; padding: 9px; border-radius: 5px; font-size: 12px; font-weight: 600; cursor: pointer; border: 1px solid #E0E0E0; background: #fff; color: #555; font-family: inherit; transition: all .15s; margin-bottom: .4rem; display: flex; align-items: center; justify-content: center; gap: 5px; }
        .dv-sidebar-btn:hover { background: #FAFAFA; border-color: #CCC; }
        .dv-sidebar-btn.yellow { background: var(--primary-yellow); border-color: var(--primary-yellow); color: #333; }
        .dv-sidebar-btn.yellow:hover { background: var(--tv-primary-fill-hover, #FFB800); }
        .dv-sidebar-btn.green { background: #4CAF50; border-color: #4CAF50; color: #fff; }
        .dv-sidebar-btn.green:hover { background: #43A047; }
        .dv-sidebar-btn.outline-blue { border-color: #1565C0; color: #1565C0; }
        .dv-sidebar-btn.outline-blue:hover { background: #E3F2FD; }
        .dv-sidebar-btn:disabled { opacity: .5; cursor: not-allowed; }

        .dv-apercu { width: 100%; padding: 10px 14px; border: 1px solid #E8E8E8; border-radius: 5px; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 12px; font-weight: 600; color: #666; cursor: pointer; background: #FAFAFA; transition: all .15s; }
        .dv-apercu:hover { border-color: var(--primary-yellow); color: #333; background: var(--tv-primary-bg, #FFF8E1); }
        .dv-apercu::before { content: "📄"; font-size: 14px; }

        /* Modal client picker */
        .dvbtp-modal-ov { position: fixed; inset: 0; background: rgba(0,0,0,.5); z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 20px; }
        .dvbtp-modal { background: #fff; border-radius: 8px; width: 100%; max-width: 520px; max-height: 80vh; overflow-y: auto; padding: 1.5rem; }
        .dvbtp-modal h3 { font-size: 15px; font-weight: 600; margin-bottom: 1rem; }
        .dvbtp-modal .picker-search { width: 100%; padding: 8px 10px; border: 1px solid #E0E0E0; border-radius: 5px; font-size: 12px; margin-bottom: 1rem; }
        .dvbtp-modal .picker-list { max-height: 50vh; overflow-y: auto; }
        .dvbtp-modal .picker-item { padding: 10px 12px; border: 1px solid #F0F0F0; border-radius: 5px; margin-bottom: 6px; cursor: pointer; transition: all .15s; }
        .dvbtp-modal .picker-item:hover { background: var(--tv-primary-bg, #FFF8E1); border-color: var(--primary-yellow); }
        .dvbtp-modal .picker-item .nm { font-size: 13px; font-weight: 600; color: #333; }
        .dvbtp-modal .picker-item .meta { font-size: 11px; color: #888; margin-top: 2px; }
        .dvbtp-modal-foot { display: flex; justify-content: flex-end; gap: .5rem; margin-top: 1rem; padding-top: .85rem; border-top: 1px solid #F0F0F0; }
        .dvbtp-modal-btn { padding: 7px 14px; border-radius: 5px; font-size: 12px; font-weight: 600; cursor: pointer; border: 1px solid #E0E0E0; background: #fff; }
        .dvbtp-modal-btn.primary { background: var(--primary-yellow); border-color: var(--primary-yellow); color: #333; }
      `}</style>

      {/* ========== RETOUR ========== */}
      <button className="devis-back" onClick={onBack} type="button">{tx('← Retour')}</button>

      {/* ========== TOP BAR ========== */}
      {/* Titre + numéro à gauche (empilés) / Switch Devis|Facture proforma à droite */}
      <div className="devis-top-bar" style={{ alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="devis-top-title">
            {docType === 'devis' ? tx('Devis') : tx('Facture proforma')}
          </span>
          <span className="dv-doc-num" style={{ alignSelf: 'flex-start' }}>{docNumber}</span>
        </div>
        <div className="devis-top-right">
          <span className="dv-doc-type-switch" role="tablist">
            <button type="button" className={docType === 'devis' ? 'active' : ''} onClick={() => changerDeType('devis')} {...ongletFige('devis')}>{tx('Devis')}</button>
            <button type="button" className={docType === 'facture' ? 'active' : ''} onClick={() => changerDeType('facture')} {...ongletFige('facture')}>{tx('Facture proforma')}</button>
          </span>
        </div>
      </div>

      {/* ========== LAYOUT 2 COL ========== */}
      <div className="devis-layout">

        {/* ─────────── LEFT : MAIN FORM ─────────── */}
        <div>

          {/* 1. OBJET DU DEVIS */}
          <div className="dv-section">
            <div className="dv-section-t">{tx('OBJET DU DEVIS')}</div>
            <div className="dv-fg" style={{ marginBottom: '.75rem' }}>
              <label>{tx('Titre / Objet')}{' '}<span style={{ fontWeight: 400, color: 'var(--tv-text-mid, #999)' }}>{tx('(ex : Nettoyage parc, Rénovation cuisine…)')}</span></label>
              <input type="text" placeholder={tx('Ex : Nettoyage parc résidence Les Acacias')} value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
            </div>

            {/*
              Rattachement au chantier. Le sélecteur existe déjà (components/dashboard/btp/ChantierSelect.tsx) et
              trois écrans BTP l'emploient : rien à écrire, il suffit de le poser. `className="v5-fi"` : la règle
              `.dv-fg select` de ce formulaire (styled-jsx) ne touche pas le select d'un composant importé, resté sans
              cadre ni fond avec `className=""` ; v5-fi est le champ des autres écrans BTP, dans les deux designs.

              C'est ce champ qui alimente le CA par chantier de l'écran Rentabilité : il n'impute un document qu'à
              un seul chantier, par ce rattachement, ou à aucun.
            */}
            <div className="dv-fg" style={{ marginBottom: '.75rem' }}>
              <label>{tx('Chantier')}{' '}<span style={{ fontWeight: 400, color: 'var(--tv-text-mid, #999)' }}>{tx('(facultatif — pour suivre la rentabilité du chantier)')}</span></label>
              <ChantierSelect
                className="v5-fi"
                autoImport={false}
                annoncerEchecs={false}
                ariaLabel={tx('Chantier')}
                userId={artisan?.id || ''}
                authUserId={artisan?.user_id || artisan?.id || ''}
                value={chantierId}
                onChange={(id) => { chantierChoisiRef.current = true; setChantierId(id) }}
              />
            </div>

            {/* Droit du document : celui de la société (langueDoc), pas celui de l'écran */}
            <div className="dv-alert green">
              <strong>{langueDoc === 'pt' ? tx('CONFORMITÉ LÉGALE PORTUGAISE') : tx('CONFORMITÉ LÉGALE FRANÇAISE')}</strong><br />
              {langueDoc === 'pt'
                ? tx('Ce document respecte les obligations légales portugaises. Toutes les mentions obligatoires sont incluses.')
                : tx('Ce document respecte les obligations légales françaises (Code de commerce, Code de la consommation). Toutes les mentions obligatoires sont incluses.')}
            </div>

            <div className="dv-import-card">
              <div className="dv-import-head">
                <span className="dv-import-title">{tx('Import rapide depuis intervention ⚡')}</span>
                <span className="dv-import-badge">{tx('Gain de temps')}</span>
              </div>
              <div className="dv-import-sub">{tx('Pré-remplit automatiquement vos infos, celles du client et le motif — tout reste modifiable')}</div>
              <select
                className="devbtp-liste"
                value={selectedBookingId}
                onChange={(e) => { const v = e.target.value; setSelectedBookingId(v); if (v) importFromBooking(v) }}
                style={{
                  width: '100%', padding: '10px 12px',
                  border: `1px solid ${selectedBookingId ? 'var(--tv-green, #4CAF50)' : 'var(--tv-border, #E0E0E0)'}`, borderRadius: 8,
                  background: selectedBookingId ? 'var(--tv-green-light, #f0fdf4)' : '#fff', fontSize: 12, fontFamily: 'inherit',
                  cursor: 'pointer', outline: 'none', color: '#333',
                }}
              >
                <option value="">{tx('Sélectionner une intervention…')}</option>
                {importableBookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.booking_date || ''} – {b.client_name || tx('Client')} – {b.services?.name || tx('Intervention')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 2. INFORMATIONS ENTREPRISE */}
          <div className="dv-section">
            <div className="dv-section-t">{tx('INFORMATIONS ENTREPRISE (PRESTATAIRE)')}</div>
            <div className="dv-alert orange">
              <strong>{tx('Données non vérifiées')}</strong>{' '}{tx('— Les informations entreprise n\'ont pas pu être confirmées via le registre officiel. Remplissez manuellement.')}
            </div>

            <div className="dv-fg" style={{ marginBottom: '.85rem' }}>
              <label>{tx('Statut juridique')}{' '}<span className="req">*</span></label>
              <input type="text" value={statutJuridique} disabled style={{ background: 'var(--tv-bg, #F5F5F5)', color: '#333', cursor: 'not-allowed' }} />
              <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', marginTop: 3 }}>{tx('Défini à l\'inscription (Kbis) — non modifiable')}</div>
            </div>

            <div className="dv-row">
              <div className="dv-fg"><label>{tx('Raison sociale')}{' '}<span className="req">*</span></label><input type="text" value={companyName} disabled style={{ background: 'var(--tv-bg, #F5F5F5)', color: '#333', cursor: 'not-allowed' }} /></div>
              <div className="dv-fg"><label>{tx('SIRET')}{' '}<span className="req">*</span></label><input type="text" value={companySiret} disabled style={{ background: 'var(--tv-bg, #F5F5F5)', color: '#333', cursor: 'not-allowed' }} /></div>
            </div>
            <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', marginTop: -8, marginBottom: 10 }}>{tx('Raison sociale et SIRET verrouillés — données issues du Kbis')}</div>
            <div className="dv-row col1">
              <div className="dv-fg"><label>{tx('Adresse siège social')}{' '}<span className="req">*</span></label><input type="text" placeholder={tx('Adresse complète')} value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} /></div>
            </div>
            <div className="dv-row col1">
              <div className="dv-fg"><label>{tx('RCS / RM')}{' '}<span className="req">*</span></label><input type="text" placeholder={tx('Ex : RM Marseille 953951589')} value={companyRCS} onChange={(e) => setCompanyRCS(e.target.value)} /></div>
            </div>
            <div className="dv-row col1">
              <div className="dv-fg"><label>{tx('N° TVA intracommunautaire')}</label><input type="text" placeholder={tx('FR 00 123456789')} value={tvaNumber} onChange={(e) => setTvaNumber(e.target.value)} /></div>
            </div>

            {/* Régime TVA — par document. Surcharge silencieuse des taux par
                ligne en franchise/autoliquidation. Mentions légales gérées par
                lib/tva-calculator.ts. */}
            <div className="dv-row col1" style={{ marginTop: 4 }}>
              <div className="dv-fg" role="group" aria-labelledby="regime-tva-label">
                <span id="regime-tva-label" className="libelle-champ" style={{ display: 'block', fontSize: 11, fontWeight: 500, color: '#666', marginBottom: 4 }}>
                  {tx('Régime TVA du document')}{' '}<span className="req">*</span>
                </span>
                <div className="devbtp-choix" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                  {[
                    { value: 'classique' as const, label: 'TVA classique', sub: 'Assujetti normal' },
                    { value: 'autoliquidation_btp' as const, label: 'Autoliquidation BTP', sub: 'Sous-traitance, art. 283, 2 nonies CGI' },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setRegimeTva(opt.value)}
                      style={{
                        flex: 1,
                        minWidth: 180,
                        padding: '10px 12px',
                        border: `1px solid ${regimeTva === opt.value ? '#1a1a1a' : 'var(--tv-border, #E0E0E0)'}`,
                        borderRadius: 8,
                        background: regimeTva === opt.value ? '#1a1a1a' : '#fff',
                        color: regimeTva === opt.value ? '#fff' : '#333',
                        fontSize: 12,
                        fontFamily: 'inherit',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'all 0.15s',
                      }}
                    >
                      <div style={{ fontWeight: 600, marginBottom: 2 }}>{tx(opt.label)}</div>
                      <div style={{ fontSize: 10, opacity: 0.7 }}>{tx(opt.sub)}</div>
                    </button>
                  ))}
                </div>
                {regimeTva === 'autoliquidation_btp' && (
                  <div
                    className="devbtp-alerte devbtp-alerte-jaune"
                    style={{
                      marginTop: 10,
                      padding: '10px 12px',
                      background: '#FFF8E1',
                      border: '1px solid #FFD54F',
                      borderRadius: 8,
                      fontSize: 11,
                      color: '#5D4037',
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>{tx('Mode autoliquidation activé.')}</strong>{' '}{tx('La TVA n\'est pas collectée par votre société — elle est due par le donneur d\'ordre. Les taux TVA des lignes sont ignorés au PDF, le total apparaît comme «\u00a0TOTAL NET\u00a0» avec la mention obligatoire «\u00a0Autoliquidation : article 283, 2 nonies du CGI\u00a0».')}
                    <br />
                    <strong>{tx('Conditions :')}</strong>{' '}{tx('client professionnel, SIRET renseigné, votre N° TVA intracom renseigné.')}
                  </div>
                )}
                {regimeValidationErrors.length > 0 && (
                  <div
                    className="devbtp-alerte"
                    style={{
                      marginTop: 8,
                      padding: '8px 12px',
                      background: 'var(--tv-red-bg, #FFEBEE)',
                      border: '1px solid #EF5350',
                      borderRadius: 8,
                      fontSize: 11,
                      color: 'var(--tv-red, #B71C1C)',
                      lineHeight: 1.5,
                    }}
                  >
                    {regimeValidationErrors.map(err => (
                      <div key={err}>• {tx(REGIME_ERROR_MESSAGES[err])}</div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Cadre sous-traitance — caractérisation visible uniquement en autoliquidation BTP.
                Loi n° 75-1334 + sécurisation contrôle fiscal. Facultatifs mais recommandés. */}
            {regimeTva === 'autoliquidation_btp' && (
              <div className="dv-row col1" style={{ marginTop: 4 }}>
                <div className="dv-fg">
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                    {tx('Cadre de sous-traitance')}{' '}<span style={{ color: 'var(--tv-text-mid, #888)', fontWeight: 400, fontSize: 11 }}>{tx('(facultatif, recommandé)')}</span>
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div className="dv-fg">
                      <label style={{ fontSize: 11 }}>{tx('Référence marché principal')}</label>
                      <input
                        type="text"
                        placeholder={tx('Ex : Marché 2025-DRAC-007 / Contrat n°...')}
                        value={marchePrincipalRef}
                        onChange={e => setMarchePrincipalRef(e.target.value)}
                      />
                    </div>
                    <div className="dv-fg">
                      <label style={{ fontSize: 11 }}>{tx('Maître d\'ouvrage final (nom + adresse)')}</label>
                      <input
                        type="text"
                        placeholder={tx('Ex : Mairie de Marseille, 13002')}
                        value={maitreOuvrageFinal}
                        onChange={e => setMaitreOuvrageFinal(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #666)', marginTop: 6 }}>
                    {tx('Ces informations caractérisent la sous-traitance (loi n° 75-1334) et apparaissent sur le devis. Le donneur d\'ordre est automatiquement renseigné depuis le client. Si laissé vide, le PDF utilise l\'adresse d\'intervention comme maître d\'ouvrage final.')}
                  </div>
                </div>
              </div>
            )}

            <div className="dv-row">
              <div className="dv-fg"><label>{tx('Téléphone')}{' '}<span className="req">*</span></label><input type="text" value={companyPhone} onChange={(e) => setCompanyPhone(e.target.value)} /></div>
              <div className="dv-fg"><label>{tx('Email')}{' '}<span className="req">*</span></label><input type="email" value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} /></div>
            </div>
            <div className="dv-row">
              <div className="dv-fg"><label>{tx('Code APE / NAF')}</label><input type="text" placeholder={tx('Ex : 4339Z')} value={companyAPE} onChange={(e) => setCompanyAPE(e.target.value)} /></div>
              <div className="dv-fg">
                <label>{tx('Capital social')}{' '}{statutAvecCapitalSocial(statutJuridique)
                  ? <span className="req">*</span>
                  : <span style={{ color: 'var(--tv-text-mid, #999)', fontWeight: 400 }}>{tx('(SARL/SAS/SA)')}</span>}
                </label>
                <input type="text" placeholder={tx('Ex : 10 000 €')} value={companyCapital} onChange={(e) => setCompanyCapital(e.target.value)} />
              </div>
            </div>
          </div>

          {/* 3. ASSURANCE & MÉDIATION */}
          <div className="dv-section">
            <div className="dv-section-t">{tx('ASSURANCE & MÉDIATION')}</div>
            <div className="dv-alert orange" style={{ marginBottom: '1rem' }}>
              <strong>{tx('OBLIGATOIRE : Assurance Décennale / RC Pro (Loi Pinel 2014)')}</strong><br />
              {tx('Mention obligatoire sur tous les devis et factures BTP — Absence sanctionnée jusqu\'à 75 000 €')}
            </div>

            <div className="dv-row">
              <div className="dv-fg">
                <label>{tx('Type d\'assurance')}{' '}<span className="req">*</span></label>
                <select value={insuranceType} onChange={(e) => setInsuranceType(e.target.value as 'rc_pro' | 'decennale' | 'both')}>
                  {TYPES_ASSURANCE.map((t) => <option key={t.value} value={t.value}>{tx(t.label)}</option>)}
                </select>
              </div>
              <div className="dv-fg">
                <label>{tx('Nom de l\'assureur')}{' '}<span className="req">*</span></label>
                <input type="text" placeholder={tx('Ex : MAAF Assurances')} value={insuranceName} onChange={(e) => setInsuranceName(e.target.value)} />
              </div>
            </div>
            <div className="dv-row">
              <div className="dv-fg"><label>{tx('N° de contrat')}{' '}<span className="req">*</span></label><input type="text" placeholder={tx('Ex : RC-2024-123456')} value={insuranceNumber} onChange={(e) => setInsuranceNumber(e.target.value)} /></div>
              <div className="dv-fg"><label>{tx('Couverture géographique')}{' '}<span className="req">*</span></label><input type="text" placeholder={tx('France métropolitaine')} value={insuranceCoverage} onChange={(e) => setInsuranceCoverage(e.target.value)} /></div>
            </div>

            <div className="dv-alert blue" style={{ marginTop: '.5rem' }}>
              <strong>{tx('OBLIGATOIRE : Médiateur de la consommation (depuis 01/01/2016)')}</strong><br />
              {tx('Tout professionnel doit communiquer les coordonnées de son médiateur — Absence sanctionnée jusqu\'à 15 000 €')}
            </div>
            <div className="dv-row">
              <div className="dv-fg"><label>{tx('Nom du médiateur')}</label><input type="text" placeholder={tx('Ex : Médiation de la consommation — CNPM')} value={mediatorName} onChange={(e) => setMediatorName(e.target.value)} /></div>
              <div className="dv-fg"><label>{tx('Site web du médiateur')}</label><input type="text" placeholder={tx('Ex : https://www.cnpm-mediation.fr')} value={mediatorUrl} onChange={(e) => setMediatorUrl(e.target.value)} /></div>
            </div>
          </div>

          {/* 4. CONFIGURATION TVA — supprimé, champ TVA intra déplacé dans section entreprise */}

          {/* 5. INFORMATIONS CLIENT */}
          <div className="dv-section">
            <div className="dv-section-head">
              <div className="dv-section-t">{tx('INFORMATIONS CLIENT')}</div>
              <button className="btn-link-client" type="button" onClick={openClientPicker}>{tx('+ Importer depuis la base client')}</button>
            </div>
            <div className="dv-row">
              <div className="dv-fg">
                <label>{tx('Type de client')}{' '}<span className="req">*</span></label>
                <div className="devbtp-bascule" style={{ display: 'flex', gap: 0, border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 5, overflow: 'hidden', background: '#fff' }}>
                  {(['particulier', 'professionnel'] as const).map(t => (
                    <button key={t} type="button" onClick={() => {
                      setClientType(t)
                      // Le champ SIRET n'est visible qu'en professionnel : un SIRET resté
                      // caché ferait traiter le particulier en pro (sans rétractation).
                      if (t === 'particulier') setClientSiret('')
                    }} style={{
                      flex: 1, padding: '6px 12px', fontSize: 11, fontWeight: 600, cursor: 'pointer',
                      border: 'none', fontFamily: 'inherit', letterSpacing: '.2px', transition: 'all .15s',
                      background: clientType === t ? '#1a1a1a' : 'transparent',
                      color: clientType === t ? '#fff' : 'var(--tv-text-secondary, #888)',
                    }}>{t === 'particulier' ? tx('Particulier') : tx('Professionnel')}</button>
                  ))}
                </div>
              </div>
              {clientType === 'professionnel' && (
                <div className="dv-fg"><label>{tx('Raison sociale')}{' '}<span className="req">*</span></label><input type="text" placeholder={tx('Ex : SCI Le Mail, Syndic Foncia')} value={clientName} onChange={(e) => setClientName(e.target.value)} /></div>
              )}
            </div>
            {clientType === 'particulier' && (
              <div className="dv-row">
                <div className="dv-fg"><label>{tx('Prénom')}{' '}<span className="req">*</span></label><input type="text" placeholder={tx('Marie')} value={clientFirstName} onChange={(e) => setClientFirstName(e.target.value)} /></div>
                <div className="dv-fg"><label>{tx('Nom')}{' '}<span className="req">*</span></label><input type="text" placeholder={tx('Dubois')} value={clientLastName} onChange={(e) => setClientLastName(e.target.value)} /></div>
              </div>
            )}
            <div className="dv-row">
              <div className="dv-fg"><label>{tx('Email')}</label><input type="email" placeholder={tx('contact@email.fr')} value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} /></div>
              <div className="dv-fg"><label>{tx('Téléphone')}</label><input type="text" placeholder={tx('06 …')} value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} /></div>
            </div>
            {clientType === 'professionnel' && (
            <div className="dv-row">
              <div className="dv-fg"><label>{tx('SIRET')}</label><input type="text" placeholder={tx('123 456 789 00012')} value={clientSiret} onChange={(e) => setClientSiret(e.target.value)} /></div>
            </div>
            )}
            {/* Adresse client — champs détaillés (BTP). Compose clientAddress automatiquement pour le PDF V3 */}
            <div className="dv-row col1">
              <div className="dv-fg"><label>{tx('Numéro et rue')}{' '}<span className="req">*</span></label><input type="text" placeholder={tx('14 rue Colbert')} value={clientStreet} onChange={(e) => setClientStreet(e.target.value)} /></div>
            </div>
            <div className="dv-row">
              <div className="dv-fg"><label>{tx('Étage')}</label><input type="text" placeholder="3" value={clientFloor} onChange={(e) => setClientFloor(e.target.value)} /></div>
              <div className="dv-fg"><label>{tx('N° appartement')}</label><input type="text" placeholder="12" value={clientApartmentNumber} onChange={(e) => setClientApartmentNumber(e.target.value)} /></div>
            </div>
            <div className="dv-row">
              <div className="dv-fg"><label>{tx('Code postal')}{' '}<span className="req">*</span></label><input type="text" placeholder={tx('13001')} value={clientPostalCode} onChange={(e) => setClientPostalCode(e.target.value)} /></div>
              <div className="dv-fg"><label>{tx('Ville')}{' '}<span className="req">*</span></label><input type="text" placeholder={tx('Marseille')} value={clientCity} onChange={(e) => setClientCity(e.target.value)} /></div>
            </div>
            <div className="dv-row col1">
              <div className="dv-fg">
                <label>{tx('Pays')}</label>
                <select value={clientCountry} onChange={(e) => setClientCountry(e.target.value)}>
                  <option value="France">{tx('France')}</option>
                  <option value="Portugal">{tx('Portugal')}</option>
                  <option value="Belgique">{tx('Belgique')}</option>
                  <option value="Suisse">{tx('Suisse')}</option>
                  <option value="Luxembourg">{tx('Luxembourg')}</option>
                  <option value="Espagne">{tx('Espagne')}</option>
                  <option value="Autre">{tx('Autre')}</option>
                </select>
              </div>
            </div>
            <div className="dv-row col1">
              <div className="dv-fg">
                <label>{tx('Lieu d\'intervention')}</label>
                {selectedClientInterventionAddresses.length > 0 ? (
                  <>
                    <select
                      value={
                        selectedClientInterventionAddresses.some(a => a.address === interventionAddress)
                          ? interventionAddress
                          : (interventionAddress ? '__custom__' : '')
                      }
                      onChange={(e) => {
                        const v = e.target.value
                        if (v === '__custom__') setInterventionAddress('')
                        else setInterventionAddress(v)
                      }}
                      style={{ marginBottom: 6 }}
                    >
                      <option value="">{tx('-- Sélectionner un lieu enregistré --')}</option>
                      {selectedClientInterventionAddresses.map(addr => (
                        <option key={addr.id} value={addr.address}>
                          {addr.label}{addr.address ? ` — ${addr.address}` : ''}
                        </option>
                      ))}
                      <option value="__custom__">{tx('Saisir un autre lieu…')}</option>
                    </select>
                    {(interventionAddress === '' || !selectedClientInterventionAddresses.some(a => a.address === interventionAddress)) && (
                      <input
                        type="text"
                        placeholder={tx('Ex : Résidence Le Mail, 15 rue des Lilas, 13001 Marseille')}
                        value={interventionAddress}
                        onChange={(e) => setInterventionAddress(e.target.value)}
                      />
                    )}
                  </>
                ) : (
                  <input
                    type="text"
                    placeholder={tx('Ex : Résidence Le Mail, 15 rue des Lilas, 13001 Marseille')}
                    value={interventionAddress}
                    onChange={(e) => setInterventionAddress(e.target.value)}
                  />
                )}
              </div>
            </div>
            <div className="dv-row">
              <div className="dv-fg"><label>{tx('Bâtiment')}</label><input type="text" placeholder={tx('Ex : B')} value={interventionBatiment} onChange={(e) => setInterventionBatiment(e.target.value)} /></div>
              <div className="dv-fg"><label>{tx('Étage')}</label><input type="text" placeholder={tx('Ex : 6')} value={interventionEtage} onChange={(e) => setInterventionEtage(e.target.value)} /></div>
            </div>
            <div className="dv-row">
              <div className="dv-fg"><label>{tx('Espaces communs')}</label><input type="text" placeholder={tx('Ex : Hall, cage d\'escalier')} value={interventionEspacesCommuns} onChange={(e) => setInterventionEspacesCommuns(e.target.value)} /></div>
              <div className="dv-fg"><label>{tx('Extérieur')}</label><input type="text" placeholder={tx('Ex : Parking, jardin')} value={interventionExterieur} onChange={(e) => setInterventionExterieur(e.target.value)} /></div>
            </div>
            {clientType === 'professionnel' && docType === 'facture' && (
              <div className="dv-fg" style={{ marginTop: '.5rem' }}>
                <label>{tx('Ordre de service')}</label>
                <input type="text" placeholder={tx('N° ordre de service / bon de commande')} value={ordreDeService} onChange={(e) => setOrdreDeService(e.target.value)} />
              </div>
            )}
          </div>

          {/* 6. INFORMATIONS DOCUMENT */}
          <div className="dv-section">
            <div className="dv-section-t">{tx('INFORMATIONS DOCUMENT')}</div>
            {/* Sous-type facture (méthode pro 2026) — visible uniquement
                en mode facture. Quatre cas légalement distincts :
                standard / acompte / situation BTP / avoir (note de crédit). */}
            {docType === 'facture' && (
              <div className="dv-fg" style={{ marginBottom: '.85rem' }}>
                <label>{tx('Type de facture')}{' '}<span className="req">*</span></label>
                <div className="devbtp-choix" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8 }}>
                  {(['standard', 'acompte', 'situation', 'avoir'] as const).map((st) => {
                    const labels = {
                      standard: { title: 'Facture standard', hint: 'Émise après prestation (cas général, art. 289 CGI)' },
                      acompte: { title: 'Facture d’acompte', hint: 'Versement reçu avant prestation — TVA exigible à l’encaissement' },
                      situation: { title: 'Facture de situation', hint: 'BTP chantier long — facturation à l’avancement' },
                      avoir: { title: 'Avoir (note de crédit)', hint: 'Annulation totale ou partielle d’une facture — montants négatifs (art. 272 CGI)' },
                    }
                    const isActive = factureSubType === st
                    const isAvoir = st === 'avoir'
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleSelectSubType(st)}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 6,
                          border: `1.5px solid ${isActive ? (isAvoir ? 'var(--tv-red, #D32F2F)' : 'var(--tv-primary, var(--primary-yellow, #FFC107))') : 'var(--tv-border, #E0E0E0)'}`,
                          background: isActive ? (isAvoir ? 'var(--tv-red-bg, rgba(211, 47, 47, 0.06))' : 'var(--tv-primary-bg, rgba(255, 193, 7, 0.08))') : '#fff',
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontSize: 12,
                          fontWeight: isActive ? 700 : 500,
                          color: isActive ? '#111' : '#444',
                        }}
                      >
                        <div style={{ marginBottom: 3 }}>{tx(labels[st].title)}</div>
                        <div style={{ fontSize: 10, fontWeight: 400, color: 'var(--tv-text-secondary, #999)', lineHeight: 1.35 }}>{tx(labels[st].hint)}</div>
                      </button>
                    )
                  })}
                </div>
                {factureSubType === 'situation' && (
                  <div className="dv-row" style={{ marginTop: 10 }}>
                    <div className="dv-fg" style={{ marginBottom: 0 }}>
                      <label>{tx('N° de situation')}</label>
                      <input
                        type="number"
                        min={1}
                        value={situationNumber ?? ''}
                        onChange={(e) => setSituationNumber(e.target.value ? parseInt(e.target.value, 10) : undefined)}
                        placeholder={tx('Ex : 1, 2, 3…')}
                      />
                    </div>
                    <div className="dv-fg" style={{ marginBottom: 0 }}>
                      <label>{tx('Avancement (%)')}</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={situationAvancement ?? ''}
                        onChange={(e) => setSituationAvancement(e.target.value ? parseFloat(e.target.value) : undefined)}
                        placeholder={tx('Ex : 30')}
                      />
                    </div>
                  </div>
                )}
                {factureSubType === 'acompte' && (
                  <div className="dv-row" style={{ marginTop: 10 }}>
                    <div className="dv-fg" style={{ marginBottom: 0 }}>
                      <label>{tx('N° d\'acompte')}</label>
                      <input
                        type="number"
                        min={1}
                        value={acompteOrdre ?? ''}
                        onChange={(e) => setAcompteOrdre(e.target.value ? parseInt(e.target.value, 10) : undefined)}
                        placeholder={tx('Ex : 1, 2…')}
                      />
                    </div>
                    <div className="dv-fg" style={{ marginBottom: 0 }}>
                      <label>{tx('Sur (total)')}</label>
                      <input
                        type="number"
                        min={1}
                        value={acompteTotal ?? ''}
                        onChange={(e) => setAcompteTotal(e.target.value ? parseInt(e.target.value, 10) : undefined)}
                        placeholder={tx('Ex : 3')}
                      />
                    </div>
                    <div className="dv-fg" style={{ marginBottom: 0 }}>
                      <label>{tx('Pourcentage')}</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        step="0.01"
                        value={acomptePourcentage ?? ''}
                        onChange={(e) => {
                          const v = e.target.value ? parseFloat(e.target.value) : undefined
                          setAcomptePourcentage(v)
                          // Si les lignes ont été mises à l'échelle dans cette session
                          // (transition → acompte), on re-applique depuis les lignes
                          // pleines mémorisées. Sinon le % reste une métadonnée (doc
                          // déjà ouvert en acompte avec lignes déjà à la bonne échelle).
                          if (acompteScaledRef.current && v != null) applyAcompteScale(v)
                        }}
                        placeholder={tx('Ex : 30')}
                      />
                    </div>
                  </div>
                )}
                {factureSubType === 'avoir' && (
                  <>
                    <div className="dv-row" style={{ marginTop: 10 }}>
                      <div className="dv-fg" style={{ marginBottom: 0 }}>
                        <label>{tx('Facture annulée (référence)')}{' '}<span className="req">*</span></label>
                        <input
                          type="text"
                          value={parentInvoiceNumber}
                          onChange={(e) => setParentInvoiceNumber(e.target.value)}
                          placeholder={tx('Ex : FACT-2026-013')}
                        />
                      </div>
                    </div>
                    <div className="dv-fg" style={{ marginTop: 10, marginBottom: 0 }}>
                      <label>{tx('Motif d\'annulation')}{' '}<span className="req">*</span> <span style={{ color: 'var(--tv-text-mid, #999)', fontWeight: 'normal', fontSize: '11px' }}>{tx('(5–500 chars, preuve fiscale L123-22)')}</span></label>
                      <textarea
                        rows={2}
                        value={avoirMotif}
                        onChange={(e) => setAvoirMotif(e.target.value)}
                        placeholder={tx('Ex : erreur de facturation client, retour matériel, sortie comptable annulée…')}
                        style={{ width: '100%', resize: 'vertical', padding: 8, border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 4, fontSize: 13, fontFamily: 'inherit' }}
                      />
                    </div>
                    <div className="devbtp-alerte" style={{ marginTop: 8, padding: '8px 10px', background: 'var(--tv-red-bg, rgba(211, 47, 47, 0.05))', borderRadius: 4, fontSize: 11, color: 'var(--tv-red, #7A1F1F)', lineHeight: 1.4 }}>
                      {locale === 'pt' ? (
                        <><strong>Modo NOTA DE CRÉDITO:</strong> os preços unitários negativos são permitidos. O total final será negativo (crédito a favor do cliente). O documento indica a fatura de origem: {parentInvoiceNumber || 'FT-...'}.</>
                      ) : (
                        <><strong>Mode AVOIR :</strong> les prix unitaires négatifs sont autorisés. Le total final sera négatif (créance en faveur du client). Référence légale : art. 272 CGI + BOI-TVA-DECLA-30-20-20-30 §70 (rectification TVA collectée par l&apos;émetteur / déductible par le preneur). Le PDF affichera la mention « AVOIR sur facture {parentInvoiceNumber || 'FACT-...'} ».</>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            <div className="dv-row">
              <div className="dv-fg"><label>{tx('Date d\'émission')}{' '}<span className="req">*</span></label><input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} /></div>
              <div className="dv-fg"><label>{tx('Validité (jours)')}{' '}<span className="req">*</span></label><input type="number" value={docValidity} min={1} onChange={(e) => setDocValidity(parseInt(e.target.value) || 30)} /></div>
            </div>
            <div className="dv-fg" style={{ marginBottom: '.85rem' }}>
              <label>{tx('Délai d\'exécution')}{' '}<span className="req">*</span></label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input type="number" placeholder={tx('Nb')} style={{ width: 80 }} value={executionDelayDays || ''} onChange={(e) => setExecutionDelayDays(parseInt(e.target.value) || 0)} />
                <select style={{ flex: 1 }} value={executionDelayType} onChange={(e) => setExecutionDelayType(e.target.value)}>
                  <option value="ouvres">{tx('jours ouvrés')}</option>
                  <option value="calendaires">{tx('jours calendaires')}</option>
                  <option value="semaines">{tx('semaines')}</option>
                  <option value="mois">{tx('mois')}</option>
                </select>
              </div>
            </div>
            <div className="dv-fg" style={{ marginBottom: '.85rem' }}>
              {/* Sur un devis, cette date est le début du chantier (01/12/2026) : le PDF l'imprime à côté du délai et
                  Obras la reprend comme date de début de l'obra importée. Sur une facture : date de la prestation. */}
              <label htmlFor="dv-date-prestation">{docType === 'devis' ? tx('Début du chantier') : tx('Date de prestation')}{' '}<span style={{ color: 'var(--tv-text-mid, #999)', fontWeight: 'normal', fontSize: '11px' }}>{tx('(optionnel — si vide : « À convenir » sur le PDF)')}</span></label>
              <input id="dv-date-prestation" type="date" value={prestationDate} onChange={(e) => setPrestationDate(e.target.value)} />
            </div>
            <div className="dv-info-strip">
              <div className="ico">⚖️</div>
              <div className="txt">
                <div className="ttl">{tx('Droit de rétractation 14 jours inclus')}</div>
                <div className="sub">{tx('Contrat hors établissement (domicile du client, chantier, démarchage, à distance) — Mention obligatoire art. L. 221-18 C. conso.')}</div>
              </div>
            </div>
          </div>

          {/* 7. MAIN D'ŒUVRE — table principale, nom éditable, non supprimable */}
          <div className="dv-section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.85rem' }}>
              <input
                type="text"
                className="devbtp-titre-table"
                value={linesName}
                onChange={(e) => setLinesName(e.target.value.toUpperCase())}
                title={tx('Cliquez pour renommer cette section')}
                style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', color: '#1a1a1a', letterSpacing: '.2px', background: 'transparent', border: '1px dashed transparent', borderRadius: 4, padding: '4px 6px', flex: 1, fontFamily: 'inherit' }}
                onFocus={(e) => { e.currentTarget.style.borderColor = '#E0E0E0' }}
                onBlur={(e) => { e.currentTarget.style.borderColor = 'transparent' }}
              />
            </div>
            <table className="dv-presta-table">
              <colgroup>{largeursColonnes(remiseDisponible, '4%').map(({ cle, largeur }) => <col key={cle} style={{ width: largeur }} />)}</colgroup>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>{tx('DÉSIGNATION')}</th>
                  <th style={{ textAlign: 'center' }}>{tx('QTÉ')}</th>
                  <th style={{ textAlign: 'center' }}>{tx('UNITÉ')}</th>
                  <th style={{ textAlign: 'center' }}>{tx('PRIX HT')}</th>
                  {remiseDisponible && <th style={{ textAlign: 'center' }} title={tx('Remise sur la ligne, en % ou en €')}>{tx('REMISE')}</th>}
                  <th style={{ textAlign: 'center' }}>{tx('TVA %')}</th>
                  <th style={{ textAlign: 'right' }}>{tx('TOTAL HT')}</th>
                  <th style={{ textAlign: 'right' }}>{tx('TOTAL TTC')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const lineHT = montantNetLigne(l.qty || 0, l.priceHT || 0, l.remise)
                  const lineTTC = autoliquidationBTP ? lineHT : lineHT * (1 + (l.tvaRate || 0) / 100)
                  return (
                    <tr key={l.id}>
                      <td>
                        {/* Titre motif */}
                        <div style={{ position: 'relative' }}>
                          <input type="text" placeholder={tx('Saisissez ou sélectionnez une prestation…')} value={l.description || ''}
                            maxLength={200}
                            onChange={(e) => updateLine(l.id, { description: e.target.value })}
                            style={{ paddingRight: 28 }} />
                          <button type="button" tabIndex={-1}
                            onClick={(e) => { e.stopPropagation(); setOpenPrestaDrop(openPrestaDrop === l.id ? null : l.id) }}
                            style={{ position: 'absolute', right: 1, top: 1, bottom: 1, width: 26, background: 'none', border: 'none', borderLeft: '1px solid #E8E8E8', cursor: 'pointer', color: 'var(--tv-text-mid, #999)', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            ▾
                          </button>
                          {openPrestaDrop === l.id && (
                            <div className="liste-suggestions" style={{ position: 'absolute', top: '100%', left: 0, right: 0, maxHeight: 220, overflowY: 'auto', background: '#fff', border: '1px solid #E8E8E8', borderRadius: 5, zIndex: 50, boxShadow: '0 4px 12px rgba(0,0,0,0.08)', marginTop: 2 }}>
                              {allServices.map((s) => (
                                <div key={s.id}
                                  onClick={() => { selectMotif(l.id, s.id); setOpenPrestaDrop(null) }}
                                  onMouseDown={(e) => e.preventDefault()}
                                  style={{ padding: '7px 10px', cursor: 'pointer', fontSize: 11, borderBottom: '1px solid #f5f5f5', transition: 'background .1s' }}
                                  onMouseEnter={(e) => (e.currentTarget.style.background = '#f7f7f5')}
                                  onMouseLeave={(e) => (e.currentTarget.style.background = '#fff')}>
                                  {nomEtPrixCatalogue(s)}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        {/* Description libre */}
                        {(l.description || '').trim() && (
                          <input type="text" placeholder={tx('Description de la prestation…')} value={l.lineDetail || ''}
                            maxLength={500}
                            onChange={(e) => updateLine(l.id, { lineDetail: e.target.value })}
                            className="devbtp-detail" style={{ width: '100%', marginTop: 4, border: '1px dashed var(--tv-border, #E0E0E0)', borderRadius: 4, padding: '4px 8px', fontSize: 11, color: '#555', background: '#fafaf8' }} />
                        )}
                        {/* Étapes — bloc toujours visible dès qu'une description existe (motif custom
                            ou prédéfini). Label "Étapes" + bouton "+ étape" affichés en permanence, comme
                            sur les custom tables, pour permettre d'ajouter la 1re étape sur un motif custom. */}
                        {(l.description || '').trim() && (
                          <div className="devbtp-etapes" style={{ marginTop: 8, fontSize: 12 }}>
                            <div className="libelle-champ" style={{ fontSize: 10, fontWeight: 700, color: '#888', letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 6 }}>{tx('Étapes')}</div>
                            {(l.etapes || []).map((et, ei) => (
                              <div key={et.id} style={{ display: 'flex', alignItems: 'stretch', gap: 7, marginBottom: 6 }}>
                                {/* Rectangle blanc : numéro + désignation (largeur totale, cohérent avec le motif du haut) */}
                                <div style={{ flex: 1, display: 'flex', alignItems: 'center', background: '#fff', border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 4, padding: '0 11px', minHeight: 34 }}>
                                  <span style={{ color: 'var(--tv-text-mid, #999)', fontSize: 12, fontWeight: 600, marginRight: 9, minWidth: 16 }}>{ei + 1}.</span>
                                  <input type="text" value={et.designation}
                                    maxLength={200}
                                    placeholder={tx('Ex : Diagnostic visuel')}
                                    style={{ flex: 1, fontSize: 12.5, color: '#1a1a1a', background: 'transparent', border: 'none', outline: 'none', padding: '9px 0', width: '100%', fontFamily: 'inherit' }}
                                    onChange={(e) => {
                                      const newEtapes = [...(l.etapes || [])]
                                      newEtapes[ei] = { ...newEtapes[ei], designation: e.target.value }
                                      updateLine(l.id, { etapes: newEtapes })
                                    }} />
                                </div>
                                <button type="button" aria-label={tx('Supprimer étape')}
                                  style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: 'var(--tv-text-secondary, #c00)', padding: '0 4px' }}
                                  onClick={() => updateLine(l.id, { etapes: (l.etapes || []).filter((_, j) => j !== ei) })}>✕</button>
                              </div>
                            ))}
                            {(l.etapes?.length || 0) < 15 ? (
                              <button type="button"
                                style={{ fontSize: 11, color: 'var(--tv-text-secondary, #666)', cursor: 'pointer', marginTop: 2, background: 'none', border: 'none', padding: 0, fontFamily: 'inherit', textDecoration: 'underline' }}
                                onClick={() => updateLine(l.id, { etapes: [...(l.etapes || []), { id: `etape_${Date.now()}`, ordre: (l.etapes?.length || 0) + 1, designation: '' }] })}>
                                {tx('+ étape')}
                              </button>
                            ) : (
                              <div style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', marginTop: 2, fontStyle: 'italic' }}>
                                {tx('Maximum 15 étapes par prestation')}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td><DecimalInput value={l.qty || 0} onChangeNumber={(n) => updateLine(l.id, { qty: n })} format={fmtQty} parse={parseDecimalInput} placeholder="0" /></td>
                      <td>
                        <select value={l.unit} onChange={(e) => updateLine(l.id, { unit: e.target.value })}>
                          {UNITES_TABLEAU.map((u) => <option key={u.value} value={u.value}>{tx(u.label)}</option>)}
                        </select>
                      </td>
                      <td><DecimalInput value={l.priceHT || 0} onChangeNumber={(n) => updateLine(l.id, { priceHT: n })} format={fmtN4} parse={priceHtParser} placeholder="0,00" title={tx('Prix unitaire HT — virgule ou point acceptés, jusqu\'à 4 décimales')} /></td>
                      {remiseDisponible && <td><ChampRemiseLigne remise={l.remise} base={montantNetLigne(l.qty || 0, l.priceHT || 0)} onChange={(r) => updateLine(l.id, { remise: r })} /></td>}
                      <td>
                        <select value={autoliquidationBTP ? 0 : l.tvaRate} onChange={(e) => updateLine(l.id, { tvaRate: parseFloat(e.target.value) })} disabled={!tvaEnabled || autoliquidationBTP} title={autoliquidationBTP ? tx('TVA verrouillée à 0 % en autoliquidation BTP (art. 283, 2 nonies CGI)') : undefined}>
                          {tauxTvaSelecteur(paysTva, autoliquidationBTP ? 0 : l.tvaRate).map((r) => <option key={r} value={r}>{r}%</option>)}
                        </select>
                      </td>
                      {lireRemise(l.remise) ? cellulesTotauxRemises(lineHT, lineTTC) : (<>
                      <td style={{ textAlign: 'right' }}><DecimalInput
                        value={lineHT}
                        onChangeNumber={(v) => { const q = l.qty || 1; updateLine(l.id, { priceHT: v / q }) }}
                        format={fmtN} parse={parseDecimalInput}
                        placeholder="0,00"
                        style={{ textAlign: 'right', maxWidth: 108, marginLeft: 'auto', display: 'block' }} /></td>
                      <td style={{ textAlign: 'right' }}><DecimalInput
                        value={lineTTC}
                        onChangeNumber={(v) => { const ht = autoliquidationBTP ? v : v / (1 + (l.tvaRate || 0) / 100); const q = l.qty || 1; updateLine(l.id, { priceHT: ht / q }) }}
                        format={fmtN} parse={parseDecimalInput}
                        placeholder="0,00"
                        style={{ textAlign: 'right', maxWidth: 108, marginLeft: 'auto', display: 'block' }} /></td>
                      </>)}
                      <td><button className="dv-presta-del" type="button" aria-label={tx('Supprimer la ligne')} onClick={() => removeLine(l.id)}>✕</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '.5rem' }}>
              <button className="dv-add-line" type="button" onClick={addLine}>{tx('+ Ajouter une ligne')}</button>
            </div>
          </div>

          {/* 7b. MATÉRIAUX — supprimable (masquage doux) */}
          {materialLinesEnabled && (
          <div className="dv-section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.85rem', gap: 8 }}>
              <input
                type="text"
                className="devbtp-titre-table"
                value={materialLinesName}
                onChange={(e) => setMaterialLinesName(e.target.value.toUpperCase())}
                title={tx('Cliquez pour renommer cette section')}
                style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', color: '#1a1a1a', letterSpacing: '.2px', background: 'transparent', border: '1px dashed transparent', borderRadius: 4, padding: '4px 6px', flex: 1, fontFamily: 'inherit' }}
                onFocus={(e) => { e.currentTarget.style.borderColor = '#E0E0E0' }}
                onBlur={(e) => { e.currentTarget.style.borderColor = 'transparent' }}
              />
              <button
                type="button"
                onClick={() => setMaterialLinesEnabled(false)}
                title={tx('Masquer cette section (réactivable depuis + Ajouter une table)')}
                style={{ padding: '4px 10px', fontSize: 11, fontWeight: 600, color: '#888', background: '#fff', border: '1px solid #E0E0E0', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit' }}
              >{tx('🗑 Supprimer')}</button>
            </div>
            <table className="dv-presta-table">
              <colgroup>{largeursColonnes(remiseDisponible, '4%').map(({ cle, largeur }) => <col key={cle} style={{ width: largeur }} />)}</colgroup>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>{tx('DÉSIGNATION')}</th>
                  <th style={{ textAlign: 'center' }}>{tx('QTÉ')}</th>
                  <th style={{ textAlign: 'center' }}>{tx('UNITÉ')}</th>
                  <th style={{ textAlign: 'center' }}>{tx('PRIX HT')}</th>
                  {remiseDisponible && <th style={{ textAlign: 'center' }} title={tx('Remise sur la ligne, en % ou en €')}>{tx('REMISE')}</th>}
                  <th style={{ textAlign: 'center' }}>{tx('TVA %')}</th>
                  <th style={{ textAlign: 'right' }}>{tx('TOTAL HT')}</th>
                  <th style={{ textAlign: 'right' }}>{tx('TOTAL TTC')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {materialLines.map((l) => {
                  const lineHT = montantNetLigne(l.qty || 0, l.priceHT || 0, l.remise)
                  const lineTTC = autoliquidationBTP ? lineHT : lineHT * (1 + (l.tvaRate || 0) / 100)
                  return (
                    <tr key={l.id}>
                      <td>
                        <div style={{ position: 'relative' }}>
                          <input type="text" placeholder={tx('Saisissez ou sélectionnez un matériau…')} value={l.description || ''}
                            maxLength={200}
                            onChange={(e) => updateMaterialLine(l.id, { description: e.target.value })}
                            style={{ paddingRight: 28 }} />
                          <button type="button" tabIndex={-1}
                            onClick={(e) => { e.stopPropagation(); setOpenPrestaDrop(openPrestaDrop === -l.id ? null : -l.id) }}
                            style={{ position: 'absolute', right: 1, top: 1, bottom: 1, width: 26, background: 'none', border: 'none', borderLeft: '1px solid #E8E8E8', cursor: 'pointer', color: 'var(--tv-text-mid, #999)', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            ▾
                          </button>
                          {openPrestaDrop === -l.id && (
                            <div className="liste-suggestions" style={{ position: 'absolute', top: '100%', left: 0, right: 0, maxHeight: 220, overflowY: 'auto', background: '#fff', border: '1px solid #E8E8E8', borderRadius: 5, zIndex: 50, boxShadow: '0 4px 12px rgba(0,0,0,0.08)', marginTop: 2 }}>
                              {allMaterials.length > 0 ? allMaterials.map((s) => (
                                <div key={s.id}
                                  onClick={() => { updateMaterialLine(l.id, { description: s.name, priceHT: s.price_ht || 0 }); setOpenPrestaDrop(null) }}
                                  onMouseDown={(e) => e.preventDefault()}
                                  style={{ padding: '7px 10px', cursor: 'pointer', fontSize: 11, borderBottom: '1px solid #f5f5f5', transition: 'background .1s' }}
                                  onMouseEnter={(e) => (e.currentTarget.style.background = '#f7f7f5')}
                                  onMouseLeave={(e) => (e.currentTarget.style.background = '#fff')}>
                                  {nomEtPrixCatalogue(s)}
                                </div>
                              )) : (
                                <div style={{ padding: '10px', fontSize: 11, color: 'var(--tv-text-mid, #999)', textAlign: 'center' }}>{tx('Aucun matériau dans le catalogue')}</div>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                      <td><DecimalInput value={l.qty || 0} onChangeNumber={(n) => updateMaterialLine(l.id, { qty: n })} format={fmtQty} parse={parseDecimalInput} placeholder="0" /></td>
                      <td>
                        <select value={l.unit} onChange={(e) => updateMaterialLine(l.id, { unit: e.target.value })}>
                          {UNITES_TABLEAU.map((u) => <option key={u.value} value={u.value}>{tx(u.label)}</option>)}
                        </select>
                      </td>
                      <td><DecimalInput value={l.priceHT || 0} onChangeNumber={(n) => updateMaterialLine(l.id, { priceHT: n })} format={fmtN4} parse={priceHtParser} placeholder="0,00" title={tx('Prix unitaire HT — virgule ou point acceptés, jusqu\'à 4 décimales')} /></td>
                      {remiseDisponible && <td><ChampRemiseLigne remise={l.remise} base={montantNetLigne(l.qty || 0, l.priceHT || 0)} onChange={(r) => updateMaterialLine(l.id, { remise: r })} /></td>}
                      <td>
                        <select value={autoliquidationBTP ? 0 : l.tvaRate} onChange={(e) => updateMaterialLine(l.id, { tvaRate: parseFloat(e.target.value) })} disabled={!tvaEnabled || autoliquidationBTP} title={autoliquidationBTP ? tx('TVA verrouillée à 0 % en autoliquidation BTP (art. 283, 2 nonies CGI)') : undefined}>
                          {tauxTvaSelecteur(paysTva, autoliquidationBTP ? 0 : l.tvaRate).map((r) => <option key={r} value={r}>{r}%</option>)}
                        </select>
                      </td>
                      {lireRemise(l.remise) ? cellulesTotauxRemises(lineHT, lineTTC) : (<>
                      <td style={{ textAlign: 'right' }}><DecimalInput
                        value={lineHT}
                        onChangeNumber={(v) => { const q = l.qty || 1; updateMaterialLine(l.id, { priceHT: v / q }) }}
                        format={fmtN} parse={parseDecimalInput}
                        placeholder="0,00"
                        style={{ textAlign: 'right', maxWidth: 108, marginLeft: 'auto', display: 'block' }} /></td>
                      <td style={{ textAlign: 'right' }}><DecimalInput
                        value={lineTTC}
                        onChangeNumber={(v) => { const ht = autoliquidationBTP ? v : v / (1 + (l.tvaRate || 0) / 100); const q = l.qty || 1; updateMaterialLine(l.id, { priceHT: ht / q }) }}
                        format={fmtN} parse={parseDecimalInput}
                        placeholder="0,00"
                        style={{ textAlign: 'right', maxWidth: 108, marginLeft: 'auto', display: 'block' }} /></td>
                      </>)}
                      <td><button className="dv-presta-del" type="button" aria-label={tx('Supprimer la ligne')} onClick={() => removeMaterialLine(l.id)}>✕</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '.5rem' }}>
              <button className="dv-add-line" type="button" onClick={addMaterialLine}>{tx('+ Ajouter un matériau')}</button>
              <label className="dv-scanner-btn" style={{ cursor: supplierScanning ? 'wait' : 'pointer', opacity: supplierScanning ? 0.6 : 1 }}>
                <input
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  style={{ display: 'none' }}
                  ref={supplierFileRef}
                  disabled={supplierScanning}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleSupplierImport(f)
                    e.target.value = ''
                  }}
                />
                {supplierScanning ? tx('⏳ Analyse en cours…') : tx('📄 Importer devis fournisseur')}
              </label>
            </div>
          </div>
          )}

          {/* 7c. FRAIS ANNEXES — supprimable (masquage doux) */}
          {fraisLinesEnabled && (
          <div className="dv-section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.85rem', gap: 8 }}>
              <input
                type="text"
                className="devbtp-titre-table"
                value={fraisLinesName}
                onChange={(e) => setFraisLinesName(e.target.value.toUpperCase())}
                title={tx('Cliquez pour renommer cette section')}
                style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', color: '#1a1a1a', letterSpacing: '.2px', background: 'transparent', border: '1px dashed transparent', borderRadius: 4, padding: '4px 6px', flex: 1, fontFamily: 'inherit' }}
                onFocus={(e) => { e.currentTarget.style.borderColor = '#E0E0E0' }}
                onBlur={(e) => { e.currentTarget.style.borderColor = 'transparent' }}
              />
              <button
                type="button"
                onClick={() => setFraisLinesEnabled(false)}
                title={tx('Masquer cette section (réactivable depuis + Ajouter une table)')}
                style={{ padding: '4px 10px', fontSize: 11, fontWeight: 600, color: '#888', background: '#fff', border: '1px solid #E0E0E0', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit' }}
              >{tx('🗑 Supprimer')}</button>
            </div>
            <table className="dv-presta-table">
              <colgroup>{largeursColonnes(remiseDisponible, '4%').map(({ cle, largeur }) => <col key={cle} style={{ width: largeur }} />)}</colgroup>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>{tx('DÉSIGNATION')}</th>
                  <th style={{ textAlign: 'center' }}>{tx('QTÉ')}</th>
                  <th style={{ textAlign: 'center' }}>{tx('UNITÉ')}</th>
                  <th style={{ textAlign: 'center' }}>{tx('PRIX HT')}</th>
                  {remiseDisponible && <th style={{ textAlign: 'center' }} title={tx('Remise sur la ligne, en % ou en €')}>{tx('REMISE')}</th>}
                  <th style={{ textAlign: 'center' }}>{tx('TVA %')}</th>
                  <th style={{ textAlign: 'right' }}>{tx('TOTAL HT')}</th>
                  <th style={{ textAlign: 'right' }}>{tx('TOTAL TTC')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {fraisLines.map((l) => {
                  const lineHT = montantNetLigne(l.qty || 0, l.priceHT || 0, l.remise)
                  const lineTTC = autoliquidationBTP ? lineHT : lineHT * (1 + (l.tvaRate || 0) / 100)
                  return (
                    <tr key={l.id}>
                      <td>
                        <input type="text" placeholder={tx('Ex : Frais de déplacement, location nacelle...')} value={l.description || ''}
                          maxLength={200}
                          onChange={(e) => updateFraisLine(l.id, { description: e.target.value })} />
                      </td>
                      <td><DecimalInput value={l.qty || 0} onChangeNumber={(n) => updateFraisLine(l.id, { qty: n })} format={fmtQty} parse={parseDecimalInput} placeholder="0" /></td>
                      <td>
                        <select value={l.unit} onChange={(e) => updateFraisLine(l.id, { unit: e.target.value })}>
                          {UNITES_TABLEAU.map((u) => <option key={u.value} value={u.value}>{tx(u.label)}</option>)}
                        </select>
                      </td>
                      <td><DecimalInput value={l.priceHT || 0} onChangeNumber={(n) => updateFraisLine(l.id, { priceHT: n })} format={fmtN4} parse={priceHtParser} placeholder="0,00" title={tx('Prix unitaire HT — virgule ou point acceptés, jusqu\'à 4 décimales')} /></td>
                      {remiseDisponible && <td><ChampRemiseLigne remise={l.remise} base={montantNetLigne(l.qty || 0, l.priceHT || 0)} onChange={(r) => updateFraisLine(l.id, { remise: r })} /></td>}
                      <td>
                        <select value={autoliquidationBTP ? 0 : l.tvaRate} onChange={(e) => updateFraisLine(l.id, { tvaRate: parseFloat(e.target.value) })} disabled={!tvaEnabled || autoliquidationBTP} title={autoliquidationBTP ? tx('TVA verrouillée à 0 % en autoliquidation BTP (art. 283, 2 nonies CGI)') : undefined}>
                          {tauxTvaSelecteur(paysTva, autoliquidationBTP ? 0 : l.tvaRate).map((r) => <option key={r} value={r}>{r}%</option>)}
                        </select>
                      </td>
                      {lireRemise(l.remise) ? cellulesTotauxRemises(lineHT, lineTTC) : (<>
                      <td style={{ textAlign: 'right' }}><DecimalInput
                        value={lineHT}
                        onChangeNumber={(v) => { const q = l.qty || 1; updateFraisLine(l.id, { priceHT: v / q }) }}
                        format={fmtN} parse={parseDecimalInput}
                        placeholder="0,00"
                        style={{ textAlign: 'right', maxWidth: 108, marginLeft: 'auto', display: 'block' }} /></td>
                      <td style={{ textAlign: 'right' }}><DecimalInput
                        value={lineTTC}
                        onChangeNumber={(v) => { const ht = autoliquidationBTP ? v : v / (1 + (l.tvaRate || 0) / 100); const q = l.qty || 1; updateFraisLine(l.id, { priceHT: ht / q }) }}
                        format={fmtN} parse={parseDecimalInput}
                        placeholder="0,00"
                        style={{ textAlign: 'right', maxWidth: 108, marginLeft: 'auto', display: 'block' }} /></td>
                      </>)}
                      <td><button className="dv-presta-del" type="button" aria-label={tx('Supprimer la ligne')} onClick={() => removeFraisLine(l.id)}>✕</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '.5rem' }}>
              <button className="dv-add-line" type="button" onClick={addFraisLine}>{tx('+ Ajouter un frais')}</button>
            </div>
          </div>
          )}

          {/* 7d. TABLES CUSTOM (corps d'état, sous-traitants, etc.) */}
          {customTables.map((tbl) => (
            <div key={tbl.id} className="dv-section">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.85rem', gap: 8 }}>
                <input
                  type="text"
                  className="devbtp-titre-table"
                  value={tbl.name}
                  onChange={(e) => updateCustomTableName(tbl.id, e.target.value.toUpperCase())}
                  title={tx('Cliquez pour renommer cette section')}
                  style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', color: '#1a1a1a', letterSpacing: '.2px', background: 'transparent', border: '1px dashed transparent', borderRadius: 4, padding: '4px 6px', flex: 1, fontFamily: 'inherit' }}
                  onFocus={(e) => { e.currentTarget.style.borderColor = '#E0E0E0' }}
                  onBlur={(e) => { e.currentTarget.style.borderColor = 'transparent' }}
                />
                <button
                  type="button"
                  onClick={() => removeCustomTable(tbl.id)}
                  title={tx('Supprimer définitivement cette table')}
                  style={{ padding: '4px 10px', fontSize: 11, fontWeight: 600, color: '#888', background: '#fff', border: '1px solid #E0E0E0', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit' }}
                >{tx('🗑 Supprimer')}</button>
              </div>
              <table className="dv-presta-table">
                <colgroup>{largeursColonnes(remiseDisponible, '6%').map(({ cle, largeur }) => <col key={cle} style={{ width: largeur }} />)}</colgroup>
                <thead>
                  <tr>
                    <th>{tx('Désignation')}</th>
                    <th>{tx('Qté')}</th>
                    <th>{tx('Unité')}</th>
                    <th>{tx('Prix U. HT')}</th>
                    {remiseDisponible && <th title={tx('Remise sur la ligne, en % ou en €')}>{tx('Remise')}</th>}
                    <th>{tx('TVA %')}</th>
                    <th>{tx('Total HT')}</th>
                    <th>{tx('Total TTC')}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {(tbl.lines || []).map((l) => {
                    const lineHT = montantNetLigne(l.qty || 0, l.priceHT || 0, l.remise)
                    const lineTTC = autoliquidationBTP ? lineHT : lineHT * (1 + (l.tvaRate || 0) / 100)
                    return (
                      <tr key={l.id}>
                        <td>
                          <input type="text" placeholder={tx('Désignation…')} value={l.description || ''}
                            maxLength={200}
                            onChange={(e) => updateCustomLine(tbl.id, l.id, { description: e.target.value })} />
                          {/* Description libre (lineDetail) — affichée dès qu'une désignation existe, comme dans la table Services par défaut */}
                          {(l.description || '').trim() && (
                            <input type="text" placeholder={tx('Description de la prestation…')} value={l.lineDetail || ''}
                              maxLength={500}
                              onChange={(e) => updateCustomLine(tbl.id, l.id, { lineDetail: e.target.value })}
                              className="devbtp-detail" style={{ width: '100%', marginTop: 4, border: '1px dashed var(--tv-border, #E0E0E0)', borderRadius: 4, padding: '4px 8px', fontSize: 11, color: '#555', background: '#fafaf8' }} />
                          )}
                          {/* Étapes optionnelles — bloc toujours visible dès qu'une description existe.
                              Cohérent avec le pattern de la table Services. */}
                          {(l.description || '').trim() && (
                            <div className="devbtp-etapes" style={{ marginTop: 8, fontSize: 12 }}>
                              <div className="libelle-champ" style={{ fontSize: 10, fontWeight: 700, color: '#888', letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 6 }}>{tx('Étapes')}</div>
                              {(l.etapes || []).map((et, ei) => (
                                <div key={et.id} style={{ display: 'flex', alignItems: 'stretch', gap: 7, marginBottom: 6 }}>
                                  <div style={{ flex: 1, display: 'flex', alignItems: 'center', background: '#fff', border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 4, padding: '0 11px', minHeight: 34 }}>
                                    <span style={{ color: 'var(--tv-text-mid, #999)', fontSize: 12, fontWeight: 600, marginRight: 9, minWidth: 16 }}>{ei + 1}.</span>
                                    <input type="text" value={et.designation}
                                      maxLength={200}
                                      placeholder={tx('Ex : Pose des rails et montants')}
                                      style={{ flex: 1, fontSize: 12.5, color: '#1a1a1a', background: 'transparent', border: 'none', outline: 'none', padding: '9px 0', width: '100%', fontFamily: 'inherit' }}
                                      onChange={(e) => {
                                        const newEtapes = [...(l.etapes || [])]
                                        newEtapes[ei] = { ...newEtapes[ei], designation: e.target.value }
                                        updateCustomLine(tbl.id, l.id, { etapes: newEtapes })
                                      }} />
                                  </div>
                                  <button type="button" aria-label={tx('Supprimer étape')}
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: 'var(--tv-text-secondary, #c00)', padding: '0 4px' }}
                                    onClick={() => updateCustomLine(tbl.id, l.id, { etapes: (l.etapes || []).filter((_, j) => j !== ei) })}>✕</button>
                                </div>
                              ))}
                              {(l.etapes?.length || 0) < 15 ? (
                                <button type="button"
                                  style={{ fontSize: 11, color: 'var(--tv-text-secondary, #666)', cursor: 'pointer', marginTop: 2, background: 'none', border: 'none', padding: 0, fontFamily: 'inherit', textDecoration: 'underline' }}
                                  onClick={() => updateCustomLine(tbl.id, l.id, { etapes: [...(l.etapes || []), { id: `etape_${Date.now()}`, ordre: (l.etapes?.length || 0) + 1, designation: '' }] })}>
                                  {tx('+ étape')}
                                </button>
                              ) : (
                                <div style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', marginTop: 2, fontStyle: 'italic' }}>
                                  {tx('Maximum 15 étapes par prestation')}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td><DecimalInput value={l.qty || 0} onChangeNumber={(n) => updateCustomLine(tbl.id, l.id, { qty: n })} format={fmtQty} parse={parseDecimalInput} placeholder="0" /></td>
                        <td>
                          <select value={l.unit} onChange={(e) => updateCustomLine(tbl.id, l.id, { unit: e.target.value })}>
                            {UNITES_TABLEAU.map((u) => <option key={u.value} value={u.value}>{tx(u.label)}</option>)}
                          </select>
                        </td>
                        <td><DecimalInput value={l.priceHT || 0} onChangeNumber={(n) => updateCustomLine(tbl.id, l.id, { priceHT: n })} format={fmtN4} parse={tbl.id === ID_TABLE_ACOMPTES_DEDUITS ? priceHtParserDeduction : priceHtParser} placeholder="0,00" title={tx('Prix unitaire HT — virgule ou point acceptés, jusqu\'à 4 décimales')} /></td>
                        {/* Pas de remise sur une déduction d'acompte (hors de la base de la remise). */}
                        {remiseDisponible && <td>{tbl.id === ID_TABLE_ACOMPTES_DEDUITS ? null : <ChampRemiseLigne remise={l.remise} base={montantNetLigne(l.qty || 0, l.priceHT || 0)} onChange={(r) => updateCustomLine(tbl.id, l.id, { remise: r })} />}</td>}
                        <td>
                          <select value={autoliquidationBTP ? 0 : l.tvaRate} onChange={(e) => updateCustomLine(tbl.id, l.id, { tvaRate: parseFloat(e.target.value) })} disabled={!tvaEnabled || autoliquidationBTP} title={autoliquidationBTP ? tx('TVA verrouillée à 0 % en autoliquidation BTP (art. 283, 2 nonies CGI)') : undefined}>
                            {tauxTvaSelecteur(paysTva, autoliquidationBTP ? 0 : l.tvaRate).map((r) => <option key={r} value={r}>{r}%</option>)}
                          </select>
                        </td>
                        <td style={{ textAlign: 'right' }}>{lineHT ? lineHT.toFixed(2) : '0,00'} €</td>
                        <td style={{ textAlign: 'right' }}>{lineTTC ? lineTTC.toFixed(2) : '0,00'} €</td>
                        <td><button className="dv-presta-del" type="button" aria-label={tx('Supprimer la ligne')} onClick={() => removeCustomLine(tbl.id, l.id)}>✕</button></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '.5rem' }}>
                <button className="dv-add-line" type="button" onClick={() => addCustomLine(tbl.id)}>{tx('+ Ajouter une ligne')}</button>
              </div>
            </div>
          ))}

          {/* 7e. BOUTON + AJOUTER UNE TABLE (avec menu pour réactiver les sections masquées ou créer une nouvelle) */}
          <div className="dv-section" style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setShowAddTableMenu(v => !v)}
              className="devbtp-ajout-table"
              style={{ padding: '8px 14px', fontSize: 12, fontWeight: 600, color: '#1a1a1a', background: '#fff', border: '1px dashed var(--tv-border, #E0E0E0)', borderRadius: 6, cursor: 'pointer', fontFamily: 'inherit' }}
            >{tx('+ Ajouter une table')}</button>
            {showAddTableMenu && (
              <div className="liste-suggestions" style={{ position: 'absolute', top: '100%', left: 0, marginTop: 4, background: '#fff', border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.08)', minWidth: 240, zIndex: 100 }}>
                {!materialLinesEnabled && (
                  <button
                    type="button"
                    onClick={() => { setMaterialLinesEnabled(true); setShowAddTableMenu(false) }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 14px', fontSize: 12, color: '#1a1a1a', background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
                  >{tx('↩ Réactiver «')}{' '}{materialLinesName} »</button>
                )}
                {!fraisLinesEnabled && (
                  <button
                    type="button"
                    onClick={() => { setFraisLinesEnabled(true); setShowAddTableMenu(false) }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 14px', fontSize: 12, color: '#1a1a1a', background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
                  >{tx('↩ Réactiver «')}{' '}{fraisLinesName} »</button>
                )}
                {(['labor', 'material', 'frais'] as const).map((cat, idx) => {
                  const catLabel = cat === 'labor' ? "Main d'œuvre" : cat === 'material' ? 'Matériaux' : 'Frais'
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        // Pattern SaaS pro 2026 : ouvrir un modal React custom au lieu de window.prompt()
                        // (l'ancien prompt natif bloquait le thread JS, n'était pas stylable, et était
                        // impossible à automatiser via Playwright/MCP).
                        setNewTableModal({ open: true, cat, catLabel, name: '' })
                        setShowAddTableMenu(false)
                      }}
                      style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 14px', fontSize: 12, color: '#1a1a1a', background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderTop: idx === 0 && (!materialLinesEnabled || !fraisLinesEnabled) ? '1px solid #F0F0F0' : 'none' }}
                    >{tx('✚ Nouvelle table «')}{' '}{tx(catLabel)} »</button>
                  )
                })}
              </div>
            )}
          </div>

          {/* 8. ACOMPTES & PAIEMENT ÉCHELONNÉ — UNIQUEMENT sur DEVIS.
              L'échéancier (50/30/20…) se définit au moment du devis ; la facture
              qui en découle en hérite (cf. devisLinkFields + buildPayload) et le
              relit dans « → Acompte ». On ne le ressaisit donc pas sur la facture. */}
          {docType === 'devis' && (
          <div className="dv-section">
            <div className="dv-section-head">
              <div className="dv-section-t">{tx('ACOMPTES & PAIEMENT ÉCHELONNÉ')}</div>
              <label className="tgl"><input type="checkbox" checked={acomptesEnabled} onChange={(e) => setAcomptesEnabled(e.target.checked)} /><span className="sl"></span></label>
            </div>
            {acomptesEnabled && (
              <>
                {acomptes.map((a) => {
                  const eq = totaux.totalTTC * (a.pourcentage / 100)
                  return (
                    <div key={a.id} className="dv-acompte-row">
                      <select value={a.declencheur} onChange={(e) => updateAcompte(a.id, { declencheur: e.target.value })}>
                        {DECLENCHEURS_ACOMPTE.map((d) => <option key={d} value={d}>{tx(d)}</option>)}
                      </select>
                      <div className="dv-acompte-input-pct">
                        <input type="number" min={0} max={100} value={a.pourcentage} onChange={(e) => updateAcompte(a.id, { pourcentage: parseDecimalInput(e.target.value, 100) })} />
                        <span>%</span>
                      </div>
                      <span className="dv-acompte-eq">= {fmt(eq)}</span>
                      <button className="dv-acompte-del" type="button" onClick={() => removeAcompte(a.id)}>✕</button>
                    </div>
                  )
                })}
                <div style={{ display: 'flex', gap: 8, marginTop: '.5rem' }}>
                  <button className="devis-top-btn" type="button" style={{ fontSize: 11 }} onClick={addAcompte}>{tx('+ Ajouter un acompte')}</button>
                  <button className="devis-top-btn" type="button" style={{ fontSize: 11 }} onClick={saveEcheancierAsDefault}>{tx('Enregistrer comme défaut')}</button>
                </div>
                <div className={`dv-echelon-warning ${Math.abs(totalAcomptePct - 100) < 0.01 ? 'green' : 'orange'}`}>
                  {tx('Total échelonné :')}{' '}{totalAcomptePct.toFixed(0)}% {Math.abs(totalAcomptePct - 100) < 0.01 ? '✓' : '⚠️'}
                  <span className="sub">
                    {Math.abs(totalAcomptePct - 100) < 0.01
                      ? tx('Le règlement est intégralement réparti.')
                      : tx('Les {reste}% restants seront réglés séparément.', { reste: (100 - totalAcomptePct).toFixed(0) })
                    }
                  </span>
                </div>
              </>
            )}
          </div>
          )}

          {/* 9. MODALITÉS DE PAIEMENT */}
          <div className="dv-section">
            <div className="dv-section-t">{tx('MODALITÉS DE PAIEMENT')}</div>
            <div className="dv-row">
              <div className="dv-fg">
                <label>{tx('Mode de paiement accepté')}{' '}<span className="req">*</span></label>
                <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                  {MODES_PAIEMENT.map((m) => <option key={m} value={m}>{tx(m)}</option>)}
                </select>
              </div>
              <div className="dv-fg">
                <label>{tx('Délai de paiement')}{' '}<span className="req">*</span></label>
                <select value={paymentDelay} onChange={(e) => setPaymentDelay(e.target.value)}>
                  {DELAIS_PAIEMENT.map((d) => <option key={d} value={d}>{tx(d)}</option>)}
                </select>
              </div>
            </div>
            <div className="dv-row">
              <div className="dv-fg">
                <label>{tx('Taux des pénalités de retard')}{' '}<span className="req">*</span> <span style={{ color: 'var(--tv-text-mid, #999)', fontWeight: 400 }}>{tx('(art. L. 441-10)')}</span></label>
                <input type="text" value={penaltyRate} onChange={(e) => setPenaltyRate(e.target.value)} />
              </div>
              <div className="dv-fg">
                <label>{tx('Indemnité forfaitaire frais de recouvrement')}{' '}<span className="req">*</span></label>
                <input type="text" value={recoveryFee} onChange={(e) => setRecoveryFee(e.target.value)} />
              </div>
            </div>
            <div className="dv-fg" style={{ marginBottom: '.85rem' }}>
              <label>{tx('Escompte pour paiement anticipé')}{' '}<span className="req">*</span> <span style={{ color: 'var(--tv-text-mid, #999)', fontWeight: 400 }}>{tx('(art. L. 441-9 — obligatoire même si nul)')}</span></label>
              <select value={escompte} onChange={(e) => setEscompte(e.target.value)}>
                {ESCOMPTES.map((e) => <option key={e} value={e}>{tx(e)}</option>)}
              </select>
            </div>
            <div className="dv-info-strip">
              <div className="ico">ℹ️</div>
              <div className="txt">
                <div className="ttl">{tx('RIB & coordonnées bancaires')}</div>
                <div className="sub">{ribMasque
                  ? tx('Le RIB ne sera pas ajouté : son affichage est décoché dans Mon profil.')
                  : tx('Le RIB sera ajouté automatiquement au pied du PDF (depuis vos paramètres entreprise).')}</div>
              </div>
            </div>
          </div>

          {/* 10. GARANTIES LÉGALES */}
          <div className="dv-section">
            <div className="dv-section-t">{clientType === 'particulier' ? tx('GARANTIES LÉGALES (CLIENT PARTICULIER)') : tx('GARANTIES LÉGALES (CLIENT PROFESSIONNEL)')}</div>
            <div className="dv-info-strip">
              <div className="ico">🛡️</div>
              <div className="txt">
                <div className="ttl">{tx('Garanties légales applicables (mention automatique sur le PDF)')}</div>
                <div className="sub">
                  {(() => {
                    const elig = getDecennaleEligibility(
                      ((artisan as { categories?: string[] })?.categories) ?? ((artisan as { type_activite?: string })?.type_activite) ?? null,
                    )
                    // Portugal : les garanties des mentions légales portugaises plus bas (Código Civil), pas le droit français
                    if (langueDoc === 'pt') {
                      if (elig === 'never') return 'Prestação de serviços fora do âmbito do art. 1225.º do Código Civil. Responsabilidade contratual de direito comum (art. 798.º) · Garantia de vícios ocultos (art. 913.º).'
                      if (elig === 'conditional') return 'Garantia de defeitos de construção (art. 1225.º, 5 anos) aplicável apenas em caso de execução de obra. Para prestações de manutenção: responsabilidade contratual de direito comum (art. 798.º).'
                      return 'Garantia de defeitos de construção (5 anos, art. 1225.º do Código Civil Português) · Garantia legal de conformidade (Lei n.º 24/96) · Garantia de vícios ocultos (art. 913.º do Código Civil).'
                    }
                    if (elig === 'never') {
                      return "Prestation de service hors champ d'application de l'art. 1792 C. civ. (garanties 1792 réservées aux ouvrages de construction). Responsabilité contractuelle de droit commun (art. 1231-1 C. civ.) · Garantie des vices cachés (art. 1641 C. civ.) sur les biens fournis."
                    }
                    if (elig === 'conditional') {
                      return "Garanties 1792 applicables uniquement si l'intervention constitue un ouvrage : parfait achèvement (1 an, art. 1792-6) · biennale (2 ans, art. 1792-3) · décennale (10 ans, art. 1792). Sinon : responsabilité contractuelle de droit commun (art. 1231-1 C. civ.)."
                    }
                    // Garantie légale de conformité : Code de la consommation, client particulier seulement
                    return `Garantie de parfait achèvement (1 an, art. 1792-6 C. civ.) · Garantie biennale de bon fonctionnement (2 ans, art. 1792-3) · Garantie décennale (10 ans, art. 1792) · ${clientType === 'particulier' ? 'Garantie légale de conformité (art. L. 217-3 C. conso.) · ' : ''}Garantie des vices cachés (art. 1641 C. civ.).`
                  })()}
                </div>
              </div>
            </div>
          </div>

          {/* 11. NOTES COMPLÉMENTAIRES */}
          <div className="dv-section">
            <div className="dv-section-t">{tx('NOTES COMPLÉMENTAIRES')}</div>
            <div className="dv-fg">
              <textarea placeholder={tx('Notes optionnelles visibles par le client (conditions particulières, précisions techniques, etc.)')} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>

          {/* 12. RAPPORT D'INTERVENTION */}
          <div className="dv-section">
            <div className="dv-section-t">{tx('JOINDRE UN RAPPORT D\'INTERVENTION')}</div>
            {availableRapports.length > 0 ? (
              <>
                <select value={attachedRapportId || ''} onChange={(e) => setAttachedRapportId(e.target.value || null)}
                  className="devbtp-liste" style={{ width: '100%', padding: '8px 10px', border: '1px solid #e0e0dc', borderRadius: 5, fontSize: 12, marginBottom: 8 }}>
                  <option value="">{tx('— Aucun rapport joint —')}</option>
                  {availableRapports.map((r: Record<string, unknown>) => (
                    <option key={r.id as string} value={r.id as string}>
                      {r.rapportNumber as string} — {r.interventionDate as string || 'N/D'} — {(r.motif as string || '').substring(0, 50)}
                    </option>
                  ))}
                </select>
                {attachedRapportId && (() => {
                  const r = availableRapports.find((rap: Record<string, unknown>) => rap.id === attachedRapportId)
                  if (!r) return null
                  const statusMap: Record<string, { label: string; color: string }> = {
                    termine: { label: '✅ Terminé', color: '#dcfce7' },
                    en_cours: { label: '🔄 En cours', color: '#e5e7eb' },
                    a_reprendre: { label: '⚠️ À reprendre', color: '#fef3c7' },
                  }
                  const st = statusMap[(r.status as string) || ''] || { label: r.status as string, color: '#e5e7eb' }
                  return (
                    <div className="encadre-doux" style={{ background: '#f7f7f5', border: '1px solid #e0e0dc', borderRadius: 6, padding: '10px 12px', fontSize: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <strong>{r.rapportNumber as string}</strong>
                        <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, background: st.color }}>{tx(st.label)}</span>
                      </div>
                      {r.motif ? <div style={{ color: '#444', marginBottom: 3 }}>{tx('Motif :')}{' '}{String(r.motif)}</div> : null}
                      {r.interventionDate ? <div style={{ color: 'var(--tv-text-mid, #666)' }}>{tx('Date :')}{' '}{String(r.interventionDate)} {r.startTime ? tx('de {heure}', { heure: String(r.startTime) }) : ''} {r.endTime ? tx('à {heure}', { heure: String(r.endTime) }) : ''}</div> : null}
                      {r.siteAddress ? <div style={{ color: 'var(--tv-text-mid, #666)' }}>{tx('Adresse :')}{' '}{String(r.siteAddress)}</div> : null}
                      {r.travaux ? <div style={{ color: 'var(--tv-text-mid, #666)', marginTop: 3 }}>{(Array.isArray(r.travaux) ? r.travaux : []).length}{' '}{tx('travaux réalisés')}</div> : null}
                      <button type="button" onClick={() => setAttachedRapportId(null)}
                        style={{ marginTop: 6, fontSize: 11, color: 'var(--tv-red, #c00)', cursor: 'pointer', background: 'none', border: 'none', textDecoration: 'underline' }}>
                        {tx('Retirer le rapport')}
                      </button>
                    </div>
                  )
                })()}
              </>
            ) : (
              <div className="aide-champ" style={{ fontSize: 12, color: 'var(--tv-text-mid, #888)', fontStyle: 'italic' }}>{tx('Aucun rapport disponible. Créez d\'abord un rapport dans l\'onglet Rapports.')}</div>
            )}
          </div>

          {/* 12bis. GESTION DES DÉCHETS DE CHANTIER (Loi AGEC, art. D.541-45-1 C. env.) */}
          <div className="dv-section">
            <div
              className="dv-section-t"
              style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              onClick={() => setDechetsExpanded(prev => !prev)}
            >
              <span>{tx('GESTION DES DÉCHETS DE CHANTIER')}</span>
              <span style={{ fontSize: 12, color: 'var(--tv-text-mid, #888)' }}>{dechetsExpanded ? tx('▲ Réduire') : tx('▼ Détails')}</span>
            </div>
            <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-secondary, #666)', marginBottom: 8 }}>
              {tx('Loi AGEC — décret n°2020-1817, art. D.541-45-1 C. env. Mention obligatoire sur devis BTP (rénovation, construction, démolition, jardinage). Pré-remplie avec valeurs raisonnables, ajustez selon le chantier.')}
            </div>
            {dechetsExpanded && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 6 }}>
                <div className="dv-fg" style={{ gridColumn: '1 / -1' }}>
                  <label>{tx('Nature des déchets')}{' '}<span className="req">*</span></label>
                  <select
                    value={dechetsChantier.nature}
                    onChange={e => setDechetsChantier({ ...dechetsChantier, nature: e.target.value })}
                  >
                    <option value="Inertes (gravats, terres, béton)">{tx('Inertes (gravats, terres, béton)')}</option>
                    <option value="Non dangereux non inertes (bois, plastiques, métaux)">{tx('Non dangereux non inertes (bois, plastiques, métaux)')}</option>
                    <option value="Inertes et non dangereux non inertes">{tx('Inertes et non dangereux non inertes (mixte)')}</option>
                    <option value="Dangereux (peintures, solvants, amiante)">{tx('Dangereux (peintures, solvants, amiante)')}</option>
                    <option value="Inertes, non dangereux non inertes et dangereux">{tx('Mixte complet (inertes + non dangereux + dangereux)')}</option>
                  </select>
                </div>
                <div className="dv-fg">
                  <label>{tx('Quantité estimée')}{' '}<span className="req">*</span></label>
                  <input
                    type="text"
                    placeholder={tx('Ex : 2.5')}
                    value={dechetsChantier.quantiteEstimee}
                    onChange={e => setDechetsChantier({ ...dechetsChantier, quantiteEstimee: e.target.value })}
                  />
                </div>
                <div className="dv-fg">
                  <label>{tx('Unité')}{' '}<span className="req">*</span></label>
                  <select
                    value={dechetsChantier.unite}
                    onChange={e => setDechetsChantier({ ...dechetsChantier, unite: e.target.value })}
                  >
                    <option value="m³">{tx('m³')}</option>
                    <option value="kg">{tx('kg')}</option>
                    <option value="t">{tx('t (tonnes)')}</option>
                    <option value="L">{tx('L')}</option>
                    <option value="benne">{tx('benne')}</option>
                    <option value="big bag">{tx('big bag')}</option>
                  </select>
                </div>
                <div className="dv-fg" style={{ gridColumn: '1 / -1' }}>
                  <label>{tx('Installation de collecte/traitement (nom)')}{' '}<span className="req">*</span></label>
                  <input
                    type="text"
                    placeholder={tx('Ex : Déchetterie SUEZ Marseille Nord')}
                    value={dechetsChantier.installationNom}
                    onChange={e => setDechetsChantier({ ...dechetsChantier, installationNom: e.target.value })}
                  />
                </div>
                <div className="dv-fg" style={{ gridColumn: '1 / -1' }}>
                  <label>{tx('Adresse installation')}</label>
                  <input
                    type="text"
                    placeholder={tx('Ex : 12 chemin des Hauteurs, 13014 Marseille')}
                    value={dechetsChantier.installationAdresse}
                    onChange={e => setDechetsChantier({ ...dechetsChantier, installationAdresse: e.target.value })}
                  />
                </div>
                <div className="dv-fg" style={{ gridColumn: '1 / -1' }}>
                  <label>{tx('Modalités de tri sur chantier')}</label>
                  <input
                    type="text"
                    value={dechetsChantier.modalitesTri}
                    onChange={e => setDechetsChantier({ ...dechetsChantier, modalitesTri: e.target.value })}
                  />
                </div>
                <div className="dv-fg" style={{ gridColumn: '1 / -1' }}>
                  <label>{tx('Coût de gestion')}</label>
                  <input
                    type="text"
                    value={dechetsChantier.coutGestion}
                    onChange={e => setDechetsChantier({ ...dechetsChantier, coutGestion: e.target.value })}
                    placeholder={tx('Inclus dans la prestation OU 150 € HT')}
                  />
                </div>
              </div>
            )}
          </div>

          {/* 13. PHOTOS CHANTIER */}
          <div className="dv-section devbtp-photos">
            <div className="dv-section-t">{tx('JOINDRE DES PHOTOS CHANTIER')}</div>
            <div className="aide-champ" style={{ fontSize: 12, color: 'var(--tv-text-secondary, #666)', marginBottom: '.4rem' }}>
              {tx('Photos géolocalisées et horodatées prises depuis l\'application mobile. Elles seront ajoutées en annexe du document PDF.')}
            </div>
            {photosLoading ? (
              <div style={{ fontSize: 12, color: '#999' }}>{tx('Chargement des photos…')}</div>
            ) : availablePhotos.length > 0 ? (
              <>
                <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                  {selectedPhotoIds.size > 0 && (
                    <button type="button" onClick={() => setSelectedPhotoIds(new Set())}
                      style={{ fontSize: 11, padding: '4px 10px', border: '1px solid #e0e0dc', borderRadius: 4, background: '#fff', cursor: 'pointer' }}>
                      {tx('Tout désélectionner (')}{selectedPhotoIds.size})
                    </button>
                  )}
                  <button type="button" onClick={() => setSelectedPhotoIds(new Set(availablePhotos.map(p => p.id)))}
                    style={{ fontSize: 11, padding: '4px 10px', border: '1px solid #e0e0dc', borderRadius: 4, background: '#fff', cursor: 'pointer' }}>
                    {tx('Tout sélectionner')}
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                  {availablePhotos.map((photo) => {
                    const isSelected = selectedPhotoIds.has(photo.id)
                    return (
                      <div key={photo.id} onClick={() => togglePhotoSelection(photo.id)}
                        style={{ position: 'relative', cursor: 'pointer', borderRadius: 6, overflow: 'hidden',
                          border: isSelected ? '2px solid var(--tv-primary, #FFC107)' : '2px solid transparent', opacity: isSelected ? 1 : 0.7,
                          transition: 'all .15s' }}>
                        <NextImage src={photo.url} alt={photo.label || tx('Photo chantier')} width={200} height={80}
                          style={{ width: '100%', height: 80, objectFit: 'cover' }} unoptimized />
                        {isSelected && (
                          <div style={{ position: 'absolute', top: 4, right: 4, width: 18, height: 18, borderRadius: '50%',
                            background: 'var(--tv-primary, #FFC107)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 11, fontWeight: 700, color: '#fff' }}>✓</div>
                        )}
                        {photo.taken_at && (
                          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,.5)',
                            color: '#fff', fontSize: 9, padding: '2px 4px', textAlign: 'center' }}>
                            {new Date(photo.taken_at).toLocaleDateString('fr-FR')}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
                {selectedPhotoIds.size > 0 && (
                  <div className="pastille-ronde" style={{ marginTop: 6, fontSize: 11, padding: '4px 10px', background: 'var(--tv-primary-bg, #FFF8E1)', borderRadius: 4, display: 'inline-block', color: '#92400E' }}>
                    📷 {locale === 'pt'
                      ? phrasePhotosAnnexePt(selectedPhotoIds.size)
                      : <>{selectedPhotoIds.size} photo{selectedPhotoIds.size > 1 ? 's' : ''} sélectionnée{selectedPhotoIds.size > 1 ? 's' : ''} — sera{selectedPhotoIds.size > 1 ? 'ont' : ''} ajoutée{selectedPhotoIds.size > 1 ? 's' : ''} en annexe PDF</>}
                  </div>
                )}
              </>
            ) : (
              <div className="aide-champ" style={{ fontSize: 12, color: 'var(--tv-text-mid, #999)', fontStyle: 'italic' }}>
                {tx('Aucune photo disponible. Prenez des photos depuis l\'application mobile (onglet Documents → Photos Chantier).')}
              </div>
            )}
          </div>

          {/* 14. MENTIONS LÉGALES */}
          <div className="dv-section">
            <div className="dv-section-t">{locale === 'pt' ? 'MENÇÕES LEGAIS AUTOMÁTICAS' : 'MENTIONS LÉGALES AUTOMATIQUES'}</div>
            <div className="dv-mentions">

              {/* ═══ 1. IDENTIFICATION — statut juridique ═══ */}
              {langueDoc === 'pt' ? (
                // Toute société lit sa forme, son capital et sa sede (avant : « Empresário em Nome Individual (ENI) »)
                <>{mentionIdentificationBtp({ statut: statutJuridique, capital: companyCapital, registre: companyRCS, adresse: companyAddress, langue: 'pt' })}<br /></>
              ) : (
                <>
                  {statutJuridique === 'Entreprise Individuelle (EI)' && (
                    <>Entrepreneur individuel (EI) — Loi n°2022-172 du 14 février 2022 relative au statut de l&apos;entrepreneur individuel.<br /></>
                  )}
                  {statutJuridique === 'Auto-entrepreneur' && (
                    <>Micro-entrepreneur — Dispensé d&apos;immatriculation au RCS/RM (art. L. 123-1-1 C. com.). TVA non applicable, article 293 B du CGI.<br /></>
                  )}
                  {(statutJuridique === 'SARL' || statutJuridique === 'EURL') && (
                    <>{statutJuridique} au capital de {companyCapital || '[capital à renseigner]'} € — Immatriculée au {formaterImmatriculationRcs(companyRCS) || 'RCS [à renseigner]'}. Siège social : {companyAddress || '[adresse à renseigner]'}.<br /></>
                  )}
                  {(statutJuridique === 'SAS' || statutJuridique === 'SASU') && (
                    <>{statutJuridique} au capital de {companyCapital || '[capital à renseigner]'} € — Immatriculée au {formaterImmatriculationRcs(companyRCS) || 'RCS [à renseigner]'}. Siège social : {companyAddress || '[adresse à renseigner]'}.<br /></>
                  )}
                  {statutJuridique === 'SA' && (
                    <>SA au capital de {companyCapital || '[capital à renseigner]'} € — Immatriculée au {formaterImmatriculationRcs(companyRCS) || 'RCS [à renseigner]'}. Siège social : {companyAddress || '[adresse à renseigner]'}.<br /></>
                  )}
                  {/* Société portugaise vue en français : sa forme (Lda…), sans RCS français */}
                  {statutPortugais(statutJuridique) && (
                    <>{mentionIdentificationBtp({ statut: statutJuridique, capital: companyCapital, registre: companyRCS, adresse: companyAddress, langue: 'fr' })}<br /></>
                  )}
                </>
              )}

              {/* ═══ 2. TVA / IVA ═══ */}
              {!tvaEnabled && langueDoc !== 'pt' && (
                <>TVA non applicable, article 293 B du CGI (franchise en base de TVA).<br /></>
              )}
              {!tvaEnabled && langueDoc === 'pt' && (
                <>IVA não aplicável, artigo 53.º do CIVA (regime de isenção).<br /></>
              )}
              {tvaEnabled && tvaNumber && (
                <>{langueDoc === 'pt' ? 'NIF intracomunitário' : 'N° TVA intracommunautaire'} : {tvaNumber}.<br /></>
              )}

              {/* TVA taux réduit — remplace le CERFA supprimé en fév. 2025 (loi de finances 2025, art. 41) */}
              {tvaEnabled && langueDoc !== 'pt' && totaux.tvaEntries.some(([taux]) => taux === 5.5) && (
                <>Travaux de rénovation énergétique sur un logement achevé depuis plus de 2 ans, éligibles au taux réduit de 5,5 % (art. 278-0 bis A du CGI). Attestation remplacée par la présente mention (loi de finances 2025, art. 41).<br /></>
              )}
              {tvaEnabled && langueDoc !== 'pt' && totaux.tvaEntries.some(([taux]) => taux === 10) && (
                <>Travaux d&apos;amélioration, transformation, aménagement ou entretien sur un logement achevé depuis plus de 2 ans, éligibles au taux réduit de 10 % (art. 279-0 bis du CGI). Attestation remplacée par la présente mention (loi de finances 2025, art. 41).<br /></>
              )}

              {/* ═══ 3. ASSURANCE — obligatoire BTP ═══ */}
              {insuranceName && insuranceNumber && (
                <>
                  {langueDoc === 'pt' ? 'Seguro' : 'Assurance'}{' '}
                  {insuranceType === 'rc_pro' ? 'RC Pro' : insuranceType === 'decennale' ? (langueDoc === 'pt' ? 'Decenal' : 'Décennale') : (langueDoc === 'pt' ? 'RC Pro + Decenal' : 'RC Pro + Décennale')}{' '}
                  : {insuranceName}, {langueDoc === 'pt' ? 'apólice' : 'contrat'} n° {insuranceNumber}, {langueDoc === 'pt' ? 'cobertura' : 'couverture'} {insuranceCoverage || (langueDoc === 'pt' ? 'Portugal continental' : 'France métropolitaine')}.<br />
                </>
              )}

              {/* ═══ 4. MENTIONS DEVIS ═══ */}
              {docType === 'devis' && (
                <>
                  {langueDoc === 'pt' ? (
                    <>
                      Orçamento gratuito, conforme o artigo 8.º da Lei n.º 24/96 (Defesa do Consumidor).<br />
                      Este orçamento é válido por {docValidity} dias a partir da data de emissão.<br />
                      {executionDelayDays > 0 && (
                        <>Prazo de execução estimado : {formatDelaiExecution(executionDelayDays, executionDelayType, 'pt')}.<br /></>
                      )}
                      {debutChantierAffiche && <>Início da obra previsto em {debutChantierAffiche}.<br /></>}
                      Orçamento recebido antes da execução dos trabalhos.<br /><br />
                    </>
                  ) : (
                    <>
                      Devis gratuit — Conformément à l&apos;article L. 111-1 du Code de la consommation.<br />
                      Ce devis est valable {docValidity} jours à compter de sa date d&apos;émission.<br />
                      {executionDelayDays > 0 && (
                        <>Délai d&apos;exécution estimé : {formatDelaiExecution(executionDelayDays, executionDelayType, 'fr')}.<br /></>
                      )}
                      {debutChantierAffiche && <>Début des travaux prévu le {debutChantierAffiche}.<br /></>}
                      Devis reçu avant l&apos;exécution des travaux — Arrêté du 24 janvier 2017 relatif à la publicité des prix des prestations de dépannage, réparation et entretien.<br /><br />
                    </>
                  )}
                </>
              )}

              {/* ═══ 5. MENTIONS FACTURE ═══ */}
              {docType === 'facture' && (
                <>
                  {langueDoc === 'pt' ? (
                    <>
                      Condições de pagamento : {txDoc(paymentDelay)}.<br />
                      Penalidades por atraso : taxa de juro legal em vigor (Decreto-Lei n.º 62/2013).<br />
                      Indemnização de cobrança : 40 € (apenas B2B, Decreto-Lei n.º 62/2013).<br />
                      {escompte && <>{txDoc(escompte)}.<br /></>}
                    </>
                  ) : (
                    <>
                      Conditions de paiement : {paymentDelay}. Mode de règlement : {paymentMode}.<br />
                      Pénalités de retard : {penaltyRate} (art. L. 441-10 C. com.).<br />
                      Indemnité forfaitaire de recouvrement : {recoveryFee} (art. D. 441-5 C. com.).<br />
                      {escompte && <>{escompte}.<br /></>}
                    </>
                  )}
                </>
              )}

              {/* ═══ 6. ACCEPTATION ═══ */}
              {docType === 'devis' && (
                <>
                  {langueDoc === 'pt' ? (
                    <>ACEITAÇÃO : O PDF gerado inclui zona de assinatura do cliente e do prestador. Assinatura eletrónica conforme eIDAS igualmente proposta no envio.<br /><br /></>
                  ) : (
                    <>ACCEPTATION : Le PDF généré inclut une zone signature client + prestataire. La mention manuscrite « Bon pour accord » est recommandée mais non obligatoire (Cass. 1re civ., 30 oct. 2008). Signature électronique conforme eIDAS également proposée à l&apos;envoi.<br /><br /></>
                  )}
                </>
              )}

              {/* ═══ 7. DROIT DE RÉTRACTATION — FR uniquement, client particulier, contrat hors établissement ═══ */}
              {/* Au Portugal, le droit de rétractation NE S'APPLIQUE PAS à la construction (DL 24/2014, art. 4.º, n.º 1, al. f) */}
              {docType === 'devis' && langueDoc !== 'pt' && clientSiret.trim().length === 0 && (
                <>
                  DROIT DE RÉTRACTATION (contrat hors établissement) : Conformément à l&apos;article L. 221-18 du Code de la consommation, le client consommateur dispose d&apos;un délai de 14 jours calendaires à compter de la signature pour exercer son droit de rétractation, sans motif ni pénalité. Un formulaire-type de rétractation est joint au PDF (annexe art. R. 221-1 C. conso.).<br /><br />
                  Aucun paiement ne peut être exigé avant l&apos;expiration d&apos;un délai de 7 jours à compter de la signature (art. L. 221-10 C. conso.), sauf travaux d&apos;entretien ou réparation demandés en urgence (plafond 200 € TTC pour pièces et fournitures).<br /><br />
                </>
              )}

              {/* ═══ 8. GARANTIES LÉGALES BTP ═══ */}
              {(() => {
                const elig = getDecennaleEligibility(
                  ((artisan as { categories?: string[] })?.categories) ?? ((artisan as { type_activite?: string })?.type_activite) ?? null,
                )
                if (langueDoc === 'pt') {
                  if (elig === 'never') {
                    return <>GARANTIAS : prestação de serviços fora do âmbito do art. 1225.º do Código Civil. Responsabilidade contratual de direito comum (art. 798.º) · Garantia de vícios ocultos (art. 913.º).<br /><br /></>
                  }
                  if (elig === 'conditional') {
                    return <>GARANTIAS : garantia de defeitos de construção (art. 1225.º, 5 anos) aplicável apenas em caso de execução de obra. Para prestações de manutenção : responsabilidade contratual de direito comum (art. 798.º).<br /><br /></>
                  }
                  return <>GARANTIAS LEGAIS : garantia de defeitos de construção (5 anos, art. 1225.º do Código Civil Português). Garantia legal de conformidade (Lei n.º 24/96). Garantia de vícios ocultos (art. 913.º do Código Civil).<br /><br /></>
                }
                if (elig === 'never') {
                  return <>PRESTATION DE SERVICE : hors champ d&apos;application de l&apos;art. 1792 C. civ. (garanties réservées aux ouvrages de construction). Responsabilité contractuelle de droit commun (art. 1231-1 C. civ.) · Garantie des vices cachés (art. 1641 C. civ.) applicable aux biens fournis.<br /><br /></>
                }
                if (elig === 'conditional') {
                  return <>GARANTIES LÉGALES : applicables uniquement aux travaux constituant un ouvrage (art. 1792 C. civ.) — parfait achèvement (1 an, art. 1792-6), biennale (2 ans, art. 1792-3), décennale (10 ans, art. 1792). Prestations d&apos;entretien : responsabilité contractuelle de droit commun (art. 1231-1 C. civ.).<br /><br /></>
                }
                return <>GARANTIES LÉGALES : parfait achèvement (1 an), bon fonctionnement (2 ans), décennale (10 ans) — articles 1792 et suivants du Code civil. {clientType === 'particulier' ? <>Garantie légale de conformité (art. L. 217-3 C. conso.) et garantie des vices cachés (art. 1641 C. civ.).</> : <>Garantie des vices cachés (art. 1641 C. civ.).</>}<br /><br /></>
              })()}

              {/* ═══ 9. GESTION DES DÉCHETS — obligatoire BTP France depuis 01/07/2021 (loi AGEC) ═══ */}
              {langueDoc !== 'pt' && docType === 'devis' && (
                <>
                  DÉCHETS DE CHANTIER (Décret n°2020-1817 du 29/12/2020, loi AGEC) : une estimation des quantités de déchets générés, les modalités de tri sur chantier, les points de collecte identifiés et les coûts associés à leur gestion sont détaillés dans le descriptif des prestations ou en annexe.<br /><br />
                </>
              )}

              {/* ═══ 10. MÉDIATION / ENTIDADE RAL ═══ */}
              {clientSiret.trim().length === 0 && (
                <>
                  {langueDoc === 'pt' ? (
                    <>
                      Resolução alternativa de litígios (Lei n.º 144/2015) : em caso de litígio, o cliente pode recorrer gratuitamente a uma entidade de resolução alternativa de litígios.
                      {mediatorName && <> Entidade RAL : {mediatorName}{mediatorUrl ? ` — ${mediatorUrl}` : ''}.</>}
                    </>
                  ) : (
                    <>
                      Médiation de la consommation (art. L. 612-1 C. conso.) : en cas de litige, le client peut recourir gratuitement à un médiateur de la consommation.
                      {mediatorName && <> Médiateur désigné : {mediatorName}{mediatorUrl ? ` — ${mediatorUrl}` : ''}.</>}
                    </>
                  )}
                </>
              )}
            </div>
          </div>

        </div>

        {/* ─────────── RIGHT : SIDEBAR ─────────── */}
        <div className="dv-sidebar">

          {/* RÉSUMÉ */}
          <div className="dv-sidebar-card">
            <div className="dv-sidebar-t">{tx('RÉSUMÉ')}</div>
            <div className="dv-resume-row"><span>{tx('Sous-total brut')}</span><span>{fmt(totaux.subTotalBrut)}</span></div>
            {/* Remise commerciale sur le total : en %, en € HT ou en € TTC (convertie en HT). */}
            {remiseDisponible && (
              <div className="dv-remise-globale">
                <ChampRemiseGlobale
                  remise={remiseGlobale}
                  onChange={setRemiseGlobale}
                  lignes={totaux.lignesRemise}
                  avecTva={tvaEnabled && regimeTva === 'classique'}
                  formaterMontant={fmt}
                />
              </div>
            )}
            <div className="dv-resume-row">
              <span>{totaux.remise !== 0 ? libelleRemiseGlobale(remiseGlobale, langueRemise) : tx('Remise')}</span>
              <span>{totaux.remise !== 0 ? fmt(-totaux.remise) : `− ${fmt(0)}`}</span>
            </div>
            {/* Facture de solde : la remise porte sur les travaux, les acomptes déduits viennent après. */}
            {totaux.remise !== 0 && totaux.baseRemise !== totaux.subTotalBrut && (
              <div className="aide-champ" style={{ fontSize: 10.5, color: 'var(--tv-text-mid, #888)', marginTop: -2, paddingBottom: 4 }}>
                {tx('calculée sur')}{' '}{fmt(Math.abs(totaux.baseRemise))}{' '}{tx('de travaux, avant déduction des acomptes')}
              </div>
            )}
            <div className="dv-resume-row subtotal"><span>{tx('Total HT')}</span><span>{fmt(totaux.totalHT)}</span></div>
            {tvaEnabled ? (
              ligneTvaResume ? (
                <div className="dv-resume-row tva"><span>{tx(ligneTvaResume.libelle)}</span><span>{tx(ligneTvaResume.valeur)}</span></div>
              ) : totaux.tvaEntries.length === 0 ? (
                // Aucune ligne taxée (toutes à 0 %) : « IVA 0 % » au Portugal ; France inchangée
                <div className="dv-resume-row tva"><span>{paysTva === 'pt' ? <>{tx('TVA')}{' '}0 %</> : tx('TVA 20 %')}</span><span>{fmt(0)}</span></div>
              ) : (
                <>
                  {totaux.tvaEntries.map(([taux, montant]) => (
                    <div key={taux} className="dv-resume-row tva">
                      <span>{tx('TVA')}{' '}{taux} %</span>
                      <span>{fmt(montant)}</span>
                    </div>
                  ))}
                  {totaux.tvaEntries.length > 1 && (
                    <div className="dv-resume-row tva-total"><span>{tx('Total TVA')}</span><span>{fmt(totaux.totalTva)}</span></div>
                  )}
                </>
              )
            ) : null}
            <div className="dv-resume-row total"><span>{tx(totaux.totalLabel)}</span><span>{fmt(totaux.totalTTC)}</span></div>
          </div>

          {/* CONFORMITÉ LÉGALE */}
          <div className="dv-sidebar-card">
            <div className="dv-sidebar-t">{tx('CONFORMITÉ LÉGALE')}</div>
            <div className="dv-conf-status">{tx('Statut :')}{' '}<strong>{statutJuridique}</strong></div>
            {([
              ['SIRET', conformite.siret],
              ['RCS / RM', conformite.rcs],
              ['Assurance RC Pro', conformite.assurance],
              ['Médiateur conso.', conformite.mediateur],
              ['Client renseigné', conformite.client],
              ['Prestations détaillées', conformite.prestations],
              ['Pénalités de retard', conformite.penalites],
              ['Escompte (mention)', conformite.escompte],
            ] as [string, boolean][]).map(([label, ok]) => (
              <div key={label} className="dv-conf-item">
                <span>{tx(label)}</span>
                <span className={ok ? 'dv-conf-check' : 'dv-conf-x'}>{ok ? '✓' : '✕'}</span>
              </div>
            ))}
          </div>

          {/* RENTABILITÉ */}
          <div className="dv-sidebar-card">
            <button className="dv-sidebar-btn outline-blue" type="button" onClick={() => setShowRentaModal(true)}>{tx('📊 Rentabilité du devis')}</button>
          </div>

          {/* APERÇU */}
          <div className="dv-sidebar-card">
            <div className="dv-sidebar-t">{tx('APERÇU')}</div>
            <div className="dv-apercu" onClick={() => generatePdf('preview')}>
              {pdfLoading ? tx('Génération…') : tx('Cliquez pour prévisualiser le PDF')}
            </div>
          </div>

          {/* ACTIONS */}
          <div className="dv-sidebar-card">
            <div className="dv-sidebar-t">{tx('ACTIONS')}</div>
            <button className="dv-sidebar-btn" type="button" disabled={saving} onClick={() => saveDraft()}>
              {saving ? tx('Enregistrement…') : tx('Enregistrer brouillon')}
            </button>
            {lastAutosaveAt && !saving && (
              <div style={{ fontSize: 10, color: 'var(--tv-green, #4CAF50)', textAlign: 'center', marginTop: '-.2rem', marginBottom: '.4rem' }}>
                {tx('✓ Brouillon enregistré automatiquement')}
              </div>
            )}
            <button className="dv-sidebar-btn yellow" type="button" disabled={pdfLoading} onClick={() => generatePdf('download')}>
              {pdfLoading ? tx('Génération…') : tx('Télécharger PDF')}
            </button>
            <button className="dv-sidebar-btn green" type="button" disabled={saving} onClick={saveAndSend}>
              {saving ? tx('Validation…') : tx('Valider et enregistrer')}
            </button>
          </div>

        </div>
      </div>

      {/* ============ MODAL : Client picker ============ */}
      {showClientPicker && (
        <div className="dvbtp-modal-ov" onClick={() => setShowClientPicker(false)}>
          <div className="dvbtp-modal" onClick={(e) => e.stopPropagation()}>
            <h3>{tx('Importer depuis la base client')}</h3>
            <input
              className="picker-search"
              type="text"
              placeholder={tx('Rechercher (nom, email, SIRET…)')}
              value={clientDbSearch}
              onChange={(e) => setClientDbSearch(e.target.value)}
              autoFocus
            />
            <div className="picker-list">
              {clientDbLoading ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#999', fontSize: 12 }}>{tx('Chargement…')}</div>
              ) : clientDb.length === 0 ? (
                <div className="etat-vide" style={{ textAlign: 'center', padding: '2rem', color: '#999', fontSize: 12 }}>
                  {tx('Aucun client trouvé. Créez vos clients depuis l\'onglet Clients.')}
                </div>
              ) : (
                clientDb
                  .filter((c) => {
                    if (!clientDbSearch.trim()) return true
                    const q = clientDbSearch.toLowerCase()
                    return (c.name || '').toLowerCase().includes(q)
                      || (c.email || '').toLowerCase().includes(q)
                      || (c.siret || '').toLowerCase().includes(q)
                  })
                  .slice(0, 30)
                  .map((c) => (
                    <div key={c.id} className="picker-item" onClick={() => selectClient(c)}>
                      <div className="nm">{c.name}</div>
                      <div className="meta">
                        {[c.email, c.phone, c.siret].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </div>
                  ))
              )}
            </div>
            <div className="dvbtp-modal-foot">
              <button className="dvbtp-modal-btn" type="button" onClick={() => setShowClientPicker(false)}>{tx('Fermer')}</button>
            </div>
          </div>
        </div>
      )}

      {/* ============ MODAL : Nouvelle table custom ============ */}
      {/* Remplace l'ancien window.prompt() bloquant. Pattern SaaS pro 2026. */}
      {newTableModal.open && (
        <div className="dvbtp-modal-ov" onClick={() => setNewTableModal(m => ({ ...m, open: false }))}>
          <div className="dvbtp-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <h3 className="fen-rapide-titre" style={{ marginTop: 0, marginBottom: 6, fontSize: 16, color: '#1a1a1a' }}>
              {tx('Nouvelle table «')}{' '}{tx(newTableModal.catLabel)} »
            </h3>
            <p className="aide-champ" style={{ fontSize: 12, color: 'var(--tv-text-mid, #666)', marginTop: 0, marginBottom: 14 }}>
              {tx('Donnez un nom à votre nouvelle section (ex : Électricité, Plomberie, Peinture…).')}
            </p>
            <input
              autoFocus
              type="text"
              value={newTableModal.name}
              maxLength={60}
              onChange={(e) => setNewTableModal(m => ({ ...m, name: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newTableModal.name.trim()) {
                  const cat = newTableModal.cat
                  setCustomTables(prev => [...prev, {
                    id: `ct_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
                    name: newTableModal.name.trim().toUpperCase(),
                    category: cat,
                    lines: [{ id: 1, description: '', qty: 1, unit: cat === 'labor' ? 'f' : 'u', priceHT: 0, tvaRate: tauxTvaTableAjoutee, totalHT: 0 }],
                  }])
                  setNewTableModal(m => ({ ...m, open: false, name: '' }))
                } else if (e.key === 'Escape') {
                  setNewTableModal(m => ({ ...m, open: false }))
                }
              }}
              placeholder={tx('Ex : Électricité')}
              style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 6, fontSize: 14, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
            />
            <div className="devbtp-pied" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                onClick={() => setNewTableModal(m => ({ ...m, open: false }))}
                style={{ padding: '8px 16px', border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 6, background: '#fff', color: '#555', fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' }}
              >{tx('Annuler')}</button>
              <button
                type="button"
                disabled={!newTableModal.name.trim()}
                onClick={() => {
                  const cat = newTableModal.cat
                  setCustomTables(prev => [...prev, {
                    id: `ct_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
                    name: newTableModal.name.trim().toUpperCase(),
                    category: cat,
                    lines: [{ id: 1, description: '', qty: 1, unit: cat === 'labor' ? 'f' : 'u', priceHT: 0, tvaRate: tauxTvaTableAjoutee, totalHT: 0 }],
                  }])
                  setNewTableModal(m => ({ ...m, open: false, name: '' }))
                }}
                style={{ padding: '8px 16px', border: 'none', borderRadius: 6, background: newTableModal.name.trim() ? 'var(--tv-primary-fill, #FFC107)' : 'var(--tv-bg, #F0F0F0)', color: newTableModal.name.trim() ? '#1a1a1a' : 'var(--tv-text-mid, #999)', fontSize: 13, fontWeight: 600, cursor: newTableModal.name.trim() ? 'pointer' : 'not-allowed', fontFamily: 'inherit' }}
              >{tx('Créer la table')}</button>
            </div>
          </div>
        </div>
      )}

      {/* ============ MODAL : Rentabilité (placeholder) ============ */}
      {showRentaModal && (
        <RentabiliteDevisModal
          // Marge sur le prix réellement facturé : remise globale répartie sur les lignes.
          items={lignesApresRemiseGlobale(lines.filter(l => l.priceHT > 0 && l.qty > 0), totaux.remise, totaux.baseRemise)}
          totalHT={totaux.totalHT}
          totalTTC={totaux.totalTTC}
          onClose={() => setShowRentaModal(false)}
          langue={locale === 'pt' ? 'pt' : 'fr'}
        />
      )}

    </div>
  )
}

