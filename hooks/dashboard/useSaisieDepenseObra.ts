'use client'

import { useState } from 'react'
import type { PaysObra } from '@/lib/btp/jours-feries'
import {
  coutSaisi, depenseSaisie, modeApresCategorie, modesIva, rappelIva, type CategorieObra, type CoutSaisi, type DepenseSaisie, type ModeIva,
} from '@/lib/btp/saisie-depense-obra'
import { aujourdhuiLocal } from '@/lib/btp/saisie-chantier'

export interface EntreeSaisieDepense {
  /** Enregistre une dépense ; vrai si elle est enregistrée (sinon le hook des données a déjà dit pourquoi). */
  onAjouter: (depense: DepenseSaisie) => Promise<boolean>
  /** Langue de l'écran (libellés, note enregistrée). */
  isPt: boolean
  /** Pays de la société : taux et règles d'IVA. */
  pays: PaysObra
}

export interface SaisieDepenseObra extends CoutSaisi {
  categorie: CategorieObra
  /** Change la catégorie, et la façon de compter l'IVA quand la règle de cette catégorie est particulière (Portugal). */
  choisirCategorie: (categorie: CategorieObra) => void
  libelle: string
  setLibelle: (libelle: string) => void
  montant: string
  setMontant: (montant: string) => void
  /** Façons de compter l'IVA dans ce pays, et celle choisie. */
  modes: readonly ModeIva[]
  mode: ModeIva
  choisirMode: (cle: string) => void
  date: string
  setDate: (date: string) => void
  /** Rappel de la règle d'IVA de la catégorie, ou undefined. */
  rappel: { pt: string; fr: string } | undefined
  enCours: boolean
  /** Enregistre. Rend vrai une fois fait (description et montant vidés) ; saisie incomplète, envoi déjà en cours ou refus : faux. */
  ajouter: () => Promise<boolean>
}

/** Ligne d'ajout d'une dépense dans la fiche d'une obra : elle s'enregistre tout de suite, hors IVA récupérable. */
export function useSaisieDepenseObra({ onAjouter, isPt, pays }: EntreeSaisieDepense): SaisieDepenseObra {
  const modes = modesIva(pays)
  const [categorie, setCategorie] = useState<CategorieObra>('materiaux')
  const [libelle, setLibelle] = useState('')
  const [montant, setMontant] = useState('')
  const [cleMode, setCleMode] = useState<string>(modes[0].cle)
  // Le pays de la société peut arriver après le premier rendu (réglages lus) : un choix d'un autre pays revient au premier.
  const mode = modes.find(m => m.cle === cleMode) ?? modes[0]
  const [date, setDate] = useState(aujourdhuiLocal)
  const [enCours, setEnCours] = useState(false)
  const cout = coutSaisi({ montant, mode, date })

  const choisirCategorie = (nouvelle: CategorieObra) => {
    const modeSuivant = modeApresCategorie(pays, categorie, nouvelle)
    setCategorie(nouvelle)
    if (modeSuivant) setCleMode(modeSuivant)
  }

  const ajouter = async () => {
    if (!cout.valide || enCours) return false
    setEnCours(true)
    const enregistree = await onAjouter(depenseSaisie({ categorie, libelle, montant, mode, date }, isPt))
    setEnCours(false)
    if (enregistree) { setLibelle(''); setMontant('') }
    return enregistree
  }

  return {
    ...cout, categorie, choisirCategorie, libelle, setLibelle, montant, setMontant, modes, mode, choisirMode: setCleMode, date, setDate,
    rappel: rappelIva(pays, categorie), enCours, ajouter,
  }
}
