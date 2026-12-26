'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslation, useLocale, traducteurPour } from '@/lib/i18n/context'
import DevisFactureForm from '@/components/DevisFactureForm'
import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import DocumentCancelModal from '@/components/DocumentCancelModal'
import ConfirmDraftDeleteDialog from '@/components/ConfirmDraftDeleteDialog'
import type { Artisan, Service, Booking } from '@/lib/types'
import { useThemeVars } from './useThemeVars'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'
import { downloadSavedDevis } from '@/lib/pdf/download-saved-devis'
import { useDocumentCancel, isDocDraftStatus, estDevisTerminal } from './useDocumentCancel'
import { supabase } from '@/lib/supabase'
import { computeDocumentTotalHT } from '@/lib/devis-totals'
import { getDocSeq, dedupeDocsByIdentity, stableDocId, optionsFusionPourRole, numeroPorteParUnAutreDocument } from '@/lib/devis-utils'
import { useOrgRoleContext, type OrgRole } from '@/lib/hooks/useOrgRoleContext'
import { AcompteQuickModal } from '@/components/dashboard/FacturesSection'
import { buildAcomptePrefill } from '@/lib/acompte-prefill'
import { buildAcompteParTauxPrefill, dateDuJourLocale, formaterMontantCents } from '@/lib/acompte-par-taux'
import { acomptesDejaFacturesPourDevis, aNumeroDefinitif, borneBasseFinTravaux, buildFactureDepuisDevis, controlerAcompteSurDevis } from '@/lib/facture-depuis-devis'
import { appliquerRibCourant, chargerRibProfil } from '@/lib/rib-profil'
import { appliquerFormeProfil } from '@/lib/statut-juridique-btp'
import { adresseSiegeProfil, appliquerAdresseSiegeCourante } from '@/lib/btp/adresse-siege-courante'
import { emitDocument } from '@/lib/emit-document'
import { fetchNextDocNumber } from '@/lib/doc-number'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { fichePortugaise } from '@/lib/numerotation-prefixes'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { traducteurDevisBtp, type TraducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { messageEmissionArretee } from '@/lib/emission-hors-serveur'
import { syncDocumentSafe } from '@/lib/document-sync'
import type { ChampRecherche } from '@/lib/documents/recherche-documents'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import {
  BoutonsTelechargementGroupe, CelluleSelection, EnteteSelection, FiltreStatut, IndiceResultat,
  cleDocumentBtp, useRechercheDocuments, useSelectionDocuments, useTelechargementGroupe,
} from '@/components/dashboard/documents/OutilsListeDocuments'

// Colonnes de la liste V5 des devis : une recherche qui les touche n'a pas besoin d'indice « trouvé dans… ».
const CHAMPS_VISIBLES_DEVIS: ReadonlySet<ChampRecherche> = new Set<ChampRecherche>(['numero', 'client', 'intitule', 'date', 'montant'])

// Filtre par statut de la liste V5 des devis (« Tout télécharger » suit le filtre, ex. seulement les acceptés).
type FiltreStatutDevis = 'tous' | 'horsBrouillons' | 'brouillons' | 'envoyes' | 'acceptes' | 'refuses'
const FILTRES_STATUT_DEVIS: readonly FiltreStatutDevis[] = ['tous', 'horsBrouillons', 'brouillons', 'envoyes', 'acceptes', 'refuses']

/** Statut d'un devis pour ce filtre, aligné sur son badge (statuts FR du navigateur et EN de la base). */
function filtreDuDevis(status: string | undefined): Exclude<FiltreStatutDevis, 'tous' | 'horsBrouillons'> {
  if (status === 'accepte' || status === 'accepted' || status === 'signe' || status === 'signed') return 'acceptes'
  if (status === 'refuse' || status === 'rejected') return 'refuses'
  if (status === 'envoye' || status === 'sent') return 'envoyes'
  return 'brouillons'
}

/**
 * Le devis entre-t-il dans le filtre ? « Hors brouillons » = tout devis émis (envoyé, accepté ou refusé) avec un
 * numéro définitif : un brouillon passé « envoyé » depuis la liste, sans numéro, n'en fait pas partie.
 */
function devisDansFiltre(doc: { status?: string; docNumber?: string }, filtre: FiltreStatutDevis): boolean {
  if (filtre === 'tous') return true
  const statut = filtreDuDevis(doc.status)
  if (filtre === 'horsBrouillons') return statut !== 'brouillons' && aNumeroDefinitif(doc)
  return statut === filtre
}

/**
 * Brouillon supprimable ? Règle des factures (estFactureBrouillon, FacturesSection) : un devis passé « envoyé » depuis la
 * liste (boutons Email) sans numéro définitif, aucun ou provisoire BR-, n'a jamais été émis ; en base, il est resté un
 * brouillon. Jusqu'au 18/12/2026, il recevait « Annuler » : sans numéro, la fenêtre d'annulation ne s'ouvrait pas ; avec
 * un BR-, le serveur ne le trouvait pas. Il n'était ni supprimable ni annulable.
 */
function estDevisBrouillon(doc: { status?: string; docNumber?: string }): boolean {
  if (doc.status === 'envoye' && !aNumeroDefinitif(doc)) return true
  return isDocDraftStatus(doc.status, 'devis')
}

/**
 * Société BTP : refus d'une action que le serveur rattache au seul numéro du devis (annulation, « Accepté » ou
 * « Refusé ») quand un autre devis de la liste porte ce numéro : c'est l'autre devis qui serait modifié en base
 * (relecture adverse du lot numérotation, 16/11/2026). Dit dans la langue de l'écran (décision n° 5 du 18/12/2026).
 */
const messageNumeroDevisEnDouble = (numero: string, action: 'annulation' | 'statut', tx: TraducteurDevisBtp): string =>
  action === 'annulation'
    ? tx("Deux devis portent le numéro {numero} : l'annulation est bloquée tant que ce numéro est en double, pour ne pas annuler le mauvais.", { numero })
    : tx('Deux devis portent le numéro {numero} : son statut ne peut pas changer tant que ce numéro est en double, pour ne pas modifier le mauvais.', { numero })

interface DevisLine {
  totalHT?: number
  [key: string]: any // eslint-disable-line @typescript-eslint/no-explicit-any
}

interface DevisDocument {
  id: string
  docType?: string
  docNumber?: string
  docTitle?: string
  docDate?: string
  savedAt?: string
  sentAt?: string
  clientName?: string
  clientEmail?: string
  status?: string
  lines?: DevisLine[]
  [key: string]: any // eslint-disable-line @typescript-eslint/no-explicit-any
}

// Total HT d'un devis BTP — délégué à `computeDocumentTotalHT`
// (lib/devis-totals.ts), source unique de vérité. Toute logique de
// sommation et de filtrage des sections masquées est centralisée là.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const computeDevisTotalHT = (doc: DevisDocument): number => computeDocumentTotalHT(doc as any)

// Identifie un document unique
// 1) id — UUID (stableDocId), ou horodatage Date.now() des documents historiques
// 2) savedAt (ISO timestamp unique par save) — anciens docs sans id
// Pas de fallback par docNumber : plusieurs docs peuvent partager un numéro
// (brouillon + doublons historiques) — utiliser docNumber ferait tout supprimer.
const isSameDoc = (a: DevisDocument, b: DevisDocument): boolean => {
  if (a.id && b.id) return a.id === b.id
  if (a.savedAt && b.savedAt) return a.savedAt === b.savedAt
  return false
}

/**
 * Statuts qu'aucun bouton de la liste ne doit ramener à « envoyé » (statuts du navigateur et de la base), comme
 * STATUTS_APRES_ENVOI des factures : avant le 19/12/2026, « Email », « 📧 » et « ✅ » le faisaient sur un devis refusé,
 * qui retrouvait « Accepté / Refusé » et « Annuler » jusqu'au rechargement.
 */
const STATUTS_DEVIS_APRES_ENVOI = new Set(['accepted', 'accepte', 'signed', 'signe', 'rejected', 'refuse', 'expired', 'expire', 'cancelled', 'annule'])

/**
 * Ancienne mise en page : devis parti chez le client (« envoye » du navigateur, « sent » de la base, ou statut après
 * envoi). Avant le 19/12/2026, son badge et ses compteurs ne connaissaient que « envoye » : un devis relu de la base,
 * signé ou refusé y était « Non envoyé », et « ✅ » restait proposé sur un devis « sent ».
 */
const estDevisEnvoye = (status?: string) => status === 'envoye' || status === 'sent' || STATUTS_DEVIS_APRES_ENVOI.has(status ?? '')

// getDocSeq déplacé dans lib/devis-utils.ts pour réutilisation par FacturesSection
// (fix tri "du dernier émis au premier" cohérent sur devis + factures)

interface DevisSectionProps {
  artisan: Artisan | null
  services: Service[]
  bookings: Booking[]
  savedDocuments: DevisDocument[]
  setSavedDocuments: (docs: DevisDocument[] | ((prev: DevisDocument[]) => DevisDocument[])) => void
  showDevisForm: boolean
  setShowDevisForm: (v: boolean) => void
  convertingDevis: DevisDocument | null
  setConvertingDevis: (v: DevisDocument | null) => void
  /** Callback unifié : openDevisForm() = nouveau, openDevisForm(doc) = édition. */
  openDevisForm: (doc?: DevisDocument | null) => void
  convertDevisToFacture: (doc: DevisDocument) => void
}

export default function DevisSection({
  artisan, services, bookings, savedDocuments, setSavedDocuments,
  showDevisForm, setShowDevisForm, convertingDevis, setConvertingDevis, openDevisForm,
  convertDevisToFacture,
}: DevisSectionProps) {
  const { t } = useTranslation()
  const locale = useLocale()
  const dateLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'
  const { orgRole, isV5, useBtpDesign } = useOrgRoleContext()
  const tv = useThemeVars(isV5)

  // FR-V1.2 — Merge localStorage dans le state existant (qui contient déjà
  // le merge DB+local depuis le mount du dashboard). NE PAS écraser avec
  // [...docs, ...drafts] seul, sinon les entrées DB-only disparaissent.
  // Incident Sud travaux 2026-05-26 : factures DB perdues de l'UI après mutation.
  const refreshDocuments = () => {
    const localDocs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]') as DevisDocument[]
    const localDrafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]') as DevisDocument[]
    // Fusion par identité stable (id ; brouillons sans numéro inclus) : le
    // localStorage fraîchement écrit prime sur le state, l'ordre est préservé,
    // les entrées DB-only sont conservées (cf. dedupeDocsByIdentity). Société BTP :
    // deux devis distincts au même numéro restent tous les deux (optionsFusionPourRole).
    setSavedDocuments(prev => dedupeDocsByIdentity(prev, [...localDocs, ...localDrafts], optionsFusionPourRole(orgRole)))
  }

  const [pendingDraftDelete, setPendingDraftDelete] = useState<DevisDocument | null>(null)

  const { cancellingDoc, setCancellingDoc, handleRemoveDoc: _handleRemoveDocRaw, handleCancelled } =
    useDocumentCancel<DevisDocument>({
      artisanId: artisan?.id,
      docType: 'devis',
      isSameDoc,
      setSavedDocuments,
      // Salarié invité : la suppression en base passe par le serveur (la RLS filtrerait sans erreur).
      sousCompte: estSousCompteSociete(artisan),
      // Pré-validé : le modal stylé en amont fait office de confirm() humain.
      confirmDraftDelete: () => true,
      estBrouillon: estDevisBrouillon,
    })

  // Wrapper : pour les brouillons on ouvre un modal stylé (vs `confirm()` natif
  // moche). Pour les docs émis, le hook gère déjà son propre DocumentCancelModal.
  const handleRemoveDoc = (doc: DevisDocument) => {
    // Devis refusé ou expiré : statut terminal, rien à supprimer ni à annuler (les listes n'affichent aucun bouton).
    if (estDevisTerminal(doc.status)) return
    if (estDevisBrouillon(doc)) {
      setPendingDraftDelete(doc)
      return
    }
    // BTP : annulation refusée tant qu'un autre devis porte le même numéro (le serveur annule par numéro).
    if (orgRole === 'pro_societe' && doc.docNumber && numeroPorteParUnAutreDocument(doc, savedDocuments)) {
      toast.error(messageNumeroDevisEnDouble(doc.docNumber, 'annulation', traducteurDevisBtp(locale)))
      return
    }
    _handleRemoveDocRaw(doc)
  }

  const confirmPendingDraftDelete = () => {
    if (!pendingDraftDelete) return
    _handleRemoveDocRaw(pendingDraftDelete)
    setPendingDraftDelete(null)
  }

  if (showDevisForm) {
    if (orgRole === 'pro_societe') {
      return (
        // key par document : remonte le form à chaque doc ouvert pour éviter
        // que les useState(initialData?…) conservent les valeurs du précédent.
        <DevisFactureFormBTP
          key={`btp-devis-${(convertingDevis as { id?: string } | null)?.id || (convertingDevis as { docNumber?: string } | null)?.docNumber || 'new'}`}
          artisan={artisan as any} services={services as any} bookings={bookings as any} initialDocType="devis"
          initialData={convertingDevis as any}
          onBack={() => { setShowDevisForm(false); setConvertingDevis(null); refreshDocuments() }}
          // onSave est aussi appelé par l'enregistrement automatique du brouillon : ne pas remettre
          // convertingDevis à null ici, sinon la key change et le formulaire est remonté vide
          // (onBack s'en charge à la fermeture). On garde en revanche la dernière version
          // enregistrée du même document (key = id, inchangée) : un remontage ultérieur ne doit
          // pas réafficher puis réenregistrer l'ancienne version.
          onSave={(enregistre?: unknown) => {
            const doc = enregistre as DevisDocument | undefined
            if (convertingDevis?.id && doc?.id === convertingDevis.id) setConvertingDevis(doc)
            refreshDocuments()
          }}
        />
      )
    }
    return (
      <DevisFactureForm artisan={artisan as any} services={services as any} bookings={bookings as any} initialDocType="devis"
        initialData={convertingDevis as any}
        onBack={() => { setShowDevisForm(false); setConvertingDevis(null); refreshDocuments() }}
        onSave={() => { setConvertingDevis(null); refreshDocuments() }}
        onConvertToFacture={(data) => { convertDevisToFacture(data as unknown as DevisDocument) }}
      />
    )
  }

  // Filtre les devis annulés de la liste active (statut 'cancelled' DB EN
   // ou 'annule' localStorage FR). Le record reste en DB pour audit légal
   // (art. L123-22 C. com., conservation 10 ans) mais disparaît du flux actif.
  const devisDocs = savedDocuments.filter(d =>
    d.docType === 'devis' && d.status !== 'cancelled' && d.status !== 'annule'
  )
  // Acomptes déjà émis (factures factureSubType='acompte') — pour marquer
  // « déjà émis » dans le sélecteur d'acompte côté devis. La ré-émission reste
  // permise (juste visible), cf. méthode pro 2026.
  const emittedAcomptes = savedDocuments.filter(
    d => (d as { factureSubType?: string }).factureSubType === 'acompte',
  )

  /* ═══════════════════════════════════════════
     V5 layout — pro_societe only
     ═══════════════════════════════════════════ */
  if (isV5) {
    return (
      <>
        <DevisSectionV5
          devisDocs={devisDocs}
          setShowDevisForm={setShowDevisForm}
          setConvertingDevis={setConvertingDevis}
          openDevisForm={openDevisForm}
          convertDevisToFacture={convertDevisToFacture}
          artisan={artisan}
          setSavedDocuments={setSavedDocuments}
          emittedAcomptes={emittedAcomptes}
          factures={savedDocuments.filter(d => d.docType === 'facture' || d.docType === 'avoir')}
          dateLocale={dateLocale}
          locale={locale}
          t={t}
          orgRole={orgRole}
          onRemoveDoc={handleRemoveDoc}
        />
        {cancellingDoc?.docNumber && (
          <DocumentCancelModal
            open={!!cancellingDoc}
            docType="devis"
            docNumber={cancellingDoc.docNumber}
            docId={cancellingDoc.id}
            onCancelled={handleCancelled}
            onClose={() => setCancellingDoc(null)}
          />
        )}
        <ConfirmDraftDeleteDialog
          open={!!pendingDraftDelete}
          docType="devis"
          label={
            pendingDraftDelete?.docNumber ||
            (pendingDraftDelete?.clientName as string | undefined) ||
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
    <div>
      {/* Page header */}
      <div className="v22-page-header" style={{ justifyContent: 'space-between' }}>
        <div>
          <div className="v22-page-title">{'📄'} {t('proDash.devis.title')}</div>
          <div className="v22-page-sub">{t('proDash.devis.subtitle')}</div>
        </div>
        <button onClick={() => openDevisForm()} className="v22-btn v22-btn-primary">
          + {t('proDash.devis.nouveauDevis')}
        </button>
      </div>

      <div style={{ padding: '14px' }}>
        {/* Compteurs */}
        {devisDocs.length > 0 && (
          <div className="v22-stats" style={{ marginBottom: 14 }}>
            <div className="v22-stat">
              <div className="v22-stat-label">{t('proDash.devis.totalDevis')}</div>
              <div className="v22-stat-val">{devisDocs.length}</div>
            </div>
            <div className="v22-stat v22-stat-yellow">
              <div className="v22-stat-label">{t('proDash.devis.envoyes')}</div>
              <div className="v22-stat-val">{devisDocs.filter(d => estDevisEnvoye(d.status)).length}</div>
            </div>
            <div className="v22-stat">
              <div className="v22-stat-label">{t('proDash.devis.nonEnvoyes')}</div>
              <div className="v22-stat-val">{devisDocs.filter(d => !estDevisEnvoye(d.status)).length}</div>
            </div>
          </div>
        )}

        {/* Liste des devis */}
        {devisDocs.length > 0 ? (
          <div className="v22-card">
            <div className="v22-card-head">
              <div className="v22-card-title">{t('proDash.devis.title')}</div>
              <div className="v22-card-meta">{devisDocs.length} document{devisDocs.length > 1 ? 's' : ''}</div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>{t('proDash.devis.ref')}</th>
                  <th>{t('proDash.devis.client')}</th>
                  <th>{t('proDash.devis.prestation')}</th>
                  <th style={{ textAlign: 'right' }}>{t('proDash.devis.montantHT')}</th>
                  <th>{t('proDash.devis.date')}</th>
                  <th>{t('proDash.devis.statut')}</th>
                  <th style={{ textAlign: 'right' }}>{t('proDash.devis.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {[...devisDocs].sort((a: DevisDocument, b: DevisDocument) => getDocSeq(a) - getDocSeq(b)).map((doc: DevisDocument, i: number) => {
                  const totalHT = computeDevisTotalHT(doc)
                  return (
                    <tr key={`saved-dev-${i}`}>
                      <td><span className="v22-ref">{doc.docNumber || 'Brouillon'}</span></td>
                      <td><span className="v22-client-name">{doc.clientName || t('proDash.devis.clientNonRenseigne')}</span></td>
                      <td>{doc.docTitle || '-'}</td>
                      <td className="v22-amount" style={{ textAlign: 'right' }}>{totalHT.toFixed(2)} €</td>
                      <td className="v22-mono">{doc.docDate ? new Date(doc.docDate).toLocaleDateString(dateLocale) : '-'}</td>
                      <td>
                        {estDevisEnvoye(doc.status)
                          ? <span className="v22-tag v22-tag-green">{t('proDash.devis.envoye')}</span>
                          : <span className="v22-tag v22-tag-amber">{t('proDash.devis.nonEnvoye')}</span>
                        }
                        {doc.sentAt && (
                          <div style={{ fontSize: 10, color: tv.textMuted, marginTop: 2 }}>
                            {t('proDash.devis.envoyeLe')} {new Date(doc.sentAt).toLocaleDateString(dateLocale, { day: '2-digit', month: 'short', year: 'numeric' })} {t('proDash.common.a')} {new Date(doc.sentAt).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <button onClick={() => { setConvertingDevis(doc); setShowDevisForm(true) }}
                            className="v22-btn v22-btn-sm" title={t('proDash.devis.modifier')}>
                            {'✏️'}
                          </button>
                          <button onClick={() => {
                            const { docNumber: _dn, id: _id, status: _st, sentAt: _sa, savedAt: _svd, signatureData: _sig, ...rest } = doc
                            setConvertingDevis({ ...rest, id: stableDocId(), docType: 'devis', isDuplicate: true })
                            setShowDevisForm(true)
                          }}
                            className="v22-btn v22-btn-sm" title={t('proDash.devis.dupliquerDevis')}>
                            {'🔄'}
                          </button>
                          <button onClick={async () => {
                            try {
                              await downloadSavedDevis(doc as Parameters<typeof downloadSavedDevis>[0], {
                                locale: locale as 'fr' | 'pt' | 'en',
                                t,
                                artisan: artisan ? {
                                  // Fiche de la SOCIÉTÉ pour un salarié invité : elle porte le gabarit, le logo
                                  // et l'identité légale du document (lib/documents/identite-documents.ts).
                                  id: idFicheDocuments(artisan),
                                  company_name: artisan.company_name,
                                  logo_url: (artisan as { logo_url?: string | null }).logo_url ?? null,
                                  rm: (artisan as { rm?: string | null }).rm ?? null,
                                  rc_pro: (artisan as { rc_pro?: string | null }).rc_pro ?? null,
                                } : null,
                                // Layout V22 = pro_conciergerie / pro_gestionnaire / undefined → jamais BTP
                                useBtpDesign: false,
                              })
                            } catch (err) {
                              console.error('[Devis] download failed', err)
                              toast.error(t('proDash.devis.erreurPDF'))
                            }
                          }}
                            className="v22-btn v22-btn-sm" title={t('proDash.devis.telechargerPDF')}>
                            {'⬇️'}
                          </button>
                          <button onClick={() => convertDevisToFacture(doc)}
                            className="v22-btn v22-btn-sm v22-btn-primary" title={t('proDash.devis.convertirFacture')}>
                            {'🧾'}
                          </button>
                          {!estDevisEnvoye(doc.status) && (
                            <button onClick={() => {
                              const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
                              const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
                              const now = new Date().toISOString()
                              const updDocs = docs.map((d: DevisDocument) => isSameDoc(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                              const updDrafts = drafts.map((d: DevisDocument) => isSameDoc(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                              localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(updDocs))
                              localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(updDrafts))
                              // FR-V1.2 — functional update preserves DB-only entries (cf. incident Sud travaux 2026-05-26)
                              setSavedDocuments(prev => prev.map(d => isSameDoc(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d))
                            }}
                              className="v22-btn v22-btn-sm" style={{ color: tv.green }} title={t('proDash.devis.marquerEnvoye')}>
                              {'✅'}
                            </button>
                          )}
                          {doc.clientEmail && (
                            <button onClick={() => {
                              const subject = encodeURIComponent(`${t('proDash.devis.title')} ${doc.docNumber} — ${artisan?.company_name || 'Vitfix'}`)
                              const body = encodeURIComponent(`${t('proDash.devis.emailSalutation')} ${doc.clientName || ''},\n\n${t('proDash.devis.emailCorps')} ${doc.docNumber} ${t('proDash.devis.emailMontant')} ${totalHT.toFixed(2)} € ${t('proDash.devis.montantHT')}.\n\n${t('proDash.devis.emailCordialement')},\n${artisan?.company_name || ''}${artisan?.phone ? '\n' + artisan.phone : ''}`)
                              window.open(`mailto:${encodeURIComponent(doc.clientEmail ?? '')}?subject=${subject}&body=${body}`)
                              // Accepté, signé, refusé, expiré : l'e-mail part, le statut ne recule pas.
                              if (STATUTS_DEVIS_APRES_ENVOI.has(doc.status ?? '')) return
                              const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
                              const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
                              const now = new Date().toISOString()
                              const updDocs = docs.map((d: DevisDocument) => isSameDoc(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                              const updDrafts = drafts.map((d: DevisDocument) => isSameDoc(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                              localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(updDocs))
                              localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(updDrafts))
                              // FR-V1.2 — functional update preserves DB-only entries (cf. incident Sud travaux 2026-05-26)
                              setSavedDocuments(prev => prev.map(d => isSameDoc(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d))
                            }}
                              className="v22-btn v22-btn-sm" title={t('proDash.devis.envoyerEmail')}>
                              {'📧'}
                            </button>
                          )}
                          {/* Devis refusé ou expiré : statut terminal, ni corbeille ni « Annuler ». */}
                          {!estDevisTerminal(doc.status) && (
                            <button
                              onClick={() => handleRemoveDoc(doc)}
                              className="v22-btn v22-btn-sm"
                              style={{ color: tv.red }}
                              title={estDevisBrouillon(doc)
                                ? t('proDash.devis.supprimer')
                                : (locale === 'pt' ? 'Anular' : 'Annuler')}
                            >
                              {estDevisBrouillon(doc) ? '🗑️' : '🚫'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="v22-card" style={{ padding: 40, textAlign: 'center' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>{'📄'}</div>
            <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4, color: tv.text }}>{t('proDash.devis.aucunDevis')}</div>
            <div style={{ fontSize: 12, color: tv.textMuted, marginBottom: 16 }}>{t('proDash.devis.creerPremierDevis')}</div>
            <button onClick={() => openDevisForm()} className="v22-btn v22-btn-primary">
              {t('proDash.devis.creerDevis')}
            </button>
          </div>
        )}
      </div>
      {cancellingDoc?.docNumber && (
        <DocumentCancelModal
          open={!!cancellingDoc}
          docType="devis"
          docNumber={cancellingDoc.docNumber}
          docId={cancellingDoc.id}
          onCancelled={handleCancelled}
          onClose={() => setCancellingDoc(null)}
        />
      )}
      <ConfirmDraftDeleteDialog
        open={!!pendingDraftDelete}
        docType="devis"
        label={
          pendingDraftDelete?.docNumber ||
          (pendingDraftDelete?.clientName as string | undefined) ||
          (locale === 'pt' ? 'este rascunho' : 'ce brouillon')
        }
        onConfirm={confirmPendingDraftDelete}
        onClose={() => setPendingDraftDelete(null)}
      />
    </div>
  )
}

/* ═══════════════════════════════════════════════════════
   V5 sub-component — Devis for pro_societe
   ═══════════════════════════════════════════════════════ */
function DevisSectionV5({
  devisDocs, setShowDevisForm, setConvertingDevis, openDevisForm, convertDevisToFacture,
  artisan, setSavedDocuments, emittedAcomptes, factures, dateLocale, locale, t, orgRole, onRemoveDoc,
}: {
  devisDocs: DevisDocument[]
  setShowDevisForm: (v: boolean) => void
  setConvertingDevis: (v: DevisDocument | null) => void
  openDevisForm: (doc?: DevisDocument | null) => void
  convertDevisToFacture: (doc: DevisDocument) => void
  artisan: Artisan | null
  setSavedDocuments: (docs: DevisDocument[] | ((prev: DevisDocument[]) => DevisDocument[])) => void
  emittedAcomptes: DevisDocument[]
  /** Factures et avoirs connus : facture déjà émise et acomptes à déduire (émission directe BTP). */
  factures: DevisDocument[]
  dateLocale: string
  locale: string
  t: (k: string) => string
  orgRole?: OrgRole
  onRemoveDoc: (doc: DevisDocument) => void
}) {
  const { useBtpDesign } = useOrgRoleContext()
  const isPt = locale === 'pt'
  // Fenêtre « Facturer » et libellé « Brouillon », écrits en français : portugais pour une société BTP sur /pt
  // (lib/devis-btp-traduction-pt.json), français tel quel sinon ; l'artisan garde son écran (règle n° 1).
  const tx = traducteurDevisBtp(orgRole === 'pro_societe' ? locale : 'fr')
  // Documents BTP émis en un clic (facture totale, acompte) : dans la langue de la société, pas dans celle de l'écran
  // (lib/btp/langue-documents.ts). Les messages affichés restent dans celle de l'écran (isPt).
  const langueDocuments = langueDocumentsBtp(artisan, locale)
  // E-mail au client d'une société BTP : dans la langue de ses documents, comme le devis joint. Artisan : inchangé.
  const traducteurEmail = (): ((cle: string) => string) =>
    orgRole === 'pro_societe' && langueDocuments !== locale ? traducteurPour(langueDocuments) : t
  const [search, setSearch] = useState('')
  const [filtreStatut, setFiltreStatut] = useState<FiltreStatutDevis>('tous')
  // « Facturer » (méthode pro 2026, BTP) : choix Facture totale (conversion
  // directe existante) ou Facture d'acompte (échéancier du devis / % choisi →
  // émission directe d'une facture d'acompte reliée au devis).
  const [factureChoiceDevis, setFactureChoiceDevis] = useState<DevisDocument | null>(null)
  useFermetureParEchap(factureChoiceDevis !== null, () => setFactureChoiceDevis(null))
  // Fin des travaux saisie dans la fenêtre « Facturer » (BTP, 03/12/2026) : date de prestation de la facture totale.
  // Rattachée au devis ouvert : un autre devis repart d'aujourd'hui (null). Champ vidé : '' (aujourd'hui à l'émission).
  const [finTravauxSaisie, setFinTravauxSaisie] = useState<{ devis: DevisDocument; date: string } | null>(null)
  const finTravaux = finTravauxSaisie?.devis === factureChoiceDevis ? finTravauxSaisie.date : null
  const [acompteParentDevis, setAcompteParentDevis] = useState<DevisDocument | null>(null)
  // Verrou des émissions BTP en un clic (facture totale et acompte) : une seule à la fois. Une
  // référence et non un état : elle est lue avant le rendu suivant, et chaque émission voit
  // l'autre (un acompte en cours n'est pas encore dans la liste que lit la facture totale).
  const emissionEnCours = useRef(false)
  const refuserSiEmissionEnCours = (): boolean => {
    if (!emissionEnCours.current) return false
    toast.error(isPt ? 'Já está a ser emitido um documento. Tente novamente dentro de instantes.' : 'Un document est déjà en cours d\'émission. Réessayez dans un instant.')
    return true
  }
  // « Facture totale » côté BTP : le devis devient une facture émise, sans repasser par le
  // formulaire (montants du devis repris, acomptes déjà facturés déduits).
  const emettreFactureTotale = async (devis: DevisDocument, dateFinTravaux = '') => {
    if (!artisan?.id) return
    if (refuserSiEmissionEnCours()) return
    const resultat = buildFactureDepuisDevis(devis as unknown as Record<string, unknown>, {
      factures: factures as unknown as Record<string, unknown>[],
      locale: langueDocuments,
      langueMessages: isPt ? 'pt' : 'fr',
      dateFinTravaux,
    })
    if (!resultat.ok) {
      toast.error(resultat.message)
      // Avant la prestation ou avant la fin des travaux, le bon document est la facture d'acompte : on ouvre son sélecteur.
      if (resultat.erreur === 'prestation_future' || resultat.erreur === 'fin_travaux_future') setAcompteParentDevis(devis)
      return
    }
    emissionEnCours.current = true
    const tid = toast.loading(isPt ? 'A emitir a fatura…' : 'Émission de la facture…')
    try {
      // RIB, forme juridique et adresse du siège du profil au jour de l'émission, pas ceux figés dans le devis.
      const rib = await chargerRibProfil('facture')
      const emitted = await emitDocument({
        payload: appliquerAdresseSiegeCourante(
          appliquerFormeProfil(appliquerRibCourant(resultat.payload, rib), (artisan as { legal_form?: string } | null)?.legal_form),
          artisan,
        ),
        artisanId: artisan.id,
        // `artisanId` reste SON compte (clés de son navigateur) ; la base, elle, enregistre le document sous la
        // fiche de la société pour un salarié invité.
        ficheId: idFicheDocuments(artisan),
        // Numéro du serveur seulement, place du navigateur vérifiée avant de le tirer (lib/emission-hors-serveur.ts).
        // `uidSerie` : la série est celle de la société, jamais une seconde série ouverte par le salarié.
        getNumber: () => fetchNextDocNumber('facture', artisan.id, { repliLocal: false, uidSerie: artisan.user_id }),
        sync: syncDocumentSafe,
        verifierPlaceAvantNumero: true,
      })
      setSavedDocuments(prev => [...prev, emitted as unknown as DevisDocument])
      const deduits = resultat.acomptesDeduits.length
      const numero = String(emitted.docNumber)
      // En franchise, aucune TVA n'est facturée : le montant n'est pas « hors taxes ».
      const franchise = resultat.payload.regimeTva === 'franchise_293b'
      const montant = `${formaterMontantCents(resultat.totalHtCents)} €${franchise ? '' : isPt ? ' sem IVA' : ' HT'}`
      toast.success(
        isPt
          ? `Fatura ${numero} emitida — ${montant} (orçamento ${devis.docNumber})${deduits ? ` — ${deduits} adiantamento(s) deduzido(s)` : ''}`
          : `Facture ${numero} émise — ${montant} (devis ${devis.docNumber})${deduits ? ` — ${deduits} acompte(s) déduit(s)` : ''}`,
        { id: tid },
      )
    } catch (err) {
      console.warn('[DevisFactureEmit] émission échouée', err)
      // Numéro introuvable sur le serveur ou stockage plein : message en français ; le texte portugais reste inchangé.
      const message = isPt ? null : messageEmissionArretee(err, 'facture', 'emission')
      toast.error(message ?? (isPt ? 'Não foi possível emitir a fatura. Tente novamente.' : 'Impossible d\'émettre la facture. Réessayez.'), { id: tid })
    } finally {
      emissionEnCours.current = false
    }
  }
  // Ordres d'acomptes déjà émis pour un devis (factures d'acompte le référençant)
  // → marqués « déjà émis » dans le sélecteur (ré-émission permise).
  const emittedOrdresForDevis = (devisNumber: string): number[] =>
    emittedAcomptes
      .filter(a => (a as { parentInvoiceNumber?: string }).parentInvoiceNumber === devisNumber)
      .map(a => Number((a as { acompteOrdre?: number }).acompteOrdre))
      .filter(n => Number.isFinite(n))

  // Recherche dans tout ce qui est relié au devis : client, objet, chantier, adresses, lignes, notes, date, montant HT…
  const recherche = useRechercheDocuments(devisDocs, search, locale, CHAMPS_VISIBLES_DEVIS, computeDevisTotalHT)
  const filtered = recherche.documents
    .filter(d => devisDansFiltre(d, filtreStatut))
    .sort((a, b) => getDocSeq(b) - getDocSeq(a))
  // Cases à cocher et téléchargement groupé (une archive ZIP) — artisan et BTP. Société BTP : une case par devis, même
  // quand deux devis portent le même numéro (cleDocumentBtp).
  const selection = useSelectionDocuments(filtered, orgRole === 'pro_societe' ? cleDocumentBtp : undefined)
  const devisCoches = selection.selectionnes(devisDocs)
  const { progression, telecharger, annuler } = useTelechargementGroupe({
    artisan, locale, t, useBtpDesign, nomListe: t('proDash.documentsListe.archiveDevis'),
  })
  const telechargerListe = async () => {
    const coches = devisCoches.length > 0
    if (await telecharger(coches ? devisCoches : filtered) && coches) selection.vider()
  }

  const getV5Badge = (doc: DevisDocument) => {
    if (doc.status === 'cancelled' || doc.status === 'annule') return { cls: 'v5-badge v5-badge-red', label: locale === 'pt' ? 'Anulado' : 'Annulé' }
    if (doc.status === 'accepte' || doc.status === 'accepted') return { cls: 'v5-badge v5-badge-green', label: locale === 'pt' ? 'Aceite' : 'Accepté' }
    if (doc.status === 'refuse' || doc.status === 'rejected') return { cls: 'v5-badge v5-badge-red', label: locale === 'pt' ? 'Recusado' : 'Refusé' }
    if (doc.status === 'envoye' || doc.status === 'sent') return { cls: 'v5-badge v5-badge-blue', label: t('proDash.devis.envoye') }
    if (doc.status === 'signe' || doc.status === 'signed') return { cls: 'v5-badge v5-badge-green', label: t('proDash.devis.signe') }
    return { cls: 'v5-badge v5-badge-yellow', label: t('proDash.devis.brouillon') }
  }

  // FR-V7 — Marque manuellement le devis accepté/refusé via l'API.
  // Met à jour localStorage + DB. L'audit log est généré par le trigger 080.
  const updateDevisStatus = async (doc: DevisDocument, newStatus: 'accepted' | 'rejected') => {
    if (!doc.docNumber) return
    // BTP : le statut est envoyé au serveur avec le seul numéro ; refus tant qu'un autre devis porte ce numéro.
    if (orgRole === 'pro_societe' && numeroPorteParUnAutreDocument(doc, devisDocs)) {
      toast.error(messageNumeroDevisEnDouble(doc.docNumber, 'statut', traducteurDevisBtp(locale)))
      return
    }
    const isPt = locale === 'pt'
    const labelAccept = isPt ? 'Aceite' : 'Accepté'
    const labelReject = isPt ? 'Recusado' : 'Refusé'
    const label = newStatus === 'accepted' ? labelAccept : labelReject
    let reason: string | undefined
    if (newStatus === 'rejected') {
      const promptMsg = isPt
        ? 'Razão do recusa (opcional, 5-500 caracteres)'
        : 'Raison du refus (optionnel, 5-500 caractères)'
      const r = window.prompt(promptMsg) || ''
      reason = r.trim().length >= 5 ? r.trim() : undefined
    }
    try {
      // Bearer token requis par /api/devis-status (cf. lib/auth-helpers.ts
      // getAuthUser → 401 sans Authorization header). Sans ça, le passage
      // Accepté/Refusé du devis échouait systématiquement en prod côté
      // artisan ET BTP (DevisSection partagé). Même pattern que la PR #184
      // pour /api/document-cancel.
      const { data: { session } } = await supabase.auth.getSession()
      const authHeader: Record<string, string> = session?.access_token
        ? { 'Authorization': `Bearer ${session.access_token}` }
        : {}
      const res = await fetch('/api/devis-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ numero: doc.docNumber, newStatus, reason }),
      })
      const data = await res.json()
      if (!res.ok) {
        // Refus d'un compte invité (code stable, texte français) : traduit dans la langue de l'écran.
        toast.error(messageRefusDocuments({ message: data?.error || (isPt ? 'Erro' : 'Erreur'), code: data?.code }, isPt))
        return
      }
      // Sync localStorage
      const localStatus = newStatus === 'accepted' ? 'accepte' : 'refuse'
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
      const mark = (d: DevisDocument) => isSameDoc(d, doc) ? { ...d, status: localStatus } : d
      localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(docs.map(mark)))
      localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(drafts.map(mark)))
      // FR-V1.2 — functional update preserves DB-only entries (cf. incident Sud travaux 2026-05-26)
      setSavedDocuments(prev => prev.map(mark))
      toast.success(`${label} : ${doc.docNumber}`)
    } catch (e) {
      console.error('[updateDevisStatus] failed:', e)
      toast.error(isPt ? 'Erro de rede' : 'Erreur réseau')
    }
  }

  return (
    <div className="v5-fade">
      <div className="v5-pg-t"><h1>{t('proDash.devis.title')}</h1><p>{t('proDash.devis.subtitle')}</p></div>

      {/* Search + Create */}
      <div className="v5-search">
        <input
          className="v5-search-in"
          placeholder={t('proDash.devis.rechercher')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label={t('proDash.devis.rechercher')}
        />
        <BoutonsTelechargementGroupe
          nbAffiches={filtered.length}
          nbSelectionnes={devisCoches.length}
          progression={progression}
          onTelecharger={() => { void telechargerListe() }}
          onVider={selection.vider}
          onAnnuler={annuler}
          t={t}
        />
        <button className="v5-btn v5-btn-p" onClick={() => openDevisForm()}>
          + {t('proDash.devis.creerDevisV5')}
        </button>
      </div>

      {/* Filtre par statut : Tous / Hors brouillons / Brouillons / Envoyés / Acceptés / Refusés. */}
      <FiltreStatut
        options={FILTRES_STATUT_DEVIS.map(cle => ({
          cle,
          libelle: t(`proDash.documentsListe.filtresDevis.${cle}`),
          nombre: devisDocs.filter(d => devisDansFiltre(d, cle)).length,
        }))}
        actif={filtreStatut}
        onChoisir={setFiltreStatut}
      />

      {/* Table */}
      <div className="v5-card" style={{ overflowX: 'auto' }}>
        <table className="v5-dt">
          <thead>
            <tr>
              <EnteteSelection etat={selection.etatEntete} onBasculer={selection.basculerTout} t={t} />
              <th>N°</th>
              <th>{t('proDash.devis.date')}</th>
              <th>{t('proDash.devis.client')}</th>
              <th>{t('proDash.devis.objet')}</th>
              <th style={{ textAlign: 'right' }}>{t('proDash.devis.montantHT')}</th>
              <th>{t('proDash.devis.statut')}</th>
              <th style={{ width: 80 }}></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length > 0 ? filtered.map((doc, i) => {
              const totalHT = computeDevisTotalHT(doc)
              const badge = getV5Badge(doc)
              const dateStr = doc.docDate
                ? new Date(doc.docDate).toLocaleDateString(dateLocale)
                : (doc.savedAt ? new Date(doc.savedAt).toLocaleDateString(dateLocale) : '-')
              return (
                <tr key={`v5-dev-${i}`}>
                  <CelluleSelection
                    coche={selection.estSelectionne(doc)}
                    onBasculer={plage => selection.basculer(doc, plage)}
                    libelle={`${t('proDash.documentsListe.selectionner')} ${doc.docNumber || doc.clientName || ''}`.trim()}
                  />
                  <td style={{ fontWeight: 600 }}>{doc.docNumber || tx('Brouillon')}</td>
                  <td>{dateStr}</td>
                  <td>
                    {doc.clientName || t('proDash.devis.nonRenseigne')}
                    <IndiceResultat indice={recherche.indiceDe(doc)} t={t} />
                  </td>
                  <td>{doc.docTitle || '-'}</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{totalHT.toLocaleString('fr-FR')} €</td>
                  <td><span className={badge.cls}>{badge.label}</span></td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button
                        className="v5-btn v5-btn-sm"
                        onClick={() => { setConvertingDevis(doc); setShowDevisForm(true) }}
                      >
                        {t('proDash.devis.ouvrir')}
                      </button>
                      {doc.clientEmail && (
                        <button
                          className="v5-btn v5-btn-sm"
                          title={doc.clientEmail}
                          onClick={() => {
                            const tm = traducteurEmail()
                            const subject = encodeURIComponent(`${tm('proDash.devis.title')} ${doc.docNumber} — ${artisan?.company_name || 'Vitfix'}`)
                            const totalHTMail = computeDevisTotalHT(doc)
                            const body = encodeURIComponent(`${tm('proDash.devis.emailSalutation')} ${doc.clientName || ''},\n\n${tm('proDash.devis.emailCorps')} ${doc.docNumber} ${tm('proDash.devis.emailMontant')} ${totalHTMail.toFixed(2)} € ${tm('proDash.devis.montantHT')}.\n\n${tm('proDash.devis.emailCordialement')},\n${artisan?.company_name || ''}${artisan?.phone ? '\n' + artisan.phone : ''}`)
                            window.open(`mailto:${encodeURIComponent(doc.clientEmail ?? '')}?subject=${subject}&body=${body}`)
                            // BTP : un devis sans numéro définitif reste un brouillon (il s'émet par « Valider et
                            // enregistrer »), comme une facture (FacturesSection). Passé « envoyé », « Enregistrer
                            // brouillon » l'écrivait « sent » en base, sans numéro : ni supprimable ni annulable.
                            if (orgRole === 'pro_societe' && !aNumeroDefinitif(doc)) return
                            const allDocs = JSON.parse(localStorage.getItem(`fixit_documents_${artisan?.id}`) || '[]')
                            const allDrafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan?.id}`) || '[]')
                            const now = new Date().toISOString()
                            // Accepté, signé, refusé, expiré : l'e-mail part, le statut ne recule pas (artisan et BTP).
                            if (STATUTS_DEVIS_APRES_ENVOI.has(doc.status ?? '')) return
                            const uDocs = allDocs.map((d: DevisDocument) => isSameDoc(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                            const uDrafts = allDrafts.map((d: DevisDocument) => isSameDoc(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d)
                            localStorage.setItem(`fixit_documents_${artisan?.id}`, JSON.stringify(uDocs))
                            localStorage.setItem(`fixit_drafts_${artisan?.id}`, JSON.stringify(uDrafts))
                            // FR-V1.2 — functional update preserves DB-only entries (cf. incident Sud travaux 2026-05-26)
                            setSavedDocuments(prev => prev.map(d => isSameDoc(d, doc) ? { ...d, status: 'envoye', sentAt: now } : d))
                          }}
                        >
                          Email
                        </button>
                      )}
                      <button
                        className="v5-btn v5-btn-sm"
                        title={t('proDash.devis.dupliquerDevis')}
                        onClick={() => {
                          // Strip les champs liés à l'identité/état du devis d'origine
                          // pour que le nouveau reçoive un numéro chrono frais via fetchDocNumber
                          const { docNumber: _dn, id: _id, status: _st, sentAt: _sa, savedAt: _svd, signatureData: _sig, ...rest } = doc
                          // Identifiant UUID, artisan comme BTP : la synchronisation reconnaît le duplicata à son
                          // identifiant (horodaté, il était cherché par numéro, et refusé sans numéro).
                          const idDuplicata = stableDocId()
                          const duplicata = { ...rest, id: idDuplicata, docType: 'devis' as const, isDuplicate: true }
                          // BTP : le nouveau devis porte l'adresse du siège du jour (profil), pas celle du devis copié.
                          const adresseSiege = orgRole === 'pro_societe' ? adresseSiegeProfil(artisan) : ''
                          setConvertingDevis(adresseSiege ? { ...duplicata, companyAddress: adresseSiege } : duplicata)
                          setShowDevisForm(true)
                        }}
                      >
                        {t('proDash.devis.dupliquer')}
                      </button>
                      <button
                        className="v5-btn v5-btn-sm"
                        title={t('proDash.devis.telechargerPDF')}
                        onClick={async () => {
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
                            console.error('[Devis] download failed', err)
                            toast.error(t('proDash.devis.erreurPDF'))
                          }
                        }}
                      >
                        {t('proDash.devis.telecharger')}
                      </button>
                      {/* FR-V7 : Boutons Accepté / Refusé visibles uniquement sur devis envoyés */}
                      {(doc.status === 'envoye' || doc.status === 'sent') && (
                        <>
                          <button
                            className="v5-btn v5-btn-sm"
                            style={{ background: '#16A34A', color: 'white', borderColor: '#16A34A' }}
                            onClick={() => updateDevisStatus(doc, 'accepted')}
                            title={locale === 'pt' ? 'Marcar como aceite' : 'Marquer accepté'}
                          >
                            {locale === 'pt' ? '✓ Aceite' : '✓ Accepté'}
                          </button>
                          <button
                            className="v5-btn v5-btn-sm"
                            style={{ background: '#DC2626', color: 'white', borderColor: '#DC2626' }}
                            onClick={() => updateDevisStatus(doc, 'rejected')}
                            title={locale === 'pt' ? 'Marcar como recusado' : 'Marquer refusé'}
                          >
                            {locale === 'pt' ? '✗ Recusado' : '✗ Refusé'}
                          </button>
                        </>
                      )}
                      <button
                        className="v5-btn v5-btn-sm v5-btn-p"
                        onClick={() => (orgRole === 'pro_societe' || orgRole === 'artisan') ? setFactureChoiceDevis(doc) : convertDevisToFacture(doc)}
                      >
                        {t('proDash.devis.facturer')}
                      </button>
                      {/* Devis refusé ou expiré : statut terminal, ni corbeille ni « Annuler » (18/12/2026). */}
                      {!estDevisTerminal(doc.status) && (
                        <button
                          className="v5-btn v5-btn-sm v5-btn-d"
                          title={estDevisBrouillon(doc)
                            ? t('proDash.devis.supprimer')
                            : (locale === 'pt' ? 'Anular' : 'Annuler')}
                          onClick={() => onRemoveDoc(doc)}
                          aria-label={estDevisBrouillon(doc)
                            ? t('proDash.devis.supprimer')
                            : (locale === 'pt' ? 'Anular' : 'Annuler')}
                        >
                          {estDevisBrouillon(doc) ? (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
                              <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14z"/>
                              <path d="M10 11v6M14 11v6"/>
                            </svg>
                          ) : (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
                              <circle cx="12" cy="12" r="10"/>
                              <path d="M4.93 4.93l14.14 14.14"/>
                            </svg>
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            }) : (
              <tr>
                <td className="etat-vide etat-vide-t" colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#999' }}>
                  {search || filtreStatut !== 'tous' ? t('proDash.devis.aucunDevisTrouve') : t('proDash.devis.aucunDevisCreer')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* « Facturer » — choix Facture totale / Facture d'acompte (méthode pro 2026, BTP). */}
      {factureChoiceDevis && (
        <div
          role="dialog" aria-modal="true" aria-label={tx('Type de facture')}
          onClick={() => setFactureChoiceDevis(null)}
          className="fen-rapide-voile"
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: 8, padding: 24, maxWidth: 460, width: '90%', boxShadow: '0 20px 40px rgba(0,0,0,0.25)' }}>
            <h3 className="fen-rapide-titre" style={{ margin: '0 0 4px', fontSize: 18 }}>{tx('Facturer le devis {numero}', { numero: factureChoiceDevis.docNumber || '' })}</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--tv-text-secondary, #666)' }}>{tx('Choisissez le type de facture à émettre.')}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* BTP (03/12/2026) : la facture totale dit quand les travaux sont finis (date de prestation), entre le début du
                  chantier (à défaut la date du devis) et aujourd'hui ; aujourd'hui par défaut. Placé AVANT le bouton « Facture
                  totale », qui émet tout de suite un numéro définitif. */}
              {orgRole === 'pro_societe' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 13, color: '#444' }}>
                  {tx('Travaux terminés le')}
                  <input
                    type="date"
                    value={finTravaux ?? dateDuJourLocale()}
                    max={dateDuJourLocale()}
                    min={borneBasseFinTravaux(factureChoiceDevis)?.date}
                    onChange={(e) => setFinTravauxSaisie({ devis: factureChoiceDevis, date: e.target.value })}
                    style={{ padding: '4px 6px', border: '1px solid var(--tv-border, #ddd)', borderRadius: 4, fontSize: 13 }}
                  />
                  <span className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)' }}>{tx('(date de prestation de la facture totale)')}</span>
                </label>
              )}
              <button
                type="button"
                className="fen-rapide-bloc"
                onClick={() => {
                  const d = factureChoiceDevis
                  setFactureChoiceDevis(null)
                  // BTP : émission directe. Artisan : conversion historique (formulaire), inchangée.
                  if (orgRole === 'pro_societe') void emettreFactureTotale(d, finTravaux ?? '')
                  else convertDevisToFacture(d)
                }}
                style={{ padding: '12px 16px', borderRadius: 6, border: '1px solid var(--tv-border, #ddd)', background: '#fff', cursor: 'pointer', textAlign: 'left', fontSize: 14, fontWeight: 600 }}
              >
                {tx('Facture totale')}
                <div style={{ fontSize: 12, color: 'var(--tv-text-mid, #666)', fontWeight: 400, marginTop: 2 }}>
                  {orgRole === 'pro_societe'
                    ? tx('Émet directement la facture avec les montants du devis (acomptes déjà facturés déduits).')
                    : tx('Convertit le devis en facture (montant total).')}
                </div>
              </button>
              <button
                type="button"
                className="fen-rapide-bloc"
                onClick={() => { setAcompteParentDevis(factureChoiceDevis); setFactureChoiceDevis(null) }}
                style={{ padding: '12px 16px', borderRadius: 6, border: '1px solid var(--tv-primary-border, var(--primary-yellow, #FFC107))', background: 'var(--tv-primary-bg, rgba(255,193,7,0.08))', cursor: 'pointer', textAlign: 'left', fontSize: 14, fontWeight: 600, color: '#7A5900' }}
              >
                {tx("Facture d'acompte")}
                <div style={{ fontSize: 12, color: '#7A5900', fontWeight: 400, marginTop: 2 }}>{tx("Émet un acompte au % choisi (reprend l'échéancier du devis).")}</div>
              </button>
            </div>
            <div className="fen-rapide-pied" style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" onClick={() => setFactureChoiceDevis(null)} style={{ padding: '8px 16px', borderRadius: 4, border: '1px solid var(--tv-border, #ddd)', background: '#fff', cursor: 'pointer' }}>{tx('Annuler')}</button>
            </div>
          </div>
        </div>
      )}
      {acompteParentDevis && (
        <AcompteQuickModal
          parent={acompteParentDevis as unknown as Parameters<typeof AcompteQuickModal>[0]['parent']}
          existingCount={0}
          emittedOrdres={emittedOrdresForDevis(acompteParentDevis.docNumber || '')}
          langueDocument={orgRole === 'pro_societe' ? langueDocuments : undefined}
          onClose={() => setAcompteParentDevis(null)}
          onConfirm={async (params) => {
            // Émission directe d'une facture d'acompte depuis le devis (méthode
            // pro 2026) : % appliqué à toutes les lignes (TVA du devis conservées),
            // numéro AC- définitif, statut émis, reliée au devis.
            const parent = acompteParentDevis
            setAcompteParentDevis(null)
            if (!parent || !artisan?.id) return
            const estBtp = orgRole === 'pro_societe'
            // BTP : l'acompte part sans relecture — mêmes garde-fous que la facture totale
            // (devis validé et non refusé, client, régime de TVA, ni double emploi ni dépassement).
            if (estBtp) {
              if (refuserSiEmissionEnCours()) return
              const controle = controlerAcompteSurDevis(parent as unknown as Record<string, unknown>, params.percentage, {
                factures: factures as unknown as Record<string, unknown>[],
                locale: isPt ? 'pt' : 'fr',
              })
              if (!controle.ok) {
                toast.error(controle.message)
                return
              }
              emissionEnCours.current = true
            }
            const tid = toast.loading(isPt && estBtp ? 'A emitir o adiantamento…' : 'Émission de l\'acompte…')
            try {
              // BTP : une ligne par taux de TVA ; la dernière échéance solde le devis au centime
              // (acomptes déjà facturés pris en compte). Artisan : lignes du devis au pourcentage, inchangé.
              const parentDoc = parent as unknown as Record<string, unknown>
              const prefilled = estBtp
                ? appliquerAdresseSiegeCourante(
                    appliquerFormeProfil(
                      appliquerRibCourant(
                        buildAcompteParTauxPrefill(parentDoc, params, {
                          locale: langueDocuments,
                          dejaFacture: acomptesDejaFacturesPourDevis(parentDoc, factures as unknown as Record<string, unknown>[]),
                        }),
                        // RIB du profil au jour de l'émission, pas celui figé dans le devis.
                        await chargerRibProfil('facture'),
                      ),
                      // Forme juridique du profil, de même (le champ du formulaire BTP est verrouillé).
                      (artisan as { legal_form?: string } | null)?.legal_form,
                    ),
                    // Adresse du siège du profil, de même (siège transféré depuis le devis).
                    artisan,
                  )
                : buildAcomptePrefill(parentDoc, params)
              if (estBtp && (prefilled.lines as unknown[]).length === 0) {
                toast.error(isPt ? 'Este orçamento não tem nenhum montante: adiantamento não emitido.' : 'Ce devis n\'a aucun montant : acompte non émis.', { id: tid })
                return
              }
              const emitted = await emitDocument({
                payload: prefilled,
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
              setSavedDocuments(prev => [...prev, emitted as unknown as DevisDocument])
              toast.success(
                isPt && estBtp
                  ? `Adiantamento de ${params.percentage}% emitido: ${String(emitted.docNumber)} (orçamento ${parent.docNumber})`
                  : `Acompte ${params.percentage}% émis : ${String(emitted.docNumber)} (devis ${parent.docNumber})`,
                { id: tid },
              )
            } catch (err) {
              console.warn('[DevisAcompteEmit] émission échouée', err)
              // BTP en français : numéro introuvable sur le serveur ou stockage plein, dit clairement. Artisan et texte
              // portugais : inchangés.
              const message = estBtp && !isPt ? messageEmissionArretee(err, 'acompte', 'emission') : null
              toast.error(message ?? (isPt && estBtp ? 'Não foi possível emitir o adiantamento. Tente novamente.' : 'Impossible d\'émettre l\'acompte. Réessayez.'), { id: tid })
            } finally {
              if (estBtp) emissionEnCours.current = false
            }
          }}
        />
      )}
    </div>
  )
}
