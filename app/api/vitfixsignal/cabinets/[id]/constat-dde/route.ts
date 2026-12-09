// app/api/vitfixsignal/cabinets/[id]/constat-dde/route.ts
//
// Proposition du constat amiable dégât des eaux : réglage d'un cabinet client (décision du 07/12/2026), super admin
// seul (rôle ET liste d'e-mails, jamais la « vue en tant que ») :
// GET — le réglage : 200 { reglage: { active, activeLe, logo, logoLe, adresse }, langue }.
// PUT — l'état complet demandé : { active, logo, adresse, accordEcrit } (constatDdeCabinetQrSchema). Activer exige
//   l'adresse du cabinet (inscrite dans la rubrique « syndic » du constat) et la déclaration de son accord écrit ;
//   « logo » enregistre l'accord, distinct, pour le logo sur la PAGE du constat (jamais sur le document). Écrit par
//   signalements_qr_regler_constat_dde_cabinet (migration 20261207d), en une transaction avec le journal
//   (cabinet.modifie, noms de champs seulement) ; p_acteur = la session, jamais le corps. 200 { reglage, modifie }.
// Cabinet inconnu ou id hors format → 404 ; corps refusé → 400 invalide ; migration absente → 503 base_absente
// (journalisé une fois). Jamais en cache. Cette route ne voit ni ne reçoit AUCUNE donnée d'un constat : l'outil tourne
// dans le navigateur du déclarant et n'envoie rien.

import { type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { constatDdeCabinetQrSchema, validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import {
  controlerAccesQr, estUuid, lireCabinetQr, reponseErreur, reponseErreurSqlQr, reponseInvalide, reponsePriveeQr, structureAbsenteQr,
  type ControleAccesQr, type ErreurBase,
} from '@/lib/vitfixsignal/serveur'
import { journaliserRepliConstatDdeQr, lireReglageConstatDdeQr } from '@/lib/vitfixsignal/constat-dde/serveur'
import { reglageConstatDdeDepuisLigneQr } from '@/lib/vitfixsignal/constat-dde/reglage'

const CONTEXTE = '[VITFIX SIGNAL]'

type Contexte = { params: Promise<{ id: string }> }
type Controle = Extract<ControleAccesQr, { ok: true }>

/** Limites (adresse IP puis compte) et contrôle du super admin, communs à la lecture et à l'écriture. */
async function controler(request: NextRequest): Promise<{ ok: true; controle: Controle } | { ok: false; reponse: Response }> {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`qr_cabinet_constat_${ip}`, 30, 60_000))) return { ok: false, reponse: rateLimitResponse() }
  const controle = await controlerAccesQr(request, { profils: ['super_admin'] })
  if (!controle.ok) return { ok: false, reponse: controle.reponse }
  if (!(await checkRateLimit(`qr_cabinet_constat_${controle.user.id}`, 120, 3_600_000))) return { ok: false, reponse: rateLimitResponse() }
  return { ok: true, controle }
}

/** Erreur de la base : migration absente → 503 (repli journalisé) ; réglage refusé par la base → 400 ; sinon le code public. */
function reponseErreurReglage(erreur: ErreurBase, operation: string, cabinet: string): Response {
  if (structureAbsenteQr(erreur)) {
    journaliserRepliConstatDdeQr(operation, erreur)
    return reponseErreur('base_absente', 503)
  }
  if (erreur.code === '23514') {
    // La route a déjà contrôlé le corps : un refus de la base signale un écart entre les deux contrôles.
    logger.warn(`${CONTEXTE} ${operation} : réglage refusé par la base`, { code: erreur.code, cabinet })
    return reponseInvalide('adresse: réglage refusé')
  }
  return reponseErreurSqlQr(erreur, operation, { cabinet })
}

export async function GET(request: NextRequest, { params }: Contexte) {
  try {
    const acces = await controler(request)
    if (!acces.ok) return acces.reponse
    const { id } = await params
    if (!estUuid(id)) return reponseErreur('introuvable', 404)
    const cabinet = await lireCabinetQr({ id })
    if (!cabinet.ok) return reponseErreurSqlQr(cabinet.erreur, 'lecture du cabinet', { cabinet: id })
    if (!cabinet.cabinet) return reponseErreur('introuvable', 404)
    const lecture = await lireReglageConstatDdeQr(id)
    if (!lecture.ok) return reponseErreurReglage(lecture.erreur, 'lecture du réglage du constat', id)
    if (!lecture.reglage) return reponseErreur('introuvable', 404)
    return reponsePriveeQr({ reglage: lecture.reglage, langue: cabinet.cabinet.langue === 'pt' ? 'pt' : 'fr' })
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} lecture du réglage du constat`, { message: e instanceof Error ? e.name : 'inconnue' }, e)
    return reponseErreur('serveur', 500)
  }
}

export async function PUT(request: NextRequest, { params }: Contexte) {
  try {
    const acces = await controler(request)
    if (!acces.ok) return acces.reponse
    const { id } = await params
    if (!estUuid(id)) return reponseErreur('introuvable', 404)

    const body: unknown = await request.json().catch(() => null)
    const validation = validateBody(constatDdeCabinetQrSchema, body)
    if (!validation.success) return reponseInvalide(validation.error)

    const cabinet = await lireCabinetQr({ id })
    if (!cabinet.ok) return reponseErreurSqlQr(cabinet.erreur, 'lecture du cabinet', { cabinet: id })
    if (!cabinet.cabinet) return reponseErreur('introuvable', 404)

    const { active, logo, adresse } = validation.data
    const { data, error } = await supabaseAdmin.rpc('signalements_qr_regler_constat_dde_cabinet', {
      p_cabinet: id, p_active: active, p_logo: logo, p_adresse: adresse, p_acteur: acces.controle.user.id,
    })
    if (error) return reponseErreurReglage(error, 'réglage du constat d’un cabinet', id)
    const rendu = (data ?? null) as Record<string, unknown> | null
    if (!rendu || typeof rendu.modifie !== 'boolean') {
      logger.error(`${CONTEXTE} réglage du constat d’un cabinet : réponse de la base inattendue`, { cabinet: id })
      return reponseErreur('serveur', 500)
    }
    const reglage = reglageConstatDdeDepuisLigneQr({
      constat_dde_active_le: rendu.active_le, constat_dde_logo_le: rendu.logo_le, constat_dde_adresse: rendu.adresse,
    })
    return reponsePriveeQr({ reglage, modifie: rendu.modifie })
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} réglage du constat d’un cabinet`, { message: e instanceof Error ? e.name : 'inconnue' }, e)
    return reponseErreur('serveur', 500)
  }
}
