// ═══════════════════════════════════════════════════════════════════════════════
// Rappel par e-mail des assurances BTP qui arrivent à leur date de renouvellement (module Seguros, 05/12/2026).
//
// Décision du 05/12/2026 (« Fait au mieux méthode pro et intelligente ») : chaque matin, le compte de la société reçoit
// un e-mail pour les assurances dont la date de renouvellement tombe dans 30 jours (l'avis de l'assureur), dans 7 jours
// ou le jour même. Une société, un e-mail au plus par jour, qui liste toutes ses assurances concernées ce jour-là.
//
// Appelé par la route /api/cron/rappels-seguros (Cron Trigger du Worker, 08:00 UTC : à Lisbonne 08:00 l'hiver et 09:00
// l'été, à Paris 09:00 et 10:00 ; la date du jour UTC est alors celle des deux pays). Un jour manqué (Worker en panne deux fois de suite) n'est
// pas rattrapé le lendemain : l'alerte du Painel et l'écran Seguros restent là pour la suite.
//   - lecture des assurances par date de renouvellement (service role : la table n'a aucune policy) ;
//   - destinataire : l'adresse de connexion du compte de la société (auth.users), celui qui tient le module ;
//   - un lot Resend d'un message par société, clé d'idempotence (jour + société) : le rejeu du Worker n'envoie rien en
//     double ;
//   - une seconde entre deux envois (débit commun du compte Resend) ; au-delà de DUREE_PASSAGE_MAX_MS, les sociétés
//     restantes attendent le rejeu (celles déjà servies ne reçoivent rien de plus : même clé d'idempotence).
// ═══════════════════════════════════════════════════════════════════════════════

import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { sendBatchEmailsDetaille, templateRappelSeguros, type ResultatLotEmailDetaille } from '@/lib/email'
import { TABLE_ABSENTE } from '@/lib/btp/pointage-serveur'
import { ajouterJours, parEcheance, seguroPourEcran, type SeguroEcran, type ViaturaSeguro } from '@/lib/btp/seguros-regles'
import { ligneRappelSeguro } from '@/lib/btp/seguros-textes'

/** Jours avant la date de renouvellement où le rappel part : l'avis de l'assureur, une semaine avant, le jour même. */
export const PALIERS_RAPPEL_SEGUROS = [30, 7, 0] as const

/** Assurances lues au plus par passage ; au-delà, la fin de la liste attend le passage suivant (signalé à Sentry). */
export const LIGNES_RAPPEL_MAX = 1000

export const PAUSE_ENTRE_ENVOIS_MS = 1000

/** Durée d'un passage au-delà de laquelle plus aucune société n'est commencée (comme l'alerte météo). */
export const DUREE_PASSAGE_MAX_MS = 6 * 60_000

const FORME_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface BilanRappelsSeguros {
  /** Sociétés qui ont au moins une assurance à rappeler aujourd'hui. */
  societes: number
  /** Assurances rappelées (dans un e-mail accepté ou non). */
  seguros: number
  /** E-mails acceptés par Resend. */
  emails: number
  /** E-mails refusés (à l'unité, ou lot en échec). */
  refuses: number
  /** Sociétés sans adresse lisible (compte supprimé, adresse vide). */
  sansAdresse: number
  lotsEnEchec: number
  /** Lot déjà envoyé aujourd'hui avec un autre texte (clé réutilisée) : rien n'est renvoyé. */
  dejaTraites: number
  /** Sociétés laissées au rejeu, la durée du passage étant atteinte. */
  nonTraites: number
  /** Liste coupée à LIGNES_RAPPEL_MAX. */
  coupee: boolean
  /** Raison d'un passage sans travail (table absente). */
  raison?: 'table_absente'
}

export interface ResultatRappelsSeguros {
  bilan: BilanRappelsSeguros
  /** Vrai s'il faut rejouer l'appel (panne passagère) : le second appel n'envoie pas en double. */
  rejouer: boolean
}

