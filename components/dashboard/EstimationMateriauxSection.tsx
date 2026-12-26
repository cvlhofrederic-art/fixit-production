'use client'

import { useState, useMemo, useEffect } from 'react'
import { useEstimationMateriaux, type ProfilChantier } from '@/hooks/dashboard/useEstimationMateriaux'
import {
  TRADE_LABEL_FR, TRADE_LABEL_PT, deriveCoherenceAlerts, firstDTU, fr, indicationEpaisseur, type MetiersDuCompte, type ProjectItem, type Trade,
} from '@/lib/btp/estimation-materiaux'
import type { Recipe, EstimationResult, Geometry, MaterialNeed } from '@/lib/estimation-materiaux'
import type { Country } from '@/lib/config/companyTypes'
import './estimation-materiaux.css'

type Mode = 'form' | 'ia'

interface Props {
  artisan?: ({ id?: string } & MetiersDuCompte) | null
  /**
   * Si true, affiche le sélecteur de corps de métier dans le mode IA.
   * Réservé au super-admin — les entreprises standards sont calibrées sur
   * leur(s) corps de métier attribué(s) côté profile (cf. props `allowedTrades`).
   */
  isAdminOverride?: boolean
  /**
   * Corps de métier autorisés pour cette entreprise. Si non renseigné ou vide :
   * tout le catalogue est accessible (défaut super-admin / test).
   * Si renseigné : l'IA est cantonnée à ces trades (anti-abus).
   */
  allowedTrades?: Trade[]
  /** Pays de la fiche d'une société BTP : recettes et normes. Absent pour l'artisan, qui suit la langue. */
  pays?: Country
}

// Exemples à taper : les recettes d'un pays sont écrites dans sa langue, quelle que soit celle de l'écran.
const EXEMPLES_RECHERCHE: Record<Country, string> = {
  FR: 'dalle béton, cloison, carrelage…',
  PT: 'laje, parede, azulejo…',
}

const TRADE_ICON: Record<Trade, string> = {
  maconnerie: '🏗️',
  placo: '🔨',
  peinture: '🎨',
  carrelage: '🟦',
  charpente: '🪵',
  couverture: '🏠',
  zinguerie: '💧',
  etancheite: '🧴',
  isolation: '🧶',
  facade: '🧱',
  menuiserie_ext: '🪟',
  menuiserie_int: '🚪',
  revetement_sol: '◻️',
  revetement_mural: '🎨',
  plomberie: '🚰',
  chauffage: '🔥',
  ventilation: '💨',
  climatisation: '❄️',
  electricite: '⚡',
  electricite_cfa: '📡',
  vrd: '🚧',
  assainissement: '🚽',
  cloture: '🔐',
  terrasse_ext: '🌳',
  jardin: '🌿',
  piscine: '🏊',
  menuiserie: '🪚',
  metallerie: '⚙️',
  revetements_sols: '🟫',
}

function formatQty(q: number, unit: string): string {
  if (unit === 'kg' && q >= 1000) return `${fr(q, 0)} kg`
  if (unit === 'm3' && q < 10) return fr(q, 2).replace('.', ',')
  if (q >= 100) return fr(q, 0)
  if (q >= 10) return fr(q, 1)
  return fr(q, 2)
}

/* ═══════════════════════════════════════════════════════════
   Panneau de paramétrage (ouvrage sélectionné)
   ═══════════════════════════════════════════════════════════ */
interface ParamPanelProps {
  recipe: Recipe
  editing: ProjectItem | null
  isPt: boolean
  onCancel: () => void
  onSave: (geo: Geometry, label?: string) => void
}

