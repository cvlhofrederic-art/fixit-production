// app/api/vitfixsignal/signalements/[id]/rattaches/route.ts
//
// GET — nombre de signalements rattachés à celui-ci (« C'est le même problème », signalement_lie_id) et encore ouverts,
// de proche en proche : ceux qu'une clôture emportera avec lui (décision du 07/12/2026). Lu par le panneau de clôture
// AVANT la confirmation, pour que le gestionnaire sache ce qu'il clôture. Même accès et même portée que le changement
// de statut : super admin, ou gestionnaire dans SA portée (signalement hors portée → 404, comme un inconnu ; rattachés
// hors portée : non comptés, la clôture ne les touchera pas). Lecture seule ; la réponse ne porte qu'un nombre.

import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { droitsSurCoproprieteQr } from '@/lib/vitfixsignal/acces-espace'
import { rattachesAClotureQr } from '@/lib/vitfixsignal/serveur-cloture'
import {
  TABLE_SIGNALEMENTS_QR, controlerAccesQr, estUuid, porteeDuProfilQr, reponseErreur, reponseErreurSqlQr, reponseLectureGestionnaireQr,
} from '@/lib/vitfixsignal/serveur'
import type { PorteeQr } from '@/lib/vitfixsignal/types'

const CONTEXTE = '[VITFIX SIGNAL]'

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
    return NextResponse.json({ ouverts: rattaches.valeur.length })
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} signalements rattachés`, { message: e instanceof Error ? e.name : 'inconnue' }, e)
    return reponseErreur('serveur', 500)
  }
}
