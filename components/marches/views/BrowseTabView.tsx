'use client'

import React, { useRef, useState, useEffect } from 'react'
import { formatPrice } from '@/lib/utils'
import {
  CATEGORIES, FR_REGIONS, DEPT_LABELS,
  getCategoryLabel, getCategoryEmoji, daysRemaining,
} from './shared'
import { METIER_CPV_MAP, resolveMetierKeys } from '@/lib/marches-cpv-mapping'
import { paysOuLangue } from '@/lib/btp/pays-societe'
import type { Country } from '@/lib/config/companyTypes'

// Union complète des valeurs marche_type :
//   - 'publics' / 'prives'        → BTP Pro
//   - 'sous_traitance' / 'client_direct' → Artisan
//   - 'tous'                       → no-op
export type MarcheTypeFilter = 'tous' | 'publics' | 'prives' | 'sous_traitance' | 'client_direct'

function urgencyTag(urgency: string, isPt: boolean) {
  switch (urgency) {
    case 'emergency':
      return <span className="v22-tag v22-tag-red">🔴 {isPt ? 'Emergência' : 'Urgence'}</span>
    case 'urgent':
      return <span className="v22-tag v22-tag-amber">🟡 {isPt ? 'Urgente' : 'Urgent'}</span>
    default:
      return <span className="v22-tag v22-tag-green">🟢 {isPt ? 'Normal' : 'Normal'}</span>
  }
}

function publisherTag(type: string, isPt: boolean) {
  switch (type) {
    case 'syndic':
      return <span className="v22-tag" style={{ background: '#E8F0FE', color: '#1A56DB' }}>🏢 {isPt ? 'Condomínio' : 'Syndic'}</span>
    case 'entreprise':
      return <span className="v22-tag" style={{ background: '#F3E8FF', color: '#7C3AED' }}>🏭 {isPt ? 'Empresa' : 'Entreprise'}</span>
    default:
      return <span className="v22-tag v22-tag-gray">👤 {isPt ? 'Particular' : 'Particulier'}</span>
  }
}

/** Filtre par région, propre aux marchés français, dans la langue de l'écran. */
const TEXTES_REGION = {
  fr: {
    region: 'Région', toute: 'Toute la France', departements: 'Départements', tousLesDepartements: 'Tous les départements', nombre: 'départements',
    choisir: 'Choisir tous', retirer: 'Tout désélectionner', valider: 'Valider', tous: 'tous',
    enregistre: '✓ Enregistré', enregistrer: '💾 Enregistrer mes préférences',
  },
  pt: {
    region: 'Região', toute: 'Toda a França', departements: 'Departamentos', tousLesDepartements: 'Todos os departamentos', nombre: 'departamentos',
    choisir: 'Selecionar todos', retirer: 'Desmarcar todos', valider: 'Confirmar', tous: 'todos',
    enregistre: '✓ Guardado', enregistrer: '💾 Guardar as minhas preferências',
  },
} as const

interface BrowseTabViewProps {
  isPt: boolean
  /** Pays des marchés cherchés (sans lui, celui de la langue) : les régions n'existent que pour la France. */
  pays?: Country
  locale: string
  marches: any[]
  loading: boolean
  scanning: boolean
  scanResults: any[]
  scanMeta: any
  scanError: string
  showScanResults: boolean
  alerts: { expiringCount: number; unreadMessages: number }
  prefsLoaded: boolean
  marchesOptIn: boolean
  filterCategory: string
  filterRegion: string
  filterDepartments: string[]
  filterMarcheType: MarcheTypeFilter
  /** Masquer les marchés publics (auto-entrepreneurs en franchise — pas éligibles en pratique).
   *  Aujourd'hui : utilisé uniquement pour afficher le bandeau d'info AE.
   *  Le contrôle d'affichage du dropdown public/privé est gouverné par `isArtisan`. */
  hidePublicMarches?: boolean
  /** True quand le user est un artisan individuel (pas pro_societe BTP).
   *  Affiche le dropdown Pro/Particulier (sous-traitance / client direct) au lieu de Publics/Privés. */
  isArtisan?: boolean
  prefsSaved: boolean
  artisanMetiers?: string[]
  onFilterCategoryChange: (v: string) => void
  onFilterRegionChange: (v: string) => void
  onFilterDepartmentsChange: (v: string[]) => void
  onFilterMarcheTypeChange: (v: MarcheTypeFilter) => void
  onScanMarches: () => void
  onSaveGeoPrefs: () => void
  onSelectMarche: (m: any) => void
  onGoToSettings: () => void
}

