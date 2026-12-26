'use client'

import { useState } from 'react'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { HardHat, FileText, BarChart3, Check, Minus, Search, FileEdit, Handshake, Loader, Brain, Lightbulb, CheckSquare } from 'lucide-react'
import { useThemeVars } from '../useThemeVars'
import { useAnalyseDce } from '@/hooks/dashboard/useAnalyseDce'
import { useSousTraitance } from '@/hooks/dashboard/useSousTraitance'
import { libelleTypeProjet, TYPES_PROJET, type AnalyseDce } from '@/lib/btp/analyse-dce'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { paysOuLangue } from '@/lib/btp/pays-societe'
import { cahierDesCharges, caseDe, listeDeControle, structureDuMemoire } from '@/lib/btp/reponse-appel-offres'
import { tauxDuPays } from '@/lib/btp/sous-traitance'
import { ChantierSelect } from './ChantierSelect'

interface DCEResult {
  error?: string
  scoring?: { technique?: number | string; prix?: number | string; probabilite?: number | string }
  analyse_marche?: string | Record<string, unknown>
  exigences?: string | Record<string, unknown>
  strategie?: string | Record<string, unknown>
  memoire_technique?: string | Record<string, unknown>
  analyse_financiere?: string | Record<string, unknown>
  sous_traitance?: string | Record<string, unknown>
  checklist_depot?: string | Record<string, unknown>
}
// Le DC4 est un formulaire français : une société portugaise a une fiche de sous-traitance (lib/btp/sous-traitance.ts).
const LIBELLES_FICHE: Record<PaysObra, Record<'pt' | 'fr', { generees: string; nouvelle: string; courte: string }>> = {
  FR: {
    fr: { generees: 'DC4 générés', nouvelle: 'Nouveau DC4', courte: 'DC4' },
    pt: { generees: 'DC4 gerados', nouvelle: 'Novo subempreiteiro', courte: 'DC4' },
  },
  PT: {
    fr: { generees: 'Fiches générées', nouvelle: 'Nouveau sous-traitant', courte: 'Fiche' },
    pt: { generees: 'Fichas geradas', nouvelle: 'Novo subempreiteiro', courte: 'Ficha' },
  },
}

