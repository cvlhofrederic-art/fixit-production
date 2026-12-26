'use client'

import { useState, type Dispatch, type SetStateAction } from 'react'
import { cleDate } from '@/lib/agenda/dates'
import { montantDeLaRetenue, totauxParStatut, type Retenue, type TotauxRetenues } from '@/lib/btp/retenues'
import { useBTPData } from '@/lib/hooks/use-btp-data'

/** Formulaire « Nouvelle retenue ». `creer` y ajoute le montant retenu et le statut. */
export type SaisieRetenue = Required<Pick<
  Retenue, 'chantier_id' | 'chantier' | 'client' | 'montantMarche' | 'tauxRetenue' | 'dateFinTravaux' | 'caution'
>>

const SAISIE_VIDE: SaisieRetenue = {
  chantier_id: '', chantier: '', client: '', montantMarche: 0, tauxRetenue: 5, dateFinTravaux: '', caution: false,
}

/** Texte que useBTPData garde quand la lecture échoue ; une écriture refusée en laisse un autre. */
const LECTURE_EN_ECHEC = 'Erreur de chargement'

const JOUR_MS = 1000 * 60 * 60 * 24

export interface EntreeRetenues {
  /** Fiche de la société : clé des anciennes retenues gardées dans le navigateur. */
  userId: string
  /** Compte : clé de cache commune aux écrans BTP (donnees-btp-15). */
  authUserId?: string
}

export interface Retenues {
  /** Toutes les retenues, dans l'ordre du serveur. */
  retenues: Retenue[]
  /** Première lecture en cours. */
  enLecture: boolean
  /**
   * Faux avant la première réponse du serveur, et quand la dernière lecture a échoué sans ligne à montrer : la liste est
   * alors inconnue, pas vide.
   */
  lue: boolean
  /** Nombre et somme retenue, statut par statut. */
  totaux: TotauxRetenues
  /** Retenues en cours que l'écran actuel annonce : libérables dans les 90 jours (voir estImminente). */
  imminentes: Retenue[]
  /** Saisie en cours : gardée quand le formulaire se ferme sans créer, remise à zéro par `creer`. */
  saisie: SaisieRetenue
  setSaisie: Dispatch<SetStateAction<SaisieRetenue>>
  /** Chantier, client, montant positif et fin des travaux sont remplis. Le taux n'est pas contrôlé. */
  saisieComplete: boolean
  /**
   * Enregistre la saisie, ou celle qu'on lui passe (taux ramené entre 1 et 10, par exemple), et rend la retenue créée.
   * Rend null en cas d'échec : la raison est déjà affichée par useBTPData et la saisie est gardée.
   */
  creer: (donnees?: SaisieRetenue) => Promise<Retenue | null>
  /** Rend vrai une fois enregistré, faux en cas d'échec (raison déjà affichée). */
  demanderLiberation: (id: string) => Promise<boolean>
  /** Libère à la date du jour. Rend vrai une fois enregistré, faux en cas d'échec (raison déjà affichée). */
  liberer: (id: string) => Promise<boolean>
}

/**
 * Règle de l'écran actuel, à l'heure près : le jour de la libération ne compte déjà plus. Le design final compte en jours
 * du calendrier, avec joursAvantLiberation.
 */
function estImminente({ statut, dateFinTravaux }: Retenue): boolean {
  if (statut !== 'active' || !dateFinTravaux) return false
  const liberation = new Date(dateFinTravaux)
  liberation.setFullYear(liberation.getFullYear() + 1)
  const jours = (liberation.getTime() - Date.now()) / JOUR_MS
  return jours > 0 && jours <= 90
}

/** Retenues de garantie : liste, totaux, création, libération. Partagé par l'écran actuel et par le design final. */
export function useRetenues({ userId, authUserId }: EntreeRetenues): Retenues {
  const { items: retenues, loading, error, add, update } = useBTPData<Retenue>({
    table: 'retenues', artisanId: userId, userId: authUserId || userId,
  })
  const [saisie, setSaisie] = useState(SAISIE_VIDE)
  // Résultat de la dernière lecture, gardé à part : useBTPData n'a qu'une erreur, qu'une écriture refusée remplace. Une
  // création refusée ne doit ni faire passer une liste vide pour non lue, ni cacher une lecture ratée (réseau coupé).
  const [lectureReussie, setLectureReussie] = useState(false)
  if (!lectureReussie && !loading && !error) setLectureReussie(true)
  if (lectureReussie && error === LECTURE_EN_ECHEC) setLectureReussie(false)

  const creer = async (donnees = saisie) => {
    const creee = await add({
      ...donnees,
      chantier_id: donnees.chantier_id || undefined,
      montantRetenu: montantDeLaRetenue(donnees.montantMarche, donnees.tauxRetenue),
      statut: 'active',
    })
    if (creee) setSaisie(SAISIE_VIDE)
    return creee
  }

  return {
    retenues,
    enLecture: loading,
    lue: lectureReussie || retenues.length > 0,
    totaux: totauxParStatut(retenues),
    imminentes: retenues.filter(estImminente),
    saisie,
    setSaisie,
    saisieComplete: Boolean(saisie.chantier && saisie.client && saisie.montantMarche > 0 && saisie.dateFinTravaux),
    creer,
    // dateLiberation vide : une date enregistrée plus tôt est effacée.
    demanderLiberation: id => update(id, { statut: 'mainlevée_demandée', dateLiberation: undefined }),
    liberer: id => update(id, { statut: 'libérée', dateLiberation: cleDate(new Date()) }),
  }
}