export default function BrowseTabView({
  isPt, pays, locale, marches, loading, scanning, scanResults, scanMeta, scanError,
  showScanResults, alerts, prefsLoaded, marchesOptIn,
  filterCategory, filterRegion, filterDepartments, filterMarcheType, hidePublicMarches = false, isArtisan = false, prefsSaved,
  onFilterCategoryChange, onFilterRegionChange, onFilterDepartmentsChange, onFilterMarcheTypeChange,
  onScanMarches, onSaveGeoPrefs, onSelectMarche, onGoToSettings, artisanMetiers = [],
}: BrowseTabViewProps) {
  const marchesFrancais = paysOuLangue(pays, isPt) === 'FR'
  const textesRegion = TEXTES_REGION[isPt ? 'pt' : 'fr']
  const [deptDropdownOpen, setDeptDropdownOpen] = useState(false)
  const deptDropdownRef = useRef<HTMLDivElement>(null)

  // ── Filtrage par corps de métier de l'artisan ──
  // Résout les entrées (clés métier, categoryIds, labels) vers les categoryIds UI autorisés.
  const allowedCategoryIds = React.useMemo(() => {
    if (!artisanMetiers || artisanMetiers.length === 0) return null // null = pas de filtre
    const allowed = new Set<string>()
    const metierKeys = resolveMetierKeys(artisanMetiers)
    for (const key of metierKeys) {
      const m = METIER_CPV_MAP[key]
      if (m) m.categoryIds.forEach(c => allowed.add(c))
    }
    // Accepter aussi les categoryIds directement fournis
    for (const input of artisanMetiers) {
      const lower = input.toLowerCase().trim()
      if (CATEGORIES.some(c => c.id === lower)) allowed.add(lower)
    }
    return allowed.size > 0 ? allowed : null
  }, [artisanMetiers])

  // Catégories filtrées pour le dropdown
  const visibleCategories = React.useMemo(() => {
    if (!allowedCategoryIds) return CATEGORIES
    return CATEGORIES.filter(c => allowedCategoryIds.has(c.id))
  }, [allowedCategoryIds])

  // Marchés privés filtrés par corps de métier
  const filteredMarches = React.useMemo(() => {
    if (!allowedCategoryIds) return marches
    return marches.filter(m => !m.category || allowedCategoryIds.has(m.category))
  }, [marches, allowedCategoryIds])

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (deptDropdownRef.current && !deptDropdownRef.current.contains(e.target as Node)) {
        setDeptDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div>
      {/* Bandeau info auto-entrepreneur — sources d'opportunités disponibles */}
      {hidePublicMarches && (
        <div className="v22-alert" style={{ marginBottom: 10, fontSize: 12, background: '#fffbeb', border: '1px solid #fde68a', color: '#78350f', display: 'flex', alignItems: 'flex-start', gap: 8, padding: '10px 12px', borderRadius: 8 }}>
          <span style={{ fontSize: 14, flexShrink: 0 }}>💡</span>
          <span>
            {isPt ? (
              <>
                <strong>Oportunidades disponíveis para o seu estatuto:</strong> subempreitadas de grandes empresas de construção 🏗️ + concursos privados publicados por clientes 🏠. Os concursos públicos (BASE.gov/TED) não são apresentados para este estatuto.
              </>
            ) : (
              <>
                <strong>Opportunités accessibles avec votre statut :</strong> sous-traitance BTP 🏗️ par les grandes entreprises + appels d&apos;offres privés 🏠 publiés par les clients. Les marchés publics (BOAMP/TED) demandent une capacité financière supérieure et restent réservés aux sociétés.
              </>
            )}
          </span>
        </div>
      )}

      {/* Alerts banner */}
      {(alerts.expiringCount > 0 || alerts.unreadMessages > 0) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          {alerts.expiringCount > 0 && (
            <div className="v22-alert v22-alert-red" style={{ fontSize: 12 }}>
              <span>&#x23F0;</span>
              <span>
                {isPt
                  ? `${alerts.expiringCount} ${alerts.expiringCount > 1 ? 'oportunidades expiram' : 'oportunidade expira'} nos próximos 3 dias`
                  : `${alerts.expiringCount} marché${alerts.expiringCount > 1 ? 's' : ''} expire${alerts.expiringCount > 1 ? 'nt' : ''} dans les 3 prochains jours`}
              </span>
            </div>
          )}
          {alerts.unreadMessages > 0 && (
            <div className="v22-alert v22-alert-amber" style={{ fontSize: 12 }}>
              <span>&#x1F4AC;</span>
              <span>
                {isPt
                  ? `Tem ${alerts.unreadMessages} ${alerts.unreadMessages > 1 ? 'mensagens não lidas' : 'mensagem não lida'}`
                  : `Vous avez ${alerts.unreadMessages} message${alerts.unreadMessages > 1 ? 's' : ''} non lu${alerts.unreadMessages > 1 ? 's' : ''}`}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Opt-in info banner */}
      {prefsLoaded && !marchesOptIn && (
        <div className="v22-alert v22-alert-amber" style={{ marginBottom: 14, fontSize: 12 }}>
          <span style={{ fontSize: 16 }}>💡</span>
          <span style={{ flex: 1 }}>
            {isPt
              ? 'Ative a Bolsa de oportunidades nas definições para receber oportunidades personalizadas'
              : 'Activez la bourse aux marchés dans les paramètres pour recevoir des marchés personnalisés'}
          </span>
          <button
            onClick={onGoToSettings}
            className="v22-btn v22-btn-sm"
          >
            {isPt ? 'Definições' : 'Paramètres'} →
          </button>
        </div>
      )}

      {/* Filters card */}
      <div className="v22-card" style={{ marginBottom: 14, overflow: 'visible' }}>
        <div className="v22-card-head">
          <div className="v22-card-title">{isPt ? 'Filtros' : 'Filtres'}</div>
        </div>
        <div className="v22-card-body" style={{ overflow: 'visible' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
            <div>
              <label className="v22-form-label">{isPt ? 'Categoria' : 'Catégorie'}</label>
              <select
                value={filterCategory}
                onChange={e => onFilterCategoryChange(e.target.value)}
                className="v22-form-input"
              >
                <option value="">{isPt ? 'Todas' : 'Toutes'}</option>
                {visibleCategories.map(cat => (
                  <option key={cat.id} value={cat.id}>
                    {cat.emoji} {isPt ? cat.label : cat.labelFr}
                  </option>
                ))}
              </select>
            </div>

            {/* Dropdown distinct par rôle :
                - Artisan : Tous / Pro (sous-traitance B2B) / Particulier (client direct)
                - BTP Pro : Tous / Publics (scrapped) / Privés (sous-traitance + client direct) */}
            <div>
              <label className="v22-form-label">{isPt ? 'Tipo' : 'Marchés'}</label>
              <select
                value={filterMarcheType}
                onChange={e => onFilterMarcheTypeChange(e.target.value as MarcheTypeFilter)}
                className="v22-form-input"
              >
                <option value="tous">{isPt ? 'Todos' : 'Tous'}</option>
                {isArtisan ? (
                  <>
                    <option value="sous_traitance">{isPt ? 'Pro' : 'Pro'}</option>
                    <option value="client_direct">{isPt ? 'Particular' : 'Particulier'}</option>
                  </>
                ) : (
                  <>
                    <option value="publics">{isPt ? 'Públicos' : 'Publics'}</option>
                    <option value="prives">{isPt ? 'Privados' : 'Privés'}</option>
                  </>
                )}
              </select>
            </div>

            {/* Région filter (FR only) */}
            {marchesFrancais && (
              <div>
                <label className="v22-form-label">{textesRegion.region}</label>
                <select
                  value={filterRegion}
                  onChange={e => {
                    onFilterRegionChange(e.target.value)
                    onFilterDepartmentsChange([])
                  }}
                  className="v22-form-input"
                >
                  <option value="">{textesRegion.toute}</option>
                  {FR_REGIONS.map(r => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Département dropdown with checkboxes (FR only, when region selected) */}
            {marchesFrancais && filterRegion && (
              <div style={{ position: 'relative' }} ref={deptDropdownRef}>
                <label className="v22-form-label">
                  {textesRegion.departements} {filterDepartments.length > 0 && <span style={{ color: 'var(--tv-primary, #f59e0b)', fontWeight: 700 }}>({filterDepartments.length})</span>}
                </label>
                <button
                  type="button"
                  onClick={() => setDeptDropdownOpen(v => !v)}
                  className="v22-form-input"
                  style={{
                    width: '100%', textAlign: 'left', cursor: 'pointer',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    background: '#fff', minWidth: 200,
                  }}
                >
                  <span style={{ fontSize: 12, color: filterDepartments.length > 0 ? '#1a1a1a' : '#9ca3af', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {filterDepartments.length === 0
                      ? textesRegion.tousLesDepartements
                      : filterDepartments.length <= 2
                        ? filterDepartments.map(d => DEPT_LABELS[d]?.split(' - ')[1] || d).join(', ')
                        : `${filterDepartments.length} ${textesRegion.nombre}`}
                  </span>
                  <span style={{ fontSize: 10, marginLeft: 6, color: '#9ca3af' }}>{deptDropdownOpen ? '▲' : '▼'}</span>
                </button>
                {deptDropdownOpen && (
                  <div style={{
                    position: 'absolute', top: '100%', left: 0, zIndex: 200,
                    background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.13)', width: 280,
                    marginTop: 4,
                  }}>
                    {/* Select all / Deselect all */}
                    <div style={{ padding: '7px 12px', borderBottom: '1px solid #f3f4f6', display: 'flex', gap: 10, alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => onFilterDepartmentsChange(FR_REGIONS.find(r => r.id === filterRegion)?.depts || [])}
                        style={{ fontSize: 11, color: 'var(--tv-primary, #f59e0b)', fontWeight: 700, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                      >
                        {textesRegion.choisir}
                      </button>
                      <span style={{ color: '#d1d5db' }}>|</span>
                      <button
                        type="button"
                        onClick={() => onFilterDepartmentsChange([])}
                        style={{ fontSize: 11, color: '#6b7280', fontWeight: 500, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                      >
                        {textesRegion.retirer}
                      </button>
                    </div>
                    <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                      {(FR_REGIONS.find(r => r.id === filterRegion)?.depts || []).map(d => {
                        const isSelected = filterDepartments.includes(d)
                        return (
                          <label
                            key={d}
                            onClick={() => onFilterDepartmentsChange(isSelected ? filterDepartments.filter(x => x !== d) : [...filterDepartments, d])}
                            style={{
                              display: 'flex', alignItems: 'center', gap: 8,
                              padding: '7px 12px', cursor: 'pointer', fontSize: 12,
                              background: isSelected ? 'var(--tv-primary-bg, #fffbeb)' : 'transparent',
                              borderBottom: '1px solid #f9fafb',
                            }}
                            onMouseEnter={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = '#f9fafb' }}
                            onMouseLeave={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
                          >
                            <div
                              style={{
                                width: 15, height: 15, borderRadius: 3, flexShrink: 0,
                                border: isSelected ? '2px solid var(--tv-primary, #f59e0b)' : '2px solid #d1d5db',
                                background: isSelected ? 'var(--tv-primary, #f59e0b)' : '#fff',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                transition: 'all 0.15s',
                              }}
                            >
                              {isSelected && (
                                <svg width="9" height="9" viewBox="0 0 12 12" fill="none">
                                  <path d="M2 6l3 3 5-5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              )}
                            </div>
                            <span style={{ color: isSelected ? '#92400e' : '#374151', fontWeight: isSelected ? 500 : 400 }}>
                              {DEPT_LABELS[d] || d}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                    {/* Valider button */}
                    <div style={{ padding: '8px 12px', borderTop: '1px solid #f3f4f6' }}>
                      <button
                        type="button"
                        onClick={() => setDeptDropdownOpen(false)}
                        style={{
                          width: '100%', padding: '6px 0', borderRadius: 6, border: 'none',
                          background: 'var(--tv-primary-fill, #FFC107)', color: '#1a1a1a',
                          fontWeight: 700, fontSize: 12, cursor: 'pointer',
                        }}
                      >
                        {textesRegion.valider} ({filterDepartments.length || textesRegion.tous})
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Action buttons — stacked right: Scanner above Enregistrer */}
          <div style={{ display: 'flex', marginTop: 12, alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            {scanMeta && (isPt ? (
              <span style={{ fontSize: 11, color: 'var(--v22-text-muted)' }}>
                Última pesquisa: {new Date(scanMeta.scannedAt).toLocaleString('fr-FR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}
                {' · '}{scanMeta.totalScanned} analisados → {scanMeta.totalFiltered} relevantes
              </span>
            ) : (
              <span style={{ fontSize: 11, color: 'var(--v22-text-muted)' }}>
                Dernier scan : {new Date(scanMeta.scannedAt).toLocaleString('fr-FR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}
                {' — '}{scanMeta.totalScanned} analysés → {scanMeta.totalFiltered} pertinents
              </span>
            ))}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end', marginLeft: 'auto' }}>
              {/* Scan public uniquement pour BTP Pro — les artisans n'accèdent pas aux publics */}
              {!isArtisan && (
                <button
                  onClick={onScanMarches}
                  disabled={scanning}
                  style={{
                    padding: '8px 20px', borderRadius: 8, border: 'none',
                    background: scanning ? 'var(--tv-primary-fill-hover, #d4a017)' : 'var(--tv-primary-fill, #FFC107)', color: '#1a1a1a',
                    cursor: scanning ? 'not-allowed' : 'pointer',
                    fontWeight: 600, fontSize: 13,
                    display: 'flex', alignItems: 'center', gap: 6,
                  }}
                >
                  {scanning ? (
                    <>
                      <span style={{ display: 'inline-block', width: 14, height: 14, border: '2px solid #1a1a1a', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                      {isPt ? 'A analisar...' : 'Scan en cours...'}
                    </>
                  ) : (
                    <>📡 {isPt ? 'Pesquisar concursos' : 'Scan marchés'}</>
                  )}
                </button>
              )}
              {marchesFrancais && (
                <button
                  type="button"
                  onClick={onSaveGeoPrefs}
                  style={{
                    padding: '8px 18px', borderRadius: 8, border: '1.5px solid #e5e7eb',
                    background: prefsSaved ? '#f0fdf4' : '#fff', color: prefsSaved ? '#16a34a' : '#374151',
                    cursor: 'pointer', fontWeight: 600, fontSize: 12,
                    display: 'flex', alignItems: 'center', gap: 6,
                    transition: 'all 0.2s',
                  }}
                >
                  {prefsSaved ? textesRegion.enregistre : textesRegion.enregistrer}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Scan Results Panel — hidden when filter = privés */}
      {!isArtisan && filterMarcheType !== 'prives' && scanError && (
        <div style={{ padding: '10px 14px', marginBottom: 14, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#991b1b', fontSize: 12 }}>
          ⚠️ {scanError}
        </div>
      )}

      {!isArtisan && filterMarcheType !== 'prives' && scanResults.length > 0 && (
        <div className="v22-card" style={{ marginBottom: 14, border: '2px solid var(--tv-primary-border, #FFC107)' }}>
          <div className="v22-card-head" style={{ background: '#fffbeb' }}>
            <div className="v22-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="emoji-retro emoji-titre">📡</span> {isPt ? 'Concursos públicos encontrados' : 'Marchés publics scannés'}
              <span style={{ background: 'var(--tv-primary-fill, #FFC107)', color: '#1a1a1a', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700 }}>
                {scanResults.length} {isPt ? (scanResults.length === 1 ? 'resultado' : 'resultados') : 'résultats'}
              </span>
            </div>
            {scanMeta && (
              <span style={{ fontSize: 11, color: 'var(--v22-text-muted)' }}>
                {new Date(scanMeta.scannedAt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
          <div style={{ padding: 0 }}>
            {scanMeta && (
              <div style={{ padding: '8px 14px', background: '#f8f9fa', borderBottom: '1px solid var(--v22-border)', fontSize: 11, color: 'var(--v22-text-muted)', display: 'flex', gap: 16 }}>
                {marchesFrancais && <span>🇫🇷 BOAMP: {(scanMeta.sources?.boamp || 0) + (scanMeta.sources?.marches_online || 0)}</span>}
                <span>🇪🇺 TED: {scanMeta.sources?.ted || 0}</span>
                {!marchesFrancais && <span>🇵🇹 BASE.gov: {scanMeta.sources?.base_gov || 0}</span>}
                {(scanMeta.sources?.stored || 0) > 0 && <span>{isPt ? '📋 Sites e câmaras municipais' : '📋 Sites+Mairies'}: {scanMeta.sources.stored}</span>}
                <span>{isPt ? '📊 Analisados' : '📊 Scannés'}: {scanMeta.totalScanned}</span>
              </div>
            )}
            {scanResults.map((m: any, idx: number) => {
              const score = m.scoring?.scoreTotal || m.scoreTotal || 0
              const priority = m.scoring?.priority || m.priority || 'medium'
              const priorityEmoji = priority === 'high' ? '🔥' : priority === 'medium' ? '⚖️' : 'ℹ️'
              const priorityColor = priority === 'high' ? '#dc2626' : priority === 'medium' ? '#d97706' : '#6b7280'
              const sourceLabel = m.source === 'boamp' ? '🇫🇷 BOAMP' : m.source === 'ted' ? '🇪🇺 TED' : m.source === 'marches_online' ? '🇫🇷 BOAMP' : m.source === 'base_gov' ? '🇵🇹 BASE.gov' : m.source === 'decp' ? '🇫🇷 DECP' : m.source === 'stored' ? (isPt ? '📋 Plataformas' : '📋 Plateformes') : m.source

              return (
                <div
                  key={m.sourceId || idx}
                  style={{
                    padding: '12px 14px',
                    borderBottom: idx < scanResults.length - 1 ? '1px solid var(--v22-border)' : 'none',
                    display: 'flex', gap: 12, alignItems: 'flex-start',
                    background: priority === 'high' ? '#fffbeb' : 'transparent',
                  }}
                >
                  {/* Score circle */}
                  <div style={{
                    minWidth: 44, height: 44, borderRadius: '50%',
                    background: priority === 'high' ? 'var(--tv-primary-fill, #FFC107)' : priority === 'medium' ? '#e5e7eb' : '#f3f4f6',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontWeight: 700, fontSize: 14, color: priority === 'high' ? '#1a1a1a' : '#374151',
                    border: priority === 'high' ? '2px solid #d97706' : '1px solid #d1d5db',
                  }}>
                    {score}
                  </div>

                  {/* Content */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                      <span style={{ fontSize: 14 }}>{priorityEmoji}</span>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--v22-text)' }}>
                        {m.title?.slice(0, 120)}{m.title?.length > 120 ? '...' : ''}
                      </span>
                    </div>

                    {/* AI Summary */}
                    {m.aiSummary && (
                      <div style={{ fontSize: 12, color: '#4b5563', marginBottom: 4, fontStyle: 'italic' }}>
                        🤖 {m.aiSummary}
                      </div>
                    )}

                    {/* Meta row */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 11, color: 'var(--v22-text-muted)' }}>
                      <span>{sourceLabel}</span>
                      <span>📍 {m.location}</span>
                      {m.buyer && <span>🏢 {m.buyer.slice(0, 40)}</span>}
                      {m.budgetMin && <span>💰 {formatPrice(m.budgetMin)}</span>}
                      {m.deadline && <span>📅 {new Date(m.deadline).toLocaleDateString('fr-FR')}</span>}
                      {m.scoring?.matchedMetiers?.length > 0 && (
                        <span style={{ color: priorityColor, fontWeight: 600 }}>
                          🎯 {m.scoring.matchedMetiers.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Link */}
                  {m.sourceUrl && m.sourceUrl !== '#' && (
                    <a
                      href={m.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        padding: '6px 12px', borderRadius: 6, border: '1px solid var(--v22-border)',
                        background: '#fff', color: 'var(--v22-text)', fontSize: 11, fontWeight: 500,
                        textDecoration: 'none', whiteSpace: 'nowrap',
                      }}
                    >
                      {isPt ? 'Ver ↗' : 'Voir ↗'}
                    </a>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* "No scan results" only shows when filter is publics-only AND no private marches exist */}
      {filterMarcheType === 'publics' && showScanResults && scanResults.length === 0 && !scanning && !scanError && (
        <div style={{ textAlign: 'center', padding: '24px 0', marginBottom: 14, background: '#f9fafb', borderRadius: 8, fontSize: 13, color: 'var(--v22-text-muted)' }}>
          {isPt ? 'Nenhum concurso público encontrado: use o botão Pesquisar concursos' : 'Aucun marché public trouvé — utilisez le bouton Scanner'}
        </div>
      )}

      {/* Loading — private marches from DB */}
      {filterMarcheType === 'publics' ? null : loading && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 0' }}>
          <div style={{ width: 24, height: 24, border: '2px solid var(--v22-yellow)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
        </div>
      )}

      {/* Empty state — private marches */}
      {filterMarcheType !== 'publics' && !loading && filteredMarches.length === 0 && (
        <div style={{ textAlign: 'center', padding: '48px 0' }}>
          <div style={{ fontSize: 36, marginBottom: 10 }}>🔍</div>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            {isPt ? 'Nenhuma oportunidade encontrada' : 'Aucun marché trouvé'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--v22-text-muted)', maxWidth: 360, margin: '0 auto' }}>
            {isPt
              ? 'Não há oportunidades disponíveis com os filtros selecionados. Tente ajustar os critérios ou volte mais tarde.'
              : 'Aucun marché disponible avec les filtres sélectionnés. Essayez d\'ajuster les critères ou revenez plus tard.'}
          </div>
        </div>
      )}

      {/* Opportunités card with list — private marches from clients */}
      {filterMarcheType !== 'publics' && !loading && filteredMarches.length > 0 && (
        <div className="v22-card">
          <div className="v22-card-head">
            {/* « Concursos » est réservé à la société BTP (onglet « Concursos ») ; l'artisan voit des « Oportunidades ». */}
            <div className="v22-card-title">{isPt ? (isArtisan ? 'Oportunidades em curso' : 'Concursos em curso') : 'Appels d\'offres en cours'}</div>
            <div className="v22-card-meta">{filteredMarches.length} {isPt ? (filteredMarches.length === 1 ? 'resultado' : 'resultados') : 'résultats'}</div>
          </div>
          <div>
            {filteredMarches.map((m) => {
              const days = m.deadline ? daysRemaining(m.deadline) : null
              const maxCand = m.max_candidatures || 5
              const currentCand = m.candidatures_count || 0
              const isFull = currentCand >= maxCand
              const WORK_MODE_LABELS: Record<string, { emoji: string; fr: string; pt: string }> = {
                forfait: { emoji: '💼', fr: 'Forfait', pt: 'Valor global' },
                journee: { emoji: '📅', fr: 'Journée', pt: 'Por dia' },
                horaire: { emoji: '⏰', fr: 'Horaire', pt: 'Por hora' },
                tache: { emoji: '✅', fr: 'Tâche', pt: 'Por tarefa' },
              }
              const workMode = m.preferred_work_mode ? WORK_MODE_LABELS[m.preferred_work_mode] : null

              return (
                <div
                  key={m.id}
                  onClick={() => !isFull && onSelectMarche(m)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
                    borderBottom: '1px solid #F0F0EE',
                    cursor: isFull ? 'not-allowed' : 'pointer',
                    opacity: isFull ? 0.5 : 1,
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={e => { if (!isFull) (e.currentTarget as HTMLElement).style.background = '#FAFAF7' }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = '' }}
                >
                  {/* Type label (mono) */}
                  <div style={{ flexShrink: 0, width: 90, display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span className="v22-tag v22-tag-yellow">
                      {getCategoryEmoji(m.category)} {isPt
                        ? (CATEGORIES.find(c => c.id === m.category)?.label || m.category)
                        : (CATEGORIES.find(c => c.id === m.category)?.labelFr || m.category)}
                    </span>
                    {m.source_type === 'btp_sous_traitance' ? (
                      <span className="v22-tag" style={{ background: '#EEF2FF', color: '#4338CA', fontSize: 10 }} title={isPt ? 'Subempreitada publicada por uma empresa de construção' : 'Sous-traitance publiée par une société BTP'}>
                        🏗️ {isPt ? 'Subempreit.' : 'Sous-trait.'}
                      </span>
                    ) : (m.source_type && /^scan_/.test(m.source_type)) || m.source ? (
                      // Marché public scrapé (BOAMP/TED/mairie/achatpublic/DECP/BASE.gov)
                      // Avant fix 04/05/2026 : affichait à tort "🏠 Client" → confusion
                      // pour l'artisan qui pensait que c'était privé alors que public.
                      <span className="v22-tag" style={{ background: '#FEF3C7', color: '#92400E', fontSize: 10 }} title={isPt ? 'Concurso público (BASE.gov/TED/...)' : 'Marché public (BOAMP/TED/mairie/...)'}>
                        🏛️ {isPt ? 'Público' : 'Public'}
                      </span>
                    ) : (
                      <span className="v22-tag v22-tag-gray" style={{ fontSize: 10 }} title={isPt ? 'Concurso publicado por um cliente particular' : 'Appel d\'offres publié par un client particulier'}>
                        🏠 {isPt ? 'Cliente' : 'Client'}
                      </span>
                    )}
                  </div>

                  {/* Title + location */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.title}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--v22-text-muted)', display: 'flex', gap: 8, marginTop: 2, flexWrap: 'wrap', alignItems: 'center' }}>
                      {(m.location_city || m.city) && <span>📍 {m.location_city || m.city}{m.concelho && m.concelho !== m.location_city ? `, ${m.concelho}` : ''}</span>}
                      {(m.budget_min || m.budget_max) ? (
                        <span>💰 {m.budget_min ? formatPrice(m.budget_min, locale) : '—'} - {m.budget_max ? formatPrice(m.budget_max, locale) : '—'}</span>
                      ) : (
                        <span style={{ color: '#9ca3af' }}>{isPt ? '💰 Orçamento n.d.' : '💰 Budget N/A'}</span>
                      )}
                      {days !== null && (
                        <span style={{ color: days <= 3 ? 'var(--v22-red)' : undefined }}>
                          ⏰ {days > 0 ? (isPt ? `${days}d` : `${days}j`) : (isPt ? 'Expirado' : 'Expiré')}
                        </span>
                      )}
                      {urgencyTag(m.urgency, isPt)}
                      {isFull && <span className="v22-tag v22-tag-gray">{isPt ? 'Completo' : 'Complet'}</span>}
                      {workMode && (
                        <span className="v22-tag" style={{ background: '#EEF2FF', color: '#4338CA' }}>
                          {workMode.emoji} {isPt ? workMode.pt : workMode.fr}
                        </span>
                      )}
                    </div>

                    {/* Requirements badges */}
                    {(m.require_rc_pro || m.require_decennale || m.require_rge || m.require_qualibat) && (
                      <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                        {m.require_rc_pro && <span className="v22-tag" style={{ background: '#E8F0FE', color: '#1A56DB' }}>🛡️ RC Pro</span>}
                        {m.require_decennale && <span className="v22-tag" style={{ background: '#E8F0FE', color: '#1A56DB' }}>🏗️ {isPt ? 'Decenal' : 'Décennale'}</span>}
                        {m.require_rge && <span className="v22-tag v22-tag-green">🌿 RGE</span>}
                        {m.require_qualibat && <span className="v22-tag" style={{ background: '#F3E8FF', color: '#7C3AED' }}>🏅 QualiBAT</span>}
                      </div>
                    )}

                    {/* Progress bar */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <div className="v22-prog-bar" style={{ flex: 1 }}>
                        <div className="v22-prog-fill" style={{
                          width: `${Math.min(100, (currentCand / maxCand) * 100)}%`,
                          background: isFull ? 'var(--v22-text-muted)' : currentCand / maxCand > 0.7 ? 'var(--v22-amber)' : 'var(--v22-green)',
                        }} />
                      </div>
                      <span className="v22-mono" style={{ fontSize: 10, color: 'var(--v22-text-muted)' }}>
                        {currentCand}/{maxCand}
                      </span>
                    </div>

                    {/* Availability info */}
                    {m.artisan_dispo_info && (
                      <div style={{ marginTop: 4 }}>
                        <span className="v22-tag v22-tag-green">
                          &#x1F4C5; {m.artisan_dispo_info.available_now
                            ? (isPt ? 'Disponível imediatamente' : 'Disponible immédiatement')
                            : m.artisan_dispo_info.available_from
                              ? (isPt
                                ? `Disponível a partir de ${new Date(m.artisan_dispo_info.available_from).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })}`
                                : `Disponible à partir du ${new Date(m.artisan_dispo_info.available_from).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`)
                              : (isPt ? 'Disponibilidade a confirmar' : 'Disponibilité à confirmer')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Postuler button */}
                  <div style={{ flexShrink: 0 }}>
                    {m.url_source ? (
                      <a
                        href={m.url_source}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()}
                        style={{
                          padding: '6px 14px', borderRadius: 6, border: 'none',
                          background: 'var(--tv-primary-fill, #FFC107)', color: '#1a1a1a', fontSize: 11, fontWeight: 600,
                          textDecoration: 'none', whiteSpace: 'nowrap', display: 'inline-block',
                        }}
                      >
                        {isPt ? 'Ver ↗' : 'Postuler ↗'}
                      </a>
                    ) : (
                      <button
                        onClick={e => { e.stopPropagation(); onSelectMarche(m) }}
                        disabled={isFull}
                        style={{
                          padding: '6px 14px', borderRadius: 6, border: 'none',
                          background: isFull ? '#e5e7eb' : 'var(--tv-primary-fill, #FFC107)', color: '#1a1a1a',
                          fontSize: 11, fontWeight: 600, cursor: isFull ? 'not-allowed' : 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isPt ? 'Candidatar' : 'Postuler'}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
