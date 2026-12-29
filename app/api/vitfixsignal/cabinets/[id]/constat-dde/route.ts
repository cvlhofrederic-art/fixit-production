// app/api/vitfixsignal/cabinets/[id]/constat-dde/route.ts
//
// Proposition du constat amiable dégât des eaux : réglage d'un cabinet client (décision du 07/12/2026), super admin
// seul (rôle ET liste d'e-mails, jamais la « vue en tant que ») :
// GET — le réglage : 200 { reglage: { active, activeLe, logo, logoLe, adresse, couleurPrincipale, couleurAccent, lien,
//   lienLe }, langue }.
// PUT — l'état complet demandé : { active, logo, adresse, accordEcrit } (constatDdeCabinetQrSchema). Activer exige
//   l'adresse du cabinet (inscrite dans la rubrique « syndic » du constat) et la déclaration de son accord écrit ;
//   « logo » enregistre l'accord, distinct, pour le logo sur la PAGE du constat (jamais sur le document). Écrit par
//   signalements_qr_regler_constat_dde_cabinet (migration 20261207d), en une transaction avec le journal
//   (cabinet.modifie, noms de champs seulement) ; p_acteur = la session, jamais le corps. 200 { reglage, modifie }.
//   Plan Signal'Eau du 09/12/2026 (tâche 8) : le corps peut porter en plus { couleurPrincipale, couleurAccent, lien },
//   les trois ensemble (couleur null : celle de l'outil). Couleurs normalisées en « #rrggbb » minuscules par le schéma,
//   contraste revérifié ici (principale ≥ 4,5 et accent ≥ 3 contre le blanc, sinon 400 couleur_illisible), puis écrites
//   par signalements_qr_regler_constat_signaleau_cabinet (migration 20261209) AVANT le réglage du 07/12/2026 : sans
//   cette fonction (inconnue de PostgreSQL ou de PostgREST), couleurs ou lien demandés → 409 migration_requise sans rien écrire ; couleurs par
//   défaut et lien éteint → le réglage du 07/12/2026 passe seul. Sans ces trois champs : réglage du 07/12/2026 seul.
//   La réponse rend ce que la base a enregistré : couleurs et lien rendus par la fonction du 09/12/2026, sinon lus
//   avant l'écriture (le réglage du 07/12/2026 n'y touche pas). GET et lecture avant écriture : essai complet, jamais la
//   mémoire « colonnes absentes » de la page publique.
//   Relecture juridique de la tâche 16 (10/12/2026) : lien demandé alors que le cabinet n'a pas d'adresse de contact ou
//   de politique de confidentialité valables (réglages de diffusion) → 409 cabinet_incomplet { manque: ['contact',
//   'politique'] }, rien d'écrit : la page de la personne invitée les lui donne (RGPD, art. 13).
// Cabinet inconnu ou id hors format → 404 ; corps refusé → 400 invalide ; migration absente → 503 base_absente
// (journalisé une fois). Jamais en cache. Cette route ne voit ni ne reçoit AUCUNE donnée d'un constat.

