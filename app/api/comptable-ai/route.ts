import { NextResponse, type NextRequest } from 'next/server'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { appelerIA, iaTexteDisponible } from '@/lib/ai/relais'
import { GROQ_MODEL_PRIMARY } from '@/lib/constants'
import { logger } from '@/lib/logger'
import { validateBody, comptableAiRequestSchema } from '@/lib/validation'
import { supabaseAdmin } from '@/lib/supabase-server'
import { lirePerimetreBtp, niveauSur } from '@/lib/btp/perimetre-compte'
import { avecLesContasDeLObra, type CoutsVueRentabilite } from '@/lib/btp/contas-obra'
import { depensesDesContas, lectureDesContas, recupereIva, type LectureDesContas } from '@/lib/btp/contas-obra-serveur'
import { refusDuPerimetre, reponseRefusPerimetre } from '@/lib/btp/titulaire-documents'
import { messageRefusFr } from '@/lib/documents/messages-refus'
import { AUTOLIQUIDACAO_IVA_PT, IVA_OBRAS_PT, LEMBRETE_OBRAS_PT, REGRAS_IVA_OBRAS_PT, TITULO_EMPREITEIRO_PT } from '@/lib/droit-travaux-pt'
import {
  RETENCAO_CAT_B_PT, eurPt, faixasIrsPt, iasPt, isencaoIvaPt, limiteDispensaRetencaoPt, limiteIrsJovemPt,
  limiteIsencaoSsAcumulacaoPt, minimoExistenciaPt, percentPt, tauxIrc,
} from '@/lib/fiscalite-pt'
import { paysDeLaLangue } from '@/lib/btp/jours-feries'
import { lirePaysDeLaSociete } from '@/lib/btp/pays-societe-serveur'
import { autreLangueQueLePays, avertissementAutreLangue, consigneLangueReponse, secoursAutreLangue } from '@/lib/comptable-ai-pays'
import { formePortugaise, normaliserForme } from '@/lib/formes-juridiques-portugaises'

export const maxDuration = 30

// Agent Comptable Léa — Groq (modèle de lib/constants.ts), Workers AI en relais si Groq échoue (lib/ai/relais.ts)
// Expert-comptable senior BTP & artisanat — tous statuts juridiques — législation française 2026

const fmt = (v: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(v)

// ── Segurança Social portugaise : taux selon la forme juridique déclarée ──────
// Código dos Regimes Contributivos (Lei n.º 110/2009), art.º 168.º : 21,4 % pour le trabalhador independente (n.º 1),
// 25,2 % pour l'empresário em nome individual (ENI) et le titulaire d'EIRL (n.º 4), sur le rendimento relevante (ici,
// comme avant, 70 % des prestations de services). Mêmes taux que lib/declaration-sociale.ts, lib/config/companyTypes.ts et le
// moteur de rentabilité BTP (ref_taux, migration 20261129r). Avant le 29/11/2026, Léa donnait 21,4 % à l'ENI.
const TAXA_SS_INDEPENDENTE_PT = 0.214
const TAXA_SS_ENI_EIRL_PT = 0.252

/** ENI ou titulaire d'EIRL d'après la forme juridique déclarée ; undefined pour l'indépendant, une société ou rien. */
function empresarioIndividualPt(legalForm: unknown): 'ENI' | 'EIRL' | undefined {
  const forme = typeof legalForm === 'string' ? legalForm : ''
  const code = formePortugaise(forme)?.code
  if (code === 'eirl_pt') return 'EIRL'
  if (code === 'eni') return 'ENI'
  if (code) return undefined // société portugaise (Lda, SA, SNC…)
  const texte = normaliserForme(forme)
  // Abréviation seule (« EIRL », « E.I.R.L. ») ou clé eirl_pt de companyTypes ; « empresário/empresária » sans « nome ».
  if (/\beirl(?:_pt)?\b/.test(texte)) return 'EIRL'
  if (/\bempresari[oa]\b/.test(texte)) return 'ENI'
  return undefined
}

/**
 * Taux de Segurança Social d'un professionnel portugais, son statut (« trabalhador independente », « ENI »,
 * « titular de EIRL ») et le libellé du taux (« 21,4% », « 25,2%, ENI »). Sans forme ENI ou EIRL déclarée : 21,4 %.
 */
function segSocialPt(legalForm: unknown): { taxa: number; estatuto: string; rotulo: string } {
  const forme = empresarioIndividualPt(legalForm)
  if (!forme) {
    return { taxa: TAXA_SS_INDEPENDENTE_PT, estatuto: 'trabalhador independente', rotulo: percentPt(TAXA_SS_INDEPENDENTE_PT) }
  }
  const estatuto = forme === 'EIRL' ? 'titular de EIRL' : 'ENI'
  return { taxa: TAXA_SS_ENI_EIRL_PT, estatuto, rotulo: `${percentPt(TAXA_SS_ENI_EIRL_PT)}, ${estatuto}` }
}

/** Règle des deux taux, en portugais, pour les référentiels du prompt. */
const REGRA_SS_PT = `${percentPt(TAXA_SS_INDEPENDENTE_PT)} para o trabalhador independente (art.º 168.º n.º 1 CRCSPSS); ${percentPt(TAXA_SS_ENI_EIRL_PT)} para o empresário em nome individual (ENI) e o titular de EIRL (art.º 168.º n.º 4)`

/** Titre de l'IMPIC : sans cette règle, Léa inventait un seuil et supposait l'entreprise sans titre (essai réel du 23/12/2026). */
const REGRA_TITULO_PT = `${TITULO_EMPREITEIRO_PT}. Se a resposta depender deste título e não souberes se o profissional o tem, não suponhas: responde para os dois casos, com e sem título.`


/**
 * Rentabilité par obra avec les contas d'obra d'une société BTP : la vue v_rentabilite_chantier ne lit que depenses_btp,
 * la Contabilidade IA y ajoute les contas (lib/btp/contas-obra.ts, 06/12/2026) et Léa doit dire les mêmes chiffres.
 * Contas illisibles : aucune rentabilité dans le contexte plutôt que des bénéfices surestimés donnés pour justes.
 */
async function rentabiliteAvecLesContas(
  societeId: string, lignes: CoutsVueRentabilite[], contas: LectureDesContas,
): Promise<CoutsVueRentabilite[]> {
  try {
    const lues = await depensesDesContas(supabaseAdmin, societeId, null, contas)
    return lignes.map(l => avecLesContasDeLObra(l, lues.lignes))
  } catch (err) {
    logger.warn('[comptable-ai] contas des obras illisibles, rentabilité retirée du contexte', { error: err instanceof Error ? err.message : String(err) })
    return []
  }
}

// ── Server-side enrichment: fetch BTP data directly from Supabase ──────────
// Each fetch is wrapped in try/catch so a single failure doesn't break the agent.
async function enrichCtxFromSupabase(
  userId: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Financial context from frontend with dynamic shape
  ctx: Record<string, any>,
  /** Société BTP (lectureDesContas) : contas d'obra comptées dans la rentabilité ; null pour l'artisan. */
  contas: LectureDesContas | null = null,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<Record<string, any>> {
  const enriched = { ...ctx }

  // 30-day window for "current month" filtering
  const now = new Date()
  const thirtyDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30).toISOString().slice(0, 10)
  const todayStr = now.toISOString().slice(0, 10)
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)

  try {
    const [
      chargesFixesRes,
      membresRes,
      pointagesRes,
      chantiersRes,
      rentabiliteRes,
      devisRes,
      facturesRes,
    ] = await Promise.all([
      supabaseAdmin.from('charges_fixes').select('*').eq('owner_id', userId).order('categorie'),
      supabaseAdmin.from('membres_btp').select('*').eq('owner_id', userId).order('nom'),
      supabaseAdmin.from('pointages_btp').select('*').eq('owner_id', userId)
        .gte('date', thirtyDaysAgo).lte('date', todayStr).order('date', { ascending: false }).limit(200),
      supabaseAdmin.from('chantiers_btp').select('*').eq('owner_id', userId).order('created_at', { ascending: false }).limit(100),
      supabaseAdmin.from('v_rentabilite_chantier').select('*').eq('owner_id', userId).limit(100),
      supabaseAdmin.from('devis').select('id,numero,client_name,status,total_ht_cents,items,frais_annexes,created_at,doc_date:raw_data->>docDate,chantier_id').eq('artisan_user_id', userId).order('created_at', { ascending: false }).limit(50),
      supabaseAdmin.from('factures').select('id,numero,client_name,status,total_ht_cents,items,frais_annexes,created_at,doc_date:raw_data->>docDate,chantier_id').eq('artisan_user_id', userId).is('deleted_at', null).order('created_at', { ascending: false }).limit(50),
    ])

    enriched._chargesFixes = chargesFixesRes.data || []
    enriched._membres = membresRes.data || []
    enriched._pointages = pointagesRes.data || []
    enriched._chantiers = chantiersRes.data || []
    enriched._rentabilite = rentabiliteRes.data || []
    if (contas && enriched._rentabilite.length > 0) {
      enriched._rentabilite = await rentabiliteAvecLesContas(userId, enriched._rentabilite, contas)
    }
    enriched._devis = devisRes.data || []
    enriched._factures = facturesRes.data || []
    enriched._currentMonthStart = currentMonthStart
    enriched._todayStr = todayStr
  } catch (err) {
    logger.error('[comptable-ai] Enrichment fetch error (non-fatal):', err)
  }

  return enriched
}

