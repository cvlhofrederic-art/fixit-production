// app/api/vitfixsignal/constat/liens/reponse/route.ts
//
// POST — réponse de l'invité à un lien du constat amiable dégât des eaux Signal'Eau (plan du 09/12/2026, tâche 5) :
// sa partie et sa signature, une seule fois. Route publique, sans compte : le jeton du lien suffit ; règles dans
// lib/vitfixsignal/constat-dde/serveur-liens.ts (repondreLienConstatQr).
// Corps (reponseInviteLienSchema) : { jeton, identifiant, reponse: { valeurs (réponses, ni signature ni photo), signature
// (PNG en data URL) } } ; seules les clés des champs de la partie invitée sont gardées, les autres sont écartées sans
// erreur. Le jeton est dans le corps, jamais dans l'adresse (vague de correction du lot 1, 10/12/2026) ; l'identifiant
// est celui du chemin de la page : la réponse n'est reçue que de la page du cabinet du lien (correction du tour 1 de la
// tâche 14).
// Réponses : 201 { statut: 'ok' } · 400 invalide (dont un jeton ou un identifiant absent ou qui n'est pas un texte, un
// jeton de plus de 200 caractères, un identifiant de plus de 100) · 404 introuvable (jeton hors forme, soit autre chose
// que 64 hexadécimaux, ou identifiant hors forme ou réservé : sans requête à la base ; jeton inconnu ; lien d'un autre
// cabinet, avec les mêmes lectures qu'un jeton inconnu ; cabinet qui ne propose plus le lien) · 409 utilise (réponse
// déjà reçue) ·
// 410 expire | annule ·
// 413 trop_lourd (plus de 80 000 octets gardés : la signature peut être retracée) · 429 · 500 serveur. Toute réponse,
// erreurs comprises : Cache-Control private, no-store et Referrer-Policy no-referrer.
// Limite : 5 réponses par adresse IP (préfixe /64 en IPv6) et par 10 minutes, contrôlée avant toute lecture du corps.

import { NextResponse, type NextRequest } from 'next/server'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { ipDebitConstatQr } from '@/lib/vitfixsignal/constat-dde/cle-ip'
import { lireJsonBorneQr, reponseErreur, reponseInvalide } from '@/lib/vitfixsignal/serveur'
import { reponseInviteLienSchema } from '@/lib/vitfixsignal/constat-dde/liens'
import { entetesInviteLienQr, repondreLienConstatQr, type ReponseLienResultatQr } from '@/lib/vitfixsignal/constat-dde/serveur-liens'

const CONTEXTE = '[VITFIX SIGNAL]'
const REPONSES_PAR_IP = 5
const FENETRE_REPONSES_MS = 10 * 60_000
/**
 * Corps refusé au-delà (413) : sans lecture s'il est annoncé plus lourd, sinon lecture arrêtée à la limite (envoi par
 * morceaux) ; la réponse gardée tient en 80 000 octets, le jeton en moins de 100.
 */
const CORPS_MAX_OCTETS = 96 * 1024

const STATUT_ERREUR: Readonly<Record<Exclude<ReponseLienResultatQr, 'ok'>, number>> = {
  introuvable: 404,
  utilise: 409,
  expire: 410,
  annule: 410,
  trop_lourd: 413,
  serveur: 500,
}

export async function POST(request: NextRequest) {
  try {
    if (!(await checkRateLimit(`qr_constat_reponse_${ipDebitConstatQr(request)}`, REPONSES_PAR_IP, FENETRE_REPONSES_MS))) {
      return entetesInviteLienQr(rateLimitResponse())
    }
    const corps = await lireJsonBorneQr(request, CORPS_MAX_OCTETS)
    if (corps.trop) return entetesInviteLienQr(reponseErreur('trop_lourd', 413))
    const validation = validateBody(reponseInviteLienSchema, corps.corps)
    if (!validation.success) return entetesInviteLienQr(reponseInvalide(validation.error))

    // Jeton ou identifiant hors forme : repondreLienConstatQr répond « introuvable » sans requête à la base.
    const resultat = await repondreLienConstatQr(validation.data.jeton, validation.data.identifiant, validation.data.reponse)
    if (resultat !== 'ok') return entetesInviteLienQr(reponseErreur(resultat, STATUT_ERREUR[resultat]))
    return entetesInviteLienQr(NextResponse.json({ statut: 'ok' }, { status: 201 }))
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} réponse de l’invité à un lien du constat (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return entetesInviteLienQr(reponseErreur('serveur', 500))
  }
}
