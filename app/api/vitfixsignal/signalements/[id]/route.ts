// app/api/vitfixsignal/signalements/[id]/route.ts
//
// PATCH — statut d'un signalement QR (espace Vitfix Signal : super admin, et depuis la PR 2 le gestionnaire connecté
// dans SA portée), P1-R7 : en_attente, acceptee, en_cours, terminee, annulee. La copropriété du signalement est lue
// AVANT l'écriture, et la mise à jour est conditionnée par elle (fenêtre entre contrôle et écriture fermée) et par le
// statut attendu (statutAttendu : sinon 409 conflit_statut). Trace statut_modifie_le / _par / _profil et journal
// { de, vers }. Le super admin peut encore envoyer { statut } seul (écran actuel) ; le gestionnaire doit envoyer
// statutAttendu (400 sinon). Gestionnaire : copropriété du signalement hors de sa portée (relue à chaque appel) → 404
// SANS écriture ; journal avec son profil et sa fiche. La réponse garde misAJourLe (lu par changerStatutSignalementQr).
// Colonnes statut_modifie_* absentes (migration du 11/11/2026 non appliquée) : écriture rejouée sans elles.
//
// Clôture (décision du 07/12/2026) — statut « terminee » ou « annulee », règles dans lib/vitfixsignal/serveur-cloture.ts :
//   - corps : prevenirDeclarant (absent = faux : les appels d'avant n'envoient rien) et commentaire, validés par Zod ;
//   - l'écriture est TOUJOURS conditionnée par un statut : statutAttendu, sinon le statut lu. Elle ne réussit donc
//     qu'une fois ; rien écrit → 409 conflit_statut (un autre l'a changé entre-temps), et aucun e-mail ne part ;
//   - c'est une clôture quand la CONDITION écrite n'est pas déjà le statut demandé : la décision se prend sur ce que
//     l'écriture exige, pas sur une lecture qui a pu vieillir. E-mail au déclarant seulement dans ce cas ;
//   - condition égale au statut demandé (demande rejouée) : RIEN n'est fait — ni trace du statut, ni ligne de journal,
//     ni e-mail, ni commentaire, et aucun rattaché n'est lu ni clôturé (un rattaché rouvert depuis reste ouvert) ;
//     200 sans « cloture » s'il est bien à ce statut, 409 conflit_statut sinon ;
//   - condition = l'AUTRE statut de clôture (traité → classé sans suite, ou l'inverse) : 409 deja_cloture, rien
//     n'est écrit ; le gestionnaire rouvre d'abord le signalement (le déclarant ne reçoit pas deux clôtures) ;
//   - « terminee » seulement : signalements rattachés encore ouverts clôturés avec lui, dans la portée du profil,
//     journal et e-mail chacun (un e-mail par adresse). « annulee » n'emporte aucun rattaché ;
//   - l'échec d'un e-mail ou d'un rattaché ne défait jamais le changement de statut ;
//   - réponse : le signalement comme avant, plus « cloture » (un booléen et deux nombres, aucun détail) ;
//   - conservation : la purge des clôtures de plus de 12 mois (filet du calendrier) est lancée APRÈS la réponse
//     (after de next/server), jamais avant elle.

