import { heuresDeLaGrille } from '@/lib/btp/agenda-regles'
import { minutesDe, type RendezVous } from './lignes'

/** Hauteur d'une heure dans la grille, fixée par la feuille (`.agg-s`). */
const HAUTEUR_D_UNE_HEURE = 44
const HAUTEUR_MINIMALE = 22
/** Durée dessinée quand la fin n'est pas connue. */
const DUREE_PAR_DEFAUT = 60
/** Une journée entière se dessine de 8 h à 17 h. */
const JOURNEE = { debut: 8 * 60, duree: 9 * 60 }
const MINUIT = 24 * 60
/** Heures toujours montrées : de 7 h à 20 h. */
const HEURES = Array.from({ length: 13 }, (_, i) => `${String(7 + i).padStart(2, '0')}:00`)

/** De quand à quand un rendez-vous se dessine, en minutes ; après minuit, il s'arrête au bas de la grille et sa bulle dit sa vraie fin. */
function bornes({ heure, journeeEntiere, duree }: RendezVous): { debut: number; fin: number } {
  if (journeeEntiere) return { debut: JOURNEE.debut, fin: JOURNEE.debut + JOURNEE.duree }
  const debut = heure ? minutesDe(heure) : JOURNEE.debut
  return { debut, fin: Math.min(MINUIT, debut + (duree ?? DUREE_PAR_DEFAUT)) }
}

/** Heures de la grille : aucun rendez-vous montré, ni aucune heure d'ouverture de la société, n'en sort. */
export function heuresAMontrer(rendezVous: readonly RendezVous[], ouverture: readonly string[]): string[] {
  const touchees = rendezVous.flatMap((un) => {
    const { debut, fin } = bornes(un)
    return [debut, Math.max(debut, fin - 1)].map((minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:00`)
  })
  return heuresDeLaGrille([...HEURES, ...ouverture], touchees)
}

/** Place d'un rendez-vous dans la colonne de son jour. */
export interface Place {
  haut: number
  hauteur: number
  gauche: string
  droite: string
  /** Classes de la feuille : la place laissée au texte, et si un autre rendez-vous est à côté ou dessous. */
  classes: string[]
  /** Lignes que l'objet peut prendre, quand le rendez-vous est assez haut. */
  lignes?: number
}

interface Bloc { rang: number; haut: number; hauteur: number; bas: number; colonne: number }

const parPlace = (a: Bloc, b: Bloc): number => a.haut - b.haut || b.bas - a.bas

/** Rendez-vous qui se touchent, de proche en proche : ils se partagent la largeur du jour. */
function groupes(blocs: readonly Bloc[]): Bloc[][] {
  const resultat: Bloc[][] = []
  let bas = 0
  for (const bloc of [...blocs].sort(parPlace)) {
    const dernier = resultat[resultat.length - 1]
    if (dernier && bloc.haut < bas - 1) {
      dernier.push(bloc)
      bas = Math.max(bas, bloc.bas)
    } else {
      resultat.push([bloc])
      bas = bloc.bas
    }
  }
  return resultat
}

/** Donne à chaque rendez-vous d'un groupe la première colonne libre ; rend leur nombre. */
function repartir(groupe: readonly Bloc[]): number {
  const finDesColonnes: number[] = []
  for (const bloc of groupe) {
    const libre = finDesColonnes.findIndex((fin) => fin <= bloc.haut + 1)
    bloc.colonne = libre < 0 ? finDesColonnes.length : libre
    finDesColonnes[bloc.colonne] = bloc.bas
  }
  return finDesColonnes.length
}

/** Écart à partir duquel le second rendez-vous se pose sur le premier, qui garde son titre visible. */
const ECART_POUR_SUPERPOSER = 40

function texte(visible: number): Pick<Place, 'lignes'> & { classe: string } {
  if (visible < 34) return { classe: 'ev-1' }
  if (visible < 58) return { classe: 'ev-2' }
  return { classe: 'ev-3', lignes: Math.max(1, Math.floor((visible - 38) / 15)) }
}

function placesDuGroupe(groupe: readonly Bloc[]): [number, Place][] {
  const colonnes = repartir(groupe)
  const [premier, second] = groupe
  if (groupe.length === 2 && colonnes === 2 && second.haut - premier.haut >= ECART_POUR_SUPERPOSER) {
    return [[premier, second.haut - premier.haut] as const, [second, second.hauteur] as const].map(([{ rang, haut, hauteur }, visible], i) => {
      const { classe, lignes } = texte(visible)
      return [rang, { haut, hauteur, gauche: i === 0 ? '3px' : 'calc(34% + 3px)', droite: '3px', classes: i === 0 ? [classe] : ['ev-so', classe], lignes }]
    })
  }
  const part = (n: number) => `calc(${((n / colonnes) * 100).toFixed(2)}% + 3px)`
  return groupe.map(({ rang, haut, hauteur, colonne }) => {
    const { classe, lignes } = texte(hauteur)
    return [rang, { haut, hauteur, gauche: part(colonne), droite: part(colonnes - colonne - 1), classes: colonnes > 1 ? [classe, 'ev-m'] : [classe], lignes }]
  })
}

/** Place de chaque rendez-vous d'un jour, dans l'ordre reçu ; `premiereHeure` : celle du haut de la grille. */
export function ranger(rendezVous: readonly RendezVous[], premiereHeure: number): Place[] {
  const blocs = rendezVous.map((un, rang): Bloc => {
    const { debut, fin } = bornes(un)
    const haut = ((debut - premiereHeure * 60) / 60) * HAUTEUR_D_UNE_HEURE
    const hauteur = Math.max(((fin - debut) / 60) * HAUTEUR_D_UNE_HEURE - 2, HAUTEUR_MINIMALE)
    return { rang, haut, hauteur, bas: haut + hauteur, colonne: 0 }
  })
  const places = new Map(groupes(blocs).flatMap(placesDuGroupe))
  return blocs.map(({ rang }) => places.get(rang) as Place)
}