import { type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { constatDdeCabinetQrSchema, validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import {
  controlerAccesQr, estUuid, lireCabinetQr, reponseErreur, reponseErreurSqlQr, reponseInvalide, reponsePriveeQr, structureAbsenteQr,
  type ControleAccesQr, type ErreurBase,
} from '@/lib/vitfixsignal/serveur'
import {
  fonctionSignalEauAbsenteQr, journaliserRepliConstatDdeQr, journaliserRepliSignalEauQr, lireManqueLienConstatDdeQr, lireReglageConstatDdeQr,
} from '@/lib/vitfixsignal/constat-dde/serveur'
import { couleurOuNullQr, reglageConstatDdeDepuisLigneQr } from '@/lib/vitfixsignal/constat-dde/reglage'
import { couleurAccentAcceptableQr, couleurPrincipaleAcceptableQr } from '@/lib/vitfixsignal/constat-dde/couleurs'

const CONTEXTE = '[VITFIX SIGNAL]'

type Contexte = { params: Promise<{ id: string }> }
type Controle = Extract<ControleAccesQr, { ok: true }>
/** Couleurs de l'outil et lien d'invitation demandés (couleur null : celle de l'outil). */
type HabillageDemande = { couleurPrincipale: string | null; couleurAccent: string | null; lien: boolean }
/** Couleurs et lien tels que la base les porte (colonnes de signalements_qr_cabinets). */
type LigneSignalEau = { constat_dde_couleur_principale: string | null; constat_dde_couleur_accent: string | null; constat_dde_lien_active_le: string | null }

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

/** Contraste contre le blanc, revérifié par le serveur (le navigateur ne fait foi de rien). */
const habillageLisible = (h: HabillageDemande): boolean =>
  (h.couleurPrincipale === null || couleurPrincipaleAcceptableQr(h.couleurPrincipale))
  && (h.couleurAccent === null || couleurAccentAcceptableQr(h.couleurAccent))

/**
 * Couleurs et lien écrits par signalements_qr_regler_constat_signaleau_cabinet (journal cabinet.modifie, jamais une
 * couleur). ligne : ce que la base a enregistré ; null : fonction absente et rien demandé (le réglage du 07/12/2026
 * passe seul). Échec : la réponse à rendre, rien d'écrit.
 */
async function ecrireHabillage(
  cabinet: string, h: HabillageDemande, acteur: string,
): Promise<{ ok: true; ligne: LigneSignalEau | null } | { ok: false; reponse: Response }> {
  const operation = 'réglage des couleurs et du lien du constat'
  const { data, error } = await supabaseAdmin.rpc('signalements_qr_regler_constat_signaleau_cabinet', {
    p_cabinet: cabinet, p_couleur_principale: h.couleurPrincipale, p_couleur_accent: h.couleurAccent, p_lien: h.lien, p_acteur: acteur,
  })
  if (error) {
    if (fonctionSignalEauAbsenteQr(error)) {
      journaliserRepliSignalEauQr(operation, error)
      const demande = h.couleurPrincipale !== null || h.couleurAccent !== null || h.lien
      return demande ? { ok: false, reponse: reponseErreur('migration_requise', 409) } : { ok: true, ligne: null }
    }
    if (error.code === '23514') {
      // Le schéma a déjà normalisé les couleurs : un refus de la base signale un écart entre les deux contrôles.
      logger.warn(`${CONTEXTE} ${operation} : refusé par la base`, { code: error.code, cabinet })
      return { ok: false, reponse: reponseInvalide('couleur: réglage refusé') }
    }
    return { ok: false, reponse: reponseErreurSqlQr(error, operation, { cabinet }) }
  }
  const r = (data ?? null) as Record<string, unknown> | null
  if (!r || !couleurOuNullQr(r.couleur_principale) || !couleurOuNullQr(r.couleur_accent) || !(r.lien_le === null || typeof r.lien_le === 'string')) {
    logger.error(`${CONTEXTE} ${operation} : réponse de la base inattendue`, { cabinet })
    return { ok: false, reponse: reponseErreur('serveur', 500) }
  }
  return {
    ok: true,
    ligne: { constat_dde_couleur_principale: r.couleur_principale, constat_dde_couleur_accent: r.couleur_accent, constat_dde_lien_active_le: r.lien_le },
  }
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
    const { active, logo, adresse, couleurPrincipale, couleurAccent, lien } = validation.data
    // Le schéma garantit les trois ensemble ou aucun.
    const habillage: HabillageDemande | null =
      couleurPrincipale === undefined || couleurAccent === undefined || lien === undefined ? null : { couleurPrincipale, couleurAccent, lien }
    if (habillage && !habillageLisible(habillage)) return reponseErreur('couleur_illisible', 400)

    // État avant écriture : cabinet connu, et couleurs et lien rendus quand le corps ne les règle pas.
    const avant = await lireReglageConstatDdeQr(id)
    if (!avant.ok) return reponseErreurReglage(avant.erreur, 'lecture du réglage du constat', id)
    if (!avant.reglage) return reponseErreur('introuvable', 404)

    // Lien demandé : le cabinet doit avoir une adresse de contact et une politique de confidentialité, que la page de la
    // personne invitée lui donne (relecture juridique de la tâche 16) ; sinon rien n'est écrit.
    if (habillage?.lien) {
      const contact = await lireManqueLienConstatDdeQr(id)
      if (!contact.ok) return reponseErreurSqlQr(contact.erreur, 'lecture du contact du cabinet', { cabinet: id })
      if (contact.manque.length > 0) return reponsePriveeQr({ error: 'cabinet_incomplet', manque: contact.manque }, 409)
    }

    const acteur = acces.controle.user.id
    const ecrit = habillage ? await ecrireHabillage(id, habillage, acteur) : null
    if (ecrit && !ecrit.ok) return ecrit.reponse

    const { data, error } = await supabaseAdmin.rpc('signalements_qr_regler_constat_dde_cabinet', {
      p_cabinet: id, p_active: active, p_logo: logo, p_adresse: adresse, p_acteur: acteur,
    })
    if (error) return reponseErreurReglage(error, 'réglage du constat d’un cabinet', id)
    const rendu = (data ?? null) as Record<string, unknown> | null
    if (!rendu || typeof rendu.modifie !== 'boolean') {
      logger.error(`${CONTEXTE} réglage du constat d’un cabinet : réponse de la base inattendue`, { cabinet: id })
      return reponseErreur('serveur', 500)
    }
    const a = avant.reglage
    const reglage = reglageConstatDdeDepuisLigneQr({
      constat_dde_active_le: rendu.active_le, constat_dde_logo_le: rendu.logo_le, constat_dde_adresse: rendu.adresse,
      ...(ecrit?.ligne ?? {
        constat_dde_couleur_principale: a.couleurPrincipale, constat_dde_couleur_accent: a.couleurAccent, constat_dde_lien_active_le: a.lienLe,
      }),
    })
    const modifie = rendu.modifie
      || reglage.couleurPrincipale !== a.couleurPrincipale || reglage.couleurAccent !== a.couleurAccent || reglage.lien !== a.lien
    return reponsePriveeQr({ reglage, modifie })
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} réglage du constat d’un cabinet`, { message: e instanceof Error ? e.name : 'inconnue' }, e)
    return reponseErreur('serveur', 500)
  }
}