import { NextResponse, after, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { statutSignalementQrSchema, validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { droitsSurCoproprieteQr } from '@/lib/vitfixsignal/acces-espace'
import { estStatutClotureQr, type StatutClotureQr } from '@/lib/vitfixsignal/cloture'
import {
  detailsJournalClotureQr, ecrireClotureQr, purgerCloturesSiBesoinQr, suiteClotureQr, type ActeurClotureQr, type DemandeClotureQr,
} from '@/lib/vitfixsignal/serveur-cloture'
import {
  TABLE_SIGNALEMENTS_QR, cabinetDeCoproprieteQr, colonneInconnue, controlerAccesQr, estUuid, journaliserQr, journaliserRepliGestionQr,
  porteeDuProfilQr, reponseErreur, reponseErreurSqlQr, reponseInvalide, reponseLectureGestionnaireQr,
} from '@/lib/vitfixsignal/serveur'
import type { PorteeQr } from '@/lib/vitfixsignal/types'

const CONTEXTE = '[VITFIX SIGNAL]'

interface LigneStatutQr { id: string; copropriete_id: string; statut: string | null }
interface LigneStatutEcritQr { id: string; statut: string; updated_at: string | null; statut_modifie_le?: string | null }

type LigneEcriteQr = { id: string; statut: string | null; updated_at: string | null; statut_modifie_le?: string | null }

/**
 * Filet de la purge des clôtures (le calendrier la lance chaque jour) : planifiée APRÈS l'envoi de la réponse, qu'elle
 * ne retarde donc jamais. Hors d'une requête Next (after indisponible) : rien n'est lancé, le calendrier s'en charge.
 */
function purgerApresLaReponse(): void {
  try {
    after(() => purgerCloturesSiBesoinQr())
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} purge des clôtures non planifiée`, { exception: e instanceof Error ? e.name : 'inconnue' })
  }
}

const reponseStatut = (ligne: LigneEcriteQr, statut: StatutClotureQr): { id: string; statut: string; misAJourLe: string | null; statutModifieLe: string | null } =>
  ({ id: ligne.id, statut: ligne.statut ?? statut, misAJourLe: ligne.updated_at, statutModifieLe: ligne.statut_modifie_le ?? null })

/**
 * Clôture d'un signalement dans la portée du profil (déjà contrôlée pour le signalement lui-même) : écriture
 * conditionnée, journal, puis rattachés et e-mails. `portee` : celle du gestionnaire, null pour le super admin.
 */
async function cloturer(
  avant: LigneStatutQr, statut: StatutClotureQr, corps: { statutAttendu?: string; prevenirDeclarant?: boolean; commentaire?: string },
  acteur: ActeurClotureQr, portee: PorteeQr | null,
): Promise<NextResponse> {
  const statutLu = avant.statut ?? 'en_attente'
  const demande: DemandeClotureQr = { statut, prevenirDeclarant: corps.prevenirDeclarant === true, commentaire: corps.commentaire ?? null }
  // La condition que l'écriture exigera : le statut affiché par l'écran, sinon celui que cette route vient de lire.
  const condition = corps.statutAttendu ?? statutLu
  const peutChanger = (coproprieteId: string): boolean => portee === null || droitsSurCoproprieteQr('gestionnaire', coproprieteId, portee).changerStatut

  if (estStatutClotureQr(condition)) {
    // La demande part d'un signalement déjà clos : rien n'est écrit, aucun rattaché n'est lu, aucun e-mail ne part.
    if (statutLu !== condition) return reponseErreur('conflit_statut', 409)
    // D'une clôture à l'autre : il faut rouvrir d'abord.
    if (condition !== statut) return reponseErreur('deja_cloture', 409)
    // Demande rejouée : le signalement est déjà à ce statut.
    const relu = await supabaseAdmin.from(TABLE_SIGNALEMENTS_QR).select('*').eq('id', avant.id).maybeSingle()
    if (relu.error) return reponseErreurSqlQr(relu.error, 'lecture du signalement', { signalement: avant.id })
    return NextResponse.json({ signalement: reponseStatut((relu.data as LigneEcriteQr | null) ?? { id: avant.id, statut, updated_at: null }, statut) })
  }

  const ecrit = await ecrireClotureQr({ id: avant.id, coproprieteId: avant.copropriete_id, statutLu: condition, statut, acteur })
  if (!ecrit.ok) return reponseErreurSqlQr(ecrit.erreur, 'clôture d’un signalement', { signalement: avant.id })
  // Rien écrit : le statut n'est plus celui que l'écran (ou cette route) a lu.
  if (!ecrit.ligne) return reponseErreur('conflit_statut', 409)
  await journaliserQr({
    action: 'signalement.statut',
    cabinetId: acteur.profil === 'gestionnaire' ? acteur.cabinetId : await cabinetDeCoproprieteQr(avant.copropriete_id),
    acteurId: acteur.userId, profil: acteur.profil, acteurGestionnaireId: acteur.gestionnaireId,
    coproprieteId: avant.copropriete_id, signalementId: avant.id, details: detailsJournalClotureQr(condition, demande),
  })
  const bilan = await suiteClotureQr({ principal: { ligne: ecrit.ligne, colonnesCloture: ecrit.colonnesCloture }, demande, acteur, peutChanger })
  purgerApresLaReponse()
  return NextResponse.json({ signalement: reponseStatut(ecrit.ligne, statut), cloture: bilan })
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ip = getClientIP(request)
    if (!(await checkRateLimit(`qr_signalement_patch_${ip}`, 60, 60_000))) return rateLimitResponse()
    const controle = await controlerAccesQr(request, { profils: ['super_admin', 'gestionnaire'] })
    if (!controle.ok) return controle.reponse
    if (!(await checkRateLimit(`qr_signalement_patch_${controle.user.id}`, 120, 600_000))) return rateLimitResponse()
    const profil = controle.profil

    const { id } = await params
    if (!estUuid(id)) return reponseErreur('introuvable', 404)
    const body: unknown = await request.json().catch(() => null)
    const validation = validateBody(statutSignalementQrSchema, body)
    if (!validation.success) return reponseInvalide(validation.error)
    const { statut, statutAttendu } = validation.data
    const { prevenirDeclarant, commentaire } = validation.data as { prevenirDeclarant?: boolean; commentaire?: string }
    // L'écran d'un gestionnaire envoie toujours le statut qu'il a affiché (deux gestionnaires sur la même copropriété).
    if (profil.type === 'gestionnaire' && !statutAttendu) return reponseInvalide('statutAttendu : requis')

    const lu = await supabaseAdmin.from(TABLE_SIGNALEMENTS_QR).select('id, copropriete_id, statut').eq('id', id).maybeSingle()
    if (lu.error) return reponseErreurSqlQr(lu.error, 'lecture du signalement', { signalement: id })
    const avant = (lu.data as LigneStatutQr | null) ?? null
    if (!avant) return reponseErreur('introuvable', 404)

    let porteeGestionnaire: PorteeQr | null = null
    if (profil.type === 'gestionnaire') {
      const portee = await porteeDuProfilQr(profil)
      if (!portee.ok) return reponseLectureGestionnaireQr(portee.erreur, 'portée d’un gestionnaire', { gestionnaire: profil.gestionnaireId })
      // Hors portée : la même réponse qu'un signalement inconnu, et rien n'est écrit.
      if (!droitsSurCoproprieteQr('gestionnaire', avant.copropriete_id, portee.valeur).changerStatut) return reponseErreur('introuvable', 404)
      porteeGestionnaire = portee.valeur
    }

    if (estStatutClotureQr(statut)) {
      return await cloturer(avant, statut, { statutAttendu, prevenirDeclarant, commentaire }, {
        userId: controle.user.id, profil: profil.type,
        gestionnaireId: profil.type === 'gestionnaire' ? profil.gestionnaireId : null,
        cabinetId: profil.type === 'gestionnaire' ? profil.cabinetId : null,
      }, porteeGestionnaire)
    }

    const ecrire = (valeurs: Record<string, unknown>, colonnes: string) => {
      let q = supabaseAdmin.from(TABLE_SIGNALEMENTS_QR).update(valeurs).eq('id', id).eq('copropriete_id', avant.copropriete_id)
      if (statutAttendu) q = q.eq('statut', statutAttendu)
      return q.select(colonnes).maybeSingle()
    }
    let r = await ecrire(
      { statut, statut_modifie_le: new Date().toISOString(), statut_modifie_par: controle.user.id, statut_modifie_profil: profil.type },
      'id, statut, updated_at, statut_modifie_le',
    )
    if (colonneInconnue(r.error)) {
      journaliserRepliGestionQr('trace du statut', r.error)
      r = await ecrire({ statut }, 'id, statut, updated_at')
    }
    if (r.error) return reponseErreurSqlQr(r.error, 'changement de statut', { signalement: id })
    const ecrit = (r.data as unknown as LigneStatutEcritQr | null) ?? null
    if (!ecrit) return reponseErreur(statutAttendu ? 'conflit_statut' : 'introuvable', statutAttendu ? 409 : 404)

    await journaliserQr({
      action: 'signalement.statut',
      // Gestionnaire : le cabinet de sa fiche (la copropriété est dans sa portée, donc dans ce cabinet).
      cabinetId: profil.type === 'gestionnaire' ? profil.cabinetId : await cabinetDeCoproprieteQr(avant.copropriete_id),
      acteurId: controle.user.id,
      profil: profil.type,
      acteurGestionnaireId: profil.type === 'gestionnaire' ? profil.gestionnaireId : null,
      coproprieteId: avant.copropriete_id, signalementId: id, details: { de: avant.statut ?? 'en_attente', vers: statut },
    })
    return NextResponse.json({
      signalement: { id: ecrit.id, statut: ecrit.statut, misAJourLe: ecrit.updated_at, statutModifieLe: ecrit.statut_modifie_le ?? null },
    })
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} statut`, { message: e instanceof Error ? e.name : 'inconnue' }, e)
    return reponseErreur('serveur', 500)
  }
}
