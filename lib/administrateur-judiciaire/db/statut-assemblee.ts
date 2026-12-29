import { genererId } from '@/lib/administrateur-judiciaire/db/ids'
import { journaliserActivite } from '@/lib/administrateur-judiciaire/db/repository'
import { ajDb, type Ag, type ChangementStatut } from '@/lib/administrateur-judiciaire/db/schema'
import type { StatutAssemblee } from '@/lib/data/referentiels-gesteam-judiciaire'
import { dateVersIso } from '@/lib/administrateur-judiciaire/domain/dates'
import {
  corrigerDateEffet,
  historiqueCorrige,
  historiqueTrie,
  preparerChangementStatutAg,
  type LigneHistoriqueCorrigee,
} from '@/lib/administrateur-judiciaire/domain/statut-assemblee'

/**
 * Seul point d'écriture du statut d'une assemblée générale (T12). Dans une même transaction : contrôle du changement
 * (domaine), mise à jour du statut de l'AG, ligne d'historique avec sa date d'effet, et deux entrées au journal
 * d'activité. Une erreur n'écrit rien.
 */

export interface OptionsChangementStatut {
  /** Date de l'acte (AAAA-MM-JJ) : convocation envoyée, PV signé, notification présentée. Pas la date de saisie. */
  dateEffet: string
  /** Courrier AR qui prouve l'acte (T30). */
  courrierId?: string | null
  /** Motif obligatoire d'un saut d'étape (J2) ; ignoré pour un passage à l'étape suivante. */
  motif?: string | null
  actor?: string | null
}

export function changerStatutAg(
  agId: string,
  nouveau: StatutAssemblee,
  { dateEffet, courrierId = null, motif = null, actor = null }: OptionsChangementStatut,
): Promise<Ag> {
  return ajDb.transaction('rw', ajDb.ags, ajDb.changementsStatut, ajDb.courriers, ajDb.activityLog, async () => {
    const avant = await ajDb.ags.get(agId)
    if (!avant) throw new Error(`ags introuvable (id=${agId})`)
    if (courrierId && !(await ajDb.courriers.get(courrierId)))
      throw new Error(`Courrier introuvable (id=${courrierId}) : impossible de le rattacher au changement de statut.`)
    const { statut, changement } = preparerChangementStatutAg(avant, nouveau, dateEffet, courrierId, motif)
    const maintenant = new Date().toISOString()
    const apres: Ag = { ...avant, statut, updatedAt: maintenant, updatedBy: actor }
    const ligne: ChangementStatut = {
      ...changement,
      id: genererId(),
      createdAt: maintenant,
      updatedAt: maintenant,
      createdBy: actor,
      updatedBy: actor,
    }
    await ajDb.ags.put(apres)
    await ajDb.changementsStatut.add(ligne)
    await journaliserActivite({ entite: 'ags', entiteId: agId, action: 'update', qui: actor, avant, apres })
    await journaliserActivite({
      entite: 'changementsStatut',
      entiteId: ligne.id,
      action: 'create',
      qui: actor,
      avant: null,
      apres: ligne,
    })
    return apres
  })
}

/**
 * Historique BRUT des statuts d'une AG, du plus ancien au plus récent (par date d'effet) : toutes les lignes, corrections
 * de date comprises (F18), telles qu'elles sont écrites. Une ligne de correction se reconnaît à `corrigeLigneId` : elle
 * porte le même statut des deux côtés (« PV signé » vers « PV signé ») et n'est pas un changement de statut. Les calculs
 * du domaine y lisent la date corrigée (historiqueCorrige, domain/statut-assemblee.ts). Pour afficher ou compter les
 * statuts, lire historiqueStatutAgCorrige ; une requête sur l'index `statutNouveau` écarte les lignes qui portent
 * `corrigeLigneId`.
 */
export async function historiqueStatutAg(agId: string): Promise<ChangementStatut[]> {
  const lignes = await ajDb.changementsStatut.where('[entiteType+entiteId]').equals(['ag', agId]).toArray()
  return historiqueTrie(lignes, agId)
}

/**
 * Historique des statuts d'une AG tel qu'un écran le montre (F18, relecture) : une ligne par changement de statut, à sa
 * date d'effet corrigée quand une correction la remplace (`dateEffetSaisie` garde alors la date d'origine) ; les lignes
 * de correction n'y figurent pas. Même lecture que les calculs du domaine (historiqueCorrige).
 */
export async function historiqueStatutAgCorrige(agId: string): Promise<LigneHistoriqueCorrigee<ChangementStatut>[]> {
  return historiqueCorrige(await historiqueStatutAg(agId), agId)
}

