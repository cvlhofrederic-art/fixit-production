// ══════════════════════════════════════════════════════════════════════════════
// lib/declaration-sociale.ts — Calcul cotisations sociales FR + PT
// Taux officiels 2026 (URSSAF / Segurança Social)
// ══════════════════════════════════════════════════════════════════════════════

// ── TAUX OFFICIELS FRANCE — URSSAF 2026 ──────────────────────────────────────

export const TAUX_URSSAF_2026: Record<string, {
  taux_cotisations: number
  taux_cfp: number
  taux_total: number
  plafond_ca_annuel: number
  label: string
  label_court: string
}> = {
  bic_ventes: {
    taux_cotisations: 0.121,
    taux_cfp: 0.001,
    taux_total: 0.122,
    plafond_ca_annuel: 203100,
    label: 'Vente de marchandises (BIC)',
    label_court: 'BIC Ventes',
  },
  bic_services: {
    taux_cotisations: 0.241,
    taux_cfp: 0.003,
    taux_total: 0.244,
    plafond_ca_annuel: 83600,
    label: 'Prestations de services artisanales (BIC)',
    label_court: 'BIC Services',
  },
  bnc_general: {
    taux_cotisations: 0.256,
    taux_cfp: 0.002,
    taux_total: 0.258,
    plafond_ca_annuel: 83600,
    label: 'Activité libérale (BNC régime général)',
    label_court: 'BNC Général',
  },
  bnc_cipav: {
    taux_cotisations: 0.232,
    taux_cfp: 0.002,
    taux_total: 0.234,
    plafond_ca_annuel: 83600,
    label: 'Profession libérale CIPAV',
    label_court: 'BNC CIPAV',
  },
}

// ── TAUX OFFICIELS PORTUGAL — SEGURANÇA SOCIAL 2026 ──────────────────────────

export const TAUX_SS_PORTUGAL_2026: Record<string, {
  taux_contributif: number
  base_incidence: number
  minimum_mensuel: number
  label: string
  label_court: string
}> = {
  prestadores_servicos: {
    taux_contributif: 0.214,
    base_incidence: 0.70,
    minimum_mensuel: 20,
    label: 'Prestação de serviços',
    label_court: 'Prestador',
  },
  producao_venda_bens: {
    taux_contributif: 0.214,
    base_incidence: 0.20,
    minimum_mensuel: 20,
    label: 'Produção e venda de bens',
    label_court: 'Produção',
  },
  empresarios_nome_individual: {
    taux_contributif: 0.252,
    base_incidence: 0.70,
    minimum_mensuel: 20,
    label: 'Empresário em nome individual',
    label_court: 'ENI',
  },
}

// ── URLs DÉCLARATION ─────────────────────────────────────────────────────────

export const URL_DECLARATION_FR = 'https://www.autoentrepreneur.urssaf.fr/portail/accueil/declarer-et-payer.html'
export const URL_DECLARATION_PT = 'https://www.seg-social.pt/declaracoes-trimestrais'

// ── PÉRIODES ──────────────────────────────────────────────────────────────────

export interface PeriodeDeclaration {
  label: string
  date_debut: Date
  date_fin: Date
  date_limite: Date
  periode_type: 'mois' | 'trimestre'
  est_en_retard: boolean
  jours_restants: number
}

export function getPeriodeActuelle(
  pays: 'FR' | 'PT',
  periodicite: 'mensuelle' | 'trimestrielle',
  dateRef: Date = new Date()
): PeriodeDeclaration {
  let debut: Date
  let fin: Date
  let dateLimite: Date
  let label: string
  let periodeType: 'mois' | 'trimestre'

  if (pays === 'FR' && periodicite === 'mensuelle') {
    // Mois précédent
    debut = new Date(dateRef.getFullYear(), dateRef.getMonth() - 1, 1)
    fin = new Date(dateRef.getFullYear(), dateRef.getMonth(), 0)
    dateLimite = new Date(dateRef.getFullYear(), dateRef.getMonth() + 1, 0)
    label = debut.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
    periodeType = 'mois'
  } else {
    // Trimestriel FR ou PT — trimestre précédent
    const mois = dateRef.getMonth()
    let qStartMonth: number
    let year = dateRef.getFullYear()

    if (mois < 3) { qStartMonth = 9; year -= 1 }
    else if (mois < 6) { qStartMonth = 0 }
    else if (mois < 9) { qStartMonth = 3 }
    else { qStartMonth = 6 }

    debut = new Date(year, qStartMonth, 1)
    fin = new Date(year, qStartMonth + 3, 0)

    // Date limite
    if (pays === 'PT') {
      // PT: dernier jour de jan/avr/jul/oct
      const limitMonth = [0, 3, 6, 9]
      const qIndex = Math.floor(qStartMonth / 3)
      const nextLimitMonth = limitMonth[(qIndex + 1) % 4]
      const nextLimitYear = qIndex === 3 ? year + 1 : (qStartMonth === 9 ? year + 1 : year + (mois < 3 ? 0 : 0))
      dateLimite = new Date(mois < 3 ? year + 1 : dateRef.getFullYear(), nextLimitMonth + 1, 0)
    } else {
      // FR: fin du mois suivant la fin du trimestre
      dateLimite = new Date(year, qStartMonth + 4, 0)
    }

    const qNum = Math.floor(qStartMonth / 3) + 1
    label = `T${qNum} ${year}`
    periodeType = 'trimestre'
  }

  const joursRestants = Math.ceil((dateLimite.getTime() - dateRef.getTime()) / 86400000)

  return {
    label,
    date_debut: debut,
    date_fin: fin,
    date_limite: dateLimite,
    periode_type: periodeType,
    est_en_retard: joursRestants < 0,
    jours_restants: joursRestants,
  }
}

