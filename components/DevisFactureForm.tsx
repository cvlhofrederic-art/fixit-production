'use client'

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import NextImage from 'next/image'
import { supabase } from '@/lib/supabase'
import { syncDocumentSafe } from '@/lib/document-sync'
import { avecListes } from '@/lib/rapports-listes'
import { estFormeSociete, formatPrice } from '@/lib/utils'
import {
  mulMoney,
  sumMoney,
  round2,
  parseDecimalInput,
  parseDecimalInput4,
  computeAcomptesAmounts,
  assertInvoiceInvariant,
} from '@/lib/money'
import * as Sentry from '@sentry/nextjs'
import { useTranslation, useLocale, traducteurPour } from '@/lib/i18n/context'
import { getLocaleFormats, type Locale } from '@/lib/i18n/config'
import ReceiptScanner from '@/components/common/ReceiptScanner'
import RentabiliteDevisModal from '@/components/dashboard/btp/RentabiliteDevisModal'
import {
  type SignatureData,
  type ProductLine,
  type FraisAnnexeItem,
  type DevisEtape,
  type DevisAcompte,
  type DevisFactureData,
  type DevisFactureFormProps,
  type ServiceBasic,
  UNITES_DEVIS,
  UNITE_VALUES,
  FRAIS_ANNEXES_CATEGORIES,
  FRAIS_ANNEXES_UNITES,
} from '@/lib/devis-types'
import { codeFormeJuridique } from '@/lib/formes-juridiques-portugaises'
import {
  resolveLineUnit,
  getSelectValue,
  mapLegalFormToCode,
  getStatusLabel,
  getCompanyStatuses,
  isSocieteStatus,
  isSmallBusinessStatus,
  stableDocId,
  isStableDocId,
} from '@/lib/devis-utils'
import { toast } from 'sonner'
import { fmtQty, fmtN, fmtN4 } from '@/lib/devis-format'
import { svgToImageDataUrl } from '@/lib/signature-canvas'
import { DecimalInput } from '@/components/common/DecimalInput'
import { ChampRemiseGlobale, ChampRemiseLigne } from '@/components/devis/RemiseCommerciale'
import { escompteImprimeAuDepart } from '@/lib/escompte-pdf'
import { champVersionRendu, versionRenduAuDepart, VERSION_RENDU_COMPLET } from '@/lib/version-rendu'
import { lignesRemisablesArtisan, ventilationTvaArtisan } from '@/lib/totaux-artisan'
import { localeTva, tauxTvaParDefaut, tauxTvaSelecteur } from '@/lib/tva-calculator'
import { libellePrixCatalogue, ligneAuTaux, lignePreremplie, lignesInitialesArtisan, montantEstUnTotal, prixUniqueDuCatalogue } from '@/lib/devis-prerempli'
import { montantAnnonce, prestationAuPrixClient, tauxTvaCatalogue } from '@/lib/prix-client'
import { prestationsDuTicket } from '@/lib/ticket-scanne'
import {
  appliquerRemiseGlobale, libelleRemiseGlobale, lignesApresRemiseGlobale, lireRemise, montantNetLigne, aUneRemiseDeLigne,
  type LigneRemisable, type Remise,
} from '@/lib/remise-commerciale'
import { buildV2Input } from '@/lib/pdf/build-v2-input'
import { computeEcheanceDate, dateIsoLocale, parsePaymentDelayDays } from '@/lib/pdf/payment-due'
import { lireDateLocale } from '@/lib/agenda/dates'
import { generateDevisPdfV3 } from '@/lib/pdf/devis-pdf-v3'
import type { PdfV3PtFiscalData } from '@/lib/pdf/devis-pdf-v3'
import { getDecennaleEligibility } from '@/lib/decennale-eligibility'
import { fichePortugaise, prefixeSerie } from '@/lib/numerotation-prefixes'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { aNumeroDefinitif, estDocumentEmis } from '@/lib/documents/liste-effective'

// ═══════════════════════════════════════════════
// HELPERS — saisie décimale FR + input buffered (parité BTP)
// ═══════════════════════════════════════════════

// fmtQty / fmtN / fmtN4 : extraits dans lib/devis-format.ts (partagés avec le
// formulaire BTP, audit 2026-06-10).

/**
 * Input contrôlé qui tolère la saisie en cours d'une virgule/point décimal.
 *
 * Bug fix V2 : avant, l'input rendait `value={qty === 0 ? '' : qty}` et
 * appelait parseDecimalInput sur chaque keystroke. Conséquence : taper
 * "1.5" ou "1,5" mangeait le séparateur intermédiaire ("1." → parseFloat
 * → 1 → re-render value=1 → "." perdu). Résultat : la case paraissait
 * impossible à éditer pour des décimales.
 *
 * Solution (parité BTP) : on garde un buffer local `raw` pendant l'édition
 * (entre focus et blur). Le state numérique est mis à jour en parallèle
 * via `parse` pour la réactivité des totaux, mais l'input n'est pas réécrit
 * tant que l'utilisateur tape. Au blur, le buffer est libéré et le champ
 * reprend le rendu formaté.
 */
// DecimalInput : extrait dans components/common/DecimalInput.tsx (partagé avec
// le formulaire BTP, audit 2026-06-10).

// ═══════════════════════════════════════════════
// COMPONENT
// ═══════════════════════════════════════════════

