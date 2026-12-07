// tests/pro-dashboard/menu-v22-interrupteurs-modules.test.tsx
//
// Menu latéral et page Modules de la conciergerie et du gestionnaire (coquille « V22 » du tableau de bord pro), demande
// de Frédéric du 06/12/2026 (« Oui, corrige-les »), après la même correction pour l'artisan (#963). Constaté sur
// origin/main (67f06d0d) :
// 1. Dans leur menu, écrit en dur dans app/(commun)/pro/dashboard/page.tsx, « Planning » (module calendar) et
//    « Photos Chantier » (photos_chantier) ne consultaient pas leur interrupteur de la page Modules, et une rubrique
//    dont toutes les entrées étaient éteintes gardait son titre seul. Trois entrées affichaient une clé de traduction
//    brute (« proDash.conciergerie.channelManager », « proDash.conciergerie.revpar », « proDash.gestionnaire.missions » :
//    ces clés désignent les textes d'un écran, pas un libellé), et en portugais deux entrées restaient en français
//    (« Modules », « Marketplace BTP »).
// 2. Leur page Modules était celle de la société BTP : tous les modules, ceux réservés à la société compris,
//    l'organisation en rubriques (sans effet sur leur menu figé) et des interrupteurs sans effet. Ils n'y voient plus
//    que les interrupteurs des entrées de leur menu, sous ses rubriques et ses libellés, avec le réglage que lit le menu.
// Le menu est sorti de page.tsx (components/dashboard/V22Sidebar.tsx) ; menu et page lisent la même liste
// (components/dashboard/menu-pro/menu-v22.ts). Les libellés viennent des vraies traductions (locales/*.json).

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'

const etat = vi.hoisted(() => ({ langue: 'fr' as 'fr' | 'pt' }))

vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return {
    ...reel,
    useTranslation: () => ({ t: reel.traducteurPour(etat.langue), locale: etat.langue, setLocale: vi.fn() }),
    useLocale: () => etat.langue,
  }
})

import ModulesSection from '@/components/dashboard/ModulesSection'
import V22Sidebar from '@/components/dashboard/V22Sidebar'
import { useModulesConfig } from '@/hooks/useModulesConfig'
import { traducteurPour } from '@/lib/i18n/context'

type Role = 'pro_conciergerie' | 'pro_gestionnaire'
type Langue = 'fr' | 'pt'
type Section = { rubrique: string; entrees: string[] }

const ROLES: Role[] = ['pro_conciergerie', 'pro_gestionnaire']
const LANGUES: Langue[] = ['fr', 'pt']
const PICTOGRAMME = '🏗️ '

/** Menu de la conciergerie, tous modules allumés : celui de main, avec les libellés corrigés. */
const MENU_CONCIERGERIE: Record<Langue, Section[]> = {
  fr: [
    { rubrique: 'Principal', entrees: ['Tableau de bord', 'Propriétés', 'Planning', 'Accès & Clés', 'Channel Manager', 'Tarification', 'Check-in / Check-out', "Livret d'accueil", 'Planning ménage', 'Reporting RevPAR'] },
    { rubrique: 'Communication', entrees: ['Messagerie', 'Base clients'] },
    { rubrique: 'Facturation', entrees: ['Devis', 'Factures', 'Rapports', 'Matériaux & Appro', 'Photos Chantier'] },
    { rubrique: 'Analyse', entrees: ['Statistiques', 'Revenus', 'Comptabilité', 'Bourse aux Marchés', '🏗️ Marketplace BTP'] },
    { rubrique: 'Compte', entrees: ['Mon profil', 'Modules', 'Aide', 'Déconnexion'] },
  ],
  pt: [
    { rubrique: 'Principal', entrees: ['Início', 'Propriedades', 'Planeamento', 'Acessos e Chaves', 'Channel Manager', 'Tarifação', 'Check-in / Check-out', 'Livro de boas-vindas', 'Planeamento de limpeza', 'Relatório RevPAR'] },
    { rubrique: 'Comunicação', entrees: ['Mensagens', 'Base de clientes'] },
    { rubrique: 'Faturação', entrees: ['Orçamentos', 'Faturas', 'Relatórios', 'Materiais & Aprovisionamento', 'Fotos de Obra'] },
    { rubrique: 'Análise', entrees: ['Estatísticas', 'Receitas', 'Contabilidade', 'Bolsa de Mercados', '🏗️ Marketplace da construção'] },
    { rubrique: 'Conta', entrees: ['O meu perfil', 'Módulos', 'Ajuda', 'Terminar sessão'] },
  ],
}