// ── CALCUL COTISATIONS ───────────────────────────────────────────────────────

export interface ResultatCotisations {
  ca_base: number
  taux_label: string
  taux_total: number
  cotisations_estimees: number
  detail: string
  disclaimer: string
}

export function calculerCotisations(
  ca_periode: number,
  pays: 'FR' | 'PT',
  type_activite: string,
  options: { acre_actif?: boolean; periode_type?: 'mois' | 'trimestre' } = {}
): ResultatCotisations {
  if (pays === 'FR') {
    const config = TAUX_URSSAF_2026[type_activite] || TAUX_URSSAF_2026.bic_services
    let taux = config.taux_total

    if (options.acre_actif) {
      taux = taux * 0.5
    }

    const cotisations = Math.round(ca_periode * taux * 100) / 100

    return {
      ca_base: ca_periode,
      taux_label: options.acre_actif
        ? `${(taux * 100).toFixed(1)}% (ACRE -50%)`
        : `${(config.taux_total * 100).toFixed(1)}% (${config.label_court})`,
      taux_total: taux,
      cotisations_estimees: cotisations,
      detail: `${(taux * 100).toFixed(1)}% sur ${formaterEuro(ca_periode)} de CA`,
      disclaimer: 'Estimation basée sur vos factures VITFIX. Seul le CA encaissé est déclarable à l\'URSSAF. Vérifiez toujours le montant sur le site officiel.',
    }
  }

  // Portugal
  const config = TAUX_SS_PORTUGAL_2026[type_activite] || TAUX_SS_PORTUGAL_2026.prestadores_servicos
  const rendimentoRelevante = ca_periode * config.base_incidence
  const rendimentoMensal = options.periode_type === 'trimestre'
    ? rendimentoRelevante / 3
    : rendimentoRelevante

  let cotisationMensuelle = rendimentoMensal * config.taux_contributif
  cotisationMensuelle = Math.max(cotisationMensuelle, config.minimum_mensuel)

  const cotisations = options.periode_type === 'trimestre'
    ? Math.round(cotisationMensuelle * 3 * 100) / 100
    : Math.round(cotisationMensuelle * 100) / 100

  return {
    ca_base: ca_periode,
    taux_label: `${(config.taux_contributif * 100).toFixed(1)}% × ${(config.base_incidence * 100).toFixed(0)}% (${config.label_court})`,
    taux_total: config.taux_contributif,
    cotisations_estimees: cotisations,
    detail: `${formaterEuro(ca_periode)} × ${(config.base_incidence * 100).toFixed(0)}% (rend. relevante) × ${(config.taux_contributif * 100).toFixed(1)}%`,
    disclaimer: 'Estimativa baseada nas suas faturas VITFIX. A Segurança Social calcula com base na declaração trimestral.',
  }
}

// ── CA FACTURES ──────────────────────────────────────────────────────────────

import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { colonneRawDataAbsente } from '@/lib/documents/champs-lecture'
import { chiffresDesFactures, totalHT } from '@/lib/documents/encaissements'
import { acomptesSurFactureEtLeursAvoirs, sousTypeDe } from '@/lib/documents/liste-effective'

// Acomptes émis SUR une facture (« → Acompte » de la liste des factures) : la facture porte le chiffre d'affaires, ses
// acomptes en sont les encaissements fractionnés (lib/documents/encaissements.ts). Le sous-type, la facture parente et
// le pourcentage ne vivent que dans le contenu du document (raw_data) : ils sont lus par chemin JSON, sans relire tout
// le contenu.
const COLONNES_CA = 'numero, status, total_ht_cents, sous_type:raw_data->>factureSubType, '
  + 'parent:raw_data->>parentInvoiceNumber, pourcentage:raw_data->>acomptePourcentage'

