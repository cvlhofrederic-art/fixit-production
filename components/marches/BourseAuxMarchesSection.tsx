'use client'

import React, { useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { formatPrice } from '@/lib/utils'
import { getCategoryLabel } from './views/shared'
import { useLocale } from '@/lib/i18n/context'
import { paysOuLangue } from '@/lib/btp/pays-societe'
import { annoncesDuMetier } from '@/lib/marches/metiers'
import { annoncesQuiExpirent } from '@/lib/marches/echeances'
import { useBolsaOportunidades } from '@/hooks/dashboard/useBolsaOportunidades'
import { useEvaluationsMarches } from '@/hooks/dashboard/useEvaluationsMarches'
import { useFormulaireCandidature } from '@/hooks/dashboard/useFormulaireCandidature'
import { useFranchiseArtisan } from '@/hooks/dashboard/useFranchiseArtisan'
import { useMessagesMarche } from '@/hooks/dashboard/useMessagesMarche'
import type { AnnonceMarche } from '@/lib/marches/types'
import type { Country } from '@/lib/config/companyTypes'

const BrowseTabView = dynamic(() => import('./views/BrowseTabView'), { ssr: false })
const MyBidsTabView = dynamic(() => import('./views/MyBidsTabView'), { ssr: false })
const WonContractsTabView = dynamic(() => import('./views/WonContractsTabView'), { ssr: false })
const SettingsTabView = dynamic(() => import('./views/SettingsTabView'), { ssr: false })
const DetailModalView = dynamic(() => import('./views/DetailModalView'), { ssr: false })

type OrgRole = 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire'

interface Props {
  artisan: any
  orgRole?: OrgRole
  navigateTo: (page: string) => void
  /** Pays de la fiche d'une société BTP : marchés proposés et recherchés. Absent pour l'artisan, qui suit la langue. */
  pays?: Country
}

// titlePt : intitulé affiché en portugais (aperçu flouté de l'accès Pro).
const FAKE_MARCHES = [
  { title: 'Rénovation cage d\'escalier immeuble 12 lots', titlePt: 'Renovação da caixa de escadas de um prédio com 12 frações', category: 'renovacao', budget_min: 8000, budget_max: 15000, city: 'Porto', urgency: 'normal' },
  { title: 'Remplacement chaudière collective', titlePt: 'Substituição de caldeira coletiva', category: 'canalizacao', budget_min: 5000, budget_max: 12000, city: 'Lisboa', urgency: 'urgent' },
  { title: 'Ravalement façade bâtiment B', titlePt: 'Reabilitação da fachada do edifício B', category: 'construcao', budget_min: 20000, budget_max: 45000, city: 'Marseille', urgency: 'normal' },
]

export default function BourseAuxMarchesSection({ artisan, orgRole = 'artisan', navigateTo, pays }: Props) {
  const isSociete = orgRole === 'pro_societe'
  // Langue de l'interface dès le premier rendu (avant : cookie lu après un premier rendu en français, d'où un premier
  // chargement « pays=FR » et un message français pour un utilisateur portugais).
  const locale = useLocale()
  const isPt = locale === 'pt'

  // PRO GATE CHECK — disabled temporarily, free access for all
  const isPro = true

  const isArtisan = orgRole === 'artisan'
  const artisanPays = paysOuLangue(pays, isPt)
  const [activeTab, setActiveTab] = useState<'browse' | 'mybids' | 'won' | 'settings'>('browse')
  const [selectedMarche, setSelectedMarche] = useState<AnnonceMarche | null>(null)
  const [msgCandidatureId, setMsgCandidatureId] = useState<string | null>(null)

  // Conservé pour afficher le bandeau d'info AE expliquant le modèle d'opportunités. Le choix des filtres suit
  // `isArtisan` : tout artisan, pas seulement un auto-entrepreneur, voit « Pro / Particulier » et n'a pas de recherche.
  const isFranchise = useFranchiseArtisan(isArtisan, locale)

  const { metiers: artisanCoreMetiers, admises, filtres, annonces, candidatures, preferences, recherche } =
    useBolsaOportunidades({ artisan, isSociete, isArtisan, isPt, pays: artisanPays })
  const { marches, loading } = annonces
  const { myBids, activeBids, fetchMyBids } = candidatures
  const { filterCategory, setFilterCategory, filterDepartments, setFilterDepartments } = filtres
  const { marchesPrefs } = preferences

  const {
    messages, unreadMessages, msgInput, setMsgInput, msgSending, msgLoading, loadMessages, sendMessage,
  } = useMessagesMarche({ fiche: artisan, isSociete, isPt })
  const { receivedEval, submitEvaluation, loadReceivedEvaluation } = useEvaluationsMarches(artisan?.id, isSociete)
  const offre = useFormulaireCandidature({
    ficheId: artisan?.id, marcheId: selectedMarche?.id, isSociete, isPt, apresEnvoi: () => { void fetchMyBids() },
  })

  // Même filtre métier que BrowseTabView, pour éviter le décalage trompeur "100 disponibles / 0 affichés".
  const visibleMarchesCount = useMemo(() => annoncesDuMetier(marches, admises).length, [marches, admises])
  const alerts = useMemo(() => ({ expiringCount: annoncesQuiExpirent(marches), unreadMessages }), [marches, unreadMessages])

  const resetDetail = () => {
    setSelectedMarche(null)
    offre.fermerLeFormulaire()
    setMsgCandidatureId(null)
  }

  // ── PRO GATE ──
  if (!isPro) {
    return (
      <div style={{ padding: 14 }}>
        <div style={{ position: 'relative' }}>
          <div style={{ filter: 'blur(4px)', opacity: 0.6, pointerEvents: 'none', userSelect: 'none' }} aria-hidden="true">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 }}>
              {FAKE_MARCHES.map((fm, i) => (
                <div key={i} className="v22-card" style={{ padding: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                    <span className="v22-tag v22-tag-yellow">
                      {getCategoryLabel(fm.category, isPt)}
                    </span>
                  </div>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>{isPt ? fm.titlePt : fm.title}</div>
                  <div style={{ fontSize: 11, color: 'var(--v22-text-muted)', marginBottom: 6 }}>📍 {fm.city}</div>
                  <div className="v22-mono" style={{ fontSize: 12, fontWeight: 500 }}>
                    {formatPrice(fm.budget_min, locale)} - {formatPrice(fm.budget_max, locale)}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div className="v22-card" style={{ padding: '28px 32px', maxWidth: 440, textAlign: 'center' }}>
              <div style={{ fontSize: 48, marginBottom: 12 }}>🏛️</div>
              <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
                {isPt ? 'Bolsa de oportunidades' : 'Bourse aux Marchés'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--v22-text-muted)', marginBottom: 18, lineHeight: 1.6 }}>
                {isPt
                  ? 'Aceda a dezenas de oportunidades publicadas por administradores de condomínio, empresas e particulares. Candidate-se diretamente e conquiste novos contratos.'
                  : 'Accédez à des dizaines d\'appels d\'offres publiés par des syndics, entreprises et particuliers. Postulez directement et remportez de nouveaux contrats.'}
              </div>
              <button
                onClick={() => navigateTo('tarifs')}
                className="v22-btn v22-btn-primary"
                style={{ padding: '8px 24px', fontSize: 13 }}
              >
                {isPt ? 'Atualizar para Pro' : 'Passer au Pro'} ✨
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ── DETAIL VIEW (MODAL) ──
  if (selectedMarche) {
    return (
      <DetailModalView
        isPt={isPt}
        locale={locale}
        isSociete={isSociete}
        selectedMarche={selectedMarche}
        artisan={artisan}
        messages={messages}
        msgLoading={msgLoading}
        msgSending={msgSending}
        msgInput={msgInput}
        msgCandidatureId={msgCandidatureId}
        onMsgInputChange={setMsgInput}
        onMsgCandidatureIdChange={setMsgCandidatureId}
        onLoadMessages={loadMessages}
        onSendMessage={sendMessage}
        onSubmitBid={offre.handleSubmitBid}
        bidSubmitting={offre.bidSubmitting}
        bidError={offre.bidError}
        bidSuccess={offre.bidSuccess}
        showBidForm={offre.showBidForm}
        onShowBidFormChange={offre.setShowBidForm}
        bidPrice={offre.bidPrice}
        bidTimeline={offre.bidTimeline}
        bidDescription={offre.bidDescription}
        bidMaterials={offre.bidMaterials}
        bidGuarantee={offre.bidGuarantee}
        bidEffectif={offre.bidEffectif}
        onBidPriceChange={offre.setBidPrice}
        onBidTimelineChange={offre.setBidTimeline}
        onBidDescriptionChange={offre.setBidDescription}
        onBidMaterialsChange={offre.setBidMaterials}
        onBidGuaranteeChange={offre.setBidGuarantee}
        onBidEffectifChange={offre.setBidEffectif}
        onBidErrorChange={offre.setBidError}
        onClose={resetDetail}
      />
    )
  }

  // ── MAIN LIST VIEW ──
  const wonBids = myBids.filter(b => b.status === 'accepted')

  const tabs = [
    // L'artisan ne voit que des marchés privés (filtre « prives » ci-dessus) : « Concursos » (marchés publics) ne lui va pas.
    { key: 'browse' as const, labelFr: 'Marchés', labelPt: isArtisan ? 'Oportunidades' : 'Concursos' },
    { key: 'mybids' as const, labelFr: 'Candidatures', labelPt: 'Candidaturas' },
    { key: 'won' as const, labelFr: 'Gagnés', labelPt: 'Ganhos' },
    { key: 'settings' as const, labelFr: 'Paramètres', labelPt: 'Definições' },
  ]

  return (
    <div>
      {/* Page header */}
      <div className="v22-page-header" style={{ justifyContent: 'space-between' }}>
        <div>
          <div className="v22-page-title">{isPt ? 'Bolsa de oportunidades' : 'Bourse aux Marchés'}</div>
          <div className="v22-page-sub">
            {visibleMarchesCount} {isPt ? 'oportunidades disponíveis' : 'opportunités disponibles'}
          </div>
        </div>
        {(filterCategory || filterDepartments.length > 0) && (
          <button
            onClick={() => { setFilterCategory(''); setFilterDepartments([]) }}
            className="v22-btn v22-btn-sm"
          >
            {isPt ? 'Repor' : 'Réinitialiser'}
          </button>
        )}
      </div>

      {/* Stats row */}
      <div className="v22-stats">
        <div className="v22-stat v22-stat-yellow">
          <div className="v22-stat-label">{isPt ? 'Novas' : 'Nouvelles'}</div>
          <div className="v22-stat-val">{visibleMarchesCount}</div>
        </div>
        <div className="v22-stat">
          <div className="v22-stat-label">{isPt ? 'Candidaturas' : 'Candidatures'}</div>
          <div className="v22-stat-val">{activeBids}</div>
        </div>
        <div className="v22-stat">
          <div className="v22-stat-label">{isPt ? 'Orçamento máx.' : 'Budget max'}</div>
          <div className="v22-stat-val">
            {marches.length > 0
              ? formatPrice(Math.max(...marches.map(m => m.budget_max || 0)), locale)
              : '—'}
          </div>
        </div>
        <div className="v22-stat">
          <div className="v22-stat-label">{isPt ? 'Prazo urgente' : 'Délai urgent'}</div>
          <div className="v22-stat-val">{marches.filter(m => m.urgency === 'urgent' || m.urgency === 'emergency').length}</div>
        </div>
      </div>

      {/* Tabs row */}
      <div className="puces-choix" style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--v22-border)', marginBottom: 14 }}>
        {tabs.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            aria-pressed={activeTab === tab.key}
            style={{
              padding: '8px 16px',
              fontSize: 12,
              fontWeight: activeTab === tab.key ? 600 : 400,
              color: activeTab === tab.key ? 'var(--v22-text)' : 'var(--v22-text-muted)',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === tab.key ? '2px solid var(--v22-yellow)' : '2px solid transparent',
              cursor: 'pointer',
              transition: 'all 0.1s',
            }}
          >
            {isPt ? tab.labelPt : tab.labelFr}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'browse' && (
        <BrowseTabView
          isPt={isPt}
          pays={artisanPays}
          locale={locale}
          marches={marches}
          loading={loading}
          scanning={recherche.scanning}
          scanResults={recherche.scanResults}
          scanMeta={recherche.scanMeta}
          scanError={recherche.scanError}
          showScanResults={recherche.showScanResults}
          alerts={alerts}
          prefsLoaded={preferences.prefsLoaded}
          marchesOptIn={marchesPrefs.marches_opt_in}
          filterCategory={filterCategory}
          filterRegion={filtres.filterRegion}
          filterDepartments={filterDepartments}
          filterMarcheType={filtres.filterMarcheType}
          hidePublicMarches={isFranchise}
          isArtisan={isArtisan}
          prefsSaved={filtres.prefsSaved}
          onFilterCategoryChange={setFilterCategory}
          onFilterRegionChange={filtres.setFilterRegion}
          onFilterDepartmentsChange={setFilterDepartments}
          onFilterMarcheTypeChange={filtres.setFilterMarcheType}
          onScanMarches={recherche.handleScanMarches}
          onSaveGeoPrefs={filtres.saveGeoPrefs}
          onSelectMarche={setSelectedMarche}
          onGoToSettings={() => setActiveTab('settings')}
          artisanMetiers={artisanCoreMetiers}
        />
      )}

      {activeTab === 'mybids' && (
        <MyBidsTabView
          isPt={isPt}
          locale={locale}
          myBids={myBids}
          onGoToBrowse={() => setActiveTab('browse')}
        />
      )}

      {activeTab === 'won' && (
        <WonContractsTabView
          isPt={isPt}
          locale={locale}
          wonBids={wonBids}
          receivedEval={receivedEval}
          onGoToBrowse={() => setActiveTab('browse')}
          onSubmitEvaluation={submitEvaluation}
          onLoadReceivedEvaluation={loadReceivedEvaluation}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsTabView
          isPt={isPt}
          marchesPrefs={marchesPrefs}
          prefsSaving={preferences.prefsSaving}
          onPrefsChange={preferences.setMarchesPrefs}
          onSave={() => preferences.saveMarchesPrefs()}
          artisanCategories={artisan?.categories || []}
        />
      )}
    </div>
  )
}