export interface DependancesRappelsSeguros {
  maintenantMs: number
  /** Heure courante, lue avant chaque société (remplacée dans les tests). */
  horloge: () => number
  attendre: (ms: number) => Promise<void>
}

interface Fiche { nom: string; isPt: boolean }

const bilanVide = (): BilanRappelsSeguros => ({
  societes: 0, seguros: 0, emails: 0, refuses: 0, sansAdresse: 0, lotsEnEchec: 0, dejaTraites: 0, nonTraites: 0, coupee: false,
})

/** Assurances dont la date de renouvellement est l'une des dates données, rangées par société. */
async function segurosParSociete(dates: readonly string[]): Promise<{ parSociete: Map<string, SeguroEcran[]>; coupee: boolean } | 'table_absente'> {
  const { data, error } = await supabaseAdmin
    .from('seguros_btp')
    .select('*')
    .in('echeance', [...dates])
    .order('owner_id')
    .order('id')
    .limit(LIGNES_RAPPEL_MAX)
  if (error) {
    if (TABLE_ABSENTE.has(String(error.code))) return 'table_absente'
    throw new Error(`lecture des assurances : ${error.code}`)
  }
  const lignes = (data ?? []) as Array<Record<string, unknown>>
  const parSociete = new Map<string, SeguroEcran[]>()
  for (const ligne of lignes) {
    const societe = ligne.owner_id
    const seguro = seguroPourEcran(ligne)
    if (typeof societe !== 'string' || societe === '' || !seguro) continue
    const liste = parSociete.get(societe) ?? []
    liste.push(seguro)
    parSociete.set(societe, liste)
  }
  return { parSociete, coupee: lignes.length >= LIGNES_RAPPEL_MAX }
}

/** Nom et langue de chaque société ; lecture en échec : exception (rien n'est envoyé, l'appel est à rejouer). */
async function fichesDesSocietes(ids: readonly string[]): Promise<Map<string, Fiche>> {
  const fiches = new Map<string, Fiche>()
  const { data, error } = await supabaseAdmin.from('profiles_artisan').select('user_id, company_name, language').in('user_id', [...ids])
  if (error) throw new Error(`lecture des fiches des sociétés : ${error.code}`)
  for (const f of (data ?? []) as Array<{ user_id: string; company_name?: string | null; language?: string | null }>) {
    if (!fiches.has(f.user_id)) fiches.set(f.user_id, { nom: f.company_name?.trim() || 'Vitfix', isPt: f.language === 'pt' })
  }
  return fiches
}

/** Nom et matrícula des viaturas citées, de la société seulement (retirées comprises : l'assurance les cite encore). */
async function viaturasCitees(societeId: string, seguros: readonly SeguroEcran[]): Promise<ViaturaSeguro[]> {
  const ids = [...new Set(seguros.flatMap(s => (s.viaturaId ? [s.viaturaId] : [])))]
  if (ids.length === 0) return []
  const { data, error } = await supabaseAdmin.from('outillage_btp').select('id, nom, reference').eq('owner_id', societeId).in('id', ids)
  if (error) throw new Error(`lecture des viaturas : ${error.code}`)
  return ((data ?? []) as Array<{ id: string; nom?: string | null; reference?: string | null }>).map(v => ({
    id: v.id, nom: v.nom?.trim() || 'Viatura', reference: v.reference?.trim() || null, retiree: false,
  }))
}

/** Adresse de connexion du compte de la société ; null si elle est absente ou illisible. */
async function adresseDuCompte(societeId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(societeId)
  if (error) {
    // Compte introuvable (supprimé) : rien à envoyer ; autre erreur : à rejouer.
    if (error.status === 404) return null
    throw new Error(`lecture du compte de la société : ${error.status ?? 'inconnu'}`)
  }
  const adresse = (data?.user?.email ?? '').trim()
  return FORME_EMAIL.test(adresse) ? adresse : null
}

