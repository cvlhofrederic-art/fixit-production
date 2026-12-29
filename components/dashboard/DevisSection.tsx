'use client'

import { useState } from 'react'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import DevisFactureForm from '@/components/DevisFactureForm'
import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import DocumentCancelModal from '@/components/DocumentCancelModal'
import ConfirmDraftDeleteDialog from '@/components/ConfirmDraftDeleteDialog'
import type { Artisan, Service, Booking } from '@/lib/types'
import { useThemeVars } from './useThemeVars'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'
import { estDevisTerminal } from './useDocumentCancel'
import { estDevisBrouillon, useDevis, type Devis } from '@/hooks/dashboard/useDevis'
import { getDocSeq, dedupeDocsByIdentity, optionsFusionPourRole } from '@/lib/devis-utils'
import { useOrgRoleContext, type OrgRole } from '@/lib/hooks/useOrgRoleContext'
import { AcompteQuickModal } from '@/components/dashboard/FacturesSection'
import { dateDuJourLocale } from '@/lib/acompte-par-taux'
import { borneBasseFinTravaux } from '@/lib/facture-depuis-devis'
import { traducteurDevisBtp } from '@/lib/devis-btp-traduction'
import {
  computeDevisTotalHT, devisDansFiltre, estDevisEnvoye, FILTRES_STATUT_DEVIS, type DevisDocument, type FiltreStatutDevis,
} from '@/lib/documents/liste-devis'
import type { ChampRecherche } from '@/lib/documents/recherche-documents'
import {
  BoutonsTelechargementGroupe, CelluleSelection, EnteteSelection, FiltreStatut, IndiceResultat,
  cleDocumentBtp, useRechercheDocuments, useSelectionDocuments, useTelechargementGroupe,
} from '@/components/dashboard/documents/OutilsListeDocuments'

