// app/api/vitfixsignal/constat/liens/route.ts
//
// POST — création du lien qui invite l'autre partie d'un constat amiable dégât des eaux Signal'Eau (plan du 09/12/2026,
// tâche 3). Route publique, sans session : seule la preuve de signalement rendue par le dépôt l'ouvre (le jeton du QR
// code ne suffit jamais) ; règles et écriture dans lib/vitfixsignal/constat-dde/serveur-liens.ts.
// Corps (creationLienSchema) : { preuve, role: 'voisin' | 'syndic', partie (la partie invitée, l'autre que celle du
// résident), createurNom, instantane (réponses du résident, ni signature ni photo) }.
// Réponses : 201 { id, jeton, suivi, expireLe } (jeton null pour le syndic : le lien part par e-mail aux adresses de la
// copropriété, jamais au navigateur ; tâche 4) · 400 invalide | role_refuse · 403 preuve_invalide | lien_inactif ·
// 409 trop_de_liens | syndic_injoignable | syndic_deja_invite (une invitation du syndic par signalement, garantie par
// un index unique de la base : elle est déjà enregistrée, pas forcément déjà partie) · 413 trop_lourd ·
// 429 (limite par adresse IP) | plafond_liens (30 liens par copropriété sur 24 heures glissantes, 500 par jour pour tout
// le service) | plafond_syndic (cinq invitations du syndic par copropriété sur une heure glissante, 20 par cabinet et
// par heure) · 500 serveur · 502 envoi_impossible (e-mail au syndic refusé par le service : le lien est retiré) ·
// 503 indisponible (invitation du syndic, en production sans stockage partagé des débits : ses plafonds ne tiendraient
// pas ; lib/vitfixsignal/constat-dde/plafonds.ts ; le lien du voisin reste servi).
// Limite : 5 créations par adresse IP (préfixe /64 en IPv6) et par 10 minutes, contrôlée avant toute lecture du corps.
// Toute réponse, erreurs comprises : Cache-Control private, no-store.

import { type NextRequest } from 'next/server'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { ipDebitConstatQr } from '@/lib/vitfixsignal/constat-dde/cle-ip'
import { lireJsonBorneQr, reponseErreur, reponseInvalide, reponsePriveeQr, sansCacheQr } from '@/lib/vitfixsignal/serveur'
import { creationLienSchema } from '@/lib/vitfixsignal/constat-dde/liens'
import { creerLienConstatQr, type ErreurCreationLienQr } from '@/lib/vitfixsignal/constat-dde/serveur-liens'

const CONTEXTE = '[VITFIX SIGNAL]'
const CREATIONS_PAR_IP = 5
const FENETRE_CREATIONS_MS = 10 * 60_000
/**
 * Corps refusé au-delà (413) : sans lecture s'il est annoncé plus lourd, sinon lecture arrêtée à la limite (envoi par
 * morceaux) ; l'instantané gardé tient en 20 000 octets.
 */
const CORPS_MAX_OCTETS = 64 * 1024

const STATUT_ERREUR: Readonly<Record<ErreurCreationLienQr, number>> = {
  preuve_invalide: 403,
  lien_inactif: 403,
  role_refuse: 400,
  trop_de_liens: 409,
  syndic_injoignable: 409,
  syndic_deja_invite: 409,
  plafond_liens: 429,
  plafond_syndic: 429,
  trop_lourd: 413,
  serveur: 500,
  envoi_impossible: 502,
  indisponible: 503,
}

async function creer(request: NextRequest): Promise<Response> {
  try {
    const ip = ipDebitConstatQr(request)
    if (!(await checkRateLimit(`qr_constat_lien_${ip}`, CREATIONS_PAR_IP, FENETRE_CREATIONS_MS))) return rateLimitResponse()

    const corps = await lireJsonBorneQr(request, CORPS_MAX_OCTETS)
    if (corps.trop) return reponseErreur('trop_lourd', 413)
    const validation = validateBody(creationLienSchema, corps.corps)
    if (!validation.success) return reponseInvalide(validation.error)

    const resultat = await creerLienConstatQr(validation.data)
    if (!resultat.ok) return reponseErreur(resultat.erreur, STATUT_ERREUR[resultat.erreur])
    return reponsePriveeQr({ id: resultat.id, jeton: resultat.jeton, suivi: resultat.suivi, expireLe: resultat.expireLe }, 201)
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} création d’un lien du constat (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return reponseErreur('serveur', 500)
  }
}

export async function POST(request: NextRequest) {
  return sansCacheQr(await creer(request))
}
