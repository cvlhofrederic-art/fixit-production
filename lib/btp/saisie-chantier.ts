/**
 * Fiche d'un chantier en cours de saisie : ses champs, ce qui s'ouvre, ce qui s'enregistre, et ce que deviennent les dates
 * et l'équipe quand on change un champ. Règles pures, communes à l'écran actuel (components/dashboard/ChantiersBTPV2.tsx) et
 * au design final, par hooks/dashboard/useFicheChantier.ts.
 */

import { jourLocal } from '@/lib/btp/accueil'
import {
  basculerJourMembre, basculerJourObra, finApresJoursOuvres, finApresNouvelleSemaine, formeEnregistree, joursOuvresEntre,
  type JourSemaine, type JoursTravailEnregistres,
} from '@/lib/btp/calendrier-obra'
import {
  figerJoursPasses, jourValide, lireEquipeParJour, simplifierEquipeParJour, type EquipeParJour, type JourOuvre,
} from '@/lib/btp/equipe-par-jour'

export interface SaisieChantier {
  titre: string; client: string; adresse: string
  ville: string; codePostal: string
  dateDebut: string; dateFin: string; budget: string
  statut: string; description: string; equipe: string
  latitude?: number | null; longitude?: number | null
  geoRayonM: number
  devis_id?: string | null
  membres_ids?: string[]
  /** Chantier exposé aux intempéries : alerte météo de la veille aux salariés affectés (26/11/2026). */
  alerteMeteo: boolean
  /** Jours où l'équipe diffère de l'équipe habituelle (28/11/2026, lib/btp/equipe-par-jour.ts). */
  equipe_par_jour?: EquipeParJour
  /**
   * Semaine de travail de l'obra et jours de chaque employé, sous la forme enregistrée (29/11/2026,
   * lib/btp/calendrier-obra.ts) ; {} : du lundi au vendredi, toute l'équipe.
   */
  joursTravail?: JoursTravailEnregistres
}

/** Chantier enregistré, tel que useBTPData le rend. */
export interface ChantierLu extends SaisieChantier {
  id: string
  /** Son numéro affiché (lib/btp/numero-obra.ts) en dépend. */
  created_at?: string | null
}

export const SAISIE_VIERGE: SaisieChantier = {
  titre: '', client: '', adresse: '', ville: '', codePostal: '',
  dateDebut: '', dateFin: '',
  budget: '', statut: 'En attente', description: '', equipe: '',
  latitude: null, longitude: null, geoRayonM: 100,
  devis_id: null, membres_ids: [], alerteMeteo: false, equipe_par_jour: {}, joursTravail: {},
}

/**
 * Adresse modifiée : une position calculée pendant la saisie (bouton GPS, devis importé) ne correspond plus (le bouton
 * GPS la recalcule). La position enregistrée du chantier, elle, reste jusqu'à l'enregistrement (lib/btp/fiche-chantier.ts).
 */
export const SANS_POSITION = { latitude: null, longitude: null } as const

/** Calendrier de travail d'une fiche (fériés de son pays, jours de la semaine) : useRentabiliteObras le donne. */
export type CalendrierDe = (fiche: Pick<SaisieChantier, 'codePostal' | 'joursTravail'>) => JourOuvre

/** « AAAA-MM-JJ » du jour, dans le fuseau du navigateur (celui du gérant). */
export const aujourdhuiLocal = () => jourLocal(new Date())

/** « 10/12/2026 » : un jour « AAAA-MM-JJ » dans la langue de l'écran, sans glisser de fuseau. */
export function dateLongue(jour: string, dl: string): string {
  return new Date(`${jour}T00:00:00Z`).toLocaleDateString(dl, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })
}

/**
 * Période proposée dans « Équipe par jour » : de la date de début à la date de fin ; pour une obra en cours dont la fin
 * est dépassée, jusqu'à aujourd'hui (les jours de retard ont aussi une équipe).
 */
