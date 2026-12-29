// app/api/vitfixsignal/constat/suivi/route.ts
//
// POST — suivi d'un lien du constat amiable dégât des eaux Signal'Eau par le résident qui l'a créé (plan du 09/12/2026,
// tâche 6 ; décisions du 10/12/2026). Route publique, sans compte : l'identifiant du lien et la clé de suivi, rendus une
// seule fois à la création, suffisent ; règles dans lib/vitfixsignal/constat-dde/serveur-liens.ts (suivreLienConstatQr).
// L'écran l'interroge à intervalles tant que l'autre partie n'a pas répondu.
// Corps (suiviLienSchema) : { id (uuid), suivi (64 hexadécimaux), action : lire | reprise | annuler } ; dans le corps, et
// non dans l'adresse, pour que la clé ne soit ni journalisée par le réseau de diffusion ni portée par un en-tête Referer.
// Réponses : 200 { etat, reponse? } (etat : en_attente | repondu | repris | expire | annule ; reponse : celle de l'invité,
// dans l'état repondu seulement) · 400 invalide · 404 { etat: 'introuvable' } (identifiant inconnu ou mauvaise clé : la
// même réponse) · 413 trop_lourd (corps de plus de 2 Kio, annoncé ou lu par morceaux : lireJsonBorneQr) · 429 · 500
// serveur. Toute réponse, erreurs comprises : Cache-Control private, no-store.
// Limite : 60 suivis par adresse IP (préfixe /64 en IPv6) et par 10 minutes, contrôlée avant toute lecture du corps.
// Journal : jamais la clé, son empreinte ni la réponse.

import { NextResponse, type NextRequest } from 'next/server'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { ipDebitConstatQr } from '@/lib/vitfixsignal/constat-dde/cle-ip'
import { lireJsonBorneQr, reponseErreur, reponseInvalide } from '@/lib/vitfixsignal/serveur'
import { suiviLienSchema } from '@/lib/vitfixsignal/constat-dde/liens'
import { entetesInviteLienQr, suivreLienConstatQr } from '@/lib/vitfixsignal/constat-dde/serveur-liens'

const CONTEXTE = '[VITFIX SIGNAL]'
const SUIVIS_PAR_IP = 60
const FENETRE_SUIVIS_MS = 10 * 60_000
/** Corps refusé au-delà (413) : un corps valable tient en moins de 200 octets. */
const CORPS_MAX_OCTETS = 2 * 1024

export async function POST(request: NextRequest) {
  try {
    if (!(await checkRateLimit(`qr_constat_suivi_${ipDebitConstatQr(request)}`, SUIVIS_PAR_IP, FENETRE_SUIVIS_MS))) {
      return entetesInviteLienQr(rateLimitResponse())
    }
    const corps = await lireJsonBorneQr(request, CORPS_MAX_OCTETS)
    if (corps.trop) return entetesInviteLienQr(reponseErreur('trop_lourd', 413))
    const validation = validateBody(suiviLienSchema, corps.corps)
    if (!validation.success) return entetesInviteLienQr(reponseInvalide(validation.error))

    const { id, suivi, action } = validation.data
    const resultat = await suivreLienConstatQr(id, suivi, action)
    if (resultat.etat === 'serveur') return entetesInviteLienQr(reponseErreur('serveur', 500))
    return entetesInviteLienQr(NextResponse.json(resultat, { status: resultat.etat === 'introuvable' ? 404 : 200 }))
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} suivi d’un lien du constat par le résident (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return entetesInviteLienQr(reponseErreur('serveur', 500))
  }
}
