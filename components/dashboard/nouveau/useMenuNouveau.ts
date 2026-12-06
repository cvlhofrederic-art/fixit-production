'use client'

import { useMemo } from 'react'
import type { ModCategory } from '@/hooks/useModuleCategories'
import { ROLE_LABELS, type ProTeamRole } from '@/lib/permissions'
import { sectionDuModule } from '@/components/dashboard/menu-pro/menu-btp'
import { actionsRapides, menuDuNouveauDesign, type IdActionRapide, type RoleMenu } from './menu-nouveau'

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
}

/**
 * Menu, recherche rapide et actions rapides du nouveau design pour le compte connecté (calculés une fois pour le
 * menu latéral et la barre du haut).
 */
export function useMenuNouveau(p: ParametresMenuNouveau) {
  const {
    orgRole, isPt, isModuleEnabled, enAttente, nonLus, isProGerant, proCanAccess, proCanWrite, categories,
    salarieDeTerrain, espaceSalarie, nouveauxDocuments, definitionsModules,
  } = p
  return useMemo(() => {
    const menu = menuDuNouveauDesign({
      orgRole, isPt, isModuleEnabled, enAttente, nonLus, isProGerant, proCanAccess, categories, salarieDeTerrain,
      espaceSalarie, nouveauxDocuments, definitionsModules,
    })
    // Un artisan et un gérant créent librement ; un salarié, seulement là où la matrice lui donne l'écriture.
    const peutModifier = (module: string) => orgRole !== 'pro_societe' || isProGerant || proCanWrite(module)
    return { ...menu, actions: actionsRapides(isPt, menu.groupes, peutModifier) }
  }, [
    orgRole, isPt, isModuleEnabled, enAttente, nonLus, isProGerant, proCanAccess, proCanWrite, categories,
    salarieDeTerrain, espaceSalarie, nouveauxDocuments, definitionsModules,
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
}

/**
 * Lance une action rapide comme les boutons de l'accueil : l'écran s'ouvre d'abord (ce qui referme un formulaire
 * resté ouvert), puis le formulaire vierge.
 */
export function executerActionRapide(id: IdActionRapide, outils: OutilsActionRapide): void {
  if (id === 'nouveau_rdv') {
    outils.setShowNewRdv(true)
    outils.navigateTo('calendar')
    return
  }
  const devis = id === 'nouveau_devis'
  outils.navigateTo(devis ? 'devis' : 'factures')
  setTimeout(() => (devis ? outils.openDevisForm() : outils.openFactureForm()), 50)
}
