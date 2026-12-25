'use client'

import { useState } from 'react'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { HardHat, FileText, BarChart3, Check, Minus, Search, FileEdit, Handshake, Loader, Brain, Lightbulb, CheckSquare } from 'lucide-react'
import { useThemeVars } from '../useThemeVars'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import { cleDate } from '@/lib/agenda/dates'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { paysOuLangue } from '@/lib/btp/pays-societe'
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
interface SousTraitant {
  id: string; entreprise: string; siret: string; responsable: string; email: string
  telephone: string; adresse: string; chantier: string; chantier_id?: string; lot: string
  montantMarche: number; tauxTVA: number; statut: 'en_attente' | 'agréé' | 'refusé'; dateAgrement?: string; dc4Genere: boolean
}
interface DCEAnalysis {
  id: string; titre: string; country: 'FR' | 'PT'; projectType: string; createdAt: string
  result?: DCEResult; status: 'pending' | 'done' | 'error'
}

// ── Textes portugais (affichage seulement : les valeurs enregistrées et envoyées à l'API restent en français) ──

// Types de projet : la valeur choisie reste le libellé français.
const TYPES_PROJET_PT: Record<string, string> = {
  'Rénovation': 'Renovação',
  'Gros œuvre': 'Estrutura e toscos',
  'Second œuvre': 'Especialidades e acabamentos',
  'VRD': 'Arruamentos e redes',
  'Électricité': 'Eletricidade',
  'Plomberie/CVC': 'Canalização/AVAC',
  'Peinture/Finitions': 'Pintura/Acabamentos',
  'Couverture/Étanchéité': 'Coberturas/Impermeabilização',
  'Démolition': 'Demolição',
  'Construction neuve': 'Construção nova',
}

// Liste « France » traduite : les formulaires français (DC1, DC2, DC4, Kbis, URSSAF, DPGF…) y sont décrits, sans leur
// sigle. Catégories distinctes de celles de la liste « Portugal » : les cases cochées sont rangées par catégorie.
const CHECKLIST_FRANCE_PT = [
  { cat: 'Administrativo', items: ['Carta de candidatura', 'Declaração do candidato', 'Declaração de subempreitada', 'Certificado de seguro de responsabilidade civil profissional', 'Certificado de seguro de responsabilidade decenal', 'Certidão comercial com menos de 3 meses', 'Declaração de situação regularizada perante a Segurança Social', 'Declarações de situação tributária regularizada', 'Certificados de qualificação profissional'] },
  { cat: 'Proposta técnica', items: ['Memória descritiva completa', 'Planeamento previsto (Gantt)', 'Plano de segurança e saúde ou plano de prevenção', 'Nota metodológica', 'Referências de obras semelhantes (mínimo 3)', 'CV dos principais intervenientes', 'Fichas técnicas dos materiais'] },
  { cat: 'Proposta financeira', items: ['Mapa de quantidades e lista de preços unitários preenchidos', 'Estimativa de quantidades, se exigida', 'Decomposição dos preços unitários', 'Decomposição do preço global', 'Justificação dos preços anormalmente baixos'] },
  { cat: 'Antes do envio', items: ['Assinatura do candidato em todos os documentos', 'Declaração de compromisso rubricada e assinada', 'Cumprimento da data limite de entrega', 'Cópia digital conforme', 'Verificação da coerência entre preços e memória descritiva', 'Candidatura e proposta em invólucros separados'] },
]

// Liste « Portugal » pour une société portugaise qui lit ses écrans en français. Catégories distinctes de celles de la
// liste « France », pour la même raison.
const CHECKLIST_PORTUGAL_FR = [
  { cat: 'Habilitation', items: ['Alvará de construction en cours de validité', 'Attestation de non-dette fiscale (AT)', 'Attestation de non-dette à la Sécurité sociale', 'Certificat permanent du registre du commerce', 'Assurance responsabilité civile', 'Assurance accidents du travail'] },
  { cat: 'Dossier technique', items: ['Mémoire descriptif technique', 'Plan de travaux', 'Plan de sécurité et de santé', 'Références de chantiers similaires', 'CV de l\'équipe technique', 'Fiches techniques des matériaux'] },
  { cat: 'Dossier financier', items: ['Bordereau des quantités complété', 'Liste des prix unitaires', 'Échéancier financier', 'Caution provisoire (si exigée)'] },
  { cat: 'Avant la remise', items: ['Signatures sur tous les documents', 'Respect du délai de remise', 'Copie numérique conforme', 'Vérification de la cohérence entre prix et mémoire descriptif'] },
]

