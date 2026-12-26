'use client'

import { useState } from 'react'
import {
  modificationsDuCompte, niveauxDuCompte, repriseDuCompte, type CompteEquipe, type ModificationsDuCompte, type Niveaux, type RepriseDuCompte,
} from '@/lib/btp/comptes-equipe'
import { getDefaultPermissionsForRole, type AccessLevel } from '@/lib/permissions'

export interface AutorisationsCompte {
  /** Compte dont la fenêtre est ouverte. */
  compte: CompteEquipe | null
  /** Niveaux et catégorie en cours de saisie. */
  niveaux: Niveaux
  categorie: string
  setCategorie: (categorie: string) => void
  /** Part de ce que dit la base ; `reprise` : saisie fermée sans enregistrer, remise par-dessus. */
  ouvrir: (compte: CompteEquipe, reprise?: RepriseDuCompte) => void
  fermer: () => void
  regler: (moduleId: string, niveau: AccessLevel) => void
  /** Remet chaque module au niveau du rôle ; rien ne part au serveur avant l'enregistrement. */
  retablir: () => void
  /** Ce qui a changé depuis l'ouverture ; null quand il n'y a rien à enregistrer. */
  modifications: () => ModificationsDuCompte | null
  /** Saisie à garder si la fenêtre se ferme maintenant ; null quand rien n'a changé. */
  enAttente: () => RepriseDuCompte | null
}

/** Saisie de la fenêtre « Autorisations » d'un compte (écrans actuel et final). */
export function useAutorisationsCompte(): AutorisationsCompte {
  const [compte, setCompte] = useState<CompteEquipe | null>(null)
  const [niveaux, setNiveaux] = useState<Niveaux>({})
  const [categorie, setCategorie] = useState('')

  return {
    compte, niveaux, categorie, setCategorie,
    ouvrir: (choisi, reprise) => {
      setNiveaux({ ...niveauxDuCompte(choisi), ...reprise?.niveaux })
      setCategorie(reprise?.categorie ?? choisi.job_title ?? '')
      setCompte(choisi)
    },
    fermer: () => setCompte(null),
    regler: (moduleId, niveau) => setNiveaux(avant => ({ ...avant, [moduleId]: niveau })),
    retablir: () => { if (compte) setNiveaux(getDefaultPermissionsForRole(compte.role)) },
    modifications: () => (compte ? modificationsDuCompte(compte, niveaux, categorie) : null),
    enAttente: () => (compte ? repriseDuCompte(compte, niveaux, categorie) : null),
  }
}
