// app/api/cron/vitfixsignal-purge-cloture/route.ts
//
// GET — purge des données de clôture de Vitfix Signal (décision du 07/12/2026 : le commentaire adressé au déclarant et
// la raison d'un e-mail non envoyé sont effacés 12 mois après la clôture ; le signalement reste). Appelée CHAQUE JOUR
// par GitHub Actions (.github/workflows/crons.yml, job vitfixsignal-purge-cloture ; le Worker n'a pas de cron) : la
// conservation suit le calendrier, pas l'activité de l'espace.
//   - en-tête « Authorization: Bearer <CRON_SECRET> », comme les autres routes de crons.yml, comparé À TEMPS CONSTANT
//     (empreintes SHA-256 de longueur fixe) ; secret absent côté serveur, en-tête absent ou faux → 401 au corps
//     neutre, AVANT tout autre appel (ni base, ni limiteur) ;
//   - la purge est lancée sans condition (fonction SQL signalements_qr_cloture_purger, rejouable : relancée, elle ne
//     trouve plus rien) ; réussie, elle consomme le jeton du jour, que lisent les filets (clôture, reprise) ;
//   - puis, dans son propre try et même si la purge des clôtures a échoué, celle des liens expirés du constat
//     Signal'Eau (plan du 09/12/2026, tâche 6 ; depuis le 10/12/2026 un lien annulé ou repris, vidé par le serveur,
//     reste jusqu'à son expiration ; fonction SQL signalements_qr_constat_liens_purger, migration 20261209 ;
//     lib/vitfixsignal/constat-dde/serveur-liens.ts) ;
//   - 200 { lignes, liens } ; migration 20261207 absente → 200 { lignes: 0, migration: 'absente', liens } (sans elle,
//     aucune donnée de clôture n'existe : rien à effacer, et le calendrier ne doit pas échouer chaque jour pour cela) ;
//     migration 20261209 absente → liens 0 (repli journalisé une fois) ; toute autre erreur de l'une ou l'autre purge →
//     500, le job du calendrier échoue et se voit (l'autre purge a été faite).
// Journal serveur : nombres et codes seulement.

import { NextResponse, type NextRequest } from 'next/server'
import { createHash, timingSafeEqual } from 'node:crypto'
import { logger } from '@/lib/logger'
import { reponseErreur } from '@/lib/vitfixsignal/serveur'
import { purgerCloturesQr } from '@/lib/vitfixsignal/serveur-cloture'
import { purgerLiensConstatQr } from '@/lib/vitfixsignal/constat-dde/serveur-liens'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const CONTEXTE = '[VITFIX SIGNAL]'

const empreinte = (valeur: string): Buffer => createHash('sha256').update(valeur, 'utf8').digest()

/** Secret configuré ET en-tête égal, comparés à temps constant ; jamais d'égalité vide = vide ni « Bearer undefined ». */
function secretValable(entete: string | null): boolean {
  const attendu = process.env.CRON_SECRET ?? ''
  if (attendu === '' || !entete) return false
  return timingSafeEqual(empreinte(entete), empreinte(`Bearer ${attendu}`))
}

/** Purge des clôtures : ce qu'en dit la réponse (200), ou null quand elle a échoué (500). */
async function purgeDesClotures(): Promise<{ lignes: number; migration?: 'absente' } | null> {
  try {
    const purge = await purgerCloturesQr()
    if (purge.ok) return { lignes: purge.lignes }
    if (purge.raison === 'migration_absente') return { lignes: 0, migration: 'absente' }
    return null
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} purge des clôtures (calendrier)`, { message: e instanceof Error ? e.name : 'inconnue' }, e)
    return null
  }
}

/** Purge des liens du constat : leur nombre, ou null quand elle a échoué (500 ; code de la base déjà au journal). */
async function purgeDesLiens(): Promise<number | null> {
  try {
    return await purgerLiensConstatQr()
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} purge des liens du constat (calendrier)`, { message: e instanceof Error ? e.name : 'inconnue' }, e)
    return null
  }
}

export async function GET(request: NextRequest) {
  if (!secretValable(request.headers.get('authorization'))) return reponseErreur('non_autorise', 401)
  // L'une après l'autre, chacune dans son try : l'échec de la première n'empêche pas la seconde.
  const clotures = await purgeDesClotures()
  const liens = await purgeDesLiens()
  if (clotures === null || liens === null) return reponseErreur('serveur', 500)
  return NextResponse.json({ ...clotures, liens })
}
