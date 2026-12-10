// app/api/vitfixsignal/constat/liens/[jeton]/route.ts
//
// GET — lecture d'un lien du constat amiable dégât des eaux Signal'Eau par l'invité (le voisin, ou le cabinet pour les
// parties communes ; plan du 09/12/2026, tâche 5). Route publique, sans compte : le jeton du lien (64 hexadécimaux, dans
// le chemin) suffit ; règles dans lib/vitfixsignal/constat-dde/serveur-liens.ts (lireLienConstatQr).
// Réponses : 200 { partie, role, createurNom, instantane, expireLe, habillage, cabinetNom, logo }, rien d'autre (aucun
// identifiant interne ; instantané sans clé de la partie invitée) · 404 introuvable (jeton hors forme, sans requête à la
// base ; jeton inconnu ; cabinet qui ne propose plus le lien) · 410 expire | annule | utilise, sans donnée · 429 ·
// 500 serveur. Toute réponse, erreurs comprises : Cache-Control private, no-store et Referrer-Policy no-referrer.
// Limite : 30 lectures par adresse IP et par 10 minutes.

import { NextResponse, type NextRequest } from 'next/server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { reponseErreur } from '@/lib/vitfixsignal/serveur'
import { entetesInviteLienQr, lireLienConstatQr, type LectureLienConstatQr } from '@/lib/vitfixsignal/constat-dde/serveur-liens'

const CONTEXTE = '[VITFIX SIGNAL]'
const LECTURES_PAR_IP = 30
const FENETRE_LECTURES_MS = 10 * 60_000

const STATUT_ERREUR: Readonly<Record<Exclude<LectureLienConstatQr['statut'], 'ok'>, number>> = {
  introuvable: 404,
  expire: 410,
  annule: 410,
  utilise: 410,
  serveur: 500,
}

type Contexte = { params: Promise<{ jeton: string }> }

export async function GET(request: NextRequest, { params }: Contexte) {
  try {
    if (!(await checkRateLimit(`qr_constat_lecture_${getClientIP(request)}`, LECTURES_PAR_IP, FENETRE_LECTURES_MS))) {
      return entetesInviteLienQr(rateLimitResponse())
    }
    const { jeton } = await params
    const lien = await lireLienConstatQr(jeton)
    if (lien.statut !== 'ok') return entetesInviteLienQr(reponseErreur(lien.statut, STATUT_ERREUR[lien.statut]))
    const { partie, role, createurNom, instantane, expireLe, habillage, cabinetNom, logo } = lien
    return entetesInviteLienQr(NextResponse.json({ partie, role, createurNom, instantane, expireLe, habillage, cabinetNom, logo }))
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} lecture d’un lien du constat par l’invité (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return entetesInviteLienQr(reponseErreur('serveur', 500))
  }
}