export interface SaisieCorrectionDateEffetAg {
  /** Ligne à corriger : la ligne « PV signé », ou la dernière correction de sa date. */
  ligneId: string
  /** Date d'effet corrigée (AAAA-MM-JJ). */
  dateEffet: string
  /** Motif obligatoire. */
  motif: string
  /** Collaborateur qui corrige : obligatoire, c'est l'auteur de la ligne de correction. */
  actor: string
}

/**
 * Décision du 30/11/2026 (questions produit, F18) : corrige la date d'effet d'une ligne « PV signé » par une NOUVELLE
 * ligne d'historique, qui cite la ligne corrigée et porte le motif, l'auteur et la date ; la ligne d'origine n'est ni
 * modifiée ni effacée, et le statut de l'assemblée ne change pas. Dans une même transaction : contrôle (domaine :
 * corrigerDateEffet, bornes de la date d'après le jour de l'assemblée), ligne de correction, entrée au journal
 * d'activité. Une erreur n'écrit rien. Renvoie la ligne écrite et l'avertissement d'une date au-delà du huitième jour
 * suivant l'assemblée, à montrer au collaborateur.
 */
export function corrigerDateEffetStatutAg(
  agId: string,
  { ligneId, dateEffet, motif, actor }: SaisieCorrectionDateEffetAg,
): Promise<{ correction: ChangementStatut; avertissements: string[] }> {
  return ajDb.transaction('rw', ajDb.ags, ajDb.changementsStatut, ajDb.activityLog, async () => {
    const ag = await ajDb.ags.get(agId)
    if (!ag) throw new Error(`ags introuvable (id=${agId})`)
    const dateAg = dateVersIso(ag.date)
    if (dateAg === null) throw new Error(`Date de l'assemblée illisible (id=${agId}) : la correction d'une date d'effet se contrôle d'après elle.`)
    const lignes = await ajDb.changementsStatut.where('[entiteType+entiteId]').equals(['ag', agId]).toArray()
    const maintenant = new Date()
    const { correction, avertissements } = corrigerDateEffet({ id: agId, date: dateAg }, lignes, {
      ligneId,
      dateEffet,
      motif,
      auteur: actor,
      corrigeLe: dateVersIso(maintenant) ?? '',
    })
    const horodatage = maintenant.toISOString()
    const ligne: ChangementStatut = {
      entiteType: correction.entiteType,
      entiteId: correction.entiteId,
      statutAncien: correction.statutAncien,
      statutNouveau: correction.statutNouveau,
      dateEffet: correction.dateEffet,
      courrierId: correction.courrierId,
      horsSequence: correction.horsSequence,
      motif: correction.motif,
      corrigeLigneId: correction.corrigeLigneId,
      dateEffetRemplacee: correction.dateEffetRemplacee,
      id: genererId(),
      createdAt: horodatage,
      updatedAt: horodatage,
      createdBy: correction.auteur,
      updatedBy: correction.auteur,
    }
    await ajDb.changementsStatut.add(ligne)
    await journaliserActivite({ entite: 'changementsStatut', entiteId: ligne.id, action: 'create', qui: correction.auteur, avant: null, apres: ligne })
    return { correction: ligne, avertissements }
  })
}

/**
 * Relie après coup un changement de statut au courrier qui le prouve (T31) : l'accusé de réception revient souvent
 * après la saisie du changement. Seul `courrierId` est complété ; la date d'effet et les statuts restent inchangés.
 */
export function rattacherPreuveNotification(
  changementId: string,
  courrierId: string,
  { actor = null }: { actor?: string | null } = {},
): Promise<ChangementStatut> {
  return ajDb.transaction('rw', ajDb.changementsStatut, ajDb.courriers, ajDb.activityLog, async () => {
    const avant = await ajDb.changementsStatut.get(changementId)
    if (!avant) throw new Error(`Changement de statut introuvable (id=${changementId}).`)
    if (avant.corrigeLigneId)
      throw new Error(`La ligne ${changementId} est une ligne de correction de date (F18) : la preuve se rattache à la ligne de statut.`)
    if (!(await ajDb.courriers.get(courrierId)))
      throw new Error(`Courrier introuvable (id=${courrierId}) : impossible de le rattacher au changement de statut.`)
    const apres: ChangementStatut = {
      ...avant,
      courrierId,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    }
    await ajDb.changementsStatut.put(apres)
    await journaliserActivite({
      entite: 'changementsStatut',
      entiteId: changementId,
      action: 'update',
      qui: actor,
      avant,
      apres,
    })
    return apres
  })
}
