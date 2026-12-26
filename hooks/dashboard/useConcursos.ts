'use client'

import { useState, type Dispatch, type SetStateAction } from 'react'
import { fichierDuMetre, texteDuMetre, type Concurso, type LotDuMetre, type StatutConcurso } from '@/lib/btp/concursos'
import type { Country } from '@/lib/config/companyTypes'
import { mapFromSupabase, useBTPData } from '@/lib/hooks/use-btp-data'
import { useListeLue } from './useListeLue'

/** Formulaire « Nouvel appel d'offres ». `creer` y ajoute le statut et une liste de lots vide. */
export type SaisieConcurso = Pick<Concurso, 'titre' | 'client' | 'dateRemise' | 'montantEstime'>

const SAISIE_VIDE: SaisieConcurso = { titre: '', client: '', dateRemise: '', montantEstime: 0 }
const LOT_VIDE: LotDuMetre = { numero: '', designation: '', montantHT: 0 }

export interface EntreeConcursos {
  /** Fiche de la société : clé des anciens appels d'offres gardés dans le navigateur. */
  userId: string
  /** Compte : clé de cache commune aux écrans BTP (donnees-btp-15). */
  authUserId?: string
  /**
   * Relit la liste juste avant d'ajouter un lot, pour ne pas effacer celui qu'un collègue vient d'enregistrer. Rien ne part
   * si la relecture échoue. L'écran actuel ne le fait pas. Deux envois au même instant peuvent encore se croiser : la base
   * remplace la liste des lots d'un seul tenant.
   */
  relireAvantEcriture?: boolean
}

/** Un lot, ou de quoi le faire à partir de ceux qui sont déjà enregistrés : un collègue a pu prendre le numéro suivant. */
export type LotAAjouter = LotDuMetre | ((dejaLa: unknown) => LotDuMetre)

/** `non relu` : la liste n'a pas pu être relue. `disparu` : l'appel d'offres n'y est plus. */
export type ResultatLot = 'ajouté' | 'refusé' | 'non relu' | 'disparu'

export interface Concursos {
  /** Tous les appels d'offres, dans l'ordre du serveur. */
  concursos: Concurso[]
  /** Première lecture en cours. */
  enLecture: boolean
  /** Faux tant que la liste est inconnue : avant la première réponse, ou après une lecture en échec sans rien à montrer. */
  lue: boolean
  /** Le serveur n'a rendu que les appels d'offres les plus récents. */
  coupee: boolean
  /** Appel d'offres dont le métré est affiché ; il suit la liste tant qu'il y est. */
  ouvert: Concurso | null
  ouvrir: (concurso: Concurso | null) => void
  saisie: SaisieConcurso
  setSaisie: Dispatch<SetStateAction<SaisieConcurso>>
  /**
   * Enregistre la saisie, ou celle qu'on lui passe, l'ouvre et la rend. Rend null en cas d'échec : la raison est déjà
   * affichée par useBTPData. La saisie est gardée dans les deux cas.
   */
  creer: (donnees?: SaisieConcurso) => Promise<Concurso | null>
  /** Lot en cours de saisie, remis à zéro par `ajouterLot`. */
  lot: LotDuMetre
  setLot: Dispatch<SetStateAction<LotDuMetre>>
  /** Ajoute à un appel d'offres le lot saisi, ou celui qu'on lui passe. La raison d'un refus est déjà affichée. */
  ajouterLot: (id: string, donnees?: LotAAjouter) => Promise<ResultatLot>
  /** Rend vrai une fois enregistré, faux en cas d'échec (raison déjà affichée) : le statut affiché ne bouge pas avant. */
  changerStatut: (id: string, statut: StatutConcurso) => Promise<boolean>
  /** Enregistre le métré en texte sur l'appareil, dans la langue de l'écran et au taux du pays de la société. */
  exporter: (concurso: Concurso, pays: Country, isPt: boolean) => void
}

function exporter(concurso: Concurso, pays: Country, isPt: boolean): void {
  const blob = new Blob([texteDuMetre(concurso, pays, isPt)], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fichierDuMetre(concurso, isPt)
  link.click()
  URL.revokeObjectURL(url)
}

/** Appels d'offres : liste, création, lots, statut, export. Partagé par l'écran actuel et par le design final. */
export function useConcursos({ userId, authUserId, relireAvantEcriture = false }: EntreeConcursos): Concursos {
  const lecture = useBTPData<Concurso>({ table: 'dpgf', artisanId: userId, userId: authUserId || userId })
  const { items: concursos, loading, coupee, refresh, add, update } = lecture
  const lue = useListeLue(lecture)
  const [ouvert, setOuvert] = useState<Concurso | null>(null)
  const [saisie, setSaisie] = useState(SAISIE_VIDE)
  const [lot, setLot] = useState(LOT_VIDE)

  // Une nouvelle liste met à jour le métré affiché. Il reste ouvert s'il n'y est pas : une liste coupée peut ne plus le contenir.
  const [liste, setListe] = useState(concursos)
  if (liste !== concursos) {
    setListe(concursos)
    setOuvert((vu) => vu && (concursos.find(({ id }) => id === vu.id) ?? vu))
  }

  /** Une réponse arrivée après l'ouverture d'un autre appel d'offres n'y touche pas. */
  const completer = (id: string, champs: Partial<Concurso>) => {
    setOuvert((vu) => (vu?.id === id ? { ...vu, ...champs } : vu))
  }

  /** L'appel d'offres sur lequel écrire, relu si l'écran le demande. */
  const dossierAJour = async (id: string): Promise<Concurso | 'non relu' | 'disparu'> => {
    const memeId = (concurso: Concurso | null) => concurso?.id === id
    if (!relireAvantEcriture) return [ouvert, ...concursos].find(memeId) ?? 'disparu'
    const lignes = await refresh()
    if (!lignes) return 'non relu'
    return lignes.map((ligne) => mapFromSupabase('dpgf', ligne) as Concurso).find(memeId) ?? 'disparu'
  }

  const creer = async (donnees = saisie) => {
    const cree = await add({ ...donnees, statut: 'en_cours', lots: [] })
    if (cree) setOuvert(cree)
    return cree
  }

  const ajouterLot = async (id: string, donnees: LotAAjouter = lot): Promise<ResultatLot> => {
    const cible = await dossierAJour(id)
    if (typeof cible === 'string') return cible
    // Les lots déjà là repartent tels quels. Un ancien dossier peut ne pas avoir de liste.
    const dejaLa = Array.isArray(cible.lots) ? cible.lots : []
    const lots = [...dejaLa, typeof donnees === 'function' ? donnees(dejaLa) : { ...donnees }]
    if (!await update(id, { lots })) return 'refusé'
    completer(id, { lots })
    // Un autre lot a pu être commencé pendant l'envoi : il reste.
    setLot((enCours) => (enCours === donnees ? LOT_VIDE : enCours))
    return 'ajouté'
  }

  const changerStatut = async (id: string, statut: StatutConcurso) => {
    const enregistre = await update(id, { statut })
    if (enregistre) completer(id, { statut })
    return enregistre
  }

  return {
    concursos, enLecture: loading, lue, coupee, ouvert, ouvrir: setOuvert, saisie, setSaisie, creer, lot, setLot, ajouterLot, changerStatut, exporter,
  }
}
