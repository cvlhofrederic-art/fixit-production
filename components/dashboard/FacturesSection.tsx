'use client'

import { useCallback, useState } from 'react'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import DevisFactureForm from '@/components/DevisFactureForm'
import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import DocumentCancelModal from '@/components/DocumentCancelModal'
import ConfirmDraftDeleteDialog from '@/components/ConfirmDraftDeleteDialog'
import { estFactureBrouillon, useFactures, type Factures } from '@/hooks/dashboard/useFactures'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'
import { Artisan, Service, Booking } from '@/lib/types'
import { DevisFactureData, DevisAcompte } from '@/lib/devis-types'
import { computeDocumentTotalHT } from '@/lib/devis-totals'
import { idFicheDocuments } from '@/lib/documents/identite-documents'
import { avisoRascunhoPendente, faturacaoInvoiceXpress } from '@/lib/invoicexpress/societes'
import { getDocSeq, compareDocsForList, dedupeDocsByIdentity, optionsFusionPourRole } from '@/lib/devis-utils'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { traducteurDevisBtp, type TraducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { dateDuJourLocale } from '@/lib/documents/date-paiement'
import { STATUTS_APRES_ENVOI, totalTtcListe, type PersistedDocument } from '@/lib/documents/liste-factures'
import { acomptesDeLaFacture, clePaiement, sousTypeFacture } from '@/lib/documents/paiement-facture'
import PaiementFactureModal, { libellePayeeLe } from '@/components/dashboard/PaiementFactureModal'
import { aNumeroDefinitif } from '@/lib/facture-depuis-devis'
import { useThemeVars, ThemeVars } from './useThemeVars'
import { useOrgRoleContext, type OrgRole } from '@/lib/hooks/useOrgRoleContext'
import type { ChampRecherche } from '@/lib/documents/recherche-documents'
import {
  BoutonsTelechargementGroupe, CelluleSelection, EnteteSelection, FiltreStatut, IndiceResultat,
  cleDocumentBtp, useRechercheDocuments, useSelectionDocuments, useTelechargementGroupe,
} from '@/components/dashboard/documents/OutilsListeDocuments'

// Colonnes de la liste V5 des factures : une recherche qui les touche n'a pas besoin d'indice « trouvé dans… ».
const CHAMPS_VISIBLES_FACTURES: ReadonlySet<ChampRecherche> = new Set<ChampRecherche>(['numero', 'client', 'montant'])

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
    // deux factures distinctes au même numéro restent toutes les deux, et un brouillon
    // plus récent dans la liste y reste (optionsFusionPourRole).
    setSavedDocuments(prev => dedupeDocsByIdentity(prev, [...localDocs, ...localDrafts], optionsFusionPourRole(orgRole)))
  }

  const factures = useFactures({ artisan, savedDocuments, setSavedDocuments, openFactureForm, orgRole, useBtpDesign })
  const {
    factureDocs, cancellingDoc, setCancellingDoc, handleCancelled, handleRemoveDoc,
    pendingDraftDelete, setPendingDraftDelete, confirmPendingDraftDelete,
  } = factures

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
          factures={factures}
          setShowFactureForm={setShowFactureForm}
          setConvertingDevis={setConvertingDevis}
          openFactureForm={openFactureForm}
          artisan={artisan}
          dateLocale={dateLocale}
          locale={locale}
          t={t}
          tv={tv}
          orgRole={orgRole}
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
          aviso={avisoRascunhoPendente(pendingDraftDelete, locale === 'pt')}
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
                              factures.marquerEnvoyee(doc)
                            }}>
                              {t('proDash.factures.marquerEnvoyee')}
                            </button>
                          )}
                          <button className="v22-btn v22-btn-sm" title={t('proDash.factures.telechargerPDF')} onClick={(e) => {
                            e.stopPropagation()
                            void factures.telechargerFacture(doc)
                          }}>
                            {'⬇️'}
                          </button>
                          {doc.clientEmail && (
                            <button className="v22-btn v22-btn-sm" onClick={(e) => {
                              e.stopPropagation()
                              factures.envoyerEmail(doc)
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
        aviso={avisoRascunhoPendente(pendingDraftDelete, locale === 'pt')}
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

function FacturesSectionV5({
  factures, setShowFactureForm, setConvertingDevis, openFactureForm,
  artisan, dateLocale, locale, t, tv, orgRole,
}: {
  factures: Factures
  setShowFactureForm: (v: boolean) => void
  setConvertingDevis: (v: PersistedDocument | null) => void
  openFactureForm: (doc?: PersistedDocument | null) => void
  artisan: Artisan
  dateLocale: string
  locale: string
  t: (k: string) => string
  tv: ThemeVars
  orgRole?: OrgRole
}) {
  const { useBtpDesign } = useOrgRoleContext()
  const { factureDocs } = factures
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

  // « Marquer payée » ouvre la fenêtre de paiement (acomptes ou facture finale, avec le jour du paiement), demande de
  // Frédéric du 01/12/2026 pour la société BTP, étendue à l'artisan à sa demande (même jour). L'ancien passage direct
  // en « payée » (statut seul, sans jour) n'existe plus.
  const [paiementCible, setPaiementCible] = useState<PersistedDocument | null>(null)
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
                          factures.marquerEnvoyee(doc)
                        }}>
                          {t('proDash.factures.marquerEnvoyee')}
                        </button>
                      )}
                      {doc.clientEmail && (
                        <button className="v5-btn v5-btn-sm" onClick={e => {
                          e.stopPropagation()
                          factures.envoyerEmail(doc)
                        }}>
                          {t('proDash.factures.envoyerEmail')}
                        </button>
                      )}
                      {(orgRole === 'artisan' || orgRole === 'pro_societe') && (
                        <button className="v5-btn v5-btn-sm" title={t('proDash.factures.telechargerPDF')} onClick={e => {
                          e.stopPropagation()
                          void factures.telechargerFacture(doc)
                        }}>
                          {t('proDash.factures.telecharger')}
                        </button>
                      )}
                      {/* « Marquer payée » : factures/acomptes émis non encore payés, en retard compris (le serveur l'accepte ;
                          « Marquer envoyée » n'y ramène plus, STATUTS_APRES_ENVOI). */}
                      {['envoye', 'pending', 'overdue', 'en_retard'].includes(doc.status ?? '') && sousTypeFacture(doc) !== 'avoir' && doc.docType !== 'avoir' && (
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
                      {(doc.status === 'paid' || doc.status === 'payee') && sousTypeFacture(doc) !== 'avoir' && doc.docType !== 'avoir' && (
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
                        sousTypeFacture(doc) === 'standard' && doc.docType !== 'avoir' && totalTTC > 0 && !faturacaoInvoiceXpress(idFicheDocuments(artisan)) && (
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
                        sousTypeFacture(doc) !== 'avoir' && doc.docType !== 'avoir' && (
                          <button
                            className="v5-btn v5-btn-sm"
                            title={factures.avoirDe(doc.docNumber) ? t('proDash.factures.toAvoirAlreadyTitle') : t('proDash.factures.toAvoirTitle')}
                            onClick={e => { e.stopPropagation(); setAvoirParent(doc) }}
                            disabled={factures.avoirDe(doc.docNumber) !== undefined}
                            style={{ borderColor: 'var(--tv-red, #D32F2F)', color: 'var(--tv-red, #7A1F1F)', opacity: factures.avoirDe(doc.docNumber) ? 0.5 : 1 }}
                          >
                            {t('proDash.factures.toAvoir')}
                          </button>
                      )}
                      <button className="v5-btn v5-btn-sm v5-btn-d" onClick={e => {
                        e.stopPropagation()
                        factures.handleRemoveDoc(doc)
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
          existingCount={factures.acomptesEmisSur(acompteParent.docNumber).length}
          emittedOrdres={factures.emittedOrdresFor(acompteParent.docNumber)}
          langueDocument={orgRole === 'pro_societe' ? langueDocumentsBtp(artisan, locale) : undefined}
          langueEcran={locale === 'pt' ? 'pt' : 'fr'}
          onClose={() => setAcompteParent(null)}
          onConfirm={(params) => {
            setAcompteParent(null)
            void factures.emettreAcompte(acompteParent, params)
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
          onConfirm={async paiements => { if (await factures.enregistrerPaiements(paiements)) setPaiementCible(null) }}
        />
      )}
      {avoirParent && (
        <AvoirQuickModal
          parent={avoirParent}
          onClose={() => setAvoirParent(null)}
          onConfirm={(params) => {
            setAvoirParent(null)
            factures.preparerAvoir(avoirParent, params)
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
