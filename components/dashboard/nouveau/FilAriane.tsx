'use client'

import { ChevronRight } from 'lucide-react'
import { groupeDeLaSection, type GroupeMenuNouveau, type RoleMenu } from './menu-nouveau'

interface FilArianeProps {
  groupes: ReadonlyArray<GroupeMenuNouveau>
  orgRole: RoleMenu
  activePage: string
  isPt: boolean
  navigateTo: (page: string) => void
}

/**
 * Fil d'Ariane du nouveau design (maquette « Vitfix Pro Painel ») : « Tableau de bord › rubrique du menu », au-dessus du
 * titre de l'écran ouvert. Rien sur le tableau de bord lui-même, ni pour un écran qui n'est dans aucune rubrique.
 */
export default function FilAriane({ groupes, orgRole, activePage, isPt, navigateTo }: Readonly<FilArianeProps>) {
  if (activePage === 'home') return null
  const idRubrique = groupeDeLaSection(groupes, orgRole, activePage)
  const rubrique = groupes.find(groupe => groupe.id === idRubrique)
  if (!rubrique) return null
  return (
    <nav className="dn-crumb" aria-label={isPt ? 'Trilho de navegação' : 'Fil d’Ariane'}>
      <ol>
        <li>
          <button type="button" onClick={() => navigateTo('home')}>{isPt ? 'Painel' : 'Tableau de bord'}</button>
          <ChevronRight className="dn-i" aria-hidden="true" />
        </li>
        <li>{rubrique.nom}</li>
      </ol>
    </nav>
  )
}