export default function DevisFactureForm({
  artisan,
  services,
  bookings,
  initialDocType = 'devis',
  initialData,
  onBack,
  onSave,
  onConvertToFacture,
}: DevisFactureFormProps) {
  const { t } = useTranslation()
  const locale = useLocale()
  const localeFormats = useMemo(() => getLocaleFormats(locale), [locale])

  const today = dateIsoLocale(new Date())
  const dueDate = new Date()
  dueDate.setDate(dueDate.getDate() + 30)
  const dueDateStr = dateIsoLocale(dueDate)

  // ─── Template settings (persisted across new devis) ───
  // Champs récurrents sauvegardés une fois et auto-remplis sur chaque nouveau devis
  const savedTemplate = (() => {
    try {
      const raw = typeof window !== 'undefined'
        ? localStorage.getItem(`fixit_devis_template_${artisan?.id}`)
        : null
      return raw ? JSON.parse(raw) : {}
    } catch { return {} }
  })()
  // Document vierge, ou prérempli (Fixy, agenda, fiche client, Matériaux, ordre de mission) : il ne porte aucun de ces
  // réglages et les reprend du modèle. Jusqu'au 09/12/2026, tout document prérempli perdait IBAN, BIC, assurance,
  // TVA… Un document déjà créé (rouvert, dupliqué, converti) les porte tous (buildData) : il garde les siens.
  const CLES_DU_MODELE = ['companyStatus', 'companyRCS', 'companyCapital', 'insuranceNumber', 'insuranceName', 'insuranceCoverage', 'insuranceType', 'tvaEnabled', 'tvaNumber', 'iban', 'bic']
  const reprendLeModele = !initialData || CLES_DU_MODELE.every((cle) => !(cle in initialData))
  const tpl = (key: string) => (reprendLeModele ? savedTemplate[key] : undefined)

  // ─── PDF (vector-based jsPDF + autoTable) ───
  const [pdfLoading, setPdfLoading] = useState(false)
  const [facturxLoading, setFacturxLoading] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')

  // ─── Verified Company Data ───
  const [verifiedCompany, setVerifiedCompany] = useState<any>(null)
  const [loadingCompany, setLoadingCompany] = useState(true)
  const [companyVerified, setCompanyVerified] = useState(false)

  // ─── State ───
  const [docType, setDocType] = useState<'devis' | 'facture'>(initialData?.docType || initialDocType)
  // Forme portugaise (« Sociedade por Quotas (Lda.) », « Empresário em Nome Individual »…) reconnue sur /pt
  // (codeFormeJuridique) : mapLegalFormToCode la rendait en 'ei', sans mention d'identification ni contrôle du
  // capital. Sur /fr, lecture d'avant. Un document existant garde sa forme.
  const codeFormeProfil = (forme: string) => (locale === 'pt' ? codeFormeJuridique(forme) : mapLegalFormToCode(forme))
  const [companyStatus, setCompanyStatus] = useState(
    initialData?.companyStatus || tpl('companyStatus') || (artisan?.legal_form ? codeFormeProfil(artisan.legal_form) : 'ei')
  )
  const [companyName, setCompanyName] = useState(initialData?.companyName || artisan?.company_name || '')
  const [companySiret, setCompanySiret] = useState(initialData?.companySiret || artisan?.siret || '')
  const [companyAddress, setCompanyAddress] = useState(initialData?.companyAddress || artisan?.company_address || artisan?.address || '')
  const [companyRCS, setCompanyRCS] = useState(initialData?.companyRCS || tpl('companyRCS') || '')
  const [companyCapital, setCompanyCapital] = useState(initialData?.companyCapital || tpl('companyCapital') || '')
  const [companyPhone, setCompanyPhone] = useState(initialData?.companyPhone || artisan?.phone || '')
  const [companyEmail, setCompanyEmail] = useState(initialData?.companyEmail || artisan?.email || '')
  const [insuranceNumber, setInsuranceNumber] = useState(initialData?.insuranceNumber || tpl('insuranceNumber') || artisan?.insurance_number || '')
  const [insuranceName, setInsuranceName] = useState(initialData?.insuranceName || tpl('insuranceName') || artisan?.insurance_name || '')
  const [insuranceCoverage, setInsuranceCoverage] = useState(initialData?.insuranceCoverage || tpl('insuranceCoverage') || artisan?.insurance_coverage || (locale === 'pt' ? 'Portugal Continental' : 'France métropolitaine'))
  const [insuranceType, setInsuranceType] = useState<'rc_pro' | 'decennale' | 'both'>(initialData?.insuranceType || tpl('insuranceType') || artisan?.insurance_type || 'rc_pro')
  // Médiateur de la consommation (obligatoire depuis 01/01/2016)
  // Pas d'auto-remplissage depuis template : n'apparaît sur le PDF que si rempli explicitement
  const [mediatorName, setMediatorName] = useState(initialData?.mediatorName || '')
  const [mediatorUrl, setMediatorUrl] = useState(initialData?.mediatorUrl || '')
  // Droit de rétractation (contrat hors établissement)
  // Désactivé par défaut pour clients pro (B2B), activé par défaut pour particuliers
  const B2B_CLIENT_TYPES = ['syndic', 'professionnel', 'societe', 'conciergerie', 'agence_immobiliere', 'promoteur', 'architecte', 'collectivite', 'association', 'artisan_sous_traitant']
  const initialIsProClient = Boolean(
    (initialData?.clientSiret && String(initialData.clientSiret).trim().length > 0) ||
    B2B_CLIENT_TYPES.includes(String(initialData?.clientType || ''))
  )
  const [isHorsEtablissement, setIsHorsEtablissement] = useState(
    initialData?.isHorsEtablissement ?? !initialIsProClient
  )
  const [companySiren, setCompanySiren] = useState('')
  const [companyNafLabel, setCompanyNafLabel] = useState('')
  const [officialLegalForm, setOfficialLegalForm] = useState('')

  // Document neuf d'une société, sans réglage gardé : avec TVA, comme les prix que lisent ses clients (lib/prix-client.ts).
  const [tvaEnabled, setTvaEnabled] = useState(initialData?.tvaEnabled ?? tpl('tvaEnabled') ?? (reprendLeModele && tauxTvaCatalogue(artisan) > 0))
  const [tvaNumber, setTvaNumber] = useState(initialData?.tvaNumber || tpl('tvaNumber') || '')

  const [clientName, setClientName] = useState(initialData?.clientName || '')
  const [clientEmail, setClientEmail] = useState(initialData?.clientEmail || '')
  const [clientAddress, setClientAddress] = useState(initialData?.clientAddress || '')
  const [interventionAddress, setInterventionAddress] = useState(initialData?.interventionAddress || '')
  const [editingInterventionManually, setEditingInterventionManually] = useState(false)
  const [interventionBatiment, setInterventionBatiment] = useState(initialData?.interventionBatiment || '')
  const [interventionEtage, setInterventionEtage] = useState(initialData?.interventionEtage || '')
  const [interventionEspacesCommuns, setInterventionEspacesCommuns] = useState(initialData?.interventionEspacesCommuns || '')
  const [interventionExterieur, setInterventionExterieur] = useState(initialData?.interventionExterieur || '')
  const [ordreDeService, setOrdreDeService] = useState(initialData?.ordreDeService || '')
  const [clientPhone, setClientPhone] = useState(initialData?.clientPhone || '')
  const [clientSiret, setClientSiret] = useState(initialData?.clientSiret || '')
  const [clientType, setClientType] = useState(initialData?.clientType || '')

  // ─── Client Database Picker ───
  const [showClientPicker, setShowClientPicker] = useState(false)
  const [clientDbList, setClientDbList] = useState<Array<{ id: string; name: string; email?: string; phone?: string; type?: string; siret?: string; mainAddress?: string; address?: string; interventionAddresses?: Array<{ id: string; label: string; address: string }> }>>([])
  const [clientDbSearch, setClientDbSearch] = useState('')
  const [clientDbLoading, setClientDbLoading] = useState(false)
  const [selectedClientInterventionAddresses, setSelectedClientInterventionAddresses] = useState<Array<{ id: string; label: string; address: string }>>([])

  // Fetch client database when picker opens
  const loadClientDb = useCallback(async () => {
    if (!artisan?.id) return
    setClientDbLoading(true)
    try {
      // Fetch auth clients from API (Bearer requis cf. route.ts:13 getAuthUser)
      const { data: { session } } = await supabase.auth.getSession()
      const authHeader: Record<string, string> = session?.access_token
        ? { 'Authorization': `Bearer ${session.access_token}` }
        : {}
      const res = await fetch(`/api/artisan-clients?artisan_id=${artisan.id}`, { headers: authHeader })
      const data = await res.json()
      const authClients = (data.clients || []).map((c: Record<string, unknown>) => ({ ...c, source: 'auth' }))
      // Fetch manual clients from localStorage
      const manualRaw = localStorage.getItem(`fixit_manual_clients_${artisan.id}`)
      const manualClients = manualRaw ? JSON.parse(manualRaw).map((c: Record<string, unknown>) => ({ ...c, source: 'manual' })) : []
      setClientDbList([...authClients, ...manualClients])
    } catch { setClientDbList([]) }
    setClientDbLoading(false)
  }, [artisan?.id])

  const openClientPicker = () => {
    setShowClientPicker(true)
    setClientDbSearch('')
    loadClientDb()
  }

  const selectClientFromDb = (client: typeof clientDbList[0]) => {
    setClientName(client.name || '')
    setClientEmail(client.email || '')
    setClientPhone(client.phone || '')
    setClientAddress(client.mainAddress || client.address || '')
    setClientSiret(client.siret || '')
    setClientType(client.type || '')
    // Store intervention addresses for dropdown
    setSelectedClientInterventionAddresses(client.interventionAddresses || [])
    // Reset intervention fields
    setInterventionAddress('')
    setInterventionBatiment('')
    setInterventionEtage('')
    setInterventionEspacesCommuns('')
    setInterventionExterieur('')
    // Toggle rétractation : off pour pro (SIRET ou type B2B), on pour particulier
    const selectedIsPro = Boolean(
      (client.siret && client.siret.trim().length > 0) ||
      B2B_CLIENT_TYPES.includes(client.type || '')
    )
    setIsHorsEtablissement(!selectedIsPro)
    setShowClientPicker(false)
  }

  const isProClient = clientSiret.trim().length > 0 || ['syndic', 'professionnel', 'societe', 'conciergerie', 'agence_immobiliere', 'promoteur', 'architecte', 'collectivite', 'association', 'artisan_sous_traitant'].includes(clientType)

  // Antidatage interdit (art. 1737-II CGI, pénalité jusqu'à 50 %) : une facture
  // brouillon (issue d'une conversion devis → facture) ne peut hériter du
  // docDate du devis. Date d'émission = today (art. 289 CGI, pratique Henrri/
  // EBP/Pennylane). Préserve la date d'origine pour les factures déjà émises
  // (sentAt présent) — historisation comptable (arrêté 22 mars 2017).
  const initialDocDate = (() => {
    const sentAt = (initialData as { sentAt?: string } | undefined)?.sentAt
    if (initialData?.docType === 'facture' && !sentAt) return today
    return initialData?.docDate || today
  })()
  const [docDate, setDocDate] = useState(initialDocDate)
  const [docValidity, setDocValidity] = useState(initialData?.docValidity || 30)
  const [prestationDate, setPrestationDate] = useState(initialData?.prestationDate || '')
  const [executionDelay, setExecutionDelay] = useState(initialData?.executionDelay || '')
  const [executionDelayDays, setExecutionDelayDays] = useState<number>(initialData?.executionDelayDays || 0)
  const [executionDelayType, setExecutionDelayType] = useState<'ouvres' | 'calendaires'>(initialData?.executionDelayType || 'ouvres')
  // Sous-type facture (méthode pro 2026, cf. lib/devis-types.ts).
  // 'standard' = après prestation (cas général)
  // 'acompte'  = versement avant prestation (TVA exigible à l'encaissement)
  // 'situation' = facturation à l'avancement (BTP chantier long)
  const [factureSubType, setFactureSubType] = useState<'standard' | 'acompte' | 'situation'>(
    (initialData?.factureSubType as 'standard' | 'acompte' | 'situation' | undefined) || 'standard'
  )
  const [situationNumber, setSituationNumber] = useState<number | undefined>(initialData?.situationNumber)
  const [situationAvancement, setSituationAvancement] = useState<number | undefined>(initialData?.situationAvancement)
  const [paymentMode, setPaymentMode] = useState(initialData?.paymentMode || t('devis.paymentModeOptions.transfer'))
  const [paymentDue, setPaymentDue] = useState(initialData?.paymentDue || dueDateStr)
  const [discount, setDiscount] = useState(initialData?.discount || '')
  // Escompte imprimé sur le PDF (lib/escompte-pdf.ts) : document nouveau ou déjà marqué, ou dès que
  // l'artisan modifie le champ. Un document antérieur simplement rouvert garde le PDF qu'il avait
  // (« Aucun escompte accordé »), même après la sauvegarde automatique.
  const [escompteSurPdf, setEscompteSurPdf] = useState<boolean>(() => escompteImprimeAuDepart(initialData))
  // Rendu et totaux corrigés (lib/version-rendu.ts) : matériaux et frais annexes imprimés et comptés,
  // en-têtes HT, TVA lisible. Document nouveau : oui ; document d'avant la correction, ou tiré d'un
  // document d'avant : PDF d'origine, même rouvert. Même règle sur /pt depuis le 04/12/2026 : le PDF V2 est
  // en portugais (#938) ; sans la marque, un orçamento imprimait son IVA avec les matériaux mais son
  // sous-total sans eux, et ses acomptes sur le HT sous un total c/ IVA.
  const [versionRendu] = useState<number>(() => versionRenduAuDepart(initialData))
  /** Facture déjà émise avec le rendu d'avant : son échéance imprimée ne bouge pas à la réouverture. */
  const [emiseAvantCorrection] = useState(() => versionRendu < VERSION_RENDU_COMPLET && !!(initialData as { sentAt?: string } | undefined)?.sentAt)
  // Remise commerciale sur le total (lib/remise-commerciale.ts) — France seulement (le
  // Portugal relève d'un autre droit, hors de ce lot).
  const [remiseGlobale, setRemiseGlobale] = useState<Remise | undefined>(() => lireRemise(initialData?.remiseGlobale) ?? undefined)
  const [iban, setIban] = useState(initialData?.iban || tpl('iban') || '')
  const [bic, setBic] = useState(initialData?.bic || tpl('bic') || '')
  const [paymentCondition, setPaymentCondition] = useState(initialData?.paymentCondition || t('devis.paymentCondValues.immediate'))

  // Lignes préremplies à prix TTC (Fixy, ordre de mission, demande d'un client ; lib/devis-prerempli.ts) : prix HT avec la
  // TVA, prix TTC à 0 % sans. Leurs deux prix restent à part, pour le cas où la TVA du document change (ligneAuTaux).
  const [lignesOuvertes] = useState(() => lignesInitialesArtisan(initialData?.lines, tvaEnabled))
  const prixTtcPreremplis = useRef(lignesOuvertes.prixTtc)
  const [lines, setLines] = useState<ProductLine[]>(lignesOuvertes.lignes || [])
  const [materialLines, setMaterialLines] = useState<ProductLine[]>(initialData?.materialLines || [])
  const [fraisAnnexes, setFraisAnnexes] = useState<FraisAnnexeItem[]>(initialData?.fraisAnnexes ?? [])
  // Tables custom (parité BTP V3) — sections ajoutables par l'artisan, identifiées
  // par un id+name+category. Persistées dans raw_data au save, donc pas de migration DB.
  const [customTables, setCustomTables] = useState<import('@/lib/devis-types').CustomTable[]>(
    Array.isArray(initialData?.customTables) ? (initialData!.customTables as import('@/lib/devis-types').CustomTable[]) : []
  )
  // Modal "+ Ajouter une table" — local state pour ne pas polluer le scope global.
  const [newCustomTableModal, setNewCustomTableModal] = useState<{ open: boolean; name: string; category: 'labor' | 'material' | 'frais' }>({
    open: false, name: '', category: 'labor',
  })
  const [chantierId, setChantierId] = useState<string>(initialData?.chantierId ?? '')
  const [editingDescLineId, setEditingDescLineId] = useState<number | null>(null)
  const [devisEtapes, setDevisEtapes] = useState<DevisEtape[]>(initialData?.etapes || [])
  const [notes, setNotes] = useState(initialData?.notes || '')
  const [docTitle, setDocTitle] = useState(initialData?.docTitle || '')
  // Acomptes — charger l'échéancier par défaut si pas de données initiales
  const echeancierStorageKey = `fixit_echeancier_default_${artisan?.id || 'default'}`
  const loadDefaultEcheancier = (): DevisAcompte[] => {
    if (typeof window === 'undefined') return [{ id: 'default-1', ordre: 1, pourcentage: 30, declencheur: 'À la signature', label: 'Acompte 1' }]
    try {
      const saved = localStorage.getItem(echeancierStorageKey)
      if (saved) {
        const parsed = JSON.parse(saved) as { label: string; pourcentage: number }[]
        if (parsed.length > 0) return parsed.map((s, i) => ({ id: crypto.randomUUID(), ordre: i + 1, label: `Acompte ${i + 1}`, pourcentage: s.pourcentage, declencheur: s.label }))
      }
    } catch (err) {
      console.warn('Failed to parse saved écheancier from localStorage:', err)
    }
    return [{ id: 'default-1', ordre: 1, pourcentage: 30, declencheur: 'À la signature', label: 'Acompte 1' }]
  }
  // Défaut activé seulement sur DEVIS (aligné sur le form BTP) : une facture créée
  // sans devis source ne porte pas d'échéancier ; une facture issue d'un devis
  // hérite de `initialData.acomptesEnabled`.
  const [acomptesEnabled, setAcomptesEnabled] = useState(initialData?.acomptesEnabled !== undefined ? initialData.acomptesEnabled : (docType === 'devis'))
  const [acomptes, setAcomptes] = useState<DevisAcompte[]>(initialData?.acomptes || loadDefaultEcheancier())
  const [echeancierSaved, setEcheancierSaved] = useState(false)
  const saveEcheancierAsDefault = () => {
    try {
      const toSave = acomptes.filter(a => a.pourcentage > 0).map(a => ({ label: a.declencheur, pourcentage: a.pourcentage }))
      localStorage.setItem(echeancierStorageKey, JSON.stringify(toSave))
      setEcheancierSaved(true)
      setTimeout(() => setEcheancierSaved(false), 2000)
    } catch (err) {
      console.warn('Failed to save écheancier to localStorage:', err)
    }
  }
  // ─── Linked booking for Vitfix channel ───
  // Facture née d'un devis de la même séance : le rendez-vous importé dans le devis la suit (voir « Passer en facture »).
  const [linkedBookingId, setLinkedBookingId] = useState<string | null>(() => (initialData as { linkedBookingId?: string } | undefined)?.linkedBookingId ?? null)
  const [showSendModal, setShowSendModal] = useState<'pdf' | 'validate' | null>(null)
  const [showReceiptScanner, setShowReceiptScanner] = useState(false)
  const [sendingVitfix, setSendingVitfix] = useState(false)

  // ─── Rentabilité BTP Pro Modal ───
  const [showRentaModal, setShowRentaModal] = useState(false)
  const [rentaNbEmployees, setRentaNbEmployees] = useState(1)
  const [rentaNbDays, setRentaNbDays] = useState(1)
  const [rentaMarginPct, setRentaMarginPct] = useState(30)
  const [rentaOverhead, setRentaOverhead] = useState(0)
  const [rentaMateriauxPct, setRentaMateriauxPct] = useState(15)
  const [rentaEmployees, setRentaEmployees] = useState<Array<{
    id: string; name: string; role: string; daily_cost: number;
    cost_per_hour: number; net_salary: number; employer_charges: number; btp_extras: number;
  }>>([])
  const [rentaLoading, setRentaLoading] = useState(false)
  const [rentaCountry, setRentaCountry] = useState<'FR' | 'PT'>('FR')

  // ─── Attached Rapport ───
  const [attachedRapportId, setAttachedRapportId] = useState<string | null>(null)
  const [availableRapports, setAvailableRapports] = useState<any[]>([])

  // ─── Attached Photos Chantier ───
  const [availablePhotos, setAvailablePhotos] = useState<Array<{ id: string; url: string; label?: string; taken_at?: string; lat?: number; lng?: number; booking_id?: string }>>([])

  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set())
  const [photosLoading, setPhotosLoading] = useState(false)

  // ─── Signature électronique ───
  const [signatureData, setSignatureData] = useState<SignatureData | null>(null)
  const [showSignatureModal, setShowSignatureModal] = useState(false)
  const sigCanvasRef = useRef<HTMLCanvasElement>(null)
  const [sigDrawing, setSigDrawing] = useState(false)
  const [sigPoints, setSigPoints] = useState<{ x: number; y: number }[][]>([])
  const [sigCurrentStroke, setSigCurrentStroke] = useState<{ x: number; y: number }[]>([])
  const [sigNom, setSigNom] = useState('')
  const [sigSigning, setSigSigning] = useState(false)

  // Load available rapports from localStorage
  useEffect(() => {
    if (typeof window === 'undefined' || !artisan?.id) return
    try {
      const rapports = JSON.parse(localStorage.getItem(`fixit_rapports_${artisan.id}`) || '[]')
      setAvailableRapports(rapports.map(avecListes))
    } catch (e) { console.warn('[DevisFactureForm] Failed to load rapports:', e); setAvailableRapports([]) }
  }, [artisan?.id])

  // Sync paymentCondition → paymentDue pour les factures (source unique de
  // vérité, art. L441-10 C. com.). Évite la contradiction texte/date
  // signalée par l'audit : "Paiement à 60 jours" affiché mais date à +30j.
  // Le helper gère "X jours", "X jours fin de mois", "Comptant à réception".
  // Pour devis : pas de sync (l'échéance n'est pas pertinente pour un devis).
  useEffect(() => {
    if (docType !== 'facture') return
    if (!docDate) return
    const days = parsePaymentDelayDays(paymentCondition)
    // Ne sync que si paymentCondition est parseable ("X jours") ou immédiat.
    // Texte libre non-parseable → ne touche pas paymentDue (l'user peut le
    // saisir manuellement).
    const lower = (paymentCondition || '').toLowerCase()
    const isImmediate = /comptant|r[ée]ception|pronto|imm[ée]diat/i.test(lower)
    if (days == null && !isImmediate) return
    const emission = lireDateLocale(docDate)
    if (isNaN(emission.getTime())) return
    const echeance = (depart: Date) => computeEcheanceDate(depart, paymentCondition, { fallbackDays: 30 })
    // Date du calendrier local. En France, l'ancien passage par l'heure UTC avançait d'un jour une échéance
    // « fin de mois » (30/12 au lieu du 31/12) : une facture émise ainsi garde l'échéance imprimée.
    if (emiseAvantCorrection && paymentDue === echeance(new Date(docDate)).toISOString().split('T')[0]) return
    const newDueIso = dateIsoLocale(echeance(emission))
    if (newDueIso !== paymentDue) setPaymentDue(newDueIso)
  }, [paymentCondition, docDate, docType, paymentDue, emiseAvantCorrection])

  // Load available photos from API
  useEffect(() => {
    if (!artisan?.id) return
    const fetchPhotos = async () => {
      setPhotosLoading(true)
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) return
        const res = await fetch(`/api/artisan-photos?artisan_id=${artisan.id}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (res.ok) {
          const json = await res.json()
          setAvailablePhotos(json.data || [])
        }
      } catch (e) { console.warn('[DevisFactureForm] Failed to fetch photos:', e); toast.error('Impossible de charger les photos') }
      setPhotosLoading(false)
    }
    fetchPhotos()
  }, [artisan?.id])

  const attachedRapport = availableRapports.find(r => r.id === attachedRapportId) || null
  const selectedPhotos = availablePhotos.filter(p => selectedPhotoIds.has(p.id))

  const togglePhotoSelection = (photoId: string) => {
    setSelectedPhotoIds(prev => {
      const next = new Set(prev)
      if (next.has(photoId)) next.delete(photoId)
      else next.add(photoId)
      return next
    })
  }

  // ─── Signature Canvas Handlers ───
  const getSigPos = useCallback((e: React.TouchEvent | React.MouseEvent, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    if ('touches' in e) {
      return { x: (e.touches[0].clientX - rect.left) * scaleX, y: (e.touches[0].clientY - rect.top) * scaleY }
    }
    return { x: ((e as React.MouseEvent).clientX - rect.left) * scaleX, y: ((e as React.MouseEvent).clientY - rect.top) * scaleY }
  }, [])

  const sigStartDraw = useCallback((e: React.TouchEvent | React.MouseEvent) => {
    const canvas = sigCanvasRef.current; if (!canvas) return
    e.preventDefault()
    setSigDrawing(true)
    const pos = getSigPos(e, canvas)
    setSigCurrentStroke([pos])
    const ctx = canvas.getContext('2d')!
    ctx.beginPath(); ctx.moveTo(pos.x, pos.y)
  }, [getSigPos])

  const sigDraw = useCallback((e: React.TouchEvent | React.MouseEvent) => {
    if (!sigDrawing) return
    const canvas = sigCanvasRef.current; if (!canvas) return
    e.preventDefault()
    const pos = getSigPos(e, canvas)
    setSigCurrentStroke(prev => [...prev, pos])
    const ctx = canvas.getContext('2d')!
    ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.strokeStyle = '#1E293B'
    ctx.lineTo(pos.x, pos.y); ctx.stroke()
  }, [sigDrawing, getSigPos])

  const sigEndDraw = useCallback(() => {
    if (!sigDrawing) return
    setSigDrawing(false)
    setSigPoints(prev => [...prev, sigCurrentStroke])
    setSigCurrentStroke([])
  }, [sigDrawing, sigCurrentStroke])

  const sigClearCanvas = useCallback(() => {
    const canvas = sigCanvasRef.current; if (!canvas) return
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setSigPoints([]); setSigCurrentStroke([])
  }, [])

  const sigBuildSVG = useCallback(() => {
    const paths = sigPoints.filter(s => s.length > 1).map(stroke => {
      const d = stroke.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
      return `<path d="${d}" stroke="#1E293B" stroke-width="2.5" fill="none" stroke-linecap="round"/>`
    }).join('')
    return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="140">${paths}</svg>`
  }, [sigPoints])

  // Generate document number — séquence atomique serveur (art. L441-9 C. com.)
  // Un numéro provisoire « BR-… » (brouillon écrit par la page à la conversion d'un devis) ne se reprend pas : la
  // validation en tire un de la série, comme dans le formulaire société.
  const initialDocNumber = (initialData?.docType === initialDocType && aNumeroDefinitif(initialData) && initialData.docNumber) || ''
  const [docNumber, setDocNumber] = useState(initialDocNumber)
  const docNumberRef = useRef(initialDocNumber)
  // Stable id across all saves of this form session : garantit que brouillon et
  // document final partagent le même id (évite les doublons en liste). UUID via
  // stableDocId car le schéma serveur (devisSyncSchema) valide l'id en uuid.
  // Document ouvert, figé au montage. Après un enregistrement, DevisSection et FacturesSection remettent
  // `initialData` à null sans démonter le formulaire : ce qui doit suivre le document (lien vers le devis
  // d'origine, marques, statut) se lit ici, sinon l'enregistrement suivant le perdrait — et la sauvegarde
  // automatique, déclenchée par le contenu, le referait d'elle-même.
  const documentOuvert = useRef(initialData).current
  // Document déjà émis, rouvert (numéro et statut autre que brouillon, comme la sauvegarde automatique ; pas un
  // duplicata) : ses coordonnées d'émetteur ne changent pas quand le profil change.
  const statutOuvert = (documentOuvert as { status?: string } | undefined)?.status
  const documentEmisRouvert = !!(documentOuvert as { docNumber?: string } | undefined)?.docNumber
    && !!statutOuvert && statutOuvert !== 'brouillon' && statutOuvert !== 'draft'
    && !(documentOuvert as { isDuplicate?: boolean } | undefined)?.isDuplicate
  const [ouvertEmis] = useState(() => estDocumentEmis(initialData))
  const [docId, setDocId] = useState<string>(() => (initialData as { id?: string })?.id || stableDocId())
  // Document de l'autre onglet : son identifiant, et sa date s'il a déjà été affiché (voir changerDeType).
  const [autreDoc, setAutreDoc] = useState<{ id: string; date?: string }>(() => ({ id: stableDocId() }))
  // Autosave : timestamp du dernier enregistrement automatique du brouillon.
  const [lastAutosaveAt, setLastAutosaveAt] = useState<number | null>(null)

  // Demande de numéro en cours au serveur : un second bouton attend la même réponse au lieu d'en tirer un second (27/12/2026).
  // Par type : une validation en attente laisse les onglets libres, et la facture ne prend pas le numéro du devis.
  const demandeDeNumeroRef = useRef<{ type: string; reponse: Promise<string> } | null>(null)
  // Numéro compté par le navigateur faute de réponse du serveur, qui l'ignore et pourrait le redonner à un autre document.
  const numeroLocalRef = useRef('')

  /** Numéro suivant de la série, tiré par le serveur (compteur atomique) : API HTTP, puis RPC Supabase. Vide si aucune ne répond. */
  const numeroDuServeur = async (): Promise<string> => {
    const year = new Date().getFullYear()

    // 1) Essai via API HTTP (avec Bearer token)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const authHeader: Record<string, string> = session?.access_token
        ? { 'Authorization': `Bearer ${session.access_token}` }
        : {}
      const res = await fetch('/api/doc-number', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ docType, year }),
      })
      if (res.ok) {
        const { number } = await res.json()
        docNumberRef.current = number
        setDocNumber(number)
        return number
      }
      console.warn('[DevisFactureForm] doc-number HTTP failed, trying RPC', res.status)
    } catch (err) {
      console.warn('[DevisFactureForm] doc-number HTTP error, trying RPC', err)
    }

    // 2) Fallback : RPC Supabase direct (SECURITY DEFINER)
    // ⚠️ next_doc_number exige auth.uid() = p_artisan_user_id → on passe l'UID
    // D'AUTH (artisan.user_id), pas l'id PROFIL (artisan.id, réservé à la clé
    // localStorage). Ancien bug : artisan.id ici → 'unauthorized' → fallback
    // local → collisions de numéro cross-device. Cf. lib/doc-number.ts (aligné).
    try {
      if (artisan?.user_id) {
        const { data, error } = await supabase.rpc('next_doc_number', {
          p_artisan_user_id: artisan.user_id,
          p_doc_type: docType,
          p_year: year,
        })
        if (!error && data) {
          const number = String(data)
          docNumberRef.current = number
          setDocNumber(number)
          return number
        }
        console.warn('[DevisFactureForm] RPC failed, using local counter', error?.message)
      }
    } catch (err) {
      console.warn('[DevisFactureForm] RPC error, using local counter', err)
    }
    return ''
  }

  // Fetch next sequential number from server (atomic DB sequence)
  // 3 niveaux de fallback : API HTTP → RPC Supabase direct → compteur localStorage
  // `serveurSeulement` : pas de compteur local, ni celui qu'un aperçu ou un PDF hors ligne a déjà pris.
  const fetchDocNumber = async (serveurSeulement = false): Promise<string> => {
    const numeroLocal = docNumberRef.current === numeroLocalRef.current
    if (docNumberRef.current && !(serveurSeulement && numeroLocal)) return docNumberRef.current
    let demande = demandeDeNumeroRef.current
    if (demande?.type !== docType) {
      demande = { type: docType, reponse: numeroDuServeur() }
      demandeDeNumeroRef.current = demande
    }
    const duServeur = await demande.reponse
    if (demandeDeNumeroRef.current === demande) demandeDeNumeroRef.current = null
    if (duServeur) {
      // Compteurs en phase : le serveur redonne le numéro compté par le navigateur ; il est à lui, un nouvel essai le garde.
      numeroLocalRef.current = ''
      return duServeur
    }
    if (serveurSeulement) throw new Error('Numéro indisponible : serveur injoignable')

    // 3) Dernier recours : compteur basé sur les documents existants en localStorage
    const year = new Date().getFullYear()
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      // Mêmes préfixes que next_doc_number (migration 20261122b) : ORC/FT pour une fiche en portugais, DEV/FACT sinon.
      const prefix = prefixeSerie(docType, fichePortugaise(artisan))
      const pattern = new RegExp(`^${prefix}-${year}-(\\d+)$`)
      const maxSeq = [...docs, ...drafts]
        .map((d: { docNumber?: string }) => d.docNumber?.match(pattern)?.[1])
        .filter(Boolean)
        .map(Number)
        .reduce((a: number, b: number) => Math.max(a, b), 0)
      const number = `${prefix}-${year}-${String(maxSeq + 1).padStart(3, '0')}`
      numeroLocalRef.current = number
      docNumberRef.current = number
      setDocNumber(number)
      return number
    } catch (err) {
      console.error('[DevisFactureForm] All doc-number fallbacks failed:', err)
      const fallback = `${prefixeSerie(docType, fichePortugaise(artisan))}-${year}-DRAFT`
      setDocNumber(fallback)
      return fallback
    }
  }

  // Méthode pro (modèle Stripe) : AUCUN numéro à l'ouverture. Un brouillon reste
  // sans numéro (docNumber vide) ; le numéro légal est tiré de next_doc_number
  // UNIQUEMENT à l'émission (validation) ou à la génération PDF. Évite de
  // consommer puis abandonner un numéro de séquence en ouvrant un formulaire
  // (continuité art. 242 nonies A I 2° CGI). L'identité reste l'id stable.

  // ─── Signature: sign + SVG→PNG conversion ───
  const handleSignDocument = useCallback(async () => {
    if (sigPoints.length === 0 || !sigNom.trim()) return
    setSigSigning(true)
    try {
      const svg = sigBuildSVG()
      const timestamp = new Date().toISOString()
      const payload = `${sigNom}|${timestamp}|${docNumber}|${svg.length}`
      const encoder = new TextEncoder()
      const data = encoder.encode(payload)
      const hashBuffer = await crypto.subtle.digest('SHA-256', data)
      const hashArray = Array.from(new Uint8Array(hashBuffer))
      const hash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
      setSignatureData({ svg_data: svg, signataire: sigNom, timestamp, document_ref: docNumber, hash_sha256: hash })
      setShowSignatureModal(false)
    } catch {
      setSignatureData({ svg_data: sigBuildSVG(), signataire: sigNom, timestamp: new Date().toISOString(), document_ref: docNumber, hash_sha256: 'hash_error' })
      setShowSignatureModal(false)
    }
    setSigSigning(false)
  }, [sigPoints, sigNom, sigBuildSVG, docNumber])

  // svgToImageDataUrl : extrait dans lib/signature-canvas.ts (partagé avec le
  // formulaire BTP, audit 2026-06-10).

  // ─── Auth helper for API calls ───
  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.access_token) {
        return { 'Authorization': `Bearer ${session.access_token}` }
      }
    } catch (e) { console.warn('[DevisFactureForm] Failed to get auth headers:', e); toast.error('Erreur d\'authentification, veuillez vous reconnecter') }
    return {}
  }

  // ─── Fetch verified company data on mount ───
  useEffect(() => {
    if (artisan?.id) {
      fetchVerifiedCompanyData()
    } else {
      setLoadingCompany(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artisan?.id])

  const fetchVerifiedCompanyData = async () => {
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(`/api/artisan-company?artisan_id=${artisan.id}`, { headers })
      const json = await res.json()

      if (json.company) {
        const c = json.company
        setVerifiedCompany(c)
        setCompanyVerified(json.verified === true)

        // Auto-fill fields with verified data (API > artisan prop fallback)
        if (c.name) setCompanyName(c.name)
        if (c.siret) setCompanySiret(c.siret)
        if (c.siren) setCompanySiren(c.siren)
        // Address: API data > company_address column > address column
        const resolvedAddress = c.address || artisan?.company_address || artisan?.address || ''
        if (resolvedAddress) setCompanyAddress(resolvedAddress)
        // Phone: API > profiles_artisan.phone. Document déjà émis rouvert : il garde son téléphone et son
        // e-mail, le profil ne remplit qu'un champ vide (« ce qui a déjà été fait ne se touche pas »).
        const resolvedPhone = c.phone || artisan?.phone || ''
        if (resolvedPhone && !(documentEmisRouvert && documentOuvert?.companyPhone)) setCompanyPhone(resolvedPhone)
        // Email: API > profiles_artisan.email
        const resolvedEmail = c.email || artisan?.email || ''
        if (resolvedEmail && !(documentEmisRouvert && documentOuvert?.companyEmail)) setCompanyEmail(resolvedEmail)
        if (c.nafLabel) setCompanyNafLabel(c.nafLabel)

        // Auto-fill RCS/RM from SIREN + city/department
        if (c.siren && !companyRCS) {
          const legalLower = (c.legalForm || '').toLowerCase()
          // Determine greffe city from postal code (first 2 digits = department)
          const dept = (c.postalCode || '').substring(0, 2)
          const GREFFE_MAP: Record<string, string> = {
            '13': 'Marseille', '06': 'Nice', '83': 'Toulon', '84': 'Avignon',
            '75': 'Paris', '92': 'Nanterre', '93': 'Bobigny', '94': 'Créteil',
            '69': 'Lyon', '31': 'Toulouse', '33': 'Bordeaux', '59': 'Lille',
            '44': 'Nantes', '67': 'Strasbourg', '34': 'Montpellier', '35': 'Rennes',
            '76': 'Rouen', '21': 'Dijon', '45': 'Orléans', '37': 'Tours',
            '54': 'Nancy', '57': 'Metz', '63': 'Clermont-Ferrand',
          }
          const greffeCity = GREFFE_MAP[dept] || (c.city ? c.city.charAt(0).toUpperCase() + c.city.slice(1).toLowerCase() : '')

          if (greffeCity) {
            // EI / Auto-entrepreneur → RM (Répertoire des Métiers)
            // SARL, SAS, SA, EURL → RCS
            if (legalLower.includes('individuel') || legalLower.includes('auto') || legalLower.includes('personne physique')) {
              setCompanyRCS(`RM ${greffeCity} ${c.siren}`)
            } else {
              setCompanyRCS(`RCS ${greffeCity} ${c.siren}`)
            }
          }
        }

        // Map and lock legal form
        if (c.legalForm) {
          setOfficialLegalForm(c.legalForm)
          const code = codeFormeProfil(c.legalForm)
          // Document déjà émis, rouvert : il garde sa forme, comme son téléphone et son e-mail.
          if (!documentEmisRouvert) setCompanyStatus(code)

          // Auto-entrepreneurs et EI : TVA désactivée par défaut
          // (franchise en base, art. 293 B du CGI)
          // Sauf si initialData force explicitement tvaEnabled=true (seuil dépassé)
          // Décision prise sur la forme lue comme avant (mapLegalFormToCode) : la reconnaissance des formes
          // portugaises ne change pas le régime d'IVA par défaut (un ENI portugais n'est pas exonéré d'office).
          // Une société n'est jamais en franchise d'office : mapLegalFormToCode lit « Sociedade por Quotas » en 'ei'.
          if (!estFormeSociete(c.legalForm) && isSmallBusinessStatus(mapLegalFormToCode(c.legalForm), locale) && !initialData?.tvaEnabled) {
            setTvaEnabled(false)
            // Mettre les taux TVA des lignes existantes à 0% ; une ligne préremplie intacte reprend son prix TTC
            setLines(prev => prev.map(l => ligneAuTaux(l, 0, prixTtcPreremplis.current)))
          }
        }

        // Auto-fill assurance depuis les metadata
        if (c.insuranceNumber && !insuranceNumber) {
          setInsuranceNumber(c.insuranceNumber)
        }
        if (c.insuranceName && !insuranceName) {
          setInsuranceName(c.insuranceName)
        }
      }
    } catch (err) {
      console.error('Error fetching verified company data:', err)
      toast.error('Impossible de charger les données entreprise vérifiées')
    }
    setLoadingCompany(false)
  }

  // Initialize with one empty line (only if no initial data)
  useEffect(() => {
    if (lines.length === 0) {
      addLine()
    }
  }, [])

  // ─── Product Lines ───
  const defaultTvaRate = tvaEnabled ? (locale === 'pt' ? 23 : 20) : 0
  // Sélecteurs de taux (lib/tva-calculator.ts) : ceux du pays, plus le taux déjà porté par la ligne (ligne enregistrée
  // ou importée à 20 % sur /pt), sinon le sélecteur affichait 23 % pendant que les totaux comptaient 20 %.
  const paysTva = localeTva(locale)
  const libelleTauxTva = (r: number) => `${String(r).replace('.', ',')}%`

  const addLine = () => {
    setLines(prev => [...prev, {
      id: Date.now(),
      description: '',
      qty: 1,
      unit: 'u',
      priceHT: 0,
      tvaRate: defaultTvaRate,
      totalHT: 0,
    }])
  }

  const updateLine = (id: number, field: keyof ProductLine, value: string | number) => {
    setLines(prev => prev.map(line => {
      if (line.id !== id) return line
      const updated = { ...line, [field]: value }
      updated.totalHT = montantNetLigne(updated.qty || 0, updated.priceHT || 0, updated.remise)
      return updated
    }))
  }

  // Remise d'une ligne (prestations ou table personnalisée) : total de la ligne recalculé net.
  const avecRemiseLigne = (line: ProductLine, remise: Remise | undefined): ProductLine => {
    const updated: ProductLine = { ...line, remise }
    if (!remise) delete updated.remise
    updated.totalHT = montantNetLigne(updated.qty || 0, updated.priceHT || 0, updated.remise)
    return updated
  }
  const setRemiseLigne = (id: number, remise: Remise | undefined) => {
    setLines(prev => prev.map(line => (line.id === id ? avecRemiseLigne(line, remise) : line)))
  }
  // Saisie de la remise : France seulement (le Portugal relève d'un autre droit, hors de ce lot).
  const remiseDisponible = locale !== 'pt'
  // Escompte imprimé : règle de lib/escompte-pdf.ts en France ; en portugais, la marque du document
  // est gardée telle quelle (ni posée, ni retirée).
  const escompteActif = remiseDisponible ? escompteSurPdf : documentOuvert?.escompteSurPdf === true
  const libellesNet = locale === 'pt'
    ? { ht: 'Total s/IVA líquido', net: 'Total líquido' }
    : { ht: 'Total HT net', net: 'Total net' }

  const removeLine = (id: number) => {
    setLines(prev => prev.filter(l => l.id !== id))
  }

  // ─── Material Lines ───
  const addMaterialLine = () => {
    setMaterialLines(prev => [...prev, {
      id: Date.now(),
      description: '',
      qty: 1,
      unit: 'u',
      priceHT: 0,
      tvaRate: defaultTvaRate,
      totalHT: 0,
    }])
  }

  const updateMaterialLine = (id: number, field: keyof ProductLine, value: string | number) => {
    setMaterialLines(prev => prev.map(line => {
      if (line.id !== id) return line
      const updated = { ...line, [field]: value }
      updated.totalHT = montantNetLigne(updated.qty || 0, updated.priceHT || 0, updated.remise)
      return updated
    }))
  }

  const removeMaterialLine = (id: number) => {
    setMaterialLines(prev => prev.filter(l => l.id !== id))
  }

  // ─── Frais annexes helpers ───
  const addFraisAnnexe = () => {
    const defaultTva = tvaEnabled ? (locale === 'pt' ? 23 : 20) : 0
    setFraisAnnexes(prev => [...prev, {
      id: Date.now(),
      designation: '',
      categorie: 'deplacement',
      quantite: 1,
      unite: 'forfait',
      prix_unitaire_ht: 0,
      tva_applicable: defaultTva,
      total_ht: 0,
    }])
  }

  const updateFraisAnnexe = (id: number, field: keyof FraisAnnexeItem, value: string | number) => {
    setFraisAnnexes(prev => prev.map(item => {
      if (item.id !== id) return item
      const updated = { ...item, [field]: value }
      if (field === 'quantite' || field === 'prix_unitaire_ht') {
        // Document au rendu complet : montant arrondi au centime, comme les autres lignes, pour que le
        // PDF, la liste et la base retrouvent le total du formulaire. Document d'avant : calcul d'origine.
        updated.total_ht = versionRendu >= VERSION_RENDU_COMPLET
          ? mulMoney(updated.quantite, updated.prix_unitaire_ht)
          : updated.quantite * updated.prix_unitaire_ht
      }
      return updated
    }))
  }

  const removeFraisAnnexe = (id: number) => {
    setFraisAnnexes(prev => prev.filter(item => item.id !== id))
  }

  const totalFraisAnnexesHT = fraisAnnexes.reduce((sum, item) => sum + item.total_ht, 0)

  // ─── CustomTables helpers (parité BTP V3) ──────────────────────────────
  // Pattern copié de DevisFactureFormBTP.tsx, simplifié pour V2 artisan :
  // les tables custom ont id + name + category (labor/material/frais) + lines.
  // Aucune logique TVA spécifique — la TVA des lignes custom suit le toggle
  // 293 B global comme les lignes principales.
  const addCustomTable = (name: string, category: 'labor' | 'material' | 'frais') => {
    const cleanName = (name || '').trim()
    if (!cleanName) return
    setCustomTables(prev => [...prev, {
      id: `custom_${Date.now()}`,
      name: cleanName,
      category,
      lines: [{
        id: Date.now() + 1,
        description: '',
        qty: 1,
        unit: 'u',
        priceHT: 0,
        tvaRate: defaultTvaRate,
        totalHT: 0,
      }],
    }])
  }
  const updateCustomTableName = (tableId: string, name: string) => {
    setCustomTables(prev => prev.map(t => t.id === tableId ? { ...t, name } : t))
  }
  const removeCustomTable = (tableId: string) => {
    setCustomTables(prev => prev.filter(t => t.id !== tableId))
  }
  const addCustomLine = (tableId: string) => {
    setCustomTables(prev => prev.map(t => {
      if (t.id !== tableId) return t
      return {
        ...t,
        lines: [...t.lines, {
          id: Date.now(),
          description: '',
          qty: 1,
          unit: 'u',
          priceHT: 0,
          tvaRate: defaultTvaRate,
          totalHT: 0,
        }],
      }
    }))
  }
  const updateCustomLine = (tableId: string, lineId: number, field: keyof ProductLine, value: string | number) => {
    setCustomTables(prev => prev.map(t => {
      if (t.id !== tableId) return t
      return {
        ...t,
        lines: t.lines.map(line => {
          if (line.id !== lineId) return line
          const updated = { ...line, [field]: value }
          updated.totalHT = montantNetLigne(updated.qty || 0, updated.priceHT || 0, updated.remise)
          return updated
        }),
      }
    }))
  }
  const setRemiseLigneCustom = (tableId: string, lineId: number, remise: Remise | undefined) => {
    setCustomTables(prev => prev.map(t => (t.id !== tableId ? t : {
      ...t,
      lines: t.lines.map(line => (line.id === lineId ? avecRemiseLigne(line, remise) : line)),
    })))
  }
  const removeCustomLine = (tableId: string, lineId: number) => {
    setCustomTables(prev => prev.map(t => {
      if (t.id !== tableId) return t
      return { ...t, lines: t.lines.filter(l => l.id !== lineId) }
    }))
  }
  // Sous-total HT des tables custom — utilisé dans le calcul global des acomptes.
  const totalCustomTablesHT = customTables.reduce(
    (sum, t) => sum + t.lines.reduce((s, l) => s + (l.totalHT || 0), 0),
    0,
  )

  // Déduire une unité par défaut à partir du nom du service/motif
  const getDefaultUnitByServiceName = (name: string): string => {
    const n = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    // Mapping mot-clé → unité par défaut
    const keywordMap: [RegExp, string][] = [
      [/plomberie|plombier|debouchage|fuite|robinet|chauffe[- ]?eau|ballon|cumulus|sanitaire|salle de bain|wc|toilette/, 'h'],
      [/peinture|peintre|ravalement|enduit|revetement mural/, 'm2'],
      [/electricite|electri(?:que|cien)|tableau|prise|interrupteur|eclairage|domotique/, 'f'],
      [/carrelage|carreleur|faience|mosaique|sol|revetement de sol/, 'm2'],
      [/maconnerie|macon|beton|dalle|fondation|agglo|parpaing|mur/, 'm2'],
      [/menuiserie|menuisier|porte|fenetre|volet|placard|escalier|bois/, 'u'],
      [/chauffage|chauffagiste|chaudiere|radiateur|clim|climatisation|pac|pompe a chaleur/, 'f'],
      [/toiture|couvreur|couverture|toit|gouttiere|zinguerie|ardoise|tuile/, 'm2'],
      [/nettoyage|menage|entretien|proprete|lavage|desinfection/, 'm2'],
      [/serrurerie|serrurier|serrure|verrou|blindage|ouverture de porte/, 'f'],
      [/vitrerie|vitrier|vitre|vitrage|double vitrage|miroir/, 'u'],
      [/elagage|abattage|arbre|haie|taille de|souche/, 'u'],
      [/jardinage|jardinier|espaces verts|tonte|debroussaillage|gazon|pelouse/, 'h'],
      [/demenagement|demenageur/, 'f'],
      [/isolation|isolant|combles|laine|polystyrene/, 'm2'],
      [/platrerie|platrier|placo|placoplatre|cloison|faux plafond/, 'm2'],
      [/terrassement|demolition|evacuation|deblai/, 'm3'],
      [/diagnostic|expertise|audit|controle|inspection/, 'f'],
      [/depannage|urgence|intervention/, 'f'],
      [/metre lineaire|pose de|canalisation|conduit|goulotte|cable/, 'ml'],
    ]
    for (const [regex, unit] of keywordMap) {
      if (regex.test(n)) return unit
    }
    return 'u'
  }

  // Extraire l'unité du service (encodée dans description : [unit:m2|min:X|max:Y])
  // et la mapper au format ProductLine (m², m³, ml, h, forfait, u, kg, lot)
  // Fallback : déduire l'unité depuis le nom du service
  const parseServiceUnit = (service: ServiceBasic | null): string => {
    const desc = service?.description || ''
    const match = desc.match(/\[unit:([^|]+)\|/)
    if (match) {
      const unitMap: Record<string, string> = {
        'm2': 'm2', 'ml': 'ml', 'm3': 'm3', 'heure': 'h',
        'forfait': 'f', 'unite': 'u', 'arbre': 'u',
        'tonne': 't', 'kg': 'kg', 'lot': 'lot',
      }
      return unitMap[match[1]] || 'u'
    }
    // Pas d'unité encodée → déduire depuis le nom du service
    return getDefaultUnitByServiceName(service?.name || '')
  }

  const selectMotif = async (lineId: number, serviceId: string) => {
    if (serviceId === 'custom') {
      updateLine(lineId, 'description', '')
      return
    }
    const service = services.find(s => s.id === serviceId)
    if (!service) return

    // Le catalogue enregistre une fourchette (minimum dans price_ht, maximum dans price_ttc), pas un prix HT et un prix
    // TTC : un prix unique est repris tel quel, avec ou sans TVA ; une fourchette ou « sur devis » reste à chiffrer,
    // comme sur les lignes préremplies (lib/devis-prerempli.ts).
    const price = prixUniqueDuCatalogue(service)
    // Unité automatique depuis le paramétrage du motif
    const serviceUnit = parseServiceUnit(service)

    // ── Charger les étapes template du motif ──
    let etapesTemplate: { id: string; ordre: number; designation: string }[] = []
    try {
      const res = await fetch(`/api/service-etapes?service_id=${serviceId}`)
      const json = await res.json()
      if (json.etapes?.length) etapesTemplate = json.etapes
    } catch { /* pas d'étapes = pas grave */ }

    // Stocker les étapes sur la ligne (pas en global)
    const copiedEtapes: DevisEtape[] = etapesTemplate.map((et, i) => ({
      id: `etape_${Date.now()}_${i}`,
      ordre: i + 1,
      designation: et.designation,
      source_etape_id: et.id,
    }))

    // Comportement unique : une seule ligne avec nom + description
    {
      // Pas d'étapes → comportement classique (une seule ligne)
      // Inclure la description du motif si elle existe (sans les métadonnées [unit:...|min:...|max:...])
      const cleanDesc = service.description?.trim().replace(/\s*\[[^\]]*\]/g, '').trim()
      const fullDesc = cleanDesc
        ? `${service.name}\n${cleanDesc}`
        : service.name
      setLines(prev => prev.map(line => {
        if (line.id !== lineId) return line
        return {
          ...line,
          description: fullDesc,
          unit: serviceUnit,
          priceHT: price,
          tvaRate: defaultTvaRate,
          // Quantité déjà saisie × prix, remise de la ligne déduite (avant : 1 × prix, qui ignorait
          // la quantité et la remise, d'où un total de ligne faux dans la liste, la base et le PDF).
          totalHT: montantNetLigne(line.qty || 0, price, line.remise),
          etapes: copiedEtapes.length > 0 ? copiedEtapes : undefined,
        }
      }))
    }
  }

  // ─── Import from intervention ───
  const [importingBooking, setImportingBooking] = useState(false)

  const importFromBooking = async (bookingId: string) => {
    if (!bookingId) return
    const booking = bookings.find(b => b.id === bookingId)
    if (!booking) return

    // Track linked booking for Vitfix channel sending
    setLinkedBookingId(bookingId)
    setImportingBooking(true)
    try {
      // ── Step 1: pre-fill immediately from booking fields ──
      setClientAddress(booking.address || '')
      setPrestationDate(booking.booking_date || '')

      const serviceName = booking.services?.name || 'Prestation'
      const linkedService = services.find(s => s.id === booking.service_id)
      const serviceUnit = linkedService && montantEstUnTotal(booking, prestationAuPrixClient(linkedService, artisan)) ? 'f' : parseServiceUnit(linkedService ?? null)
      // Sans les étiquettes du catalogue, comme selectMotif : « [scope:mo] » s'imprimait sur le PDF remis au client.
      const cleanDesc = linkedService?.description?.replace(/\s*\[[^\]]*\]/g, '').trim()
      const serviceDesc = cleanDesc ? `${serviceName}\n${cleanDesc}` : serviceName
      // Montant annoncé au client, comme « Transformer en devis » (hooks/dashboard/useBookings.ts) : le devis retombe dessus,
      // avec ou sans TVA. Demande sans montant (quantité non donnée) : prix unique du catalogue, repris tel quel comme pour
      // une prestation choisie (selectMotif), sinon 0, à chiffrer.
      const { lignes, prixTtc } = lignesInitialesArtisan([lignePreremplie({
        id: Date.now(),
        description: serviceDesc,
        unite: serviceUnit,
        tauxTva: tauxTvaParDefaut(localeTva(locale)),
        montantTtc: montantAnnonce(booking),
        prestation: linkedService,
      })], tvaEnabled)
      prixTtcPreremplis.current = prixTtc
      setLines(lignes || [])

      // ── Step 2: parse client info from notes ──
      // Two formats exist:
      //   Client booking: "Client: Jean | Tel: 06… | Email: jean@… | notes…"
      //   Artisan RDV:    "Client: Jean Dupont. description…"
      const rawNotes = booking.notes || ''
      const hasPipes = rawNotes.includes('|')
      const parseField = (label: string): string => {
        if (hasPipes) {
          // Pipe-delimited format
          const m = rawNotes.match(new RegExp(`${label}:\\s*([^|\\n]+)`, 'i'))
          return m ? m[1].trim() : ''
        } else {
          // Period-delimited format (artisan-created RDVs)
          const m = rawNotes.match(new RegExp(`${label}:\\s*([^.\\n]+)`, 'i'))
          return m ? m[1].trim() : ''
        }
      }
      const nameFromNotes = parseField('Client')
      const phoneFromNotes = parseField('Tel')
      const emailFromNotes = parseField('Email')

      // Prefer explicit booking fields (set by client side) over notes parsing
      const finalName = booking.client_name || nameFromNotes
      const finalPhone = booking.client_phone || phoneFromNotes
      const finalEmail = booking.client_email || emailFromNotes
      const finalAddress = booking.client_address || booking.address || ''
      if (finalName) setClientName(finalName)
      if (finalPhone) setClientPhone(finalPhone)
      if (finalEmail && finalEmail !== '-') setClientEmail(finalEmail)
      if (finalAddress) setClientAddress(finalAddress)

      // Notes field stays empty — booking notes are operational, not for devis/facture
      setNotes('')

      // Set docTitle from service name
      if (serviceName && serviceName !== 'Prestation') setDocTitle(serviceName)

      // ── Step 3: if client has a Fixit account → enrich via API ──
      if (booking.client_id) {
        try {
          const headers = await getAuthHeaders()
          const res = await fetch(`/api/artisan-clients?client_id=${booking.client_id}`, { headers })
          if (res.ok) {
            const clientData = await res.json()
            // Overwrite with richer account data if available
            if (clientData.name) setClientName(clientData.name)
            if (clientData.phone) setClientPhone(clientData.phone)
            if (clientData.email) setClientEmail(clientData.email)
            if (!booking.address && clientData.address) setClientAddress(clientData.address)
          }
        } catch (err) { /* ignore — we already have notes data */ console.warn('Could not enrich client data from account:', err) }
      }
    } catch (e) {
      console.error('importFromBooking error:', e)
      toast.error('Impossible d\'importer la réservation')
    } finally {
      setImportingBooking(false)
    }
  }

  // ─── Rentabilité BTP Pro ───
  const openRentaModal = useCallback(async () => {
    setShowRentaModal(true)
    setRentaLoading(true)
    try {
      const { data: sess } = await supabase.auth.getSession()
      const headers: Record<string, string> = {}
      if (sess?.session?.access_token) headers.Authorization = `Bearer ${sess.session.access_token}`
      const [membresRes, settingsRes] = await Promise.all([
        fetch('/api/btp?table=membres', { headers }),
        fetch('/api/btp?table=settings', { headers }),
      ])
      const membresData = membresRes.ok ? await membresRes.json() : { membres: [] }
      const settingsData = settingsRes.ok ? await settingsRes.json() : { settings: {} }
      const country = settingsData.settings?.country || 'FR'
      setRentaCountry(country)
      setRentaMarginPct(settingsData.settings?.objectif_marge_pct || 30)

      const { calculateEmployeeCost } = await import('@/lib/payroll/engine')
      const { resolveCompanyType } = await import('@/lib/config/companyTypes')

      const actifs = (membresData.membres || []).filter((m: { actif?: boolean; [key: string]: unknown }) => m.actif !== false)
      const mapped = actifs.map((m: { salaire_net_mensuel?: number; salaire_net?: number; heures_hebdo?: number; panier_repas_jour?: number; indemnite_trajet_jour?: number; prime_mensuelle?: number; charges_salariales_pct?: number; charges_patronales_pct?: number; nom?: string; prenom?: string; poste?: string; [key: string]: unknown }) => {
        const companyType = settingsData.settings?.company_type || settingsData.settings?.statut_juridique || (country === 'FR' ? 'sarl' : 'lda')
        const netSalary = m.salaire_net_mensuel || m.salaire_net || 0
        let dailyCost = 0, costH = 0, empCharges = 0, btpExtras = 0

        if (netSalary > 0) {
          const breakdown = calculateEmployeeCost({
            country, company_type: companyType, net_salary: netSalary,
            heures_hebdo: m.heures_hebdo || 35,
            panier_repas_jour: m.panier_repas_jour || 0,
            indemnite_trajet_jour: m.indemnite_trajet_jour || 0,
            prime_mensuelle: m.prime_mensuelle || 0,
            overrides: {
              employee_charge_rate: m.charges_salariales_pct ? m.charges_salariales_pct / 100 : undefined,
              employer_charge_rate: m.charges_patronales_pct ? m.charges_patronales_pct / 100 : undefined,
            },
          })
          dailyCost = breakdown.cost_per_day
          costH = breakdown.cost_per_hour
          empCharges = breakdown.employer_charges
          btpExtras = breakdown.btp_total
        } else {
          // Fallback : coût horaire simple
          const ch = m.cout_horaire || settingsData.settings?.cout_horaire_ouvrier || 15
          const cp = (m.charges_patronales_pct || m.charges_pct || settingsData.settings?.charges_patronales_pct || 45) / 100
          costH = ch * (1 + cp)
          dailyCost = costH * 7
          empCharges = ch * cp * 151.67
          btpExtras = 0
        }

        return {
          id: m.id || crypto.randomUUID(),
          name: `${m.prenom || ''} ${m.nom || ''}`.trim() || 'Employé',
          role: m.role || m.poste || m.type_contrat || 'Ouvrier',
          daily_cost: Math.round(dailyCost * 100) / 100,
          cost_per_hour: Math.round(costH * 100) / 100,
          net_salary: netSalary,
          employer_charges: Math.round(empCharges),
          btp_extras: Math.round(btpExtras),
        }
      })

      setRentaEmployees(mapped)
      setRentaNbEmployees(mapped.length || 1)
    } catch (e) {
      console.error('Rentabilité load error:', e)
      toast.error('Impossible de charger les données de rentabilité')
    }
    setRentaLoading(false)
  }, [])

  // ─── Calculations ───
  // Arrondi par ligne d'abord (norme BOFiP BOI-TVA-DECLA-30-20-20 §50),
  // puis somme via centimes entiers (sumMoney). Élimine le drift IEEE 754
  // observé sur 30+ lignes (cf. audit 03/05/2026).
  const totalMaterialsHT = sumMoney(materialLines.map(l => l.totalHT || 0))
  // Total des lignes (remises de ligne déduites), avant la remise commerciale globale.
  const subtotalBrutHT = round2(
    sumMoney(lines.map(l => l.totalHT || 0)) + totalMaterialsHT + totalFraisAnnexesHT + totalCustomTablesHT,
  )
  // Remise commerciale globale (lib/remise-commerciale.ts) : sur toutes les lignes du document,
  // répartie entre les taux de TVA au prorata. `subtotalHT` est le HT net : TVA, TTC, acomptes et
  // montants envoyés partent de lui. Sans remise, il vaut la somme des lignes comme avant.
  const lignesPourRemise = useMemo<LigneRemisable[]>(
    () => lignesRemisablesArtisan({ lines, materialLines, fraisAnnexes, customTables }),
    [lines, materialLines, fraisAnnexes, customTables],
  )
  // La remise du document compte toujours : en portugais (hors lot), seule la saisie est masquée ;
  // une remise posée en français reste appliquée, affichée et enregistrée telle quelle.
  const remiseCalculee = useMemo(
    () => appliquerRemiseGlobale(lignesPourRemise, remiseGlobale),
    [lignesPourRemise, remiseGlobale],
  )
  const remiseGlobaleHT = remiseCalculee.remiseHT
  // Document remisé : HT brut et net du calcul commun (centimes ligne par ligne), comme la base,
  // les listes et le PDF. Sans remise : somme des lignes, inchangée.
  const sousTotalAffiche = remiseGlobaleHT !== 0 ? remiseCalculee.totalBrutHT : subtotalBrutHT
  const subtotalHT = remiseGlobaleHT !== 0 ? remiseCalculee.totalHT : subtotalBrutHT
  // Ventilation TVA par taux (arrondie par taux après agrégation des bases —
  // garantit l'invariant subtotalHT + Σ TVA = totalTTC à 0,01 € près). Source unique
  // (lib/totaux-artisan.ts), reprise par le téléchargement depuis la liste.
  const tvaBreakdown = useMemo(
    () => ventilationTvaArtisan({ tvaEnabled, lines, materialLines, fraisAnnexes, customTables, remise: remiseCalculee }),
    [lines, materialLines, fraisAnnexes, customTables, tvaEnabled, remiseCalculee],
  )
  const totalTVA = sumMoney(tvaBreakdown.map(b => b.amount))
  const totalTTC = round2(subtotalHT + totalTVA)
  // Invariant fiscal en prod — log Sentry si drift > 0,01 €.
  // Niveau warning (non-bloquant) : on ne casse pas le rendu, on alerte.
  if (tvaEnabled) {
    const inv = assertInvoiceInvariant(subtotalHT, totalTVA, totalTTC)
    if (!inv.ok) {
      if (process.env.NODE_ENV !== 'production') console.warn('[Artisan totaux] invariant cassé', inv)
      try {
        Sentry.captureMessage('invoice-invariant-broken-artisan', {
          level: 'warning',
          extra: { subtotalHT, totalTVA, totalTTC, delta: inv.delta },
        })
      } catch { /* Sentry indisponible — pas bloquant */ }
    }
  }

  // Calculs rentabilité (dépend de subtotalHT)
  const rentaResult = useMemo(() => {
    if (!showRentaModal || rentaEmployees.length === 0) return null
    const selected = rentaEmployees.slice(0, rentaNbEmployees)
    const totalMO = selected.reduce((s, e) => s + e.daily_cost * rentaNbDays, 0)
    const materiauxEstime = subtotalHT > 0 ? subtotalHT * (rentaMateriauxPct / 100) : totalMO * (rentaMateriauxPct / 100)
    const coutTotal = totalMO + rentaOverhead + materiauxEstime
    const prixVente = subtotalHT > 0 ? subtotalHT : coutTotal / (1 - Math.min(rentaMarginPct, 99) / 100)
    const benefice = prixVente - coutTotal
    const margeReelle = prixVente > 0 ? (benefice / prixVente) * 100 : 0
    const status: 'profit' | 'warning' | 'loss' =
      margeReelle >= 25 ? 'profit' : margeReelle >= 10 ? 'warning' : 'loss'

    const employeeDetails = selected.map(e => {
      const cost = e.daily_cost * rentaNbDays
      const contribution = totalMO > 0 ? benefice * (cost / totalMO) : 0
      return { ...e, total_cost: Math.round(cost), contribution: Math.round(contribution) }
    })

    return {
      employees: employeeDetails,
      total_mo: Math.round(totalMO),
      materiaux_estime: Math.round(materiauxEstime),
      overhead: rentaOverhead,
      cout_total: Math.round(coutTotal),
      prix_vente: Math.round(prixVente),
      benefice: Math.round(benefice),
      marge_reelle: Math.round(margeReelle * 10) / 10,
      status,
    }
  }, [showRentaModal, rentaEmployees, rentaNbEmployees, rentaNbDays, rentaMarginPct, rentaOverhead, rentaMateriauxPct, subtotalHT])

  // ─── Compliance Check ───
  // Adapté au statut : AE/EI n'ont pas besoin de capital social
  // Sociétés (SARL, EURL, SAS / Lda, SA) doivent avoir RCS + capital
  const isSociete = isSocieteStatus(companyStatus, locale)
  const compliance = {
    siret: companySiret.trim().length > 0,
    rcs: companyRCS.trim().length > 0,
    insurance: insuranceName.trim().length > 0 && insuranceNumber.trim().length > 0,
    client: clientName.trim().length > 0,
    lines: lines.some(l => l.description.trim().length > 0 && l.totalHT > 0),
    ...(isSociete ? { capital: companyCapital.trim().length > 0 } : {}),
    ...(tvaEnabled ? { tvaNumber: tvaNumber.trim().length > 0 } : {}),
  }
  const allCompliant = Object.values(compliance).every(Boolean)

  // ─── Legal Mentions ───
  // Adaptées dynamiquement selon le statut juridique et la locale
  const getLegalMentions = () => {
    const mentions: string[] = []
    const isSoc = isSocieteStatus(companyStatus, locale)
    const isClientPro = clientSiret.trim().length > 0
    const rcsDefault = t('devis.legal.rcsDefault')
    const capDefault = t('devis.legal.capitalDefault')

    // ══════════════════════════════════════════════
    // 1. IDENTIFICATION — obligatoire sur tout document commercial
    // ══════════════════════════════════════════════

    if (locale === 'pt') {
      // Portuguese company statuses
      if (companyStatus === 'eni') {
        mentions.push(t('devis.legal.eiStatus'))
      } else if (companyStatus === 'unipessoal') {
        mentions.push(t('devis.legal.eurlCapital').replace('{capital}', companyCapital || capDefault).replace('{rcs}', companyRCS || rcsDefault))
      } else if (companyStatus === 'lda') {
        mentions.push(t('devis.legal.sarlCapital').replace('{capital}', companyCapital || capDefault).replace('{rcs}', companyRCS || rcsDefault))
      } else if (companyStatus === 'sa') {
        mentions.push(t('devis.legal.sasCapital').replace('{capital}', companyCapital || capDefault).replace('{rcs}', companyRCS || rcsDefault))
      }
    } else {
      // French company statuses
      if (companyStatus === 'ae') {
        mentions.push(t('devis.legal.aeDispensed'))
      } else if (companyStatus === 'ei') {
        mentions.push(t('devis.legal.eiStatus'))
      } else if (companyStatus === 'eurl') {
        mentions.push(t('devis.legal.eurlCapital').replace('{capital}', companyCapital || capDefault).replace('{rcs}', companyRCS || rcsDefault))
      } else if (companyStatus === 'sarl') {
        mentions.push(t('devis.legal.sarlCapital').replace('{capital}', companyCapital || capDefault).replace('{rcs}', companyRCS || rcsDefault))
      } else if (companyStatus === 'sas') {
        mentions.push(t('devis.legal.sasCapital').replace('{capital}', companyCapital || capDefault).replace('{rcs}', companyRCS || rcsDefault))
      } else if (companyStatus === 'sa') {
        mentions.push(t('devis.legal.saCapital').replace('{capital}', companyCapital || capDefault).replace('{rcs}', companyRCS || rcsDefault))
      }
    }

    // ══════════════════════════════════════════════
    // 2. TVA / IVA
    // ══════════════════════════════════════════════
    if (!tvaEnabled) {
      mentions.push(t('devis.legal.tvaExempt'))
    } else if (tvaNumber) {
      mentions.push(t('devis.legal.tvaIntraNumber').replace('{number}', tvaNumber))
    }

    // ══════════════════════════════════════════════
    // 3. ASSURANCE
    // ══════════════════════════════════════════════
    if (insuranceNumber && insuranceName) {
      const insTypeLabel = insuranceType === 'rc_pro' ? t('devis.legal.insuranceRcPro')
        : insuranceType === 'decennale' ? t('devis.legal.insuranceDecennale')
        : t('devis.legal.insuranceBoth')
      mentions.push(t('devis.legal.insuranceLine').replace('{type}', insTypeLabel).replace('{name}', insuranceName).replace('{number}', insuranceNumber).replace('{coverage}', insuranceCoverage))
    }

    // ══════════════════════════════════════════════
    // 4. CONDITIONS DE PAIEMENT (facture)
    // ══════════════════════════════════════════════
    if (docType === 'facture') {
      if (paymentCondition) mentions.push(t('devis.legal.paymentConditions').replace('{condition}', paymentCondition))
      mentions.push(t('devis.legal.latePenalties'))
      mentions.push(t('devis.legal.recoveryFee'))
      if (!discount) mentions.push(t('devis.legal.noDiscount'))
      mentions.push(t('devis.legal.retentionOfTitle'))
      if (notes && (notes.includes('Réf. devis') || notes.includes('Ref. orçamento'))) {
        const devisRef = notes.match(/(?:Réf\. devis|Ref\. orçamento)\s*:\s*([^\n]+)/)?.[1]?.trim()
        if (devisRef) mentions.push(t('devis.legal.invoiceFromDevis').replace('{ref}', devisRef) + '.')
      }
      mentions.push(t('devis.legal.contestation'))
      if (!isClientPro) {
        mentions.push(t('devis.legal.consumerGuarantee'))
      }
    }

    // ══════════════════════════════════════════════
    // 5. DEVIS / ORÇAMENTO SPÉCIFIQUE
    // ══════════════════════════════════════════════
    if (docType === 'devis') {
      mentions.push(t('devis.legal.freeQuote'))
      if (executionDelay) {
        mentions.push(t('devis.legal.executionDelay').replace('{delay}', executionDelay))
      }
      if (docValidity) {
        mentions.push(t('devis.legal.quoteValidity').replace('{days}', String(docValidity)))
      }
    }

    // ══════════════════════════════════════════════
    // 6. DROIT DE RÉTRACTATION / DIREITO DE LIVRE RESOLUÇÃO
    // ══════════════════════════════════════════════
    if (docType === 'devis' && isHorsEtablissement && !isClientPro) {
      mentions.push(t('devis.legal.withdrawalRight'))
      mentions.push(t('devis.legal.noPaymentBefore7Days'))
    }

    // ══════════════════════════════════════════════
    // 7. MÉDIATEUR / ENTIDADE RAL
    // N'apparaît que si renseigné explicitement (pas de fallback générique)
    // ══════════════════════════════════════════════
    if (!isClientPro && mediatorName) {
      mentions.push(t('devis.legal.mediatorWithName').replace('{name}', mediatorName + (mediatorUrl ? ', ' + mediatorUrl : '')))
    }

    // ══════════════════════════════════════════════
    // 8. MENTIONS SPÉCIFIQUES SOCIÉTÉS
    // ══════════════════════════════════════════════
    if (isSoc) {
      if (companyRCS) {
        mentions.push(t('devis.legal.headOffice').replace('{address}', companyAddress || 'non renseigné').replace('{rcs}', companyRCS))
      }
    }

    return mentions
  }

  // ─── Actions ───
  const handleSaveDraft = async (opts?: { silent?: boolean }) => {
    // Méthode pro : un brouillon n'a PAS de numéro (attribué à la validation).
    const data = buildData()
    // Save to localStorage as draft
    const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
    const existingIdx = drafts.findIndex((d: Record<string, unknown>) => d.id && d.id === data.id)
    const draftEntry = { ...data, savedAt: new Date().toISOString(), status: 'brouillon' }
    if (existingIdx >= 0) drafts[existingIdx] = draftEntry
    else drafts.push(draftEntry)
    localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(drafts))
    // Brouillon à identifiant horodaté et sans numéro (duplicata ou conversion devis → facture, jusqu'au 19/12/2026) :
    // la synchronisation exige un UUID ou un numéro et répond 400, avec une erreur Sentry à chaque
    // sauvegarde (désormais automatique à chaque saisie). Il reste local jusqu'à sa validation, qui lui
    // attribue un numéro — comme dans le formulaire BTP.
    if (artisan?.id && (isStableDocId(draftEntry.id) || draftEntry.docNumber)) {
      // Envoi en arrière-plan, non attendu : syncDocumentSafe attrape et remonte ses propres erreurs.
      void syncDocumentSafe(draftEntry as Record<string, unknown>, artisan.id)
    }
    if (opts?.silent) {
      setLastAutosaveAt(Date.now())
    } else {
      setSavedMsg(`💾 ${t('devis.draftSaved')}`)
      setTimeout(() => setSavedMsg(''), 3000)
    }
    onSave?.(draftEntry as DevisFactureData)
  }

  const handleConvertToFacture = async () => {
    if (!onConvertToFacture) return
    const data = buildData()
    // Persiste d'abord le devis courant (brouillon) pour ne rien perdre
    const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
    const existingIdx = drafts.findIndex((d: Record<string, unknown>) => d.id && d.id === data.id)
    const draftEntry = { ...data, savedAt: new Date().toISOString(), status: 'brouillon' }
    if (existingIdx >= 0) drafts[existingIdx] = draftEntry
    else drafts.push(draftEntry)
    localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(drafts))
    if (artisan?.id) syncDocumentSafe(draftEntry as Record<string, unknown>, artisan.id)
    onConvertToFacture(draftEntry as DevisFactureData)
  }

  // ─── Shared V2 input builder helper ───
  const freshArtisanData = async () => {
    let freshLogoUrl = (artisan?.logo_url as string) || null
    let freshInsuranceName = insuranceName
    let freshInsuranceNumber = insuranceNumber
    let freshInsuranceCoverage = insuranceCoverage
    let freshInsuranceType = insuranceType
    let freshInsuranceExpiry: string | null = null
    try {
      const { data: freshArtisan } = await supabase.from('profiles_artisan').select('logo_url, insurance_name, insurance_number, insurance_coverage, insurance_type, insurance_expiry').eq('id', artisan?.id).single()
      if (freshArtisan?.logo_url) freshLogoUrl = freshArtisan.logo_url
      if (freshArtisan?.insurance_name && !insuranceName) freshInsuranceName = freshArtisan.insurance_name
      if (freshArtisan?.insurance_number && !insuranceNumber) freshInsuranceNumber = freshArtisan.insurance_number
      if (freshArtisan?.insurance_coverage) freshInsuranceCoverage = freshArtisan.insurance_coverage
      if (freshArtisan?.insurance_type) freshInsuranceType = freshArtisan.insurance_type
      if (freshArtisan?.insurance_expiry) freshInsuranceExpiry = freshArtisan.insurance_expiry
    } catch { /* use cached value */ }
    return { freshLogoUrl, freshInsuranceName, freshInsuranceNumber, freshInsuranceCoverage, freshInsuranceType, freshInsuranceExpiry }
  }

  const getV2InputParams = (overrides: { logoUrl: string | null; insName: string | null; insNumber: string | null; insCoverage: string | null; insType: string | null }) => {
    return buildV2Input({
      logoUrl: overrides.logoUrl,
      companyName, artisanCompanyName: artisan?.company_name,
      companySiret, artisanRm: artisan?.rm as string | null,
      companyAddress, companyPhone, companyEmail,
      artisanRcPro: artisan?.rc_pro as string | null,
      insuranceName: overrides.insName, insuranceNumber: overrides.insNumber,
      insuranceCoverage: overrides.insCoverage, insuranceType: overrides.insType,
      tvaEnabled, paymentMode, paymentCondition, paymentDue,
      clientName, clientSiret, clientAddress, clientPhone, clientEmail,
      interventionAddress, interventionBatiment, interventionEtage, interventionEspacesCommuns, interventionExterieur,
      docType, docNumber, docTitle, docDate, docValidity, executionDelay, prestationDate,
      // Sous-type facture (méthode pro 2026) — pilote titre PDF et mentions
      factureSubType, situationNumber, situationAvancement,
      lines,
      // Matériaux + frais annexes : passés au builder pour totalNet correct
      // (sinon acomptes sous-calculés). Voir audit MOY-9.
      materialLines,
      fraisAnnexes,
      // Tables custom (parité BTP V3) — passées au builder pour inclure leurs
      // lignes dans le total + générer leurs sections dans le PDF V2.
      customTables,
      // Ventilation TVA pré-calculée (single source of truth) — V2 affichera
      // le détail multi-taux quand auto-entrepreneur en TVA.
      tvaBreakdown: tvaEnabled ? tvaBreakdown : undefined,
      // Remise commerciale et escompte saisi (France ; même règle que buildData : un document
      // antérieur rouvert garde son PDF, quel que soit le bouton — Aperçu, Télécharger ou liste).
      remiseGlobale,
      escompte: escompteActif ? discount : undefined,
      // Rendu complet (lib/version-rendu.ts) : matériaux et frais imprimés, en-têtes HT, TVA lisible.
      versionRendu,
      acomptesEnabled, acomptes, notes, mediatorName, mediatorUrl,
      isHorsEtablissement,
      // Langue du PDF (04/12/2026) : celle de la fiche de l'artisan (pays de son activité, donc de ses mentions légales),
      // à défaut celle de l'écran, comme la numérotation ORC/DEV. Avant : toujours en français, même sur /pt.
      locale: langueDocumentsBtp(artisan, locale),
      // Statut juridique, capital et immatriculation (04/12/2026) : une société imprime sa mention, comme ce formulaire.
      companyStatus, companyCapital, companyRCS,
    })
  }

  // ─── TEST PDF V2 (parallel generator, rollback-safe) ───
  const handleTestPdfV2 = async () => {
    // Soft warning si assurance RC Pro manquante (art. L243-2 C. assurances).
    // Avant : bloquait dur avec return. User feedback (12/05/2026) : Aperçu/
    // Télécharger doivent rester disponibles même infos incomplètes — le PDF
    // sera juste non-conforme jusqu'à régularisation du profil.
    if (!insuranceName.trim() && !insuranceNumber.trim() && !artisan?.rc_pro) {
      toast.warning(locale === 'pt'
        ? 'Seguro RC Pro em falta — PDF gerado sem esta menção (a regularizar via Meu perfil para conformidade).'
        : 'Assurance RC Pro absente — PDF généré sans cette mention (à régulariser via Mon profil pour conformité art. L243-2 C. assurances).',
        { duration: 6000 })
    }
    // Bloquer si acomptes activés mais total != 100%
    if (acomptesEnabled && acomptes.length > 0) {
      const totalPct = acomptes.reduce((s, a) => s + a.pourcentage, 0)
      // Tolérance flottante 0.01 — sinon 33,33×3 = 99.99 IEEE bloque.
      if (Math.abs(totalPct - 100) > 0.01) {
        toast.error(locale === 'pt'
          ? `O total dos adiantamentos deve ser 100% (atualmente ${Math.round(totalPct)}%).`
          : `Le total des acomptes doit être égal à 100% (actuellement ${Math.round(totalPct)}%).`)
        return
      }
    }
    setPdfLoading(true)
    try {
      const { generateDevisPdfV2 } = await import('@/lib/pdf/devis-generator-v2')
      const fresh = await freshArtisanData()
      // Alerte si assurance expirée ; elle vaut encore le jour même de sa fin (AAAA-MM-JJ, comme today)
      if (fresh.freshInsuranceExpiry && fresh.freshInsuranceExpiry < today) {
        alert(`⚠️ Votre assurance ${fresh.freshInsuranceName || 'RC Pro'} a expiré le ${new Date(fresh.freshInsuranceExpiry).toLocaleDateString('fr-FR')}.\n\nVous ne pouvez pas générer de document avec une assurance expirée. Renouvelez votre assurance avant de continuer.`)
        setPdfLoading(false)
        return
      }
      const input = getV2InputParams({
        logoUrl: fresh.freshLogoUrl,
        insName: fresh.freshInsuranceName,
        insNumber: fresh.freshInsuranceNumber,
        insCoverage: fresh.freshInsuranceCoverage,
        insType: fresh.freshInsuranceType,
      })
      const numero = await fetchDocNumber()
      input.devis.numero = numero
      const pdf = await generateDevisPdfV2(input)
      pdf.save(`${numero || 'devis'}.pdf`)
    } catch (err) {
      console.error('PDF V2 error:', err)
      toast.error('Erreur PDF V2: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setPdfLoading(false)
    }
  }

  const handlePreviewPdf = async () => {
    // Soft warning si assurance RC Pro manquante (cf. handleTestPdfV2).
    if (!insuranceName.trim() && !insuranceNumber.trim() && !artisan?.rc_pro) {
      toast.warning(locale === 'pt'
        ? 'Seguro RC Pro em falta — aperçu gerado sem esta menção (a regularizar via Meu perfil).'
        : 'Assurance RC Pro absente — aperçu généré sans cette mention (à régulariser via Mon profil pour conformité).',
        { duration: 6000 })
    }
    // Bloquer si acomptes activés mais total != 100%
    if (acomptesEnabled && acomptes.length > 0) {
      const totalPct = acomptes.reduce((s, a) => s + a.pourcentage, 0)
      if (totalPct !== 100) {
        toast.error(locale === 'pt'
          ? `O total dos adiantamentos deve ser 100% (atualmente ${totalPct}%).`
          : `Le total des acomptes doit être égal à 100% (actuellement ${totalPct}%).`)
        return
      }
    }
    // Ouvrir l'onglet IMMÉDIATEMENT dans le même tick que le clic
    // (sinon le navigateur bloque le popup après les awaits réseau)
    const previewWindow = window.open('about:blank', '_blank')
    if (previewWindow) {
      // Affiche un écran de chargement pour éviter la page blanche pendant
      // la génération PDF (~2-5s selon la taille du devis)
      previewWindow.document.write(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>Génération aperçu…</title>
<style>
  html,body{margin:0;height:100%;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#fafafa;color:#333}
  .c{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:18px}
  .s{width:42px;height:42px;border:3px solid #E0E0E0;border-top-color:#FFC107;border-radius:50%;animation:r 0.8s linear infinite}
  .t{font-size:14px;color:#666}
  @keyframes r{to{transform:rotate(360deg)}}
</style></head>
<body><div class="c"><div class="s"></div><div class="t">Génération de l'aperçu PDF…</div></div></body></html>`)
      previewWindow.document.close()
    }
    setPdfLoading(true)
    try {
      const { generateDevisPdfV2 } = await import('@/lib/pdf/devis-generator-v2')
      const fresh = await freshArtisanData()
      const input = getV2InputParams({
        logoUrl: fresh.freshLogoUrl,
        insName: fresh.freshInsuranceName,
        insNumber: fresh.freshInsuranceNumber,
        insCoverage: fresh.freshInsuranceCoverage,
        insType: fresh.freshInsuranceType,
      })
      const numero = await fetchDocNumber()
      input.devis.numero = numero
      const pdf = await generateDevisPdfV2(input)
      const blob = pdf.output('blob')
      const blobUrl = URL.createObjectURL(blob)
      if (previewWindow) {
        previewWindow.location.href = blobUrl
      } else {
        // Popup bloqué malgré tout → fallback download
        const a = document.createElement('a')
        a.href = blobUrl
        a.target = '_blank'
        a.rel = 'noopener'
        a.click()
      }
    } catch (err) {
      if (previewWindow) previewWindow.close()
      console.error('PDF Preview error:', err)
      toast.error('Erreur aperçu: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setPdfLoading(false)
    }
  }

  // ─── FACTUR-X EXPORT (facturation électronique 2026) ───
  const handleExportFacturX = async () => {
    if (docType !== 'facture' || locale !== 'fr') return
    // Remise commerciale : pas encore écrite dans le XML Factur-X (remises EN 16931 de pied et de
    // ligne) — refuser plutôt que produire une facture électronique aux montants faux.
    if (remiseGlobaleHT !== 0 || aUneRemiseDeLigne([...lines, ...materialLines, ...customTables.flatMap(t => t.lines)])) {
      toast.error('La remise commerciale n\'est pas encore prise en charge par l\'export Factur-X : téléchargez le PDF.')
      return
    }
    // Soft warning si assurance RC Pro manquante (cf. handleTestPdfV2).
    if (!insuranceName.trim() && !insuranceNumber.trim() && !artisan?.rc_pro) {
      toast.warning('Assurance RC Pro absente — Factur-X généré sans cette mention (à régulariser via Mon profil pour conformité art. L243-2 C. assurances).',
        { duration: 6000 })
    }
    setFacturxLoading(true)
    try {
      const payload = {
        data: {
          docType: 'facture' as const,
          docNumber: docNumber || 'FACT-DRAFT',
          docTitle: docTitle || 'FACTURE',
          companyStatus,
          companyName,
          companySiret,
          companyAddress,
          companyRCS,
          companyCapital,
          companyPhone,
          companyEmail,
          insuranceNumber,
          insuranceName,
          insuranceCoverage,
          insuranceType,
          mediatorName,
          mediatorUrl,
          isHorsEtablissement,
          tvaEnabled,
          tvaNumber,
          clientName,
          clientEmail,
          clientAddress,
          interventionAddress,
          clientPhone,
          clientSiret,
          clientType,
          docDate,
          docValidity,
          prestationDate,
          executionDelay,
          executionDelayDays,
          executionDelayType,
          factureSubType,
          situationNumber,
          situationAvancement,
          paymentMode,
          paymentDue,
          paymentCondition,
          discount,
          iban,
          bic,
          lines: lines.filter(l => l.description.trim()).map(l => ({
            id: l.id,
            description: l.description,
            qty: l.qty,
            unit: l.unit || 'u',
            customUnit: l.customUnit,
            priceHT: l.priceHT,
            tvaRate: l.tvaRate,
            totalHT: l.totalHT,
            source: l.source,
          })),
          notes,
        },
      }
      // Bearer requis (cf. /api/facturx/generate/route.ts getAuthUser)
      const facturxHeaders = await getAuthHeaders()
      const res = await fetch('/api/facturx/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...facturxHeaders },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err?.error || `Erreur serveur ${res.status}`)
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `facturx_${(docNumber || 'facture').replace(/[^a-zA-Z0-9-_]/g, '_')}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('[Factur-X] Export error:', err)
      toast.error('Erreur export Factur-X: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setFacturxLoading(false)
    }
  }

  const handleGeneratePDF = async () => {
    // Garantir un numéro de document sur le PDF généré (sinon colonne N° vide)
    if (!docNumberRef.current) await fetchDocNumber().catch(() => {})
    // Bloquer si acomptes activés mais total != 100%
    if (acomptesEnabled && acomptes.length > 0) {
      const totalPct = acomptes.reduce((s, a) => s + a.pourcentage, 0)
      if (totalPct !== 100) {
        toast.error(locale === 'pt'
          ? `O total dos adiantamentos deve ser 100% (atualmente ${totalPct}%).`
          : `Le total des acomptes doit être égal à 100% (actuellement ${totalPct}%).`)
        return
      }
    }
    setPdfLoading(true)
    try {
      // ── PT Fiscal: désactivé PT-V1 2026-05-05 ──
      // Vitfix.io n'est pas certifié AT (Decreto-Lei 28/2019). Toutes les
      // factures PT sont émises en mode pro-forma (cf. lib/pdf/devis-pdf-v3.ts
      // watermark PRÓ-FORMA — NÃO É FATURA). Pour réactiver, voir
      // docs/integrations/pt-fatura-reactivation.md.
      const ptFiscalData: PdfV3PtFiscalData | null = null

      // Generate PDF via extracted V3 generator
      await generateDevisPdfV3({
        locale, localeFormats, t,
        docType, docNumber: docNumberRef.current || docNumber, docTitle, docDate, docValidity,
        prestationDate, executionDelay,
        factureSubType, situationNumber, situationAvancement,
        companyStatus, companyName, companySiret, companyAddress,
        companyRCS, companyCapital, companyPhone, companyEmail,
        tvaEnabled, tvaNumber, companyAPE: '',
        insuranceName, insuranceNumber, insuranceCoverage, insuranceType,
        decennaleEligibility: getDecennaleEligibility(
          (artisan?.categories as string[] | undefined) ?? (artisan?.type_activite as string | undefined) ?? null,
        ),
        mediatorName, mediatorUrl, isHorsEtablissement,
        clientName, clientEmail, clientAddress, clientPhone, clientSiret,
        clientType: (clientSiret.trim().length > 0 || isProClient) ? 'professionnel' : 'particulier',
        interventionAddress, interventionBatiment, interventionEtage,
        interventionEspacesCommuns, interventionExterieur,
        paymentMode, paymentDue, paymentCondition, discount, penaltyRate: '', recoveryFee: '', iban, bic,
        lines, materialLines,
        fraisLines: fraisAnnexes.filter(f => f.designation.trim()).map(f => ({
          id: f.id, description: f.designation, qty: f.quantite, unit: f.unite,
          priceHT: f.prix_unitaire_ht, tvaRate: f.tva_applicable, totalHT: f.total_ht,
        })),
        subtotalHT, totalTTC,
        acomptesEnabled, acomptes,
        notes: notes ?? null, sourceDevisRef: null,
        signatureData, attachedRapport, selectedPhotos,
        artisan: artisan ? { id: artisan.id, logo_url: artisan.logo_url as string | null, company_name: artisan.company_name, rm: artisan.rm as string | null, rc_pro: artisan.rc_pro as string | null } : null,
        ptFiscalData,
        svgToImageDataUrl,
        fetchFreshLogo: async () => {
          let logoUrl = (artisan?.logo_url as string) || null
          try {
            const { data: freshA } = await supabase.from('profiles_artisan').select('logo_url').eq('id', artisan?.id).single()
            if (freshA?.logo_url) logoUrl = freshA.logo_url
          } catch { /* use cached */ }
          return logoUrl
        },
      })

      // Auto-sauvegarder le template de settings pour les prochains devis
      if (artisan?.id) {
        try {
          const template = {
            companyStatus, companyRCS, companyCapital,
            insuranceNumber, insuranceName, insuranceCoverage, insuranceType,
            mediatorName, mediatorUrl,
            tvaEnabled, tvaNumber,
            iban, bic,
          }
          localStorage.setItem(`fixit_devis_template_${artisan.id}`, JSON.stringify(template))
        } catch {}
      }

      // Auto-sauvegarder le document dans l'historique à chaque génération PDF
      const data = buildData()
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const existingIdx = docs.findIndex((d: Record<string, unknown>) => d.id && d.id === data.id)
      const docEntry = { ...data, savedAt: new Date().toISOString(), status: 'envoye' as const, sentAt: new Date().toISOString() }
      if (existingIdx >= 0) {
        docs[existingIdx] = docEntry
      } else {
        docs.push(docEntry)
      }
      localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(docs))
      if (artisan?.id) syncDocumentSafe(docEntry as Record<string, unknown>, artisan.id)
      onSave?.(data)

      // Proposer envoi par email ou Vitfix si clientEmail ou booking lié
      if (clientEmail || linkedBookingId) {
        setTimeout(() => {
          setShowSendModal('pdf')
        }, 600)
      }
    } catch (err) {
      console.error('Erreur PDF:', err)
      setSavedMsg(`❌ ${t('devis.pdfErrorTitle')}`)
      setTimeout(() => setSavedMsg(''), 4000)
    } finally {
      setPdfLoading(false)
    }
  }

  const handleValidateAndSend = () => {
    if (!allCompliant) {
      const missing: string[] = []
      if (!compliance.siret) missing.push(t('devis.complianceSiret'))
      if (!compliance.rcs) missing.push(t('devis.complianceRcs'))
      if (!compliance.insurance) missing.push(t('devis.missingInsurance'))
      if (!compliance.client) missing.push(t('devis.missingClientName'))
      if (!compliance.lines) missing.push(t('devis.missingLines'))
      if ('capital' in compliance && !compliance.capital) missing.push(`${t('devis.missingCapital')} ${getStatusLabel(companyStatus, t)})`)
      if ('tvaNumber' in compliance && !compliance.tvaNumber) missing.push(t('devis.missingTvaNumber'))
      setSavedMsg(`❌ ${t('devis.missingInfo')} : ${missing.join(', ')}`)
      setTimeout(() => setSavedMsg(''), 5000)
      return
    }
    setShowSendModal('validate')
  }

  // ─── Save document helper (used by both send methods in validate mode) ───
  const saveAndFinalize = async (mode: 'pdf' | 'validate' | null) => {
    if (mode === 'validate') {
      // Garantir un numéro de document avant la sauvegarde
      if (!docNumberRef.current) await fetchDocNumber().catch(() => {})
      const data = buildData()
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const existingIdx = docs.findIndex((d: Record<string, unknown>) => d.id && d.id === data.id)
      const docEntry = { ...data, savedAt: new Date().toISOString(), status: 'envoye', sentAt: new Date().toISOString() }
      if (existingIdx >= 0) docs[existingIdx] = docEntry
      else docs.push(docEntry)
      localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(docs))
      if (artisan?.id) syncDocumentSafe(docEntry as Record<string, unknown>, artisan.id)
      // Retire le brouillon correspondant (mêmes id ou docNumber) pour éviter les doublons
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const cleanedDrafts = drafts.filter((d: Record<string, unknown>) => {
        if (d.id && data.id && d.id === data.id) return false
        if (d.docNumber && data.docNumber && d.docNumber === data.docNumber) return false
        return true
      })
      localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(cleanedDrafts))
      onSave?.(data)
    }
    setShowSendModal(null)
    if (mode === 'validate') onBack()
  }

  // ─── Send via Email (Resend avec PDF en pièce jointe) ───
  const [sendingEmail, setSendingEmail] = useState(false)
  const handleSendViaEmail = async () => {
    const currentMode = showSendModal
    if (!clientEmail) {
      setSavedMsg(`❌ ${t('devis.sendError')} : email client manquant`)
      setTimeout(() => setSavedMsg(''), 4000)
      return
    }
    setSendingEmail(true)
    try {
      const { generateDevisPdfV2 } = await import('@/lib/pdf/devis-generator-v2')
      const fresh = await freshArtisanData()
      const input = getV2InputParams({
        logoUrl: fresh.freshLogoUrl,
        insName: fresh.freshInsuranceName,
        insNumber: fresh.freshInsuranceNumber,
        insCoverage: fresh.freshInsuranceCoverage,
        insType: fresh.freshInsuranceType,
      })
      const numero = await fetchDocNumber()
      input.devis.numero = numero
      const pdf = await generateDevisPdfV2(input)
      // jsPDF: output base64 sans le préfixe data:
      const pdfBase64 = pdf.output('datauristring').split(',')[1]
      const totalVal = tvaEnabled ? totalTTC : subtotalHT
      // Montant écrit dans la langue du PDF joint, comme le message (« 1 234,50 € TTC », « 1.234,50 € c/ IVA »).
      const langueEmail: Locale = input.locale === 'pt' ? 'pt' : 'fr'
      const tEmail = traducteurPour(langueEmail)
      const totalStr = `${getLocaleFormats(langueEmail).currencyFormat(totalVal)} ${tvaEnabled ? tEmail('devis.ttc') : tEmail('devis.ht')}`
      const headers = await getAuthHeaders()
      const res = await fetch('/api/devis/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          to: clientEmail,
          docType,
          docNumber: numero,
          docTitle,
          totalStr,
          clientName,
          companyName,
          companyPhone,
          pdfBase64,
          // Langue du PDF joint (04/12/2026) : objet et message de l'e-mail dans cette langue.
          langue: langueEmail,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err?.error || `Erreur serveur ${res.status}`)
      }
      setSavedMsg(`✅ Email envoyé à ${clientEmail}`)
      setTimeout(() => setSavedMsg(''), 3000)
      saveAndFinalize(currentMode)
    } catch (err) {
      console.error('Erreur envoi email:', err)
      setSavedMsg(`❌ ${t('devis.sendError')} : ${err instanceof Error ? err.message : String(err)}`)
      setTimeout(() => setSavedMsg(''), 5000)
    } finally {
      setSendingEmail(false)
    }
  }

  // ─── Enregistrer sans envoyer (sauvegarde en "envoyé" sans action) ───
  const handleSaveOnly = async () => {
    const currentMode = showSendModal
    await saveAndFinalize(currentMode)
    setSavedMsg(`✅ ${docType === 'devis' ? 'Devis' : 'Facture'} enregistré sans envoi`)
    setTimeout(() => setSavedMsg(''), 3000)
  }

  /**
   * Message refusé : le brouillon garde le numéro déjà tiré, sinon la prochaine ouverture en prendrait un autre (trou dans la
   * série). Seul le numéro s'écrit : ce formulaire a pu être quitté, et le brouillon corrigé, émis ou supprimé depuis.
   */
  const garderLeNumero = (numero: string) => {
    const cle = `fixit_drafts_${artisan?.id}`
    const brouillons = JSON.parse(localStorage.getItem(cle) || '[]') as Array<Record<string, unknown>>
    const rang = brouillons.findIndex((d) => d.id === docId && !aNumeroDefinitif(d))
    if (rang < 0) return
    brouillons[rang] = { ...brouillons[rang], docNumber: numero }
    localStorage.setItem(cle, JSON.stringify(brouillons))
    if (artisan?.id) void syncDocumentSafe(brouillons[rang], artisan.id)
    onSave?.(brouillons[rang] as unknown as DevisFactureData)
  }

  // ─── Send via Vitfix Channel ───
  const handleSendViaVitfix = async () => {
    if (!linkedBookingId) {
      setSavedMsg(`⚠️ ${t('devis.sendNoBooking')}`)
      setTimeout(() => setSavedMsg(''), 4000)
      return
    }
    const currentMode = showSendModal
    let numero = ''
    setSendingVitfix(true)
    try {
      // Numéro pris avant l'envoi, comme pour l'e-mail : le serveur refuse un devis sans numéro, et l'enregistrement garde
      // celui du message. Sans réseau, le message ne part pas : aucun numéro local.
      numero = await fetchDocNumber(true)
      const headers = await getAuthHeaders()
      const totalVal = tvaEnabled ? totalTTC : subtotalHT
      const totalStr = `${localeFormats.currencyFormat(totalVal)} ${tvaEnabled ? t('devis.ttc') : t('devis.ht')}`
      const typeLabel = docType === 'devis' ? t('devis.emailSubjectDevis') : t('devis.emailSubjectFacture')

      const messageContent = `📄 ${typeLabel} N°${numero} — ${totalStr}`

      const res = await fetch('/api/booking-messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          booking_id: linkedBookingId,
          content: messageContent,
          type: docType === 'devis' ? 'devis_sent' : 'text',
          metadata: docType === 'devis' ? {
            docNumber: numero,
            docTitle,
            totalStr,
            docType,
            prestationDate,
            executionDelayDays,
            executionDelayType,
            artisan_id: artisan?.id,
            companyName,
          } : undefined,
        }),
      })

      if (!res.ok) throw new Error('Erreur envoi')

      setSavedMsg(`✅ ${typeLabel} ${t('devis.sendSuccess')}`)
      setTimeout(() => setSavedMsg(''), 3000)
      saveAndFinalize(currentMode)
    } catch (err) {
      console.error('Erreur envoi Vitfix:', err)
      setSavedMsg(`❌ ${t('devis.sendError')}`)
      setTimeout(() => setSavedMsg(''), 4000)
      if (numero) garderLeNumero(numero)
    } finally {
      setSendingVitfix(false)
    }
  }

  const buildData = (): DevisFactureData => ({
    id: docId,
    docType,
    docNumber: docNumberRef.current || docNumber,
    docTitle,
    // Lien devis → facture conservé à travers l'édition (aligné sur le form BTP).
    sourceDevisNumber: (documentOuvert as { sourceDevisNumber?: string } | undefined)?.sourceDevisNumber,
    sourceDevisId: (documentOuvert as { sourceDevisId?: string } | undefined)?.sourceDevisId,
    companyStatus,
    companyName,
    companySiret,
    companyAddress,
    companyRCS,
    companyCapital,
    companyPhone,
    companyEmail,
    insuranceNumber,
    insuranceName,
    insuranceCoverage,
    insuranceType,
    mediatorName,
    mediatorUrl,
    isHorsEtablissement,
    tvaEnabled,
    tvaNumber,
    clientName,
    clientEmail,
    clientAddress,
    interventionAddress,
    interventionBatiment,
    interventionEtage,
    interventionEspacesCommuns,
    interventionExterieur,
    ordreDeService,
    clientPhone,
    clientSiret,
    clientType: (clientSiret.trim().length > 0 || isProClient) ? 'professionnel' : 'particulier',
    docDate,
    docValidity,
    prestationDate,
    executionDelay,
    executionDelayDays: typeof executionDelayDays === 'number' ? executionDelayDays : 0,
    executionDelayType,
    factureSubType,
    situationNumber,
    situationAvancement,
    paymentMode,
    paymentDue,
    paymentCondition,
    discount,
    // Le PDF imprime l'escompte saisi (France ; le Portugal reste hors de ce lot). Jamais posé
    // sur un document antérieur que l'artisan rouvre sans toucher à l'escompte.
    escompteSurPdf: escompteActif ? true : undefined,
    // Rendu et totaux corrigés (lib/version-rendu.ts) : absent sur un document d'avant la correction.
    versionRendu: champVersionRendu(documentOuvert, versionRendu),
    remiseGlobale,
    iban,
    bic,
    lines,
    materialLines,
    fraisAnnexes,
    customTables: customTables.length > 0 ? customTables : undefined,
    chantierId: chantierId || undefined,
    etapes: lines.some(l => l.etapes?.length) ? lines.flatMap(l => l.etapes || []) : undefined,
    notes,
    acomptesEnabled,
    acomptes: acomptesEnabled && acomptes.length > 0 ? acomptes : undefined,
  })

  // ── Autosave (méthode pro) ── enregistre le brouillon 1,5 s après la dernière
  // modification, en silence. Jamais de saisie perdue. Ignore les docs déjà émis
  // et les formulaires vides.
  // Déclencheur : le contenu que le brouillon enregistre (buildData), et non une liste de champs tenue
  // à la main — elle oubliait les tables personnalisées, les frais annexes, l'adresse, les notes, les
  // acomptes… (saisie perdue si l'artisan quittait sans « Enregistrer »). Le numéro réservé par un
  // aperçu n'est pas une saisie : il ne déclenche rien. Statut lu sur le document ouvert (figé).
  const contenuBrouillon = JSON.stringify({ ...buildData(), docNumber: undefined })
  const saveDraftRef = useRef(handleSaveDraft)
  saveDraftRef.current = handleSaveDraft
  useEffect(() => {
    const st = (documentOuvert as { status?: string } | undefined)?.status
    const isEmitted = !!st && st !== 'brouillon' && st !== 'draft'
    if (isEmitted || !artisan?.id) return
    const hasContent = clientName.trim().length > 0 ||
      [...lines, ...materialLines, ...customTables.flatMap((tbl) => tbl.lines)]
        .some((l) => (l.description || '').trim().length > 0) ||
      fraisAnnexes.some((f) => (f.designation || '').trim().length > 0)
    if (!hasContent) return
    const tmr = setTimeout(() => { saveDraftRef.current({ silent: true }) }, 1500)
    return () => clearTimeout(tmr)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contenuBrouillon])

  // ─── Recent interventions for quick import ───
  const recentBookings = bookings
    .filter(b => b.status === 'confirmed' || b.status === 'completed')
    .slice(0, 10)

  // ─── Locked field style ───
  const lockedFieldClass = 'v22-form-input'
  const lockedFieldStyle: React.CSSProperties = { background: 'var(--v22-bg)', color: 'var(--v22-text-mid)', cursor: 'not-allowed' }
  const normalFieldClass = 'v22-form-input'

  /**
   * Onglets : l'autre type est un autre document, avec son identifiant et sa date. Avec un seul identifiant, le brouillon
   * de devis enregistré masquait la facture émise au rechargement (la liste réunit devis et factures par identifiant).
   */
  const changerDeType = (type: 'devis' | 'facture') => {
    if (type === docType) return
    setDocId(autreDoc.id)
    // Brouillon de devis d'un autre jour : la facture se date du jour (antidatage interdit, initialDocDate).
    setDocDate(autreDoc.date ?? (type === 'facture' ? today : docDate))
    setAutreDoc({ id: docId, date: docDate })
    setDocType(type)
  }

  // Le numéro appartient à la série du type (DEV ou FACT) : un document émis, numéroté, ou dont un PDF ou un envoi attend
  // le numéro, ne change plus de type (25/12/2026). Un devis se facture par « Passer en facture », qui crée la facture à côté.
  const numeroDemande = pdfLoading || sendingEmail || sendingVitfix
  const typeFige = ouvertEmis || !!docNumber || numeroDemande
  /** Onglet de l'autre type quand celui du document est figé : grisé, la raison au survol. */
  const ongletFige = (type: 'devis' | 'facture') => {
    if (!typeFige || docType === type) return {}
    const title = locale === 'pt' ? 'Documento já numerado ou enviado: o tipo já não pode mudar' : 'Document déjà numéroté ou envoyé : son type ne change plus'
    return { disabled: true, title, style: { opacity: 0.5, cursor: 'not-allowed' } }
  }

  // Are legal fields locked? (verified = data comes from official source)
  const isLegalLocked = companyVerified || !!verifiedCompany?.legalForm

  return (
    <div className="devis-create">
      {/* Top bar */}
      <div className="devis-top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '.85rem' }}>
          <button className="devis-back" onClick={onBack}>← {t('devis.back')}</button>
          <div style={{ width: 1, height: 18, background: 'var(--tv-border, #E0E0E0)' }} />
          <span className="devis-top-title">
            {docType === 'devis' ? t('devis.newDevis') : t('devis.newFacture')}
            {docTitle && <span style={{ fontWeight: 400, marginLeft: 8, color: 'var(--tv-text-mid, #999)' }}>— {docTitle}</span>}
          </span>
        </div>
        <div className="devis-top-right" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="devis-doc-tabs">
            <button
              onClick={() => changerDeType('devis')}
              className={`devis-doc-tab ${docType === 'devis' ? 'active' : ''}`}
              {...ongletFige('devis')}
            >
              {t('devis.devisTab')}
            </button>
            <button
              onClick={() => changerDeType('facture')}
              className={`devis-doc-tab ${docType === 'facture' ? 'active' : ''}`}
              {...ongletFige('facture')}
            >
              {t('devis.factureTab')}
            </button>
          </div>
          {docType === 'devis' && onConvertToFacture && (
            <button
              onClick={() => {
                if (!confirm(t('devis.convertConfirm'))) return
                // Devis pas encore émis dont un PDF porte déjà le numéro : enregistré avec lui (la sauvegarde automatique l'ignore).
                if (docNumber && !ouvertEmis) void handleSaveDraft({ silent: true })
                // Même conversion que « Facturer » dans la liste : la facture naît à côté du devis, datée du jour, et prend
                // son numéro FACT à la validation. Elle cite le devis et, sans date de prestation, prend celle du jour.
                const dejaCite = notes.includes('Réf. devis') || notes.includes('Ref. orçamento')
                const reference = docNumber && !dejaCite ? `${locale === 'pt' ? 'Ref. orçamento' : 'Réf. devis'}: ${docNumber}` : ''
                onConvertToFacture({
                  ...buildData(),
                  ...(linkedBookingId ? { linkedBookingId } : {}),
                  prestationDate: prestationDate || today,
                  notes: [reference, notes].filter(Boolean).join('\n'),
                })
              }}
              disabled={numeroDemande}
              className="devis-cta-btn green"
            >
              {t('devis.convertToFacture')}
            </button>
          )}
        </div>
      </div>

      <div style={{ padding: '16px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 16 }}>

          {/* ═══════════ LEFT: FORM ═══════════ */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

            {/* Header */}
            <div className="v22-card">
              <div className="v22-card-head" style={{ borderBottomWidth: 2, borderBottomColor: 'var(--v22-yellow)' }}>
                <span className="v22-card-title" style={{ fontSize: 13 }}>
                  {docType === 'devis' ? t('devis.newDevis') : t('devis.newFacture')}
                </span>
                <span className="v22-card-meta">{docNumber}</span>
              </div>
              <div className="v22-card-body">
                {/* Titre / Objet du document */}
                <div className="v22-form-group">
                  <label className="v22-form-label">
                    {t('devis.titleLabel')} {docType === 'devis' ? t('devis.titleLabelDevis') : t('devis.titleLabelFacture')}
                    <span style={{ color: 'var(--v22-text-muted)', fontWeight: 400, marginLeft: 4 }}>{t('devis.titleHint')}</span>
                  </label>
                  <input
                    type="text"
                    value={docTitle}
                    onChange={e => setDocTitle(e.target.value)}
                    placeholder={t('devis.titlePlaceholder')}
                    className="v22-form-input"
                    style={{ borderColor: 'var(--v22-yellow)', fontWeight: 500 }}
                  />
                </div>

                {/* Legal warning */}
                <div className="v22-alert v22-alert-red devart-conformite" style={{ marginBottom: 12, cursor: 'default' }}>
                  <div>
                    <strong style={{ color: 'var(--v22-red)' }}>{t('devis.legalComplianceTitle')}</strong>
                    <div style={{ fontSize: 11, color: 'var(--v22-red)', marginTop: 2 }}>{t('devis.legalComplianceDesc')}</div>
                  </div>
                </div>

                {/* Quick import — yellow gradient pill (legacy design) */}
                {recentBookings.length > 0 ? (
                  <div className="encadre-doux devart-import" style={{
                    background: 'linear-gradient(90deg, #FFF9E6 0%, var(--tv-primary-light, #FFE082) 100%)',
                    border: '2px solid var(--tv-primary-border, #FFC107)',
                    borderRadius: 12,
                    padding: 14,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13, color: '#333', marginBottom: 8 }}>
                      <span>⚡</span>
                      <span>{t('devis.quickImportTitle')}</span>
                    </div>
                    <div style={{ position: 'relative' }}>
                      <select
                        onChange={(e) => importFromBooking(e.target.value)}
                        disabled={importingBooking}
                        defaultValue=""
                        style={{
                          width: '100%', padding: '10px 12px',
                          border: '2px solid var(--tv-primary-border, #FFC107)', borderRadius: 8,
                          background: '#fff', fontSize: 12, fontFamily: 'inherit',
                          cursor: 'pointer', outline: 'none', color: '#333',
                        }}
                      >
                        <option value="">{t('devis.quickImportPlaceholder')}</option>
                        {recentBookings.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.booking_date} {b.booking_time?.substring(0, 5)} – {b.services?.name || 'Prestation'}{montantAnnonce(b) ? ` – ${formatPrice(montantAnnonce(b))}` : ''}
                          </option>
                        ))}
                      </select>
                      {importingBooking && (
                        <div style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#8B7D00' }}>
                          <span style={{ display: 'inline-block', width: 12, height: 12, border: '2px solid #8B7D00', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.6s linear infinite' }} />
                          {t('devis.loading')}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="v22-alert v22-alert-amber" style={{ cursor: 'default', flexDirection: 'column', alignItems: 'stretch' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <span className="v22-card-title" style={{ textTransform: 'none', fontSize: 12 }}>{t('devis.quickImportTitle')}</span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--v22-amber)', marginBottom: 8 }}>{t('devis.quickImportDesc')}</div>
                    <div className="encadre-doux" style={{ background: 'var(--v22-surface)', borderRadius: 3, padding: 10, textAlign: 'center' }}>
                      <div style={{ fontSize: 12, color: 'var(--v22-amber)' }}>{t('devis.quickImportNone')}</div>
                      <div style={{ fontSize: 11, color: 'var(--v22-text-muted)', marginTop: 4 }}>{t('devis.quickImportNoneHint')}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ─── Section: Entreprise ─── */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.companySection')}</span>
              </div>
              <div className="v22-card-body">
                {/* Verified company banner */}
                {loadingCompany ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'var(--v22-bg)', borderRadius: 3, marginBottom: 12 }}>
                    <span style={{ display: 'inline-block', width: 14, height: 14, border: '2px solid var(--v22-yellow)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.6s linear infinite' }} />
                    <span style={{ fontSize: 11, color: 'var(--v22-text-muted)' }}>{t('devis.loadingCompanyInfo')}</span>
                  </div>
                ) : isLegalLocked ? (
                  <div className="v22-alert v22-alert-green" style={{ marginBottom: 12, cursor: 'default' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <span className="v22-tag v22-tag-green">{t('devis.verifiedDataTitle')}</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--v22-green)' }}>{t('devis.verifiedDataDesc')}</div>
                      {officialLegalForm && (
                        <div className="v22-ref" style={{ marginTop: 4 }}>
                          {t('devis.verifiedDataSource')} : {officialLegalForm} — {localeFormats.taxIdLabel} {companySiret}
                          {companyNafLabel && ` — ${companyNafLabel}`}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="v22-alert v22-alert-amber" style={{ marginBottom: 12, cursor: 'default' }}>
                    <div>
                      <strong style={{ color: 'var(--v22-amber)' }}>{t('devis.unverifiedDataTitle')}</strong>
                      <span style={{ fontSize: 11, color: 'var(--v22-amber)' }}> — {t('devis.unverifiedDataDesc')}</span>
                    </div>
                  </div>
                )}

                {/* Statut juridique — LOCKED if verified */}
                <div className="v22-form-group">
                  <label className="v22-form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {t('devis.legalStatus')} <span style={{ color: 'var(--v22-red)' }}>*</span>
                    {isLegalLocked && <span className="v22-tag v22-tag-green">{t('devis.verified')}</span>}
                  </label>
                  {isLegalLocked ? (
                    <div>
                      <div className={lockedFieldClass} style={{ ...lockedFieldStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontWeight: 500 }}>{officialLegalForm || getStatusLabel(companyStatus, t)}</span>
                        <span className="v22-tag v22-tag-gray devart-pastille">{t('devis.notEditable')}</span>
                      </div>
                      <input type="hidden" value={companyStatus} />
                    </div>
                  ) : (
                    <select value={companyStatus} onChange={(e) => setCompanyStatus(e.target.value)}
                      className={normalFieldClass}>
                      {getCompanyStatuses(locale).map(s => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                  {/* Nom commercial — LOCKED if verified */}
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {t('devis.companyName')} <span style={{ color: 'var(--v22-red)' }}>*</span>
                      {isLegalLocked && <span className="v22-tag v22-tag-green">{t('devis.verified')}</span>}
                    </label>
                    <input type="text" value={companyName}
                      onChange={isLegalLocked ? undefined : (e) => setCompanyName(e.target.value)}
                      readOnly={isLegalLocked}
                      className={lockedFieldClass}
                      style={isLegalLocked ? lockedFieldStyle : undefined} />
                  </div>
                  {/* SIRET — LOCKED if verified */}
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {localeFormats.taxIdLabel} <span style={{ color: 'var(--v22-red)' }}>*</span>
                      {isLegalLocked && <span className="v22-tag v22-tag-green">{t('devis.verified')}</span>}
                    </label>
                    <input type="text" value={companySiret}
                      onChange={isLegalLocked ? undefined : (e) => setCompanySiret(e.target.value)}
                      readOnly={isLegalLocked}
                      placeholder={t('devis.taxIdPlaceholder')}
                      className={lockedFieldClass}
                      style={isLegalLocked ? lockedFieldStyle : undefined} />
                  </div>
                </div>

                {/* SIREN (read-only display if available) */}
                {companySiren && (
                  <div className="v22-form-group">
                    <label className="v22-form-label">SIREN</label>
                    <input type="text" value={companySiren} readOnly className={lockedFieldClass} style={lockedFieldStyle} />
                  </div>
                )}

                {/* Adresse siège social — LOCKED if verified */}
                <div className="v22-form-group">
                  <label className="v22-form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {t('devis.headOfficeAddress')} <span style={{ color: 'var(--v22-red)' }}>*</span>
                    {isLegalLocked && <span className="v22-tag v22-tag-green">{t('devis.verified')}</span>}
                  </label>
                  <input type="text" value={companyAddress}
                    onChange={isLegalLocked ? undefined : (e) => setCompanyAddress(e.target.value)}
                    readOnly={isLegalLocked}
                    className={lockedFieldClass}
                    style={isLegalLocked ? lockedFieldStyle : undefined} />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.registryNumber')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <input type="text" value={companyRCS} onChange={(e) => setCompanyRCS(e.target.value)}
                      placeholder={t('devis.registryPlaceholder')}
                      className={normalFieldClass} />
                  </div>
                  {isSocieteStatus(companyStatus, locale) && (
                    <div className="v22-form-group" style={{ marginBottom: 0 }}>
                      <label className="v22-form-label">{t('devis.shareCapital')}</label>
                      <input type="text" value={companyCapital} onChange={(e) => setCompanyCapital(e.target.value)}
                        placeholder={t('devis.shareCapitalPlaceholder')}
                        className={normalFieldClass} />
                    </div>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.phone')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <input type="tel" value={companyPhone} onChange={(e) => setCompanyPhone(e.target.value)}
                      className={normalFieldClass} />
                  </div>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.email')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <input type="email" value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)}
                      className={normalFieldClass} />
                  </div>
                </div>

              </div>
            </div>

            {/* ─── Section: Assurance & Médiation ─── */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.insuranceMediationSection')}</span>
              </div>
              <div className="v22-card-body">
                {/* Assurance décennale / RC Pro */}
                <div className="v22-alert v22-alert-blue" style={{ marginBottom: 12, cursor: 'default' }}>
                  <div>
                    <strong style={{ color: '#1D4ED8', fontSize: 12 }}>{t('devis.insuranceMandatoryTitle')}</strong>
                    <div style={{ fontSize: 11, color: '#1D4ED8', marginTop: 2 }}>{t('devis.insuranceMandatoryDesc')}</div>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10, marginBottom: 12 }}>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.insuranceType')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <select value={insuranceType} onChange={(e) => setInsuranceType(e.target.value as 'rc_pro' | 'decennale' | 'both')}
                      className={normalFieldClass}>
                      <option value="rc_pro">{t('devis.insuranceRcPro')}</option>
                      <option value="decennale">{t('devis.insuranceDecennale')}</option>
                      <option value="both">{t('devis.insuranceBoth')}</option>
                    </select>
                  </div>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.insuranceName')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <input type="text" value={insuranceName} onChange={(e) => setInsuranceName(e.target.value)}
                      placeholder={t('devis.insuranceNamePlaceholder')}
                      className={normalFieldClass} />
                  </div>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.insuranceContractNumber')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <input type="text" value={insuranceNumber} onChange={(e) => setInsuranceNumber(e.target.value)}
                      placeholder={t('devis.insuranceContractPlaceholder')}
                      className={normalFieldClass} />
                  </div>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.insuranceCoverage')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <input type="text" value={insuranceCoverage} onChange={(e) => setInsuranceCoverage(e.target.value)}
                      placeholder={t('devis.insuranceCoveragePlaceholder')}
                      className={normalFieldClass} />
                  </div>
                </div>

                {/* Médiateur de la consommation */}
                <div className="v22-alert v22-alert-purple" style={{ marginBottom: 12, cursor: 'default' }}>
                  <div>
                    <strong style={{ color: '#7C3AED', fontSize: 12 }}>{t('devis.mediatorTitle')}</strong>
                    <div style={{ fontSize: 11, color: '#7C3AED', marginTop: 2 }}>{t('devis.mediatorDesc')}</div>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.mediatorName')}</label>
                    <input type="text" value={mediatorName} onChange={(e) => setMediatorName(e.target.value)}
                      placeholder={t('devis.mediatorNamePlaceholder')}
                      className={normalFieldClass} />
                  </div>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.mediatorUrl')}</label>
                    <input type="text" value={mediatorUrl} onChange={(e) => setMediatorUrl(e.target.value)}
                      placeholder={t('devis.mediatorUrlPlaceholder')}
                      className={normalFieldClass} />
                  </div>
                </div>
              </div>
            </div>

            {/* ─── Section: TVA ─── */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.taxConfigSection')}</span>
              </div>
              <div className="v22-card-body">
                <div className="encadre-doux" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: 'var(--v22-bg)', borderRadius: 3, marginBottom: 12 }}>
                  <button
                    onClick={() => {
                      const next = !tvaEnabled
                      setTvaEnabled(next)
                      const rate = next ? tauxTvaParDefaut(localeTva(locale)) : 0
                      setLines(prev => prev.map(l => ligneAuTaux(l, rate, prixTtcPreremplis.current)))
                    }}
                    className={`v22-toggle ${tvaEnabled ? 'v22-toggle-on' : 'v22-toggle-off'}`}
                  >
                    <div className={`v22-toggle-knob ${tvaEnabled ? 'v22-toggle-knob-on' : 'v22-toggle-knob-off'}`} />
                  </button>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 12 }}>{tvaEnabled ? t('devis.taxEnabled') : t('devis.taxDisabled')}</div>
                    <div style={{ fontSize: 11, color: 'var(--v22-text-muted)' }}>
                      {tvaEnabled ? t('devis.taxEnabledDesc') : t('devis.taxDisabledDesc')}
                    </div>
                  </div>
                </div>
                {isSmallBusinessStatus(companyStatus, locale) && (
                  <div className={tvaEnabled ? 'v22-tag v22-tag-amber devart-tva-mention' : 'v22-tag v22-tag-green devart-tva-mention'} style={{ display: 'block', padding: '6px 10px', fontSize: 11, marginBottom: 12 }}>
                    {tvaEnabled ? t('devis.taxThresholdWarning') : t('devis.taxExemptInfo')}
                  </div>
                )}
                {tvaEnabled && (
                  <div className="v22-form-group">
                    <label className="v22-form-label">{t('devis.taxNumberLabel')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <input type="text" value={tvaNumber} onChange={(e) => setTvaNumber(e.target.value)}
                      placeholder={t('devis.taxNumberPlaceholder')}
                      className={normalFieldClass} />
                  </div>
                )}
              </div>
            </div>

            {/* ─── Section: Client ─── */}
            <div className="v22-card">
              <div className="v22-card-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="v22-card-title">{t('devis.clientSection')}</span>
                <button type="button" className="pastille-ronde" onClick={openClientPicker}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, border: '1px solid var(--v22-border)', background: 'var(--v22-bg)', fontSize: 12, fontWeight: 500, cursor: 'pointer', color: 'var(--v22-primary)' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>
                  Ajouter client depuis base client
                </button>
              </div>
              <div className="v22-card-body">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.clientName')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <input type="text" value={clientName} onChange={(e) => setClientName(e.target.value)}
                      placeholder={t('devis.clientNamePlaceholder')}
                      className={normalFieldClass} />
                  </div>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.clientEmail')}</label>
                    <input type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)}
                      placeholder={locale === 'pt' ? 'maria.silva@example.com' : 'marie.dubois@example.com'}
                      className={normalFieldClass} />
                  </div>
                </div>
                <div className="v22-form-group">
                  <label className="v22-form-label">{t('devis.clientAddress')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                  <input type="text" value={clientAddress} onChange={(e) => setClientAddress(e.target.value)}
                    placeholder={t('devis.clientAddressPlaceholder')}
                    className={normalFieldClass} />
                </div>
                {/* Lieu d'intervention — tous types de clients */}
                <div className="v22-form-group" style={{ background: 'var(--v22-bg-alt, #f9fafb)', borderRadius: 10, padding: 12, border: '1px solid var(--v22-border)' }}>
                    <label className="v22-form-label" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                      Lieu d&apos;intervention
                      {isProClient && <span className="v22-tag v22-tag-amber devart-pastille">Client pro</span>}
                    </label>
                    {/* Dropdown natif + bouton Éditer pour saisie libre */}
                    {selectedClientInterventionAddresses.length > 0 && !editingInterventionManually ? (
                      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                        <select
                          value={interventionAddress}
                          onChange={(e) => setInterventionAddress(e.target.value)}
                          className={normalFieldClass}
                          style={{ flex: 1 }}
                        >
                          <option value="">-- Sélectionner un lieu enregistré --</option>
                          {selectedClientInterventionAddresses.map(addr => {
                            const combined = addr.label && addr.address ? `${addr.label}, ${addr.address}` : (addr.address || addr.label)
                            return (
                              <option key={addr.id} value={combined}>
                                {combined}
                              </option>
                            )
                          })}
                        </select>
                        <button
                          type="button"
                          onClick={() => setEditingInterventionManually(true)}
                          className="v22-btn v22-btn-sm"
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          ✏️ Éditer
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                        <input
                          type="text"
                          value={interventionAddress}
                          onChange={(e) => setInterventionAddress(e.target.value)}
                          placeholder="Ex: Résidence Le Mail, 15 rue des Lilas, 13001 Marseille"
                          className={normalFieldClass}
                          style={{ flex: 1 }}
                          autoFocus={editingInterventionManually}
                        />
                        {selectedClientInterventionAddresses.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setEditingInterventionManually(false)}
                            className="v22-btn v22-btn-sm"
                            style={{ whiteSpace: 'nowrap' }}
                          >
                            ↩ Liste
                          </button>
                        )}
                      </div>
                    )}
                    {/* Bâtiment + Étage */}
                    <div style={{ display: 'flex', gap: 10 }}>
                      <div style={{ flex: 1 }}>
                        <label className="v22-form-label" style={{ fontSize: 11, marginBottom: 3 }}>Bâtiment</label>
                        <input type="text" value={interventionBatiment} onChange={(e) => setInterventionBatiment(e.target.value)}
                          placeholder="Ex: B"
                          className={normalFieldClass}
                          style={{ textAlign: 'center' }} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label className="v22-form-label" style={{ fontSize: 11, marginBottom: 3 }}>Étage</label>
                        <input type="text" value={interventionEtage} onChange={(e) => setInterventionEtage(e.target.value)}
                          placeholder="Ex: 6"
                          className={normalFieldClass}
                          style={{ textAlign: 'center' }} />
                      </div>
                    </div>
                    {/* Espaces communs + Extérieur */}
                    <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                      <div style={{ flex: 1 }}>
                        <label className="v22-form-label" style={{ fontSize: 11, marginBottom: 3 }}>Espaces communs</label>
                        <input type="text" value={interventionEspacesCommuns} onChange={(e) => setInterventionEspacesCommuns(e.target.value)}
                          placeholder="Ex: Hall, cage d'escalier"
                          className={normalFieldClass} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label className="v22-form-label" style={{ fontSize: 11, marginBottom: 3 }}>Extérieur</label>
                        <input type="text" value={interventionExterieur} onChange={(e) => setInterventionExterieur(e.target.value)}
                          placeholder="Ex: Parking, jardin"
                          className={normalFieldClass} />
                      </div>
                    </div>
                    <div className="aide-champ" style={{ fontSize: 10, color: 'var(--v22-text-muted)', marginTop: 6 }}>
                      Adresse du chantier si différente du siège social du client
                    </div>
                    {isProClient && docType === 'facture' && (
                      <div style={{ marginTop: 10 }}>
                        <label className="v22-form-label" style={{ fontSize: 11, marginBottom: 3 }}>Ordre de service</label>
                        <input type="text" value={ordreDeService} onChange={(e) => setOrdreDeService(e.target.value)}
                          placeholder="N° ordre de service / bon de commande"
                          className={normalFieldClass} />
                      </div>
                    )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.clientPhone')}</label>
                    <input type="tel" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)}
                      placeholder={t('devis.clientPhonePlaceholder')}
                      className={normalFieldClass} />
                  </div>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.clientTaxId')}</label>
                    <input type="text" value={clientSiret} onChange={(e) => setClientSiret(e.target.value)}
                      placeholder={t('devis.clientTaxIdPlaceholder')}
                      className={normalFieldClass} />
                  </div>
                </div>
              </div>
            </div>

            {/* ─── Modal: Sélection client depuis base ─── */}
            {showClientPicker && (
              <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
                onClick={(e) => { if (e.target === e.currentTarget) setShowClientPicker(false) }}>
                <div style={{ background: 'var(--v22-card-bg, #fff)', borderRadius: 14, width: '100%', maxWidth: 520, maxHeight: '80vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
                  <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--v22-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Sélectionner un client</h3>
                    <button type="button" onClick={() => setShowClientPicker(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, lineHeight: 1, color: 'var(--v22-text-muted)' }}>&times;</button>
                  </div>
                  <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--v22-border)' }}>
                    <input type="text" value={clientDbSearch} onChange={(e) => setClientDbSearch(e.target.value)}
                      placeholder="Rechercher par nom, email, SIRET..."
                      autoFocus
                      className={normalFieldClass}
                      style={{ width: '100%' }} />
                  </div>
                  <div style={{ flex: 1, overflow: 'auto', padding: '8px 12px' }}>
                    {clientDbLoading ? (
                      <div style={{ textAlign: 'center', padding: 20, color: 'var(--v22-text-muted)' }}>Chargement...</div>
                    ) : (() => {
                      const searchLower = clientDbSearch.toLowerCase()
                      const filteredClients = clientDbList.filter(c => {
                        if (!clientDbSearch) return true
                        return [c.name, c.email, c.phone, c.siret, c.mainAddress || c.address].filter(Boolean).some(v => String(v).toLowerCase().includes(searchLower))
                      })
                      if (filteredClients.length === 0) return <div style={{ textAlign: 'center', padding: 20, color: 'var(--v22-text-muted)' }}>Aucun client trouvé</div>
                      return filteredClients.map(c => {
                        const isPro = Boolean(c.siret?.trim()) || ['syndic', 'professionnel', 'societe', 'conciergerie', 'agence_immobiliere', 'promoteur', 'architecte', 'collectivite', 'association', 'artisan_sous_traitant'].includes(c.type || '')
                        return (
                          <button key={c.id} type="button" className="fen-rapide-bloc" onClick={() => selectClientFromDb(c)}
                            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--v22-border)', background: 'var(--v22-bg)', marginBottom: 6, cursor: 'pointer', transition: 'background 0.15s' }}
                            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--v22-bg-hover, #f3f4f6)')}
                            onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--v22-bg)')}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontWeight: 600, fontSize: 14 }}>{c.name}</span>
                              {isPro && <span className="v22-tag v22-tag-amber devart-pastille" style={{ fontSize: 10 }}>{c.type === 'syndic' ? 'Syndic' : 'Pro'}</span>}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--v22-text-muted)', marginTop: 2 }}>
                              {[c.email, c.phone, c.siret ? `SIRET: ${c.siret}` : null].filter(Boolean).join(' · ')}
                            </div>
                            {(c.mainAddress || c.address) && (
                              <div style={{ fontSize: 11, color: 'var(--v22-text-muted)', marginTop: 2 }}>{c.mainAddress || c.address}</div>
                            )}
                            {c.interventionAddresses && c.interventionAddresses.length > 0 && (
                              <div style={{ fontSize: 11, color: 'var(--v22-primary)', marginTop: 2 }}>
                                {c.interventionAddresses.length} lieu{c.interventionAddresses.length > 1 ? 'x' : ''} d&apos;intervention enregistré{c.interventionAddresses.length > 1 ? 's' : ''}
                              </div>
                            )}
                          </button>
                        )
                      })
                    })()}
                  </div>
                </div>
              </div>
            )}

            {/* ─── Section: Document Info ─── */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.docInfoSection')}</span>
              </div>
              <div className="v22-card-body">
                {/* Sous-type facture (méthode pro 2026) — visible uniquement
                    en mode facture. Trois cas légalement distincts :
                    standard / acompte / situation BTP. */}
                {docType === 'facture' && (
                  <div className="v22-form-group" style={{ marginBottom: 12 }}>
                    <label className="v22-form-label">{t('devis.factureSubTypeLabel')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                      {(['standard', 'acompte', 'situation'] as const).map((st) => {
                        const labelKey = st === 'standard' ? 'factureSubTypeStandard' : st === 'acompte' ? 'factureSubTypeAcompte' : 'factureSubTypeSituation'
                        const hintKey = st === 'standard' ? 'factureSubTypeStandardHint' : st === 'acompte' ? 'factureSubTypeAcompteHint' : 'factureSubTypeSituationHint'
                        const isActive = factureSubType === st
                        return (
                          <button
                            key={st}
                            type="button"
                            className="fen-rapide-bloc"
                            onClick={() => setFactureSubType(st)}
                            style={{
                              padding: '10px 12px',
                              borderRadius: 8,
                              border: `1.5px solid ${isActive ? 'var(--tv-primary, var(--v22-yellow, #FFC107))' : 'var(--v22-border, #E0E0E0)'}`,
                              background: isActive ? 'var(--tv-primary-bg, rgba(255, 193, 7, 0.08))' : '#fff',
                              cursor: 'pointer',
                              textAlign: 'left',
                              fontSize: 12,
                              fontWeight: isActive ? 700 : 500,
                              color: isActive ? '#111' : '#444',
                            }}
                          >
                            <div style={{ marginBottom: 3 }}>{t(`devis.${labelKey}`)}</div>
                            <div className="aide-champ" style={{ fontSize: 10, fontWeight: 400, color: 'var(--v22-text-muted, #999)', lineHeight: 1.35 }}>{t(`devis.${hintKey}`)}</div>
                          </button>
                        )
                      })}
                    </div>
                    {factureSubType === 'situation' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
                        <div>
                          <label className="v22-form-label" style={{ fontSize: 11, marginBottom: 3 }}>{t('devis.situationNumberLabel')}</label>
                          <input
                            type="number"
                            min={1}
                            value={situationNumber ?? ''}
                            onChange={(e) => setSituationNumber(e.target.value ? parseInt(e.target.value, 10) : undefined)}
                            placeholder={t('devis.situationNumberPlaceholder')}
                            className={normalFieldClass}
                          />
                        </div>
                        <div>
                          <label className="v22-form-label" style={{ fontSize: 11, marginBottom: 3 }}>{t('devis.situationAvancementLabel')}</label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={situationAvancement ?? ''}
                            onChange={(e) => setSituationAvancement(e.target.value ? parseFloat(e.target.value) : undefined)}
                            placeholder={t('devis.situationAvancementPlaceholder')}
                            className={normalFieldClass}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.issueDate')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)}
                      className={normalFieldClass} />
                    {docType === 'facture' && <div className="aide-champ" style={{ fontSize: 10, color: 'var(--v22-text-muted)', marginTop: 3 }}>{t('devis.issueDateFactureHint')}</div>}
                  </div>
                  {docType === 'devis' && (
                    <div className="v22-form-group" style={{ marginBottom: 0 }}>
                      <label className="v22-form-label">{t('devis.validityDays')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                      <input type="number" value={docValidity} onChange={(e) => setDocValidity(parseInt(e.target.value) || 30)}
                        className={normalFieldClass} />
                    </div>
                  )}
                  {docType === 'facture' && (
                    <div className="v22-form-group" style={{ marginBottom: 0 }}>
                      <label className="v22-form-label">{t('devis.prestationDate')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                      <input type="date" value={prestationDate} onChange={(e) => setPrestationDate(e.target.value)}
                        className={normalFieldClass} />
                      <div className="aide-champ" style={{ fontSize: 10, color: 'var(--v22-text-muted)', marginTop: 3 }}>{t('devis.prestationDateHint')}</div>
                    </div>
                  )}
                </div>
                {docType === 'devis' && (
                  <div className="v22-form-group">
                    {/* Début des travaux sur un devis (03/12/2026) : libellé et aide traduits, ils restaient en français sur /pt. */}
                    <label className="v22-form-label" htmlFor="devis-date-debut">{t('devis.startDate')}</label>
                    <input id="devis-date-debut" type="date" value={prestationDate} onChange={(e) => setPrestationDate(e.target.value)}
                      className={normalFieldClass} />
                    <div className="aide-champ" style={{ fontSize: 11, color: 'var(--v22-text-muted)', marginTop: 4 }}>{t('devis.startDateHint')}</div>
                  </div>
                )}
                {docType === 'devis' && (
                  <div className="v22-form-group">
                    <label className="v22-form-label">{t('devis.executionDelay')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input type="number" min="0" value={executionDelayDays || ''} onChange={(e) => {
                        const v = parseInt(e.target.value) || 0
                        setExecutionDelayDays(v)
                        setExecutionDelay(`${v} jour${v > 1 ? 's' : ''} ${executionDelayType === 'ouvres' ? 'ouvrés' : 'calendaires'}`)
                      }}
                        placeholder="Nb"
                        className={normalFieldClass}
                        style={{ width: 70, textAlign: 'center' }} />
                      <select value={executionDelayType} onChange={(e) => {
                        const t = e.target.value as 'ouvres' | 'calendaires'
                        setExecutionDelayType(t)
                        if (executionDelayDays > 0) setExecutionDelay(`${executionDelayDays} jour${executionDelayDays > 1 ? 's' : ''} ${t === 'ouvres' ? 'ouvrés' : 'calendaires'}`)
                      }}
                        className={normalFieldClass}
                        style={{ flex: 1 }}>
                        <option value="ouvres">{t('devis.workingDays')}</option>
                        <option value="calendaires">{t('devis.calendarDays')}</option>
                      </select>
                    </div>
                    {executionDelayDays > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--v22-text-muted)', marginTop: 4 }}>→ {executionDelay} {t('devis.afterAcceptance')}</div>
                    )}
                  </div>
                )}

                {/* Toggle droit de rétractation (devis uniquement) */}
                {docType === 'devis' && (
                  <div className="v22-alert v22-alert-orange" style={{ cursor: 'default' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <button
                        type="button"
                        onClick={() => setIsHorsEtablissement(!isHorsEtablissement)}
                        className={`v22-toggle ${isHorsEtablissement ? 'v22-toggle-on-orange' : 'v22-toggle-off'}`}
                      >
                        <div className={`v22-toggle-knob ${isHorsEtablissement ? 'v22-toggle-knob-on' : 'v22-toggle-knob-off'}`} />
                      </button>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 12, color: '#9A3412' }}>
                          {isHorsEtablissement ? t('devis.withdrawalRightEnabled') : t('devis.withdrawalRightDisabled')}
                        </div>
                        <div style={{ fontSize: 11, color: '#EA580C', marginTop: 2 }}>
                          {isHorsEtablissement
                            ? t('devis.withdrawalRightEnabledDesc')
                            : t('devis.withdrawalRightDisabledDesc')}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ─── Section: Prestations ─── */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.prestationsSection')}</span>
              </div>
              <div className="v22-card-body" style={{ padding: 0 }}>
                {/* Table */}
                <div style={{ overflowX: 'auto' }}>
                  <table className="v22-devis-table" style={{ minWidth: 600, tableLayout: 'fixed', width: '100%' }}>
                    <thead>
                      <tr>
                        <th style={{ width: remiseDisponible ? '25%' : '30%', overflow: 'hidden' }}>{t('devis.designation')}</th>
                        <th style={{ width: remiseDisponible ? '7%' : '8%' }}>{t('devis.qty')}</th>
                        <th style={{ width: '10%' }}>{t('devis.unit')}</th>
                        <th style={{ width: remiseDisponible ? '13%' : '14%' }}>{tvaEnabled ? `${t('devis.unitPrice')} ${t('devis.ht')}` : `${t('devis.unitPrice')} ${t('devis.ttc')}`}</th>
                        {remiseDisponible && <th style={{ width: '12%' }} title="Remise sur la ligne, en % ou en €">Remise</th>}
                        <th style={{ width: remiseDisponible ? '8%' : '10%' }}>{localeFormats.taxLabel} %</th>
                        <th style={{ width: remiseDisponible ? '13%' : '14%' }}>{tvaEnabled ? `${t('devis.total')} ${t('devis.ht')}` : `${t('devis.total')} ${t('devis.ttc')}`}</th>
                        <th style={{ width: remiseDisponible ? '6%' : '8%' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line) => (
                        <tr key={line.id} style={{ verticalAlign: 'top' }}>
                          <td style={{ verticalAlign: 'top' }}>
                            {line.description ? (
                              (() => {
                                // Nettoyer les métadonnées [unit:...|min:...|max:...]
                                const cleaned = line.description.replace(/\s*\[[^\]]*\]/g, '').trim()
                                const parts = cleaned.split('\n')
                                const title = parts[0]
                                const detail = parts.slice(1).join('\n').trim()
                                // Largeur des boutons : 2 × ~26px + gap 4px = 56px de réservation
                                const BTN_W = 56
                                return (
                                  <div>
                                    {/* Ligne titre — pleine largeur */}
                                    <input
                                      type="text"
                                      value={title}
                                      onChange={(e) => {
                                        const newVal = detail ? `${e.target.value}\n${detail}` : e.target.value
                                        updateLine(line.id, 'description', newVal)
                                      }}
                                      className="v22-form-input"
                                      style={{ fontWeight: 600, width: '100%', boxSizing: 'border-box' }}
                                    />
                                    {detail && (
                                      <div style={{ position: 'relative', marginTop: 4 }}>
                                        {/* Rectangle gris description — pleine largeur du td */}
                                        {editingDescLineId === line.id ? (
                                          <textarea
                                            className="devart-desc"
                                            autoFocus
                                            defaultValue={detail}
                                            rows={2}
                                            onBlur={(e) => {
                                              const newDetail = e.target.value.trim()
                                              updateLine(line.id, 'description', newDetail ? `${title}\n${newDetail}` : title)
                                              setEditingDescLineId(null)
                                            }}
                                            style={{
                                              width: '100%', boxSizing: 'border-box',
                                              padding: '4px 8px', paddingRight: 56,
                                              background: 'var(--tv-card-bg, #f9fafb)', border: '1px solid var(--tv-border, #93c5fd)',
                                              borderRadius: 4, fontSize: 11, color: 'var(--tv-text-secondary, #374151)',
                                              lineHeight: 1.4, resize: 'vertical', outline: 'none',
                                            }}
                                          />
                                        ) : (
                                          <div className="devart-desc" style={{
                                            width: '100%', boxSizing: 'border-box',
                                            padding: '4px 8px', paddingRight: 56,
                                            background: 'var(--tv-card-bg, #f9fafb)', border: '1px solid #e5e7eb',
                                            borderRadius: 4, fontSize: 11, color: 'var(--tv-text-secondary, #6b7280)',
                                            lineHeight: 1.4,
                                          }}>
                                            {detail}
                                          </div>
                                        )}
                                        {/* Boutons positionnés en absolu à droite — ne poussent pas la largeur */}
                                        <div className="devart-desc-btns" style={{ position: 'absolute', top: 2, right: 2, display: 'flex', gap: 2 }}>
                                          <button
                                            title="Modifier la description"
                                            onClick={() => setEditingDescLineId(editingDescLineId === line.id ? null : line.id)}
                                            style={{
                                              background: editingDescLineId === line.id ? 'var(--tv-primary-bg, #dbeafe)' : '#fff',
                                              border: '1px solid #e5e7eb', borderRadius: 4,
                                              padding: '2px 6px', cursor: 'pointer',
                                              fontSize: 11, color: 'var(--tv-text-secondary, #6b7280)', lineHeight: 1,
                                            }}
                                          >✏️</button>
                                          <button
                                            title="Supprimer la description"
                                            onClick={() => { updateLine(line.id, 'description', title); setEditingDescLineId(null) }}
                                            style={{
                                              background: '#fff', border: '1px solid #e5e7eb',
                                              borderRadius: 4, padding: '2px 6px', cursor: 'pointer',
                                              fontSize: 11, color: 'var(--tv-text-secondary, #9ca3af)', lineHeight: 1,
                                            }}
                                          >✕</button>
                                        </div>
                                      </div>
                                    )}
                                    {/* lineDetail — description complémentaire multi-ligne (parité BTP V3) */}
                                    {line.description.trim() && (
                                      <textarea
                                        className="devart-desc"
                                        value={line.lineDetail || ''}
                                        onChange={(e) => updateLine(line.id, 'lineDetail', e.target.value)}
                                        placeholder="Détail complémentaire (optionnel — apparaît sous le titre dans le PDF)"
                                        rows={2}
                                        style={{
                                          width: '100%', marginTop: 4, padding: '4px 8px',
                                          fontSize: 11, fontStyle: 'italic', color: 'var(--tv-text-secondary, #6b7280)',
                                          background: 'var(--tv-card-bg, #fafafa)', border: '1px solid #e5e7eb',
                                          borderRadius: 4, fontFamily: 'inherit', resize: 'vertical',
                                          minHeight: 28,
                                        }}
                                      />
                                    )}
                                    {/* Étapes — petit bloc gris sous la description (par ligne).
                                        Avant la PR de parité BTP : ce bloc apparaissait uniquement quand
                                        line.etapes.length > 0, donc impossible d'ajouter la 1ère étape sans
                                        passer par un motif catalogue avec template. Maintenant il s'affiche
                                        dès qu'une description est saisie pour donner accès au bouton "+ étape". */}
                                    {line.description.trim() && (
                                      <div className="devart-desc devart-etapes" style={{
                                        marginTop: 4, padding: '4px 8px',
                                        background: 'var(--tv-bg, #f3f4f6)', border: '1px solid #e5e7eb',
                                        borderRadius: 4, fontSize: 11, color: 'var(--tv-text-secondary, #6b7280)', lineHeight: 1.6,
                                      }}>
                                        {(line.etapes || []).length > 0 && [...(line.etapes || [])].sort((a, b) => a.ordre - b.ordre).map((et, i) => (
                                          <div key={et.id} style={{ display: 'flex', gap: 3, alignItems: 'baseline' }}>
                                            <span style={{ color: 'var(--tv-text-mid, #9ca3af)', minWidth: 14 }}>{i+1}.</span>
                                            <input
                                              type="text" value={et.designation}
                                              onChange={(e) => setLines(prev => prev.map(ln => ln.id !== line.id ? ln : { ...ln, etapes: (ln.etapes || []).map(x => x.id === et.id ? {...x, designation: e.target.value} : x) }))}
                                              style={{ flex: 1, fontSize: 11, color: 'var(--tv-text-secondary, #6b7280)', background: 'transparent', border: 'none', outline: 'none', padding: 0 }}
                                            />
                                            <button onClick={() => setLines(prev => prev.map(ln => ln.id !== line.id ? ln : { ...ln, etapes: (ln.etapes || []).filter(x => x.id !== et.id) }))}
                                              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 9, color: 'var(--tv-text-secondary, #d1d5db)', padding: 0 }}>✕</button>
                                          </div>
                                        ))}
                                        <button
                                          disabled={(line.etapes || []).length >= 15}
                                          onClick={() => {
                                            if ((line.etapes || []).length >= 15) return
                                            const newId = `etape_manual_${Date.now()}`
                                            setLines(prev => prev.map(ln => ln.id !== line.id ? ln : { ...ln, etapes: [...(ln.etapes || []), { id: newId, ordre: (ln.etapes || []).length + 1, designation: '' }] }))
                                          }}
                                          style={{ fontSize: 10, color: (line.etapes || []).length >= 15 ? 'var(--tv-text-muted, #9ca3af)' : 'var(--tv-primary, #3B82F6)', background: 'none', border: 'none', cursor: (line.etapes || []).length >= 15 ? 'not-allowed' : 'pointer', padding: '2px 0 0' }}
                                          title={(line.etapes || []).length >= 15 ? 'Maximum 15 étapes par ligne' : 'Ajouter une étape'}
                                        >+ étape{(line.etapes || []).length > 0 ? ` (${(line.etapes || []).length}/15)` : ''}</button>
                                      </div>
                                    )}
                                  </div>
                                )
                              })()
                            ) : (
                              <div>
                                <select
                                  onChange={(e) => selectMotif(line.id, e.target.value)}
                                  className="v22-form-input"
                                  defaultValue=""
                                >
                                  <option value="">{t('devis.selectMotif')}</option>
                                  {services.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name} - {libellePrixCatalogue(s, formatPrice) ?? t('proDash.onQuote')}
                                    </option>
                                  ))}
                                  <option value="custom">{t('devis.freeEntry')}</option>
                                </select>
                                {line.description === '' && (
                                  <input
                                    type="text"
                                    placeholder={t('devis.freeEntryPlaceholder')}
                                    onChange={(e) => updateLine(line.id, 'description', e.target.value)}
                                    className="v22-form-input"
                                    style={{ display: 'none', marginTop: 4 }}
                                  />
                                )}
                              </div>
                            )}
                          </td>
                          <td style={{ verticalAlign: 'top' }}>
                            <DecimalInput
                              value={line.qty || 0}
                              onChangeNumber={(n) => updateLine(line.id, 'qty', n)}
                              format={fmtQty}
                              parse={parseDecimalInput}
                              onBlur={(e) => {
                                // Au blur, forcer minimum > 0 (accepte décimales)
                                const v = parseDecimalInput(e.target.value)
                                if (!v || v <= 0) updateLine(line.id, 'qty', 1)
                              }}
                              className="v22-form-input"
                              style={{ textAlign: 'center' }}
                            />
                          </td>
                          <td style={{ verticalAlign: 'top' }}>
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                              <select
                                value={getSelectValue(line)}
                                onChange={(e) => {
                                  const val = e.target.value
                                  updateLine(line.id, 'unit', val)
                                  if (val !== 'autre') {
                                    // Effacer customUnit si on quitte "autre"
                                    setLines(prev => prev.map(l => l.id === line.id ? { ...l, customUnit: undefined } : l))
                                  }
                                }}
                                className="v22-form-input"
                                style={{ flex: 1, minWidth: 0 }}
                              >
                                {UNITES_DEVIS.map(u => (
                                  <option key={u.value} value={u.value}>{u.label}</option>
                                ))}
                              </select>
                              {getSelectValue(line) === 'autre' && (
                                <input
                                  type="text"
                                  value={line.customUnit || (line.unit !== 'autre' && !UNITE_VALUES.has(line.unit) ? line.unit : '')}
                                  onChange={(e) => {
                                    const v = e.target.value.slice(0, 8)
                                    setLines(prev => prev.map(l => l.id === line.id ? { ...l, unit: 'autre', customUnit: v } : l))
                                  }}
                                  placeholder="Ex: plant, sujet..."
                                  maxLength={8}
                                  className="v22-form-input"
                                  style={{ width: 80, flex: 'none' }}
                                />
                              )}
                            </div>
                          </td>
                          <td style={{ verticalAlign: 'top' }}>
                            <DecimalInput
                              value={line.priceHT || 0}
                              onChangeNumber={(n) => updateLine(line.id, 'priceHT', n)}
                              format={fmtN4}
                              parse={parseDecimalInput4}
                              className="v22-form-input"
                              title="Prix unitaire HT — jusqu'à 4 décimales (norme étude de prix)"
                            />
                          </td>
                          {remiseDisponible && (
                            <td style={{ verticalAlign: 'top' }}>
                              <ChampRemiseLigne
                                remise={line.remise}
                                onChange={(r) => setRemiseLigne(line.id, r)}
                                base={mulMoney(line.qty || 0, line.priceHT || 0)}
                                className="v22-form-input"
                              />
                            </td>
                          )}
                          <td style={{ verticalAlign: 'top' }}>
                            <select
                              value={line.tvaRate}
                              onChange={(e) => updateLine(line.id, 'tvaRate', parseFloat(e.target.value))}
                              disabled={!tvaEnabled}
                              className="v22-form-input"
                              style={{ opacity: !tvaEnabled ? 0.5 : 1 }}
                            >
                              {tauxTvaSelecteur(paysTva, line.tvaRate).map(r => <option key={r} value={r}>{libelleTauxTva(r)}</option>)}
                            </select>
                          </td>
                          <td style={{ verticalAlign: 'top' }}>
                            {lireRemise(line.remise) ? (
                              // Ligne remisée : total calculé (prix × quantité − remise), non saisissable.
                              <div
                                className="v22-form-input"
                                title="Total après remise — modifiez le prix, la quantité ou la remise"
                                style={{ textAlign: 'right', background: 'var(--v22-bg, #FAFAFA)', fontWeight: 600 }}
                              >
                                {fmtN(line.totalHT || 0)}
                              </div>
                            ) : (
                              <DecimalInput
                                value={line.totalHT || 0}
                                onChangeNumber={(newTotal) => {
                                  const qty = line.qty > 0 ? line.qty : 1
                                  const newPrice = newTotal / qty
                                  setLines(prev => prev.map(l => l.id !== line.id ? l : { ...l, priceHT: newPrice, totalHT: newTotal }))
                                }}
                                format={fmtN}
                                parse={parseDecimalInput}
                                className="v22-form-input"
                              />
                            )}
                          </td>
                          <td style={{ verticalAlign: 'top' }}>
                            <button
                              onClick={() => removeLine(line.id)}
                              className="v22-btn v22-btn-danger v22-btn-sm"
                              style={{ width: '100%' }}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ padding: 14, display: 'flex', gap: 8 }}>
                  <button
                    onClick={addLine}
                    className="v22-btn"
                    style={{ flex: 1, border: '1px dashed var(--v22-border-dark)', background: 'var(--v22-surface)' }}
                  >
                    + {t('devis.addLine')}
                  </button>
                  <button
                    onClick={() => setShowReceiptScanner(true)}
                    className="v22-btn devart-scanner"
                    style={{ flex: 1, border: '1px solid var(--tv-primary-border, #FFC107)', background: 'linear-gradient(135deg, var(--tv-primary-bg, #FFF8E1), #FFFDE7)', color: 'var(--tv-primary, #F57F17)', fontWeight: 600 }}
                  >
                    📷 {locale === 'pt' ? 'Digitalizar talão' : 'Scanner ticket'}
                  </button>
                </div>
              </div>
            </div>

            {/* Étapes moved inside prestation table, under description */}

            {/* ─── Section: Matériaux ─── */}
            <div className="v22-card">
              <div className="v22-card-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="v22-card-title">{locale === 'pt' ? 'Materiais' : 'Matériaux'}</span>
                <button
                  onClick={addMaterialLine}
                  className="v22-btn"
                  style={{ border: '1px dashed var(--v22-border-dark)', background: 'var(--v22-surface)', fontSize: 12 }}
                >
                  + {locale === 'pt' ? 'Adicionar' : 'Ajouter'}
                </button>
              </div>
              <div className="v22-card-body" style={{ padding: 0 }}>
                {materialLines.length === 0 ? (
                  <div style={{ padding: '16px 14px', fontSize: 12, color: 'var(--v22-text-muted)', textAlign: 'center' }}>
                    {locale === 'pt' ? 'Nenhum material. Clique em "+ Adicionar".' : 'Aucun matériau. Cliquez sur "+ Ajouter" pour ajouter des fournitures.'}
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="v22-devis-table" style={{ minWidth: 540, tableLayout: 'fixed', width: '100%' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '32%' }}>{locale === 'pt' ? 'Designação' : 'Désignation'}</th>
                          <th style={{ width: '8%' }}>{locale === 'pt' ? 'Qtd' : 'Qté'}</th>
                          <th style={{ width: '10%' }}>{locale === 'pt' ? 'Unidade' : 'Unité'}</th>
                          <th style={{ width: '13%' }}>PU HT</th>
                          {tvaEnabled && <th style={{ width: '8%' }}>{locale === 'pt' ? 'IVA %' : 'TVA %'}</th>}
                          <th style={{ width: '13%' }}>Total HT</th>
                          <th style={{ width: '5%' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {materialLines.map((line) => (
                          <tr key={line.id}>
                            <td><input type="text" className="v22-input" placeholder={locale === 'pt' ? 'Ex: Cimento, areia...' : 'Ex : Ciment, sable...'} value={line.description} onChange={(e) => updateMaterialLine(line.id, 'description', e.target.value)} /></td>
                            <td><DecimalInput value={line.qty || 0} onChangeNumber={(n) => updateMaterialLine(line.id, 'qty', n)} format={fmtQty} parse={parseDecimalInput} className="v22-input" style={{ textAlign: 'center' }} /></td>
                            <td><input type="text" className="v22-input" value={line.unit} onChange={(e) => updateMaterialLine(line.id, 'unit', e.target.value)} style={{ textAlign: 'center' }} /></td>
                            <td><DecimalInput value={line.priceHT || 0} onChangeNumber={(n) => updateMaterialLine(line.id, 'priceHT', n)} format={fmtN4} parse={parseDecimalInput4} className="v22-input" style={{ textAlign: 'right' }} title="Prix unitaire HT — jusqu'à 4 décimales" /></td>
                            {tvaEnabled && (
                              <td><DecimalInput value={line.tvaRate || 0} onChangeNumber={(n) => updateMaterialLine(line.id, 'tvaRate', n)} format={fmtQty} parse={parseDecimalInput} className="v22-input" style={{ textAlign: 'center' }} /></td>
                            )}
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{line.totalHT.toFixed(2)}</td>
                            <td>
                              <button onClick={() => removeMaterialLine(line.id)} className="v22-btn v22-btn-danger v22-btn-sm" style={{ width: '100%' }}>✕</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* ─── Section: Frais Annexes ─── */}
            <div className="v22-card">
              <div className="v22-card-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="v22-card-title">Frais annexes</span>
                <button
                  onClick={addFraisAnnexe}
                  className="v22-btn"
                  style={{ border: '1px dashed var(--v22-border-dark)', background: 'var(--v22-surface)', fontSize: 12 }}
                >
                  + Ajouter
                </button>
              </div>
              <div className="v22-card-body" style={{ padding: 0 }}>
                {fraisAnnexes.length === 0 ? (
                  <div style={{ padding: '16px 14px', fontSize: 12, color: 'var(--v22-text-muted)', textAlign: 'center' }}>
                    Aucun frais annexe. Cliquez sur &quot;+ Ajouter&quot; pour ajouter des frais de déplacement, location, hébergement…
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="v22-devis-table" style={{ minWidth: 640, tableLayout: 'fixed', width: '100%' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '28%' }}>Désignation</th>
                          <th style={{ width: '16%' }}>Catégorie</th>
                          <th style={{ width: '8%' }}>Qté</th>
                          <th style={{ width: '10%' }}>Unité</th>
                          <th style={{ width: '13%' }}>PU HT</th>
                          {tvaEnabled && <th style={{ width: '8%' }}>TVA %</th>}
                          <th style={{ width: '13%' }}>Total HT</th>
                          <th style={{ width: '6%' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {fraisAnnexes.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <input
                                type="text"
                                value={item.designation}
                                onChange={(e) => updateFraisAnnexe(item.id, 'designation', e.target.value)}
                                placeholder="Ex : Trajet chantier"
                                className="v22-form-input"
                              />
                            </td>
                            <td>
                              <select
                                value={item.categorie}
                                onChange={(e) => updateFraisAnnexe(item.id, 'categorie', e.target.value)}
                                className="v22-form-input"
                              >
                                {FRAIS_ANNEXES_CATEGORIES.map(c => (
                                  <option key={c.value} value={c.value}>{c.label}</option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <DecimalInput
                                value={item.quantite || 0}
                                onChangeNumber={(n) => updateFraisAnnexe(item.id, 'quantite', n)}
                                format={fmtQty}
                                parse={parseDecimalInput}
                                className="v22-form-input"
                              />
                            </td>
                            <td>
                              <select
                                value={item.unite}
                                onChange={(e) => updateFraisAnnexe(item.id, 'unite', e.target.value)}
                                className="v22-form-input"
                              >
                                {FRAIS_ANNEXES_UNITES.map(u => (
                                  <option key={u.value} value={u.value}>{u.label}</option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <DecimalInput
                                value={item.prix_unitaire_ht || 0}
                                onChangeNumber={(n) => updateFraisAnnexe(item.id, 'prix_unitaire_ht', n)}
                                format={fmtN}
                                parse={parseDecimalInput}
                                className="v22-form-input"
                              />
                            </td>
                            {tvaEnabled && (
                              <td>
                                <select
                                  value={item.tva_applicable}
                                  onChange={(e) => updateFraisAnnexe(item.id, 'tva_applicable', parseFloat(e.target.value))}
                                  className="v22-form-input"
                                >
                                  {tauxTvaSelecteur(paysTva, item.tva_applicable).map(r => <option key={r} value={r}>{libelleTauxTva(r)}</option>)}
                                </select>
                              </td>
                            )}
                            <td style={{ textAlign: 'right', fontWeight: 600, fontSize: 13, paddingRight: 8 }}>
                              {formatPrice(item.total_ht)}
                            </td>
                            <td>
                              <button
                                onClick={() => removeFraisAnnexe(item.id)}
                                className="v22-btn v22-btn-danger v22-btn-sm"
                                style={{ width: '100%' }}
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={tvaEnabled ? 6 : 5} style={{ textAlign: 'right', fontWeight: 600, fontSize: 12, paddingRight: 8, paddingTop: 8, paddingBottom: 8, color: 'var(--v22-text-mid)' }}>
                            Total frais annexes HT
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, fontSize: 13, paddingRight: 8 }}>
                            {formatPrice(totalFraisAnnexesHT)}
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* ─── Section: Tables custom (parité BTP V3) ──────────────────
                 Permet à l'artisan de créer des blocs de prestations supplé-
                 mentaires renommables, en plus de la table principale, des
                 matériaux et des frais annexes. Chaque table est sauvegardée
                 dans raw_data au save (cf. CustomTable dans lib/devis-types.ts).
                 Le PDF V2 les rend comme des sections distinctes avec leur
                 nom personnalisé (cf. devis-generator-v2 SECTION_LABELS).
            */}
            {customTables.map((tbl) => {
              const tableTotalHT = sumMoney(tbl.lines.map(l => l.totalHT || 0))
              const catEmoji = tbl.category === 'material' ? '🧱' : tbl.category === 'frais' ? '🚚' : '🔧'
              return (
                <div key={tbl.id} className="v22-card">
                  <div className="v22-card-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
                      <span style={{ fontSize: 16 }}>{catEmoji}</span>
                      <input
                        type="text"
                        value={tbl.name}
                        onChange={(e) => updateCustomTableName(tbl.id, e.target.value)}
                        title="Cliquez pour renommer cette table"
                        className="devart-nom-table"
                        style={{
                          flex: 1, fontSize: 14, fontWeight: 700,
                          background: 'transparent', border: '1px dashed transparent',
                          borderRadius: 4, padding: '4px 8px',
                          color: 'var(--v22-text)', fontFamily: 'inherit',
                        }}
                        onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--v22-border)' }}
                        onBlur={(e) => { e.currentTarget.style.borderColor = 'transparent' }}
                      />
                    </div>
                    <button
                      onClick={() => {
                        if (tbl.lines.some(l => l.description.trim() || l.priceHT > 0)) {
                          if (!confirm(`Supprimer définitivement la table « ${tbl.name} » et ses ${tbl.lines.length} ligne(s) ?`)) return
                        }
                        removeCustomTable(tbl.id)
                      }}
                      className="v22-btn v22-btn-danger v22-btn-sm"
                      title="Supprimer cette table"
                    >🗑️ Supprimer</button>
                  </div>
                  <div className="v22-card-body">
                    <table className="devart-table-perso" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr>
                          <th style={{ textAlign: 'left', padding: '6px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--tv-text-secondary, #999)', borderBottom: '2px solid #E8E8E8' }}>Désignation</th>
                          <th style={{ textAlign: 'center', padding: '6px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--tv-text-secondary, #999)', borderBottom: '2px solid #E8E8E8', width: 60 }}>Qté</th>
                          <th style={{ textAlign: 'center', padding: '6px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--tv-text-secondary, #999)', borderBottom: '2px solid #E8E8E8', width: 80 }}>Unité</th>
                          <th style={{ textAlign: 'center', padding: '6px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--tv-text-secondary, #999)', borderBottom: '2px solid #E8E8E8', width: 90 }}>Prix HT</th>
                          {remiseDisponible && <th title="Remise sur la ligne, en % ou en €" style={{ textAlign: 'center', padding: '6px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--tv-text-secondary, #999)', borderBottom: '2px solid #E8E8E8', width: 100 }}>Remise</th>}
                          {tvaEnabled && <th style={{ textAlign: 'center', padding: '6px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--tv-text-secondary, #999)', borderBottom: '2px solid #E8E8E8', width: 60 }}>TVA %</th>}
                          <th style={{ textAlign: 'right', padding: '6px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--tv-text-secondary, #999)', borderBottom: '2px solid #E8E8E8', width: 100 }}>Total HT</th>
                          <th style={{ width: 40, borderBottom: '2px solid #E8E8E8' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {tbl.lines.map(line => (
                          <tr key={line.id}>
                            <td style={{ padding: '6px 4px' }}>
                              <input
                                type="text"
                                value={line.description}
                                onChange={(e) => updateCustomLine(tbl.id, line.id, 'description', e.target.value)}
                                placeholder="Désignation de la prestation…"
                                className="v22-form-input"
                                style={{ fontSize: 12 }}
                              />
                            </td>
                            <td style={{ padding: '6px 4px' }}>
                              <DecimalInput
                                value={line.qty || 0}
                                onChangeNumber={(n) => updateCustomLine(tbl.id, line.id, 'qty', n)}
                                format={fmtQty}
                                parse={parseDecimalInput}
                                placeholder="0"
                                className="v22-form-input"
                                style={{ fontSize: 12, textAlign: 'center' }}
                              />
                            </td>
                            <td style={{ padding: '6px 4px' }}>
                              <select
                                value={line.unit}
                                onChange={(e) => updateCustomLine(tbl.id, line.id, 'unit', e.target.value)}
                                className="v22-form-input"
                                style={{ fontSize: 12 }}
                              >
                                {UNITES_DEVIS.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}
                              </select>
                            </td>
                            <td style={{ padding: '6px 4px' }}>
                              <DecimalInput
                                value={line.priceHT || 0}
                                onChangeNumber={(n) => updateCustomLine(tbl.id, line.id, 'priceHT', n)}
                                format={fmtN4}
                                parse={parseDecimalInput4}
                                placeholder="0"
                                className="v22-form-input"
                                style={{ fontSize: 12, textAlign: 'right' }}
                              />
                            </td>
                            {remiseDisponible && (
                              <td style={{ padding: '6px 4px' }}>
                                <ChampRemiseLigne
                                  remise={line.remise}
                                  onChange={(r) => setRemiseLigneCustom(tbl.id, line.id, r)}
                                  base={mulMoney(line.qty || 0, line.priceHT || 0)}
                                  className="v22-form-input"
                                />
                              </td>
                            )}
                            {tvaEnabled && (
                              <td style={{ padding: '6px 4px' }}>
                                <select
                                  value={line.tvaRate}
                                  onChange={(e) => updateCustomLine(tbl.id, line.id, 'tvaRate', parseFloat(e.target.value))}
                                  className="v22-form-input"
                                  style={{ fontSize: 12 }}
                                >
                                  {/* Portugal : taux portugais (la ligne neuve y part à 23 %) ; France : liste inchangée */}
                                  {(paysTva === 'pt' ? tauxTvaSelecteur('pt', line.tvaRate) : [0, 5.5, 10, 20]).map(r => <option key={r} value={r}>{r}%</option>)}
                                </select>
                              </td>
                            )}
                            <td style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 600, fontSize: 13 }}>
                              {formatPrice(line.totalHT)}
                            </td>
                            <td style={{ padding: '6px 4px' }}>
                              <button
                                onClick={() => removeCustomLine(tbl.id, line.id)}
                                className="v22-btn v22-btn-danger v22-btn-sm"
                                style={{ width: '100%' }}
                                title="Supprimer la ligne"
                              >✕</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={(tvaEnabled ? 5 : 4) + (remiseDisponible ? 1 : 0)} style={{ textAlign: 'right', fontWeight: 600, fontSize: 12, padding: '8px', color: 'var(--v22-text-mid)' }}>
                            Sous-total HT
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, fontSize: 13, padding: '8px' }}>
                            {formatPrice(tableTotalHT)}
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                    <div style={{ marginTop: 8 }}>
                      <button
                        onClick={() => addCustomLine(tbl.id)}
                        className="v22-btn v22-btn-secondary v22-btn-sm"
                        style={{ fontSize: 11 }}
                      >+ Ajouter une ligne</button>
                    </div>
                  </div>
                </div>
              )
            })}

            {/* + Ajouter une table — bouton qui ouvre la modal de création */}
            <div className="v22-card" style={{ padding: 12 }}>
              <button
                onClick={() => setNewCustomTableModal({ open: true, name: '', category: 'labor' })}
                className="v22-btn v22-btn-secondary"
                style={{ width: '100%', fontSize: 13, padding: '10px 16px', border: '1px dashed var(--v22-border)' }}
                title="Créer une nouvelle table de prestations (corps d'état, sous-traitant, autres dépenses, etc.)"
              >+ Ajouter une table de prestations</button>
            </div>

            {/* Modal "+ Ajouter une table" — pattern pro 2026, replace window.prompt */}
            {newCustomTableModal.open && (
              <div
                onClick={() => setNewCustomTableModal({ open: false, name: '', category: 'labor' })}
                style={{
                  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  zIndex: 1000,
                }}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    background: '#fff', borderRadius: 8, padding: 24, width: 420, maxWidth: '90vw',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
                  }}
                >
                  <h3 className="fen-rapide-titre" style={{ margin: 0, marginBottom: 16, fontSize: 16, fontWeight: 700 }}>Nouvelle table de prestations</h3>
                  <div style={{ marginBottom: 12 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--v22-text-mid)' }}>Nom de la table</label>
                    <input
                      type="text"
                      autoFocus
                      value={newCustomTableModal.name}
                      onChange={(e) => setNewCustomTableModal(s => ({ ...s, name: e.target.value }))}
                      placeholder="Ex : TRAVAUX PARTIES COMMUNES (BÂT. A), Corps d'état plomberie, Sous-traitance électricité…"
                      className="v22-form-input"
                      style={{ fontSize: 13 }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newCustomTableModal.name.trim()) {
                          addCustomTable(newCustomTableModal.name, newCustomTableModal.category)
                          setNewCustomTableModal({ open: false, name: '', category: 'labor' })
                        }
                      }}
                    />
                  </div>
                  <div style={{ marginBottom: 16 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--v22-text-mid)' }}>Catégorie (pour l'affichage)</label>
                    <select
                      value={newCustomTableModal.category}
                      onChange={(e) => setNewCustomTableModal(s => ({ ...s, category: e.target.value as 'labor' | 'material' | 'frais' }))}
                      className="v22-form-input"
                      style={{ fontSize: 13 }}
                    >
                      <option value="labor">🔧 Main d'œuvre / prestations</option>
                      <option value="material">🧱 Matériaux / fournitures</option>
                      <option value="frais">🚚 Frais annexes / déplacements</option>
                    </select>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button
                      onClick={() => setNewCustomTableModal({ open: false, name: '', category: 'labor' })}
                      className="v22-btn v22-btn-secondary"
                    >Annuler</button>
                    <button
                      onClick={() => {
                        if (!newCustomTableModal.name.trim()) return
                        addCustomTable(newCustomTableModal.name, newCustomTableModal.category)
                        setNewCustomTableModal({ open: false, name: '', category: 'labor' })
                      }}
                      disabled={!newCustomTableModal.name.trim()}
                      className="v22-btn v22-btn-primary"
                    >Créer la table</button>
                  </div>
                </div>
              </div>
            )}

            {/* ─── Section: Acomptes & Paiement échelonné (Devis only) ─── */}
            {docType === 'devis' && (
              <div className="v22-card">
                <div className="v22-card-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="v22-card-title">{locale === 'pt' ? 'Adiantamentos & Pagamento faseado' : 'Acomptes & Paiement échelonné'}</span>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13 }}>
                    <input type="checkbox" checked={acomptesEnabled} onChange={(e) => {
                      setAcomptesEnabled(e.target.checked)
                      if (e.target.checked && acomptes.length === 0) {
                        setAcomptes([{ id: crypto.randomUUID(), ordre: 1, label: locale === 'pt' ? 'Adiantamento 1' : 'Acompte 1', pourcentage: 0, declencheur: locale === 'pt' ? 'Na assinatura' : 'À la signature' }])
                      }
                    }} />
                    {acomptesEnabled ? 'ON' : 'OFF'}
                  </label>
                </div>
                {acomptesEnabled && (
                  <div className="v22-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {acomptes.map((ac, idx) => {
                      const totalVal = tvaEnabled ? totalTTC : subtotalHT
                      const montant = totalVal * ac.pourcentage / 100
                      return (
                        <div key={ac.id} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px 32px', gap: 8, alignItems: 'center' }}>
                          <select
                            value={ac.declencheur}
                            onChange={(e) => {
                              const updated = [...acomptes]
                              updated[idx] = { ...ac, declencheur: e.target.value }
                              setAcomptes(updated)
                            }}
                            className={normalFieldClass}
                          >
                            <option>{locale === 'pt' ? 'Na assinatura' : 'À la signature'}</option>
                            <option>{locale === 'pt' ? 'No início dos trabalhos' : 'Au démarrage des travaux'}</option>
                            <option>{locale === 'pt' ? 'A meio do projeto' : 'À mi-parcours'}</option>
                            <option>{locale === 'pt' ? 'Na entrega' : 'À la livraison'}</option>
                            <option>{locale === 'pt' ? 'Personalizado' : 'Personnalisé'}</option>
                          </select>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={ac.pourcentage || ''}
                              onChange={(e) => {
                                const updated = [...acomptes]
                                updated[idx] = { ...ac, pourcentage: parseDecimalInput(e.target.value) }
                                setAcomptes(updated)
                              }}
                              className={normalFieldClass}
                              style={{ width: 60, textAlign: 'right' }}
                            />
                            <span style={{ fontSize: 13 }}>%</span>
                          </div>
                          <span className="v22-mono" style={{ fontSize: 13, textAlign: 'right' }}>= {localeFormats.currencyFormat(montant)}</span>
                          <button
                            onClick={() => {
                              const updated = acomptes.filter((_, i) => i !== idx).map((a, i) => ({ ...a, ordre: i + 1, label: `${locale === 'pt' ? 'Adiantamento' : 'Acompte'} ${i + 1}` }))
                              setAcomptes(updated)
                              if (updated.length === 0) setAcomptesEnabled(false)
                            }}
                            className="v22-btn" style={{ padding: '2px 6px', fontSize: 14, color: 'var(--v22-red)' }}
                          >
                            ✕
                          </button>
                        </div>
                      )
                    })}
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      {acomptes.length < 4 ? (
                        <button
                          onClick={() => setAcomptes([...acomptes, { id: crypto.randomUUID(), ordre: acomptes.length + 1, label: `${locale === 'pt' ? 'Adiantamento' : 'Acompte'} ${acomptes.length + 1}`, pourcentage: 0, declencheur: locale === 'pt' ? 'Na entrega' : 'À la livraison' }])}
                          className="v22-btn" style={{ border: '1px dashed var(--v22-border-dark)', background: 'var(--v22-surface)' }}
                        >
                          + {locale === 'pt' ? 'Adicionar adiantamento' : 'Ajouter un acompte'}
                        </button>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--v22-text-muted)' }}>{locale === 'pt' ? 'Máximo 4 adiantamentos atingido' : 'Maximum 4 acomptes atteint'}</span>
                      )}
                      <button
                        onClick={saveEcheancierAsDefault}
                        className="v22-btn"
                        style={{ border: '1px solid var(--v22-border-dark)', background: echeancierSaved ? '#dcfce7' : 'var(--v22-surface)', color: echeancierSaved ? '#16a34a' : 'inherit', fontSize: 12, transition: 'all 0.2s' }}
                      >
                        {echeancierSaved ? '✓ Enregistré !' : '💾 Enregistrer comme défaut'}
                      </button>
                    </div>
                    {(() => {
                      // Tolérance flottante 0.01 — sinon 33,33+33,33+33,34
                      // affiche 99.99 ou 100.00000001 selon les inputs.
                      const totalPctRaw = acomptes.reduce((s, a) => s + a.pourcentage, 0)
                      const totalPct = Math.round(totalPctRaw)
                      const isExact = Math.abs(totalPctRaw - 100) < 0.01
                      const color = isExact ? 'var(--v22-green)' : totalPctRaw > 100.01 ? 'var(--v22-red)' : 'var(--v22-amber)'
                      return (
                        <div style={{ fontSize: 13, fontWeight: 600, color, marginTop: 4 }}>
                          {locale === 'pt' ? 'Total faseado' : 'Total échelonné'} : {totalPct}% {isExact ? '✅' : totalPctRaw > 100.01 ? '❌' : '⚠️'}
                          {totalPctRaw > 100.01 && <div style={{ fontSize: 11, fontWeight: 400, marginTop: 2 }}>{locale === 'pt' ? 'O total dos adiantamentos excede 100%. Ajuste as percentagens.' : 'Le total des acomptes dépasse 100%. Ajustez les pourcentages.'}</div>}
                          {totalPctRaw < 99.99 && totalPctRaw > 0 && <div style={{ fontSize: 11, fontWeight: 400, marginTop: 2 }}>{locale === 'pt' ? `Os ${100 - totalPct}% restantes serão pagos separadamente.` : `Les ${100 - totalPct}% restants seront réglés séparément.`}</div>}
                        </div>
                      )
                    })()}
                  </div>
                )}
              </div>
            )}

            {/* ─── Section: Conditions de paiement (Devis) ─── */}
            {docType === 'devis' && (
              <div className="v22-card">
                <div className="v22-card-head">
                  <span className="v22-card-title">Conditions de paiement</span>
                </div>
                <div className="v22-card-body">
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div className="v22-form-group" style={{ marginBottom: 0 }}>
                      <label className="v22-form-label">Délai de paiement <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                      <select value={paymentCondition} onChange={(e) => setPaymentCondition(e.target.value)}
                        className={normalFieldClass}>
                        <option value={t('devis.paymentCondValues.immediate')}>{t('devis.paymentCondOptions.immediate')}</option>
                        <option value={t('devis.paymentCondValues.30end')}>{t('devis.paymentCondOptions.30end')}</option>
                        <option value={t('devis.paymentCondValues.30date')}>{t('devis.paymentCondOptions.30date')}</option>
                        <option value={t('devis.paymentCondValues.45end')}>{t('devis.paymentCondOptions.45end')}</option>
                        <option value={t('devis.paymentCondValues.60date')}>{t('devis.paymentCondOptions.60date')}</option>
                        <option value={t('devis.paymentCondValues.5050')}>{t('devis.paymentCondOptions.5050')}</option>
                      </select>
                      <div className="aide-champ" style={{ fontSize: 10, color: 'var(--v22-text-muted)', marginTop: 3 }}>Délai légal par défaut : 30 jours (art. L441-10 C. com.)</div>
                    </div>
                    <div className="v22-form-group" style={{ marginBottom: 0 }}>
                      <label className="v22-form-label">Mode de règlement <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                      <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}
                        className={normalFieldClass}>
                        <option value={t('devis.paymentModeOptions.transfer')}>{t('devis.paymentModeOptions.transfer')}</option>
                        <option value={t('devis.paymentModeOptions.card')}>{t('devis.paymentModeOptions.card')}</option>
                        <option value={t('devis.paymentModeOptions.cheque')}>{t('devis.paymentModeOptions.cheque')}</option>
                        <option value={t('devis.paymentModeOptions.cash')}>{t('devis.paymentModeOptions.cash')}</option>
                        <option value={`${t('devis.paymentModeOptions.transfer')} + ${t('devis.paymentModeOptions.cheque')}`}>{t('devis.paymentModeOptions.transferCheque')}</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ─── Section: Payment (Facture only) ─── */}
            {docType === 'facture' && (
              <div className="v22-card">
                <div className="v22-card-head">
                  <span className="v22-card-title">{t('devis.paymentSection')}</span>
                </div>
                <div className="v22-card-body">
                  <div className="v22-alert v22-alert-amber" style={{ marginBottom: 12, cursor: 'default' }}>
                    <div style={{ fontSize: 11, color: 'var(--v22-amber)' }}>{t('devis.paymentSectionDesc')}</div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                    <div className="v22-form-group" style={{ marginBottom: 0 }}>
                      <label className="v22-form-label">{t('devis.paymentCondition')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                      <select value={paymentCondition} onChange={(e) => setPaymentCondition(e.target.value)}
                        className={normalFieldClass}>
                        <option value={t('devis.paymentCondValues.immediate')}>{t('devis.paymentCondOptions.immediate')}</option>
                        <option value={t('devis.paymentCondValues.30end')}>{t('devis.paymentCondOptions.30end')}</option>
                        <option value={t('devis.paymentCondValues.30date')}>{t('devis.paymentCondOptions.30date')}</option>
                        <option value={t('devis.paymentCondValues.45end')}>{t('devis.paymentCondOptions.45end')}</option>
                        <option value={t('devis.paymentCondValues.60date')}>{t('devis.paymentCondOptions.60date')}</option>
                        <option value={t('devis.paymentCondValues.5050')}>{t('devis.paymentCondOptions.5050')}</option>
                      </select>
                    </div>
                    <div className="v22-form-group" style={{ marginBottom: 0 }}>
                      <label className="v22-form-label">{t('devis.paymentMode')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                      <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}
                        className={normalFieldClass}>
                        <option value={t('devis.paymentModeOptions.transfer')}>{t('devis.paymentModeOptions.transfer')}</option>
                        <option value={t('devis.paymentModeOptions.card')}>{t('devis.paymentModeOptions.card')}</option>
                        <option value={t('devis.paymentModeOptions.cheque')}>{t('devis.paymentModeOptions.cheque')}</option>
                        <option value={t('devis.paymentModeOptions.cash')}>{t('devis.paymentModeOptions.cash')}</option>
                        <option value={`${t('devis.paymentModeOptions.transfer')} + ${t('devis.paymentModeOptions.cheque')}`}>{t('devis.paymentModeOptions.transferCheque')}</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                    <div className="v22-form-group" style={{ marginBottom: 0 }}>
                      <label className="v22-form-label">{t('devis.paymentDue')} <span style={{ color: 'var(--v22-red)' }}>*</span></label>
                      <input type="date" value={paymentDue} onChange={(e) => setPaymentDue(e.target.value)}
                        className={normalFieldClass} />
                    </div>
                    <div className="v22-form-group" style={{ marginBottom: 0 }}>
                      <label className="v22-form-label">{t('devis.iban')}</label>
                      <input type="text" value={iban} onChange={(e) => setIban(e.target.value)}
                        placeholder={t('devis.ibanPlaceholder')}
                        className={normalFieldClass} />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                    <div className="v22-form-group" style={{ marginBottom: 0 }}>
                      <label className="v22-form-label">{t('devis.bic')}</label>
                      <input type="text" value={bic} onChange={(e) => setBic(e.target.value)}
                        placeholder={t('devis.bicPlaceholder')}
                        className={normalFieldClass} />
                      <div className="aide-champ" style={{ fontSize: 10, color: 'var(--v22-text-muted)', marginTop: 3 }}>{t('devis.bicHint')}</div>
                    </div>
                  </div>
                  <div className="v22-form-group" style={{ marginBottom: 0 }}>
                    <label className="v22-form-label">{t('devis.discountLabel')}</label>
                    <input type="text" value={discount} onChange={(e) => { setDiscount(e.target.value); setEscompteSurPdf(true) }}
                      placeholder={t('devis.discountPlaceholder')}
                      className={normalFieldClass} />
                  </div>
                </div>
              </div>
            )}

            {/* ─── Section: Notes ─── */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.notesSection')}</span>
              </div>
              <div className="v22-card-body">
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder={t('devis.notesPlaceholder')}
                  className={normalFieldClass}
                  style={{ resize: 'none' }}
                />
              </div>
            </div>

            {/* ─── Section: Joindre un rapport ─── */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.attachReportSection')}</span>
              </div>
              <div className="v22-card-body">
                {availableRapports.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <select
                      value={attachedRapportId || ''}
                      onChange={(e) => setAttachedRapportId(e.target.value || null)}
                      className={normalFieldClass}
                    >
                      <option value="">{t('devis.noReportAttached')}</option>
                      {availableRapports.map(r => (
                        <option key={r.id} value={r.id}>
                          {r.rapportNumber} — {r.interventionDate ? new Date(r.interventionDate).toLocaleDateString(locale === 'pt' ? 'pt-PT' : 'fr-FR') : 'N/D'} — {r.motif || r.clientName || 'Intervention'}
                        </option>
                      ))}
                    </select>
                    {attachedRapport && (
                      <div className="encadre-doux" style={{ background: 'var(--v22-amber-light)', border: '1px solid var(--v22-border)', borderRadius: 3, padding: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                          <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--v22-text)' }}>{attachedRapport.rapportNumber}</span>
                          <span className={`devart-pastille ${
                            attachedRapport.status === 'termine' ? 'v22-tag v22-tag-green' :
                            attachedRapport.status === 'en_cours' ? 'v22-tag v22-tag-yellow' :
                            attachedRapport.status === 'a_reprendre' ? 'v22-tag v22-tag-amber' :
                            'v22-tag v22-tag-gray'
                          }`}>
                            {attachedRapport.status === 'termine' ? t('devis.reportStatus.termine') :
                             attachedRapport.status === 'en_cours' ? t('devis.reportStatus.en_cours') :
                             attachedRapport.status === 'a_reprendre' ? t('devis.reportStatus.a_reprendre') : t('devis.reportStatus.sous_garantie')}
                          </span>
                        </div>
                        {attachedRapport.motif && (
                          <div style={{ fontSize: 12, color: 'var(--v22-amber)', marginBottom: 4 }}>{attachedRapport.motif}</div>
                        )}
                        <div className="v22-ref" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          {attachedRapport.interventionDate && (
                            <span>{new Date(attachedRapport.interventionDate).toLocaleDateString(locale === 'pt' ? 'pt-PT' : 'fr-FR')}
                              {attachedRapport.startTime && ` ${attachedRapport.startTime}`}
                              {attachedRapport.endTime && ` → ${attachedRapport.endTime}`}
                            </span>
                          )}
                          {attachedRapport.siteAddress && <span>{attachedRapport.siteAddress}</span>}
                          {attachedRapport.travaux?.filter(Boolean).length > 0 && (
                            <span>{attachedRapport.travaux.filter(Boolean).length} travaux</span>
                          )}
                        </div>
                        <button
                          onClick={() => setAttachedRapportId(null)}
                          className="v22-btn v22-btn-sm" style={{ marginTop: 8, color: 'var(--v22-red)', borderColor: 'var(--v22-red)' }}
                        >
                          {t('devis.removeReport')}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--v22-text-muted)', fontStyle: 'italic' }}>
                    {t('devis.noReportAvailable')}
                  </div>
                )}
              </div>
            </div>

            {/* ─── Section: Photos chantier ─── */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.attachPhotosSection')}</span>
              </div>
              <div className="v22-card-body">
                <div style={{ fontSize: 11, color: 'var(--v22-text-muted)', marginBottom: 10 }}>
                  {t('devis.attachPhotosDesc')}
                </div>
                {photosLoading ? (
                  <div style={{ fontSize: 12, color: 'var(--v22-text-muted)', fontStyle: 'italic' }}>{t('devis.loadingPhotos')}</div>
                ) : availablePhotos.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {/* Filter by booking if a linked booking exists */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => setSelectedPhotoIds(new Set())}
                        className="v22-btn v22-btn-sm"
                      >
                        {t('devis.deselectAll')} ({selectedPhotoIds.size})
                      </button>
                      {linkedBookingId && (
                        <button
                          type="button"
                          onClick={() => {
                            const bookingPhotos = availablePhotos.filter(p => p.booking_id === linkedBookingId)
                            setSelectedPhotoIds(new Set(bookingPhotos.map(p => p.id)))
                          }}
                          className="v22-btn v22-btn-sm" style={{ background: 'var(--v22-amber-light)', color: 'var(--v22-amber)', borderColor: 'var(--v22-amber)' }}
                        >
                          {t('devis.selectLinkedPhotos')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedPhotoIds(new Set(availablePhotos.map(p => p.id)))}
                        className="v22-btn v22-btn-sm v22-btn-primary"
                      >
                        {t('devis.selectAll')}
                      </button>
                    </div>
                    <div className="devart-photos" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                      {availablePhotos.map((photo) => (
                        <div
                          key={photo.id}
                          onClick={() => togglePhotoSelection(photo.id)}
                          style={{
                            position: 'relative', cursor: 'pointer', borderRadius: 3, overflow: 'hidden',
                            border: selectedPhotoIds.has(photo.id) ? '2px solid var(--v22-yellow)' : '1px solid var(--v22-border)',
                            boxShadow: selectedPhotoIds.has(photo.id) ? '0 0 0 2px var(--v22-yellow-border)' : 'none',
                          }}
                        >
                          <NextImage src={photo.url} alt={photo.label || 'Photo'} width={200} height={80} style={{ width: '100%', height: 70, objectFit: 'cover', display: 'block' }} unoptimized />
                          {selectedPhotoIds.has(photo.id) && (
                            <div style={{ position: 'absolute', top: 3, right: 3, width: 18, height: 18, background: 'var(--v22-yellow)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <span style={{ color: 'var(--v22-text)', fontSize: 10, fontWeight: 700 }}>✓</span>
                            </div>
                          )}
                          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,0.5)', padding: '2px 4px' }}>
                            <div style={{ fontSize: 9, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {photo.taken_at ? new Date(photo.taken_at).toLocaleDateString(locale === 'pt' ? 'pt-PT' : 'fr-FR') : ''}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    {selectedPhotoIds.size > 0 && (
                      <div className="v22-tag v22-tag-amber devart-pastille" style={{ alignSelf: 'flex-start' }}>
                        {selectedPhotoIds.size} {t('devis.photosSelected')}
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--v22-text-muted)', fontStyle: 'italic' }}>
                    {t('devis.noPhotos')}
                  </div>
                )}
              </div>
            </div>

            {/* ─── Legal Mentions ─── */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.legalMentionsLabel')}</span>
              </div>
              <div className="v22-card-body" style={{ background: 'var(--v22-bg)' }}>
                {getLegalMentions().map((m, i) => (
                  <div key={i} className="v22-ref" style={{ marginBottom: 4, lineHeight: 1.6 }}>{m}</div>
                ))}
              </div>
            </div>
          </div>

          {/* ═══════════ RIGHT: SUMMARY PANEL ═══════════ */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, position: 'sticky', top: 16, alignSelf: 'flex-start' }}>
            {/* Totals */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.summary')}</span>
              </div>
              <div className="v22-card-body">
                <div style={{ padding: '.35rem 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#555' }}>
                  <span>{tvaEnabled ? t('devis.subtotalHT') : t('devis.subtotal')}</span>
                  <span style={{ fontWeight: 600 }}>{localeFormats.currencyFormat(sousTotalAffiche)}</span>
                </div>
                {totalFraisAnnexesHT > 0 && (
                  <div style={{ padding: '.35rem 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#555' }}>
                    <span>dont frais annexes HT</span>
                    <span style={{ fontWeight: 600 }}>{localeFormats.currencyFormat(totalFraisAnnexesHT)}</span>
                  </div>
                )}
                {remiseDisponible && (
                  <div style={{ padding: '.45rem 0', borderTop: '1px dashed var(--v22-border, #E8E8E8)', marginTop: '.25rem' }}>
                    <div style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>Remise commerciale</div>
                    <ChampRemiseGlobale
                      remise={remiseGlobale}
                      onChange={setRemiseGlobale}
                      lignes={lignesPourRemise}
                      avecTva={tvaEnabled}
                      formaterMontant={localeFormats.currencyFormat}
                      classeChamp="v22-form-input"
                      classeListe="v22-form-input"
                    />
                  </div>
                )}
                {remiseGlobaleHT !== 0 && (
                  <>
                    <div style={{ padding: '.35rem 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#555' }}>
                      <span>{libelleRemiseGlobale(remiseGlobale, locale === 'pt' ? 'pt' : 'fr')}</span>
                      <span style={{ fontWeight: 600 }}>{localeFormats.currencyFormat(-remiseGlobaleHT)}</span>
                    </div>
                    <div style={{ padding: '.35rem 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#555' }}>
                      <span>{tvaEnabled ? libellesNet.ht : libellesNet.net}</span>
                      <span style={{ fontWeight: 600 }}>{localeFormats.currencyFormat(subtotalHT)}</span>
                    </div>
                  </>
                )}
                {tvaEnabled && (
                  <div style={{ padding: '.35rem 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#555' }}>
                    <span>{t('devis.taxLabel')}</span>
                    <span style={{ fontWeight: 600 }}>{localeFormats.currencyFormat(totalTVA)}</span>
                  </div>
                )}
                <div className="devis-total" style={{
                  padding: '.6rem .75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  background: tvaEnabled ? 'var(--v22-green)' : 'var(--v5-primary-yellow)',
                  color: tvaEnabled ? '#fff' : '#333',
                  fontWeight: 700, fontSize: 13, borderRadius: 7, marginTop: '.5rem',
                }}>
                  <span>{tvaEnabled ? t('devis.totalTTC') : t('devis.totalNet')}</span>
                  <span className="v22-mono">{localeFormats.currencyFormat(tvaEnabled ? totalTTC : subtotalHT)}</span>
                </div>
              </div>
            </div>

            {/* Verified Company Info Summary */}
            {isLegalLocked && (
              <div className="v22-card">
                <div className="v22-card-head">
                  <span className="v22-card-title">{t('devis.verifiedCompany')}</span>
                  <span className="v22-tag v22-tag-green" style={{ marginLeft: 'auto' }}>{t('devis.verified')}</span>
                </div>
                <div className="v22-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 12 }}>{companyName}</div>
                    <div className="v22-ref">{officialLegalForm || getStatusLabel(companyStatus, t)}</div>
                  </div>
                  <div className="v22-ref">{localeFormats.taxIdLabel}: {companySiret}</div>
                  {companySiren && <div className="v22-ref">SIREN: {companySiren}</div>}
                  <div className="v22-ref">{companyAddress}</div>
                  {companyNafLabel && <div className="v22-ref">{companyNafLabel}</div>}
                </div>
              </div>
            )}

            {/* Compliance */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.legalCompliance')}</span>
              </div>
              <div className="v22-card-body">
                <div className="v22-ref encadre-doux" style={{ marginBottom: 8, background: 'var(--v22-bg)', padding: '4px 8px', borderRadius: 2 }}>
                  {t('devis.statusLabel')} : <span style={{ fontWeight: 600, color: 'var(--v22-text)' }}>{getStatusLabel(companyStatus, t)}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {[
                    { label: t('devis.complianceSiret'), ok: compliance.siret },
                    { label: t('devis.complianceRcs'), ok: compliance.rcs },
                    { label: t('devis.complianceInsurance'), ok: compliance.insurance },
                    { label: t('devis.complianceClient'), ok: compliance.client },
                    { label: t('devis.complianceLines'), ok: compliance.lines },
                  ].map((item, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                      <span>{item.label}</span>
                      <span className={item.ok ? 'v22-tag v22-tag-green' : 'v22-tag v22-tag-red'}>{item.ok ? 'OK' : 'X'}</span>
                    </div>
                  ))}
                  {'capital' in compliance && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                      <span>{t('devis.complianceCapital')}</span>
                      <span className={(compliance as any).capital ? 'v22-tag v22-tag-green' : 'v22-tag v22-tag-red'}>{(compliance as any).capital ? 'OK' : 'X'}</span>
                    </div>
                  )}
                  {'tvaNumber' in compliance && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                      <span>{t('devis.complianceTva')}</span>
                      <span className={(compliance as any).tvaNumber ? 'v22-tag v22-tag-green' : 'v22-tag v22-tag-red'}>{(compliance as any).tvaNumber ? 'OK' : 'X'}</span>
                    </div>
                  )}
                  {isLegalLocked && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                      <span>{t('devis.complianceVerified')}</span>
                      <span className="v22-tag v22-tag-green">OK</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ══════ RENTABILITÉ BTP PRO ══════ */}
            <div className="v22-card">
              <div className="v22-card-body" style={{ padding: 12 }}>
                <button onClick={openRentaModal}
                  className="v22-btn" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px 14px', background: '#F0F9FF', border: '1px solid #BAE6FD', color: '#0369A1', fontWeight: 600 }}>
                  📊 {locale === 'pt' ? 'Rentabilidade do orçamento' : 'Rentabilité du devis'}
                </button>
              </div>
            </div>

            {showRentaModal && (
              <RentabiliteDevisModal
                // Marge sur le prix réellement facturé : remise globale répartie sur les lignes.
                items={lignesApresRemiseGlobale(lines.filter(l => l.priceHT > 0 && l.qty > 0), remiseGlobaleHT, remiseCalculee.baseRemiseHT)}
                totalHT={subtotalHT}
                totalTTC={totalTTC}
                onClose={() => setShowRentaModal(false)}
              />
            )}

            {/* Signature électronique (devis only) */}
            {docType === 'devis' && (
              <div className="v22-card">
                <div className="v22-card-head">
                  <span className="v22-card-title">{locale === 'pt' ? 'Pré-visualização' : 'Aperçu'}</span>
                </div>
                <div className="v22-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {signatureData ? (
                    <div>
                      <div style={{ border: '1px solid var(--v22-border)', borderRadius: 4, padding: 8, background: 'var(--v22-bg)', marginBottom: 6 }}
                        dangerouslySetInnerHTML={{ __html: signatureData.svg_data }}
                      />
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--v22-text)' }}>{signatureData.signataire}</div>
                      <div style={{ fontSize: 10, color: 'var(--v22-text-muted)' }}>{new Date(signatureData.timestamp).toLocaleString(locale === 'pt' ? 'pt-PT' : 'fr-FR')}</div>
                      <div style={{ fontSize: 9, color: 'var(--v22-text-muted)', fontFamily: 'monospace', marginTop: 2 }}>SHA-256: {signatureData.hash_sha256.substring(0, 16)}...</div>
                      <button onClick={() => { setSignatureData(null); sigClearCanvas() }}
                        className="v22-btn v22-btn-sm" style={{ marginTop: 6, color: 'var(--v22-red)', fontSize: 11 }}>
                        {locale === 'pt' ? 'Remover assinatura' : 'Retirer la signature'}
                      </button>
                    </div>
                  ) : (
                    <button onClick={handlePreviewPdf}
                      disabled={pdfLoading || !compliance.insurance}
                      className="v22-btn v22-btn-sm"
                      style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 5, opacity: (pdfLoading || !compliance.insurance) ? 0.6 : 1, cursor: (pdfLoading || !compliance.insurance) ? 'not-allowed' : 'pointer' }}>
                      👁️ {pdfLoading ? '...' : (locale === 'pt' ? 'Pré-visualização' : 'Aperçu')}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="v22-card">
              <div className="v22-card-head">
                <span className="v22-card-title">{t('devis.actions')}</span>
              </div>
              <div className="v22-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {savedMsg && (
                  <div className="devart-resultat" style={{ padding: '8px 12px', borderRadius: 8, background: savedMsg.startsWith('✅') ? 'var(--tv-green-light, #d1fae5)' : savedMsg.startsWith('❌') ? 'var(--tv-red-bg, #fee2e2)' : 'var(--tv-warn-bg, #fef3c7)', fontSize: 13, fontWeight: 500, color: 'var(--tv-text, #1f2937)' }}>
                    {savedMsg}
                  </div>
                )}
                {!savedMsg && lastAutosaveAt && (
                  <div style={{ fontSize: 11, color: '#059669', fontWeight: 500, textAlign: 'center' }}>
                    ✓ Brouillon enregistré automatiquement
                  </div>
                )}
                <button
                  onClick={() => handleSaveDraft()}
                  className="v22-btn"
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 14px' }}
                >
                  {t('devis.saveDraft')}
                </button>
                <button
                  onClick={handleTestPdfV2}
                  disabled={pdfLoading || !compliance.insurance}
                  className="v22-btn v22-btn-primary"
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 14px', opacity: (pdfLoading || !compliance.insurance) ? 0.6 : 1, cursor: (pdfLoading || !compliance.insurance) ? 'not-allowed' : 'pointer' }}
                >
                  {pdfLoading ? t('devis.generatingPdf') : t('devis.downloadPdf')}
                </button>
                {docType === 'facture' && locale === 'fr' && (
                  <button
                    onClick={handleExportFacturX}
                    disabled={facturxLoading || !compliance.insurance}
                    className="v22-btn"
                    title="Exporter en format Factur-X (PDF/A-3 + XML CII) — obligatoire à partir de sept. 2026"
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 14px', opacity: (facturxLoading || !compliance.insurance) ? 0.6 : 1, cursor: (facturxLoading || !compliance.insurance) ? 'not-allowed' : 'pointer', fontSize: 12, border: '1px solid var(--tv-primary-border, #e8a020)', color: 'var(--tv-primary, #b07810)' }}
                  >
                    {facturxLoading ? 'Génération...' : '📄 Exporter Factur-X'}
                  </button>
                )}
                <button
                  onClick={handleValidateAndSend}
                  disabled={!allCompliant}
                  className="v22-btn v22-btn-green"
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 14px', opacity: !allCompliant ? 0.5 : 1, cursor: !allCompliant ? 'not-allowed' : 'pointer' }}
                >
                  {t('devis.validateAndSend')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════
          MODAL ENVOI — Email ou Vitfix Channel
          ═══════════════════════════════════════════════ */}
      {showSendModal && (
        <div className="v22-modal-overlay">
          <div className="v22-modal" style={{ width: 440 }}>
            <div className="v22-modal-head" style={{ background: 'var(--v22-yellow)', borderBottomColor: 'var(--v22-yellow-border)' }}>
              <span className="v22-modal-title">
                {showSendModal === 'pdf' ? t('devis.sendModalPdfTitle') : `${docType === 'devis' ? t('devis.devisTab') : t('devis.factureTab')} ${t('devis.sendModalValidateTitle')}`}
              </span>
              <button onClick={() => setShowSendModal(null)} className="v22-modal-close">✕</button>
            </div>
            <div className="v22-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--v22-text-mid)', marginBottom: 4 }}>{t('devis.sendModalQuestion')}</div>
              {/* Option 1: Email via Resend (PDF en pièce jointe) */}
              {clientEmail && (
                <button
                  onClick={handleSendViaEmail}
                  disabled={sendingEmail}
                  className="v22-btn"
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', textAlign: 'left', background: '#EFF6FF', borderColor: '#BFDBFE', opacity: sendingEmail ? 0.6 : 1, cursor: sendingEmail ? 'not-allowed' : 'pointer' }}
                >
                  <div style={{ width: 32, height: 32, background: '#1D4ED8', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#fff', fontSize: 14 }}>{sendingEmail ? '...' : '@'}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: '#1E40AF', fontSize: 12 }}>
                      {sendingEmail ? 'Envoi en cours…' : 'Envoyer par email (PDF joint)'}
                    </div>
                    <div className="v22-ref" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{clientEmail}</div>
                  </div>
                  <span style={{ color: '#93C5FD' }}>→</span>
                </button>
              )}

              {/* Option 2: Vitfix Channel */}
              <button
                onClick={handleSendViaVitfix}
                disabled={!linkedBookingId || sendingVitfix}
                className="v22-btn"
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', textAlign: 'left',
                  background: linkedBookingId ? 'var(--v22-amber-light)' : 'var(--v22-bg)',
                  borderColor: linkedBookingId ? 'var(--v22-yellow-border)' : 'var(--v22-border)',
                  opacity: (!linkedBookingId || sendingVitfix) ? 0.5 : 1,
                  cursor: (!linkedBookingId || sendingVitfix) ? 'not-allowed' : 'pointer',
                }}
              >
                <div style={{ width: 32, height: 32, background: linkedBookingId ? 'var(--v22-yellow)' : 'var(--v22-border-dark)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 14 }}>
                  {sendingVitfix ? '...' : 'V'}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 12, color: linkedBookingId ? 'var(--v22-amber)' : 'var(--v22-text-muted)' }}>
                    {sendingVitfix ? t('devis.sending') : t('devis.sendViaVitfix')}
                  </div>
                  <div className="v22-ref">
                    {linkedBookingId
                      ? t('devis.sendViaVitfixDesc')
                      : t('devis.sendViaVitfixImport')}
                  </div>
                </div>
                {linkedBookingId && !sendingVitfix && (
                  <span style={{ color: 'var(--v22-amber)' }}>→</span>
                )}
              </button>

              {/* Option 3: Enregistrer sans envoyer (client sans logiciel / envoi manuel) */}
              <button
                onClick={handleSaveOnly}
                className="v22-btn"
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', textAlign: 'left', background: '#F0FDF4', borderColor: '#BBF7D0' }}
              >
                <div style={{ width: 32, height: 32, background: '#16A34A', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#fff', fontSize: 14 }}>{'💾'}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, color: '#15803D', fontSize: 12 }}>Enregistrer sans envoyer</div>
                  <div className="v22-ref">Le client recevra le document autrement (courrier, remise en main propre…)</div>
                </div>
                <span style={{ color: '#86EFAC' }}>→</span>
              </button>
            </div>
            <div className="v22-modal-foot">
              <button
                onClick={() => setShowSendModal(null)}
                className="v22-btn v22-btn-sm"
              >
                {t('devis.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL SIGNATURE ÉLECTRONIQUE ═══ */}
      {showSignatureModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={() => setShowSignatureModal(false)}>
          <div style={{ background: 'var(--v22-surface, #fff)', borderRadius: 8, maxWidth: 480, width: '100%', border: '1px solid var(--v22-border)' }}
            onClick={e => e.stopPropagation()}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--v22-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--v22-text)' }}>{locale === 'pt' ? 'Assinatura eletrónica' : 'Signature électronique'}</div>
                <div style={{ fontSize: 10, color: 'var(--v22-text-muted)' }}>art. 1367 Code Civil / art. 25.1 eIDAS — SHA-256</div>
              </div>
              <button onClick={() => setShowSignatureModal(false)} style={{ fontSize: 18, color: 'var(--v22-text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ padding: 16 }}>
              <div style={{ background: 'var(--v22-yellow-light, #FFFBE6)', border: '1px solid var(--tv-primary-border, var(--v22-yellow-border, #FFD600))', borderRadius: 4, padding: '8px 12px', marginBottom: 12 }}>
                <div style={{ fontSize: 11, color: 'var(--v22-amber, #8A6000)' }}>{docType === 'devis' ? (locale === 'pt' ? 'Orçamento' : 'Devis') : (locale === 'pt' ? 'Fatura' : 'Facture')} : <span style={{ fontWeight: 600 }}>{docNumber}</span></div>
              </div>

              <div style={{ marginBottom: 10 }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--v22-text-muted)', marginBottom: 4 }}>{locale === 'pt' ? 'Nome do signatário *' : 'Nom du signataire *'}</label>
                <input type="text" value={sigNom} onChange={e => setSigNom(e.target.value)}
                  placeholder={locale === 'pt' ? 'Nome completo' : 'Prénom Nom'}
                  style={{ width: '100%', padding: '6px 10px', border: '1px solid var(--v22-border)', borderRadius: 4, fontSize: 13, outline: 'none' }} />
              </div>

              <div style={{ marginBottom: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--v22-text-muted)' }}>{locale === 'pt' ? 'Assinatura *' : 'Signature *'}</label>
                  <button onClick={sigClearCanvas} style={{ fontSize: 11, color: 'var(--v22-red, #C0392B)', background: 'none', border: 'none', cursor: 'pointer' }}>
                    {locale === 'pt' ? 'Limpar' : 'Effacer'}
                  </button>
                </div>
                <canvas ref={sigCanvasRef} width={400} height={140}
                  style={{
                    width: '100%', border: `2px ${sigPoints.length > 0 ? 'solid var(--tv-primary-border, var(--v22-yellow, #FFD600))' : 'dashed var(--v22-border)'} `,
                    borderRadius: 4, cursor: 'crosshair', touchAction: 'none',
                    background: sigPoints.length > 0 ? 'var(--v22-surface, #fff)' : 'var(--v22-bg, #F7F7F5)',
                  }}
                  onMouseDown={sigStartDraw} onMouseMove={sigDraw} onMouseUp={sigEndDraw} onMouseLeave={sigEndDraw}
                  onTouchStart={sigStartDraw} onTouchMove={sigDraw} onTouchEnd={sigEndDraw}
                />
                {sigPoints.length === 0 && (
                  <div style={{ fontSize: 10, color: 'var(--v22-text-muted)', textAlign: 'center', marginTop: 4 }}>
                    {locale === 'pt' ? 'Assine aqui com o rato ou o dedo' : 'Signez ici avec la souris ou le doigt'}
                  </div>
                )}
              </div>

              <div style={{ background: 'var(--v22-bg, #F7F7F5)', borderRadius: 4, padding: '6px 10px', marginTop: 8, marginBottom: 12, fontSize: 10, color: 'var(--v22-text-muted)' }}>
                {locale === 'pt' ? 'Carimbo temporal' : 'Horodatage'} : {new Date().toLocaleString(locale === 'pt' ? 'pt-PT' : 'fr-FR')} — SHA-256
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setShowSignatureModal(false)}
                  className="v22-btn" style={{ flex: 1, padding: '8px 14px' }}>
                  {locale === 'pt' ? 'Cancelar' : 'Annuler'}
                </button>
                <button onClick={handleSignDocument}
                  disabled={sigPoints.length === 0 || !sigNom.trim() || sigSigning}
                  className="v22-btn v22-btn-primary"
                  style={{ flex: 1, padding: '8px 14px', opacity: (sigPoints.length === 0 || !sigNom.trim() || sigSigning) ? 0.5 : 1 }}>
                  {sigSigning ? '...' : (locale === 'pt' ? 'Assinar' : 'Signer')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══ PDF is now generated with vector-based jsPDF + autoTable — no hidden HTML template needed ═══ */}

      {/* ═══ Receipt Scanner Modal ═══ */}
      {showReceiptScanner && (
        <ReceiptScanner
          mode="modal"
          onClose={() => setShowReceiptScanner(false)}
          tauxTva={tauxTvaParDefaut(localeTva(locale))}
          avecTva={tvaEnabled}
          onInject={(articles) => {
            setShowReceiptScanner(false)
            const prestations = prestationsDuTicket(articles, tauxTvaParDefaut(localeTva(locale)), tvaEnabled, Date.now())
            const { lignes = [], prixTtc } = lignesInitialesArtisan(prestations, tvaEnabled)
            prixTtcPreremplis.current = new Map([...prixTtcPreremplis.current, ...prixTtc])
            setLines(prev => [...prev, ...lignes])
          }}
        />
      )}
    </div>
  )
}