interface LigneCA {
  numero?: string | null
  status?: string | null
  total_ht_cents?: number | null
  sous_type?: string | null
  parent?: string | null
  pourcentage?: string | null
}

/** Une ligne de la table sous la forme que lisent les règles de chiffre d'affaires (lib/documents/liste-effective.ts). */
interface FactureEnBase {
  docType: 'facture'
  docNumber: string
  status: string
  factureSubType: string | null
  parentInvoiceNumber: string | null
  acomptePourcentage: number | null
  totalHtCents: number
}

const versFacture = (ligne: LigneCA): FactureEnBase => ({
  docType: 'facture',
  docNumber: ligne.numero || '',
  status: ligne.status || '',
  factureSubType: ligne.sous_type ?? null,
  parentInvoiceNumber: ligne.parent ?? null,
  acomptePourcentage: Number(ligne.pourcentage) || null,
  totalHtCents: ligne.total_ht_cents || 0,
})
const montantHT = (facture: FactureEnBase): number => facture.totalHtCents / 100
const sommeCentimes = (lignes: ReadonlyArray<{ total_ht_cents?: number | null }>): number =>
  lignes.reduce((s, f) => s + (f.total_ht_cents || 0), 0) / 100

export async function getCAFactures(
  artisanId: string,
  dateDebut: Date,
  dateFin: Date,
  pays: 'FR' | 'PT'
): Promise<{ montant: number; nb_factures: number }> {
  const debutStr = dateDebut.toISOString().split('T')[0]
  const finStr = dateFin.toISOString().split('T')[0]
  return pays === 'FR'
    ? caEncaisse(artisanId, debutStr, finStr)
    : caEmis(artisanId, debutStr, finStr)
}

/**
 * FR : CA encaissé = factures payées dans la période (`paid_at`).
 *
 * Une facture réglée par des acomptes émis sur elle n'apporte que son reste : son montant moins ses acomptes payés
 * jusqu'à la fin de la période — ceux de la période y entrent pour eux-mêmes, ceux d'avant appartiennent à leur propre
 * période. Un acompte payé APRÈS la période ne la change pas : le chiffre d'une période close reste celui qui a été
 * calculé (et un acompte marqué payé après sa facture, cas d'une saisie à rebours, compte dans sa propre période).
 */
async function caEncaisse(artisanId: string, debutStr: string, finStr: string): Promise<{ montant: number; nb_factures: number }> {
  const lirePayees = (colonnes: string) => supabaseAdmin
    .from('factures')
    .select(colonnes)
    .eq('artisan_id', artisanId)
    .eq('status', 'paid')
    .gte('paid_at', debutStr)
    .lte('paid_at', finStr + 'T23:59:59')

  const { data, error } = await lirePayees(COLONNES_CA)
  if (error) {
    // Base sans contenu des documents : ni sous-type ni facture parente, l'ancienne lecture (qui échoue de même, et
    // rend 0 comme avant, si c'est la table elle-même qui est illisible).
    if (!colonneRawDataAbsente(error.message)) logger.warn('[declaration-sociale] factures payées illisibles', { error: error.message })
    const { data: sommaires } = await lirePayees('total_ht_cents')
    const lignes = (sommaires || []) as LigneCA[]
    return { montant: sommeCentimes(lignes), nb_factures: lignes.length }
  }

  const periode = ((data || []) as LigneCA[]).map(versFacture)
  const numerosPeriode = new Set(periode.map((f) => f.docNumber).filter(Boolean))
  const parents = periode
    .filter((f) => f.docNumber && sousTypeDe(f) !== 'acompte' && sousTypeDe(f) !== 'avoir')
    .map((f) => f.docNumber)

  // Acomptes payés de ces factures avant ou pendant la période : ils réduisent le reste de leur facture.
  let acomptesAnterieurs: FactureEnBase[] = []
  if (parents.length > 0) {
    const acomptes = await supabaseAdmin
      .from('factures')
      .select(COLONNES_CA)
      .eq('artisan_id', artisanId)
      .eq('status', 'paid')
      .lte('paid_at', finStr + 'T23:59:59')
      .eq('raw_data->>factureSubType', 'acompte')
      .in('raw_data->>parentInvoiceNumber', parents)
    if (acomptes.error) logger.error('[declaration-sociale] acomptes des factures illisibles', { error: acomptes.error.message })
    acomptesAnterieurs = ((acomptes.data || []) as LigneCA[]).map(versFacture).filter((f) => !numerosPeriode.has(f.docNumber))
  }

  const { encaissements } = chiffresDesFactures([...periode, ...acomptesAnterieurs], () => false, montantHT)
  const dansLaPeriode = new Set(periode)
  return {
    montant: totalHT(encaissements.filter((e) => dansLaPeriode.has(e.document))),
    nb_factures: periode.length,
  }
}

