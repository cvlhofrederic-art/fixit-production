'use client'

/**
 * Menu latéral du tableau de bord de la conciergerie et du gestionnaire (coquille « V22 »), sorti de
 * app/(commun)/pro/dashboard/page.tsx le 06/12/2026. Ses entrées viennent de menu-pro/menu-v22.ts, que lit aussi la page
 * Modules de ces rôles : une entrée liée à un module suit son interrupteur, et une rubrique dont toutes les entrées sont
 * éteintes disparaît avec son titre, comme dans les menus de l'artisan et de la société BTP.
 */

import { surActivationClavier } from '@/lib/a11y/activation-clavier'
import { menuV22, type EntreeV22, type RoleV22, type Traduire } from '@/components/dashboard/menu-pro/menu-v22'

interface V22SidebarProps {
  orgRole: RoleV22
  activePage: string
  navigateTo: (page: string) => void
  isModuleEnabled: (module: string) => boolean
  t: Traduire
  isPt: boolean
  /** Menu ouvert par le ☰ sur un écran étroit (sous 1024 px). */
  ouvert: boolean
  /** Pastille rouge de la Messagerie : messages non lus et demandes de rendez-vous en attente. */
  aTraiter: number
  seDeconnecter: () => Promise<void>
}

interface LigneDuMenuProps {
  libelle: string
  actif: boolean
  pastille?: number
  onClick: () => void
}

/** Une ligne du menu ; au clavier, Entrée ou Espace l'ouvre comme un clic. */
function LigneDuMenu({ libelle, actif, pastille, onClick }: Readonly<LigneDuMenuProps>) {
  return (
    <div role="button" tabIndex={0} onClick={onClick} onKeyDown={surActivationClavier(onClick)} className={`v22-sidebar-item ${actif ? 'active' : ''}`}>
      <div className="v22-sidebar-dot" />
      <span>{libelle}</span>
      {pastille ? <span className="v22-badge-count red">{pastille}</span> : null}
    </div>
  )
}

export default function V22Sidebar({ orgRole, activePage, navigateTo, isModuleEnabled, t, isPt, ouvert, aTraiter, seDeconnecter }: Readonly<V22SidebarProps>) {
  const { rubriques, compte } = menuV22(orgRole, t, isPt)
  const ligne = (entree: EntreeV22) => (
    <LigneDuMenu
      key={entree.id}
      libelle={entree.pictogramme ? `${entree.pictogramme} ${entree.libelle}` : entree.libelle}
      actif={activePage === entree.id || (entree.id === 'messages' && activePage === 'comm_pro')}
      pastille={entree.id === 'messages' && aTraiter > 0 ? aTraiter : undefined}
      onClick={() => navigateTo(entree.id)}
    />
  )
  return (
    <aside className={`${ouvert ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0 fixed lg:static z-40 w-[220px] h-[calc(100vh-48px)] overflow-y-auto transition-transform duration-200 v22-sidebar flex flex-col flex-shrink-0`} style={{ borderRight: '1px solid var(--v22-yellow)' }}>
      <div className="flex-1 pt-5">
        {rubriques.map(rubrique => {
          const allumees = rubrique.entrees.filter(entree => !entree.module || isModuleEnabled(entree.module))
          if (allumees.length === 0) return null
          return (
            <div key={rubrique.id} className="mb-5">
              <div className="v22-sidebar-label">{rubrique.nom}</div>
              {allumees.map(ligne)}
            </div>
          )
        })}
      </div>
      {/* Compte, en bas du menu : entrées toujours présentes, puis la déconnexion. */}
      <div className="flex-shrink-0 pt-3 pb-4" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
        <div className="v22-sidebar-label">{compte.nom}</div>
        {compte.entrees.map(ligne)}
        <LigneDuMenu libelle={t('proDash.logout')} actif={false} onClick={() => { void seDeconnecter() }} />
      </div>
    </aside>
  )
}
