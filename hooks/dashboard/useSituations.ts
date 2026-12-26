'use client'

import { useState, type Dispatch, type SetStateAction } from 'react'
import { cleDate } from '@/lib/agenda/dates'
import { prochainNumero, type EtapeSituation, type PosteSituation, type SituationTravaux } from '@/lib/btp/situations'
import { mapFromSupabase, useBTPData } from '@/lib/hooks/use-btp-data'
import { useListeLue } from './useListeLue'

/** Formulaire « Nouvelle situation ». `creer` y ajoute le numéro, la date du jour et l'étape. */
export type SaisieSituation = Required<Pick<SituationTravaux, 'chantier_id' | 'chantier' | 'client' | 'montantMarche'>>

const SAISIE_VIDE: SaisieSituation = { chantier_id: '', chantier: '', client: '', montantMarche: 0 }
const POSTE_VIDE: PosteSituation = { poste: '', quantite: 0, unite: 'u', prixUnit: 0, avancement: 0 }

export interface EntreeSituations {
  /** Fiche de la société : clé des anciennes situations gardées dans le navigateur. */
  userId: string
  /** Compte : clé de cache commune aux écrans BTP (donnees-btp-15). */
  authUserId?: string
  /**
   * Relit la liste juste avant d'ajouter un poste ou de donner un numéro, pour ne pas effacer le poste, ni reprendre le
   * numéro, qu'un collègue vient d'enregistrer. Rien ne part si la relecture échoue. L'écran actuel ne le fait pas. Deux
   * envois au même instant peuvent encore se croiser : la base remplace la liste des postes d'un seul tenant.
   */
  relireAvantEcriture?: boolean
}

/** `non relu` : la liste n'a pas pu être relue. `disparue` : la situation n'est plus dans la liste. */
export type ResultatAjout = 'ajouté' | 'refusé' | 'non relu' | 'disparue'

export interface Situations {
  /** Toutes les situations, dans l'ordre du serveur. */
  situations: SituationTravaux[]
  /** Première lecture en cours. */
  enLecture: boolean
  /** Faux tant que la liste est inconnue : avant la première réponse, ou après une lecture en échec sans rien à montrer. */
  lue: boolean
  /** Le serveur n'a rendu que les situations les plus récentes. */
  coupee: boolean
  /** Situation dont le détail est affiché ; elle suit la liste, et se ferme si elle en disparaît. */
  ouverte: SituationTravaux | null
  ouvrir: (situation: SituationTravaux | null) => void
  saisie: SaisieSituation
  setSaisie: Dispatch<SetStateAction<SaisieSituation>>
  /**
   * Enregistre la saisie, ou celle qu'on lui passe, l'ouvre et la rend. Rend null en cas d'échec : la raison est déjà
   * affichée par useBTPData. La saisie est gardée dans les deux cas.
   */
  creer: (donnees?: SaisieSituation) => Promise<SituationTravaux | null>
  /** Poste en cours de saisie, remis à zéro par `ajouterPoste`. */
  poste: PosteSituation
  setPoste: Dispatch<SetStateAction<PosteSituation>>
  /** Ajoute à une situation le poste saisi, ou celui qu'on lui passe. La raison d'un refus est déjà affichée par useBTPData. */
  ajouterPoste: (id: string, donnees?: PosteSituation) => Promise<ResultatAjout>
  /** Rend vrai une fois enregistré, faux en cas d'échec (raison déjà affichée) : l'étape affichée ne bouge pas avant. */
  changerEtape: (id: string, statut: EtapeSituation) => Promise<boolean>
}

/** Situations de travaux : liste, création, postes, étape. Partagé par l'écran actuel et par le design final. */
export function useSituations({ userId, authUserId, relireAvantEcriture = false }: EntreeSituations): Situations {
  const lecture = useBTPData<SituationTravaux>({ table: 'situations', artisanId: userId, userId: authUserId || userId })
  const { items: situations, loading, coupee, refresh, add, update } = lecture
  const lue = useListeLue(lecture)
  const [ouverte, setOuverte] = useState<SituationTravaux | null>(null)
  const [saisie, setSaisie] = useState(SAISIE_VIDE)
  const [poste, setPoste] = useState(POSTE_VIDE)

  // Une nouvelle liste met à jour le détail, ou le ferme si la situation n'y est plus.
  const [liste, setListe] = useState(situations)
  if (liste !== situations) {
    setListe(situations)
    setOuverte((vue) => vue && (situations.find(({ id }) => id === vue.id) ?? null))
  }

  /** Une réponse arrivée après l'ouverture d'une autre situation n'y touche pas. */
  const completer = (id: string, champs: Partial<SituationTravaux>) => {
    setOuverte((vue) => (vue?.id === id ? { ...vue, ...champs } : vue))
  }

  /** La liste sur laquelle écrire ; null si elle n'a pas pu être relue. */
  const listeAJour = async (): Promise<SituationTravaux[] | null> => {
    if (!relireAvantEcriture) return situations
    const lignes = await refresh()
    return lignes && lignes.map((ligne) => mapFromSupabase('situations', ligne) as SituationTravaux)
  }

  const creer = async (donnees = saisie) => {
    const connues = await listeAJour()
    if (!connues) return null
    const creee = await add({
      ...donnees, chantier_id: donnees.chantier_id || undefined, numero: prochainNumero(connues, donnees.chantier),
      date: cleDate(new Date()), travaux: [], statut: 'brouillon',
    })
    if (creee) setOuverte(creee)
    return creee
  }

  const ajouterPoste = async (id: string, donnees = poste): Promise<ResultatAjout> => {
    const connues = await listeAJour()
    if (!connues) return 'non relu'
    const cible = connues.find((situation) => situation.id === id)
    if (!cible) return 'disparue'
    // Les postes déjà là repartent tels quels. Une ancienne fiche peut ne pas avoir de liste.
    const dejaLa = Array.isArray(cible.travaux) ? cible.travaux : []
    const travaux = [...dejaLa, { ...donnees }]
    if (!await update(id, { travaux })) return 'refusé'
    completer(id, { travaux })
    // Un autre poste a pu être commencé pendant l'envoi : il reste.
    setPoste((enCours) => (enCours === donnees ? POSTE_VIDE : enCours))
    return 'ajouté'
  }

  const changerEtape = async (id: string, statut: EtapeSituation) => {
    const enregistre = await update(id, { statut })
    if (enregistre) completer(id, { statut })
    return enregistre
  }

  return {
    situations, enLecture: loading, lue, coupee, ouverte, ouvrir: setOuverte, saisie, setSaisie, creer, poste, setPoste, ajouterPoste, changerEtape,
  }
}
