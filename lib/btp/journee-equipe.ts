/**
 * Équipe d'un chantier, jour par jour : ce que montre une journée et ce que fait une case cochée. Règles pures, communes à
 * l'écran actuel (components/dashboard/btp/EquipeParJourEditeur.tsx) et au calendrier du design final. Les règles de fond sont
 * dans lib/btp/equipe-par-jour.ts et lib/btp/rentabilite-obra.ts ; useFicheChantier rend le PlanningParJour de la fiche ouverte.
 */

import { equipeDuJour, jourRetouche, retoucherJour, type EquipeParJour, type JourOuvre } from '@/lib/btp/equipe-par-jour'
import type { CompositionJour } from '@/lib/btp/rentabilite-obra'

export interface MembreChoisissable { id: string; prenom: string; nom: string }

export interface PlanningParJour {
  /** Jours de l'obra (« AAAA-MM-JJ »), dans l'ordre. Vide : dates de l'obra pas encore saisies. */
  jours: readonly string[]
  /** La liste a été coupée (période trop longue). */
  tronque: boolean
  /** « AAAA-MM-JJ » du jour : un jour passé garde sa liste (lib/btp/equipe-par-jour.ts). */
  aujourdhui: string
  /** Jours travaillés par l'équipe habituelle (week-end et fériés exclus). */
  ouvre: JourOuvre
  /** Nom du jour férié national, ou null. */
  ferie: (jour: string) => string | null
  /** Jours passés pointés sur l'obra : qui a pointé (et ses heures), qui est compté faute de pointage. */
  compositions: ReadonlyMap<string, CompositionJour>
  /** Nom d'origine d'un employé pointé sans fiche (clé « nom:… »). */
  noms: ReadonlyMap<string, string>
  /** Employés actifs, proposés au choix. */
  membres: readonly MembreChoisissable[]
  /** Tous les employés connus (anciens compris), pour nommer ceux d'un jour passé. */
  membresTous: readonly MembreChoisissable[]
  /** Équipe habituelle (membres_ids). */
  membresIds: readonly string[]
  equipeParJour: EquipeParJour
}

/** Nom court d'un employé d'après son identifiant : « Paul D. », le nom du pointage, ou « Employé supprimé ». */
export function nomsCourts({ membresTous, noms }: Pick<PlanningParJour, 'membresTous' | 'noms'>, isPt: boolean): (id: string) => string {
  const parId = new Map(membresTous.map(m => [m.id.toLowerCase(), m]))
  return id => {
    if (id.startsWith('nom:')) return noms.get(id) || id.slice(4) || '?'
    const m = parId.get(id.toLowerCase())
    if (m) return `${m.prenom} ${m.nom.charAt(0)}.`.trim()
    return isPt ? 'Colaborador removido' : 'Employé supprimé'
  }
}

export interface JourneeEquipe {
  /** Journée pointée : qui a pointé, qui est compté faute de pointage ; undefined pour une journée sans pointage. */
  pointe: CompositionJour | undefined
  /** Employés prévus ce jour-là (identifiants en minuscules). */
  presents: string[]
  /** La liste du jour diffère de l'équipe habituelle : « Rétablir » la remet (reprendreEquipeHabituelle). */
  retouche: boolean
  ouvre: boolean
  ferie: string | null
}

export function journeeDeLEquipe(jour: string, p: PlanningParJour): JourneeEquipe {
  return {
    pointe: p.compositions.get(jour),
    presents: equipeDuJour(jour, p.membresIds, p.equipeParJour, p.ouvre),
    retouche: jourRetouche(jour, p.membresIds, p.equipeParJour, p.ouvre),
    ouvre: p.ouvre(jour),
    ferie: p.ferie(jour),
  }
}

/** Nombre de jours affichés dont l'équipe a été retouchée. */
export const joursRetouches = (p: PlanningParJour): number =>
  p.jours.filter(jour => jourRetouche(jour, p.membresIds, p.equipeParJour, p.ouvre)).length

/** Employés proposés un jour : les actifs, plus un ancien employé encore inscrit à ce jour (pour pouvoir le retirer). */
export function choixDuJour(
  membres: readonly MembreChoisissable[], presents: readonly string[], nomCourt: (id: string) => string,
): MembreChoisissable[] {
  const anciens = presents.filter(id => !membres.some(m => m.id.toLowerCase() === id))
  return [...membres, ...anciens.map(id => ({ id, prenom: nomCourt(id), nom: '' }))]
}

/** Coche ou décoche un employé pour ce jour seulement : la nouvelle « équipe par jour », à poser dans la fiche. */
export function basculerPresence(jour: string, membreId: string, p: PlanningParJour): EquipeParJour {
  const id = membreId.toLowerCase()
  const presents = equipeDuJour(jour, p.membresIds, p.equipeParJour, p.ouvre)
  const suivants = presents.includes(id) ? presents.filter(x => x !== id) : [...presents, id]
  return retoucherJour(p.equipeParJour, p.membresIds, jour, suivants, p.aujourdhui, p.ouvre)
}