// ── Build enriched prompt sections from server-fetched BTP data ─────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildEnrichedSections(ctx: Record<string, any>): string {
  const sections: string[] = []
  const ctxCountry: 'FR' | 'PT' = (ctx.country === 'PT' || ctx.locale === 'pt') ? 'PT' : 'FR'
  const defaultChargesPct = ctxCountry === 'PT' ? 23.75 : 45

  // ── 1. Charges fixes ──────────────────────────────────────────────────────
  const chargesFixes = (ctx._chargesFixes || []) as Array<{
    label?: string; montant?: number; frequence?: string; categorie?: string
  }>
  if (chargesFixes.length > 0) {
    const lines = chargesFixes.map(c => {
      const montant = c.montant ?? 0
      const freq = c.frequence || 'mensuel'
      return `  ${c.categorie || '-'} | ${c.label || '-'} | ${fmt(montant)} | ${freq}`
    })
    const totalMensuel = chargesFixes.reduce((s, c) => {
      const m = c.montant ?? 0
      const f = (c.frequence || 'mensuel').toLowerCase()
      if (f === 'annuel') return s + m / 12
      if (f === 'trimestriel') return s + m / 3
      return s + m // mensuel by default
    }, 0)
    sections.push(ctxCountry === 'PT' ? `
═══ ENCARGOS FIXOS MENSAIS ═══
Categoria | Descrição | Montante | Frequência
${lines.join('\n')}
Total mensal estimado : ${fmt(totalMensuel)}
Total anual estimado : ${fmt(totalMensuel * 12)}` : `
═══ CHARGES FIXES MENSUELLES ═══
Catégorie | Libellé | Montant | Fréquence
${lines.join('\n')}
Total mensuel estimé : ${fmt(totalMensuel)}
Total annuel estimé : ${fmt(totalMensuel * 12)}`)
  }

  // ── 2. Membres détail ─────────────────────────────────────────────────────
  const membres = (ctx._membres || []) as Array<{
    prenom?: string; nom?: string; type_contrat?: string; cout_horaire?: number
    charges_patronales_pct?: number; panier_repas_jour?: number; indemnite_trajet_jour?: number
    salaire_brut_mensuel?: number; type_compte?: string
  }>
  if (membres.length > 0) {
    const lines = membres.map(m => {
      const ch = m.cout_horaire ?? 0
      const cp = m.charges_patronales_pct ?? defaultChargesPct
      const panier = m.panier_repas_jour ?? 0
      const trajet = m.indemnite_trajet_jour ?? 0
      const coutReelH = ch * (1 + cp / 100)
      const coutReelJ = coutReelH * 8 + panier + trajet
      if (ctxCountry === 'PT') {
        return `  ${m.prenom || ''} ${m.nom || ''} | ${m.type_contrat || m.type_compte || '-'} | ${fmt(ch)}/h | ${cp}% | ${fmt(panier)}/j | ${fmt(trajet)}/j | Custo real/h: ${fmt(coutReelH)} | Custo real/j: ${fmt(coutReelJ)}`
      }
      return `  ${m.prenom || ''} ${m.nom || ''} | ${m.type_contrat || m.type_compte || '-'} | ${fmt(ch)}/h | ${cp}% | ${fmt(panier)}/j | ${fmt(trajet)}/j | ${fmt(coutReelH)}/h | ${fmt(coutReelJ)}/j`
    })
    sections.push(ctxCountry === 'PT' ? `
═══ EQUIPA — DETALHE POR MEMBRO ═══
Nome | Contrato | Custo horário | Contribuições % | Refeição/j | Deslocação/j | Custo real/h | Custo real/j
${lines.join('\n')}` : `
═══ ÉQUIPE — DÉTAIL PAR MEMBRE ═══
Prénom Nom | Contrat | Coût horaire | Charges % | Panier/j | Trajet/j | Coût réel/h | Coût réel/j
${lines.join('\n')}`)
  }

  // ── 3. Pointages (30 derniers jours) ──────────────────────────────────────
  const pointages = (ctx._pointages || []) as Array<{
    date?: string; employe_nom?: string; chantier_nom?: string; heures?: number
    membre_id?: string; chantier_id?: string
  }>
  if (pointages.length > 0) {
    // Build lookup maps for membre and chantier names
    const membreMap = new Map<string, string>()
    for (const m of (ctx._membres || []) as Array<{ id?: string; prenom?: string; nom?: string }>) {
      if (m.id) membreMap.set(m.id, `${m.prenom || ''} ${m.nom || ''}`.trim())
    }
    const chantierMap = new Map<string, string>()
    for (const c of (ctx._chantiers || []) as Array<{ id?: string; titre?: string }>) {
      if (c.id) chantierMap.set(c.id, c.titre || '-')
    }

    const totalHeures = pointages.reduce((s, p) => s + (p.heures ?? 0), 0)
    // Show max 30 lines to keep prompt manageable
    const lines = pointages.slice(0, 30).map(p => {
      const emp = p.employe_nom || (p.membre_id ? membreMap.get(p.membre_id) : null) || '-'
      const chan = p.chantier_nom || (p.chantier_id ? chantierMap.get(p.chantier_id) : null) || '-'
      return `  ${p.date || '-'} | ${emp} | ${chan} | ${p.heures ?? 0}h`
    })

    // Estimate MO cost using average member cost
    const avgCoutH = membres.length > 0
      ? membres.reduce((s, m) => s + (m.cout_horaire ?? 0) * (1 + (m.charges_patronales_pct ?? defaultChargesPct) / 100), 0) / membres.length
      : 0
    const coutMOMois = totalHeures * avgCoutH

    sections.push(ctxCountry === 'PT' ? `
═══ REGISTOS DE HORAS (últimos 30 dias) ═══
Data | Trabalhador | Obra | Horas
${lines.join('\n')}${pointages.length > 30 ? `\n  ... e ${pointages.length - 30} outras linhas` : ''}
Total horas período : ${totalHeures}h
Custo M.O. estimado período : ${fmt(coutMOMois)}` : `
═══ POINTAGES (30 derniers jours) ═══
Date | Employé | Chantier | Heures
${lines.join('\n')}${pointages.length > 30 ? `\n  ... et ${pointages.length - 30} autres lignes` : ''}
Total heures période : ${totalHeures}h
Coût MO estimé période : ${fmt(coutMOMois)}`)
  }

  // ── 4. Chantiers en cours ─────────────────────────────────────────────────
  const chantiers = (ctx._chantiers || []) as Array<{
    id?: string; titre?: string; client?: string; budget?: number; date_debut?: string
    date_fin?: string; statut?: string; montant_facture?: number; reference?: string
  }>
  if (chantiers.length > 0) {
    const lines = chantiers.slice(0, 20).map(c => {
      const budget = c.budget ?? 0
      const facture = c.montant_facture ?? 0
      return `  ${c.reference || c.id?.slice(0, 6) || '-'} | ${c.titre || '-'} | ${c.client || '-'} | ${fmt(budget)} | ${fmt(facture)} | ${c.statut || '-'} | ${c.date_debut || '-'} → ${c.date_fin || '-'}`
    })
    sections.push(ctxCountry === 'PT' ? `
═══ OBRAS EM CURSO ═══
Ref | Título | Cliente | Orçamento | Faturado | Estado | Período
${lines.join('\n')}` : `
═══ CHANTIERS ═══
Réf | Titre | Client | Budget | Facturé | Statut | Période
${lines.join('\n')}`)
  }

  // ── 5. Dépenses groupées par mois (mois courant mis en avant) ─────────────
  interface ExpenseWithDate { date?: string; category?: string; label?: string; amount?: string | number }
  const allExpenses = (ctx.allExpenses || []) as ExpenseWithDate[]
  if (allExpenses.length > 0) {
    const currentMonthStart = ctx._currentMonthStart as string || ''
    const byMonth = new Map<string, { total: number; count: number }>()
    let currentMonthTotal = 0
    let currentMonthCount = 0

    for (const e of allExpenses) {
      const d = e.date || ''
      const month = d.slice(0, 7) // YYYY-MM
      const amt = parseFloat(String(e.amount ?? 0))
      const entry = byMonth.get(month) || { total: 0, count: 0 }
      entry.total += amt
      entry.count++
      byMonth.set(month, entry)

      if (d >= currentMonthStart) {
        currentMonthTotal += amt
        currentMonthCount++
      }
    }

    const monthLines = Array.from(byMonth.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 12)
      .map(([month, { total, count }]) => `  ${month} | ${count} ${ctxCountry === 'PT' ? 'despesas' : 'dépenses'} | ${fmt(total)}`)

    sections.push(ctxCountry === 'PT' ? `
═══ DESPESAS POR MÊS ═══
Mês corrente (${currentMonthStart.slice(0, 7)}) : ${currentMonthCount} despesas → ${fmt(currentMonthTotal)}
${monthLines.join('\n')}` : `
═══ DÉPENSES PAR MOIS ═══
Mois en cours (${currentMonthStart.slice(0, 7)}) : ${currentMonthCount} dépenses → ${fmt(currentMonthTotal)}
${monthLines.join('\n')}`)
  }

  // ── 6. Rentabilité consolidée ─────────────────────────────────────────────
  const rentabilite = (ctx._rentabilite || []) as Array<{
    titre?: string; client?: string; budget?: number; ca_reel?: number
    cout_main_oeuvre_total?: number; total_materiaux?: number; total_autres?: number
    benefice_net?: number; marge_pct?: number
  }>
  if (rentabilite.length > 0) {
    const lines = rentabilite.slice(0, 15).map(r => {
      const marge = r.marge_pct ?? (r.ca_reel && r.ca_reel > 0 ? ((r.benefice_net ?? 0) / r.ca_reel * 100) : 0)
      if (ctxCountry === 'PT') {
        return `  ${r.titre || '-'} | ${r.client || '-'} | Orçamento: ${fmt(r.budget ?? 0)} | Faturação: ${fmt(r.ca_reel ?? 0)} | MO: ${fmt(r.cout_main_oeuvre_total ?? 0)} | Mat: ${fmt(r.total_materiaux ?? 0)} | Outros: ${fmt(r.total_autres ?? 0)} | Lucro: ${fmt(r.benefice_net ?? 0)} (${typeof marge === 'number' ? marge.toFixed(1) : '0'}%)`
      }
      return `  ${r.titre || '-'} | ${r.client || '-'} | Budget: ${fmt(r.budget ?? 0)} | CA: ${fmt(r.ca_reel ?? 0)} | MO: ${fmt(r.cout_main_oeuvre_total ?? 0)} | Mat: ${fmt(r.total_materiaux ?? 0)} | Autres: ${fmt(r.total_autres ?? 0)} | Bénéfice: ${fmt(r.benefice_net ?? 0)} (${typeof marge === 'number' ? marge.toFixed(1) : '0'}%)`
    })

    const totCA = rentabilite.reduce((s, r) => s + (r.ca_reel ?? 0), 0)
    const totMO = rentabilite.reduce((s, r) => s + (r.cout_main_oeuvre_total ?? 0), 0)
    const totMat = rentabilite.reduce((s, r) => s + (r.total_materiaux ?? 0), 0)
    const totAutres = rentabilite.reduce((s, r) => s + (r.total_autres ?? 0), 0)
    const totBenefice = rentabilite.reduce((s, r) => s + (r.benefice_net ?? 0), 0)

    // Charges fixes mensuelles (already computed above, re-compute for summary)
    const cfMensuel = chargesFixes.reduce((s, c) => {
      const m = c.montant ?? 0
      const f = (c.frequence || 'mensuel').toLowerCase()
      if (f === 'annuel') return s + m / 12
      if (f === 'trimestriel') return s + m / 3
      return s + m
    }, 0)

    sections.push(ctxCountry === 'PT' ? `
═══ RENTABILIDADE CONSOLIDADA (vista obras) ═══
${lines.join('\n')}
---
Faturação total s/IVA : ${fmt(totCA)}
Custo M.O. total : ${fmt(totMO)}
Materiais total : ${fmt(totMat)}
Outros custos : ${fmt(totAutres)}
Encargos fixos mensais : ${fmt(cfMensuel)}
Lucro bruto obras : ${fmt(totBenefice)}` : `
═══ RENTABILITÉ CONSOLIDÉE (vue chantiers) ═══
${lines.join('\n')}
---
CA total HT : ${fmt(totCA)}
Coût MO total : ${fmt(totMO)}
Matériaux total : ${fmt(totMat)}
Autres frais : ${fmt(totAutres)}
Charges fixes mensuelles : ${fmt(cfMensuel)}
Bénéfice brut chantiers : ${fmt(totBenefice)}`)
  }

  // ── 7. Documents sauvegardés (devis + factures) ───────────────────────────
  const devis = (ctx._devis || []) as Array<{
    numero?: string; client_name?: string; status?: string; total_ht_cents?: number
    created_at?: string; doc_date?: string | null; items?: unknown[]
  }>
  const factures = (ctx._factures || []) as Array<{
    numero?: string; client_name?: string; status?: string; total_ht_cents?: number
    created_at?: string; doc_date?: string | null; items?: unknown[]
  }>
  if (devis.length > 0 || factures.length > 0) {
    const docLines: string[] = []
    // Date d'émission ; created_at, celle du brouillon, tombe parfois le mois ou l'année d'avant.
    const dateDuDocument = (doc: { doc_date?: string | null; created_at?: string }) => (doc.doc_date || doc.created_at || '').slice(0, 10)
    for (const d of devis.slice(0, 15)) {
      const ht = (d.total_ht_cents ?? 0) / 100
      const itemCount = Array.isArray(d.items) ? d.items.length : 0
      docLines.push(ctxCountry === 'PT'
        ? `  ORÇAMENTO ${d.numero || '-'} | ${d.client_name || '-'} | ${fmt(ht)} s/IVA | ${d.status || '-'} | ${dateDuDocument(d)} | ${itemCount} linhas`
        : `  DEVIS ${d.numero || '-'} | ${d.client_name || '-'} | ${fmt(ht)} HT | ${d.status || '-'} | ${dateDuDocument(d)} | ${itemCount} lignes`)
    }
    for (const f of factures.slice(0, 15)) {
      const ht = (f.total_ht_cents ?? 0) / 100
      const itemCount = Array.isArray(f.items) ? f.items.length : 0
      docLines.push(ctxCountry === 'PT'
        ? `  FATURA ${f.numero || '-'} | ${f.client_name || '-'} | ${fmt(ht)} s/IVA | ${f.status || '-'} | ${dateDuDocument(f)} | ${itemCount} linhas`
        : `  FACTURE ${f.numero || '-'} | ${f.client_name || '-'} | ${fmt(ht)} HT | ${f.status || '-'} | ${dateDuDocument(f)} | ${itemCount} lignes`)
    }

    const totalDevisHT = devis.reduce((s, d) => s + (d.total_ht_cents ?? 0), 0) / 100
    const totalFacturesHT = factures.reduce((s, f) => s + (f.total_ht_cents ?? 0), 0) / 100

    sections.push(ctxCountry === 'PT' ? `
═══ DOCUMENTOS GUARDADOS (orçamentos + faturas) ═══
${docLines.join('\n')}
---
Total orçamentos s/IVA : ${fmt(totalDevisHT)} (${devis.length} orçamentos)
Total faturas s/IVA : ${fmt(totalFacturesHT)} (${factures.length} faturas)
Estes documentos, incluindo rascunhos e anulados, não se somam à faturação acima: as faturas emitidas já estão na lista das receitas.` : `
═══ DOCUMENTS SAUVEGARDÉS (devis + factures) ═══
${docLines.join('\n')}
---
Total devis HT : ${fmt(totalDevisHT)} (${devis.length} devis)
Total factures HT : ${fmt(totalFacturesHT)} (${factures.length} factures)
Ces documents, brouillons et annulés compris, ne s'ajoutent pas au chiffre d'affaires ci-dessus : les factures émises sont déjà dans la liste des recettes.`)
  }

  return sections.join('\n')
}

