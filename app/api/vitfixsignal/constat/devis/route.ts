// app/api/vitfixsignal/constat/devis/route.ts
//
// POST — demande de devis adressée à Vitfix depuis le constat amiable dégât des eaux Signal'Eau (plan du 09/12/2026,
// tâche 7 ; décisions du 10/12/2026). Le résident qui vient de signaler une fuite chez lui demande un devis de
// réparation de ses dommages : l'e-mail part à l'adresse de contact de la société Vitfix, sans compte et sans pièce
// jointe (lib/vitfixsignal/email-constat.ts). Route publique, sans session : seule la preuve de signalement rendue par le
// dépôt l'ouvre (le jeton du QR code ne suffit jamais). Aucun réglage du cabinet pour le devis, mais le constat doit
// être actif à son cabinet : sinon la même réponse qu'une preuve fausse (l'état du cabinet n'est pas révélé).
// Corps (demandeDevisSchema, lib/vitfixsignal/constat-dde/devis.ts) : { preuve, nom, telephone, email?, adresse,
// dommages, assureur? } ; tout autre champ est écarté et n'atteint jamais l'e-mail.
// Réponses : 201 { ok: true } · 400 invalide · 403 preuve_invalide · 413 trop_lourd (corps de plus de 16 Kio, annoncé
// ou lu par morceaux : lireJsonBorneQr) · 429 (limite par adresse IP) | plafond_devis (limite du signalement, de la
// copropriété ou de tout le service) · 500 serveur · 502 envoi_impossible · 503 indisponible (en production sans
// stockage partagé des débits : les plafonds ci-dessous ne tiendraient pas ; lib/vitfixsignal/constat-dde/plafonds.ts ;
// rien n'est lu ni compté).
// Limites, toutes avant l'envoi : 3 demandes par adresse IP (préfixe /64 en IPv6) et par heure, contrôlées avant toute
// lecture du corps ; puis, une fois la preuve reconnue (une preuve refusée n'en consomme aucune), 2 par signalement,
// 5 par copropriété et 50 pour tout le service, sur 24 heures (vague de correction du lot 1, 10/12/2026 : chaque
// demande est un e-mail à la société Vitfix), de la plus étroite à la plus large.
// Tour 2 du lot 1 (10/12/2026) : le plafond du service est LU avant l'envoi (rateLimitDisponible) et décompté seulement
// une fois l'e-mail parti : un envoi refusé par le service d'e-mail ne l'entame pas, sinon une panne de ce service
// fermerait le devis à tous pour 24 heures. Des demandes simultanées peuvent lire « il reste une place » ensemble et
// dépasser 50 de quelques unités : la borne reste de cet ordre. Les limites du signalement et de la copropriété
// restent prises avant l'envoi. Plafond de la copropriété ou du service atteint : le nom du plafond part à Sentry.
// Rien n'est écrit en base. Journal : jamais le nom, le téléphone, l'adresse ni l'e-mail du résident.
// Interrupteur du service (revue finale de la branche, I2 ; décision 70 du coordinateur, 10/12/2026) : la demande de
// devis est éteinte tant que la variable serveur VITFIXSIGNAL_DEVIS_ACTIF ne vaut pas exactement « 1 »
// (lib/vitfixsignal/variables.ts ; jamais dans wrangler.toml). Éteinte, la route répond comme une route absente : 404
// sans corps, avant toute limite, toute lecture du corps ou de la base, tout journal et tout envoi.
// Toute réponse, erreurs comprises : Cache-Control private, no-store.

