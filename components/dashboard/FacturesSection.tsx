'use client'

import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { useTranslation, useLocale, traducteurPour } from '@/lib/i18n/context'
import DevisFactureForm from '@/components/DevisFactureForm'
import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import DocumentCancelModal from '@/components/DocumentCancelModal'
import ConfirmDraftDeleteDialog from '@/components/ConfirmDraftDeleteDialog'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'
import { Artisan, Service, Booking } from '@/lib/types'
import { DevisFactureData, DevisAcompte } from '@/lib/devis-types'
import { downloadSavedDevis } from '@/lib/pdf/download-saved-devis'
import { buildDocumentLines, computeDocumentTotalHT, negateDocumentLines, remisesEnPourcentage } from '@/lib/devis-totals'
import {
  getDocSeq, compareDocsForList, docIdentityKey, dedupeDocsByIdentity, isStableDocId, optionsFusionPourRole,
  memeDocument, numeroPorteParUnAutreDocument,
} from '@/lib/devis-utils'
import { supabase } from '@/lib/supabase'
import { emitDocument } from '@/lib/emit-document'
import { fetchNextDocNumber } from '@/lib/doc-number'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { changerEtatDocumentSociete } from '@/lib/documents/societe-client'
import { fichePortugaise } from '@/lib/numerotation-prefixes'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { traducteurDevisBtp, type TraducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { MESSAGES_REFUS_DOCUMENTS, messageRefusDocuments } from '@/lib/documents/messages-refus'
import { dateDuJourLocale, formaterDatePaiement } from '@/lib/documents/date-paiement'
import { acomptesDeLaFacture, appliquerPaiement, clePaiement } from '@/lib/documents/paiement-facture'
import PaiementFactureModal, { libellePayeeLe, type PaiementSaisi } from '@/components/dashboard/PaiementFactureModal'
import { messageEmissionArretee } from '@/lib/emission-hors-serveur'
import { syncDocumentSafe } from '@/lib/document-sync'
import { buildAcomptePrefill } from '@/lib/acompte-prefill'
import { buildAcompteParTauxPrefill } from '@/lib/acompte-par-taux'
import { aNumeroDefinitif } from '@/lib/facture-depuis-devis'
import { appliquerRibCourant, chargerRibProfil } from '@/lib/rib-profil'
import { appliquerFormeProfil } from '@/lib/statut-juridique-btp'
import { adresseSiegeProfil, appliquerAdresseSiegeCourante } from '@/lib/btp/adresse-siege-courante'
import { computeTva, type TvaRegime } from '@/lib/tva-calculator'
import { renduComplet } from '@/lib/version-rendu'
import { totauxDocumentComplet } from '@/lib/totaux-artisan'
import { useThemeVars, ThemeVars } from './useThemeVars'
import { useDocumentCancel, isDocDraftStatus } from './useDocumentCancel'
import { useOrgRoleContext, type OrgRole } from '@/lib/hooks/useOrgRoleContext'
import type { ChampRecherche } from '@/lib/documents/recherche-documents'
import {
  BoutonsTelechargementGroupe, CelluleSelection, EnteteSelection, FiltreStatut, IndiceResultat,
  cleDocumentBtp, useRechercheDocuments, useSelectionDocuments, useTelechargementGroupe,
} from '@/components/dashboard/documents/OutilsListeDocuments'

// Colonnes de la liste V5 des factures : une recherche qui les touche n'a pas besoin d'indice « trouvé dans… ».
const CHAMPS_VISIBLES_FACTURES: ReadonlySet<ChampRecherche> = new Set<ChampRecherche>(['numero', 'client', 'montant'])

/**
 * Titre et notes d'un avoir, dans la langue des documents de la société (lib/btp/langue-documents.ts), jamais dans
 * celle de l'écran : société portugaise → nota de crédito en portugais, sans les références au CGI français ;
 * société française → texte d'origine, à l'identique. Le motif saisi est repris tel quel.
 */
function redactionAvoir(
  langue: 'fr' | 'pt',
  numeroFacture: string,
  p: { motif: string; type: 'totale' | 'partielle' },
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

// A persisted document extends DevisFactureData with storage metadata
interface PersistedDocument extends Omit<Partial<DevisFactureData>, 'docType' | 'lines'> {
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
}

/**
 * Brouillon supprimable ? Une facture émise (BTP : en un clic ; artisan : par le formulaire ou en acompte) garde
 * le statut local 'envoye' jusqu'au rechargement du tableau de bord : elle porte un numéro définitif, elle s'annule
 * (fenêtre d'annulation) et ne se supprime pas. Un brouillon passé à « envoyé » sans numéro
 * définitif (aucun, ou provisoire « BR- ») reste supprimable. Autres rôles : règle historique.
 */
function estFactureBrouillon(doc: { status?: string; docNumber?: string }, orgRole: OrgRole | undefined): boolean {
  if ((orgRole === 'pro_societe' || orgRole === 'artisan') && doc.status === 'envoye' && aNumeroDefinitif(doc)) return false
  return isDocDraftStatus(doc.status, 'facture')
}

/**
 * Société BTP : refus d'annuler une facture dont le numéro est porté par une autre facture de la liste. L'annulation
 * est envoyée au serveur avec le seul numéro : c'est l'autre facture qui serait annulée en base (relecture adverse du
 * lot numérotation, 16/11/2026).
 */
const messageAnnulationNumeroEnDouble = (numero: string, tx: TraducteurDevisBtp): string =>
  tx("Deux factures portent le numéro {numero} : l'annulation est bloquée tant que ce numéro est en double, pour ne pas annuler la mauvaise.", { numero })

/**
 * Message d'un refus du serveur pour un paiement (fenêtre « Payée »), ou null quand la facture passe « payée » dans
 * ce navigateur seulement : titulaire ou artisan dont la facture n'est pas en base (synchro refusée), comme avant,
 * quand l'UPDATE du navigateur ne touchait aucune ligne. Code connu : traduit ; sans code : le texte du serveur,
 * en français, sauf sur un écran portugais, qui garde son propre message (`repli`).
 */
function messageRefusPaiement(
  refus: { message: string; code?: string },
  contexte: { sousCompte: boolean; estPt: boolean; repli: string },
): string | null {
  if (refus.code === 'document_introuvable' && !contexte.sousCompte) return null
  if (refus.code && Object.hasOwn(MESSAGES_REFUS_DOCUMENTS, refus.code)) return messageRefusDocuments(refus, contexte.estPt)
  return !contexte.estPt && refus.message ? refus.message : contexte.repli
}

/**
 * Statuts qu'aucun bouton de la liste ne doit ramener à « envoyée » (statuts du navigateur et de la base) : avant le
 * 02/12/2026, « Marquer envoyée » et « E-mail » le faisaient sur une facture payée, qui perdait « Payée le … » et
 * retrouvait « Marquer payée » jusqu'au rechargement.
 */
const STATUTS_APRES_ENVOI = new Set(['paid', 'payee', 'cancelled', 'annule', 'refunded', 'rembourse', 'overdue', 'en_retard'])

/**
 * Textes de la liste et de ses fenêtres encore écrits en français : portugais sur /pt
 * (lib/devis-btp-traduction-pt.json), français tel quel sinon. Société BTP depuis le 28/11/2026, artisan aussi depuis
 * le 02/12/2026 (« fais au mieux méthode pro » : un écran, une langue). Seul l'écran change : le contenu des documents
 * de l'artisan (échéance d'un acompte, PDF V2) reste tel qu'il était.
 */
function traducteurListe(locale: string): TraducteurDevisBtp {
  return traducteurDevisBtp(locale)
}

interface FacturesSectionProps {
  artisan: Artisan
  services: Service[]
  bookings: Booking[]
  savedDocuments: PersistedDocument[]
  setSavedDocuments: (docs: PersistedDocument[] | ((prev: PersistedDocument[]) => PersistedDocument[])) => void
  showFactureForm: boolean
  setShowFactureForm: (v: boolean) => void
  convertingDevis: PersistedDocument | null
  setConvertingDevis: (v: PersistedDocument | null) => void
  /** Callback unifié : openFactureForm() = nouvelle, openFactureForm(doc) = édition. */
  openFactureForm: (doc?: PersistedDocument | null) => void
}

export default function FacturesSection({
  artisan, services, bookings, savedDocuments, setSavedDocuments,
  showFactureForm, setShowFactureForm, convertingDevis, setConvertingDevis, openFactureForm,
}: FacturesSectionProps) {
  const { t } = useTranslation()
  const locale = useLocale()
  const dateLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'
  const { orgRole, isV5, useBtpDesign } = useOrgRoleContext()
  const tv = useThemeVars(isV5)

  // FR-V1.2 — Merge localStorage dans le state existant (qui contient déjà
  // le merge DB+local depuis le mount du dashboard). NE PAS écraser avec
  // [...docs, ...drafts] seul, sinon les entrées DB-only disparaissent.
  // Incident Sud travaux 2026-05-26 : 10 factures DB perdues de l'UI.
  const refreshDocuments = () => {
    const localDocs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]') as PersistedDocument[]
    const localDrafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]') as PersistedDocument[]
    // Fusion par identité stable (id ; brouillons sans numéro inclus) : le
    // localStorage fraîchement écrit prime sur le state, l'ordre est préservé,
    // les entrées DB-only sont conservées (cf. dedupeDocsByIdentity). Société BTP :
    // deux factures distinctes au même numéro restent toutes les deux (optionsFusionPourRole).
    setSavedDocuments(prev => dedupeDocsByIdentity(prev, [...localDocs, ...localDrafts], optionsFusionPourRole(orgRole)))
  }

  const [pendingDraftDelete, setPendingDraftDelete] = useState<PersistedDocument | null>(null)

  // Société BTP : deux factures distinctes peuvent porter le même numéro (optionsFusionPourRole) ; la suppression d'un
  // brouillon et le marquage « annulée » ne touchent que la facture visée. Artisan : identité d'origine (numéro).
  const optionsIdentite = optionsFusionPourRole(orgRole)
  const { cancellingDoc, setCancellingDoc, handleRemoveDoc: _handleRemoveDocRaw, handleCancelled } =
    useDocumentCancel<PersistedDocument>({
      artisanId: artisan?.id,
      docType: 'facture',
      isSameDoc: optionsIdentite ? (a, b) => memeDocument(a, b, optionsIdentite) : undefined,
      setSavedDocuments,
      // Salarié invité : la suppression en base passe par le serveur (la RLS filtrerait sans erreur).
      sousCompte: estSousCompteSociete(artisan),
      // Pré-validé : le modal stylé en amont fait office de confirm() humain.
      confirmDraftDelete: () => true,
    })

  // Wrapper : pour les brouillons on ouvre un modal stylé (vs `confirm()` natif
  // moche). Pour les docs émis, le hook gère déjà son propre DocumentCancelModal.
  const handleRemoveDoc = (doc: PersistedDocument) => {
    if (estFactureBrouillon(doc, orgRole)) {
      setPendingDraftDelete(doc)
      return
    }
    // BTP : annulation refusée tant qu'une autre facture porte le même numéro (le serveur annule par numéro).
    if (orgRole === 'pro_societe' && numeroPorteParUnAutreDocument(doc, savedDocuments)) {
      toast.error(messageAnnulationNumeroEnDouble(doc.docNumber, traducteurListe(locale)))
      return
    }
    // Facture émise au statut local 'envoye' (BTP, artisan) — le hook la supprimerait comme un brouillon.
    if (isDocDraftStatus(doc.status, 'facture')) {
      setCancellingDoc(doc)
      return
    }
    _handleRemoveDocRaw(doc)
  }

  const confirmPendingDraftDelete = () => {
    if (!pendingDraftDelete) return
    _handleRemoveDocRaw(pendingDraftDelete)
    setPendingDraftDelete(null)
  }

  if (showFactureForm) {
    // Garde docType : si convertingDevis arrive avec docType='devis' (bug
    // d'aiguillage entre Devis et Facture), on l'ignore en initialData pour
    // éviter un crash d'init dans DevisFactureFormBTP (cf. plan magical-
    // mapping-karp Phase 3). Le form ouvre alors un brouillon facture vierge.
    // Le docType 'avoir' (méthode pro BTP 2026) passe par le même form en
    // mode facture — le PDF V3 lit factureSubType='avoir' pour le label.
    const inDocType = (convertingDevis as { docType?: string } | null)?.docType
    const safeInitial =
      convertingDevis && (inDocType === 'facture' || inDocType === 'avoir')
        ? convertingDevis
        : null
    if (orgRole === 'pro_societe') {
      return (
        // key par document : force le remontage du form quand on ouvre une AUTRE
        // facture, sinon les useState(initialData?…) gardent les valeurs du doc
        // précédent (bug « ancien client qui reste »). 'new' pour une création.
        <DevisFactureFormBTP
          key={`btp-fact-${(safeInitial as { id?: string } | null)?.id || (safeInitial as { docNumber?: string } | null)?.docNumber || 'new'}`}
          artisan={artisan as any} services={services as any} bookings={bookings as any} initialDocType="facture"
          initialData={safeInitial as any}
          onBack={() => { setShowFactureForm(false); setConvertingDevis(null); refreshDocuments() }}
          // onSave est aussi appelé par l'enregistrement automatique du brouillon : ne pas remettre
          // convertingDevis à null ici, sinon la key change et le formulaire est remonté vide
          // (onBack s'en charge à la fermeture). On garde en revanche la dernière version
          // enregistrée du même document (key = id, inchangée) : un remontage ultérieur ne doit
          // pas réafficher puis réenregistrer l'ancienne version.
          onSave={(enregistre?: unknown) => {
            const doc = enregistre as PersistedDocument | undefined
            if (safeInitial && doc?.id && doc.id === (safeInitial as { id?: string }).id) setConvertingDevis(doc)
            refreshDocuments()
          }}
        />
      )
    }
    return (
      <DevisFactureForm artisan={artisan} services={services} bookings={bookings} initialDocType="facture"
        initialData={safeInitial as Partial<DevisFactureData> | undefined}
        onBack={() => { setShowFactureForm(false); setConvertingDevis(null); refreshDocuments() }}
        onSave={() => { setConvertingDevis(null); refreshDocuments() }}
      />
    )
  }

  // Filtre les factures annulées de la liste active (statut 'cancelled' DB EN
   // ou 'annule' localStorage FR). Le record reste en DB pour audit légal
   // (art. L123-22 C. com., conservation 10 ans) mais disparaît du flux actif.
  const factureDocs = savedDocuments.filter(d =>
    d.docType === 'facture' && d.status !== 'cancelled' && d.status !== 'annule'
  )

  const getStatusTag = (doc: PersistedDocument, isOverdue: boolean) => {
    if (isOverdue && doc.status !== 'envoye') return { cls: 'v22-tag v22-tag-red', label: t('proDash.factures.echue') }
    // « pending » : facture émise relue de la base (la base prime au chargement), même état que « envoye ».
    if (doc.status === 'envoye' || doc.status === 'pending') return { cls: 'v22-tag v22-tag-green', label: t('proDash.factures.envoyee') }
    return { cls: 'v22-tag v22-tag-amber', label: t('proDash.factures.nonEnvoyee') }
  }

  /* ═══════════════════════════════════════════
     V5 layout — pro_societe only
     ═══════════════════════════════════════════ */
  if (isV5) {
    return (
      <>
        <FacturesSectionV5
          factureDocs={factureDocs}
          setShowFactureForm={setShowFactureForm}
          setConvertingDevis={setConvertingDevis}
          openFactureForm={openFactureForm}
          artisan={artisan}
          setSavedDocuments={setSavedDocuments}
          dateLocale={dateLocale}
          locale={locale}
          t={t}
          tv={tv}
          orgRole={orgRole}
          onRemoveDoc={handleRemoveDoc}
        />
        {cancellingDoc && (
          <DocumentCancelModal
            open={!!cancellingDoc}
            docType="facture"
            docNumber={cancellingDoc.docNumber}
            docId={cancellingDoc.id}
            onCancelled={handleCancelled}
            onClose={() => setCancellingDoc(null)}
          />
        )}
        <ConfirmDraftDeleteDialog
          open={!!pendingDraftDelete}
          docType="facture"
          label={
            pendingDraftDelete?.docNumber ||
            pendingDraftDelete?.clientName ||
            (locale === 'pt' ? 'este rascunho' : 'ce brouillon')
          }
          onConfirm={confirmPendingDraftDelete}
          onClose={() => setPendingDraftDelete(null)}
        />
      </>
    )
  }

  /* ═══════════════════════════════════════════
     V22 layout — artisan and other roles
     ═══════════════════════════════════════════ */
  return (
    <div className="animate-fadeIn">
      {/* V22 Page header */}
      <div className="v22-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div className="v22-page-title">{t('proDash.factures.title')}</div>
          <div className="v22-page-sub">{t('proDash.factures.subtitle')}</div>
        </div>
        <button className="v22-btn v22-btn-primary" onClick={() => openFactureForm()}>
          + {t('proDash.factures.nouvelleFacture')}
        </button>
      </div>

      {/* V22 Stats row */}
      {factureDocs.length > 0 && (
        <div className="v22-stats">
          <div className="v22-stat">
            <div className="v22-stat-label">{t('proDash.factures.totalFactures')}</div>
            <div className="v22-stat-val">{factureDocs.length}</div>
          </div>
          <div className="v22-stat">
            <div className="v22-stat-label">{t('proDash.factures.caHTTotal')}</div>
            <div className="v22-stat-val">
              {factureDocs.reduce((s, d) => s + computeDocumentTotalHT(d), 0).toFixed(2)} €
            </div>
          </div>
          <div className="v22-stat">
            <div className="v22-stat-label">{t('proDash.factures.envoyees')}</div>
            <div className="v22-stat-val">{factureDocs.filter(d => d.status === 'envoye' || d.status === 'pending').length}</div>
          </div>
        </div>
      )}

      {/* V22 Card with table */}
      <div style={{ padding: '14px' }}>
        {factureDocs.length > 0 ? (
          <div className="v22-card">
            <div className="v22-card-head">
              <div className="v22-card-title">{t('proDash.factures.title')}</div>
              <div className="v22-card-meta">{factureDocs.length} document{factureDocs.length > 1 ? 's' : ''}</div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>{t('proDash.factures.colRef')}</th>
                  <th>{t('proDash.factures.colClient')}</th>
                  <th style={{ textAlign: 'right' }}>{t('proDash.factures.colMontantHT')}</th>
                  <th>{t('proDash.factures.colEmiseLe')}</th>
                  <th>{t('proDash.factures.colEcheance')}</th>
                  <th>{t('proDash.factures.colStatut')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {[...factureDocs].sort((a, b) => getDocSeq(b) - getDocSeq(a)).map((doc, i) => {
                  const totalHT = computeDocumentTotalHT(doc)
                  const isOverdue = !!(doc.paymentDue && new Date(doc.paymentDue) < new Date())
                  const status = getStatusTag(doc, isOverdue)
                  return (
                    <tr key={`saved-fact-${i}`} onClick={() => { setConvertingDevis(doc); setShowFactureForm(true) }}>
                      <td><span className="v22-ref">{doc.docNumber || 'Brouillon'}</span></td>
                      <td><span className="v22-client-name">{doc.clientName || t('proDash.factures.clientNonRenseigne')}</span></td>
                      <td><span className="v22-amount">{totalHT.toFixed(2)} €</span></td>
                      <td><span className="v22-mono" style={{ fontSize: 12 }}>{doc.docDate ? new Date(doc.docDate).toLocaleDateString(dateLocale) : '-'}</span></td>
                      <td><span className="v22-mono" style={{ fontSize: 12 }}>{doc.paymentDue ? new Date(doc.paymentDue).toLocaleDateString(dateLocale) : '-'}</span></td>
                      <td><span className={status.cls}>{status.label}</span></td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                          {doc.status !== 'envoye' && doc.status !== 'pending' && !STATUTS_APRES_ENVOI.has(doc.status ?? '') && (
                            <button className="v22-btn v22-btn-sm" onClick={(e) => {
                              e.stopPropagation()
                              const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
                              const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
                              const now = new Date().toISOString()
                              const updDocs = (docs as PersistedDocument[]).map(d => docIdentityKey(d) === docIdentityKey(doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                              const updDrafts = (drafts as PersistedDocument[]).map(d => docIdentityKey(d) === docIdentityKey(doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                              localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(updDocs))
                              localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(updDrafts))
                              // FR-V1.2 — functional update preserves DB-only entries (cf. incident Sud travaux 2026-05-26)
                              setSavedDocuments(prev => prev.map(d => docIdentityKey(d) === docIdentityKey(doc) ? { ...d, status: 'envoye', sentAt: now } : d))
                            }}>
                              {t('proDash.factures.marquerEnvoyee')}
                            </button>
                          )}
                          <button className="v22-btn v22-btn-sm" title={t('proDash.factures.telechargerPDF')} onClick={async (e) => {
                            e.stopPropagation()
                            try {
                              await downloadSavedDevis(doc as Parameters<typeof downloadSavedDevis>[0], {
                                locale: locale as 'fr' | 'pt' | 'en',
                                t,
                                artisan: artisan ? {
                                  // Fiche de la SOCIÉTÉ pour un salarié invité (lib/documents/identite-documents.ts).
                                  id: idFicheDocuments(artisan),
                                  company_name: artisan.company_name,
                                  logo_url: (artisan as { logo_url?: string | null }).logo_url ?? null,
                                  rm: (artisan as { rm?: string | null }).rm ?? null,
                                  rc_pro: (artisan as { rc_pro?: string | null }).rc_pro ?? null,
                                } : null,
                                useBtpDesign: false,
                              })
                            } catch (err) {
                              console.error('[Facture] download failed', err)
                              toast.error(t('proDash.factures.erreurPDF'))
                            }
                          }}>
                            {'⬇️'}
                          </button>
                          {doc.clientEmail && (
                            <button className="v22-btn v22-btn-sm" onClick={(e) => {
                              e.stopPropagation()
                              const subject = encodeURIComponent(`${t('proDash.factures.title')} ${doc.docNumber} — ${artisan?.company_name || 'Fixit'}`)
                              const body = encodeURIComponent(`${t('proDash.factures.emailSalutation')} ${doc.clientName || ''},\n\n${t('proDash.factures.emailCorps').replace('{docNumber}', doc.docNumber).replace('{montant}', totalHT.toFixed(2))}\n\n${t('proDash.factures.emailFormule')},\n${artisan?.company_name || ''}${artisan?.phone ? '\n' + artisan.phone : ''}`)
                              window.open(`mailto:${encodeURIComponent(doc.clientEmail ?? '')}?subject=${subject}&body=${body}`)
                              // Payée, remboursée, en retard : l'e-mail part, le statut ne recule pas (comme la liste V5).
                              if (STATUTS_APRES_ENVOI.has(doc.status ?? '')) return
                              const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
                              const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
                              const now = new Date().toISOString()
                              const updDocs = (docs as PersistedDocument[]).map(d => docIdentityKey(d) === docIdentityKey(doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                              const updDrafts = (drafts as PersistedDocument[]).map(d => docIdentityKey(d) === docIdentityKey(doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                              localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(updDocs))
                              localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(updDrafts))
                              // FR-V1.2 — functional update preserves DB-only entries (cf. incident Sud travaux 2026-05-26)
                              setSavedDocuments(prev => prev.map(d => docIdentityKey(d) === docIdentityKey(doc) ? { ...d, status: 'envoye', sentAt: now } : d))
                            }}>
                              {t('proDash.factures.envoyerEmail')}
                            </button>
                          )}
                          <button className="v22-btn v22-btn-sm" style={{ color: tv.red }} onClick={(e) => {
                            e.stopPropagation()
                            handleRemoveDoc(doc)
                          }}>
                            {estFactureBrouillon(doc, orgRole)
                              ? t('proDash.factures.supprimer')
                              : (locale === 'pt' ? 'Anular' : 'Annuler')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="v22-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>{'🧾'}</div>
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4, color: tv.text }}>{t('proDash.factures.aucuneFacture')}</div>
            <div style={{ fontSize: 12, color: tv.textMuted, marginBottom: 20 }}>{t('proDash.factures.creerPremiereFacture')}</div>
            <button className="v22-btn v22-btn-primary" onClick={() => openFactureForm()}>
              {t('proDash.factures.creerFacture')}
            </button>
          </div>
        )}
      </div>
      {cancellingDoc && (
        <DocumentCancelModal
          open={!!cancellingDoc}
          docType="facture"
          docNumber={cancellingDoc.docNumber}
          docId={cancellingDoc.id}
          onCancelled={handleCancelled}
          onClose={() => setCancellingDoc(null)}
        />
      )}
      <ConfirmDraftDeleteDialog
        open={!!pendingDraftDelete}
        docType="facture"
        label={
          pendingDraftDelete?.docNumber ||
          pendingDraftDelete?.clientName ||
          (locale === 'pt' ? 'este rascunho' : 'ce brouillon')
        }
        onConfirm={confirmPendingDraftDelete}
        onClose={() => setPendingDraftDelete(null)}
      />
    </div>
  )
}

/* ═══════════════════════════════════════════════════════
   V5 sub-component — Factures for pro_societe
   ═══════════════════════════════════════════════════════ */
type DocTypeFilter = 'all' | 'facture' | 'acompte' | 'avoir'
type DocStatusFilter = 'all' | 'horsBrouillons' | 'sent' | 'paid' | 'draft'
// Puces des filtres, libellés traduits (proDash.documentsListe) : français et portugais.
const FILTRES_TYPE_FACTURES: ReadonlyArray<[DocTypeFilter, string]> = [
  ['all', 'tous'], ['facture', 'factures'], ['acompte', 'acomptes'], ['avoir', 'avoirs'],
]
const FILTRES_STATUT_FACTURES: ReadonlyArray<[DocStatusFilter, string]> = [
  ['all', 'toutes'], ['horsBrouillons', 'horsBrouillons'], ['sent', 'emises'], ['paid', 'payees'], ['draft', 'brouillons'],
]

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
function totalTtcListe(doc: PersistedDocument, orgRole: OrgRole | undefined): number {
  // Document artisan au rendu complet (lib/version-rendu.ts) : toutes ses lignes, matériaux et frais
  // annexes compris (TVA des frais à leur taux), comme le formulaire et le PDF. Document d'avant la
  // correction : calcul d'origine ci-dessous, inchangé.
  if (orgRole !== 'pro_societe' && renduComplet(doc)) {
    return totauxDocumentComplet(doc as unknown as Record<string, unknown>).totalTTC
  }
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
  const tva = computeTva({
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
  return tva.totalTTC
}

function FacturesSectionV5({
  factureDocs, setShowFactureForm, setConvertingDevis, openFactureForm,
  artisan, setSavedDocuments, dateLocale, locale, t, tv, orgRole,
  onRemoveDoc,
}: {
  factureDocs: PersistedDocument[]
  setShowFactureForm: (v: boolean) => void
  setConvertingDevis: (v: PersistedDocument | null) => void
  openFactureForm: (doc?: PersistedDocument | null) => void
  artisan: Artisan
  setSavedDocuments: (docs: PersistedDocument[] | ((prev: PersistedDocument[]) => PersistedDocument[])) => void
  dateLocale: string
  locale: string
  t: (k: string) => string
  tv: ThemeVars
  orgRole?: OrgRole
  onRemoveDoc: (doc: PersistedDocument) => void
}) {
  const { useBtpDesign } = useOrgRoleContext()
  // Boutons et messages écrits en français : portugais sur /pt (traducteurListe), société BTP et artisan.
  const tx = traducteurListe(locale)
  const [search, setSearch] = useState('')
  // Filtre d'affichage par type (méthode pro 2026) : tous / factures / acomptes / avoirs.
  const [typeFilter, setTypeFilter] = useState<DocTypeFilter>('all')
  const docMatchesType = (d: PersistedDocument, f: DocTypeFilter): boolean => {
    if (f === 'all') return true
    const sub = ((d as unknown as Record<string, unknown>).factureSubType as string | undefined) || 'standard'
    const isAvoir = sub === 'avoir' || d.docType === 'avoir'
    if (f === 'avoir') return isAvoir
    if (f === 'acompte') return sub === 'acompte'
    return sub !== 'acompte' && !isAvoir // 'facture' = ni acompte ni avoir
  }
  // Filtre par statut (Toutes / Hors brouillons / Émises / Payées / Brouillons). Statuts FR
  // (localStorage) ET EN (DB) acceptés — cf. getV5Badge.
  const [statusFilter, setStatusFilter] = useState<DocStatusFilter>('all')
  const docMatchesStatus = (d: PersistedDocument, f: DocStatusFilter): boolean => {
    if (f === 'all') return true
    const s = d.status || ''
    // Brouillons = STRICTEMENT brouillon : ni payée/émise/en retard/remboursée/annulée.
    const brouillon = s === '' || s === 'draft' || s === 'brouillon'
    // Hors brouillons = tout document émis, payé ou non : le lot du comptable (le mois se choisit par la recherche).
    // Émis = numéro définitif : un brouillon passé « envoyé » depuis la liste, sans numéro, n'en fait pas partie.
    if (f === 'horsBrouillons') return !brouillon && aNumeroDefinitif({ docNumber: d.docNumber })
    if (f === 'paid') return s === 'paid' || s === 'payee'
    // Émises = émises + en retard (overdue) : une facture en retard reste émise.
    if (f === 'sent') return s === 'envoye' || s === 'pending' || s === 'overdue' || s === 'en_retard'
    return brouillon
  }

  // Même facture, pour les actions d'une ligne. Société BTP : identifiant stable d'abord (deux factures distinctes
  // peuvent porter le même numéro, optionsFusionPourRole). Artisan : comparaison d'origine (docIdentityKey).
  const optionsIdentite = optionsFusionPourRole(orgRole)
  const estLeDocument = (d: PersistedDocument, cible: PersistedDocument): boolean =>
    optionsIdentite ? memeDocument(d, cible, optionsIdentite) : docIdentityKey(d) === docIdentityKey(cible)

  // « Marquer payée » ouvre la fenêtre de paiement (acomptes ou facture finale, avec le jour du paiement), demande de
  // Frédéric du 01/12/2026 pour la société BTP, étendue à l'artisan à sa demande (même jour). L'ancien passage direct
  // en « payée » (statut seul, sans jour) n'existe plus.
  const [paiementCible, setPaiementCible] = useState<PersistedDocument | null>(null)
  const textePaiement = (cle: string, valeurs: Record<string, string | number>): string =>
    t(`proDash.factures.paiement.${cle}`).replace(/\{(\w+)\}/g, (brut, nom: string) => (nom in valeurs ? String(valeurs[nom]) : brut))

  /** Écrit un paiement en base avec son jour ; rend le message d'échec à afficher, ou null. */
  const payerAvecDate = async (doc: PersistedDocument, jour: string): Promise<string | null> => {
    const id = (doc as { id?: string }).id
    if (id && isStableDocId(id)) {
      // Serveur (société, titulaire compris, et artisan) : le jour est écrit dans le contenu du document (raw_data).
      const resultat = await changerEtatDocumentSociete('marquer_payee', 'facture', id, { datePaiement: jour })
      return resultat.ok ? null : messageRefusPaiement(resultat, {
        sousCompte: estSousCompteSociete(artisan),
        estPt: locale === 'pt',
        repli: textePaiement('echec', { numero: doc.docNumber || '' }),
      })
    }
    if (estSousCompteSociete(artisan)) {
      return tx("Impossible d'enregistrer « payée » pour {numero} : rouvrez-le depuis la liste.", { numero: doc.docNumber || tx('ce document') })
    }
    if (doc.docNumber) {
      // Titulaire ou artisan, document ancien sans identifiant stable : chemin d'avant (statut par numéro, RLS du
      // propriétaire).
      // Le jour reste dans ce navigateur (et son miroir user_storage).
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.from('factures') as any).update({ status: 'paid' }).eq('numero', doc.docNumber)
      if (error) {
        console.warn('[paiement] sync DB (legacy/numéro) échoué', error)
        return textePaiement('echec', { numero: doc.docNumber })
      }
    }
    return null
  }

  /** Enregistre les paiements un par un ; s'arrête au premier échec, en gardant ceux déjà enregistrés. */
  const enregistrerPaiements = async (paiements: PaiementSaisi<PersistedDocument>[]) => {
    const reussis: PaiementSaisi<PersistedDocument>[] = []
    for (const paiement of paiements) {
      const echec = await payerAvecDate(paiement.doc, paiement.date)
      if (echec) {
        toast.error(echec)
        break
      }
      reussis.push(paiement)
    }
    if (reussis.length > 0) {
      const apply = (d: PersistedDocument): PersistedDocument => {
        const paiement = reussis.find(p => estLeDocument(d, p.doc))
        return paiement ? appliquerPaiement(d, paiement.date) : d
      }
      if (artisan?.id) {
        try {
          const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan.id}`) || '[]') as PersistedDocument[]
          localStorage.setItem(`fixit_documents_${artisan.id}`, JSON.stringify(docs.map(apply)))
        } catch (err) {
          // Quota du navigateur : la base a déjà le paiement, la liste se recharge depuis elle.
          console.warn('[paiement] copie locale non écrite', err)
        }
      }
      setSavedDocuments(prev => prev.map(apply))
      toast.success(reussis.length === 1
        ? textePaiement('toastUn', { numero: reussis[0].doc.docNumber || '', date: formaterDatePaiement(reussis[0].date) })
        : textePaiement('toastPlusieurs', { nombre: reussis.length, numeros: reussis.map(p => p.doc.docNumber).join(', ') }))
    }
    if (reussis.length === paiements.length) setPaiementCible(null)
  }
  // Quick Actions « → Acompte » et « → Avoir » (méthode pro BTP 2026).
  // Cf. art. 289 CGI (acompte) + art. 272 CGI / BOI-TVA-DECLA-30-20-20-30 §70 (avoir).
  const [acompteParent, setAcompteParent] = useState<PersistedDocument | null>(null)
  const [avoirParent, setAvoirParent] = useState<PersistedDocument | null>(null)

  // Recherche dans tout ce qui est relié à la facture : client, objet, chantier, adresses, lignes, notes,
  // devis d'origine, date, montant TTC affiché… (indexée une fois pour la liste, pas à chaque filtre).
  const montantTtc = useCallback((d: PersistedDocument) => totalTtcListe(d, orgRole), [orgRole])
  const recherche = useRechercheDocuments(factureDocs, search, locale, CHAMPS_VISIBLES_FACTURES, montantTtc)
  const filtered = recherche.documents
    .filter(d => docMatchesType(d, typeFilter))
    .filter(d => docMatchesStatus(d, statusFilter))
    // Tri « du plus récent au plus ancien » via compareDocsForList :
    // - même série (FACT vs FACT) : seq DESC strict — l'utilisateur attend
    //   FACT-2026-004 au-dessus de FACT-2026-003 même si 003 a été ré-enregistrée
    //   plus tard (savedAt plus récent).
    // - séries différentes (AC vs FACT) : time DESC — un acompte récent
    //   AC-2026-002 reste au-dessus d'une vieille FACT-2026-017.
    .sort(compareDocsForList)

  // Cases à cocher et téléchargement groupé (une archive ZIP) — artisan et BTP. « Tout télécharger » prend les
  // factures affichées, donc après recherche et filtres (ex. Factures + Émises pour le comptable).
  // Société BTP : une case par facture, même quand deux factures portent le même numéro (cleDocumentBtp).
  const selection = useSelectionDocuments(filtered, orgRole === 'pro_societe' ? cleDocumentBtp : undefined)
  const facturesCochees = selection.selectionnes(factureDocs)
  const { progression, telecharger, annuler } = useTelechargementGroupe({
    artisan, locale, t, useBtpDesign, nomListe: t('proDash.documentsListe.archiveFactures'),
  })
  const telechargerListe = async () => {
    const cochees = facturesCochees.length > 0
    if (await telecharger(cochees ? facturesCochees : filtered) && cochees) selection.vider()
  }

  const getV5Badge = (doc: PersistedDocument) => {
    // Accepte les statuts FR (localStorage) ET EN (DB Supabase).
    // Sans `pending`, les factures rechargées depuis la DB tombaient
    // toutes en « Brouillon » alors qu'elles étaient bien émises.
    const status = doc.status
    if (status === 'cancelled' || status === 'annule') {
      return { cls: 'v5-badge v5-badge-red', label: locale === 'pt' ? 'Anulada' : 'Annulée' }
    }
    if (status === 'envoye' || status === 'pending') {
      return { cls: 'v5-badge v5-badge-blue', label: t('proDash.factures.emise') }
    }
    if (status === 'payee' || status === 'paid') {
      // Jour du paiement noté dans la fenêtre « Payée » (« Payée le 01/12/2026 »), société BTP et artisan.
      const payeeLe = libellePayeeLe(doc, t)
      return { cls: 'v5-badge v5-badge-green', label: payeeLe ?? t('proDash.factures.payee') }
    }
    // En retard / remboursée (statuts DB) : sinon elles tombaient en « Brouillon ».
    if (status === 'overdue' || status === 'en_retard') {
      return { cls: 'v5-badge v5-badge-red', label: locale === 'pt' ? 'Em atraso' : 'En retard' }
    }
    if (status === 'refunded' || status === 'rembourse') {
      return { cls: 'v5-badge v5-badge-yellow', label: locale === 'pt' ? 'Reembolsada' : 'Remboursée' }
    }
    return { cls: 'v5-badge v5-badge-yellow', label: t('proDash.factures.brouillon') }
  }

  // Determine facture type from factureSubType field, falling back to docNumber/title heuristic
  const guessType = (doc: PersistedDocument) => {
    // Read the persisted factureSubType first (set by DevisFactureFormBTP)
    const sub = (doc as unknown as Record<string, unknown>).factureSubType as string | undefined
    if (sub === 'acompte') return t('proDash.factures.typeAcompte')
    if (sub === 'situation') return t('proDash.factures.typeSituation')
    if (sub === 'avoir') return t('proDash.factures.typeAvoir')
    if (doc.docType === 'avoir') return t('proDash.factures.typeAvoir')
    // Fallback: heuristic from docNumber / title
    const num = doc.docNumber?.toLowerCase() || ''
    const title = doc.docTitle?.toLowerCase() || ''
    if (num.startsWith('av-') || title.startsWith('avoir')) return t('proDash.factures.typeAvoir')
    if (num.includes('sit') || title.includes('situation')) return t('proDash.factures.typeSituation')
    if (num.includes('aco') || title.includes('acompte')) return t('proDash.factures.typeAcompte')
    if (num.includes('sol') || title.includes('solde')) return t('proDash.factures.typeSolde')
    return t('proDash.factures.title')
  }

  // Quick Action helpers — méthode pro BTP 2026.
  const subTypeOf = (doc: PersistedDocument): string =>
    ((doc as unknown as Record<string, unknown>).factureSubType as string | undefined) || 'standard'
  // Compte les acomptes déjà émis pointant vers cette facture parente (pour
  // proposer le bon N° d'acompte par défaut dans la modale).
  const countAcomptesFor = (parentNumber: string): number =>
    factureDocs.filter(d =>
      subTypeOf(d) === 'acompte' &&
      ((d as unknown as Record<string, unknown>).parentInvoiceNumber as string | undefined) === parentNumber,
    ).length
  // Ordres d'acomptes déjà émis pour cette facture (échéancier du devis) —
  // pour désactiver les étapes déjà facturées et empêcher une double émission.
  const emittedOrdresFor = (parentNumber: string): number[] =>
    factureDocs
      .filter(d =>
        subTypeOf(d) === 'acompte' &&
        ((d as unknown as Record<string, unknown>).parentInvoiceNumber as string | undefined) === parentNumber,
      )
      .map(d => Number((d as unknown as Record<string, unknown>).acompteOrdre))
      .filter(n => Number.isFinite(n))
  // Vérifie qu'un avoir n'a pas déjà été émis pour cette facture (1 seul avoir
  // par facture, sinon comptabilité ambiguë — cf. BOI-TVA-DECLA-30-20-20-30 §70).
  const hasAvoirFor = (parentNumber: string): boolean =>
    factureDocs.some(d =>
      (subTypeOf(d) === 'avoir' || d.docType === 'avoir') &&
      ((d as unknown as Record<string, unknown>).parentInvoiceNumber as string | undefined) === parentNumber,
    )

  const buildAvoirPrefill = (
    parent: PersistedDocument,
    p: { motif: string; type: 'totale' | 'partielle' },
  ): PersistedDocument => {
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
      docDate: new Date().toISOString().slice(0, 10),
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

  return (
    <div className="v5-fade">
      <div className="v5-pg-t"><h1>{t('proDash.factures.title')}</h1><p>{t('proDash.factures.subtitleV5')}</p></div>

      {/* Search + Create */}
      <div className="v5-search">
        <input
          className="v5-search-in"
          placeholder={t('proDash.factures.rechercher')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label={t('proDash.factures.rechercher')}
        />
        <BoutonsTelechargementGroupe
          nbAffiches={filtered.length}
          nbSelectionnes={facturesCochees.length}
          progression={progression}
          onTelecharger={() => { void telechargerListe() }}
          onVider={selection.vider}
          onAnnuler={annuler}
          t={t}
        />
        <button className="v5-btn v5-btn-p" onClick={() => openFactureForm()}>
          {t('proDash.factures.nouvelle')}
        </button>
      </div>

      {/* Filtre par type (méthode pro 2026) : afficher Tous / Factures / Acomptes / Avoirs. */}
      <div className="puces-choix" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {FILTRES_TYPE_FACTURES.map(([key, nom]) => {
          const label = t(`proDash.documentsListe.filtresTypeFactures.${nom}`)
          const active = typeFilter === key
          const count = factureDocs.filter(d => docMatchesType(d, key)).length
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTypeFilter(key)}
              aria-pressed={active}
              style={{
                padding: '6px 14px', borderRadius: 6, fontSize: 13, cursor: 'pointer', fontWeight: active ? 700 : 500,
                border: `1px solid ${active ? 'var(--tv-primary, var(--primary-yellow, #FFC107))' : '#ddd'}`,
                background: active ? 'var(--tv-primary-bg, rgba(255, 193, 7, 0.15))' : '#fff',
                color: active ? '#7A5900' : '#444',
              }}
            >
              {label} ({count})
            </button>
          )
        })}
      </div>

      {/* Filtre par statut : Toutes / Hors brouillons / Émises / Payées / Brouillons (puces partagées avec les devis). */}
      <FiltreStatut
        options={FILTRES_STATUT_FACTURES.map(([cle, nom]) => ({
          cle,
          libelle: t(`proDash.documentsListe.filtresFactures.${nom}`),
          nombre: factureDocs.filter(d => docMatchesStatus(d, cle)).length,
        }))}
        actif={statusFilter}
        onChoisir={setStatusFilter}
      />

      {/* Table */}
      <div className="v5-card" style={{ overflowX: 'auto' }}>
        <table className="v5-dt">
          <thead>
            <tr>
              <EnteteSelection etat={selection.etatEntete} onBasculer={selection.basculerTout} t={t} />
              <th>{t('proDash.factures.colNum')}</th>
              <th>{t('proDash.factures.colClient')}</th>
              <th>{t('proDash.factures.colType')}</th>
              <th>{t('proDash.factures.colMontantTTC')}</th>
              <th>{t('proDash.factures.colStatut')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length > 0 ? filtered.map((doc, i) => {
              const totalHT = computeDocumentTotalHT(doc)
              // FR-V1.3 — Affiche le total brut des lignes, identique au PDF generator V3
              // et à `total_ttc_cents` en DB (source de vérité légale, art. L441-9 C. com.).
              // L'ancienne multiplication `totalTTC * firstAcompte.pourcentage / 100`
              // divergeait du PDF : incident Gourdon/Plessis 2026-05-26 (UI = 50% du PDF
              // car les acomptes[] persistaient en raw_data même quand acomptesEnabled=false).
              // Pour un acompte propre, l'utilisateur édite les lignes pour qu'elles
              // représentent directement l'acompte consolidé par TVA (workflow Gourdon :
              // "Acompte 50% — Travaux d'amélioration (TVA 10%)" + "(TVA 20%)", art. 269-2-c CGI).
              const totalTTC = totalTtcListe(doc, orgRole)
              const badge = getV5Badge(doc)
              return (
                <tr key={`v5-fac-${i}`} style={{ cursor: 'pointer' }} onClick={() => { setConvertingDevis(doc); setShowFactureForm(true) }}>
                  <CelluleSelection
                    coche={selection.estSelectionne(doc)}
                    onBasculer={plage => selection.basculer(doc, plage)}
                    libelle={`${t('proDash.documentsListe.selectionner')} ${doc.docNumber || doc.clientName || ''}`.trim()}
                  />
                  <td style={{ fontWeight: 600 }}>{doc.docNumber || tx('Brouillon')}</td>
                  <td>
                    {doc.clientName || t('proDash.factures.nonRenseigne')}
                    <IndiceResultat indice={recherche.indiceDe(doc)} t={t} />
                  </td>
                  <td>{guessType(doc)}</td>
                  <td>{totalTTC.toLocaleString(dateLocale, { maximumFractionDigits: 0 })} €</td>
                  <td><span className={badge.cls}>{badge.label}</span></td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                      {doc.status !== 'envoye' && doc.status !== 'pending' && !STATUTS_APRES_ENVOI.has(doc.status ?? '') && (
                        <button className="v5-btn v5-btn-sm" onClick={e => {
                          e.stopPropagation()
                          // BTP : un brouillon sans numéro ne passe pas « envoyé » : il s'émet par « Valider et
                          // enregistrer », qui lui donne son numéro.
                          if (orgRole === 'pro_societe' && !aNumeroDefinitif({ docNumber: doc.docNumber })) {
                            toast.error(tx("Ce brouillon n'a pas encore de numéro : ouvrez-le et cliquez sur « Valider et enregistrer » pour l'émettre."))
                            return
                          }
                          const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
                          const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
                          const now = new Date().toISOString()
                          const updDocs = (docs as PersistedDocument[]).map(d => estLeDocument(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                          const updDrafts = (drafts as PersistedDocument[]).map(d => estLeDocument(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                          localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(updDocs))
                          localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(updDrafts))
                          // FR-V1.2 — functional update preserves DB-only entries (cf. incident Sud travaux 2026-05-26)
                          setSavedDocuments(prev => prev.map(d => estLeDocument(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d))
                        }}>
                          {t('proDash.factures.marquerEnvoyee')}
                        </button>
                      )}
                      {doc.clientEmail && (
                        <button className="v5-btn v5-btn-sm" onClick={e => {
                          e.stopPropagation()
                          // Société BTP : dans la langue de ses documents, comme la facture jointe. Artisan : inchangé.
                          const langueMail = langueDocumentsBtp(artisan, locale)
                          const tm: (cle: string) => string = orgRole === 'pro_societe' && langueMail !== locale ? traducteurPour(langueMail) : t
                          const subject = encodeURIComponent(`${tm('proDash.factures.title')} ${doc.docNumber} — ${artisan?.company_name || 'Fixit'}`)
                          const body = encodeURIComponent(`${tm('proDash.factures.emailSalutation')} ${doc.clientName || ''},\n\n${tm('proDash.factures.emailCorps').replace('{docNumber}', doc.docNumber).replace('{montant}', totalHT.toFixed(2))}\n\n${tm('proDash.factures.emailFormule')},\n${artisan?.company_name || ''}${artisan?.phone ? '\n' + artisan.phone : ''}`)
                          window.open(`mailto:${encodeURIComponent(doc.clientEmail ?? '')}?subject=${subject}&body=${body}`)
                          // BTP : un brouillon sans numéro reste un brouillon (il s'émet par « Valider et enregistrer »).
                          if (orgRole === 'pro_societe' && !aNumeroDefinitif({ docNumber: doc.docNumber })) return
                          // Payée, annulée, remboursée, en retard : l'e-mail part, le statut ne recule pas.
                          if (STATUTS_APRES_ENVOI.has(doc.status ?? '')) return
                          const allDocs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
                          const allDrafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
                          const now = new Date().toISOString()
                          const uDocs = (allDocs as PersistedDocument[]).map(d => estLeDocument(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                          const uDrafts = (allDrafts as PersistedDocument[]).map(d => estLeDocument(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                          localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(uDocs))
                          localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(uDrafts))
                          // FR-V1.2 — functional update preserves DB-only entries (cf. incident Sud travaux 2026-05-26)
                          setSavedDocuments(prev => prev.map(d => estLeDocument(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d))
                        }}>
                          {t('proDash.factures.envoyerEmail')}
                        </button>
                      )}
                      {(orgRole === 'artisan' || orgRole === 'pro_societe') && (
                        <button className="v5-btn v5-btn-sm" title={t('proDash.factures.telechargerPDF')} onClick={async e => {
                          e.stopPropagation()
                          try {
                            await downloadSavedDevis(doc as Parameters<typeof downloadSavedDevis>[0], {
                              locale: locale as 'fr' | 'pt' | 'en',
                              t,
                              artisan: artisan ? {
                                id: idFicheDocuments(artisan),
                                company_name: artisan.company_name,
                                logo_url: (artisan as { logo_url?: string | null }).logo_url ?? null,
                                rm: (artisan as { rm?: string | null }).rm ?? null,
                                rc_pro: (artisan as { rc_pro?: string | null }).rc_pro ?? null,
                              } : null,
                              useBtpDesign,
                            })
                          } catch (err) {
                            console.error('[Facture] download failed', err)
                            toast.error(t('proDash.factures.erreurPDF'))
                          }
                        }}>
                          {t('proDash.factures.telecharger')}
                        </button>
                      )}
                      {/* « Marquer payée » : factures/acomptes émis non encore payés, en retard compris (le serveur l'accepte ;
                          « Marquer envoyée » n'y ramène plus, STATUTS_APRES_ENVOI). */}
                      {['envoye', 'pending', 'overdue', 'en_retard'].includes(doc.status ?? '') && subTypeOf(doc) !== 'avoir' && doc.docType !== 'avoir' && (
                        <button
                          className="v5-btn v5-btn-sm"
                          title={tx('Marquer cette facture comme payée')}
                          onClick={e => {
                            e.stopPropagation()
                            setPaiementCible(doc)
                          }}
                          style={{ borderColor: '#16a34a', color: '#15803d' }}
                        >
                          {tx('Marquer payée')}
                        </button>
                      )}
                      {/* Document payé : sa date de paiement se note ou se corrige (fenêtre « Payée », date seule). */}
                      {(doc.status === 'paid' || doc.status === 'payee') && subTypeOf(doc) !== 'avoir' && doc.docType !== 'avoir' && (
                        <button
                          className="v5-btn v5-btn-sm"
                          title={t('proDash.factures.paiement.boutonDateTitre')}
                          onClick={e => {
                            e.stopPropagation()
                            setPaiementCible(doc)
                          }}
                          style={{ borderColor: '#16a34a', color: '#15803d' }}
                        >
                          {t('proDash.factures.paiement.datePaiement')}
                        </button>
                      )}
                      {/* Quick Actions BTP pro — méthode pro 2026 :
                          « → Acompte » (art. 289 CGI, fractionnement Henrri/EBP-style)
                          « → Avoir »  (art. 272 CGI, BOI-TVA-DECLA-30-20-20-30 §70).
                          Visibles uniquement sur factures émises (envoye/pending),
                          standard (pas acompte/situation/avoir), et avec un total
                          non nul. « → Avoir » désactivé si un avoir existe déjà. */}
                      {/* « → Acompte » : BTP ET artisan (franchise 293 B gérée par le modèle V2). */}
                      {(orgRole === 'pro_societe' || orgRole === 'artisan') && (doc.status === 'envoye' || doc.status === 'pending') &&
                        subTypeOf(doc) === 'standard' && doc.docType !== 'avoir' && totalTTC > 0 && (
                          <button
                            className="v5-btn v5-btn-sm"
                            title={t('proDash.factures.toAcompteTitle')}
                            onClick={e => { e.stopPropagation(); setAcompteParent(doc) }}
                            style={{ borderColor: 'var(--tv-primary-border, var(--primary-yellow, #FFC107))', color: '#7A5900' }}
                          >
                            {t('proDash.factures.toAcompte')}
                          </button>
                      )}
                      {orgRole === 'pro_societe' && (doc.status === 'envoye' || doc.status === 'pending') &&
                        subTypeOf(doc) !== 'avoir' && doc.docType !== 'avoir' && (
                          <button
                            className="v5-btn v5-btn-sm"
                            title={hasAvoirFor(doc.docNumber) ? t('proDash.factures.toAvoirAlreadyTitle') : t('proDash.factures.toAvoirTitle')}
                            onClick={e => { e.stopPropagation(); setAvoirParent(doc) }}
                            disabled={hasAvoirFor(doc.docNumber)}
                            style={{ borderColor: 'var(--tv-red, #D32F2F)', color: 'var(--tv-red, #7A1F1F)', opacity: hasAvoirFor(doc.docNumber) ? 0.5 : 1 }}
                          >
                            {t('proDash.factures.toAvoir')}
                          </button>
                      )}
                      <button className="v5-btn v5-btn-sm v5-btn-d" onClick={e => {
                        e.stopPropagation()
                        onRemoveDoc(doc)
                      }}>
                        {estFactureBrouillon(doc, orgRole)
                          ? t('proDash.factures.supprimer')
                          : (locale === 'pt' ? 'Anular' : 'Annuler')}
                      </button>
                    </div>
                  </td>
                </tr>
              )
            }) : (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: tv.textMid }}>
                  {search || typeFilter !== 'all' || statusFilter !== 'all'
                    ? t('proDash.factures.aucuneRecherche')
                    : t('proDash.factures.aucune')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {acompteParent && (
        <AcompteQuickModal
          parent={acompteParent}
          existingCount={countAcomptesFor(acompteParent.docNumber)}
          emittedOrdres={emittedOrdresFor(acompteParent.docNumber)}
          langueDocument={orgRole === 'pro_societe' ? langueDocumentsBtp(artisan, locale) : undefined}
          langueEcran={locale === 'pt' ? 'pt' : 'fr'}
          onClose={() => setAcompteParent(null)}
          onConfirm={async (params) => {
            // Émission DIRECTE (méthode pro 2026) : le % est appliqué à TOUTES
            // les lignes (TVA conservées), puis l'acompte est émis en un clic —
            // numéro AC- définitif, statut émis, persistance + sync DB, modèle V3.
            const parent = acompteParent
            // BTP : une ligne par taux de TVA, dans la langue de la société et non dans celle de l'écran
            // (lib/btp/langue-documents.ts). Artisan : lignes de la facture au pourcentage, inchangé.
            const prefilled = orgRole === 'pro_societe'
              ? buildAcompteParTauxPrefill(parent as unknown as Record<string, unknown>, params, { locale: langueDocumentsBtp(artisan, locale) })
              : buildAcomptePrefill(parent as unknown as Record<string, unknown>, params)
            setAcompteParent(null)
            const estBtp = orgRole === 'pro_societe'
            const tid = toast.loading(tx("Émission de l'acompte…"))
            try {
              const emitted = await emitDocument({
                // BTP : RIB, forme juridique et adresse du siège du profil au jour de l'émission, pas ceux figés dans la
                // facture parente.
                payload: estBtp
                  ? appliquerAdresseSiegeCourante(
                      appliquerFormeProfil(appliquerRibCourant(prefilled, await chargerRibProfil()), (artisan as { legal_form?: string } | null)?.legal_form),
                      artisan,
                    )
                  : prefilled,
                artisanId: artisan.id,
                ficheId: idFicheDocuments(artisan),
                // BTP : numéro du serveur seulement, place du navigateur vérifiée avant de le tirer
                // (lib/emission-hors-serveur.ts). Artisan : repli local d'origine, préfixes selon la langue de sa fiche.
                getNumber: estBtp
                  ? () => fetchNextDocNumber('acompte', artisan.id, { repliLocal: false, uidSerie: artisan.user_id })
                  : () => fetchNextDocNumber('acompte', artisan.id, { portugais: fichePortugaise(artisan) }),
                sync: syncDocumentSafe,
                ...(estBtp ? { verifierPlaceAvantNumero: true } : {}),
              })
              setSavedDocuments(prev => [...prev, emitted as unknown as PersistedDocument])
              // Échéance enregistrée en français (« À la signature »), affichée traduite.
              toast.success(
                tx('Acompte {pourcentage}% émis : {numero} — {declencheur}', {
                  pourcentage: params.percentage, numero: String(emitted.docNumber), declencheur: tx(params.declencheur),
                }),
                { id: tid },
              )
            } catch (err) {
              console.warn('[AcompteEmit] émission échouée', err)
              // Sur /pt, message portugais général : messageEmissionArretee n'existe qu'en français (comme DevisSection).
              const message = estBtp && locale !== 'pt' ? messageEmissionArretee(err, 'acompte', 'emission') : null
              toast.error(message ?? tx("Impossible d'émettre l'acompte. Réessayez."), { id: tid })
            }
          }}
        />
      )}
      {paiementCible && (
        <PaiementFactureModal
          // Un document, une fenêtre neuve : sans clé, ouvrir un autre document gardait l'état (dates) du précédent.
          key={clePaiement(paiementCible)}
          facture={paiementCible}
          acomptes={acomptesDeLaFacture(paiementCible, factureDocs)}
          montantTtc={montantTtc}
          locale={locale}
          t={t}
          aujourdHui={dateDuJourLocale()}
          onClose={() => setPaiementCible(null)}
          onConfirm={enregistrerPaiements}
        />
      )}
      {avoirParent && (
        <AvoirQuickModal
          parent={avoirParent}
          onClose={() => setAvoirParent(null)}
          onConfirm={(params) => {
            const prefilled = buildAvoirPrefill(avoirParent, params)
            setAvoirParent(null)
            openFactureForm(prefilled)
            toast.success(tx("Avoir préparé sur {numero}. Numéro attribué à l'enregistrement.", { numero: avoirParent.docNumber }))
          }}
        />
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════
   Quick Action Modals — Acompte & Avoir (méthode pro BTP 2026)
   ═══════════════════════════════════════════════════════ */

export function AcompteQuickModal({
  parent,
  existingCount,
  emittedOrdres = [],
  langueDocument,
  langueEcran,
  onClose,
  onConfirm,
}: {
  parent: PersistedDocument
  existingCount: number
  emittedOrdres?: number[]
  /** Société BTP : langue de ses documents (lib/btp/langue-documents.ts), où l'échéance saisie sera imprimée. */
  langueDocument?: 'fr' | 'pt'
  /**
   * Langue de l'écran qui ouvre la fenêtre. La liste des factures la passe (portugais sur /pt pour la société et
   * l'artisan, 02/12/2026) ; sans elle (liste des devis), règle d'avant : portugais pour une société BTP sur /pt,
   * français pour l'artisan, comme le reste de son écran Devis.
   */
  langueEcran?: 'fr' | 'pt'
  onClose: () => void
  onConfirm: (p: { percentage: number; ordre: number; total: number; declencheur: string }) => void
}) {
  useFermetureParEchap(true, onClose)
  const { orgRole } = useOrgRoleContext()
  const locale = useLocale()
  const langue = langueEcran ?? (orgRole === 'pro_societe' && locale === 'pt' ? 'pt' : 'fr')
  const isPt = langue === 'pt'
  const tx = traducteurListe(langue)
  const formatMontant = (n: number) =>
    n.toLocaleString(isPt ? 'pt-PT' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  // L'échéance est un texte du DOCUMENT : enregistrée telle quelle (« À la signature » par défaut, que
  // lib/acompte-par-taux.ts traduit sur un adiantamento portugais). Elle n'est affichée en portugais que si le document
  // l'est aussi : une société française ouverte sur /pt garde « À la signature », sinon un texte portugais retouché
  // partirait dans sa facture française.
  const echeanceEnPortugais = isPt && langueDocument === 'pt'
  // Échéancier hérité du devis (méthode pro 2026) : la facture porte les
  // acomptes définis sur le devis (ex. 50/30/20). On les propose en 1 clic ;
  // le % choisi vient EXACTEMENT du devis, pas d'une saisie libre.
  const echeancier = (Array.isArray((parent as { acomptes?: DevisAcompte[] }).acomptes)
    ? ((parent as { acomptes?: DevisAcompte[] }).acomptes as DevisAcompte[])
    : []
  ).filter(a => a && a.pourcentage > 0).sort((a, b) => a.ordre - b.ordre)
  const sourceDevis = (parent as { sourceDevisNumber?: string }).sourceDevisNumber
  // Franchise en base (art. 293 B CGI, artisan EI/auto/micro) : pas de mention TVA.
  const isFranchise = (parent as { tvaEnabled?: boolean }).tvaEnabled === false

  const [percentage, setPercentage] = useState<number>(30)
  const [ordre, setOrdre] = useState<number>(existingCount + 1)
  const [total, setTotal] = useState<number>(Math.max(existingCount + 1, 3))
  const [declencheur, setDeclencheur] = useState<string>('À la signature')

  // Base = total HT réel du document (lines + materialLines + fraisLines +
  // fraisAnnexes + customTables), pas seulement `lines` — cohérent avec le
  // montant mis à l'échelle par buildAcomptePrefill. Sinon l'aperçu « Base
  // facturée / Cet acompte » affichait un sous-total partiel.
  const parentTotal = computeDocumentTotalHT(parent as unknown as Parameters<typeof computeDocumentTotalHT>[0])
  const calcAcompte = Math.round((parentTotal * percentage / 100) * 100) / 100
  const remaining = Math.round((parentTotal - calcAcompte) * 100) / 100

  const valid = percentage >= 1 && percentage <= 100 && ordre >= 1 && total >= ordre && declencheur.trim().length >= 1

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="acompte-modal-title"
      onClick={onClose}
      className="fen-rapide-voile"
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#fff', borderRadius: 8, padding: 24, maxWidth: 520, width: '90%',
          boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
        }}
      >
        <h3 id="acompte-modal-title" className="fen-rapide-titre" style={{ margin: '0 0 4px', fontSize: 18 }}>
          {tx('→ Acompte sur facture {numero}', { numero: parent.docNumber })}
        </h3>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--tv-text-secondary, #666)' }}>
          {tx("Méthode pro 2026 — facturation d'un versement avant prestation (art. 289 CGI).")}{' '}
          {isFranchise
            ? tx('TVA non applicable (art. 293 B du CGI).')
            : tx("TVA exigible à l'encaissement (BOFIP-TVA-DECLA-30-10-20).")}
        </p>
        <div className="fen-rapide-bloc" style={{ background: 'var(--tv-primary-bg, rgba(255, 193, 7, 0.06))', border: '1px solid var(--tv-primary-border, rgba(255, 193, 7, 0.4))', borderRadius: 6, padding: 12, marginBottom: 16, fontSize: 12 }}>
          {/* Séparateur : tiret long en français (inchangé), point médian en portugais. */}
          <div><strong>{tx('Base facturée :')}</strong> {parent.docNumber} {isPt ? '·' : '—'} {formatMontant(parentTotal)} €</div>
          <div><strong>{tx('Acomptes déjà émis :')}</strong> {existingCount}</div>
          <div style={{ marginTop: 6, color: '#7A5900' }}><strong>{tx('Cet acompte :')}</strong> {formatMontant(calcAcompte)} € {isPt ? '·' : '—'} <strong>{tx('Restant après :')}</strong> {formatMontant(remaining)} €</div>
        </div>

        {echeancier.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 12, color: '#444', marginBottom: 8 }}>
              <strong>{tx('Échéancier du devis')}{sourceDevis ? ` ${sourceDevis}` : ''}</strong> {tx("— 1 clic pour émettre l'acompte :")}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {echeancier.map((ac) => {
                const done = emittedOrdres.includes(ac.ordre)
                const montant = Math.round((parentTotal * ac.pourcentage / 100) * 100) / 100
                return (
                  <button
                    key={ac.id || ac.ordre}
                    type="button"
                    className="fen-rapide-bloc"
                    // Toujours cliquable : la ré-émission reste possible (avoir +
                    // nouvel acompte, correction…). Un acompte déjà émis est juste
                    // marqué visuellement « déjà émis » (vert), pas désactivé.
                    onClick={() => onConfirm({
                      percentage: ac.pourcentage,
                      ordre: ac.ordre,
                      total: echeancier.length,
                      declencheur: (ac.declencheur || ac.label || `Acompte ${ac.ordre}`).trim(),
                    })}
                    title={done ? tx('Acompte déjà émis — cliquez pour le ré-émettre') : undefined}
                    style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8,
                      padding: '10px 12px', borderRadius: 6, fontSize: 13, textAlign: 'left',
                      border: `1px solid ${done ? 'var(--tv-green, #16a34a)' : 'var(--tv-primary-border, var(--primary-yellow, #FFC107))'}`,
                      background: done ? 'var(--tv-green-light, rgba(22, 163, 74, 0.06))' : 'var(--tv-primary-bg, rgba(255, 193, 7, 0.08))',
                      color: '#111', fontWeight: 600, cursor: 'pointer', opacity: 1,
                    }}
                  >
                    <span>
                      {tx('Acompte {ordre} — {pourcentage} %', { ordre: ac.ordre, pourcentage: ac.pourcentage })}
                      {ac.declencheur ? ` · ${tx(ac.declencheur)}` : ''}
                      {done ? ` · ${tx('✓ déjà émis')}` : ''}
                    </span>
                    <span style={{ fontWeight: 700, whiteSpace: 'nowrap', color: done ? 'var(--tv-green, #16a34a)' : '#111' }}>
                      {formatMontant(montant)} €
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)', marginTop: 12 }}>{tx('ou montant personnalisé :')}</div>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
          <label style={{ display: 'block', fontSize: 12 }}>
            <span style={{ display: 'block', marginBottom: 4, color: '#444' }}>{tx('Pourcentage *')}</span>
            <input
              type="number" min={1} max={100} step="0.01" value={percentage}
              onChange={(e) => setPercentage(parseFloat(e.target.value) || 0)}
              style={{ width: '100%', padding: 6, border: '1px solid var(--tv-border, #ddd)', borderRadius: 4 }}
            />
          </label>
          <label style={{ display: 'block', fontSize: 12 }}>
            <span style={{ display: 'block', marginBottom: 4, color: '#444' }}>{tx("N° d'acompte *")}</span>
            <input
              type="number" min={1} value={ordre}
              onChange={(e) => setOrdre(parseInt(e.target.value, 10) || 1)}
              style={{ width: '100%', padding: 6, border: '1px solid var(--tv-border, #ddd)', borderRadius: 4 }}
            />
          </label>
          <label style={{ display: 'block', fontSize: 12 }}>
            <span style={{ display: 'block', marginBottom: 4, color: '#444' }}>{tx('Sur (total) *')}</span>
            <input
              type="number" min={1} value={total}
              onChange={(e) => setTotal(parseInt(e.target.value, 10) || 1)}
              style={{ width: '100%', padding: 6, border: '1px solid var(--tv-border, #ddd)', borderRadius: 4 }}
            />
          </label>
        </div>
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
            {[20, 30, 50].map(preset => (
              <button
                key={preset}
                type="button"
                className="pastille-ronde"
                onClick={() => setPercentage(preset)}
                style={{
                  padding: '4px 10px', fontSize: 11, borderRadius: 4,
                  border: `1px solid ${percentage === preset ? 'var(--tv-primary, var(--primary-yellow, #FFC107))' : 'var(--tv-border, #ddd)'}`,
                  background: percentage === preset ? 'var(--tv-primary-bg, rgba(255, 193, 7, 0.15))' : '#fff',
                  cursor: 'pointer', fontWeight: percentage === preset ? 700 : 500,
                }}
              >
                {preset} %
              </button>
            ))}
          </div>
        </div>
        <label style={{ display: 'block', fontSize: 12, marginBottom: 16 }}>
          <span style={{ display: 'block', marginBottom: 4, color: '#444' }}>{tx('Déclencheur *')}</span>
          <input
            type="text"
            // Valeur enregistrée inchangée ; « À la signature » s'affiche « Na adjudicação » si le document est portugais.
            value={echeanceEnPortugais ? tx(declencheur) : declencheur}
            onChange={(e) => setDeclencheur(e.target.value)}
            placeholder={echeanceEnPortugais
              ? tx('À la signature / Mi-chantier / Livraison / …')
              : 'À la signature / Mi-chantier / Livraison / …'}
            style={{ width: '100%', padding: 6, border: '1px solid var(--tv-border, #ddd)', borderRadius: 4 }}
          />
        </label>
        <div className="fen-rapide-pied" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} style={{ padding: '8px 16px', borderRadius: 4, border: '1px solid var(--tv-border, #ddd)', background: '#fff', cursor: 'pointer' }}>{tx('Annuler')}</button>
          <button
            type="button"
            disabled={!valid}
            onClick={() => onConfirm({ percentage, ordre, total, declencheur: declencheur.trim() })}
            className="factures-valider"
            style={{
              padding: '8px 16px', borderRadius: 4, border: 'none',
              background: valid ? 'var(--tv-primary-fill, var(--primary-yellow, #FFC107))' : 'var(--tv-primary-fill, #ddd)',
              color: '#111', fontWeight: 700, cursor: valid ? 'pointer' : 'not-allowed',
            }}
          >
            {tx("Émettre l'acompte")}
          </button>
        </div>
      </div>
    </div>
  )
}

function AvoirQuickModal({
  parent,
  onClose,
  onConfirm,
}: {
  parent: PersistedDocument
  onClose: () => void
  onConfirm: (p: { motif: string; type: 'totale' | 'partielle' }) => void
}) {
  useFermetureParEchap(true, onClose)
  // Textes : portugais pour une société BTP sur /pt (seule à avoir « → Avoir »), français tel quel sinon.
  const locale = useLocale()
  const isPt = locale === 'pt'
  const tx = traducteurListe(locale)
  const formatMontant = (n: number) =>
    n.toLocaleString(isPt ? 'pt-PT' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const [motif, setMotif] = useState<string>('')
  const [type, setType] = useState<'totale' | 'partielle'>('totale')
  const motifLen = motif.trim().length
  const valid = motifLen >= 5 && motifLen <= 500

  // Total réel du document (lines + materialLines + fraisLines + fraisAnnexes +
  // customTables) — pas seulement `lines` — pour que l'aperçu « Facture annulée /
  // Total avoir » reflète le vrai montant soldé (cf. fix identique sur l'acompte).
  const parentTotal = computeDocumentTotalHT(parent as unknown as Parameters<typeof computeDocumentTotalHT>[0])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="avoir-modal-title"
      onClick={onClose}
      className="fen-rapide-voile"
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#fff', borderRadius: 8, padding: 24, maxWidth: 520, width: '90%',
          boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
        }}
      >
        <h3 id="avoir-modal-title" className="fen-rapide-titre" style={{ margin: '0 0 4px', fontSize: 18, color: 'var(--tv-red, #7A1F1F)' }}>
          {tx('→ Avoir (note de crédit) sur {numero}', { numero: parent.docNumber })}
        </h3>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--tv-text-secondary, #666)' }}>
          {tx("Méthode pro BTP 2026 — annulation totale ou partielle d'une facture émise. Rectification TVA collectée par l'émetteur / déductible par le preneur (art. 272 CGI + BOI-TVA-DECLA-30-20-20-30 §70).")}
        </p>
        <div className="fen-rapide-bloc" style={{ background: 'var(--tv-red-bg, rgba(211, 47, 47, 0.05))', border: '1px solid var(--tv-red-bg, rgba(211, 47, 47, 0.3))', borderRadius: 6, padding: 12, marginBottom: 16, fontSize: 12 }}>
          <div><strong>{tx('Facture annulée :')}</strong> {parent.docNumber} {isPt ? '·' : '—'} {formatMontant(parentTotal)} €</div>
          <div style={{ marginTop: 4, color: 'var(--tv-red, #7A1F1F)' }}><strong>{tx('Total avoir :')}</strong> {formatMontant(-parentTotal)} € {tx('(montants négatifs)')}</div>
        </div>
        <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
          {(['totale', 'partielle'] as const).map(opt => (
            <label key={opt} className="fen-rapide-bloc" style={{ flex: 1, padding: 10, border: `1.5px solid ${type === opt ? 'var(--tv-red, #D32F2F)' : 'var(--tv-border, #ddd)'}`, borderRadius: 6, cursor: 'pointer', background: type === opt ? 'var(--tv-red-bg, rgba(211, 47, 47, 0.05))' : '#fff' }}>
              <input
                type="radio"
                name="avoir-type"
                value={opt}
                checked={type === opt}
                onChange={() => setType(opt)}
                style={{ marginRight: 8 }}
              />
              <strong style={{ fontSize: 13 }}>{opt === 'totale' ? tx('Annulation totale') : tx('Annulation partielle')}</strong>
              <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #666)', marginTop: 3 }}>
                {opt === 'totale' ? tx('Reprend toutes les lignes en négatif') : tx('Sélectionne les lignes à annuler dans le formulaire')}
              </div>
            </label>
          ))}
        </div>
        <label style={{ display: 'block', fontSize: 12, marginBottom: 16 }}>
          <span style={{ display: 'block', marginBottom: 4, color: '#444' }}>
            {tx("Motif d'annulation *")}{' '}
            <span style={{ color: 'var(--tv-text-mid, #999)', fontWeight: 400 }}>{tx('(5–500 caractères, preuve fiscale L123-22) — {nombre}/500', { nombre: motifLen })}</span>
          </span>
          <textarea
            rows={3}
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
            placeholder={tx('Ex : erreur de facturation client, retour matériel défectueux, sortie comptable annulée…')}
            style={{ width: '100%', padding: 8, border: `1px solid ${valid || motifLen === 0 ? 'var(--tv-border, #ddd)' : 'var(--tv-red, #D32F2F)'}`, borderRadius: 4, resize: 'vertical', fontFamily: 'inherit', fontSize: 13 }}
          />
        </label>
        <div className="fen-rapide-pied" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} style={{ padding: '8px 16px', borderRadius: 4, border: '1px solid var(--tv-border, #ddd)', background: '#fff', cursor: 'pointer' }}>{tx('Annuler')}</button>
          <button
            type="button"
            disabled={!valid}
            onClick={() => onConfirm({ motif: motif.trim(), type })}
            className="factures-valider"
            style={{
              padding: '8px 16px', borderRadius: 4, border: 'none',
              background: valid ? 'var(--tv-red, #D32F2F)' : 'var(--tv-red, #ddd)',
              color: '#fff', fontWeight: 700, cursor: valid ? 'pointer' : 'not-allowed',
            }}
          >
            {tx("Préparer l'avoir")}
          </button>
        </div>
      </div>
    </div>
  )
}
