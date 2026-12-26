'use client'

import { useState, type Dispatch, type SetStateAction } from 'react'
import { cleDate } from '@/lib/agenda/dates'
import { fichierDeLaFiche, tauxDuPays, texteDeLaFiche, type ContratDeLaFiche, type SousTraitance } from '@/lib/btp/sous-traitance'
import type { Country } from '@/lib/config/companyTypes'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import { useListeLue } from './useListeLue'

/** Formulaire d'un nouveau sous-traitant. `ajouter` y met le statut « en attente », sans fiche. */
export type SaisieSousTraitance = Omit<SousTraitance, 'id' | 'chantier_id' | 'statut' | 'dateAgrement' | 'dc4Genere'> & {
  /** Vide sans chantier choisi. */
  chantier_id: string
}

export interface EntreeSousTraitance {
  /** Fiche de la société : clé des anciennes lignes gardées dans le navigateur. */
  userId: string
  /** Compte : clé de cache commune aux écrans BTP (donnees-btp-15). */
  authUserId?: string
  /** Pays de la société : taux proposé d'office et modèle de la fiche. */
  pays: Country
}

export interface SousTraitances {
  /** Tous les sous-traitants, dans l'ordre du serveur. */
  contrats: SousTraitance[]
  /** Première lecture en cours. */
  enLecture: boolean
  /** Faux tant que la liste est inconnue : avant la première réponse, ou après une lecture en échec sans rien à montrer. */
  lue: boolean
  /** Le serveur n'a rendu que les plus récents. */
  coupee: boolean
  saisie: SaisieSousTraitance
  setSaisie: Dispatch<SetStateAction<SaisieSousTraitance>>
  /** Enregistre la saisie, ou celle qu'on lui passe. Vrai : elle est remise à zéro. Faux : elle est gardée, la raison est déjà affichée. */
  ajouter: (donnees?: SaisieSousTraitance) => Promise<boolean>
  /** Agrée un sous-traitant, à la date du jour. Rend vrai une fois enregistré. */
  agreer: (id: string) => Promise<boolean>
  /** Télécharge la fiche à signer, puis note qu'elle a été faite. Rend vrai une fois cette note enregistrée. */
  genererFiche: (contrat: ContratDeLaFiche, isPt: boolean) => Promise<boolean>
}

const saisieVide = (pays: Country): SaisieSousTraitance => ({
  chantier_id: '', entreprise: '', siret: '', responsable: '', email: '', telephone: '', adresse: '', chantier: '', lot: '', montantMarche: 0,
  tauxTVA: tauxDuPays(pays)[0],
})

function telecharger(contrat: ContratDeLaFiche, pays: Country, isPt: boolean): void {
  const blob = new Blob([texteDeLaFiche(contrat, pays, isPt)], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const lien = document.createElement('a')
  lien.href = url
  lien.download = fichierDeLaFiche(contrat, pays)
  lien.click()
  URL.revokeObjectURL(url)
}

/** Sous-traitants d'une société BTP : liste, ajout, agrément, fiche à signer. Partagé par l'écran actuel et par le design final. */
export function useSousTraitance({ userId, authUserId, pays }: EntreeSousTraitance): SousTraitances {
  const lecture = useBTPData<SousTraitance>({ table: 'dc4', artisanId: userId, userId: authUserId || userId })
  const { items: contrats, loading, coupee, add, update } = lecture
  const lue = useListeLue(lecture)
  const [saisie, setSaisie] = useState(() => saisieVide(pays))

  const ajouter = async (donnees = saisie) => {
    const cree = await add({ ...donnees, chantier_id: donnees.chantier_id || undefined, statut: 'en_attente', dc4Genere: false })
    if (cree) setSaisie(saisieVide(pays))
    return cree !== null
  }
  const agreer = (id: string) => update(id, { statut: 'agréé', dateAgrement: cleDate(new Date()) })
  const genererFiche = (contrat: ContratDeLaFiche, isPt: boolean) => {
    telecharger(contrat, pays, isPt)
    return update(contrat.id, { dc4Genere: true })
  }

  return { contrats, enLecture: loading, lue, coupee, saisie, setSaisie, ajouter, agreer, genererFiche }
}
