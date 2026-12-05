// app/api/cron/rappels-seguros/route.ts
//
// GET — rappel par e-mail des assurances BTP qui arrivent à leur date de renouvellement (module Seguros, décision du
// 05/12/2026) : dans 30 jours, dans 7 jours, le jour même. Appelé chaque matin à 08:00 UTC par le Cron Trigger du Worker
// (worker/taches-planifiees.ts, wrangler.toml [triggers]). Le travail est dans lib/btp/seguros-rappels-serveur.ts ; ici :
//   - en-tête « Authorization: Bearer CRON_SECRET » (lib/cron/autorisation.ts) ; sinon 401 ;
//   - 200 avec le bilan (des nombres) ; 503 s'il faut rejouer l'appel, ce que fait le Worker une fois, sans doublon
//     (clé d'idempotence par jour et par société) ; 500 sans détail si la lecture de départ échoue ;
//   - passage incomplet (envoi refusé, société non traitée ou laissée au rejeu, liste coupée) : signalé à Sentry.

import { NextResponse, type NextRequest } from 'next/server'
import { logger } from '@/lib/logger'
import { secretCronValide } from '@/lib/cron/autorisation'
import { envoyerRappelsSeguros } from '@/lib/btp/seguros-rappels-serveur'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const attendre = (ms: number) => new Promise<void>(resoudre => { setTimeout(resoudre, ms) })

export async function GET(request: NextRequest) {
  if (!secretCronValide(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const { bilan, rejouer } = await envoyerRappelsSeguros({ maintenantMs: Date.now(), horloge: Date.now, attendre })
    logger.info('[cron/rappels-seguros] terminé', { ...bilan, rejouer })
    if (rejouer || bilan.lotsEnEchec > 0 || bilan.nonTraites > 0 || bilan.coupee) {
      logger.error('[cron/rappels-seguros] passage incomplet', { ...bilan, rejouer }, new Error('rappels des assurances : passage incomplet'))
    }
    return NextResponse.json(bilan, { status: rejouer ? 503 : 200 })
  } catch (err) {
    logger.error('[cron/rappels-seguros] échec', {}, err)
    return NextResponse.json({ error: 'Erreur interne' }, { status: 500 })
  }
}