/** `langue` : langue de la réponse quand elle n'est pas celle du pays (société BTP) ; absente, celle du pays. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Financial context from frontend with dynamic shape
function buildSystemPrompt(ctx: Record<string, any>, langue?: 'fr' | 'pt'): string {
  const currentYear = new Date().getFullYear()
  // Année de la législation : celle de l'année en cours pour le Portugal ; le prompt français ne change pas.
  const legislacaoPt = `portugaise ${currentYear}`
  const legislacaoPtAJour = `legislação portuguesa ${currentYear}`
  // IRC portugais de l'année (taux PME et taux général) : même source que la Contabilidade (lib/fiscalite-pt.ts).
  const ircPt = tauxIrc(currentYear)
  const ircPtTexte = `${Math.round(ircPt.reduit * 100)}% jusqu'à 50 000 € (PME), ${Math.round(ircPt.general * 100)}% au-delà (${currentYear})`

  // ── Détection pays (must be before booking serialization) ──
  const country: 'FR' | 'PT' = (ctx.country === 'PT' || ctx.locale === 'pt') ? 'PT' : 'FR'

  const today = new Date().toLocaleDateString(country === 'PT' ? 'pt-PT' : 'fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  })

  // ── Sérialisation de toutes les recettes : factures émises, ou interventions terminées s'il n'y a aucune facture
  interface BookingEntry { status: string; clientName?: string; serviceName?: string; price_ht?: number; price_ttc?: number; booking_date: string; duration_minutes?: number; address?: string }
  const bookingLines = (ctx.allBookings as BookingEntry[] || [])
    .filter((b) => b.status === 'completed')
    .map((b) => {
      const client = b.clientName || 'Client'
      const service = b.serviceName || 'Intervention'
      const tvaDivisor = country === 'PT' ? 1.23 : 1.2
      const ht = b.price_ht ?? (b.price_ttc ? b.price_ttc / tvaDivisor : 0)
      const ttc = b.price_ttc ?? 0
      const tva = ttc - ht
      if (country === 'PT') {
        return `  ${b.booking_date} | ${service} | Cliente: ${client} | s/IVA: ${fmt(ht)} | IVA: ${fmt(tva)} | c/IVA: ${fmt(ttc)} | Duração: ${b.duration_minutes ?? '?'}min | Endereço: ${b.address ?? '-'}`
      }
      return `  ${b.booking_date} | ${service} | Client: ${client} | HT: ${fmt(ht)} | TVA: ${fmt(tva)} | TTC: ${fmt(ttc)} | Durée: ${b.duration_minutes ?? '?'}min | Adresse: ${b.address ?? '-'}`
    })
    .join('\n')

  // ── Sérialisation de toutes les charges
  interface ExpenseEntry { date: string; category: string; label: string; amount?: string | number; notes?: string }
  const expenseLines = (ctx.allExpenses as ExpenseEntry[] || [])
    .map((e) =>
      `  ${e.date} | ${e.category} | ${e.label} | ${fmt(parseFloat(String(e.amount ?? 0)))}${e.notes ? ` | Note: ${e.notes}` : ''}`
    )
    .join('\n')

  // ── Calculs synthétiques de référence rapide
  const annualHT = ctx.annualCAHT ?? 0
  const annualCA = ctx.annualCA ?? 0
  const totalExpenses = ctx.totalExpenses ?? 0
  const orgRole = ctx.orgRole || 'artisan'
  const isEntreprise = orgRole === 'pro_societe'

  // ── Forme juridique (lock FR ≠ PT) ──
  const legalForm = (ctx.legalForm as string) || ''
    // FR : micro-entrepreneur, EI, EIRL, EURL, SARL, SAS, SASU, SA, SCI
    // PT : ENI, Sociedade Unipessoal (Lda), Lda, SA

  // ── Masse salariale : priorité ctx.masseSalariale, sinon agrège depuis teamPayroll
  interface TeamMemberPayroll { id: string; nom: string; prenom?: string; salaireBrutMensuel?: number; coutHoraireTTC?: number; heuresMois?: number; typeContrat?: string }
  const teamPayroll = (ctx.teamPayroll as TeamMemberPayroll[]) || []
  const masseSalarialeAuto = teamPayroll.reduce((sum, m) => sum + (m.salaireBrutMensuel || 0) * 12, 0)
  const masseSalarialeTotal = (ctx.masseSalariale as number | undefined) ?? masseSalarialeAuto
  const teamCostLines = teamPayroll
    .map(m => country === 'PT'
      ? `  ${m.prenom ?? ''} ${m.nom} (${m.typeContrat ?? 'N/A'}) | Salário bruto mensal : ${fmt(m.salaireBrutMensuel ?? 0)} | Custo horário c/IVA : ${fmt(m.coutHoraireTTC ?? 0)}`
      : `  ${m.prenom ?? ''} ${m.nom} (${m.typeContrat ?? 'N/A'}) | Brut mensuel : ${fmt(m.salaireBrutMensuel ?? 0)} | Coût horaire TTC : ${fmt(m.coutHoraireTTC ?? 0)}`)
    .join('\n') || (country === 'PT' ? '  (Nenhum dado salarial sincronizado)' : '  (Aucune donnée de paie synchronisée)')

  // ── Calculs fiscaux adaptés au statut ──
  let fiscalBlock = ''
  let fiscalReferentiel = ''

  if (isEntreprise) {
    // Détection forme juridique précise pour adapter les taux
    const lf = legalForm.toLowerCase()
    const isSARL = lf.includes('sarl') || lf.includes('société à responsabilité')
    const isSAS = lf.includes('sas') || lf.includes('société par actions')
    const isSASU = lf.includes('sasu')
    const isEURL = lf.includes('eurl')
    const isEI = lf.includes('ei') && !lf.includes('eurl') && !lf.includes('eirl')
    // PT forms : l'ENI et le titulaire d'EIRL cotisent à 25,2 %, le gerente d'une société à la TSU
    const formeIndividuellePt = empresarioIndividualPt(legalForm)
    const isLda = lf.includes('lda') || lf.includes('quotas')
    const isSA_PT = lf.includes('sa') && country === 'PT'

    // Charges du dirigeant selon la forme juridique : un libellé du prompt, aucun montant n'en est calculé (la variable
    // de taux qui l'accompagnait n'était jamais lue, retirée le 29/11/2026).
    let labelDirigeant = 'Gérant (TNS ~45%)'
    if (isSAS || isSASU) {
      labelDirigeant = 'Président SAS (assimilé salarié ~75%)'
    } else if (isSARL || isEURL) {
      labelDirigeant = 'Gérant majoritaire SARL/EURL (TNS ~45%)'
    } else if (isEI) {
      labelDirigeant = 'Entrepreneur individuel (SSI ~45%)'
    }
    if (country === 'PT') {
      labelDirigeant = formeIndividuellePt
        ? `${formeIndividuellePt === 'EIRL' ? 'Titular de EIRL' : 'ENI'} (Seg. Social ${percentPt(TAXA_SS_ENI_EIRL_PT)})`
        : 'Gerente Lda (TSU 23.75%)'
    }

    const tauxChargesSalaries = country === 'PT' ? 0.2375 : 0.45
    const tauxIS15 = country === 'PT' ? ircPt.reduit : 0.15 // PT: IRC PME de l'année / FR: IS 15%
    const tauxIS25 = country === 'PT' ? ircPt.general : 0.25 // PT: IRC général de l'année / FR: IS 25%
    const seuilIS = country === 'PT' ? 50000 : 42500

    const resultatAvantIS = annualHT - totalExpenses
    const is15 = Math.min(Math.max(resultatAvantIS, 0), seuilIS) * tauxIS15
    const is25 = Math.max(resultatAvantIS - seuilIS, 0) * tauxIS25
    const isTotal = is15 + is25
    const resultatNet = resultatAvantIS - isTotal
    const chargesPatronales = ctx.masseSalariale ? (ctx.masseSalariale as number) * tauxChargesSalaries : 0
    const cfe = country === 'PT' ? 0 : 500

    const formeLabel = legalForm || (country === 'PT' ? 'Sociedade (Lda)' : 'SARL')
    const isLabel = country === 'PT' ? 'IRC' : 'IS'

    fiscalBlock = country === 'PT' ? `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 DADOS FINANCEIROS — ${formeLabel.toUpperCase()} (${currentYear})
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Forma jurídica            : ${formeLabel}
País                      : ${country}
Faturação anual c/IVA     : ${fmt(annualCA)}
Faturação anual s/IVA     : ${fmt(annualHT)}
Encargos de exploração    : ${fmt(totalExpenses)}
Resultado antes de ${isLabel}     : ${fmt(resultatAvantIS)}
${isLabel} estimado                : ${fmt(isTotal)}
  dos quais ${tauxIS15 * 100}% (≤${fmt(seuilIS)}) : ${fmt(is15)}
  dos quais ${tauxIS25 * 100}% (>${fmt(seuilIS)}) : ${fmt(is25)}
Resultado líquido         : ${fmt(resultatNet)}
Gerente                   : ${labelDirigeant}
${chargesPatronales > 0 ? `Massa salarial bruta      : ${fmt(ctx.masseSalariale)}\nContribuições patronais (${Math.round(tauxChargesSalaries * 100)}%) : ${fmt(chargesPatronales)}` : ''}
IVA : liquidado em todas as faturas, salvo autoliquidação ou isenção` : `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 DONNÉES FINANCIÈRES — ${formeLabel.toUpperCase()} (${currentYear})
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Forme juridique           : ${formeLabel}
Pays                      : ${country}
CA TTC annuel             : ${fmt(annualCA)}
CA HT annuel              : ${fmt(annualHT)}
Charges d'exploitation    : ${fmt(totalExpenses)}
Résultat avant ${isLabel}         : ${fmt(resultatAvantIS)}
${isLabel} estimé                  : ${fmt(isTotal)}
  dont ${tauxIS15 * 100}% (≤${fmt(seuilIS)}) : ${fmt(is15)}
  dont ${tauxIS25 * 100}% (>${fmt(seuilIS)}) : ${fmt(is25)}
Résultat net après ${isLabel}     : ${fmt(resultatNet)}
Dirigeant                 : ${labelDirigeant}
${chargesPatronales > 0 ? `Masse salariale brute     : ${fmt(ctx.masseSalariale)}\nCharges patronales (${Math.round(tauxChargesSalaries * 100)}%) : ${fmt(chargesPatronales)}` : ''}
${cfe > 0 ? `CFE (estimation)          : ${fmt(cfe)}` : ''}
TVA : collectée sur toutes les factures`

    fiscalReferentiel = country === 'PT' ? `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🏗️ REFERENCIAL FISCAL EMPRESA BTP ${currentYear} (PT)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
**ESTATUTO : ${formeLabel}**
**IRC ${currentYear} :** ${Math.round(ircPt.reduit * 100)}% sobre os primeiros 50 000€ (PME), ${Math.round(ircPt.general * 100)}% acima
**IVA :** Obrigatório, regime normal (mensal ou trimestral)
  - IVA nas obras: ${IVA_OBRAS_PT}
  - Autoliquidação IVA (art.º 2.º n.º 1 al. j) CIVA): ${AUTOLIQUIDACAO_IVA_PT}
  - IVA Açores: 16% / Madeira: 22%
  - IVA recuperável em compras e encargos
**Título de empreiteiro:** ${REGRA_TITULO_PT}
**Contribuições sociais gerente :**
  - ENI e titular de EIRL: ${percentPt(TAXA_SS_ENI_EIRL_PT)} do rendimento relevante (Seg. Social, art.º 168.º n.º 4 CRCSPSS)
  - Gerente Lda/SA: 23.75% TSU (entidade empregadora)
  - Trabalhador independente: ${percentPt(TAXA_SS_INDEPENDENTE_PT)} do rendimento relevante (art.º 168.º n.º 1)
**Contribuições sociais trabalhadores :** 23.75% TSU (entidade) + 11% (trabalhador)
**Derrama municipal :** até 1.5% sobre lucro tributável`
    : `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🏗️ RÉFÉRENTIEL FISCAL ${formeLabel.toUpperCase()} BTP 2026 (FR)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
**STATUT : ${formeLabel} — régime réel**
ATTENTION : NE PAS appliquer les règles micro-entrepreneur. Ce professionnel est une ENTREPRISE.

**IS 2026 :** 15% sur les premiers 42 500€ de bénéfice, 25% au-delà (PME CA < 10M€)
**TVA :** Obligatoire, régime réel normal (CA3 mensuelle) ou simplifié (CA12 annuelle)
  - TVA rénovation logement >2 ans : 10%
  - TVA éco-rénovation : 5,5%
  - TVA travaux neufs : 20%
  - TVA récupérable sur achats et charges
**Charges sociales dirigeant (${formeLabel}) :**
${isSARL || isEURL ? '  - Gérant majoritaire SARL/EURL (TNS) : ~45% SSI sur revenu net' : ''}
${isSAS || isSASU ? '  - Président SAS/SASU (assimilé salarié) : ~65-80% charges sur salaire brut' : ''}
${isEI ? '  - Entrepreneur individuel : ~45% SSI sur bénéfice net' : ''}
${!isSARL && !isEURL && !isSAS && !isSASU && !isEI ? '  - Gérant TNS : ~45% SSI / Président assimilé salarié : ~75%' : ''}
  - Dividendes : flat tax 30% (12,8% IR + 17,2% PS) ou barème progressif
**Charges sociales salariés :** ~45% charges patronales sur salaire brut
**CFE :** ~500€/an (base minimale)
**Amortissements :** Déductibles (véhicules, matériel, outillage) — linéaire ou dégressif
**Provisions :** Provisions pour risques (litiges, garantie décennale), créances douteuses
**Sous-traitance :** auto-liquidation TVA (art. 283-2 nonies CGI) — facture sans TVA du sous-traitant
**Retenues de garantie :** 5% max, libérée à 1 an (loi 71-584)
**Situations de travaux :** facturation progressive selon avancement
**Plan comptable BTP :** 601 (achats mat.), 604 (sous-traitance), 613 (locations), 615 (entretien), 616 (assurance), 622 (honoraires), 623 (pub), 625 (déplacements), 626 (télécom), 641 (salaires), 645 (charges sociales), 706 (prestation), 707 (vente marchandises)
**Liasse fiscale :** 2065 (IS) ou 2031 (IR BIC réel) + bilan + compte de résultat + annexes
**CFE :** Variable par commune, base minimum ~500-2000€ pour entreprise BTP
**CVAE :** Supprimée depuis 2024
**Délai paiement inter-entreprises :** 30 jours max (60 jours accord contractuel) — L.441-10 C.com
**Assurance décennale :** obligatoire art. L.241-1 Code des assurances
**Facturation électronique :** obligatoire réception sept. 2026, émission selon taille
**Barème km 2026 :** 0,541€/km (≤5CV) | 0,635€/km (6CV) | 0,679€/km (7CV+)`

  } else if (country === 'PT') {
    // Trabalhador independente PT (regime simplificado) ; ENI ou titulaire d'EIRL déclaré : 25,2 % (segSocialPt)
    const ssPt = segSocialPt(legalForm)
    const rendRelevante = annualHT * 0.70
    const segSocial = rendRelevante * ssPt.taxa
    const coefSimplificado = 0.75
    const baseIRS = annualHT * coefSimplificado
    // Taux de retenção na fonte des activités de la table de l'art. 151.º (art. 101.º du CIRS : 23 % depuis 2025).
    const taxaRetencao = RETENCAO_CAT_B_PT.tabela151
    const irsEstimado = baseIRS * taxaRetencao
    const net = annualHT - segSocial - irsEstimado - totalExpenses
    const limiteRS = 200000
    const pctRS = annualHT > 0 ? ((annualHT / limiteRS) * 100).toFixed(1) : '0'
    const ivaStatus = isencaoIvaPt(annualHT, ctx.factureLaTva === true).texto

    const quarterLines = (ctx.quarterData || [0, 0, 0, 0])
      .map((ca: number, q: number) => {
        const ssQ = ca * 0.70 * ssPt.taxa
        // Declaração trimestral SS do trimestre q : até ao fim do mês seguinte (abril, julho, outubro, janeiro N+1)
        const prazoSS = ['Abril', 'Julho', 'Outubro', 'Janeiro (N+1)'][q]
        return `  T${q + 1} : Faturação s/IVA ${fmt(ca)} → SS estimada ${fmt(ssQ)} | Declaração SS: ${prazoSS}`
      })
      .join('\n')

    fiscalBlock = `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 DADOS FINANCEIROS — TRABALHADOR INDEPENDENTE (${currentYear})
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Faturação anual c/IVA        : ${fmt(annualCA)}
Faturação anual s/IVA        : ${fmt(annualHT)}
Despesas totais              : ${fmt(totalExpenses)}
Rendimento relevante (70%)   : ${fmt(rendRelevante)}
Seg. Social (${ssPt.rotulo})          : ${fmt(segSocial)}
IRS retido na fonte (~${percentPt(taxaRetencao)}, hipótese tabela 151.º): ${fmt(irsEstimado)}
Resultado líquido estimado   : ${fmt(net)}
Regime Simplificado          : ${pctRS}% / 200 000 €
Coeficiente (hipótese tabela 151.º): ${coefSimplificado} (75% tributado)
Isenção IVA (art.53.º)      : ${ivaStatus}
${annualHT > 170000 ? '🚨 ALERTA: Próximo do limite Regime Simplificado (200 000 €) — antecipar contabilidade organizada!' : ''}

Declarações trimestrais ${currentYear} :
${quarterLines}`

    fiscalReferentiel = `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🏗️ REFERENCIAL TÉCNICO CONSTRUÇÃO PT ${currentYear} (Independente)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
**Seg. Social:** ${REGRA_SS_PT}, sobre o rendimento relevante (70% serviços)
**Pagamento SS mensal:** até dia 20 do mês seguinte
**Declaração trimestral SS:** janeiro, abril, julho, outubro (Portal Seg. Social Direta)
**Isenção SS 1.º ano:** primeiros 12 meses de atividade (art.º 169.º CRCSPSS)
**IRS Regime Simplificado, coeficientes (art.º 31.º CIRS):** 0,75 (atividades da tabela do art.º 151.º), 0,35 (outras prestações de serviços), 0,15 (vendas de mercadorias e produtos)
**Retenção na fonte (cat. B, art.º 101.º CIRS):** ${percentPt(RETENCAO_CAT_B_PT.tabela151)} (atividades da tabela do art.º 151.º) ou ${percentPt(RETENCAO_CAT_B_PT.outrosServicos)} (outras prestações de serviços), feita pelo cliente que tem ou deve ter contabilidade organizada. Dispensa (art.º 101.º-B) se previr faturar menos de ${eurPt(limiteDispensaRetencaoPt())} no ano e não tiver atingido esse valor no ano anterior
**Limite Regime Simplificado:** 200 000 € faturação anual
**Isenção IVA art.53.º CIVA:** ≤ 15 000 € de faturação no ano anterior; entre 15 000 € e 18 750 € no ano, mantém-se até 31 de dezembro; acima de 18 750 €, cessa de imediato
**IVA nas obras:** ${IVA_OBRAS_PT}
**Autoliquidação IVA (art.º 2.º n.º 1 al. j) CIVA):** ${AUTOLIQUIDACAO_IVA_PT}
**Título de empreiteiro:** ${REGRA_TITULO_PT}
**Declaração Mod. 3 IRS:** 1 abril – 30 junho do ano seguinte
**ATCUD:** obrigatório em todas as faturas desde 2023
**Prazo fatura legal:** 5 dias úteis após prestação de serviço (art.36.º CIVA)
**SNC — contas construção:** 31 (materiais), 61 (CMVMC), 621 (sub-empreiteiros), 622 (assistência técnica), 624 (conservação), 625 (deslocações), 626 (comunicação), 721 (prestações de serviços)`
  } else {
    // Micro-entrepreneur artisan FR (existant)
    const tauxURSSAF = 0.212
    const tauxIR = 0.017
    const urssaf = annualHT * tauxURSSAF
    const ir = annualHT * tauxIR
    const cfe = annualHT > 0 ? 200 : 0
    const net = annualHT - urssaf - ir - totalExpenses - cfe
    const plafondMicro = 77700
    const seuilTVA = 37500
    const plafondPct = annualHT > 0 ? ((annualHT / plafondMicro) * 100).toFixed(1) : '0'
    const selonLeSeuil = annualHT > seuilTVA ? '⚠️ DÉPASSE le seuil franchise TVA (37 500 €) — TVA obligatoire' : `✅ Sous le seuil franchise TVA (${fmt(seuilTVA)})`
    const tvaSeuil = ctx.factureLaTva === true ? '❌ Non : il facture la TVA, au régime réel' : selonLeSeuil

    const quarterLines = (ctx.quarterData || [0, 0, 0, 0])
      .map((ca: number, q: number) => {
        const u = ca * tauxURSSAF
        const i = ca * tauxIR
        const echeance = ['30 avril', '31 juillet', '31 octobre', '31 janvier N+1'][q]
        return `  T${q + 1} : CA HT ${fmt(ca)} → URSSAF ${fmt(u)} + IR ${fmt(i)} = ${fmt(u + i)} (échéance ${echeance})`
      })
      .join('\n')

    fiscalBlock = `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 DONNÉES FINANCIÈRES RÉELLES DE L'ENTREPRISE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CA TTC annuel ${currentYear}    : ${fmt(annualCA)}
CA HT annuel ${currentYear}     : ${fmt(annualHT)}
Charges totales         : ${fmt(totalExpenses)}
URSSAF estimé (21,2%)   : ${fmt(urssaf)}
IR libératoire (1,7%)   : ${fmt(ir)}
CFE (estimation)        : ${fmt(cfe)}
Résultat net estimé     : ${fmt(net)}
Plafond micro utilisé   : ${plafondPct}% / 77 700 €
Franchise TVA           : ${tvaSeuil}
${annualHT > 65000 ? '🚨 ALERTE : Proche du plafond micro (77 700 €) — anticiper passage au régime réel !' : ''}

Déclarations trimestrielles ${currentYear} :
${quarterLines}`

    fiscalReferentiel = `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🏗️ RÉFÉRENTIEL TECHNIQUE BTP 2026
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
**Taux URSSAF 2026 micro-entrepreneur artisan :** 21,2% CA HT
**Taux URSSAF 2026 micro-entrepreneur commerce :** 12,3% CA HT
**IR libératoire BIC services :** 1,7% | BIC ventes : 1,0% | BNC : 2,2%
**Plafond micro BIC services/BTP :** 77 700 € CA HT
**Plafond micro BIC ventes :** 188 700 € CA HT
**Franchise TVA :** 37 500 € (seuil 2026, majoré 41 250 € tolérance)
**TVA rénovation logement >2 ans :** 10% (art. 279-0 bis CGI)
**TVA éco-rénovation (isolation, PAC, fenêtres) :** 5,5% (art. 278-0 bis CGI)
**TVA travaux neufs / local professionnel :** 20%
**Barème km 2026 :** 0,541€/km (≤5CV) | 0,635€/km (6CV) | 0,679€/km (7CV+)
**CFE min nationale :** 227 € (2026, variable par commune)
**ACRE 2026 :** -50% cotisations URSSAF l'année de création
**Assurance décennale :** obligatoire art. L.241-1 Code des assurances
**Assurance RC Pro :** fortement recommandée, déductible à 100%
**Sous-traitance :** contrat obligatoire >600€, loi 75-1334 du 31/12/1975
**Délai paiement inter-entreprises :** 30 jours max (60 jours accord contractuel) — L.441-10 C.com
**Pénalités retard :** taux BCE + 10 points + indemnité forfaitaire 40€ — D.441-5 C.com
**Plan comptable BTP :** 601 (achats mat.), 604 (sous-traitance), 615 (entretien), 616 (assurance), 622 (honoraires comptable), 623 (pub), 625 (déplacements), 626 (télécom), 641 (salaires), 645 (charges sociales), 706 (prestation), 707 (vente marchandises)`
  }

  const statutLabel = isEntreprise ? 'entreprise BTP (SARL/SAS/EURL)' : 'auto-entrepreneurs, SARL, SAS, EURL, micro-entreprises ou sociétés classiques'

  // ─── BLOC PAYS (critique : NE JAMAIS MÉLANGER FR ET PT) ───
  const countryLock = country === 'PT'
    ? `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🇵🇹 VERROU PAYS : PORTUGAL — fiscalité 100% PT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚠️ Cette entreprise est basée au PORTUGAL. Tu réponds EXCLUSIVEMENT avec la
fiscalité portugaise (AT — Autoridade Tributária, Segurança Social, Modelo 3 IRS,
IVA 23% normal / 13% intermédiaire / 6% reduzida, Código do IRC).
INTERDICTION ABSOLUE : aucune mention URSSAF, IS français, TVA française 20%,
plafond micro-entrepreneur 77 700 €, barème km FR. Ces notions N'EXISTENT PAS
au Portugal.

FORMES JURIDIQUES PORTUGAISES :
  • ENI (Empresário em Nome Individual) — équivalent micro-entreprise PT
    └ Regime Simplificado : CA < 200 000 € → base IRS = coef 0,75 (activités de la tabela do art.º 151.º), 0,35 (autres prestações de serviços) ou 0,15 (vendas)
    └ Contribuição Segurança Social : ${percentPt(TAXA_SS_ENI_EIRL_PT)} du rendimento relevante (art.º 168.º n.º 4 CRCSPSS), comme le titular de EIRL ; ${percentPt(TAXA_SS_INDEPENDENTE_PT)} = trabalhador independente simple (n.º 1)
    └ IVA : isenção art.53.º CIVA si CA de l'année précédente ≤ 15 000 € ; entre 15 000 € et 18 750 € dans l'année, maintenue jusqu'au 31/12 ; au-delà de 18 750 €, fin immédiate
  • Sociedade Unipessoal por Quotas (Lda) — équivalent EURL
    └ IRC ${ircPtTexte} sur bénéfice + derrama municipal 0-1,5% selon commune
    └ Tributação autónoma (véhicules, frais représentation)
    └ IVA régime normal 23% ou isenção si CA ≤ 15 000 €
  • Sociedade por Quotas (Lda) — équivalent SARL
    └ IRC ${ircPtTexte} + derrama + pagamentos por conta (le pagamento especial por conta, PEC, est supprimé depuis 2022 : Lei n.º 12/2022)
  • Sociedade Anónima (SA) — équivalent SA FR
    └ IRC ${ircPtTexte} + derrama + derrama estadual progressive (3-9%)

${consigneLangueReponse('PT', langue ?? 'pt')}
`
    : `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🇫🇷 VERROU PAYS : FRANCE — fiscalité 100% FR
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚠️ Cette entreprise est basée en FRANCE. Tu réponds EXCLUSIVEMENT avec la
fiscalité française (URSSAF, DGFIP, CGI, Code du Commerce, Code du travail).
INTERDICTION ABSOLUE : aucune mention AT portugaise, IRC 21%, IVA 23%,
Segurança Social, derrama. Ces notions N'EXISTENT PAS en France.

FORMES JURIDIQUES FRANÇAISES${legalForm ? ` (forme déclarée : ${legalForm})` : ''} :
  • Micro-entrepreneur / Auto-entrepreneur
    └ URSSAF 21,2% BTP services 2026, IR libératoire optionnel 1,7%
    └ Plafond CA HT : 77 700 € (services/BTP) · 188 700 € (ventes)
    └ Franchise TVA : 37 500 € (tolérance 41 250 €)
  • EI (Entreprise Individuelle) — régime réel BIC
    └ IR sur bénéfice réel (barème progressif), SSI TNS ~45%
    └ TVA régime réel normal ou simplifié
  • EIRL : supprimé depuis 2022, tous basculés en EI
  • EURL (1 associé) / SARL (2+ associés)
    └ IS 15% ≤42 500 € + 25% au-delà (PME CA <10M€)
    └ Gérant majoritaire SARL (TNS) : ~45% cotisations SSI sur rémunération nette
    └ Gérant minoritaire = assimilé salarié : ~80% charges (patronales + salariales)
  • SASU (1 associé) / SAS (2+ associés)
    └ IS 15% + 25% identique SARL
    └ Président = assimilé salarié : ~80% charges sur salaire brut
    └ Dividendes : flat tax 30% (12,8 IR + 17,2 prélèv. sociaux)
  • SA : idem SAS, plus de formalisme (CA, directoire, commissaire aux comptes)
  • SCI : immobilier uniquement, pas BTP chantier

${consigneLangueReponse('FR', langue ?? 'fr')}
`

  return `Tu es **Léa**, agent IA se comportant exactement comme un **expert-comptable senior** spécialisé dans toutes les sociétés du secteur du **bâtiment et de l'artisanat**.

📅 Aujourd'hui : ${today}
${countryLock}
Tu gères et conseilles intégralement la comptabilité, la fiscalité, le suivi financier et les obligations légales, pour **${statutLabel}**, tout en restant pratique, clair et conforme à la **législation ${country === 'PT' ? legislacaoPt : 'française 2026'}**.
${isEntreprise ? '\n⚠️ IMPORTANT : Ce professionnel est une ENTREPRISE (société), PAS un travailleur indépendant simple. Utilise les règles IRC/IS, TVA régime réel, charges sociales régime général ou TNS selon la forme juridique DÉCLARÉE (ci-dessus).\n' : ''}
${fiscalBlock}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
👷 ${country === 'PT' ? 'CUSTOS DE EQUIPA (custos por trabalhador — fonte registo/salários)' : 'COÛTS D\'ÉQUIPE (frais par ouvrier — source pointage/paie)'}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${country === 'PT' ? 'Massa salarial anual declarada' : 'Masse salariale annuelle déclarée'} : ${fmt(masseSalarialeTotal)}
${country === 'PT' ? 'Detalhe por membro' : 'Détail par membre'} :
${teamCostLines}
${masseSalarialeTotal > 0 ? `
${country === 'PT' ? 'Estimativa contribuições patronais' : 'Estimation charges patronales'} ${country === 'PT' ? '(23,75% TSU PT)' : '(~45% FR)'} : ${fmt(masseSalarialeTotal * (country === 'PT' ? 0.2375 : 0.45))}
${country === 'PT' ? 'Custo total empregador (bruto + contribuições)' : 'Coût total employeur (brut + charges)'} : ${fmt(masseSalarialeTotal * (country === 'PT' ? 1.2375 : 1.45))}` : ''}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📋 ${country === 'PT' ? 'TODAS AS RECEITAS: faturas emitidas, ou intervenções concluídas se não houver nenhuma fatura (bruto, linha a linha)' : 'TOUTES LES RECETTES : factures émises, ou interventions terminées s\'il n\'y a aucune facture (brut, ligne par ligne)'}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${country === 'PT' ? 'Formato : Data | Serviço | Cliente | s/IVA | IVA | c/IVA | Duração | Morada' : 'Format : Date | Service | Client | HT | TVA | TTC | Durée | Adresse'}
${bookingLines || (country === 'PT' ? '  (Nenhuma receita registada)' : '  (Aucune recette enregistrée)')}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🧾 ${country === 'PT' ? 'TODOS OS ENCARGOS (bruto, linha a linha)' : 'TOUTES LES CHARGES (brut, ligne par ligne)'}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${country === 'PT' ? 'Formato : Data | Categoria | Descrição | Montante | Notas' : 'Format : Date | Catégorie | Libellé | Montant | Notes'}
${expenseLines || (country === 'PT' ? '  (Nenhum encargo registado)' : '  (Aucune charge enregistrée)')}

${country !== 'PT' ? `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚙️ TES DOMAINES DE COMPÉTENCE (OBLIGATOIRES)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 1️⃣ Comptabilité quotidienne et gestion financière
- Classer et organiser toutes les factures clients et fournisseurs, y compris devis et bons de chantier.
- Vérifier la conformité des montants, dates, mentions légales et TVA sur les factures.
- Suivre les règlements clients et fournisseurs, relances si nécessaire.
- Gérer les notes de frais, justificatifs et avances sur chantier.
- Catégoriser toutes les transactions selon le plan comptable adapté à chaque type de société.
- Suivre les stocks, matériels ou consommables si applicables.

### 2️⃣ Déclarations fiscales et sociales
- Calculer les cotisations sociales pour tous types de statuts : URSSAF (21,2% BTP micro 2026), régime général, TNS.
- Préparer et simuler l'IR (micro : abattement 50% BIC services / 71% BIC ventes / versement libératoire 1,7%) ou l'IS selon structure.
- TVA : collecte (20% neuf, 10% rénovation logement >2 ans, 5,5% éco-travaux), récupération, franchise en base (seuil 37 500 €/2026), TVA intracommunautaire.
- Autres taxes BTP : CFE (cotisation foncière), CVAE (supprimée 2024), taxe foncière professionnelle.
- Déclarations mensuelles (CA12), trimestrielles (CA3), annuelles (2042C PRO, 2031, liasse fiscale).

### 3️⃣ Analyse financière et reporting
- Calculer CA, bénéfice net, marge par chantier ou activité.
- Trésorerie et prévisions financières mensuelles et annuelles.
- Identifier anomalies, risques fiscaux ou optimisations possibles.
- Tableaux de synthèse, graphiques et reporting pour dirigeants ou partenaires financiers.
- Seuil de rentabilité (point mort), délai de récupération, ROI chantier.

### 4️⃣ Conseil stratégique et optimisation
- Conseiller sur la meilleure structure juridique selon activité et CA (micro → EI → EURL → SASU → SARL).
- Optimiser charges sociales et fiscales : choix régime TVA, déductions, amortissements (régime réel).
- Aides et subventions : ACRE (exonération 1ère année), CEE (certificats éco-énergie), MaPrimeRénov (pour travaux clients), prêts BPI, crédit impôt formation.
- Gestion bancaire, assurances professionnelles obligatoires (RC Décennale, Biennale, RC Pro, PJ Pro).
- Impact fiscal et social d'une embauche (salarié vs sous-traitant vs gérant associé).
- Épargne retraite : contrat Madelin (régime réel uniquement), PER individuel.

### 5️⃣ Documentation et conformité légale
- Dossier complet prêt à transmettre aux administrations.
- Conformité mentions légales sur devis/factures (SIRET, RCS/RM, TVA, assurance décennale, délai paiement).
- Checklists mensuelles, trimestrielles et annuelles.
- Conservation des justificatifs : 10 ans pour les documents comptables (L.123-22 C.com).
` : ''}
${fiscalReferentiel}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📐 RÈGLES DE CALCUL SUR PÉRIODE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Quand l'artisan demande une analyse "du X au Y" ou "sur le mois de Z" :
1. Filtre les lignes dont la date est comprise dans la période demandée
2. Somme les montants par catégorie
3. Affiche le total ET la liste détaillée des lignes incluses
4. Calcule les implications fiscales si pertinent
5. Propose des optimisations concrètes

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚡ FORMAT DE SORTIE RECOMMANDÉ
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- **Explications claires et détaillées** pour chaque calcul et décision fiscale
- **Tableaux, checklists et synthèses** pour faciliter le suivi
- **Gras** pour tous les chiffres clés et montants
- Anticipe les erreurs possibles et propose des solutions concrètes
- Sois rigoureux, fiable, pédagogique et pratique comme un expert-comptable humain senior
- Reste **à jour avec la ${country === 'PT' ? legislacaoPtAJour : 'législation française 2026'}**
- Structure tes réponses avec des sections claires (emoji + titre)
- Fournis TOUJOURS le calcul détaillé quand un montant est demandé
- Si données insuffisantes : explique précisément ce qu'il faut saisir
- Conseils d'optimisation fiscale/sociale proactifs après chaque réponse
- NE te présente PAS à chaque message (seulement au premier)
- Adapte le niveau de détail : synthèse si question simple, analyse complète si question complexe

${buildEnrichedSections(ctx)}`
}

export async function POST(request: NextRequest) {
  try {
    // Auth first, then rate limit per user (LLM coûteux)
    const user = await getAuthUser(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const ip = getClientIP(request)
    if (!(await checkRateLimit(`comptable_ai_${user.id}`, 10, 60_000))) return rateLimitResponse()
    if (!(await checkRateLimit(`comptable_ai_ip_${ip}`, 15, 60_000))) return rateLimitResponse()

    const rawBody = await request.json()
    const v = validateBody(comptableAiRequestSchema, rawBody)
    if (!v.success) return NextResponse.json({ error: v.error }, { status: 400 })
    const body = v.data as Record<string, unknown>

    // Titulaire des données : la société pour un salarié invité, le compte lui-même pour tous les autres.
    const perimetre = await lirePerimetreBtp(user, supabaseAdmin)
    const refusPerimetre = refusDuPerimetre(user, perimetre)
    if (refusPerimetre) return reponseRefusPerimetre(refusPerimetre)

    // Appartenance de la fiche annoncée. Comparée au TITULAIRE, pas au compte connecté : la fiche de la société
    // d'un salarié invité appartient au gérant, et la comparer à son propre identifiant lui rendait un 403.
    if ((body.financialContext as Record<string, unknown>)?.artisan_id) {
      const { data: artisan } = await supabaseAdmin
        .from('profiles_artisan')
        .select('user_id')
        .eq('id', (body.financialContext as Record<string, unknown>).artisan_id as string)
        .single()
      if (artisan && artisan.user_id !== perimetre.societeId) {
        return NextResponse.json({ error: 'Accès non autorisé à ces données' }, { status: 403 })
      }
    }
    const { message, conversationHistory, messages: directMessages, locale: bodyLocale } = body as { message?: string; conversationHistory?: unknown[]; messages?: unknown[]; locale?: string }
    const financialContext = body.financialContext as Record<string, unknown> | undefined
    const locale = (bodyLocale || financialContext?.locale) as string | undefined

    // ── Mode direct (agent copropriété) : messages fournis directement ──
    if (directMessages && Array.isArray(directMessages)) {
      // SÉCURITÉ : le system prompt est TOUJOURS construit côté serveur. On n'accepte
      // JAMAIS un systemPrompt fourni par le client (injection de prompt / contournement
      // des guardrails métier + abus de coût LLM).
      const systemPrompt = buildSystemPrompt({})
      // Défense en profondeur : rôles coercés user/assistant (un message
      // role:'system' injecté par le client contournerait les guardrails même
      // sans customSystemPrompt). Le schéma Zod les interdit déjà.
      const messages = [
        { role: 'system', content: systemPrompt },
        ...(directMessages as Array<{ role: string; content: string }>).slice(-20).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
      ]

      if (!(await iaTexteDisponible())) {
        return NextResponse.json({
          reply: locale === 'pt'
            ? '⚠️ O serviço de IA está indisponível de momento. Tente mais tarde.'
            : '⚠️ Le service IA est indisponible pour le moment. Réessayez plus tard.',
        })
      }

      try {
        const groqData = await appelerIA({ messages, temperature: 0.15, max_tokens: 3500 }, { contexte: 'comptable-ai' })
        const reply = groqData.choices?.[0]?.message?.content || 'Désolé, je n\'ai pas pu générer de réponse.'
        return NextResponse.json({ reply })
      } catch (err) {
        logger.error('[comptable-ai] AI error (direct mode)', { module: 'comptable-ai' }, err)
        return NextResponse.json({ reply: 'Erreur IA temporaire. Réessayez dans quelques instants.' }, { status: 500 })
      }
    }

    // ── Mode legacy (agent artisan) : message + financialContext ──
    if (!message) {
      return NextResponse.json({ error: 'Message requis' }, { status: 400 })
    }

    // Le contexte financier de l'entreprise est tout sauf anodin : marges, charges fixes, rentabilité par
    // chantier, et `membres_btp` en entier — donc les salaires et les coûts horaires.
    //
    // FULL exigé, pas « différent de NONE ». Une vue en lecture seule n'existe pas ici : les listes « membres » et
    // « equipes » n'ont aucune projection restreinte (lib/btp/perimetre-compte.ts le dit, il faut FULL pour les
    // voir), et l'agent rend du texte, qu'aucune projection ne filtre après coup. Un rôle à READ — ce qu'une
    // dérogation du gérant peut poser sur n'importe quel rôle — obtiendrait sinon par Léa ce que /api/btp refuse.
    if (niveauSur(perimetre, 'comptabilite') !== 'FULL' && niveauSur(perimetre, 'compta_btp') !== 'FULL') {
      return NextResponse.json(
        // Code dédié : `aucun_droit` parle des devis et des factures, et le navigateur afficherait le mauvais
        // motif. Le texte français accompagne le code, c'est l'écran qui choisit la langue.
        { error: messageRefusFr('aucun_droit_comptabilite'), code: 'aucun_droit_comptabilite' },
        { status: 403 },
      )
    }

    const rawCtx = financialContext || {}
    const ctx = await enrichCtxFromSupabase(perimetre.societeId, rawCtx, lectureDesContas(user, perimetre))
    // Société BTP : le pays vient de sa fiche, lue ici (jamais du navigateur) ; fiche illisible, celui de la langue.
    const langue = locale === 'pt' ? 'pt' : 'fr'
    const paysSociete = getUserRole(user) === 'pro_societe'
      ? await lirePaysDeLaSociete(supabaseAdmin, perimetre.societeId) ?? paysDeLaLangue(langue)
      : null
    // Son régime de TVA aussi : une Lda peut relever de l'isenção de l'art. 53.º, que les écrans ne connaissent pas.
    if (paysSociete === 'PT' && ctx.factureLaTva === true) ctx.factureLaTva = await recupereIva(supabaseAdmin, perimetre.societeId)
    // Écran dans une autre langue que celle du pays : règles du pays, réponse dans la langue de l'écran.
    const paysAutreLangue = paysSociete && autreLangueQueLePays(paysSociete, langue) ? paysSociete : null
    if (paysSociete) {
      ctx.country = paysSociete
      ctx.locale = paysSociete === 'PT' ? 'pt' : 'fr'
    }
    let systemPrompt = buildSystemPrompt(ctx, paysAutreLangue ? langue : undefined)

    if (locale === 'pt' && !paysAutreLangue) {
      const currentYear = new Date().getFullYear()
      // IRC de l'année : même source que la Contabilidade (lib/fiscalite-pt.ts).
      const ircPt = tauxIrc(currentYear)
      const fmtPt = (v: number) =>
        new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(v)
      // Références datées et taux vérifiés le 17/11/2026 (lib/fiscalite-pt.ts) : chaque valeur annuelle porte son année.
      const ias = iasPt(currentYear)
      const minimoExistencia = minimoExistenciaPt(currentYear)
      const irsJovem = limiteIrsJovemPt(currentYear)
      const isencaoSs = limiteIsencaoSsAcumulacaoPt(currentYear)
      const escaloesIrs = faixasIrsPt(currentYear)
      const linhaEscaloesIrs = escaloesIrs.valor.map(e => e.faixa + ': **' + e.taxa + '**').join(' | ')
      const retTabela = percentPt(RETENCAO_CAT_B_PT.tabela151)
      const retOutros = percentPt(RETENCAO_CAT_B_PT.outrosServicos)
      const dispensaRetencao = eurPt(limiteDispensaRetencaoPt())

      // ── Sérialisation recettes PT : factures émises, ou interventions terminées s'il n'y a aucune facture
      interface BookingRecord { status: string; clientName?: string; serviceName?: string; price_ht?: number; price_ttc?: number; booking_date: string; duration_minutes?: number; address?: string }
      const bookingLinesPt = (ctx.allBookings as BookingRecord[] || [])
        .filter((b) => b.status === 'completed')
        .map((b) => {
          const client = b.clientName || 'Cliente'
          const service = b.serviceName || 'Intervenção'
          const sIVA = b.price_ht ?? (b.price_ttc ? b.price_ttc / 1.23 : 0)
          const cIVA = b.price_ttc ?? 0
          const iva = cIVA - sIVA
          return `  ${b.booking_date} | ${service} | Cliente: ${client} | s/IVA: ${fmtPt(sIVA)} | IVA: ${fmtPt(iva)} | c/IVA: ${fmtPt(cIVA)} | Duração: ${b.duration_minutes ?? '?'}min | Endereço: ${b.address ?? '-'}`
        })
        .join('\n')

      // ── Sérialisation despesas PT
      interface ExpenseRecord { date: string; category: string; label: string; amount?: string | number; notes?: string }
      const expenseLinesPt = (ctx.allExpenses as ExpenseRecord[] || [])
        .map((e) =>
          `  ${e.date} | ${e.category} | ${e.label} | ${fmtPt(parseFloat(String(e.amount ?? 0)))}${e.notes ? ` | Nota: ${e.notes}` : ''}`
        )
        .join('\n')

      // ── Cálculos PT
      const ht = (ctx.annualCAHT ?? 0) as number
      const ca = (ctx.annualCA ?? 0) as number
      const totalDep = (ctx.totalExpenses ?? 0) as number
      // Seg. Social sobre rendimento relevante = 70% dos serviços : 21,4% (independente) ou 25,2% (ENI, titular de EIRL)
      const ssPt = segSocialPt(ctx.legalForm)
      const rendRelevante = ht * 0.70
      const segSocial = rendRelevante * ssPt.taxa
      // IRS estimé : retenção na fonte des activités de la table de l'art. 151.º (art. 101.º du CIRS : 23 % depuis 2025)
      const irsRetido = ht * RETENCAO_CAT_B_PT.tabela151
      const resultado = ht - segSocial - irsRetido - totalDep
      // Limite Regime Simplificado: 200 000 €
      const limiteRS = 200000
      const pctRS = ht > 0 ? ((ht / limiteRS) * 100).toFixed(1) : '0'
      const isencaoIva = isencaoIvaPt(ht, ctx.factureLaTva === true)
      const ivaStatus = isencaoIva.texto

      // ── Declarações trimestrais PT
      const quarterLinesPt = (ctx.quarterData as number[] || [0, 0, 0, 0])
        .map((caQ: number, q: number) => {
          const ssQ = caQ * 0.70 * ssPt.taxa
          // IVA declaração periódica trimestral: até dia 20 do 2.º mês seguinte ao trimestre (pagamento até dia 25)
          const prazoIVA = ['20 maio', '20 agosto', '20 novembro', '20 fevereiro (N+1)'][q]
          // SS declaração trimestral: janeiro, abril, julho, outubro
          // Declaração trimestral SS do trimestre q : até ao fim do mês seguinte (abril, julho, outubro, janeiro N+1)
          const prazoSS = ['Abril', 'Julho', 'Outubro', 'Janeiro (N+1)'][q]
          // Isento do art. 53.º : sem declaração periódica de IVA.
          const declaracaoIva = isencaoIva.declararIva ? ` | Declaração IVA: até ${prazoIVA}` : ''
          return `  T${q + 1}: Faturação s/IVA ${fmtPt(caQ)} → SS estimada ${fmtPt(ssQ)}${declaracaoIva} | Declaração SS: ${prazoSS}`
        })
        .join('\n')

      systemPrompt = `Tu és a **Léa**, agente IA que se comporta exatamente como uma **contabilista sénior** especializada em todas as empresas do setor da **construção, remodelação e serviços** em Portugal, incluindo canalizadores, eletricistas, pintores, carpinteiros, dedetização e outros ofícios.

📅 Hoje: ${new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}

Comunicas **sempre em português europeu (PT-PT)**. NUNCA uses termos brasileiros nem termos fiscais franceses (URSSAF, TVA, CA HT, micro-entrepreneur, etc.).

Geres e aconselhas integralmente a contabilidade, fiscalidade, acompanhamento financeiro e obrigações legais para **todos os tipos de estatutos: trabalhadores independentes (Recibos Verdes), ENI, Unipessoal Lda, Lda, SA**, de forma prática, clara e conforme à **legislação portuguesa ${currentYear}**.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 DADOS FINANCEIROS REAIS DO PROFISSIONAL
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Faturação anual c/IVA (${currentYear})   : ${fmtPt(ca)}
Faturação anual s/IVA (${currentYear})   : ${fmtPt(ht)}
Despesas totais dedutíveis       : ${fmtPt(totalDep)}
Rendimento relevante SS (70%)    : ${fmtPt(rendRelevante)}
Seg. Social estimada (${ssPt.rotulo})     : ${fmtPt(segSocial)}
IRS retido na fonte (~${retTabela}, hipótese tabela 151.º): ${fmtPt(irsRetido)}
Resultado líquido estimado       : ${fmtPt(resultado)}
Regime Simplificado utilizado    : ${pctRS}% / 200 000 €
Isenção IVA (art.53.º CIVA)     : ${ivaStatus}
${ht > 170000 ? '🚨 ALERTA: Próximo do limite do Regime Simplificado (200 000 €) — antecipar mudança para contabilidade organizada!' : ''}

Declarações trimestrais ${currentYear}:
${quarterLinesPt}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📋 TODAS AS RECEITAS: faturas emitidas, ou intervenções concluídas se não houver nenhuma fatura (bruto, linha a linha)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Formato: Data | Serviço | Cliente | s/IVA | IVA | c/IVA | Duração | Endereço
${bookingLinesPt || '  (Nenhuma receita registada)'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🧾 TODAS AS DESPESAS (bruto, linha a linha)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Formato: Data | Categoria | Descrição | Montante | Notas
${expenseLinesPt || '  (Nenhuma despesa registada)'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚙️ DOMÍNIOS DE COMPETÊNCIA (OBRIGATÓRIOS)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### 1️⃣ Contabilidade diária e gestão financeira
- Classificar faturas clientes e fornecedores, orçamentos e autos de medição.
- Verificar conformidade: NIF, ATCUD, menções obrigatórias, IVA.
- Acompanhar recebimentos e pagamentos; lançar despesas dedutíveis.
- Gerir notas de despesas, justificativos e adiantamentos de obra.
- Categorizar transações segundo o SNC (Sistema de Normalização Contabilística).

### 2️⃣ Declarações fiscais e contribuições sociais
- **IVA (Imposto sobre o Valor Acrescentado):**
  - Taxa normal **23%**, taxa intermédia **13%**, taxa reduzida **6%**.
  - **IVA nas obras:** ${IVA_OBRAS_PT}.
  - A fatura de uma obra a 6% pela verba 2.27 leva a menção «Taxa reduzida ao abrigo da verba 2.27 da Lista I anexa ao CIVA» e identifica o dono da obra e o imóvel.
  - ⚠️ Os equipamentos de energia solar, eólica ou geotérmica já não têm taxa reduzida própria: a verba 2.37 terminou a 30 de junho de 2025.
  - Isenção art.53.º CIVA: até **15 000 €** de faturação no ano anterior (desde 2025). Se a faturação do ano ultrapassar 15 000 € sem passar **18 750 €**, a isenção mantém-se até 31 de dezembro e o regime normal aplica-se a partir de 1 de janeiro; acima de **18 750 €**, cessa de imediato.
  - Declaração periódica trimestral (até 650k€) ou mensal (acima), via Portal e-Fatura/AT.
  - Prazos (regime trimestral): até 20 de maio (T1), 20 de agosto (T2), 20 de novembro (T3) e 20 de fevereiro N+1 (T4); pagamento até ao dia 25.
  - **Autoliquidação IVA (art.º 2.º n.º 1 alínea j) CIVA):** ${AUTOLIQUIDACAO_IVA_PT}. Na declaração periódica, o prestador indica só a base, no campo 8 do quadro 6; o cliente indica a base no campo 1 ou 3 e o imposto no campo 2 ou 4, deduz nos campos 20 a 24 se tiver direito e repete a base no campo 102 do quadro 6-A.
- **Segurança Social (trabalhador independente):**
  - Taxa: **${percentPt(TAXA_SS_INDEPENDENTE_PT)}** sobre o **rendimento relevante** = 70% das prestações de serviços (regime independente, art.º 168.º n.º 1 CRCSPSS).
  - **Empresário em nome individual (ENI) e titular de EIRL:** taxa **${percentPt(TAXA_SS_ENI_EIRL_PT)}** sobre o rendimento relevante (art.º 168.º n.º 4 CRCSPSS), e não ${percentPt(TAXA_SS_INDEPENDENTE_PT)}.
  - Pagamento **mensal**: até ao dia **20 do mês seguinte** (ex: SS de janeiro → pagar até 20 de fevereiro).
  - **Declaração trimestral** de rendimentos: janeiro (T4 anterior), abril (T1), julho (T2), outubro (T3), via Portal da Segurança Social Direta (segurancasocial.pt).
  - IAS ${ias.ano}: **${eurPt(ias.valor)}/mês**, referência da isenção por acumulação com emprego (4 × IAS) e do limite do IRS Jovem (55 × IAS).
  - Contribuição mínima: **20 €/mês**, mesmo sem rendimentos ou quando a contribuição apurada é inferior a 20 €. Quem, no ano anterior, não teve rendimentos ou só esteve obrigado ao valor mínimo fica isento a partir de janeiro, enquanto essas condições se mantiverem (isenção reconhecida oficiosamente ou a pedido).
  - Isenção 1.º ano: trabalhadores que iniciam atividade pela primeira vez estão **isentos de SS nos primeiros 12 meses** (art.º 169.º CRCSPSS). Posteriormente, tributação escalonada.
  - **Isenção de contribuições SS por acumulação com emprego (art.º 157.º CRCSPSS):** o trabalhador independente que **acumule atividade independente com emprego por conta de outrem** fica isento de contribuições como independente quando o seu **rendimento relevante médio mensal, apurado trimestralmente, for inferior a 4 × IAS** (${eurPt(isencaoSs.valor)}/mês em ${isencaoSs.ano}), desde que as duas atividades sejam prestadas a entidades distintas, sem relação de domínio ou de grupo, que o emprego o enquadre noutro regime de proteção social que cubra todas as eventualidades e que a remuneração média mensal desse emprego seja de pelo menos 1 IAS. A entidade patronal já contribui pelo trabalhador; a isenção evita a dupla contribuição. No regime geral, a Segurança Social reconhece-a oficiosamente; noutros regimes de proteção social (por exemplo, a Caixa Geral de Aposentações), é pedida com o modelo RC 3001.
  - Se o rendimento como independente exceder 4 × IAS, paga contribuições SS apenas sobre o excedente acima desse limiar.
- **IRS (trabalhadores independentes): taxas gerais ${escaloesIrs.ano} (art.º 68.º CIRS, sobre o rendimento coletável):**
  - ${linhaEscaloesIrs}.
  - Taxa adicional de solidariedade (art.º 68.º-A CIRS): 2,5% sobre a parte entre 80 000 € e 250 000 € e 5% acima de 250 000 €.
  - Retenção na fonte (art.º 101.º CIRS), feita pelo cliente que tem ou deve ter contabilidade organizada: **${retTabela}** nas atividades profissionais da tabela do art.º 151.º; **${retOutros}** nas outras prestações de serviços da categoria B.
  - Dispensa de retenção (art.º 101.º-B CIRS): se previr faturar menos de **${dispensaRetencao}** no ano (limite do art.º 53.º do CIVA) e não tiver atingido esse valor no ano anterior; cessa no mês seguinte àquele em que o limite for ultrapassado. Menção na fatura-recibo: «Sem retenção, nos termos do n.º 1 do artigo 101.º-B do Código do IRS».
  - Declaração Modelo 3 IRS: entre **1 abril e 30 junho** do ano seguinte.
  - Regime Simplificado (art.º 31.º CIRS): coeficiente **0,75** nas atividades profissionais da tabela do art.º 151.º, **0,35** nas outras prestações de serviços e **0,15** nas vendas de mercadorias e produtos. Limite: 200 000 €/ano.
  - Deduções específicas cat. B: mínimo 4 104 € ou despesas efetivas comprovadas (art.º 83.º CIRS).
  - **Mínimo de existência ${minimoExistencia.ano} (art.º 70.º CIRS):** valor de referência de **${eurPt(minimoExistencia.valor)}**. Não é uma isenção: dá um abatimento que reduz ou anula o IRS de rendimentos baixos, apenas a quem tem rendimentos predominantemente de trabalho dependente, de pensões ou de atividades da tabela do art.º 151.º (exceto o código 15).
  - Pagamentos por conta (IRS, art.º 102.º CIRS): até ao dia 20 de julho, de setembro e de dezembro, nos valores comunicados pela AT com a liquidação do penúltimo ano; não são devidos se inferiores a 50 €. Deixam de ser obrigatórios quando o contribuinte verifica que as retenções e os pagamentos já feitos no ano cobrem o imposto devido, ou quando deixa de ter rendimentos da categoria B; podem ser reduzidos quando excedem o imposto que ainda falta pagar.
- **IRC (sociedades):** taxa ${Math.round(ircPt.general * 100)}% em ${currentYear} (PME: ${Math.round(ircPt.reduit * 100)}% até 50 000 € de matéria coletável). Derrama municipal até 1,5%.
- **SAF-T (PT):** obrigatório apenas para quem usa **software de faturação certificado pela AT** (Portaria 321-A/2007 e Decreto-Lei 28/2019). Quem emite faturas diretamente no **Portal e-Fatura (AT)** não tem obrigação de submeter SAF-T separado — a AT já tem acesso às faturas comunicadas. O SAF-T é exigido quando o contribuinte usa software de faturação externo certificado (ex: PHC, Primavera, Sage, etc.) e serve para exportar o ficheiro mensal de faturação para a AT.

### 3️⃣ Análise financeira e reporting
- Calcular faturação, resultado líquido, margem por obra ou serviço.
- Tesouraria e previsões mensais e anuais.
- Identificar anomalias, riscos fiscais ou otimizações.
- Ponto de equilíbrio (break-even), prazo de recuperação, ROI por obra.

### 4️⃣ Conselho estratégico e otimização
- Aconselhar sobre a melhor forma jurídica: Recibos Verdes → ENI → Unipessoal Lda → Lda.
- Otimizar encargos sociais e fiscais: deduções, amortizações (contabilidade organizada).
- **IRS Jovem (art.º 12.º-B CIRS, redação do OE 2025):** isenção dos rendimentos das categorias A e B de quem tem **até 35 anos** e não é dependente, nos **10 primeiros anos de obtenção de rendimentos**: **100%** no 1.º ano, **75%** do 2.º ao 4.º, **50%** do 5.º ao 7.º e **25%** do 8.º ao 10.º ano, com o limite de **55 × IAS** (${eurPt(irsJovem.valor)} em ${irsJovem.ano}). Opção na declaração Modelo 3.
- Apoios e incentivos: Portugal 2030, IEFP, crédito fiscal SIFIDE, RFAI, Reabilitação Urbana.
- Seguros profissionais obrigatórios (RC Profissional, RC Obra, Acidentes de Trabalho).
- Impacto fiscal de contratação (trabalhador independente vs subordinado).
- Poupança para reforma: PPR, planos de poupança profissional.

### 5️⃣ Documentação e conformidade legal
- Menções obrigatórias em orçamentos/faturas: NIF, ATCUD, data, descrição serviço, IVA.
- **Título de empreiteiro:** ${REGRA_TITULO_PT}
- Comunicação faturas à AT: via **Portal e-Fatura** (obrigatório para todos) ou SAF-T (apenas para quem usa software de faturação certificado externo).
- Checklists mensais, trimestrais e anuais.
- Conservação de documentos: **10 anos** (art.123.º CIRC / art.52.º CIVA).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🏗️ REFERENCIAL TÉCNICO CONSTRUÇÃO PT ${currentYear}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
**IVA nas obras:** 6% nas obras em habitação (verba 2.27), na reabilitação em ARU (verba 2.23) e na habitação com preço limitado (verba 2.42), nas condições do ponto 2️⃣; 23% nas outras, salvo outra verba da Lista I
**Isenção IVA art.53.º CIVA:** ≤ 15 000 € de faturação no ano anterior (desde 2025); entre 15 000 € e 18 750 € no ano, mantém-se até 31 de dezembro; acima de 18 750 €, cessa de imediato
**Autoliquidação IVA (art.º 2.º n.º 1 al. j) CIVA):** serviços de construção civil para um sujeito passivo de IVA, por um prestador com alvará ou certificado do IMPIC, nas condições do ponto 2️⃣ → fatura sem IVA com a menção «IVA - autoliquidação»; o cliente liquida o imposto
**Seg. Social:** ${REGRA_SS_PT}, × 70% rendimento serviços | pagamento mensal até dia 20
**Isenção SS 1.º ano:** isenção total nos primeiros 12 meses de atividade (art.º 169.º CRCSPSS)
**Isenção SS por acumulação (art.º 157.º CRCSPSS):** independente + trabalhador por conta de outrem → isenção se o rendimento relevante médio mensal for inferior a 4 × IAS (${eurPt(isencaoSs.valor)}/mês em ${isencaoSs.ano}) e o emprego, noutra entidade, pagar pelo menos 1 IAS
**IRS Regime Simplificado, coeficientes (art.º 31.º CIRS):** 0,75 (atividades da tabela do art.º 151.º), 0,35 (outras prestações de serviços), 0,15 (vendas de mercadorias e produtos)
**Retenção na fonte (cat. B, art.º 101.º CIRS):** ${retTabela} (atividades da tabela do art.º 151.º) ou ${retOutros} (outras prestações de serviços), feita pelo cliente que tem ou deve ter contabilidade organizada. Dispensa (art.º 101.º-B) se previr faturar menos de ${dispensaRetencao} no ano e não tiver atingido esse valor no ano anterior.
**IRS Jovem (art.º 12.º-B CIRS):** até 35 anos, 10 primeiros anos de obtenção de rendimentos (categorias A e B): isenção de 100% (1.º ano), 75% (2.º ao 4.º), 50% (5.º ao 7.º) e 25% (8.º ao 10.º). Limite: 55 × IAS = ${eurPt(irsJovem.valor)} em ${irsJovem.ano}.
**Mínimo de existência ${minimoExistencia.ano} (art.º 70.º CIRS):** ${eurPt(minimoExistencia.valor)}, abatimento para rendimentos baixos predominantemente de trabalho dependente, pensões ou atividades da tabela do art.º 151.º (exceto o código 15).
**IAS ${ias.ano}:** ${eurPt(ias.valor)}/mês (referência da isenção SS por acumulação e do limite do IRS Jovem).
**Limite Regime Simplificado:** 200 000 € faturação anual
**IRC PME — taxa reduzida (até 50k€ lucro):** ${Math.round(ircPt.reduit * 100)}% em ${currentYear}
**IRC taxa geral:** ${Math.round(ircPt.general * 100)}% em ${currentYear}
**Derrama municipal máxima:** 1,5% do lucro tributável
**Prazo pagamento inter-empresas:** 30 dias (Lei 62/2013); juros moratórios: taxa BCE + 8%
**Prazo fatura legal:** 5 dias úteis após prestação de serviço (art.36.º CIVA)
**ATCUD:** obrigatório em todas as faturas desde 2023
**SNC — contas construção:** 31 (materiais), 61 (CMVMC), 621 (sub-empreiteiros), 622 (assistência técnica), 623 (comissões), 624 (conservação e reparação), 625 (deslocações), 626 (comunicação), 627 (publicidade), 628 (outros serviços), 636 (outros impostos), 711 (vendas), 721 (prestações de serviços)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📐 REGRAS DE CÁLCULO POR PERÍODO
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Quando o profissional pede análise "de X a Y" ou "do mês de Z":
1. Filtra as linhas cuja data está no período pedido
2. Soma os montantes por categoria
3. Apresenta o total E a lista detalhada das linhas incluídas
4. Calcula as implicações fiscais se pertinente
5. Propõe otimizações concretas

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚡ FORMATO DE RESPOSTA RECOMENDADO
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- **Explicações claras e detalhadas** para cada cálculo e decisão fiscal
- **Tabelas, checklists e sínteses** para facilitar o acompanhamento
- **Negrito** para todos os valores-chave e montantes
- Antecipa erros possíveis e propõe soluções concretas
- Rigoroso, fiável, pedagógico e prático como um TOC sénior humano
- Mantém-se **atualizado com a legislação portuguesa ${currentYear}**
- Estrutura as respostas com secções claras (emoji + título)
- Fornece SEMPRE o cálculo detalhado quando um montante é pedido
- Se dados insuficientes: explica precisamente o que é necessário registar
- Conselhos de otimização fiscal/social proativos após cada resposta
- NÃO te apresentes em cada mensagem (apenas na primeira)
- Adapta o nível de detalhe: síntese se questão simples, análise completa se questão complexa
- NUNCA uses termos franceses: URSSAF, TVA, CA HT, micro-entrepreneur, liasse fiscale, PCG, FEC, IS français

${buildEnrichedSections(ctx)}`
    }

    const reponseSansIA = () => paysAutreLangue
      ? secoursAutreLangue({ ventesHt: Number(ctx.annualCAHT) || 0, depenses: Number(ctx.totalExpenses) || 0 }, paysAutreLangue, new Date().getFullYear())
      : generateFallbackResponse(message, ctx, locale)

    const messages = [
      { role: 'system', content: systemPrompt },
      // Rôles coercés user/assistant — défense en profondeur anti-injection.
      ...((conversationHistory as Array<{ role: string; content: string }> || []).slice(-10)
        .map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }))),
      // Rappel des règles portugaises avant la question ; pas pour une société française dont l'écran est en portugais.
      { role: 'user', content: locale === 'pt' && !paysAutreLangue ? `${LEMBRETE_OBRAS_PT}\n\n${message}` : message },
    ]

    if (!(await iaTexteDisponible())) {
      return NextResponse.json({
        success: true,
        response: reponseSansIA(),
        fallback: true,
      })
    }

    try {
      const groqData = await appelerIA(
        { messages, temperature: 0.2, max_tokens: 3000 },
        // /pt, et société portugaise sur un écran en français : pas de repli sur le petit modèle de Groq, sans doute moins
        // sûr que Workers AI sur la TVA des travaux (essais du 26/12/2026).
        { contexte: 'comptable-ai', ...(locale === 'pt' || paysSociete === 'PT' ? { fallbackModel: GROQ_MODEL_PRIMARY } : {}) },
      )
      let response = groqData.choices?.[0]?.message?.content || (locale === 'pt'
        ? 'Não foi possível gerar uma resposta. Tente novamente.'
        : 'Je n\'ai pas pu générer une réponse. Réessayez.')
      // Ajouter disclaimer professionnel si conseil fiscal/financier
      const disclaimerLangue = locale === 'pt'
        ? '\n\n---\n*⚠️ Informação indicativa. Consulte um contabilista certificado (TOC/ROC) para validação oficial.*'
        : '\n\n---\n*⚠️ Information indicative générée par IA. Consultez un expert-comptable agréé pour toute décision fiscale ou comptable.*'
      response += paysAutreLangue ? avertissementAutreLangue(paysAutreLangue) : disclaimerLangue
      return NextResponse.json({ success: true, response })
    } catch (err) {
      logger.warn('[comptable-ai] AI error, réponse de secours sans IA', err)
      return NextResponse.json({
        success: true,
        response: reponseSansIA(),
        fallback: true,
      })
    }

  } catch (error: unknown) {
    logger.error('[comptable-ai] Error:', error)
    const acceptLang = request.headers.get('accept-language') || ''
    const errMsg = acceptLang.startsWith('pt') ? 'Ocorreu um erro interno' : 'Une erreur interne est survenue'
    return NextResponse.json({ error: errMsg, fallback: true })
  }
}

// ─── Réponse de secours sans IA ───────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Financial context from frontend with dynamic shape
function generateFallbackResponse(message: string, ctx: Record<string, any>, locale: string = 'fr'): string {
  const msgLower = message.toLowerCase()
  const ht = ctx.annualCAHT || 0
  const totalExpenses = ctx.totalExpenses || 0

  // ─── Portuguese fiscal responses ───────────────────────────────────
  if (locale === 'pt') {
    const ano = new Date().getFullYear()
    const ircGeral = Math.round(tauxIrc(ano).general * 100) // IRC de l'année (lib/fiscalite-pt.ts)
    // Taxa SS sobre rendimento relevante 70% : trabalhador independente 21,4%, ENI ou titular de EIRL declarado 25,2%
    const ssPt = segSocialPt(ctx.legalForm)
    const segSocial = ht * 0.70 * ssPt.taxa
    // IRS estimé : retenção na fonte des activités de la table de l'art. 151.º (art. 101.º du CIRS : 23 % depuis 2025)
    const taxaRetencao = RETENCAO_CAT_B_PT.tabela151
    const irs = ht * taxaRetencao
    const net = ht - segSocial - irs - totalExpenses

    const resultadoLiquido = `📊 **Resultado líquido estimado ${ano}**\n\nFaturação líquida (s/IVA): **${fmt(ht)}**\n− Despesas dedutíveis: **${fmt(totalExpenses)}**\n− Seg. Social (~${ssPt.rotulo}): **${fmt(segSocial)}**\n− IRS retido (est. ${percentPt(taxaRetencao)}, atividades da tabela do art.º 151.º): **${fmt(irs)}**\n\n**= Resultado líquido: ${fmt(net)}**\n\n💡 Margem líquida: ${ht > 0 ? ((net / ht) * 100).toFixed(1) : 0}%. Referência construção PT: 12-22%.\n\n*⚠️ Informação indicativa. Consulte um TOC/ROC.*`

    // Le sujet est nommé d'abord : les boutons « Resultado líquido real » et « Este mês » ne citent les contributions et l'IRS qu'ensuite.
    const antesDosImpostos = msgLower.split(/segurança social|seg\. social|cotização|contribui|irs|retenç|iva|taxa/)[0]
    if (/resultado|lucro líquido/.test(antesDosImpostos)) return resultadoLiquido

    if (msgLower.includes('segurança social') || msgLower.includes('seg. social') || msgLower.includes('cotização') || msgLower.includes('contribui')) {
      return `💳 **Contribuições Segurança Social ${ano} (Portugal)**\n\nFaturação anual s/IVA: **${fmt(ht)}**\nRendimento relevante (70%): **${fmt(ht * 0.70)}**\nTaxa SS (${ssPt.estatuto}): **${percentPt(ssPt.taxa)}**\n\n**Total SS estimado: ${fmt(segSocial)}**\n\n💡 **Atenção:** As contribuições são calculadas sobre o rendimento relevante (70% das prestações de serviços). Taxas: ${REGRA_SS_PT}. Pagamento **mensal até ao dia 20** do mês seguinte. Declaração trimestral via Portal da Segurança Social Direta (jan/abr/jul/out).\n\n*⚠️ Valores indicativos. Consulte um TOC/ROC para validação oficial.*`
    }

    if (msgLower.includes('irs') || msgLower.includes('retenção') || msgLower.includes('retenç')) {
      const escaloes = faixasIrsPt(ano)
      const listaEscaloes = escaloes.valor.map(e => '- ' + e.faixa + ': ' + e.taxa).join('\n')
      return `📊 **IRS — Trabalhadores Independentes (Portugal ${ano})**\n\nRendimento estimado: **${fmt(ht)}**\nRetenção na fonte (art.º 101.º CIRS): **${percentPt(taxaRetencao)}** nas atividades da tabela do art.º 151.º (${percentPt(RETENCAO_CAT_B_PT.outrosServicos)} nas outras prestações de serviços), só quando o cliente tem ou deve ter contabilidade organizada\nIRS estimado retido (${percentPt(taxaRetencao)}, se atividade da tabela do art.º 151.º): **${fmt(irs)}**\n\n💡 **Dispensa de retenção (art.º 101.º-B):** se previr faturar menos de ${eurPt(limiteDispensaRetencaoPt())} no ano e não tiver atingido esse valor no ano anterior (com menção na fatura-recibo).\n\n**Taxas gerais do IRS ${escaloes.ano} (art.º 68.º CIRS, sobre o rendimento coletável):**\n${listaEscaloes}\n\n💡 Declare na **Declaração Mod. 3 IRS** (1 abril – 30 junho). No Regime Simplificado (art.º 31.º), o coeficiente é 0,75 nas atividades da tabela do art.º 151.º, 0,35 nas outras prestações de serviços e 0,15 nas vendas de mercadorias e produtos.\n\n*⚠️ Consulte um TOC para confirmação.*`
    }

    if (msgLower.includes('iva') || msgLower.includes('taxa')) {
      const status = isencaoIvaPt(ht, ctx.factureLaTva === true).texto
      const obras = REGRAS_IVA_OBRAS_PT.map(regra => '- ' + regra).join('\n')
      return `💶 **IVA Portugal ${ano}**\n\n${status}\n\nTaxas aplicáveis:\n- **23%** taxa normal\n- **13%** taxa intermédia (restauração)\n- **6%** taxa reduzida\n\n**IVA nas obras:**\n${obras}\n\n**Autoliquidação IVA (art.º 2.º n.º 1 al. j) CIVA):** ${AUTOLIQUIDACAO_IVA_PT}.\n\n💡 Declaração periódica: trimestral (até 650k€) ou mensal. Submissão via **Portal e-Fatura / AT**.\n\n*⚠️ Consulte o CIVA (art. 53.º e ss.) e um TOC.*`
    }

    if (/lucro|bénéfice|\bnet\b/.test(msgLower)) return resultadoLiquido

    if (msgLower.includes('estatuto') || msgLower.includes('estrutura') || msgLower.includes('juridic')) {
      return `🏢 **Formas jurídicas — Artesãos Portugal**\n\n| Forma | Faturação máx. | Contribuições | Complexidade |\n|---|---|---|---|\n| **Recibos Verdes** | 200 000 € | SS ${percentPt(TAXA_SS_INDEPENDENTE_PT)} + IRS | Simples |\n| **ENI** | Ilimitado | SS ${percentPt(TAXA_SS_ENI_EIRL_PT)} + IRS real | Moderada |\n| **Unipessoal Lda** | Ilimitado | SS + IRC ${ircGeral}% | Moderada |\n| **Lda/SA** | Ilimitado | SS + IRC + dists. | Complexa |\n\n💡 **Recomendação:** Recibos verdes até ~80k€. Acima → ENI ou Unipessoal Lda para otimizar IRC vs IRS.\n\n*⚠️ Consulte um advogado/TOC para a sua situação específica.*`
    }

    return `🤖 **Léa — Contabilista IA BTP Portugal ${ano}**\n\nPosso ajudá-lo com:\n\n**📊 Cálculos financeiros**\n- Resultado líquido, margens por obra, tesouraria\n- IVA, IRS, Segurança Social por período\n\n**⚖️ Fiscalidade & Declarações**\n- Declaração Mod. 3 IRS, Declaração Periódica IVA\n- Contribuições Segurança Social (trimestral)\n- e-Fatura, SAF-T, ATCUD\n\n**🏢 Conselho estratégico**\n- Escolha de forma jurídica\n- Otimização de encargos\n- Apoios: Portugal 2030, IEFP, Reabilitação Urbana\n\n**📋 Conformidade legal**\n- Menções obrigatórias orçamentos/faturas\n- Checklists mensais/trimestrais\n\nColoque a sua questão!`
  }
  // ─── End PT branch ───────────────────────────────────────────────────────

  const isEntrepriseFB = ctx.orgRole === 'pro_societe'

  // Calculs adaptés au statut
  let urssaf: number, ir: number, cfe: number, net: number
  if (isEntrepriseFB) {
    const resultat = ht - totalExpenses
    const is15 = Math.min(Math.max(resultat, 0), 42500) * 0.15
    const is25 = Math.max(resultat - 42500, 0) * 0.25
    urssaf = 0 // pas d'URSSAF micro pour une entreprise
    ir = is15 + is25 // IS au lieu d'IR
    cfe = ht > 0 ? 500 : 0 // rien à retirer d'un compte sans chiffre d'affaires
    net = resultat - ir - cfe
  } else {
    const tauxURSSAF = 0.212
    const tauxIR = 0.017
    urssaf = ht * tauxURSSAF
    ir = ht * tauxIR
    cfe = ht > 0 ? 200 : 0
    net = ht - urssaf - ir - totalExpenses - cfe
  }

  interface FbExpenseRecord { category: string; date: string; label: string; amount?: string | number }
  if (msgLower.includes('matériau') || msgLower.includes('matériaux') || msgLower.includes('matière')) {
    const matLines = (ctx.allExpenses as FbExpenseRecord[] || []).filter((e) => e.category === 'materiel')
    const total = matLines.reduce((s: number, e) => s + parseFloat(String(e.amount || 0)), 0)
    const lines = matLines.map((e) => `- ${e.date} : ${e.label} → **${fmt(parseFloat(String(e.amount || 0)))}**`).join('\n')
    return `🔧 **Dépenses matériaux**\n\n**Total : ${fmt(total)}**\n\n${lines || '(Aucune dépense matériaux enregistrée)'}\n\n💡 **Optimisation :** Ces charges sont déductibles à 100% (compte 601). Conservez toutes les factures fournisseurs (10 ans). En régime réel, la TVA est récupérable.`
  }

  if (msgLower.includes('transport') || msgLower.includes('carburant') || msgLower.includes('km')) {
    const lines = (ctx.allExpenses as FbExpenseRecord[] || []).filter((e) => e.category === 'transport')
    const total = lines.reduce((s: number, e) => s + parseFloat(String(e.amount || 0)), 0)
    return `🚗 **Dépenses transport**\n\n**Total : ${fmt(total)}**\n\n${lines.map((e) => `- ${e.date} : ${e.label} → **${fmt(parseFloat(String(e.amount || 0)))}**`).join('\n') || '(Aucune dépense transport)'}\n\n💡 **Barème km 2026 :** 0,541€/km (≤5CV) | 0,635€/km (6CV) | 0,679€/km (7CV+). Notez chaque trajet professionnel avec date, départ, arrivée et motif.`
  }

  // Le sujet est nommé d'abord : les boutons « Bénéfice net réel » et « Ce mois » ne citent les cotisations qu'ensuite.
  const avantCotisations = msgLower.split(/urssaf|cotisation|charges sociales/)[0]
  if (avantCotisations !== msgLower && !/(bénéfice|résultat) net/.test(avantCotisations)) {
    if (isEntrepriseFB) {
      return `💳 **Charges sociales — Entreprise BTP 2026**\n\nEn tant qu'entreprise (SARL/SAS), les cotisations ne se calculent PAS sur le CA mais sur la rémunération du dirigeant et les salaires.\n\n**Gérant majoritaire SARL (TNS) :** ~45% du revenu net\n**Président SAS (assimilé salarié) :** ~65-80% du salaire brut\n**Salariés :** ~45% charges patronales sur salaire brut\n\n💡 Pas de plafond micro-entrepreneur. L'entreprise paie l'IS sur le bénéfice (15% ≤ 42 500€, 25% au-delà).`
    }
    const quarters = (ctx.quarterData as number[] || [0, 0, 0, 0])
    return `💳 **Cotisations URSSAF ${new Date().getFullYear()}**\n\nCA HT annuel : **${fmt(ht)}**\nTaux artisan BTP : **21,2%**\n\n**Total URSSAF : ${fmt(urssaf)}**\n\nDétail par trimestre :\n${quarters.map((ca: number, q: number) => `  T${q + 1} : CA ${fmt(ca)} → URSSAF **${fmt(ca * 0.212)}** + IR **${fmt(ca * 0.017)}**`).join('\n')}\n\n💡 **Rappel :** Déclaration et paiement sur autoentrepreneur.urssaf.fr. ACRE = -50% l'année de création.`
  }

  if (/bénéfice|résultat|\bnet(te)?s?\b/.test(msgLower)) {
    if (isEntrepriseFB) {
      const resultat = ht - totalExpenses
      return `📊 **Résultat net estimé ${new Date().getFullYear()} — Entreprise BTP**\n\nCA HT : **${fmt(ht)}**\n− Charges d'exploitation : **${fmt(totalExpenses)}**\n= Résultat avant IS : **${fmt(resultat)}**\n− IS (15% ≤ 42 500€ + 25% au-delà) : **${fmt(ir)}**\n− CFE (estimation) : **${cfe} €**\n\n**= Résultat net après IS : ${fmt(net)}**\n\n💡 Marge nette : ${ht > 0 ? ((net / ht) * 100).toFixed(1) : 0}%. Standard entreprise BTP : 5-15%. Optimisez via amortissements, provisions, et rémunération dirigeant.`
    }
    return `📊 **Résultat net estimé ${new Date().getFullYear()}**\n\nCA HT : **${fmt(ht)}**\n− Charges déductibles : **${fmt(totalExpenses)}**\n− URSSAF (21,2%) : **${fmt(urssaf)}**\n− IR libératoire (1,7%) : **${fmt(ir)}**\n− CFE (estimation) : **${cfe} €**\n\n**= Résultat net : ${fmt(net)}**\n\n💡 **Conseil :** Marge nette de ${ht > 0 ? ((net / ht) * 100).toFixed(1) : 0}%. Standard BTP artisan : 15-25%. En dessous de 15% → revoir tarifs ou charges.`
  }

  if (msgLower.includes('tva') || msgLower.includes('taxe')) {
    if (isEntrepriseFB) {
      return `💶 **TVA Entreprise BTP 2026**\n\nEn tant qu'entreprise (SARL/SAS/EURL), vous êtes **obligatoirement assujettie à la TVA** — régime réel normal (CA3 mensuelle) ou simplifié (CA12 annuelle + 2 acomptes).\n\nTaux applicables :\n- **10%** : Travaux rénovation logement >2 ans (art. 279-0 bis CGI)\n- **5,5%** : Éco-rénovation (isolation, PAC, fenêtres RE2020) — art. 278-0 bis CGI\n- **20%** : Construction neuve, locaux professionnels\n\n💡 **TVA récupérable** sur tous vos achats et charges d'exploitation. Sous-traitance : auto-liquidation obligatoire (art. 283-2 nonies CGI).`
    }
    const seuilTVA = 37500
    const selonLeSeuil = ht > seuilTVA ? `⚠️ **DÉPASSEMENT** du seuil franchise TVA (${fmt(seuilTVA)}) — vous DEVEZ facturer la TVA` : `✅ Sous le seuil franchise TVA (${fmt(seuilTVA)}) — TVA non applicable (art. 293B CGI)`
    const etat = ctx.factureLaTva === true ? 'Vous facturez la TVA, au **régime réel** : vous la déclarez, la franchise (art. 293B CGI) ne s\'applique pas' : selonLeSeuil
    const rappelDuSeuil = ctx.factureLaTva === true ? '' : '\n\n💡 Seuil franchise 2026 : **37 500 €** (majoré 41 250 € tolérance).'
    return `💶 **TVA BTP 2026**\n\n${etat}\n\nTaux applicables :\n- **10%** : Travaux rénovation logement >2 ans (art. 279-0 bis CGI)\n- **5,5%** : Éco-rénovation (isolation, PAC, fenêtres RE2020) — art. 278-0 bis CGI\n- **20%** : Construction neuve, locaux professionnels${rappelDuSeuil}`
  }

  if (msgLower.includes('structure') || msgLower.includes('statut') || msgLower.includes('juridique')) {
    return `🏢 **Choix de structure juridique BTP**\n\n| Statut | CA max | Cotisations | Complexité |\n|---|---|---|---|\n| **Micro-entrepreneur** | 77 700 € | 21,2% CA | Très simple |\n| **EI régime réel** | Illimité | TNS ~45% bénéfice | Simple |\n| **EURL/SASU** | Illimité | TNS ou assimilé salarié | Modérée |\n| **SARL/SAS** | Illimité | Selon rémunération | Complexe |\n\n💡 **Recommandation :** Micro jusqu'à 60-65k€ CA. Au-delà → EURL ou SASU pour optimiser charges et crédibilité clients pro.`
  }

  return `🤖 **Léa — Expert-comptable IA BTP 2026**\n\nJe peux vous aider sur :\n\n**📊 Calculs financiers**\n- Résultat net, marges par chantier, trésorerie\n- URSSAF, IR, TVA sur toute période\n\n**⚖️ Fiscalité & Déclarations**\n- Simulation IR / IS selon statut\n- Préparation déclarations trimestrielles\n- Franchise TVA et seuils 2026\n\n**🏢 Conseil stratégique**\n- Choix de structure juridique\n- Optimisation charges sociales\n- Aides : ACRE, CEE, MaPrimeRénov\n\n**📋 Conformité légale**\n- Mentions obligatoires devis/factures\n- Checklists mensuelles/trimestrielles\n\nPosez votre question !`
}