interface Passage {
  bilan: BilanRappelsSeguros
  dep: DependancesRappelsSeguros
  envois: number
  /** Heure (horloge) au-delà de laquelle plus aucune société n'est commencée. */
  finMs: number
  rejouer: boolean
}

function compterLot(lot: ResultatLotEmailDetaille, societeId: string, p: Passage): void {
  if (lot.ok) {
    p.bilan.emails += lot.acceptes.length
    p.bilan.refuses += lot.refuses.length
    return
  }
  if (lot.code === 'rejeu_refuse') {
    // Cette clé (jour + société) n'est donnée que par ce travail : l'e-mail est parti au premier appel.
    p.bilan.dejaTraites++
    logger.warn('[cron/rappels-seguros] e-mail déjà envoyé aujourd’hui, avec un autre texte', { societe: societeId })
    return
  }
  p.bilan.refuses++
  p.bilan.lotsEnEchec++
  if (lot.code === 'reseau' || lot.code === 'limite' || lot.code === 'rejeu_concurrent') p.rejouer = true
  logger.warn('[cron/rappels-seguros] e-mail non envoyé', { societe: societeId, code: lot.code, motif: lot.motif })
}

async function traiterSociete(societeId: string, seguros: readonly SeguroEcran[], fiche: Fiche, aujourdhui: string, p: Passage): Promise<void> {
  const adresse = await adresseDuCompte(societeId)
  if (!adresse) {
    p.bilan.sansAdresse++
    return
  }
  const viaturas = await viaturasCitees(societeId, seguros)
  const lignes = parEcheance(seguros).map(s => ligneRappelSeguro(s, viaturas, aujourdhui, fiche.isPt))
  const { subject, html } = templateRappelSeguros({ societe: fiche.nom, lignes, locale: fiche.isPt ? 'pt' : 'fr' })
  if (p.envois > 0) await p.dep.attendre(PAUSE_ENTRE_ENVOIS_MS)
  p.envois++
  p.bilan.seguros += seguros.length
  const lot = await sendBatchEmailsDetaille([{ to: adresse, subject, html }], { idempotencyKey: `rappel-seguros-${aujourdhui}-${societeId}` })
  compterLot(lot, societeId, p)
}

/** Envoie les rappels du jour. Lève si la lecture de départ échoue (la route répond alors 500). */
export async function envoyerRappelsSeguros(dep: DependancesRappelsSeguros): Promise<ResultatRappelsSeguros> {
  const bilan = bilanVide()
  const aujourdhui = new Date(dep.maintenantMs).toISOString().slice(0, 10)
  const lecture = await segurosParSociete(PALIERS_RAPPEL_SEGUROS.map(jours => ajouterJours(aujourdhui, jours)))
  if (lecture === 'table_absente') {
    logger.warn('[cron/rappels-seguros] table seguros_btp absente : migration 20261204s à appliquer')
    return { bilan: { ...bilan, raison: 'table_absente' }, rejouer: false }
  }
  bilan.coupee = lecture.coupee
  if (lecture.coupee) logger.warn('[cron/rappels-seguros] liste coupée : les suivantes ne sont pas traitées', { lignes: LIGNES_RAPPEL_MAX })
  const ids = [...lecture.parSociete.keys()]
  if (ids.length === 0) return { bilan, rejouer: false }
  const fiches = await fichesDesSocietes(ids)
  const p: Passage = { bilan, dep, envois: 0, finMs: dep.horloge() + DUREE_PASSAGE_MAX_MS, rejouer: false }
  for (const societeId of ids) {
    bilan.societes++
    if (dep.horloge() >= p.finMs) {
      bilan.nonTraites++
      p.rejouer = true
      continue
    }
    try {
      await traiterSociete(societeId, lecture.parSociete.get(societeId) ?? [], fiches.get(societeId) ?? { nom: 'Vitfix', isPt: false }, aujourdhui, p)
    } catch (err) {
      p.rejouer = true
      logger.error('[cron/rappels-seguros] société non traitée', { societe: societeId }, err)
    }
  }
  return { bilan, rejouer: p.rejouer }
}
