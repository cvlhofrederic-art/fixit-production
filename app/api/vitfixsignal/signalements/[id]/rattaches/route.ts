// app/api/vitfixsignal/signalements/[id]/rattaches/route.ts
//
// GET — signalements rattachés à celui-ci (« C'est le même problème », signalement_lie_id) et encore ouverts, de proche
// en proche : ceux que « Marquer résolu » emportera avec lui, et qui resteront ouverts après « Classer sans suite »
// (décision du 07/12/2026). Lu par le panneau de clôture AVANT la confirmation. Même accès et même portée que le
// changement de statut : super admin, ou gestionnaire dans SA portée (signalement hors portée → 404, comme un
// inconnu ; rattachés hors portée, et ce qui leur est rattaché : ni comptés ni listés, la clôture ne les touchera pas).
// Lecture seule. Réponse : { ouverts, rattaches } — leur nombre, et pour chacun de quoi le reconnaître (décision du
// 07/12/2026 : le panneau montre QUI ils sont) : identifiant (d'où le numéro), prénom, nom, bâtiment, étage, lot, et
// rien d'autre (ni e-mail, ni téléphone, ni description). Lecture par select('*') : une colonne absente donne un
// champ vide, jamais une erreur.

import type { NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { droitsSurCoproprieteQr } from '@/lib/vitfixsignal/acces-espace'
import { rattachesAClotureQr } from '@/lib/vitfixsignal/serveur-cloture'
import {
  TABLE_SIGNALEMENTS_QR, controlerAccesQr, estUuid, porteeDuProfilQr, reponseErreur, reponseErreurSqlQr, reponseLectureGestionnaireQr,
  reponsePriveeQr, signalementDepuisLigne, type LigneSignalementQr,
} from '@/lib/vitfixsignal/serveur'
import type { PorteeQr, RattacheOuvertQr } from '@/lib/vitfixsignal/types'

const CONTEXTE = '[VITFIX SIGNAL]'

/** Les six champs du panneau, écrits un par un : aucune autre colonne de la ligne ne peut passer dans la réponse. */
function rattacheOuvertQr(ligne: LigneSignalementQr): RattacheOuvertQr {
  const s = signalementDepuisLigne(ligne, '')
  return { id: s.id, prenom: s.prenom, nom: s.nom, batiment: s.batiment, etage: s.etage, numLot: s.numLot }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ip = getClientIP(request)
    if (!(await checkRateLimit(`qr_signalement_rattaches_${ip}`, 120, 60_000))) return rateLimitResponse()
    const controle = await controlerAccesQr(request, { profils: ['super_admin', 'gestionnaire'] })
    if (!controle.ok) return controle.reponse
    const profil = controle.profil

    const { id } = await params
    if (!estUuid(id)) return reponseErreur('introuvable', 404)
    const lu = await supabaseAdmin.from(TABLE_SIGNALEMENTS_QR).select('id, copropriete_id').eq('id', id).maybeSingle()
    if (lu.error) return reponseErreurSqlQr(lu.error, 'lecture du signalement', { signalement: id })
    const signalement = (lu.data as { id: string; copropriete_id: string } | null) ?? null
    if (!signalement) return reponseErreur('introuvable', 404)

    let portee: PorteeQr | null = null
    if (profil.type === 'gestionnaire') {
      const lue = await porteeDuProfilQr(profil)
      if (!lue.ok) return reponseLectureGestionnaireQr(lue.erreur, 'portée d’un gestionnaire', { gestionnaire: profil.gestionnaireId })
      if (!droitsSurCoproprieteQr('gestionnaire', signalement.copropriete_id, lue.valeur).changerStatut) return reponseErreur('introuvable', 404)
      portee = lue.valeur
    }
    const porteeLue = portee
    const rattaches = await rattachesAClotureQr(
      id, (coproprieteId) => porteeLue === null || droitsSurCoproprieteQr('gestionnaire', coproprieteId, porteeLue).changerStatut,
    )
    if (!rattaches.ok) return reponseErreurSqlQr(rattaches.erreur, 'lecture des signalements rattachés', { signalement: id })
    return reponsePriveeQr({ ouverts: rattaches.valeur.length, rattaches: rattaches.valeur.map(rattacheOuvertQr) })
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} signalements rattachés`, { message: e instanceof Error ? e.name : 'inconnue' }, e)
    return reponseErreur('serveur', 500)
  }
}