// userId : fiche société (clés du navigateur) ; authUserId : compte, clé de cache commune aux écrans BTP (donnees-btp-15).
// pays : celui de la fiche de la société (TVA, dossier et formulaires proposés) ; les mots suivent la langue de l'écran.
export function SousTraitanceDC4Section({ userId, authUserId, orgRole, pays }: { userId: string; authUserId?: string; orgRole?: string; pays?: PaysObra }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const isFR = locale !== 'pt'
  const isV5 = orgRole === 'pro_societe' || orgRole === 'artisan'
  const tv = useThemeVars(isV5)
  const dateLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'
  const paysSociete = paysOuLangue(pays, !isFR)
  const tauxTvaPossibles = tauxDuPays(paysSociete)
  const libellesFiche = LIBELLES_FICHE[paysSociete][isFR ? 'fr' : 'pt']

  const { contrats: soustraitants, saisie: form, setSaisie: setForm, ajouter, agreer, genererFiche } = useSousTraitance({ userId, authUserId, pays: paysSociete })
  // Le pays de l'analyse est aussi celui de la liste de vérification. « designation » : nom que la route ne lit pas, gardé tel quel ici.
  const { analyses, saisie: dceForm, setSaisie: setDceForm, enCours: dceLoading, lancer } = useAnalyseDce({ userId, authUserId, pays: paysSociete, champDuLot: 'designation' })

  // ── State ──
  const [tab, setTab] = useState<'sous_traitants' | 'analyse_dce' | 'memoire' | 'checklist'>('sous_traitants')
  const [showForm, setShowForm] = useState(false)
  const [selectedAnalysis, setSelectedAnalysis] = useState<AnalyseDce | null>(null)

  const addST = async () => {
    if (await ajouter()) setShowForm(false)
  }
  const lancerAnalyse = async () => {
    const analyse = await lancer()
    if (!analyse) return
    setSelectedAnalysis(analyse)
    setTab('analyse_dce')
  }
  const resultat: DCEResult | undefined = selectedAnalysis?.result

  // ── Checklist ──
  const checklist = listeDeControle(dceForm.country, paysSociete, !isFR)
  const [checkStates, setCheckStates] = useState<Record<string, boolean>>({})
  const toggleCheck = (key: string) => setCheckStates(prev => ({ ...prev, [key]: !prev[key] }))

  // ── Badge maps ──
  const stBadgeV5: Record<string, string> = { en_attente: 'v5-badge v5-badge-yellow', agréé: 'v5-badge v5-badge-green', refusé: 'v5-badge v5-badge-red' }
  const stBadgeV22: Record<string, string> = { en_attente: 'v22-tag v22-tag-amber', agréé: 'v22-tag v22-tag-green', refusé: 'v22-tag v22-tag-red' }
  const stBadge = isV5 ? stBadgeV5 : stBadgeV22

  return (
    <div>
      {/* Header */}
      <div className={isV5 ? 'v5-pg-t' : 'v22-page-header'}>
        {isV5 ? (
          <>
            <h1>{isFR ? 'Sous-traitance & Appels d\'offres' : 'Subempreitadas e concursos'}</h1>
            <p>{isFR ? 'Gérez vos sous-traitants, analysez les DCE et préparez vos réponses' : 'Gerir os subempreiteiros, analisar os processos de concurso e preparar as propostas'}</p>
          </>
        ) : (
          <div>
            <h1 className="v22-page-title">{isFR ? 'Sous-traitance & Appels d\'offres' : 'Subempreitadas e concursos'}</h1>
            <p className="v22-page-sub">{isFR ? 'Gérez vos sous-traitants, analysez les DCE et préparez vos réponses' : 'Gerir os subempreiteiros, analisar os processos de concurso e preparar as propostas'}</p>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className={isV5 ? 'v5-tabs' : undefined} style={isV5 ? undefined : { display: 'flex', gap: 4, marginBottom: 16, borderBottom: `1px solid ${tv.border}`, paddingBottom: 8 }}>
        <button onClick={() => setTab('sous_traitants')} className={isV5 ? `v5-tab-b${tab === 'sous_traitants' ? ' active' : ''}` : `v22-tab${tab === 'sous_traitants' ? ' active' : ''}`}>
          <HardHat size={12} /> {isFR ? 'Sous-traitants' : 'Subempreiteiros'} ({soustraitants.length})
        </button>
        <button onClick={() => setTab('analyse_dce')} className={isV5 ? `v5-tab-b${tab === 'analyse_dce' ? ' active' : ''}` : `v22-tab${tab === 'analyse_dce' ? ' active' : ''}`}>
          <Search size={12} /> {isFR ? 'Analyse DCE / IA' : 'Análise do processo de concurso / IA'}
        </button>
        <button onClick={() => setTab('memoire')} className={isV5 ? `v5-tab-b${tab === 'memoire' ? ' active' : ''}` : `v22-tab${tab === 'memoire' ? ' active' : ''}`}>
          <FileEdit size={12} /> {isFR ? 'Mémoire technique' : 'Memória descritiva'}
        </button>
        <button onClick={() => setTab('checklist')} className={isV5 ? `v5-tab-b${tab === 'checklist' ? ' active' : ''}` : `v22-tab${tab === 'checklist' ? ' active' : ''}`}>
          <CheckSquare size={12} /> {isFR ? 'Checklist dépôt' : 'Lista de verificação'}
        </button>
      </div>

      {/* ═══ TAB 1: SOUS-TRAITANTS ═══ */}
      {tab === 'sous_traitants' && (
        <div>
          {/* KPIs */}
          {isV5 ? (
            <div className="v5-kpi-g">
              {[
                { label: isFR ? 'En attente' : 'Pendentes', val: soustraitants.filter(s => s.statut === 'en_attente').length, hl: false },
                { label: isFR ? 'Agréés' : 'Aprovados', val: soustraitants.filter(s => s.statut === 'agréé').length, hl: false },
                { label: libellesFiche.generees, val: soustraitants.filter(s => s.dc4Genere).length, hl: false },
                { label: isFR ? 'Montant total' : 'Montante total', val: `${soustraitants.filter(s => s.statut !== 'refusé').reduce((s, st) => s + st.montantMarche, 0).toLocaleString(dateLocale)} €`, hl: true },
              ].map((k, i) => (
                <div key={i} className={`v5-kpi${k.hl ? ' hl' : ''}`}>
                  <div className="v5-kpi-l">{k.label}</div>
                  <div className="v5-kpi-v">{k.val}</div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
              {[
                { label: isFR ? 'En attente' : 'Pendentes', val: soustraitants.filter(s => s.statut === 'en_attente').length },
                { label: isFR ? 'Agréés' : 'Aprovados', val: soustraitants.filter(s => s.statut === 'agréé').length },
                { label: libellesFiche.generees, val: soustraitants.filter(s => s.dc4Genere).length },
                { label: isFR ? 'Montant total' : 'Montante total', val: `${soustraitants.filter(s => s.statut !== 'refusé').reduce((s, st) => s + st.montantMarche, 0).toLocaleString(dateLocale)} €` },
              ].map((k, i) => (
                <div key={i} className="v22-card" style={{ padding: 12, textAlign: 'center' }}>
                  <div style={{ fontSize: 11, color: tv.textMid, marginBottom: 4 }}>{k.label}</div>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>{k.val}</div>
                </div>
              ))}
            </div>
          )}

          {/* Add button */}
          <div style={{ marginBottom: '.75rem' }}>
            <button className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-action'} onClick={() => setShowForm(!showForm)}>
              {showForm ? (isFR ? '✕ Fermer' : '✕ Fechar') : `+ ${libellesFiche.nouvelle}`}
            </button>
          </div>

          {/* Form */}
          {showForm && (
            <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ marginBottom: '1.25rem' }}>
              <div className={isV5 ? 'v5-fr' : undefined} style={isV5 ? undefined : { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                {[
                  [isFR ? 'Entreprise' : 'Empresa', 'entreprise', 'text'],
                  [isFR || paysSociete === 'FR' ? 'SIRET / NIF' : 'NIF / NIPC', 'siret', 'text'],
                  [isFR ? 'Responsable' : 'Responsável', 'responsable', 'text'],
                  [isFR ? 'Email' : 'E-mail', 'email', 'email'],
                  [isFR ? 'Téléphone' : 'Telefone', 'telephone', 'tel'],
                  [isFR ? 'Adresse' : 'Morada', 'adresse', 'text'],
                  [isFR ? 'Lot' : 'Lote', 'lot', 'text'],
                ].map(([label, key, type]) => (
                  <div key={key as string} className={isV5 ? 'v5-fg' : undefined}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{label}</label>
                    <input type={type as string} className={isV5 ? 'v5-fi' : 'v22-form-input'} value={(form as any)[key as string]} onChange={e => setForm({...form, [key as string]: e.target.value})} />
                  </div>
                ))}
                <div className={isV5 ? 'v5-fg' : undefined}>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isFR ? 'Chantier' : 'Obra'}</label>
                  <ChantierSelect
                    userId={userId}
                    authUserId={authUserId}
                    orgRole={orgRole}
                    value={form.chantier_id}
                    onChange={(id, titre) => setForm({ ...form, chantier_id: id, chantier: titre })}
                  />
                </div>
                <div className={isV5 ? 'v5-fg' : undefined}>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isFR ? 'Montant HT (€)' : 'Montante s/ IVA (€)'}</label>
                  <input type="number" className={isV5 ? 'v5-fi' : 'v22-form-input'} value={form.montantMarche} onChange={e => setForm({...form, montantMarche: Number(e.target.value)})} />
                </div>
                <div className={isV5 ? 'v5-fg' : undefined}>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isFR ? 'TVA' : 'IVA'}</label>
                  <select className={isV5 ? 'v5-filter-sel' : 'v22-form-input'} style={{ width: '100%' }} value={form.tauxTVA} onChange={e => setForm({...form, tauxTVA: Number(e.target.value)})}>
                    {tauxTvaPossibles.map(tv => <option key={tv} value={tv}>{tv}%</option>)}
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: '.75rem' }}>
                <button className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn'} onClick={addST} disabled={!form.entreprise}>{isFR ? 'Ajouter' : 'Adicionar'}</button>
                <button className={isV5 ? 'v5-btn' : 'v22-btn'} style={isV5 ? undefined : { background: 'none', border: `1px solid ${tv.border}` }} onClick={() => setShowForm(false)}>{isFR ? 'Annuler' : 'Cancelar'}</button>
              </div>
            </div>
          )}

          {/* Table */}
          <div className={isV5 ? 'v5-card carte-tableau' : 'v22-card'} style={{ overflowX: 'auto', padding: 0 }}>
            <table className={isV5 ? 'v5-dt' : undefined} style={isV5 ? undefined : { width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={isV5 ? undefined : { borderBottom: `1px solid ${tv.border}` }}>
                  <th style={isV5 ? undefined : { textAlign: 'left', padding: '8px 12px', color: tv.textMid, fontWeight: 600, fontSize: 11 }}>{isFR ? 'Sous-traitant' : 'Subempreiteiro'}</th>
                  <th style={isV5 ? undefined : { textAlign: 'left', padding: '8px 12px', color: tv.textMid, fontWeight: 600, fontSize: 11 }}>{isFR ? 'Chantier' : 'Obra'}</th>
                  <th style={isV5 ? undefined : { textAlign: 'left', padding: '8px 12px', color: tv.textMid, fontWeight: 600, fontSize: 11 }}>{isFR ? 'Montant' : 'Montante'}</th>
                  <th style={isV5 ? undefined : { textAlign: 'left', padding: '8px 12px', color: tv.textMid, fontWeight: 600, fontSize: 11 }}>% {isFR ? 'Marché' : 'Contrato'}</th>
                  <th style={isV5 ? undefined : { textAlign: 'left', padding: '8px 12px', color: tv.textMid, fontWeight: 600, fontSize: 11 }}>{isFR ? 'Statut' : 'Estado'}</th>
                  <th style={isV5 ? undefined : { textAlign: 'left', padding: '8px 12px', color: tv.textMid, fontWeight: 600, fontSize: 11 }}>{libellesFiche.courte}</th>
                  <th style={isV5 ? undefined : { textAlign: 'left', padding: '8px 12px', color: tv.textMid, fontWeight: 600, fontSize: 11 }}>{isFR ? 'Actions' : 'Ações'}</th>
                </tr>
              </thead>
              <tbody>
                {soustraitants.length === 0 ? (
                  <tr><td colSpan={7} className="etat-vide etat-vide-t" style={{ textAlign: 'center', padding: '40px 16px', color: '#999', fontSize: 13 }}><div className="etat-vide-ic" style={{ marginBottom: 6, opacity: 0.4, fontSize: 28 }}>{'🤝'}</div>{isFR ? 'Aucun sous-traitant enregistré' : 'Nenhum subempreiteiro registado'}</td></tr>
                ) : soustraitants.map(s => (
                  <tr key={s.id} style={isV5 ? undefined : { borderBottom: `1px solid ${tv.border}` }}>
                    <td style={{ fontWeight: 600, ...(isV5 ? {} : { padding: '8px 12px' }) }}>
                      {s.entreprise}
                      <div className="stt-sous-ligne" style={{ fontSize: 10, color: isV5 ? 'var(--v5-text-light)' : tv.textMid, fontWeight: 400 }}>{s.siret} · {s.responsable}</div>
                    </td>
                    <td style={isV5 ? undefined : { padding: '8px 12px' }}>
                      {s.chantier}
                      <div className="stt-sous-ligne" style={{ fontSize: 10, color: isV5 ? 'var(--v5-text-light)' : tv.textMid }}>{s.lot}</div>
                    </td>
                    <td style={{ fontWeight: 600, ...(isV5 ? {} : { padding: '8px 12px' }) }}>{s.montantMarche.toLocaleString(dateLocale)} €</td>
                    <td style={isV5 ? undefined : { padding: '8px 12px' }}>—</td>
                    <td style={isV5 ? undefined : { padding: '8px 12px' }}>
                      <span className={stBadge[s.statut] || (isV5 ? 'v5-badge' : 'v22-tag')}>
                        {s.statut === 'en_attente' ? (isFR ? 'En attente' : 'Pendente') : s.statut === 'agréé' ? (isFR ? 'Accepté' : 'Aprovado') : (isFR ? 'Refusé' : 'Recusado')}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center', ...(isV5 ? {} : { padding: '8px 12px' }) }}>
                      {s.dc4Genere ? <Check size={14} style={{ color: 'var(--tv-green, #2E7D32)' }} /> : <Minus size={14} style={{ color: isV5 ? 'var(--v5-text-muted)' : tv.textMid }} />}
                    </td>
                    <td style={isV5 ? undefined : { padding: '8px 12px' }}>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {s.statut === 'en_attente' && <button className={isV5 ? 'v5-btn v5-btn-s v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={() => void agreer(s.id)}>{isFR ? 'Agréer' : 'Aprovar'}</button>}
                        {s.statut === 'agréé' && <button className={isV5 ? 'v5-btn v5-btn-p v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={() => void genererFiche(s, !isFR)}><FileText size={10} /> {libellesFiche.courte}</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══ TAB 2: ANALYSE DCE / IA ═══ */}
      {tab === 'analyse_dce' && (
        <div>
          {!selectedAnalysis ? (
            <>
              <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ marginBottom: '1.25rem' }}>
                <div className={isV5 ? 'v5-st' : 'v22-card-title'} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Search size={14} /> {isFR ? 'Nouvelle analyse DCE' : 'Nova análise de processo de concurso'}
                </div>
                <div className={isV5 ? 'v5-fr' : undefined} style={isV5 ? undefined : { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                  <div className={isV5 ? 'v5-fg' : undefined} style={{ gridColumn: '1 / -1' }}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isFR ? 'Titre du marché *' : 'Título do concurso *'}</label>
                    <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={dceForm.titre} onChange={e => setDceForm({...dceForm, titre: e.target.value})} placeholder={isFR ? 'ex: Réhabilitation école Jean Moulin' : 'ex.: Reabilitação de uma escola primária'} />
                  </div>
                  <div className={isV5 ? 'v5-fg' : undefined}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isFR ? 'Pays' : 'País'}</label>
                    <select className={isV5 ? 'v5-filter-sel' : 'v22-form-input'} style={{ width: '100%' }} value={dceForm.country} onChange={e => setDceForm({...dceForm, country: e.target.value as 'FR' | 'PT'})}>
                      <option value="FR">{isFR ? 'France' : 'França'}</option><option value="PT">Portugal</option>
                    </select>
                  </div>
                  <div className={isV5 ? 'v5-fg' : undefined}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isFR ? 'Type de projet' : 'Tipo de projeto'}</label>
                    <select className={isV5 ? 'v5-filter-sel' : 'v22-form-input'} style={{ width: '100%' }} value={dceForm.projectType} onChange={e => setDceForm({...dceForm, projectType: e.target.value})}>
                      <option value="">—</option>
                      {TYPES_PROJET.map(t => <option key={t} value={t}>{libelleTypeProjet(t, !isFR)}</option>)}
                    </select>
                  </div>
                  <div className={isV5 ? 'v5-fg' : undefined}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isFR ? 'Budget estimé (€)' : 'Orçamento estimado (€)'}</label>
                    <input type="number" className={isV5 ? 'v5-fi' : 'v22-form-input'} value={dceForm.budget} onChange={e => setDceForm({...dceForm, budget: e.target.value})} />
                  </div>
                  <div className={isV5 ? 'v5-fg' : undefined}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isFR ? 'Date limite de remise' : 'Data limite de entrega'}</label>
                    <input type="date" className={isV5 ? 'v5-fi' : 'v22-form-input'} value={dceForm.deadline} onChange={e => setDceForm({...dceForm, deadline: e.target.value})} />
                  </div>
                  <div className={isV5 ? 'v5-fg' : undefined} style={{ gridColumn: '1 / -1' }}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isFR ? 'Description du projet *' : 'Descrição do projeto *'}</label>
                    <textarea className={isV5 ? 'v5-fi' : 'v22-form-input'} style={{ minHeight: 100, resize: 'vertical' }} value={dceForm.description} onChange={e => setDceForm({...dceForm, description: e.target.value})} placeholder={isFR ? 'Décrivez le projet, ses contraintes, le contexte...' : 'Descreva o projeto, as restrições, o contexto...'} />
                  </div>
                  <div className={isV5 ? 'v5-fg' : undefined} style={{ gridColumn: '1 / -1' }}>
                    <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isFR ? 'Lots (1 par ligne)' : 'Lotes (1 por linha)'}</label>
                    <textarea className={isV5 ? 'v5-fi' : 'v22-form-input'} style={{ minHeight: 60, resize: 'vertical' }} value={dceForm.lots} onChange={e => setDceForm({...dceForm, lots: e.target.value})} placeholder={isFR ? 'Lot 1 - Gros œuvre\nLot 2 - Électricité\nLot 3 - Plomberie' : 'Lote 1 - Construção\nLote 2 - Eletricidade'} />
                  </div>
                </div>
                <button className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn'} style={{ marginTop: '.75rem' }} onClick={lancerAnalyse} disabled={dceLoading || !dceForm.titre.trim() || !dceForm.description.trim()}>
                  {dceLoading ? <><Loader size={12} /> {isFR ? 'Analyse en cours...' : 'Análise em curso...'}</> : <><Brain size={12} /> {isFR ? 'Lancer l\'analyse IA' : 'Iniciar análise com IA'}</>}
                </button>
              </div>

              {analyses.length > 0 && (
                <div>
                  <div className={isV5 ? 'v5-st' : 'v22-card-title'}>{isFR ? 'Analyses précédentes' : 'Análises anteriores'}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {analyses.map(a => (
                      <div key={a.id} onClick={() => a.status === 'done' && setSelectedAnalysis(a)} className={isV5 ? 'v5-card' : 'v22-card'}
                        style={{ cursor: a.status === 'done' ? 'pointer' : 'default', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 12 }}>{a.titre}</div>
                          <div style={{ fontSize: 11, color: isV5 ? 'var(--v5-text-light)' : tv.textMid }}>{a.country} {libelleTypeProjet(a.projectType, !isFR)} · {new Date(a.createdAt).toLocaleDateString(dateLocale)}</div>
                        </div>
                        <span className={isV5
                          ? `v5-badge ${a.status === 'done' ? 'v5-badge-green' : a.status === 'error' ? 'v5-badge-red' : 'v5-badge-yellow'}`
                          : `v22-tag ${a.status === 'done' ? 'v22-tag-green' : a.status === 'error' ? 'v22-tag-red' : 'v22-tag-amber'}`
                        }>
                          {a.status === 'done' ? (isFR ? 'Terminée' : 'Concluída') : a.status === 'error' ? (isFR ? 'Erreur' : 'Erro') : (isFR ? 'En cours' : 'Em curso')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div>
              <button className={isV5 ? 'v5-btn' : 'v22-btn'} onClick={() => setSelectedAnalysis(null)} style={{ marginBottom: '.75rem' }}>
                ← {isFR ? 'Retour' : 'Voltar'}
              </button>
              <div className={isV5 ? 'v5-st' : 'v22-card-title'} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
                <BarChart3 size={16} /> {selectedAnalysis.titre}
              </div>
              {resultat?.error ? (
                <div className={isV5 ? 'v5-al err' : undefined} style={isV5 ? undefined : { background: '#FDEDED', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#C62828' }}>{!isFR && resultat.error === 'Erreur inconnue' ? 'Erro desconhecido' : resultat.error}</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
                  {resultat?.scoring && (
                    isV5 ? (
                      <div className="v5-kpi-g" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                        <div className="v5-kpi hl">
                          <div className="v5-kpi-l">{isFR ? 'Score technique' : 'Pontuação técnica'}</div>
                          <div className="v5-kpi-v">{resultat.scoring.technique || '—'}/100</div>
                        </div>
                        <div className="v5-kpi">
                          <div className="v5-kpi-l">{isFR ? 'Compétitivité prix' : 'Competitividade do preço'}</div>
                          <div className="v5-kpi-v">{resultat.scoring.prix || '—'}/100</div>
                        </div>
                        <div className="v5-kpi">
                          <div className="v5-kpi-l">{isFR ? 'Probabilité de gain' : 'Probabilidade de adjudicação'}</div>
                          <div className="v5-kpi-v">{resultat.scoring.probabilite || '—'}%</div>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                        <div className="v22-card" style={{ padding: 12, textAlign: 'center' }}>
                          <div style={{ fontSize: 11, color: tv.textMid, marginBottom: 4 }}>{isFR ? 'Score technique' : 'Pontuação técnica'}</div>
                          <div style={{ fontSize: 20, fontWeight: 700 }}>{resultat.scoring.technique || '—'}/100</div>
                        </div>
                        <div className="v22-card" style={{ padding: 12, textAlign: 'center' }}>
                          <div style={{ fontSize: 11, color: tv.textMid, marginBottom: 4 }}>{isFR ? 'Compétitivité prix' : 'Competitividade do preço'}</div>
                          <div style={{ fontSize: 20, fontWeight: 700 }}>{resultat.scoring.prix || '—'}/100</div>
                        </div>
                        <div className="v22-card" style={{ padding: 12, textAlign: 'center' }}>
                          <div style={{ fontSize: 11, color: tv.textMid, marginBottom: 4 }}>{isFR ? 'Probabilité de gain' : 'Probabilidade de adjudicação'}</div>
                          <div style={{ fontSize: 20, fontWeight: 700 }}>{resultat.scoring.probabilite || '—'}%</div>
                        </div>
                      </div>
                    )
                  )}
                  {['analyse_marche', 'exigences', 'strategie', 'memoire_technique', 'analyse_financiere', 'sous_traitance', 'checklist_depot'].map(key => {
                    const section = selectedAnalysis.result?.[key]
                    if (!section) return null
                    const titles: Record<string, string> = isFR
                      ? { analyse_marche: 'Analyse du marché', exigences: 'Exigences', strategie: 'Stratégie de réponse', memoire_technique: 'Mémoire technique', analyse_financiere: 'Analyse financière', sous_traitance: 'Sous-traitance', checklist_depot: 'Checklist avant dépôt' }
                      : { analyse_marche: 'Análise do concurso', exigences: 'Requisitos', strategie: 'Estratégia de resposta', memoire_technique: 'Memória descritiva', analyse_financiere: 'Análise financeira', sous_traitance: 'Subempreitada', checklist_depot: 'Lista de verificação antes da submissão' }
                    return (
                      <div key={key} className={isV5 ? 'v5-card' : 'v22-card'}>
                        <div className={isV5 ? 'v5-st' : 'v22-card-title'}>{titles[key] || key}</div>
                        <div style={{ fontSize: 12, color: isV5 ? 'var(--v5-text-secondary)' : tv.textMid, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{typeof section === 'string' ? section : JSON.stringify(section, null, 2)}</div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ═══ TAB 3: MEMOIRE TECHNIQUE ═══ */}
      {tab === 'memoire' && (
        <div>
          <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ marginBottom: '1.25rem' }}>
            <div className={isV5 ? 'v5-st' : 'v22-card-title'} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <FileEdit size={14} /> {isFR ? 'Structure type — Mémoire technique BTP' : 'Estrutura tipo da memória descritiva'}
            </div>
            <p style={{ color: isV5 ? 'var(--v5-text-light)' : tv.textMid, fontSize: 11, marginBottom: '1rem' }}>
              {isFR ? 'Structure recommandée pour maximiser votre note technique.' : 'Estrutura recomendada para maximizar a pontuação técnica.'}
            </p>
            {structureDuMemoire(paysSociete, !isFR).map((s, i) => (
              <div key={s.titre} style={{ display: 'flex', gap: 12, padding: '.65rem 0', borderBottom: '1px solid var(--tv-border, #F0F0F0)' }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: isV5 ? 'var(--v5-primary-yellow)' : tv.primary, color: '#333', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 11, flexShrink: 0 }}>{i + 1}</div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 2 }}>{s.titre}</div>
                  <div style={{ fontSize: 11, color: isV5 ? 'var(--v5-text-secondary)' : tv.textMid, lineHeight: 1.5 }}>{s.contenu}</div>
                </div>
              </div>
            ))}
          </div>
          <div className={isV5 ? 'v5-al warn' : undefined} style={isV5 ? undefined : { background: '#FFF8E1', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#F57F17' }}>
            <Lightbulb size={12} /> <span style={{ fontWeight: 600 }}>{isFR ? 'Conseil expert' : 'Conselho de especialista'}:</span>&nbsp;
            {isFR
              ? `Personnalisez chaque section au projet spécifique. Un mémoire générique se repère immédiatement. Mentionnez des détails ${cahierDesCharges(paysSociete, !isFR)} et quantifiez vos engagements.`
              : `Adapte cada secção ao projeto concreto. Uma memória genérica é identificada de imediato. Mencione pormenores ${cahierDesCharges(paysSociete, !isFR)} e quantifique os seus compromissos.`}
          </div>
        </div>
      )}

      {/* ═══ TAB 4: CHECKLIST DEPOT ═══ */}
      {tab === 'checklist' && (
        <div>
          <div className={isV5 ? 'v5-tabs' : undefined} style={{ marginBottom: '.75rem', ...(isV5 ? {} : { display: 'flex', gap: 4 }) }}>
            <button onClick={() => setDceForm(f => ({...f, country: 'FR'}))} className={isV5 ? `v5-tab-b${dceForm.country === 'FR' ? ' active' : ''}` : `v22-tab${dceForm.country === 'FR' ? ' active' : ''}`}>{isFR ? 'France' : 'França'}</button>
            <button onClick={() => setDceForm(f => ({...f, country: 'PT'}))} className={isV5 ? `v5-tab-b${dceForm.country === 'PT' ? ' active' : ''}` : `v22-tab${dceForm.country === 'PT' ? ' active' : ''}`}>Portugal</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
            {checklist.map(cat => {
              const total = cat.items.length
              const checked = cat.items.filter((_, i) => checkStates[caseDe(cat.cat, i)]).length
              return (
                <div key={cat.cat} className={isV5 ? 'v5-card' : 'v22-card'}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.65rem' }}>
                    <div className={isV5 ? 'v5-st' : 'v22-card-title'} style={{ margin: 0 }}>{cat.cat}</div>
                    <span style={{ fontSize: 11, fontWeight: 600, color: checked === total ? 'var(--tv-green, #2E7D32)' : (isV5 ? 'var(--v5-text-light)' : tv.textMid) }}>{checked}/{total}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {cat.items.map((item, i) => {
                      const key = caseDe(cat.cat, i)
                      const done = !!checkStates[key]
                      return (
                        <label key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12, color: done ? (isV5 ? 'var(--v5-text-muted)' : tv.textMid) : (isV5 ? 'var(--v5-text-primary)' : 'inherit'), textDecoration: done ? 'line-through' : 'none', padding: '3px 0' }}>
                          <input type="checkbox" checked={done} onChange={() => toggleCheck(key)} style={{ accentColor: isV5 ? 'var(--tv-text, var(--v5-primary-yellow))' : tv.primary, width: 14, height: 14 }} />
                          {item}
                        </label>
                      )
                    })}
                  </div>
                </div>
              )
            })}
            {/* Global progress */}
            {(() => {
              const allItems = checklist.flatMap(c => c.items)
              const totalChecked = allItems.filter((_, i) => {
                const cat = checklist.find(c => c.items.includes(allItems[i]))
                const catIdx = cat ? cat.items.indexOf(allItems[i]) : i
                return checkStates[`${cat?.cat}_${catIdx}`]
              }).length
              const pct = allItems.length > 0 ? Math.round(totalChecked / allItems.length * 100) : 0
              return (
                <div className={isV5 ? 'v5-card' : 'v22-card'}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>{isFR ? 'Progression globale' : 'Progresso global'}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: pct === 100 ? 'var(--tv-green, #2E7D32)' : (isV5 ? 'var(--v5-primary-yellow-dark)' : tv.primary) }}>{pct}%</span>
                  </div>
                  {isV5 ? (
                    <div className="v5-prog-row">
                      <div className="v5-prog-bg">
                        <div className="v5-prog-fill" style={{ width: `${pct}%`, background: pct === 100 ? 'var(--tv-green, #2E7D32)' : 'var(--v5-primary-yellow)' }} />
                      </div>
                    </div>
                  ) : (
                    <div style={{ height: 6, borderRadius: 3, background: '#E8E8E8' }}>
                      <div style={{ width: `${pct}%`, height: '100%', borderRadius: 3, background: pct === 100 ? '#2E7D32' : tv.primary }} />
                    </div>
                  )}
                </div>
              )
            })()}
          </div>
        </div>
      )}
    </div>
  )
}