/**
 * PT : CA émis = factures émises dans la période (`created_at`, quel que soit le paiement).
 *
 * Les acomptes émis sur une facture n'y entrent pas (la facture y est déjà, pour son montant entier), ni les avoirs
 * émis sur ces acomptes. Pour le savoir, il faut le document parent de chaque acompte ou avoir de la période, et le
 * parent de ce parent (avoir → acompte → facture) : deux lectures au plus, sur ces seuls numéros.
 */
async function caEmis(artisanId: string, debutStr: string, finStr: string): Promise<{ montant: number; nb_factures: number }> {
  const lireEmises = (colonnes: string) => supabaseAdmin
    .from('factures')
    .select(colonnes)
    .eq('artisan_id', artisanId)
    .gte('created_at', debutStr)
    .lte('created_at', finStr + 'T23:59:59')

  const { data, error } = await lireEmises(COLONNES_CA)
  if (error) {
    if (!colonneRawDataAbsente(error.message)) logger.warn('[declaration-sociale] factures émises illisibles', { error: error.message })
    const { data: sommaires } = await lireEmises('total_ht_cents')
    const lignes = (sommaires || []) as LigneCA[]
    return { montant: sommeCentimes(lignes), nb_factures: lignes.length }
  }

  const periode = ((data || []) as LigneCA[]).map(versFacture)
  const connus = new Set(periode.map((f) => f.docNumber).filter(Boolean))
  const parentsInconnus = (factures: readonly FactureEnBase[]): string[] => [...new Set(
    factures
      .filter((f) => sousTypeDe(f) === 'acompte' || sousTypeDe(f) === 'avoir')
      .map((f) => (f.parentInvoiceNumber || '').trim())
      .filter((numero) => numero !== '' && !connus.has(numero)),
  )]

  const parentsLus: FactureEnBase[] = []
  let aLire = parentsInconnus(periode)
  for (let cran = 0; cran < 2 && aLire.length > 0; cran++) {
    const lus = await supabaseAdmin.from('factures').select(COLONNES_CA).eq('artisan_id', artisanId).in('numero', aLire)
    if (lus.error) {
      logger.error('[declaration-sociale] factures parentes illisibles', { error: lus.error.message })
      break
    }
    const nouveaux = ((lus.data || []) as LigneCA[]).map(versFacture).filter((f) => f.docNumber && !connus.has(f.docNumber))
    for (const f of nouveaux) connus.add(f.docNumber)
    parentsLus.push(...nouveaux)
    aLire = parentsInconnus(nouveaux)
  }

  const doublons = acomptesSurFactureEtLeursAvoirs([...periode, ...parentsLus])
  return {
    montant: totalHT(periode.filter((f) => !doublons.has(f)).map((f) => ({ montantHT: montantHT(f) }))),
    nb_factures: periode.length,
  }
}

// Fallback : CA depuis les bookings (si pas de factures)
export async function getCABookings(
  artisanId: string,
  dateDebut: Date,
  dateFin: Date
): Promise<{ montant: number; nb_bookings: number }> {
  const debutStr = dateDebut.toISOString().split('T')[0]
  const finStr = dateFin.toISOString().split('T')[0]

  const { data } = await supabaseAdmin
    .from('bookings')
    .select('price_ttc')
    .eq('artisan_id', artisanId)
    .eq('status', 'completed')
    .gte('booking_date', debutStr)
    .lte('booking_date', finStr)

  const montant = (data || []).reduce((s: number, b: any) => s + (b.price_ttc || 0), 0)
  return { montant, nb_bookings: (data || []).length }
}

// ── UTILITAIRE ───────────────────────────────────────────────────────────────

function formaterEuro(montant: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(montant)
}

// ── TYPES DE CONFIG ──────────────────────────────────────────────────────────

export const TYPES_ACTIVITE_FR = [
  { key: 'bic_services', label: 'Artisan / Prestataire de services (BIC)', recommended: true },
  { key: 'bic_ventes', label: 'Vente de marchandises (BIC)', recommended: false },
  { key: 'bnc_general', label: 'Activité libérale (BNC)', recommended: false },
  { key: 'bnc_cipav', label: 'Profession libérale CIPAV', recommended: false },
]

export const TYPES_ACTIVITE_PT = [
  { key: 'prestadores_servicos', label: 'Prestador de serviços', recommended: true },
  { key: 'producao_venda_bens', label: 'Produção e venda de bens', recommended: false },
  { key: 'empresarios_nome_individual', label: 'Empresário em nome individual', recommended: false },
]