/** Le gestionnaire : ses propres entrées en tête du menu, et Contrats en fin de Facturation. */
function menuGestionnaire(langue: Langue): Section[] {
  const [principal, communication, facturation, ...suite] = MENU_CONCIERGERIE[langue]
  const propres = langue === 'pt' ? ['Início', 'Edifícios', 'Ordens de serviço', 'Planeamento'] : ['Tableau de bord', 'Immeubles', 'Ordres de mission', 'Planning']
  return [
    { rubrique: principal.rubrique, entrees: propres },
    communication,
    { rubrique: facturation.rubrique, entrees: [...facturation.entrees, langue === 'pt' ? 'Contratos' : 'Contrats'] },
    ...suite,
  ]
}

const MENU: Record<Role, Record<Langue, Section[]>> = {
  pro_conciergerie: MENU_CONCIERGERIE,
  pro_gestionnaire: { fr: menuGestionnaire('fr'), pt: menuGestionnaire('pt') },
}

/** Entrées liées à un module, communes aux deux rôles : module, libellé du menu (français, portugais). */
const A_INTERRUPTEUR: Array<[module: string, fr: string, pt: string]> = [
  ['calendar', 'Planning', 'Planeamento'],
  ['messages', 'Messagerie', 'Mensagens'],
  ['clients', 'Base clients', 'Base de clientes'],
  ['devis', 'Devis', 'Orçamentos'],
  ['factures', 'Factures', 'Faturas'],
  ['rapports', 'Rapports', 'Relatórios'],
  ['materiaux', 'Matériaux & Appro', 'Materiais & Aprovisionamento'],
  ['photos_chantier', 'Photos Chantier', 'Fotos de Obra'],
  ['stats', 'Statistiques', 'Estatísticas'],
  ['revenus', 'Revenus', 'Receitas'],
  ['comptabilite', 'Comptabilité', 'Contabilidade'],
  ['marches', 'Bourse aux Marchés', 'Bolsa de Mercados'],
  ['marketplace_btp', '🏗️ Marketplace BTP', '🏗️ Marketplace da construção'],
]
const interrupteursDu = (role: Role) => (role === 'pro_gestionnaire' ? [...A_INTERRUPTEUR, ['contrats', 'Contrats', 'Contratos'] as [string, string, string]] : A_INTERRUPTEUR)

/** Libellé d'une entrée dans la page Modules : celui du menu, sans le pictogramme (la page montre l'icône du module). */
const libelleDansLaPage = (libelle: string) => (libelle.startsWith(PICTOGRAMME) ? libelle.slice(PICTOGRAMME.length) : libelle)

const libelles = (racine: ParentNode): string[] =>
  [...racine.querySelectorAll('.v22-sidebar-item > span:not(.v22-badge-count)')].map((s) => s.textContent ?? '')
/** Rubriques du menu (titre et entrées), dans l'ordre, Compte compris (en bas du menu). */
const sectionsDuMenu = (menu: ParentNode): Section[] =>
  [...menu.querySelectorAll('.v22-sidebar-label')].map((titre) => ({ rubrique: titre.textContent ?? '', entrees: libelles(titre.parentElement as HTMLElement) }))
const entreeDuMenu = (menu: ParentNode, libelle: string) =>
  [...menu.querySelectorAll<HTMLElement>('.v22-sidebar-item')].find((e) => e.querySelector('span')?.textContent === libelle)
