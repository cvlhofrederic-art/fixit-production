// app/api/vitfixsignal/constat/liens/[jeton]/reponse/route.ts
//
// POST — réponse de l'invité à un lien du constat amiable dégât des eaux Signal'Eau (plan du 09/12/2026, tâche 5) :
// sa partie et sa signature, une seule fois. Route publique, sans compte : le jeton du lien (dans le chemin) suffit ;
// règles dans lib/vitfixsignal/constat-dde/serveur-liens.ts (repondreLienConstatQr).
// Corps (reponseLienSchema) : { valeurs (réponses, ni signature ni photo), signature (PNG en data URL) } ; seules les
// clés des champs de la partie invitée sont gardées, les autres sont écartées sans erreur.
// Réponses : 201 { statut: 'ok' } · 400 invalide · 404 introuvable (jeton hors forme, sans requête à la base ; jeton
// inconnu ; cabinet qui ne propose plus le lien) · 409 utilise (réponse déjà reçue) · 410 expire | annule ·
// 413 trop_lourd (plus de 80 000 octets gardés : la signature peut être retracée) · 429 · 500 serveur. Toute réponse,
// erreurs comprises : Cache-Control private, no-store et Referrer-Policy no-referrer.
// Limite : 5 réponses par adresse IP et par 10 minutes, contrôlée avant toute lecture du corps.

import { NextResponse, type NextRequest } from 'next/server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { reponseErreur, reponseInvalide } from '@/lib/vitfixsignal/serveur'
import { FORMAT_JETON_LIEN_CONSTAT, reponseLienSchema } from '@/lib/vitfixsignal/constat-dde/liens'
import { entetesInviteLienQr, repondreLienConstatQr, type ReponseLienResultatQr } from '@/lib/vitfixsignal/constat-dde/serveur-liens'

const CONTEXTE = '[VITFIX SIGNAL]'
const REPONSES_PAR_IP = 5
const FENETRE_REPONSES_MS = 10 * 60_000
/** Corps annoncé au-delà : refusé sans lecture (la réponse gardée tient en 80 000 octets). */
const CORPS_MAX_OCTETS = 96 * 1024

const STATUT_ERREUR: Readonly<Record<Exclude<ReponseLienResultatQr, 'ok'>, number>> = {
  introuvable: 404,
  utilise: 409,
  expire: 410,
  annule: 410,
  trop_lourd: 413,
  serveur: 500,
}

type Contexte = { params: Promise<{ jeton: string }> }

export async function POST(request: NextRequest, { params }: Contexte) {
  try {
    if (!(await checkRateLimit(`qr_constat_reponse_${getClientIP(request)}`, REPONSES_PAR_IP, FENETRE_REPONSES_MS))) {
      return entetesInviteLienQr(rateLimitResponse())
    }
    const { jeton } = await params
    if (!FORMAT_JETON_LIEN_CONSTAT.test(jeton)) return entetesInviteLienQr(reponseErreur('introuvable', 404))

    const annonce = Number(request.headers.get('content-length') ?? '0')
    if (Number.isFinite(annonce) && annonce > CORPS_MAX_OCTETS) return entetesInviteLienQr(reponseErreur('trop_lourd', 413))
    const body: unknown = await request.json().catch(() => null)
    const validation = validateBody(reponseLienSchema, body)
    if (!validation.success) return entetesInviteLienQr(reponseInvalide(validation.error))

    const resultat = await repondreLienConstatQr(jeton, validation.data)
    if (resultat !== 'ok') return entetesInviteLienQr(reponseErreur(resultat, STATUT_ERREUR[resultat]))
    return entetesInviteLienQr(NextResponse.json({ statut: 'ok' }, { status: 201 }))
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} réponse de l’invité à un lien du constat (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return entetesInviteLienQr(reponseErreur('serveur', 500))
  }
}
