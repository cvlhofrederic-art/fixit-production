// app/api/vitfixsignal/constat/devis/route.ts
//
// POST — demande de devis adressée à Vitfix depuis le constat amiable dégât des eaux Signal'Eau (plan du 09/12/2026,
// tâche 7 ; décisions du 10/12/2026). Le résident qui vient de signaler une fuite chez lui demande un devis de
// réparation de ses dommages : l'e-mail part à l'adresse de contact de la société Vitfix, sans compte et sans pièce
// jointe (lib/vitfixsignal/email-constat.ts). Route publique, sans session : seule la preuve de signalement rendue par le
// dépôt l'ouvre (le jeton du QR code ne suffit jamais). Aucun réglage du cabinet pour le devis, mais le constat doit
// être actif à son cabinet : sinon la même réponse qu'une preuve fausse (l'état du cabinet n'est pas révélé).
// Corps (demandeDevisSchema, lib/vitfixsignal/constat-dde/devis.ts) : { preuve, nom, telephone, email?, adresse,
// dommages, assureur?, contrat? } ; tout autre champ est écarté et n'atteint jamais l'e-mail.
// Réponses : 201 { ok: true } · 400 invalide · 403 preuve_invalide · 413 trop_lourd (corps de plus de 16 Kio, annoncé
// ou lu par morceaux : lireJsonBorneQr) · 429 (limite par adresse IP) | plafond_devis (limite du signalement) · 500
// serveur · 502 envoi_impossible.
// Limites, toutes deux avant l'envoi : 3 demandes par adresse IP et par heure, contrôlées avant toute lecture du corps ;
// 2 par signalement et par jour, contrôlées une fois la preuve reconnue (une preuve refusée n'en consomme aucune).
// Rien n'est écrit en base. Journal : jamais le nom, le téléphone, l'adresse ni l'e-mail du résident.

import { type NextRequest } from 'next/server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { lireJsonBorneQr, reponseErreur, reponseInvalide, reponsePriveeQr } from '@/lib/vitfixsignal/serveur'
import { numeroSignalementQr } from '@/lib/vitfixsignal/types'
import { demandeDevisSchema } from '@/lib/vitfixsignal/constat-dde/devis'
import { verifierPreuveConstatQr } from '@/lib/vitfixsignal/constat-dde/preuve'
import { constatOuvertParPreuveQr } from '@/lib/vitfixsignal/constat-dde/serveur-liens'
import { envoyerDemandeDevisQr } from '@/lib/vitfixsignal/email-constat'

const CONTEXTE = '[VITFIX SIGNAL]'
const DEMANDES_PAR_IP = 3
const FENETRE_IP_MS = 60 * 60_000
const DEMANDES_PAR_SIGNALEMENT = 2
const FENETRE_SIGNALEMENT_MS = 24 * 60 * 60_000
/**
 * Corps refusé au-delà (413) : sans lecture s'il est annoncé plus lourd, sinon lecture arrêtée à la limite (envoi par
 * morceaux) ; un corps valable tient en moins de 4 Kio.
 */
const CORPS_MAX_OCTETS = 16 * 1024

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request)
    if (!(await checkRateLimit(`qr_constat_devis_ip_${ip}`, DEMANDES_PAR_IP, FENETRE_IP_MS))) return rateLimitResponse()

    const corps = await lireJsonBorneQr(request, CORPS_MAX_OCTETS)
    if (corps.trop) return reponseErreur('trop_lourd', 413)
    const validation = validateBody(demandeDevisSchema, corps.corps)
    if (!validation.success) return reponseInvalide(validation.error)
    const { preuve: preuveSaisie, ...demande } = validation.data

    const preuve = await verifierPreuveConstatQr(preuveSaisie)
    if (!preuve) return reponseErreur('preuve_invalide', 403)
    const ouvert = await constatOuvertParPreuveQr(preuve, 'demande de devis')
    if (!ouvert.ok) return ouvert.erreur === 'serveur' ? reponseErreur('serveur', 500) : reponseErreur('preuve_invalide', 403)

    if (!(await checkRateLimit(`qr_constat_devis_sig_${preuve.signalementId}`, DEMANDES_PAR_SIGNALEMENT, FENETRE_SIGNALEMENT_MS))) {
      logger.warn(`${CONTEXTE} demande de devis refusée : limite du signalement atteinte`, { signalement: preuve.signalementId })
      return reponseErreur('plafond_devis', 429)
    }

    const envoi = await envoyerDemandeDevisQr({
      numeroSignalement: numeroSignalementQr(preuve.signalementId),
      nom: demande.nom,
      telephone: demande.telephone,
      email: demande.email,
      adresse: demande.adresse,
      dommages: demande.dommages,
      assureur: demande.assureur,
      contrat: demande.contrat,
    })
    if (!envoi.success) {
      logger.error(`${CONTEXTE} demande de devis refusée par le service d’e-mail`, { signalement: preuve.signalementId })
      return reponseErreur('envoi_impossible', 502)
    }
    return reponsePriveeQr({ ok: true }, 201)
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} demande de devis (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return reponseErreur('serveur', 500)
  }
}