export function periodeDeLaFiche(f: Pick<SaisieChantier, 'dateDebut' | 'dateFin' | 'statut'>): { debut: string; fin: string } {
  const aujourdhui = aujourdhuiLocal()
  const fin = f.statut === 'En cours' && f.dateFin && aujourdhui > f.dateFin ? aujourdhui : f.dateFin
  return { debut: f.dateDebut, fin }
}

/**
 * Chantier enregistré, ouvert pour modification. `repere` : ce à quoi l'enregistrement compare la saisie, pour n'envoyer
 * que les champs changés.
 */
export function saisieDuChantier(c: ChantierLu, calendrierDe: CalendrierDe): { saisie: SaisieChantier; repere: SaisieChantier } {
  const saisie: SaisieChantier = {
    titre: c.titre, client: c.client, adresse: c.adresse,
    ville: c.ville || '', codePostal: c.codePostal || '',
    dateDebut: c.dateDebut, dateFin: c.dateFin, budget: c.budget,
    statut: c.statut, description: c.description, equipe: c.equipe,
    latitude: c.latitude, longitude: c.longitude, geoRayonM: c.geoRayonM || 100,
    devis_id: c.devis_id || null, membres_ids: c.membres_ids || [],
    alerteMeteo: c.alerteMeteo === true,
    // Sous la forme où l'enregistrement les renvoie : rouvrir puis enregistrer sans rien toucher n'envoie rien. Les
    // jours d'un employé sorti de l'équipe ne sont plus montrés (remis, il vient tous les jours).
    joursTravail: formeEnregistree(c.joursTravail, c.membres_ids || []),
    equipe_par_jour: simplifierEquipeParJour(lireEquipeParJour(c.equipe_par_jour), c.membres_ids || [], aujourdhuiLocal(), calendrierDe(c)),
  }
  // Repère : les jours tels qu'enregistrés, sans ce filtre. S'il reste en base les jours d'un employé sorti de l'équipe,
  // l'enregistrement les retire donc aussi, au lieu de les laisser revenir quand il est remis (relecture du 29/11/2026).
  return { saisie, repere: { ...saisie, joursTravail: formeEnregistree(c.joursTravail) } }
}

/**
 * Forme qui s'enregistre : seuls les jours qui diffèrent de l'équipe habituelle (une retouche redevenue identique
 * disparaît), et seuls les jours de la semaine des employés encore dans l'équipe.
 */
export function saisieAEnregistrer(fiche: SaisieChantier, calendrierDe: CalendrierDe): SaisieChantier {
  const equipe = fiche.membres_ids ?? []
  return {
    ...fiche,
    equipe_par_jour: simplifierEquipeParJour(fiche.equipe_par_jour ?? {}, equipe, aujourdhuiLocal(), calendrierDe(fiche)),
    joursTravail: formeEnregistree(fiche.joursTravail, equipe),
  }
}

/** Contexte d'un changement d'équipe ou de semaine. `existant` : le chantier est déjà enregistré. */
interface ContextePlanning { existant: boolean; calendrierDe: CalendrierDe }

/**
 * L'équipe habituelle ou la semaine de travail change (employé coché, samedi coché, jours d'un employé). Sur une obra
 * existante, les jours passés sans liste à eux gardent l'équipe d'avant (figerJoursPasses) : ce changement ne réécrit
 * pas qui était là ces jours-là. La route fait de même pour l'onglet Affectations du pointage.
 */
function avecPlanning(
  fiche: SaisieChantier, modification: Pick<Partial<SaisieChantier>, 'membres_ids' | 'joursTravail' | 'dateFin'>,
  { existant, calendrierDe }: ContextePlanning,
): SaisieChantier {
  const suivante = { ...fiche, ...modification }
  const equipeParJour = fiche.equipe_par_jour ?? {}
  if (!existant) return { ...suivante, equipe_par_jour: equipeParJour }
  return {
    ...suivante,
    equipe_par_jour: figerJoursPasses({
      debut: fiche.dateDebut, aujourdhui: aujourdhuiLocal(),
      ancienneEquipe: fiche.membres_ids || [], nouvelleEquipe: suivante.membres_ids || [],
      equipeParJour,
      ...('joursTravail' in modification ? { ancienOuvre: calendrierDe(fiche) } : {}),
      ouvre: calendrierDe(suivante),
    }),
  }
}

