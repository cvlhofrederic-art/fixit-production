'use client'

import { useState } from 'react'
import { modificationsDuCompte, niveauxDuCompte, type CompteEquipe, type ModificationsDuCompte, type Niveaux } from '@/lib/btp/comptes-equipe'
import { getDefaultPermissionsForRole, type AccessLevel } from '@/lib/permissions'

export interface AutorisationsCompte {
  /** Compte dont la fenêtre est ouverte. */
  compte: CompteEquipe | null
  /** Niveaux et catégorie en cours de saisie. */
  niveaux: Niveaux
  categorie: string
  setCategorie: (categorie: string) => void
  ouvrir: (compte: CompteEquipe) => void
  fermer: () => void
  regler: (moduleId: string, niveau: AccessLevel) => void
  /** Remet chaque module au niveau du rôle ; rien ne part au serveur avant l'enregistrement. */
  retablir: () => void
  /** Ce qui a changé depuis l'ouverture ; null quand il n'y a rien à enregistrer. */
  modifications: () => ModificationsDuCompte | null
}

/** Saisie de la fenêtre « Autorisations » d'un compte (écrans actuel et final). */
export function useAutorisationsCompte(): AutorisationsCompte {
  const [compte, setCompte] = useState<CompteEquipe | null>(null)
  const [niveaux, setNiveaux] = useState<Niveaux>({})
  const [categorie, setCategorie] = useState('')

  return {
    compte, niveaux, categorie, setCategorie,
    ouvrir: choisi => {
      setNiveaux(niveauxDuCompte(choisi))
      setCategorie(choisi.job_title ?? '')
      setCompte(choisi)
    },
    fermer: () => setCompte(null),
    regler: (moduleId, niveau) => setNiveaux(avant => ({ ...avant, [moduleId]: niveau })),
    retablir: () => { if (compte) setNiveaux(getDefaultPermissionsForRole(compte.role)) },
    modifications: () => (compte ? modificationsDuCompte(compte, niveaux, categorie) : null),
  }
}