function ParamPanel({ recipe, editing, isPt, onCancel, onSave }: ParamPanelProps) {
  const mode = recipe.geometryMode
  const needsThickness = recipe.materials.some(m => m.geometryMultiplier === 'thickness')
  const needsHeight = recipe.materials.some(m => m.geometryMultiplier === 'height')
  const needsCoats = recipe.materials.some(m => m.geometryMultiplier === 'coats')

  // Dimensions stockées en tant que strings côté UI (saisie libre),
  // converties en nombres au moment de la sauvegarde.
  const [length, setLength] = useState('')
  const [width, setWidth] = useState('')
  const [height, setHeight] = useState('')
  const [thicknessCm, setThicknessCm] = useState('') // CM en UI, M dans geometry
  const [area, setArea] = useState('')
  const [volume, setVolume] = useState('')
  const [perimeter, setPerimeter] = useState('')
  const [openings, setOpenings] = useState('')
  const [count, setCount] = useState('')
  const [coats, setCoats] = useState('')
  const [label, setLabel] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Pré-remplit depuis un item en édition
  useEffect(() => {
    if (!editing) {
      setLength(''); setWidth(''); setHeight(''); setThicknessCm('')
      setArea(''); setVolume(''); setPerimeter(''); setOpenings('')
      setCount(''); setCoats(''); setLabel(''); setError(null)
      return
    }
    const g = editing.geometry
    setLength(g.length !== undefined ? String(g.length) : '')
    setWidth(g.width !== undefined ? String(g.width) : '')
    setHeight(g.height !== undefined ? String(g.height) : '')
    setThicknessCm(g.thickness !== undefined ? String(Math.round(g.thickness * 100)) : '')
    setArea(g.area !== undefined ? String(g.area) : '')
    setVolume(g.volume !== undefined ? String(g.volume) : '')
    setPerimeter(g.perimeter !== undefined ? String(g.perimeter) : '')
    setOpenings(g.openings !== undefined ? String(g.openings) : '')
    setCount(g.count !== undefined ? String(g.count) : '')
    setCoats(g.coats !== undefined ? String(g.coats) : '')
    setLabel(editing.label || '')
    setError(null)
  }, [editing])

  const num = (s: string) => (s === '' ? undefined : Number(s))

  // Récap live selon le mode : liste de paires [label, valeur]
  const summary = useMemo((): Array<[string, string]> | null => {
    if (mode === 'volume') {
      const L = parseFloat(length) || 0
      const l = parseFloat(width) || 0
      const e = (parseFloat(thicknessCm) || 0) / 100
      const S = L * l
      const V = S * e
      if (S <= 0) return null
      return [
        [isPt ? 'Superfície' : 'Surface', `${fr(S, 2)} m²`],
        ['Volume', `${fr(V, 2)} m³`],
      ]
    }
    if (mode === 'area') {
      const a = parseFloat(area) || (parseFloat(length) * parseFloat(width)) || 0
      if (a <= 0) return null
      return [[isPt ? 'Superfície' : 'Surface', `${fr(a, 2)} m²`]]
    }
    if (mode === 'area_minus_openings') {
      const L = parseFloat(length) || 0
      const h = parseFloat(height) || 0
      const o = parseFloat(openings) || 0
      const gross = L * h
      if (gross <= 0) return null
      const net = Math.max(0, gross - o)
      return [
        [isPt ? 'Bruta' : 'Brute', `${fr(gross, 2)} m²`],
        [isPt ? 'Líquida' : 'Nette', `${fr(net, 2)} m²`],
      ]
    }
    if (mode === 'length') {
      const L = parseFloat(length) || parseFloat(perimeter) || 0
      if (L <= 0) return null
      return [[isPt ? 'Comprimento' : 'Longueur', `${fr(L, 2)} m`]]
    }
    if (mode === 'count') {
      const c = parseInt(count) || 0
      if (c <= 0) return null
      return [[isPt ? 'Quantidade' : 'Quantité', `${c} u`]]
    }
    return null
  }, [mode, length, width, thicknessCm, area, height, openings, perimeter, count, isPt])

  const submit = () => {
    const geo: Geometry = {}
    const errors: string[] = []

    if (mode === 'volume') {
      const L = num(length), W = num(width)
      const ecm = num(thicknessCm), A = num(area), V = num(volume)
      if (V !== undefined) geo.volume = V
      if (L !== undefined) geo.length = L
      if (W !== undefined) geo.width = W
      if (A !== undefined) geo.area = A
      if (ecm !== undefined) geo.thickness = ecm / 100
      if (geo.volume === undefined && !(geo.length && geo.width && geo.thickness) && !(geo.area && geo.thickness)) {
        errors.push(isPt ? 'Indique comprimento+largura+espessura ou superfície+espessura ou volume.' : 'Indique longueur+largeur+épaisseur, surface+épaisseur, ou volume.')
      }
    } else if (mode === 'area') {
      const A = num(area), L = num(length), W = num(width)
      if (A !== undefined) geo.area = A
      else if (L && W) { geo.length = L; geo.width = W }
      else errors.push(isPt ? 'Indique a superfície.' : 'Indique la surface.')
    } else if (mode === 'area_minus_openings') {
      const L = num(length), H = num(height), A = num(area), O = num(openings)
      if (A !== undefined) geo.area = A
      else if (L && H) { geo.length = L; geo.height = H }
      else errors.push(isPt ? 'Indique comprimento×altura ou superfície.' : 'Indique longueur×hauteur ou surface.')
      if (O !== undefined) geo.openings = O
    } else if (mode === 'length') {
      const L = num(length), P = num(perimeter)
      if (L !== undefined) geo.length = L
      else if (P !== undefined) geo.perimeter = P
      else errors.push(isPt ? 'Indique o comprimento.' : 'Indique la longueur.')
    } else if (mode === 'count') {
      const c = num(count)
      if (c !== undefined) geo.count = c
      else errors.push(isPt ? 'Indique a quantidade.' : 'Indique la quantité.')
    }

    if (needsThickness && mode !== 'volume' && geo.thickness === undefined) {
      const ecm = num(thicknessCm)
      if (ecm !== undefined) geo.thickness = ecm / 100
    }
    if (needsHeight && geo.height === undefined) {
      const H = num(height)
      if (H !== undefined) geo.height = H
    }
    if (needsCoats) {
      const c = num(coats)
      if (c !== undefined) geo.coats = c
    }

    if (errors.length) { setError(errors.join(' ')); return }
    onSave(geo, label.trim() || undefined)
  }

  const thicknessHint = indicationEpaisseur(recipe, isPt)

  return (
    <div className="param-panel show">
      <div className="param-header">
        <div className="param-title-wrap">
          <div className="param-title">{TRADE_ICON[recipe.trade]} {recipe.name}</div>
          {recipe.description && <div className="param-desc">{recipe.description}</div>}
        </div>
        <button type="button" className="param-close" onClick={onCancel} aria-label={isPt ? 'Fechar' : 'Fermer'}>×</button>
      </div>

      <div className="param-label-field">
        <label>{isPt ? 'Etiqueta (opcional)' : 'Libellé (optionnel)'}</label>
        <input
          type="text"
          placeholder={isPt ? 'Ex.: Laje de fundação, Ampliação…' : 'Ex : Dalle garage, Fondation extension…'}
          value={label}
          onChange={e => setLabel(e.target.value)}
        />
      </div>

      <div className="param-grid">
        {(mode === 'volume' || mode === 'area_minus_openings' || mode === 'length') && (
          <div className="param-field">
            <label>{isPt ? 'Comprimento' : 'Longueur'}</label>
            <div className="param-input-wrap">
              <input type="number" step="0.1" value={length} onChange={e => setLength(e.target.value)} />
              <span className="param-unit">m</span>
            </div>
          </div>
        )}
        {mode === 'volume' && (
          <div className="param-field">
            <label>{isPt ? 'Largura' : 'Largeur'}</label>
            <div className="param-input-wrap">
              <input type="number" step="0.1" value={width} onChange={e => setWidth(e.target.value)} />
              <span className="param-unit">m</span>
            </div>
          </div>
        )}
        {(mode === 'area_minus_openings' || needsHeight) && (
          <div className="param-field">
            <label>{isPt ? 'Altura' : 'Hauteur'}</label>
            <div className="param-input-wrap">
              <input type="number" step="0.1" value={height} onChange={e => setHeight(e.target.value)} />
              <span className="param-unit">m</span>
            </div>
          </div>
        )}
        {(mode === 'volume' || needsThickness) && (
          <div className="param-field">
            <label>{isPt ? 'Espessura' : 'Épaisseur'}</label>
            <div className="param-input-wrap">
              <input type="number" step="1" value={thicknessCm} onChange={e => setThicknessCm(e.target.value)} />
              <span className="param-unit">cm</span>
            </div>
            {thicknessHint && <div className="hint">{thicknessHint}</div>}
          </div>
        )}
        {mode === 'area' && (
          <div className="param-field">
            <label>{isPt ? 'Superfície' : 'Surface'}</label>
            <div className="param-input-wrap">
              <input type="number" step="0.1" value={area} onChange={e => setArea(e.target.value)} />
              <span className="param-unit">m²</span>
            </div>
          </div>
        )}
        {mode === 'area_minus_openings' && (
          <div className="param-field">
            <label>{isPt ? 'Aberturas' : 'Ouvertures'}</label>
            <div className="param-input-wrap">
              <input type="number" step="0.1" value={openings} onChange={e => setOpenings(e.target.value)} />
              <span className="param-unit">m²</span>
            </div>
          </div>
        )}
        {mode === 'count' && (
          <div className="param-field">
            <label>{isPt ? 'Quantidade' : 'Nombre'}</label>
            <div className="param-input-wrap">
              <input type="number" step="1" value={count} onChange={e => setCount(e.target.value)} />
              <span className="param-unit">u</span>
            </div>
          </div>
        )}
        {needsCoats && (
          <div className="param-field">
            <label>{isPt ? 'Demãos' : 'Couches'}</label>
            <div className="param-input-wrap">
              <input type="number" step="1" value={coats} onChange={e => setCoats(e.target.value)} />
              <span className="param-unit">u</span>
            </div>
          </div>
        )}
      </div>

      {summary && (
        <div className="param-summary">
          <span>📐</span>
          <div>
            {summary.map(([label, value], i) => (
              <span key={label}>
                {i > 0 && ' · '}
                {label}{isPt ? ':' : ' :'} <strong>{value}</strong>
              </span>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="param-summary" style={{ borderColor: 'var(--tv-warn-bg, #FFB74D)', background: 'var(--tv-warn-bg, #FFF3E0)', color: 'var(--tv-warn-ink, #E65100)' }}>
          <span>⚠️</span>
          <div>{error}</div>
        </div>
      )}

      <div className="param-actions">
        <button type="button" className="btn-cancel" onClick={onCancel}>
          {isPt ? 'Cancelar' : 'Annuler'}
        </button>
        <button type="button" className="btn-add" onClick={submit}>
          {editing
            ? (isPt ? 'Guardar alterações' : 'Enregistrer les modifications')
            : `+ ${isPt ? 'Adicionar à obra' : 'Ajouter au chantier'}`}
        </button>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   Ligne de matériau (résultat, avec détail dépliable)
   ═══════════════════════════════════════════════════════════ */
function MatLine({ need, isPt, pays }: { need: MaterialNeed; isPt: boolean; pays: Country }) {
  const [open, setOpen] = useState(false)
  const dtu = firstDTU(need.references, pays)
  const packagingLabel = need.packagingRecommendation
    ? `${need.packagingRecommendation.unitsToOrder} ${need.packagingRecommendation.packagingLabel}`
    : null

  return (
    <div>
      <div className={`mat-line ${need.optional ? 'optional' : ''}`}>
        <div className="mat-line-left">
          <div className="mat-line-name">
            {need.name}
            {need.optional && (
              <span className="opt-badge" title={isPt ? 'Opcional' : 'Optionnel'}>
                {isPt ? 'OPÇÃO' : 'OPTION'}
              </span>
            )}
          </div>
          <div className="mat-line-ref">
            <span className="dtu-tag">{dtu}</span>
            +{fr(need.wasteBreakdown.totalPercent, 1)}% {isPt ? 'perdas' : 'pertes'}
          </div>
          {need.optional && need.condition && (
            <span className="opt-condition">💡 {need.condition}</span>
          )}
        </div>
        <div className="mat-line-right">
          <div className="mat-line-qty">{formatQty(need.quantityWithWaste, need.unit)} {need.unit}</div>
          {packagingLabel && <div className="mat-line-pack">{packagingLabel}</div>}
        </div>
        <button
          type="button"
          className={`mat-line-toggle ${open ? 'open' : ''}`}
          onClick={() => setOpen(o => !o)}
          aria-label={isPt ? 'Detalhe' : 'Détail'}
        >⌄</button>
      </div>
      <div className={`mat-detail ${open ? 'show' : ''}`}>
        <div className="detail-row">
          <span className="detail-label">{isPt ? 'Teórico' : 'Théorique'}</span>{' '}
          {formatQty(need.theoreticalQuantity, need.unit)} {need.unit} ({isPt ? 'sem perdas' : 'sans pertes'})
        </div>
        <div className="detail-row">
          <span className="detail-label">{isPt ? 'Perdas' : 'Pertes'}</span>{' '}
          +{fr(need.wasteBreakdown.baseWastePercent, 1)}%{isPt ? ' · ' : ' — '}{need.wasteBreakdown.baseWasteReason}
          {need.wasteBreakdown.profileBonusPercent > 0 && (
            <> · {need.wasteBreakdown.profileBonusReason}</>
          )}
        </div>
        <div className="detail-row">
          <span className="detail-label">{isPt ? 'Referências' : 'Références'}</span>{' '}
          {need.references.join(' · ')}
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   Panneau de résultats groupés par phase
   ═══════════════════════════════════════════════════════════ */
const PHASE_META_FR: Record<string, { icon: string; label: string }> = {
  preparation: { icon: '🧱', label: 'Préparation (amont)' },
  principal: { icon: '📦', label: 'Ouvrage principal' },
  accessoires: { icon: '⚙️', label: 'Accessoires d\'exécution' },
  finitions: { icon: '✨', label: 'Finitions' },
  options: { icon: '➕', label: 'Options conditionnelles' },
}
const PHASE_META_PT: Record<string, { icon: string; label: string }> = {
  preparation: { icon: '🧱', label: 'Preparação (a montante)' },
  principal: { icon: '📦', label: 'Trabalho principal' },
  accessoires: { icon: '⚙️', label: 'Acessórios de execução' },
  finitions: { icon: '✨', label: 'Acabamentos' },
  options: { icon: '➕', label: 'Opções condicionais' },
}

interface ResultsPanelProps {
  result: EstimationResult
  isPt: boolean
  pays: Country
  copied: boolean
  onCopy: () => void
  onSoon: () => void
  onOrder: () => void
}

function ResultsPanel({ result, isPt, pays, copied, onCopy, onSoon, onOrder }: ResultsPanelProps) {
  const coherenceAlerts = useMemo(() => deriveCoherenceAlerts(result, isPt), [result, isPt])
  const itemWarnings = useMemo(
    () => result.items.flatMap(it => it.warnings.map(w => `${it.label || it.recipeName}${isPt ? ': ' : ' — '}${w}`)),
    [result.items, isPt]
  )

  // Regroupe aggregated en 5 buckets : preparation / principal / accessoires / finitions / options
  const groups = useMemo(() => {
    const g = {
      preparation: [] as typeof result.aggregated,
      principal: [] as typeof result.aggregated,
      accessoires: [] as typeof result.aggregated,
      finitions: [] as typeof result.aggregated,
      options: [] as typeof result.aggregated,
    }
    for (const m of result.aggregated) {
      if (m.optional) g.options.push(m)
      else g[m.phase].push(m)
    }
    return g
  }, [result.aggregated])

  const meta = isPt ? PHASE_META_PT : PHASE_META_FR

  const renderSection = (key: keyof typeof groups) => {
    const arr = groups[key]
    if (arr.length === 0) return null
    return (
      <div key={key} className="phase-section">
        <div className={`phase-header phase-${key}`}>
          <span className="phase-icon">{meta[key].icon}</span>
          <span>{meta[key].label}</span>
          <span className="phase-count">{arr.length}</span>
        </div>
        <div className="mat-list">
          {arr.map(m => (
            <MatLine
              key={`${m.id}-${m.unit}-${m.phase}-${m.optional ? 'opt' : 'req'}`}
              need={m}
              isPt={isPt}
              pays={pays}
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="results-section show">
      <div className="v5-card">
        <div className="result-headline">
          <h2><span className="emoji-retro emoji-titre">📦</span> {isPt ? 'Materiais necessários' : 'Matériaux nécessaires'}</h2>
          <div className="res-label">
            {result.aggregated.length} {isPt ? (result.aggregated.length === 1 ? 'material calculado para' : 'materiais calculados para') : 'matériaux calculés pour'}{' '}
            {result.items.length} {isPt ? (result.items.length === 1 ? 'trabalho' : 'trabalhos') : 'ouvrages'}
            {groups.options.length > 0 && (
              <> · <strong>{groups.options.length} {isPt ? 'opção(ões)' : 'option(s)'}</strong></>
            )}
          </div>
        </div>

        {renderSection('preparation')}
        {renderSection('principal')}
        {renderSection('accessoires')}
        {renderSection('finitions')}
        {renderSection('options')}

        {(coherenceAlerts.length > 0 || itemWarnings.length > 0 || result.warnings.length > 0) && (
          <div className="coherence-box">
            <h3>⚠️ {isPt ? 'Coerência do orçamento' : 'Cohérence du devis'}</h3>
            {coherenceAlerts.length > 0 && (
              <>
                <div className="coherence-subtitle">
                  {isPt ? 'Trabalhos complementares em falta' : 'Ouvrages complémentaires manquants'}
                </div>
                <ul>
                  {coherenceAlerts.map((a, i) => <li key={`c-${i}`}>{a}</li>)}
                </ul>
              </>
            )}
            {itemWarnings.length > 0 && (
              <>
                <div className="coherence-subtitle">
                  {isPt ? 'Avisos de cálculo' : 'Avertissements de calcul'}
                </div>
                <ul>
                  {itemWarnings.map((w, i) => <li key={`w-${i}`}>{w}</li>)}
                </ul>
              </>
            )}
            {result.warnings.length > 0 && (
              <>
                <div className="coherence-subtitle">
                  {isPt ? 'Avisos gerais' : 'Avertissements globaux'}
                </div>
                <ul>
                  {result.warnings.map((w, i) => <li key={`g-${i}`}>{w}</li>)}
                </ul>
              </>
            )}
          </div>
        )}

        {result.hypothesesACommuniquer && result.hypothesesACommuniquer.length > 0 && (
          <div className="hypotheses-box">
            <h3>💡 {isPt ? 'Hipóteses do estimador' : 'Hypothèses de l\'estimateur'}</h3>
            <ul>
              {result.hypothesesACommuniquer.map((h, i) => <li key={i}>{h}</li>)}
            </ul>
          </div>
        )}

        <div className="final-actions">
          <button type="button" className="v5-btn" onClick={onCopy}>
            📋 {copied ? (isPt ? '✓ Copiado!' : '✓ Copié !') : (isPt ? 'Copiar a lista' : 'Copier la liste')}
          </button>
          <button type="button" className="v5-btn" onClick={onSoon}>📄 {isPt ? 'Exportar PDF' : 'Export PDF'}</button>
          <button type="button" className="v5-btn" onClick={onSoon}>📧 {isPt ? 'Enviar' : 'Envoyer'}</button>
          <button type="button" className="v5-btn v5-btn-p btn-spacer" onClick={onOrder}>🛒 {isPt ? 'Encomendar' : 'Commander'}</button>
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
   SECTION PRINCIPALE
   ═══════════════════════════════════════════════════════════ */
export default function EstimationMateriauxSection({
  artisan,
  isAdminOverride = false,
  allowedTrades,
  pays,
}: Props) {
  const estimation = useEstimationMateriaux({ artisan, isAdminOverride, allowedTrades, pays })
  const {
    isPt, country, projectName, setProjectName, items, query, setQuery, selectedRecipe, editingItem, closeParam, saveItem, removeItem,
    availableTrades, selectedTrades, toggleTrade, clearTrades, profil, changerProfil, computing, compute, result, echec,
    iaText, setIaText, iaAssumptions, iaQuestions, iaAnalyzing, analyzeWithIA,
  } = estimation
  const [mode, setMode] = useState<Mode>('form')
  const [copied, setCopied] = useState(false)
  const searchResults = query.trim() ? estimation.recettesTrouvees.slice(0, 8) : []
  const openParam = (recipeId: string, editing: ProjectItem | null = null) => {
    estimation.openParam(recipeId, editing)
    setQuery('')
  }
  const editItem = (it: ProjectItem) => openParam(it.recipeId, it)

  const copyList = async () => {
    if (!result) return
    try {
      await navigator.clipboard.writeText(result.humanSummary.join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* noop */ }
  }

  const soonAlert = () => {
    alert(isPt ? 'Em breve' : 'Bientôt disponible')
  }

  const goToMateriaux = () => {
    alert(isPt ? 'Em breve: redirecionamento para Materiais e aprovisionamento' : 'Bientôt — redirection vers Matériaux & Appro')
  }

  // Sélecteur de corps de métier — partagé entre les modes Formulaire et IA.
  // Calibré sur availableTrades (admin → tous, sinon → categories/NAF de l'artisan).
  // Pour SUD TRAVAUX (rénovation TCE) : 29 chips. Pour un plombier : 2 chips.
  const tradeSelector = availableTrades.length > 0 ? (
    <div className="ia-trade-selector">
      <div className="ia-trade-label">
        🛠️ {isPt ? 'Filtrar por especialidade' : 'Filtrer par corps d\'état'}
        <span className="ia-trade-hint">
          {selectedTrades.length === 0
            ? (isPt ? `Todas (${availableTrades.length})` : `Tous (${availableTrades.length})`)
            : `${selectedTrades.length} / ${availableTrades.length}`}
        </span>
      </div>
      <div className="ia-trade-chips">
        {availableTrades.map(t => {
          const active = selectedTrades.includes(t)
          const label = isPt ? TRADE_LABEL_PT[t] : TRADE_LABEL_FR[t]
          return (
            <button
              key={t}
              type="button"
              className={`ia-trade-chip ${active ? 'active' : ''}`}
              onClick={() => toggleTrade(t)}
            >
              {TRADE_ICON[t]} {label}
            </button>
          )
        })}
        {selectedTrades.length > 0 && (
          <button
            type="button"
            className="ia-trade-chip ia-trade-clear"
            onClick={clearTrades}
          >
            ✕ {isPt ? 'Limpar' : 'Tout effacer'}
          </button>
        )}
      </div>
    </div>
  ) : null

  return (
    <div className="v5-fade">
      <div className="estim-wrap">
        {/* Titre */}
        <div className="v5-pg-t">
          <h1>{isPt ? 'Estimativa de materiais' : 'Estimation matériaux'}</h1>
          <p>{`${isPt ? 'Quantitativos detalhados com referências' : 'Quantitatifs détaillés avec références'} ${country === 'PT' ? 'NP/LNEC' : 'DTU'}`}</p>
        </div>

        {/* Barre projet */}
        <div className="project-bar">
          <span className="proj-icon">📐</span>
          <input
            type="text"
            placeholder={isPt ? 'Nomear o projeto…' : 'Nommer le projet…'}
            value={projectName}
            onChange={e => setProjectName(e.target.value)}
          />
          <span className="proj-meta">{isPt ? 'Rascunho' : 'Brouillon'}</span>
          <button type="button" className="v5-btn" onClick={soonAlert}>{isPt ? 'Carregar' : 'Charger'}</button>
          <button type="button" className="v5-btn v5-btn-p" onClick={soonAlert}>{isPt ? 'Guardar' : 'Enregistrer'}</button>
        </div>

        {/* Toggle mode */}
        <div className="mode-toggle">
          <button type="button" className={mode === 'form' ? 'active' : ''} onClick={() => setMode('form')}>
            {isPt ? 'Formulário' : 'Formulaire'}
          </button>
          <button type="button" className={mode === 'ia' ? 'active' : ''} onClick={() => setMode('ia')}>
            {isPt ? 'Descrição livre' : 'Description libre'}
          </button>
        </div>

        {/* MODE FORMULAIRE */}
        {mode === 'form' && (
          <>
            <div className="v5-card">
              <div className="v5-st">{isPt ? 'Trabalhos da obra' : 'Ouvrages du chantier'}</div>

              {tradeSelector}

              {/* Recherche */}
              <div className="search-wrap">
                <span className="search-icon">🔍</span>
                <input
                  type="text"
                  placeholder={`${isPt ? 'Pesquisar um trabalho' : 'Rechercher un ouvrage'} (${EXEMPLES_RECHERCHE[country]})`}
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />
              </div>

              {/* Dropdown résultats */}
              <div className={`search-results ${searchResults.length > 0 ? 'show' : ''}`}>
                {searchResults.map(r => (
                  <div
                    key={r.id}
                    className="search-result"
                    onClick={() => openParam(r.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => { if (e.key === 'Enter') openParam(r.id) }}
                  >
                    <span className="sr-icon">{TRADE_ICON[r.trade]}</span>
                    <div className="sr-body">
                      <div className="sr-name">{r.name}</div>
                      <div className="sr-trade">
                        {isPt ? TRADE_LABEL_PT[r.trade] : TRADE_LABEL_FR[r.trade]}
                        {r.description ? `${isPt ? ' · ' : ' — '}${r.description.slice(0, 60)}${r.description.length > 60 ? '…' : ''}` : ''}
                      </div>
                    </div>
                    <span className="sr-dtu">{r.dtuReferences[0]?.code || '—'}</span>
                  </div>
                ))}
              </div>

              {/* Panneau paramétrage */}
              {selectedRecipe && (
                <ParamPanel
                  recipe={selectedRecipe}
                  editing={editingItem}
                  isPt={isPt}
                  onCancel={closeParam}
                  onSave={saveItem}
                />
              )}

              {/* Liste ouvrages */}
              <div className="items">
                {items.map(it => (
                  <div key={it.uid} className="item">
                    <span className="item-icon">{TRADE_ICON[it.recipeTrade]}</span>
                    <div className="item-text">
                      <div className="item-title">{it.label || it.recipeName}</div>
                      <div className="item-dims">{it.dimsLabel}</div>
                    </div>
                    <button type="button" className="item-edit" onClick={() => editItem(it)} title={isPt ? 'Editar' : 'Modifier'}>✎</button>
                    <button type="button" className="item-remove" onClick={() => removeItem(it.uid)} aria-label={isPt ? 'Remover' : 'Supprimer'}>×</button>
                  </div>
                ))}
              </div>

              {/* Réglages avancés */}
              <details className="advanced">
                <summary>{isPt ? 'Definições avançadas' : 'Réglages avancés'}</summary>
                <div className="advanced-content">
                  <div className="advanced-row">
                    <span>{isPt ? 'Dificuldade da obra' : 'Difficulté du chantier'}</span>
                    <select value={profil.difficulty} onChange={e => changerProfil({ difficulty: e.target.value as ProfilChantier['difficulty'] })}>
                      <option value="facile">{isPt ? 'Fácil' : 'Facile'}</option>
                      <option value="standard">{isPt ? 'Padrão' : 'Standard'}</option>
                      <option value="difficile">{isPt ? 'Difícil (+5%)' : 'Difficile (+5%)'}</option>
                    </select>
                  </div>
                  <div className="advanced-row">
                    <span>{isPt ? 'Tamanho' : 'Taille'}</span>
                    <select value={profil.size} onChange={e => changerProfil({ size: e.target.value as ProfilChantier['size'] })}>
                      <option value="petit">{isPt ? 'Pequena (+5%)' : 'Petit (+5%)'}</option>
                      <option value="moyen">{isPt ? 'Média' : 'Moyen'}</option>
                      <option value="grand">{isPt ? 'Grande' : 'Grand'}</option>
                    </select>
                  </div>
                  <div className="advanced-row">
                    <span>{isPt ? 'Equipa' : 'Équipe'}</span>
                    <select value={profil.workforceLevel} onChange={e => changerProfil({ workforceLevel: e.target.value as ProfilChantier['workforceLevel'] })}>
                      <option value="experimente">{isPt ? 'Experiente' : 'Expérimentée'}</option>
                      <option value="mixte">{isPt ? 'Mista' : 'Mixte'}</option>
                      <option value="apprenti">{isPt ? 'Aprendizes (+5%)' : 'Apprentis (+5%)'}</option>
                    </select>
                  </div>
                </div>
              </details>
            </div>

            <button
              type="button"
              className="btn-compute"
              onClick={() => { void compute() }}
              disabled={items.length === 0 || computing}
            >
              {computing
                ? (isPt ? 'A calcular…' : 'Calcul en cours…')
                : (isPt ? 'Calcular os materiais' : 'Calculer les matériaux')}
            </button>
          </>
        )}

        {/* MODE IA */}
        {mode === 'ia' && (
          <>
            <div className="v5-card">
              <div className="v5-st">{isPt ? 'Descreva a sua obra' : 'Décrivez votre chantier'}</div>

              {tradeSelector}

              <div className="ia-zone">
                <textarea
                  placeholder={isPt
                    ? 'Ex.: Preciso de fazer uma laje de betão de 8 m × 5 m com 12 cm para uma garagem, depois levantar uma parede em tijolo de 20 m com 2,5 m de altura e uma porta. Seguidamente, azulejo 45×45 em 40 m².'
                    : 'Ex : Je dois faire une dalle béton de 8m × 5m en 12 cm pour un garage, puis monter un mur en parpaing de 20m sur 2,5m de haut avec une porte. Ensuite carrelage 45×45 sur 40 m².'}
                  value={iaText}
                  onChange={e => setIaText(e.target.value)}
                />
              </div>

              {iaAssumptions.length > 0 && (
                <div className="ia-assumptions">
                  <strong>{isPt ? 'Hipóteses da IA' : 'Hypothèses de l\'IA'}</strong>
                  {iaAssumptions.map((a, i) => <div key={i}>• {a}</div>)}
                </div>
              )}
              {iaQuestions.length > 0 && (
                <div className="ia-questions">
                  <strong>❓ {isPt ? 'A IA tem perguntas' : 'L\'IA a des questions'}</strong>
                  {iaQuestions.map((q, i) => <div key={i}>• {q}</div>)}
                </div>
              )}

              {items.length > 0 && (
                <div className="items">
                  {items.map(it => (
                    <div key={it.uid} className="item">
                      <span className="item-icon">{TRADE_ICON[it.recipeTrade]}</span>
                      <div className="item-text">
                        <div className="item-title">{it.label || it.recipeName}</div>
                        <div className="item-dims">{it.dimsLabel}</div>
                      </div>
                      <button type="button" className="item-edit" onClick={() => editItem(it)} title={isPt ? 'Editar' : 'Modifier'}>✎</button>
                      <button type="button" className="item-remove" onClick={() => removeItem(it.uid)} aria-label={isPt ? 'Remover' : 'Supprimer'}>×</button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn-compute"
              onClick={() => { void analyzeWithIA() }}
              disabled={iaText.trim().length === 0 || iaAnalyzing}
            >
              {iaAnalyzing
                ? (isPt ? 'IA a analisar…' : 'IA en cours d\'analyse…')
                : (isPt ? 'Analisar e calcular' : 'Analyser et calculer')}
            </button>
          </>
        )}

        {echec && (
          <div className="ia-questions" style={{ marginTop: '.75rem', background: 'var(--tv-red-bg, #FFEBEE)', borderColor: '#E53935', color: 'var(--tv-red, #C62828)' }}>
            <strong>⚠️ {isPt ? 'Erro' : 'Erreur'}</strong>
            <div>{echec.message}</div>
          </div>
        )}

        {selectedRecipe && mode === 'ia' && (
          <ParamPanel
            recipe={selectedRecipe}
            editing={editingItem}
            isPt={isPt}
            onCancel={closeParam}
            onSave={saveItem}
          />
        )}

        {/* RÉSULTATS */}
        {result && (
          <ResultsPanel
            result={result}
            isPt={isPt}
            pays={country}
            copied={copied}
            onCopy={copyList}
            onSoon={soonAlert}
            onOrder={goToMateriaux}
          />
        )}
      </div>
    </div>
  )
}