// Colonnes de la liste V5 des devis : une recherche qui les touche n'a pas besoin d'indice « trouvé dans… ».
const CHAMPS_VISIBLES_DEVIS: ReadonlySet<ChampRecherche> = new Set<ChampRecherche>(['numero', 'client', 'intitule', 'date', 'montant'])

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
    // deux devis distincts au même numéro restent tous les deux, et un brouillon plus
    // récent dans la liste y reste (optionsFusionPourRole).
    setSavedDocuments(prev => dedupeDocsByIdentity(prev, [...localDocs, ...localDrafts], optionsFusionPourRole(orgRole)))
  }

  const ouvrirEditeur = (doc: DevisDocument) => { setConvertingDevis(doc); setShowDevisForm(true) }
  const devis = useDevis({ artisan, savedDocuments, setSavedDocuments, ouvrirEditeur, orgRole, useBtpDesign })
  const {
    devisDocs, cancellingDoc, setCancellingDoc, handleCancelled, handleRemoveDoc,
    pendingDraftDelete, setPendingDraftDelete, confirmPendingDraftDelete,
  } = devis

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

  /* ═══════════════════════════════════════════
     V5 layout — pro_societe only
     ═══════════════════════════════════════════ */
  if (isV5) {
    return (
      <>
        <DevisSectionV5
          devis={devis}
          openDevisForm={openDevisForm}
          ouvrirEditeur={ouvrirEditeur}
          convertDevisToFacture={convertDevisToFacture}
          artisan={artisan}
          dateLocale={dateLocale}
          locale={locale}
          t={t}
          orgRole={orgRole}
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
                          <button onClick={() => ouvrirEditeur(doc)}
                            className="v22-btn v22-btn-sm" title={t('proDash.devis.modifier')}>
                            {'✏️'}
                          </button>
                          <button onClick={() => devis.dupliquer(doc)}
                            className="v22-btn v22-btn-sm" title={t('proDash.devis.dupliquerDevis')}>
                            {'🔄'}
                          </button>
                          <button onClick={() => { void devis.telechargerDevis(doc) }}
                            className="v22-btn v22-btn-sm" title={t('proDash.devis.telechargerPDF')}>
                            {'⬇️'}
                          </button>
                          <button onClick={() => convertDevisToFacture(doc)}
                            className="v22-btn v22-btn-sm v22-btn-primary" title={t('proDash.devis.convertirFacture')}>
                            {'🧾'}
                          </button>
                          {!estDevisEnvoye(doc.status) && (
                            <button onClick={() => devis.marquerEnvoye(doc)}
                              className="v22-btn v22-btn-sm" style={{ color: tv.green }} title={t('proDash.devis.marquerEnvoye')}>
                              {'✅'}
                            </button>
                          )}
                          {doc.clientEmail && (
                            <button onClick={() => devis.envoyerEmail(doc)}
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
  devis, openDevisForm, ouvrirEditeur, convertDevisToFacture, artisan, dateLocale, locale, t, orgRole,
}: {
  /** Les devis et leurs actions (hooks/dashboard/useDevis.ts). */
  devis: Devis
  openDevisForm: (doc?: DevisDocument | null) => void
  ouvrirEditeur: (doc: DevisDocument) => void
  convertDevisToFacture: (doc: DevisDocument) => void
  artisan: Artisan | null
  dateLocale: string
  locale: string
  t: (k: string) => string
  orgRole?: OrgRole
}) {
  const { useBtpDesign } = useOrgRoleContext()
  const { devisDocs } = devis
  // Fenêtre « Facturer » et libellé « Brouillon », écrits en français : portugais pour une société BTP sur /pt
  // (lib/devis-btp-traduction-pt.json), français tel quel sinon ; l'artisan garde son écran (règle n° 1).
  const tx = traducteurDevisBtp(orgRole === 'pro_societe' ? locale : 'fr')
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

  // FR-V7 — La raison d'un refus est facultative ; moins de 5 caractères, elle n'est pas envoyée.
  const demanderRaison = (): string | undefined => {
    const promptMsg = locale === 'pt'
      ? 'Razão do recusa (opcional, 5-500 caracteres)'
      : 'Raison du refus (optionnel, 5-500 caractères)'
    const r = window.prompt(promptMsg) || ''
    return r.trim().length >= 5 ? r.trim() : undefined
  }

  // « Facture totale » de la société : avant la prestation ou avant la fin des travaux, le bon document est la facture
  // d'acompte, dont le sélecteur s'ouvre.
  const facturerEnTotalite = (doc: DevisDocument, dateFinTravaux: string) => {
    void devis.emettreFactureTotale(doc, dateFinTravaux, () => setAcompteParentDevis(doc))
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
                        onClick={() => ouvrirEditeur(doc)}
                      >
                        {t('proDash.devis.ouvrir')}
                      </button>
                      {doc.clientEmail && (
                        <button
                          className="v5-btn v5-btn-sm"
                          title={doc.clientEmail}
                          onClick={() => devis.envoyerEmail(doc)}
                        >
                          Email
                        </button>
                      )}
                      <button
                        className="v5-btn v5-btn-sm"
                        title={t('proDash.devis.dupliquerDevis')}
                        onClick={() => devis.dupliquer(doc)}
                      >
                        {t('proDash.devis.dupliquer')}
                      </button>
                      <button
                        className="v5-btn v5-btn-sm"
                        title={t('proDash.devis.telechargerPDF')}
                        onClick={() => { void devis.telechargerDevis(doc) }}
                      >
                        {t('proDash.devis.telecharger')}
                      </button>
                      {/* FR-V7 : Boutons Accepté / Refusé visibles uniquement sur devis envoyés */}
                      {(doc.status === 'envoye' || doc.status === 'sent') && (
                        <>
                          <button
                            className="v5-btn v5-btn-sm"
                            style={{ background: '#16A34A', color: 'white', borderColor: '#16A34A' }}
                            onClick={() => { void devis.updateDevisStatus(doc, 'accepted') }}
                            title={locale === 'pt' ? 'Marcar como aceite' : 'Marquer accepté'}
                          >
                            {locale === 'pt' ? '✓ Aceite' : '✓ Accepté'}
                          </button>
                          <button
                            className="v5-btn v5-btn-sm"
                            style={{ background: '#DC2626', color: 'white', borderColor: '#DC2626' }}
                            onClick={() => { void devis.updateDevisStatus(doc, 'rejected', demanderRaison) }}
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
                          onClick={() => devis.handleRemoveDoc(doc)}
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
                  if (orgRole === 'pro_societe') facturerEnTotalite(d, finTravaux ?? '')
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
          emittedOrdres={devis.emittedOrdresForDevis(acompteParentDevis.docNumber || '')}
          langueDocument={orgRole === 'pro_societe' ? devis.langueDocuments : undefined}
          onClose={() => setAcompteParentDevis(null)}
          onConfirm={(params) => {
            const parent = acompteParentDevis
            setAcompteParentDevis(null)
            void devis.emettreAcompte(parent, params)
          }}
        />
      )}
    </div>
  )
}