import { type NextRequest } from 'next/server'
import { checkRateLimit, rateLimitDisponible, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { ipDebitConstatQr } from '@/lib/vitfixsignal/constat-dde/cle-ip'
import { lireJsonBorneQr, reponseErreur, reponseInvalide, reponsePriveeQr, sansCacheQr } from '@/lib/vitfixsignal/serveur'
import { numeroSignalementQr } from '@/lib/vitfixsignal/types'
import { devisConstatActifQr } from '@/lib/vitfixsignal/variables'
import { demandeDevisSchema } from '@/lib/vitfixsignal/constat-dde/devis'
import { signalerPlafondConstatQr, stockageDebitsAbsentQr } from '@/lib/vitfixsignal/constat-dde/plafonds'
import { verifierPreuveConstatQr } from '@/lib/vitfixsignal/constat-dde/preuve'
import { constatOuvertParPreuveQr } from '@/lib/vitfixsignal/constat-dde/serveur-liens'
import { envoyerDemandeDevisQr } from '@/lib/vitfixsignal/email-constat'

const CONTEXTE = '[VITFIX SIGNAL]'
const DEMANDES_PAR_IP = 3
const FENETRE_IP_MS = 60 * 60_000
const DEMANDES_PAR_SIGNALEMENT = 2
const DEMANDES_PAR_COPROPRIETE = 5
const DEMANDES_DU_SERVICE = 50
const CLE_PLAFOND_SERVICE = 'qr_constat_devis_global'
const FENETRE_JOUR_MS = 24 * 60 * 60_000
/**
 * Corps refusé au-delà (413) : sans lecture s'il est annoncé plus lourd, sinon lecture arrêtée à la limite (envoi par
 * morceaux) ; un corps valable tient en moins de 4 Kio.
 */
const CORPS_MAX_OCTETS = 16 * 1024

/**
 * Plafonds de volume d'une demande dont la preuve est reconnue, du plus étroit au plus large (un refus n'entame pas les
 * suivants) : signalement, copropriété, tout le service. Rend faux, refus journalisé, dès que l'un est atteint. Le
 * plafond du service est seulement LU ici : il est décompté après l'envoi (compterDemandeEnvoyee).
 */
async function sousLesPlafonds(preuve: { signalementId: string; coproprieteId: string }): Promise<boolean> {
  if (!(await checkRateLimit(`qr_constat_devis_sig_${preuve.signalementId}`, DEMANDES_PAR_SIGNALEMENT, FENETRE_JOUR_MS))) {
    logger.warn(`${CONTEXTE} demande de devis refusée : limite du signalement atteinte`, { signalement: preuve.signalementId })
    return false
  }
  if (!(await checkRateLimit(`qr_constat_devis_copro_${preuve.coproprieteId}`, DEMANDES_PAR_COPROPRIETE, FENETRE_JOUR_MS))) {
    logger.warn(`${CONTEXTE} demande de devis refusée : limite de la copropriété atteinte`, { copropriete: preuve.coproprieteId })
    signalerPlafondConstatQr('devis_copropriete')
    return false
  }
  if (!(await rateLimitDisponible(CLE_PLAFOND_SERVICE, DEMANDES_DU_SERVICE, FENETRE_JOUR_MS))) {
    logger.warn(`${CONTEXTE} demande de devis refusée : plafond global du jour atteint`)
    signalerPlafondConstatQr('devis_service')
    return false
  }
  return true
}

/**
 * Demande envoyée : elle entre dans le plafond du service (mêmes arguments que sa lecture). Ne lève pas : l'e-mail est
 * parti, la réponse reste 201 ; un décompte impossible va au journal.
 */
async function compterDemandeEnvoyee(): Promise<void> {
  try {
    await checkRateLimit(CLE_PLAFOND_SERVICE, DEMANDES_DU_SERVICE, FENETRE_JOUR_MS)
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} demande de devis envoyée : décompte du plafond global impossible`, { exception: e instanceof Error ? e.name : 'inconnue' })
  }
}

async function demander(request: NextRequest): Promise<Response> {
  try {
    // Chaque demande est un e-mail, sous des plafonds comptés hors de la base : sans stockage partagé, tout est refusé.
    if (stockageDebitsAbsentQr()) return reponseErreur('indisponible', 503)
    const ip = ipDebitConstatQr(request)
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

    if (!(await sousLesPlafonds(preuve))) return reponseErreur('plafond_devis', 429)

    const envoi = await envoyerDemandeDevisQr({
      numeroSignalement: numeroSignalementQr(preuve.signalementId),
      nom: demande.nom,
      telephone: demande.telephone,
      email: demande.email,
      adresse: demande.adresse,
      dommages: demande.dommages,
      assureur: demande.assureur,
    })
    if (!envoi.success) {
      logger.error(`${CONTEXTE} demande de devis refusée par le service d’e-mail`, { signalement: preuve.signalementId })
      return reponseErreur('envoi_impossible', 502)
    }
    await compterDemandeEnvoyee()
    return reponsePriveeQr({ ok: true }, 201)
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} demande de devis (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return reponseErreur('serveur', 500)
  }
}

export async function POST(request: NextRequest) {
  // Devis éteint pour le service : rien n'est lu, compté ni journalisé.
  if (!devisConstatActifQr()) return sansCacheQr(new Response(null, { status: 404 }))
  return sansCacheQr(await demander(request))
}
