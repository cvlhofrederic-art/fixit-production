import { repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { ajDb, type Mandat } from '@/lib/administrateur-judiciaire/db/schema'
import { conversionsStatutsMandats, convertirStatutMaquette } from '@/lib/administrateur-judiciaire/domain/statut-mandat'

/**
 * Conversion unique des statuts « En cours » des mandats déjà enregistrés en « En gestion » (décision du 30/11/2026,
 * questions produit, F30). Appelée au chargement des mandats (db/donnees-store.ts), sans nouvelle version de la base :
 * le champ `statut` existe déjà et n'est pas indexé, seule sa valeur change.
 *
 * - Une seule fois : un mandat converti ne porte plus « En cours », le chargement suivant n'écrit plus rien. Le statut
 *   est relu dans la transaction avant d'écrire : un mandat qu'une autre fenêtre vient de convertir n'est pas réécrit.
 * - Tracée : chaque mandat converti laisse une entrée au journal d'activité (état avant et après), sous l'auteur
 *   ACTEUR_CONVERSION_STATUT_MANDAT ; mandat et journal sont écrits dans la même transaction (tout ou rien).
 * - Écriture refusée par la base (disque plein, quota) : l'erreur est levée ici, et le chargement garde les mandats lus.
 * - Toute autre valeur hors référentiel (« Échéance proche », « Prorogation demandée », « Notification en cours »…) reste
 *   enregistrée telle quelle : elle demeure signalée inconnue, et le mandat reste suivi (domain/statut-mandat.ts).
 */

/** Auteur porté par le journal d'activité et par `updatedBy` pour cette conversion. */
export const ACTEUR_CONVERSION_STATUT_MANDAT = 'VitFix · conversion des statuts « En cours » (décision du 30/11/2026)'

/** Convertit en base les mandats « En cours » parmi ceux qui viennent d'être lus, et rend la liste à jour, dans le même ordre. */
export async function convertirStatutsMandatsEnregistres(mandats: Mandat[]): Promise<Mandat[]> {
  const aConvertir = conversionsStatutsMandats(mandats)
  if (aConvertir.length === 0) return mandats
  const enregistres = new Map<string, Mandat>()
  await ajDb.transaction('rw', [ajDb.mandats, ajDb.activityLog], async () => {
    for (const { mandatId } of aConvertir) {
      const courant = await repoMandats.get(mandatId)
      if (!courant) continue
      const statut = convertirStatutMaquette(courant.statut)
      enregistres.set(
        mandatId,
        statut === courant.statut ? courant : await repoMandats.update(mandatId, { statut }, { actor: ACTEUR_CONVERSION_STATUT_MANDAT }),
      )
    }
  })
  return mandats.map((mandat) => enregistres.get(mandat.id) ?? mandat)
}