/** Coche ou décoche un employé de l'équipe habituelle. */
export function avecEmploye(fiche: SaisieChantier, id: string, contexte: ContextePlanning): SaisieChantier {
  const ids = fiche.membres_ids || []
  return avecPlanning(fiche, { membres_ids: ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id] }, contexte)
}

/**
 * Coche ou décoche un jour de la semaine de l'obra (samedi, dimanche…). La durée en jours de travail est gardée : la
 * fin se déplace (travailler le samedi fait finir plus tôt). Sur une obra déjà enregistrée, seuls les jours à partir
 * d'aujourd'hui sont recomptés (lib/btp/calendrier-obra.ts).
 */
export function avecJourDeSemaine(fiche: SaisieChantier, jour: JourSemaine, contexte: ContextePlanning): SaisieChantier {
  const { existant, calendrierDe } = contexte
  const joursTravail = basculerJourObra(fiche.joursTravail, jour)
  const dateFin = finApresNouvelleSemaine(
    fiche.dateDebut, fiche.dateFin, calendrierDe(fiche), calendrierDe({ ...fiche, joursTravail }), existant ? aujourdhuiLocal() : undefined,
  )
  return avecPlanning(fiche, { joursTravail, dateFin }, contexte)
}

/** Coche ou décoche, pour un employé, un jour de la semaine où il vient sur l'obra. */
export function avecJourDEmploye(fiche: SaisieChantier, id: string, jour: JourSemaine, contexte: ContextePlanning): SaisieChantier {
  return avecPlanning(fiche, { joursTravail: basculerJourMembre(fiche.joursTravail, id, jour) }, contexte)
}

/**
 * Nouveau début : la fin se déplace pour garder la durée en jours de travail (sans durée lisible, elle ne bouge pas). Une
 * date effacée ou incomplète au clavier passe par '' : la durée lue juste avant (`dureeRetenue`) sert à la date suivante
 * (relecture adverse du 29/11/2026 : retaper le début faisait perdre un jour).
 */
export function avecDebut(
  fiche: SaisieChantier, dateDebut: string, dureeRetenue: number, calendrierDe: CalendrierDe,
): { saisie: SaisieChantier; dureeRetenue: number } {
  const ouvre = calendrierDe(fiche)
  const lue = joursOuvresEntre(fiche.dateDebut, fiche.dateFin, ouvre)
  const retenue = lue > 0 ? lue : dureeRetenue
  // Retenue seulement pour la fiche qui a une fin (une fiche neuve sans fin n'hérite pas de celle d'une autre).
  const aGarder = jourValide(fiche.dateDebut) ? lue : retenue
  const fin = aGarder > 0 && jourValide(dateDebut) && jourValide(fiche.dateFin) ? finApresJoursOuvres(dateDebut, aGarder, ouvre) : null
  return { saisie: { ...fiche, dateDebut, dateFin: fin ?? fiche.dateFin }, dureeRetenue: retenue }
}

/** Durée tapée en jours de travail : la fin en découle, depuis le début. Texte illisible ou sans début : fiche inchangée. */
export function avecDuree(fiche: SaisieChantier, texte: string, calendrierDe: CalendrierDe): SaisieChantier {
  const n = Number.parseInt(texte, 10)
  const fin = Number.isFinite(n) && n >= 1 ? finApresJoursOuvres(fiche.dateDebut, n, calendrierDe(fiche)) : null
  return fin ? { ...fiche, dateFin: fin } : fiche
}
