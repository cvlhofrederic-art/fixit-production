// app/api/vitfixsignal/constat/liens/route.ts
//
// POST — création du lien qui invite l'autre partie d'un constat amiable dégât des eaux Signal'Eau (plan du 09/12/2026,
// tâche 3). Route publique, sans session : seule la preuve de signalement rendue par le dépôt l'ouvre (le jeton du QR
// code ne suffit jamais) ; règles et écriture dans lib/vitfixsignal/constat-dde/serveur-liens.ts.
// Corps (creationLienSchema) : { preuve, role: 'voisin' | 'syndic', partie (la partie invitée, l'autre que celle du
// résident), createurNom, instantane (réponses du résident, ni signature ni photo) }.
// Réponses : 201 { id, jeton, suivi } (jeton null pour le syndic : le lien part par e-mail aux adresses de la
// copropriété, jamais au navigateur ; tâche 4) · 400 invalide | role_refuse · 403 preuve_invalide | lien_inactif ·
// 409 trop_de_liens | syndic_injoignable | syndic_deja_invite (une invitation du syndic par signalement) · 413 trop_lourd ·
// 429 (limite par adresse IP) | plafond_syndic (cinq invitations du syndic par copropriété sur une heure glissante) ·
// 500 serveur · 502 envoi_impossible (e-mail au syndic refusé par le service : le lien est retiré).
// Limite : 5 créations par adresse IP et par 10 minutes, contrôlée avant toute lecture du corps.

import { type NextRequest } from 'next/server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { reponseErreur, reponseInvalide, reponsePriveeQr } from '@/lib/vitfixsignal/serveur'
import { creationLienSchema } from '@/lib/vitfixsignal/constat-dde/liens'
import { creerLienConstatQr, type ErreurCreationLienQr } from '@/lib/vitfixsignal/constat-dde/serveur-liens'

const CONTEXTE = '[VITFIX SIGNAL]'
const CREATIONS_PAR_IP = 5
const FENETRE_CREATIONS_MS = 10 * 60_000
/** Corps annoncé au-delà : refusé sans lecture (l'instantané gardé tient en 20 000 octets). */
const CORPS_MAX_OCTETS = 64 * 1024

const STATUT_ERREUR: Readonly<Record<ErreurCreationLienQr, number>> = {
  preuve_invalide: 403,
  lien_inactif: 403,
  role_refuse: 400,
  trop_de_liens: 409,
  syndic_injoignable: 409,
  syndic_deja_invite: 409,
  plafond_syndic: 429,
  trop_lourd: 413,
  serveur: 500,
  envoi_impossible: 502,
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request)
    if (!(await checkRateLimit(`qr_constat_lien_${ip}`, CREATIONS_PAR_IP, FENETRE_CREATIONS_MS))) return rateLimitResponse()

    const annonce = Number(request.headers.get('content-length') ?? '0')
    if (Number.isFinite(annonce) && annonce > CORPS_MAX_OCTETS) return reponseErreur('trop_lourd', 413)
    const body: unknown = await request.json().catch(() => null)
    const validation = validateBody(creationLienSchema, body)
    if (!validation.success) return reponseInvalide(validation.error)

    const resultat = await creerLienConstatQr(validation.data)
    if (!resultat.ok) return reponseErreur(resultat.erreur, STATUT_ERREUR[resultat.erreur])
    return reponsePriveeQr({ id: resultat.id, jeton: resultat.jeton, suivi: resultat.suivi }, 201)
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} création d’un lien du constat (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return reponseErreur('serveur', 500)
  }
}