// Le DC4 est un formulaire français : une société portugaise a une fiche de sous-traitance (lignesFicheSubempreitada).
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

// Documents cités par la structure type du mémoire technique : ceux du pays, dans la langue de l'écran.
const PIECES_MEMOIRE: Record<PaysObra, Record<'pt' | 'fr', { certifications: string; securite: string; cahier: string }>> = {
  FR: {
    fr: { certifications: 'Qualibat, RGE…', securite: 'PPSPS', cahier: 'du CCTP' },
    pt: { certifications: 'Qualibat, RGE…', securite: 'plano de segurança (PPSPS)', cahier: 'do caderno de encargos (CCTP)' },
  },
  PT: {
    fr: { certifications: 'alvará', securite: 'plan de sécurité et de santé', cahier: 'du cahier des charges' },
    pt: { certifications: 'alvará', securite: 'plano de segurança e saúde', cahier: 'do caderno de encargos' },
  },
}

// Fiche exportée en portugais. Le modèle français (DC4, article 114 du Code de la commande publique, paiement direct
// de droit) n'existe pas au Portugal : mêmes données, sans référence juridique, paiement direct et fiança à cocher.
function lignesFicheSubempreitada(st: SousTraitant, ttc: number): string[] {
  return [
    '═══════════════════════════════════════════════════════',
    '                FICHA DE SUBEMPREITADA',
    '═══════════════════════════════════════════════════════',
    '', `Data: ${new Date().toLocaleDateString('pt-PT')}`,
    '', '── IDENTIFICAÇÃO DA OBRA ──',
    `Obra: ${st.chantier}`, `Lote: ${st.lot}`,
    '', '── SUBEMPREITEIRO ──',
    `Empresa: ${st.entreprise}`, `NIF: ${st.siret}`,
    `Representante: ${st.responsable}`, `Morada: ${st.adresse}`,
    `Contacto: ${st.email} | ${st.telephone}`,
    '', '── CONDIÇÕES FINANCEIRAS ──',
    `Montante s/ IVA: ${st.montantMarche.toLocaleString('pt-PT')} €`,
    `IVA (${st.tauxTVA}%): ${(st.montantMarche * st.tauxTVA / 100).toLocaleString('pt-PT')} €`,
    `Montante c/ IVA: ${ttc.toLocaleString('pt-PT')} €`,
    `Data de aprovação: ${st.dateAgrement || '—'}`,
    '', '── PAGAMENTO ──',
    `Pagamento direto ao subempreiteiro: ☐ SIM  ☐ NÃO`,
    `Fiança pessoal e solidária: ☐ SIM  ☐ NÃO`,
    '', '── ASSINATURAS ──', '',
    'O dono de obra: _________________________',
    '', 'O empreiteiro principal: _________________________',
    '', 'O subempreiteiro: _________________________',
    '', '═══════════════════════════════════════════════════════',
  ]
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
  // Taux de TVA proposés : France (20, 10, 5,5, 0) ; Portugal continental, IVA (23, 13, 6, 0 pour l'autoliquidação).
  const tauxTvaPossibles = paysSociete === 'FR' ? [20, 10, 5.5, 0] : [23, 13, 6, 0]
  const tauxTvaDefaut = tauxTvaPossibles[0]
  const libellesFiche = LIBELLES_FICHE[paysSociete][isFR ? 'fr' : 'pt']
  const piecesMemoire = PIECES_MEMOIRE[paysSociete][isFR ? 'fr' : 'pt']

  const { items: soustraitants, add: addDC4, update: updateDC4 } = useBTPData<SousTraitant>({ table: 'dc4', artisanId: userId, userId: authUserId || userId })
  const { items: analyses, add: addDCE, update: updateDCE } = useBTPData<DCEAnalysis>({ table: 'dce_analyses', artisanId: userId, userId: authUserId || userId })

  // ── State ──
  const [tab, setTab] = useState<'sous_traitants' | 'analyse_dce' | 'memoire' | 'checklist'>('sous_traitants')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ chantier_id: '', entreprise: '', siret: '', responsable: '', email: '', telephone: '', adresse: '', chantier: '', lot: '', montantMarche: 0, tauxTVA: tauxTvaDefaut })
  // Pays de l'analyse et de la liste de vérification : celui de la société par défaut (modifiable dans le formulaire).
  const [dceForm, setDceForm] = useState({ titre: '', country: paysSociete, projectType: '', description: '', budget: '', deadline: '', lots: '' })
  const [dceLoading, setDceLoading] = useState(false)
  const [selectedAnalysis, setSelectedAnalysis] = useState<DCEAnalysis | null>(null)

  // ── Sous-traitants logic ──
  const addST = async () => {
    const cree = await addDC4({ ...form, chantier_id: form.chantier_id || undefined, statut: 'en_attente', dc4Genere: false })
    // Formulaire et saisie gardés si l'enregistrement échoue (le hook en affiche la raison).
    if (!cree) return
    setShowForm(false); setForm({ chantier_id: '', entreprise: '', siret: '', responsable: '', email: '', telephone: '', adresse: '', chantier: '', lot: '', montantMarche: 0, tauxTVA: tauxTvaDefaut })
  }
  const agreer = async (id: string) => { await updateDC4(id, { statut: 'agréé', dateAgrement: cleDate(new Date()) }) }
  // Fiche signée avec le sous-traitant : le formulaire du pays de la société, dans sa langue, comme ses autres documents.
  const genererDC4 = (st: SousTraitant) => {
    const ttc = st.montantMarche * (1 + st.tauxTVA / 100)
    const content = (paysSociete === 'FR' ? [
      '═══════════════════════════════════════════════════════',
      '         DC4 — ACTE SPÉCIAL DE SOUS-TRAITANCE',
      '        (Art. 114 du Code de la commande publique)',
      '═══════════════════════════════════════════════════════',
      '', `Date : ${new Date().toLocaleDateString(dateLocale)}`,
      '', '── IDENTIFICATION DU MARCHÉ ──',
      `Chantier : ${st.chantier}`, `Lot concerné : ${st.lot}`,
      '', '── SOUS-TRAITANT DÉSIGNÉ ──',
      `Entreprise : ${st.entreprise}`, `SIRET : ${st.siret}`,
      `Représentant : ${st.responsable}`, `Adresse : ${st.adresse}`,
      `Contact : ${st.email} | ${st.telephone}`,
      '', '── CONDITIONS FINANCIÈRES ──',
      `Montant HT : ${st.montantMarche.toLocaleString(dateLocale)} €`,
      `TVA (${st.tauxTVA}%) : ${(st.montantMarche * st.tauxTVA / 100).toLocaleString(dateLocale)} €`,
      `Montant TTC : ${ttc.toLocaleString(dateLocale)} €`,
      `Date agrément : ${st.dateAgrement || '—'}`,
      '', '── PAIEMENT DIRECT ──',
      `Le sous-traitant bénéficie du paiement direct.`,
      `Caution personnelle et solidaire : ☐ OUI  ☐ NON`,
      '', '── SIGNATURES ──', '',
      'Le maître d\'ouvrage : _________________________',
      '', 'L\'entreprise principale : _________________________',
      '', 'Le sous-traitant : _________________________',
      '', '═══════════════════════════════════════════════════════',
    ] : lignesFicheSubempreitada(st, ttc)).join('\n')
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `${paysSociete === 'FR' ? 'DC4' : 'Ficha_subempreitada'}_${st.entreprise.replace(/\s+/g, '_')}.txt`; a.click()
    URL.revokeObjectURL(url)
    updateDC4(st.id, { dc4Genere: true })
  }

  // ── DCE Analysis via IA ──
  const lancerAnalyse = async () => {
    if (!dceForm.titre.trim() || !dceForm.description.trim()) return
    setDceLoading(true)
    // Create pending analysis in Supabase
    const created = await addDCE({ titre: dceForm.titre, country: dceForm.country, projectType: dceForm.projectType, status: 'pending' })
    if (!created) { setDceLoading(false); return }
    try {
      const { supabase } = await import('@/lib/supabase')
      const { data: sess } = await supabase.auth.getSession()
      const token = sess?.session?.access_token
      const res = await fetch('/api/dce-analyse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          country: dceForm.country, projectType: dceForm.projectType,
          projectDescription: dceForm.description, budget: parseFloat(dceForm.budget) || 0,
          deadline: dceForm.deadline,
          lots: dceForm.lots.split('\n').filter(Boolean).map((l, i) => ({ numero: String(i + 1), designation: l.trim() })),
        }),
      })
      const json = await res.json()
      if (res.ok && json.analysis) {
        await updateDCE(created.id, { result: json.analysis, status: 'done' })
        setSelectedAnalysis({ ...created, result: json.analysis, status: 'done' })
      } else {
        const errResult = { error: json.error || 'Erreur inconnue' }
        await updateDCE(created.id, { result: errResult, status: 'error' })
        setSelectedAnalysis({ ...created, result: errResult, status: 'error' })
      }
    } catch (err) {
      const errResult = { error: String(err) }
      await updateDCE(created.id, { result: errResult, status: 'error' })
      setSelectedAnalysis({ ...created, result: errResult, status: 'error' })
    }
    setDceLoading(false)
    setTab('analyse_dce')
  }

  // ── Checklist generator ──
  const getChecklist = (country: 'FR' | 'PT') => {
    if (country === 'FR' && !isFR) return CHECKLIST_FRANCE_PT
    // Une société française garde la liste portugaise dans sa langue d'origine, comme avant.
    if (country === 'PT' && isFR && paysSociete === 'PT') return CHECKLIST_PORTUGAL_FR
    if (country === 'FR') return [
      { cat: 'Administratif', items: ['DC1 — Lettre de candidature', 'DC2 — Déclaration du candidat', 'DC4 — Acte spécial de sous-traitance', 'Attestation assurance RC Pro', 'Attestation assurance Décennale', 'Extrait Kbis < 3 mois', 'Attestation URSSAF à jour', 'Attestations fiscales', 'Certificat Qualibat / Qualifelec'] },
      { cat: 'Technique', items: ['Mémoire technique complet', 'Planning prévisionnel (Gantt)', 'PPSPS ou Plan de prévention', 'Note méthodologique', 'Références chantiers similaires (3 min)', 'CV des intervenants clés', 'Fiches techniques matériaux'] },
      { cat: 'Financier', items: ['DPGF / BPU complété', 'DQE si demandé', 'Sous-détail de prix', 'Décomposition du prix global', 'Justification des prix anormalement bas'] },
      { cat: 'Avant dépôt', items: ['Signature du candidat sur tous les documents', 'Acte d\'engagement paraphé et signé', 'Respect de la date limite de remise', 'Copie numérique conforme', 'Vérification cohérence prix / mémoire', 'Enveloppe séparée candidature / offre'] },
    ]
    return [
      { cat: 'Habilitação', items: ['Alvará de construção válido', 'Declaração de não dívida (AT)', 'Declaração de não dívida à Segurança Social', 'Certidão permanente', 'Seguro de responsabilidade civil', 'Seguro de acidentes de trabalho'] },
      { cat: 'Técnico', items: ['Memória descritiva técnica', 'Plano de trabalhos', 'Plano de segurança e saúde', 'Referências de obras similares', 'CV da equipa técnica', 'Fichas técnicas dos materiais'] },
      { cat: 'Financeiro', items: ['Mapa de quantidades preenchido', 'Lista de preços unitários', 'Cronograma financeiro', 'Caução provisória (se exigida)'] },
      { cat: 'Antes da submissão', items: ['Assinaturas em todos os documentos', 'Cumprimento do prazo de entrega', 'Cópia digital conforme', 'Verificação da coerência entre preços e memória descritiva'] },
    ]
  }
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
                        {s.statut === 'en_attente' && <button className={isV5 ? 'v5-btn v5-btn-s v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={() => agreer(s.id)}>{isFR ? 'Agréer' : 'Aprovar'}</button>}
                        {s.statut === 'agréé' && <button className={isV5 ? 'v5-btn v5-btn-p v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={() => genererDC4(s)}><FileText size={10} /> {libellesFiche.courte}</button>}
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
                      {['Rénovation', 'Gros œuvre', 'Second œuvre', 'VRD', 'Électricité', 'Plomberie/CVC', 'Peinture/Finitions', 'Couverture/Étanchéité', 'Démolition', 'Construction neuve'].map(t => <option key={t} value={t}>{isFR ? t : TYPES_PROJET_PT[t] ?? t}</option>)}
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
                          <div style={{ fontSize: 11, color: isV5 ? 'var(--v5-text-light)' : tv.textMid }}>{a.country} {isFR ? a.projectType : TYPES_PROJET_PT[a.projectType] ?? a.projectType} · {new Date(a.createdAt).toLocaleDateString(dateLocale)}</div>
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
              {selectedAnalysis.result?.error ? (
                <div className={isV5 ? 'v5-al err' : undefined} style={isV5 ? undefined : { background: '#FDEDED', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#C62828' }}>{!isFR && selectedAnalysis.result.error === 'Erreur inconnue' ? 'Erro desconhecido' : selectedAnalysis.result.error}</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
                  {selectedAnalysis.result?.scoring && (
                    isV5 ? (
                      <div className="v5-kpi-g" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                        <div className="v5-kpi hl">
                          <div className="v5-kpi-l">{isFR ? 'Score technique' : 'Pontuação técnica'}</div>
                          <div className="v5-kpi-v">{selectedAnalysis.result.scoring.technique || '—'}/100</div>
                        </div>
                        <div className="v5-kpi">
                          <div className="v5-kpi-l">{isFR ? 'Compétitivité prix' : 'Competitividade do preço'}</div>
                          <div className="v5-kpi-v">{selectedAnalysis.result.scoring.prix || '—'}/100</div>
                        </div>
                        <div className="v5-kpi">
                          <div className="v5-kpi-l">{isFR ? 'Probabilité de gain' : 'Probabilidade de adjudicação'}</div>
                          <div className="v5-kpi-v">{selectedAnalysis.result.scoring.probabilite || '—'}%</div>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                        <div className="v22-card" style={{ padding: 12, textAlign: 'center' }}>
                          <div style={{ fontSize: 11, color: tv.textMid, marginBottom: 4 }}>{isFR ? 'Score technique' : 'Pontuação técnica'}</div>
                          <div style={{ fontSize: 20, fontWeight: 700 }}>{selectedAnalysis.result.scoring.technique || '—'}/100</div>
                        </div>
                        <div className="v22-card" style={{ padding: 12, textAlign: 'center' }}>
                          <div style={{ fontSize: 11, color: tv.textMid, marginBottom: 4 }}>{isFR ? 'Compétitivité prix' : 'Competitividade do preço'}</div>
                          <div style={{ fontSize: 20, fontWeight: 700 }}>{selectedAnalysis.result.scoring.prix || '—'}/100</div>
                        </div>
                        <div className="v22-card" style={{ padding: 12, textAlign: 'center' }}>
                          <div style={{ fontSize: 11, color: tv.textMid, marginBottom: 4 }}>{isFR ? 'Probabilité de gain' : 'Probabilidade de adjudicação'}</div>
                          <div style={{ fontSize: 20, fontWeight: 700 }}>{selectedAnalysis.result.scoring.probabilite || '—'}%</div>
                        </div>
                      </div>
                    )
                  )}
                  {['analyse_marche', 'exigences', 'strategie', 'memoire_technique', 'analyse_financiere', 'sous_traitance', 'checklist_depot'].map(key => {
                    const section = selectedAnalysis.result ? (selectedAnalysis.result as Record<string, unknown>)[key] : undefined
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
            {[
              { n: '1', title: isFR ? 'Présentation de l\'entreprise' : 'Apresentação da empresa', desc: isFR ? `Historique, chiffres clés, organigramme, certifications (${piecesMemoire.certifications}), assurances.` : `Histórico, números-chave, organograma, certificações (${piecesMemoire.certifications}), seguros.` },
              { n: '2', title: isFR ? 'Compréhension du projet' : 'Compreensão do projeto', desc: isFR ? 'Reformulation des enjeux, analyse du site, contraintes identifiées, points de vigilance.' : 'Reformulação dos desafios, análise do local, restrições, pontos de atenção.' },
              { n: '3', title: isFR ? 'Méthodologie d\'exécution' : 'Metodologia de execução', desc: isFR ? 'Phasage des travaux, méthodes constructives, gestion des interfaces inter-lots, accès chantier.' : 'Faseamento das obras, métodos construtivos, gestão de interfaces, acessos.' },
              { n: '4', title: isFR ? 'Moyens humains et matériels' : 'Meios humanos e materiais', desc: isFR ? 'Équipe dédiée (CV), matériel spécifique, sous-traitants prévus, planning des effectifs.' : 'Equipa dedicada (CV), equipamento específico, subempreiteiros previstos, planeamento da mão de obra.' },
              { n: '5', title: isFR ? 'Planning détaillé' : 'Planeamento detalhado', desc: isFR ? 'Gantt prévisionnel, jalons clés, chemin critique, marge de sécurité.' : 'Cronograma Gantt previsto, marcos-chave, caminho crítico, margem de segurança.' },
              { n: '6', title: isFR ? 'Gestion des risques' : 'Gestão de riscos', desc: isFR ? 'Identification des risques, mesures préventives, plan de contingence, aléas climatiques.' : 'Identificação de riscos, medidas preventivas, plano de contingência, imprevistos climáticos.' },
              { n: '7', title: isFR ? 'Qualité / Sécurité / Environnement' : 'Qualidade / Segurança / Ambiente', desc: isFR ? `Plan QSE, gestion des déchets, nuisances sonores, ${piecesMemoire.securite}, bilan carbone.` : `Plano QSA, gestão de resíduos, ruído, ${piecesMemoire.securite}, pegada de carbono.` },
              { n: '8', title: isFR ? 'Références similaires' : 'Referências semelhantes', desc: isFR ? '3 à 5 chantiers comparables avec montants, maîtres d\'ouvrage, photos, attestations de bonne exécution.' : '3 a 5 obras comparáveis com montantes, donos de obra, fotos, certificados de boa execução.' },
            ].map(s => (
              <div key={s.n} style={{ display: 'flex', gap: 12, padding: '.65rem 0', borderBottom: '1px solid var(--tv-border, #F0F0F0)' }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: isV5 ? 'var(--v5-primary-yellow)' : tv.primary, color: '#333', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 11, flexShrink: 0 }}>{s.n}</div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 2 }}>{s.title}</div>
                  <div style={{ fontSize: 11, color: isV5 ? 'var(--v5-text-secondary)' : tv.textMid, lineHeight: 1.5 }}>{s.desc}</div>
                </div>
              </div>
            ))}
          </div>
          <div className={isV5 ? 'v5-al warn' : undefined} style={isV5 ? undefined : { background: '#FFF8E1', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#F57F17' }}>
            <Lightbulb size={12} /> <span style={{ fontWeight: 600 }}>{isFR ? 'Conseil expert' : 'Conselho de especialista'}:</span>&nbsp;
            {isFR
              ? `Personnalisez chaque section au projet spécifique. Un mémoire générique se repère immédiatement. Mentionnez des détails ${piecesMemoire.cahier} et quantifiez vos engagements.`
              : `Adapte cada secção ao projeto concreto. Uma memória genérica é identificada de imediato. Mencione pormenores ${piecesMemoire.cahier} e quantifique os seus compromissos.`}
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
            {getChecklist(dceForm.country).map(cat => {
              const total = cat.items.length
              const checked = cat.items.filter((_, i) => checkStates[`${cat.cat}_${i}`]).length
              return (
                <div key={cat.cat} className={isV5 ? 'v5-card' : 'v22-card'}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.65rem' }}>
                    <div className={isV5 ? 'v5-st' : 'v22-card-title'} style={{ margin: 0 }}>{cat.cat}</div>
                    <span style={{ fontSize: 11, fontWeight: 600, color: checked === total ? 'var(--tv-green, #2E7D32)' : (isV5 ? 'var(--v5-text-light)' : tv.textMid) }}>{checked}/{total}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {cat.items.map((item, i) => {
                      const key = `${cat.cat}_${i}`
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
              const allItems = getChecklist(dceForm.country).flatMap(c => c.items)
              const totalChecked = allItems.filter((_, i) => {
                const cat = getChecklist(dceForm.country).find(c => c.items.includes(allItems[i]))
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
