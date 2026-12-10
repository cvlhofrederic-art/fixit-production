// app/api/vitfixsignal/constat/liens/lire/route.ts
//
// POST — lecture d'un lien du constat amiable dégât des eaux Signal'Eau par l'invité (le voisin, ou le cabinet pour les
// parties communes ; plan du 09/12/2026, tâche 5). Route publique, sans compte : le jeton du lien (64 hexadécimaux)
// suffit ; règles dans lib/vitfixsignal/constat-dde/serveur-liens.ts (lireLienConstatQr).
// Corps (lectureLienSchema) : { jeton, identifiant }. Le jeton est dans le corps, jamais dans l'adresse (vague de
// correction du lot 1, 10/12/2026) : la page de l'invité le lit dans le fragment de la sienne, et il n'est ainsi ni
// journalisé par le réseau de diffusion ni porté par un en-tête Referer. D'où POST pour une lecture. L'identifiant est
// celui du chemin de cette page : le lien n'est servi qu'à la page de son cabinet (correction du tour 1 de la tâche 14).
// Réponses : 200 { partie, role, createurNom, instantane, expireLe, habillage, cabinetNom, logo, contact, politiqueUrl
// } (contact et politique de confidentialité du cabinet, ou null : relecture juridique de la tâche 16), rien d'autre (aucun
// identifiant interne ; instantané sans clé de la partie invitée) · 400 invalide (corps illisible, jeton ou
// identifiant absent, qui n'est pas un texte, jeton de plus de 200 caractères, identifiant de plus de 100) · 404
// introuvable (jeton hors forme, soit autre chose que 64 hexadécimaux, ou identifiant hors forme ou réservé : sans
// requête à la base ; jeton inconnu ; lien d'un autre cabinet, avec les mêmes lectures qu'un jeton inconnu ; cabinet
// qui ne propose plus le lien) ·
// 410 expire | annule | utilise, sans donnée · 413 trop_lourd (corps de plus de 1 Kio) · 429 · 500 serveur. Toute
// réponse, erreurs comprises : Cache-Control private, no-store et Referrer-Policy no-referrer.
// Limite : 30 lectures par adresse IP (préfixe /64 en IPv6) et par 10 minutes, contrôlée avant toute lecture du corps.

import { NextResponse, type NextRequest } from 'next/server'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { ipDebitConstatQr } from '@/lib/vitfixsignal/constat-dde/cle-ip'
import { lireJsonBorneQr, reponseErreur, reponseInvalide } from '@/lib/vitfixsignal/serveur'
import { lectureLienSchema } from '@/lib/vitfixsignal/constat-dde/liens'
import { entetesInviteLienQr, lireLienConstatQr, type LectureLienConstatQr } from '@/lib/vitfixsignal/constat-dde/serveur-liens'

const CONTEXTE = '[VITFIX SIGNAL]'
const LECTURES_PAR_IP = 30
const FENETRE_LECTURES_MS = 10 * 60_000
/** Corps refusé au-delà (413) : un corps valable tient en moins de 100 octets. */
const CORPS_MAX_OCTETS = 1024

const STATUT_ERREUR: Readonly<Record<Exclude<LectureLienConstatQr['statut'], 'ok'>, number>> = {
  introuvable: 404,
  expire: 410,
  annule: 410,
  utilise: 410,
  serveur: 500,
}

export async function POST(request: NextRequest) {
  try {
    if (!(await checkRateLimit(`qr_constat_lecture_${ipDebitConstatQr(request)}`, LECTURES_PAR_IP, FENETRE_LECTURES_MS))) {
      return entetesInviteLienQr(rateLimitResponse())
    }
    const corps = await lireJsonBorneQr(request, CORPS_MAX_OCTETS)
    if (corps.trop) return entetesInviteLienQr(reponseErreur('trop_lourd', 413))
    const validation = validateBody(lectureLienSchema, corps.corps)
    if (!validation.success) return entetesInviteLienQr(reponseInvalide(validation.error))

    const lien = await lireLienConstatQr(validation.data.jeton, validation.data.identifiant)
    if (lien.statut !== 'ok') return entetesInviteLienQr(reponseErreur(lien.statut, STATUT_ERREUR[lien.statut]))
    const { partie, role, createurNom, instantane, expireLe, habillage, cabinetNom, logo, contact, politiqueUrl } = lien
    return entetesInviteLienQr(NextResponse.json({ partie, role, createurNom, instantane, expireLe, habillage, cabinetNom, logo, contact, politiqueUrl }))
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} lecture d’un lien du constat par l’invité (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return entetesInviteLienQr(reponseErreur('serveur', 500))
  }
}
