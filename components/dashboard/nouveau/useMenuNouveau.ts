'use client'

import { useMemo } from 'react'
import type { ModCategory } from '@/hooks/useModuleCategories'
import { ROLE_LABELS, type ProTeamRole } from '@/lib/permissions'
import { sectionDuModule } from '@/components/dashboard/menu-pro/menu-btp'
import { actionsDuDesignFinal, ligneDeconnexion, nomsDuDesignFinal } from '@/components/dashboard/final/noms-menu'
import { actionsRapides, menuDuNouveauDesign, type CreationDemandee, type IdActionRapide, type RoleMenu } from './menu-nouveau'

interface ParametresMenuNouveau {
  orgRole: RoleMenu
  isPt: boolean
  isModuleEnabled: (module: string) => boolean
  enAttente: number
  nonLus: number
  isProGerant: boolean
  proCanAccess: (module: string) => boolean
  /** Écriture permise sur un module (matrice des droits du salarié). */
  proCanWrite: (module: string) => boolean
  categories: ReadonlyArray<ModCategory>
  salarieDeTerrain: boolean
  espaceSalarie: boolean
  nouveauxDocuments: number
  definitionsModules: ReadonlyArray<{ id: string; description: string }>
  /** Design final de la société BTP : mêmes entrées et mêmes actions, avec les mots français de sa maquette. */
  designFinal?: boolean
}

/**
 * Menu, recherche rapide et actions rapides du nouveau design pour le compte connecté (calculés une fois pour le
 * menu latéral et la barre du haut).
 */
export function useMenuNouveau(p: ParametresMenuNouveau) {
  const {
    orgRole, isPt, isModuleEnabled, enAttente, nonLus, isProGerant, proCanAccess, proCanWrite, categories,
    salarieDeTerrain, espaceSalarie, nouveauxDocuments, definitionsModules, designFinal = false,
  } = p
  return useMemo(() => {
    const menuActuel = menuDuNouveauDesign({
      orgRole, isPt, isModuleEnabled, enAttente, nonLus, isProGerant, proCanAccess, categories, salarieDeTerrain,
      espaceSalarie, nouveauxDocuments, definitionsModules,
    })
    const menu = designFinal ? nomsDuDesignFinal(menuActuel, isPt) : menuActuel
    // Un artisan et un gérant créent librement ; un salarié, seulement là où la matrice lui donne l'écriture.
    const peutModifier = (module: string) => orgRole !== 'pro_societe' || isProGerant || proCanWrite(module)
    const actions = actionsRapides(orgRole, isPt, menu.groupes, peutModifier)
    if (!designFinal) return { ...menu, actions }
    return { ...menu, cherchables: [...menu.cherchables, ligneDeconnexion(isPt)], actions: actionsDuDesignFinal(actions, isPt) }
  }, [
    orgRole, isPt, isModuleEnabled, enAttente, nonLus, isProGerant, proCanAccess, proCanWrite, categories,
    salarieDeTerrain, espaceSalarie, nouveauxDocuments, definitionsModules, designFinal,
  ])
}

/** Section ouverte par un module, selon le rôle (côté BTP, motifs → prestations). */
export function sectionDuModuleSelonLeRole(orgRole: RoleMenu, id: string): string {
  return orgRole === 'pro_societe' ? sectionDuModule(id) : id
}

/** Rôle affiché sous le nom du compte, dans le menu du compte. */
export function libelleDuRole(orgRole: RoleMenu, isPt: boolean, isProGerant: boolean, proTeamRole: ProTeamRole | null): string {
  if (orgRole !== 'pro_societe') return isPt ? 'Profissional' : 'Artisan'
  if (proTeamRole && ROLE_LABELS[proTeamRole]) return isPt ? ROLE_LABELS[proTeamRole].pt : ROLE_LABELS[proTeamRole].fr
  if (isProGerant) return isPt ? 'Gerente' : 'Gérant'
  return isPt ? 'Colaborador' : 'Collaborateur'
}

interface OutilsActionRapide {
  navigateTo: (page: string) => void
  openDevisForm: () => void
  openFactureForm: () => void
  setShowNewRdv: (v: boolean) => void
  /** Demande à l'écran de la société BTP (Obras, Equipas, Registo de horas) d'ouvrir son formulaire, une fois affiché. */
  demanderCreation: (creation: CreationDemandee) => void
  /** Écran affiché. */
  ecranAffiche: string
  /** Formulaire de devis ou de facture ouvert sur l'écran affiché. */
  formulaireOuvert: boolean
}

/** Écran de la société BTP qui ouvre chaque formulaire demandé par une action rapide. */
const ECRAN_DE_LA_CREATION: Record<CreationDemandee, string> = {
  chantier: 'chantiers',
  equipe: 'equipes',
  heures: 'pointage',
}

const CREATION_DE_L_ACTION: Partial<Record<IdActionRapide, CreationDemandee>> = {
  nouveau_chantier: 'chantier',
  nouvelle_equipe: 'equipe',
  saisir_heures: 'heures',
}

/**
 * Lance une action rapide comme les boutons de l'accueil : l'écran s'ouvre d'abord, puis le formulaire vierge. Un devis
 * ou une facture déjà ouvert sur l'écran de l'action reste tel quel, comme une fiche de la société BTP : le formulaire
 * vierge le remplacerait, saisie en cours comprise. Pour Obras, Equipas et Registo de horas, l'écran ouvre lui-même son
 * formulaire quand il est prêt (navigateTo efface toute demande précédente, la nouvelle est posée après).
 */
export function executerActionRapide(id: IdActionRapide, outils: OutilsActionRapide): void {
  const creation = CREATION_DE_L_ACTION[id]
  if (creation) {
    outils.navigateTo(ECRAN_DE_LA_CREATION[creation])
    outils.demanderCreation(creation)
    return
  }
  if (id === 'nouveau_rdv') {
    outils.setShowNewRdv(true)
    outils.navigateTo('calendar')
    return
  }
  const devis = id === 'nouveau_devis'
  const ecran = devis ? 'devis' : 'factures'
  if (outils.formulaireOuvert && outils.ecranAffiche === ecran) return
  outils.navigateTo(ecran)
  setTimeout(() => (devis ? outils.openDevisForm() : outils.openFactureForm()), 50)
}