const casesDe = (page: ParentNode) => [...page.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
const sectionsDeLaPage = (page: ParentNode): Section[] =>
  [...page.querySelectorAll('section')].map((s) => ({
    rubrique: s.querySelector('h2')?.textContent ?? '',
    entrees: casesDe(s).map((c) => c.getAttribute('aria-label') ?? ''),
  }))
const tousSaufModules = (...eteints: string[]) => (id: string) => !eteints.includes(id)

interface OptionsDuMenu {
  isModuleEnabled?: (module: string) => boolean
  activePage?: string
  aTraiter?: number
  ouvert?: boolean
}

async function monterMenu(role: Role, langue: Langue, options: OptionsDuMenu = {}) {
  const navigateTo = vi.fn()
  const seDeconnecter = vi.fn(async () => {})
  let vue!: ReturnType<typeof render>
  await act(async () => {
    vue = render(
      <V22Sidebar
        orgRole={role}
        activePage={options.activePage ?? 'home'}
        navigateTo={navigateTo}
        isModuleEnabled={options.isModuleEnabled ?? (() => true)}
        t={traducteurPour(langue)}
        isPt={langue === 'pt'}
        ouvert={options.ouvert ?? false}
        aTraiter={options.aTraiter ?? 0}
        seDeconnecter={seDeconnecter}
      />,
    )
  })
  return { menu: vue.container.querySelector('aside') as HTMLElement, navigateTo, seDeconnecter }
}

beforeEach(() => {
  localStorage.clear()
  etat.langue = 'fr'
})
afterEach(() => cleanup())

const ROLES_ET_LANGUES = ROLES.flatMap((role) => LANGUES.map((langue) => [role, langue] as const))

describe('menu de la conciergerie et du gestionnaire : chaque entrée suit son interrupteur', () => {
  it.each(ROLES_ET_LANGUES)('%s, %s : tous modules allumés, le menu de main, sans clé de traduction brute', async (role, langue) => {
    const { menu } = await monterMenu(role, langue)
    expect(sectionsDuMenu(menu)).toEqual(MENU[role][langue])
    expect(libelles(menu).filter((l) => l.startsWith('proDash.'))).toEqual([])
  })

  const CAS = ROLES.flatMap((role) => interrupteursDu(role).map(([id, fr, pt]) => [role, id, fr, pt] as const))

  it.each(CAS)('%s : « %s » éteint, son entrée quitte le menu, rien d’autre ne bouge', async (role, idModule, fr, pt) => {
    for (const langue of LANGUES) {
      const entree = langue === 'pt' ? pt : fr
      const complet = MENU[role][langue].flatMap((s) => s.entrees)
      expect(complet, langue).toContain(entree)
      const { menu } = await monterMenu(role, langue, { isModuleEnabled: tousSaufModules(idModule) })
      expect(libelles(menu), langue).toEqual(complet.filter((l) => l !== entree))
      cleanup()
    }
  })

  it.each(ROLES)('%s : une rubrique dont toutes les entrées sont éteintes disparaît avec son titre ; une seule allumée la garde', async (role) => {
    const titres = MENU[role].fr.map((s) => s.rubrique)
    for (const rubrique of ['Communication', 'Facturation', 'Analyse']) {
      const entrees = MENU[role].fr.find((s) => s.rubrique === rubrique)?.entrees ?? []
      const modules = interrupteursDu(role).filter(([, fr]) => entrees.includes(fr)).map(([id]) => id)
      expect(modules, rubrique).toHaveLength(entrees.length)
      const { menu } = await monterMenu(role, 'fr', { isModuleEnabled: tousSaufModules(...modules) })
      expect(sectionsDuMenu(menu).map((s) => s.rubrique), rubrique).toEqual(titres.filter((t) => t !== rubrique))
      cleanup()
      for (const idModule of modules) {
        const seul = await monterMenu(role, 'fr', { isModuleEnabled: tousSaufModules(...modules.filter((m) => m !== idModule)) })
        expect(sectionsDuMenu(seul.menu).find((s) => s.rubrique === rubrique)?.entrees, idModule).toHaveLength(1)
        cleanup()
      }
    }
  })

  it.each(ROLES)('%s : Planning éteint, « Principal » reste, avec le tableau de bord et les entrées propres au rôle', async (role) => {
    const { menu } = await monterMenu(role, 'fr', { isModuleEnabled: tousSaufModules('calendar') })
    const [principal] = sectionsDuMenu(menu)
    expect(principal).toEqual({ rubrique: 'Principal', entrees: MENU[role].fr[0].entrees.filter((e) => e !== 'Planning') })
  })

  it('la Messagerie porte la pastille rouge des messages non lus et des demandes en attente, et reste active sur comm_pro', async () => {
    const { menu } = await monterMenu('pro_conciergerie', 'fr', { aTraiter: 3, activePage: 'comm_pro' })
    const messagerie = entreeDuMenu(menu, 'Messagerie')
    expect(messagerie?.className).toBe('v22-sidebar-item active')
    expect(messagerie?.querySelector('.v22-badge-count')?.className).toBe('v22-badge-count red')
    expect(messagerie?.querySelector('.v22-badge-count')?.textContent).toBe('3')
    expect(menu.querySelectorAll('.v22-sidebar-item.active')).toHaveLength(1)
    // Comme avant (badge > 0) : rien à traiter, pas de pastille.
    for (const aTraiter of [0, -1]) {
      cleanup()
      const sansRien = await monterMenu('pro_conciergerie', 'fr', { aTraiter, activePage: 'messages' })
      expect(sansRien.menu.querySelector('.v22-badge-count'), String(aTraiter)).toBeNull()
      expect(entreeDuMenu(sansRien.menu, 'Messagerie')?.textContent).toBe('Messagerie')
    }
  })

  it('une entrée ouvre son écran, au clic comme au clavier ; Déconnexion se déconnecte', async () => {
    const { menu, navigateTo, seDeconnecter } = await monterMenu('pro_gestionnaire', 'fr')
    fireEvent.click(entreeDuMenu(menu, 'Ordres de mission') as HTMLElement)
    expect(navigateTo).toHaveBeenLastCalledWith('missions')
    const planning = entreeDuMenu(menu, 'Planning') as HTMLElement
    expect(planning.getAttribute('role')).toBe('button')
    expect(planning.tabIndex).toBe(0)
    fireEvent.keyDown(planning, { key: 'Enter' })
    expect(navigateTo).toHaveBeenLastCalledWith('calendar')
    fireEvent.keyDown(entreeDuMenu(menu, 'Contrats') as HTMLElement, { key: ' ' })
    expect(navigateTo).toHaveBeenLastCalledWith('contrats')
    fireEvent.keyDown(planning, { key: 'a' })
    expect(navigateTo).toHaveBeenCalledTimes(3)
    expect(seDeconnecter).not.toHaveBeenCalled()
    fireEvent.click(entreeDuMenu(menu, 'Déconnexion') as HTMLElement)
    expect(seDeconnecter).toHaveBeenCalledTimes(1)
    expect(navigateTo).toHaveBeenCalledTimes(3)
  })

  it('l’entrée de l’écran ouvert est la seule active ; le ☰ ouvre le menu sur un écran étroit', async () => {
    const { menu } = await monterMenu('pro_conciergerie', 'pt', { activePage: 'revpar', ouvert: true })
    expect([...menu.querySelectorAll('.v22-sidebar-item.active')].map((e) => e.textContent)).toEqual(['Relatório RevPAR'])
    expect(menu.classList.contains('translate-x-0')).toBe(true)
    cleanup()
    const ferme = await monterMenu('pro_conciergerie', 'pt')
    expect(ferme.menu.classList.contains('-translate-x-full')).toBe(true)
    expect(ferme.menu.classList.contains('lg:translate-x-0')).toBe(true)
  })
})

/** Ce que la page du tableau de bord branche pour ces rôles : le même réglage pour la page Modules et pour le menu. */
function TableauV22({ role, langue }: Readonly<{ role: Role; langue: Langue }>) {
  const t = traducteurPour(langue)
  const reglage = useModulesConfig('compte-v22', t, langue === 'pt')
  return (
    <>
      <main>
        <ModulesSection
          orgRole={role}
          ALL_MODULES={reglage.ALL_MODULES}
          modulesConfig={reglage.modulesConfig}
          saveModulesConfig={reglage.setModulesConfig}
          reorderModuleTo={reglage.reorderModuleTo}
        />
      </main>
      <V22Sidebar
        orgRole={role} activePage="modules" navigateTo={vi.fn()} isModuleEnabled={reglage.isModuleEnabled}
        t={t} isPt={langue === 'pt'} ouvert={false} aTraiter={0} seDeconnecter={vi.fn(async () => {})}
      />
    </>
  )
}

async function monterTableau(role: Role, langue: Langue) {
  etat.langue = langue
  let vue!: ReturnType<typeof render>
  await act(async () => {
    vue = render(<TableauV22 role={role} langue={langue} />)
  })
  const page = vue.container.querySelector('main') as HTMLElement
  const caseDe = (libelleDuMenu: string) => casesDe(page).find((c) => c.getAttribute('aria-label') === libelleDansLaPage(libelleDuMenu))
  return { menu: vue.container.querySelector('aside') as HTMLElement, page, caseDe }
}

async function cliquer(element: HTMLElement | undefined) {
  expect(element).toBeDefined()
  await act(async () => {
    fireEvent.click(element as HTMLElement)
  })
}

/** Page Modules attendue : les rubriques du menu réduites aux entrées à interrupteur, libellés de la page. */
function pageAttendue(role: Role, langue: Langue): Section[] {
  const aInterrupteur = new Set(interrupteursDu(role).map(([, fr, pt]) => (langue === 'pt' ? pt : fr)))
  return MENU[role][langue]
    .map(({ rubrique, entrees }) => ({ rubrique, entrees: entrees.filter((e) => aInterrupteur.has(e)).map(libelleDansLaPage) }))
    .filter(({ entrees }) => entrees.length > 0)
}

describe('page Modules de la conciergerie et du gestionnaire : seulement les interrupteurs de leur menu', () => {
  it.each(ROLES_ET_LANGUES)('%s, %s : les rubriques et les entrées à interrupteur de son menu, rien d’autre', async (role, langue) => {
    const { page } = await monterTableau(role, langue)
    expect(sectionsDeLaPage(page)).toEqual(pageAttendue(role, langue))
    expect(casesDe(page)).toHaveLength(interrupteursDu(role).length)
    // Pas d'organisation du menu en rubriques (leur menu est figé) : ni champ de nom, ni glisser-déposer, ni suppression.
    expect(page.querySelector('input:not([type="checkbox"]), [draggable="true"], .mc-cat-del')).toBeNull()
    expect([...page.querySelectorAll('button')].map((b) => b.textContent)).toEqual([langue === 'pt' ? '↻ Reativar todos' : '↻ Tout réactiver'])
  })

  it('les entrées sans interrupteur sont nommées, dans l’ordre du menu', async () => {
    const attendus: Array<[Role, Langue, string]> = [
      ['pro_conciergerie', 'fr', "Toujours dans le menu : Tableau de bord, Propriétés, Accès & Clés, Channel Manager, Tarification, Check-in / Check-out, Livret d'accueil, Planning ménage, Reporting RevPAR, Mon profil, Modules et Aide"],
      ['pro_conciergerie', 'pt', 'Sempre no menu: Início, Propriedades, Acessos e Chaves, Channel Manager, Tarifação, Check-in / Check-out, Livro de boas-vindas, Planeamento de limpeza, Relatório RevPAR, O meu perfil, Módulos e Ajuda'],
      ['pro_gestionnaire', 'fr', 'Toujours dans le menu : Tableau de bord, Immeubles, Ordres de mission, Mon profil, Modules et Aide'],
      ['pro_gestionnaire', 'pt', 'Sempre no menu: Início, Edifícios, Ordens de serviço, O meu perfil, Módulos e Ajuda'],
    ]
    for (const [role, langue, phrase] of attendus) {
      const { page } = await monterTableau(role, langue)
      expect(page.textContent, `${role} ${langue}`).toContain(phrase)
      cleanup()
    }
  })

  it.each(ROLES_ET_LANGUES)('%s, %s : chaque interrupteur retire exactement son entrée du menu, puis la remet', async (role, langue) => {
    const { menu, caseDe } = await monterTableau(role, langue)
    const complet = libelles(menu)
    expect(complet).toEqual(MENU[role][langue].flatMap((s) => s.entrees))
    for (const [, fr, pt] of interrupteursDu(role)) {
      const entree = langue === 'pt' ? pt : fr
      const interrupteur = caseDe(entree)
      expect(interrupteur?.checked, entree).toBe(true)
      await cliquer(interrupteur)
      expect(interrupteur?.checked, entree).toBe(false)
      expect(libelles(menu), entree).toEqual(complet.filter((l) => l !== entree))
      await cliquer(interrupteur)
      expect(libelles(menu), entree).toEqual(complet)
    }
  })

  it.each(ROLES)('%s : Planning et Photos Chantier éteints quittent le menu, le restent au rechargement, puis reviennent', async (role) => {
    const { menu, caseDe } = await monterTableau(role, 'fr')
    const complet = libelles(menu)
    await cliquer(caseDe('Planning'))
    await cliquer(caseDe('Photos Chantier'))
    const sansLesDeux = complet.filter((l) => l !== 'Planning' && l !== 'Photos Chantier')
    expect(libelles(menu)).toEqual(sansLesDeux)

    cleanup()
    const recharge = await monterTableau(role, 'fr')
    expect(libelles(recharge.menu)).toEqual(sansLesDeux)
    expect(recharge.caseDe('Planning')?.checked).toBe(false)
    expect(recharge.caseDe('Photos Chantier')?.checked).toBe(false)
    await cliquer([...recharge.page.querySelectorAll('button')].find((b) => b.textContent === '↻ Tout réactiver'))
    expect(libelles(recharge.menu)).toEqual(complet)
  })

  it.each([
    ['artisan', { rubrique: 'Principal', premiereCase: 'Agenda' }],
    ['pro_conciergerie', { rubrique: 'Principal', premiereCase: 'Planning' }],
    ['pro_gestionnaire', { rubrique: 'Principal', premiereCase: 'Planning' }],
  ] as const)('%s : page des interrupteurs de son menu', (orgRole, { rubrique, premiereCase }) => {
    const { container } = render(<PageDuRole orgRole={orgRole} />)
    expect(container.querySelector('.mc-cat-del')).toBeNull()
    const [premiere] = sectionsDeLaPage(container)
    expect(premiere.rubrique).toBe(rubrique)
    expect(premiere.entrees[0]).toBe(premiereCase)
  })

  it('pro_societe : la société BTP garde l’organisation de son menu en rubriques', () => {
    const { container } = render(<PageDuRole orgRole="pro_societe" />)
    expect(container.querySelector('.mc-cat-del')).not.toBeNull()
    expect(container.querySelector('.ma-rub')).toBeNull()
  })
})

/** Page Modules d'un rôle quelconque, avec le réglage réel (français). */
function PageDuRole({ orgRole }: Readonly<{ orgRole: string }>) {
  const reglage = useModulesConfig('compte-roles', traducteurPour('fr'), false)
  return (
    <ModulesSection
      orgRole={orgRole}
      ALL_MODULES={reglage.ALL_MODULES}
      modulesConfig={reglage.modulesConfig}
      saveModulesConfig={reglage.setModulesConfig}
      reorderModuleTo={reglage.reorderModuleTo}
    />
  )
}
