/**
 * Menu du nouveau design du tableau de bord pro (06/12/2026). Il doit ouvrir exactement ce qu'ouvre le menu Rétro :
 * mêmes entrées, dans le même ordre, mêmes libellés, mêmes écrans et mêmes conditions (modules éteints dans
 * « Modules », droits d'un salarié, dictionnaire selon la langue), pour un artisan (V5SidebarArtisan) comme pour une
 * société BTP (V5Sidebar), en français et en portugais. Puis ce que la page en tire : pastilles, recherche rapide,
 * actions rapides selon le menu et les droits, rôle affiché, écran d'un module.
 */
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}))

import V5Sidebar from '@/components/dashboard/V5Sidebar'
import V5SidebarArtisan from '@/components/dashboard/V5SidebarArtisan'
import { useModulesConfig, type ModuleDef } from '@/hooks/useModulesConfig'
import { buildDefaultCategories } from '@/hooks/useModuleCategories'
import { canAccess, getDefaultPermissionsForRole, ROLE_LABELS, type ProTeamRole } from '@/lib/permissions'
import { ID_MODULE_DICTIONNAIRE } from '@/lib/dictionnaire-materiaux/disponibilite'
import { SECTIONS_AGENTS_BTP } from '@/lib/btp/agents/agents'
import {
  actionsRapides, entreeActive, groupeDeLaSection, menuDuNouveauDesign, type GroupeMenuNouveau, type MenuNouveau,
} from '@/components/dashboard/nouveau/menu-nouveau'
import { executerActionRapide, libelleDuRole, sectionDuModuleSelonLeRole } from '@/components/dashboard/nouveau/useMenuNouveau'
import { actionsDuDesignFinal, nomDeLaPersonne, nomsDuDesignFinal, personneEtRole } from '@/components/dashboard/final/noms-menu'
import { rechercherModules } from '@/lib/btp/recherche-modules'

const t = (cle: string, repli?: string) => repli ?? cle
const modules = (isPt: boolean): ModuleDef[] => renderHook(() => useModulesConfig('compte-1', t, isPt)).result.current.ALL_MODULES

interface Entree { libelle: string; section: string }

/** Entrées du menu Rétro monté : libellé et écran ouvert au clic, dans l'ordre (la déconnexion n'ouvre aucun écran). */
function entreesDuMenuRetro(navigateTo: Mock): Entree[] {
  const entrees: Entree[] = []
  for (const bouton of screen.getAllByRole('button')) {
    const libelle = bouton.querySelector('.v5-sb-label')?.textContent
    if (!libelle) continue
    navigateTo.mockClear()
    fireEvent.click(bouton)
    const section: unknown = navigateTo.mock.calls[0]?.[0]
    if (typeof section === 'string') entrees.push({ libelle, section })
  }
  return entrees
}

/**
 * Titres des rubriques du menu Rétro monté qui montrent au moins une entrée. Comme le nouveau design, le Rétro ne montre
 * plus une rubrique dont toutes les entrées sont éteintes ; le filtre reste une garde.
 */
const rubriquesDuMenuRetro = () => [...document.querySelectorAll('.v5-sb-sec')]
  .filter((rubrique) => rubrique.querySelector('.v5-sb-label'))
  .map((rubrique) => rubrique.querySelector('.v5-sb-sec-t')?.textContent ?? '')

const entreesDuMenu = (menu: MenuNouveau): Entree[] =>
  menu.groupes.flatMap((groupe) => groupe.entrees.map((entree) => ({ libelle: entree.libelle, section: entree.section })))

const entree = (menu: MenuNouveau, id: string) => menu.groupes.flatMap((groupe) => groupe.entrees).find((e) => e.id === id)

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const LANGUES = [['français', false], ['portugais', true]] as const

describe('menu du nouveau design — artisan, comme le menu Rétro (V5SidebarArtisan)', () => {
  /** Menu Rétro monté et menu du nouveau design, pour la même langue et les mêmes modules allumés. */
  async function lesDeuxMenus(isPt: boolean, isModuleEnabled: (id: string) => boolean) {
    const navigateTo = vi.fn()
    await act(async () => {
      render(
        <V5SidebarArtisan
          activePage="home" navigateTo={navigateTo} handleLogout={vi.fn()} isModuleEnabled={isModuleEnabled}
          isPt={isPt} pendingBookings={{ length: 0 }} unreadMsgCount={0}
        />,
      )
    })
    return { retro: entreesDuMenuRetro(navigateTo), menu: menuDuNouveauDesign({ orgRole: 'artisan', isPt, isModuleEnabled, enAttente: 0, nonLus: 0 }) }
  }

  const ETATS_DES_MODULES: ReadonlyArray<readonly [string, (id: string) => boolean]> = [
    ['tous les modules allumés', () => true],
    ['devis, factures, conformité et dictionnaire éteints', (id) => !['devis', 'factures', 'wallet', ID_MODULE_DICTIONNAIRE].includes(id)],
    ['tous les modules éteints', () => false],
  ]
  const cas = LANGUES.flatMap(([langue, isPt]) => ETATS_DES_MODULES.map(([etat, actif]) => [langue, etat, isPt, actif] as const))

  it.each(cas)('%s, %s : mêmes rubriques, mêmes entrées, même ordre, mêmes écrans', async (_langue, _etat, isPt, isModuleEnabled) => {
    const { retro, menu } = await lesDeuxMenus(isPt, isModuleEnabled)

    expect(retro.length).toBeGreaterThan(3)
    expect(entreesDuMenu(menu)).toEqual(retro)
    expect(menu.groupes.map((groupe) => groupe.nom)).toEqual(rubriquesDuMenuRetro())
  })

  // Un module éteint à la fois : chaque entrée suit bien son propre module (Chantiers, écran chantiers_v22, suit le
  // module chantiers). Liste écrite ici, indépendante du modèle du menu.
  const MODULES_DU_MENU = [
    'calendar', 'chantiers', 'motifs', 'horaires', 'pipeline', 'devis', 'marches', 'factures', 'rapports', 'photos_chantier',
    'bibliotheque', 'messages', 'clients', 'stats', 'revenus', 'comptabilite', 'materiaux', ID_MODULE_DICTIONNAIRE,
    'marketplace_btp', 'wallet', 'portfolio', 'parrainage',
  ]
  const casUnModule = LANGUES.flatMap(([langue, isPt]) => MODULES_DU_MENU.map((module) => [langue, module, isPt] as const))

  it.each(casUnModule)('%s, « %s » seul éteint : la même entrée quitte les deux menus', async (_langue, module, isPt) => {
    const { retro, menu } = await lesDeuxMenus(isPt, (id) => id !== module)

    expect(entreesDuMenu(menu)).toEqual(retro)
    expect(menu.groupes.map((groupe) => groupe.nom)).toEqual(rubriquesDuMenuRetro())
  })

  // La liste est complète : éteinte en entier, il ne reste au Rétro que ses quatre entrées sans module.
  it.each(LANGUES)('%s : la liste éteint toutes les entrées liées à un module', async (_langue, isPt) => {
    const { retro } = await lesDeuxMenus(isPt, (id) => !MODULES_DU_MENU.includes(id))
    expect(retro.map((e) => e.section)).toEqual(['home', 'settings', 'modules', 'help'])
  })
})

describe('menu du nouveau design — société BTP, comme le menu Rétro (V5Sidebar)', () => {
  const COMPTES: ReadonlyArray<readonly [string, { isProGerant: boolean; role?: ProTeamRole; salarieDeTerrain: boolean; espaceSalarie: boolean }]> = [
    ['gérant', { isProGerant: true, salarieDeTerrain: false, espaceSalarie: false }],
    ['secrétaire', { isProGerant: false, role: 'SECRETAIRE', salarieDeTerrain: false, espaceSalarie: true }],
    ['chef de chantier (terrain)', { isProGerant: false, role: 'CHEF_CHANTIER', salarieDeTerrain: true, espaceSalarie: true }],
  ]
  const cas = LANGUES.flatMap(([langue, isPt]) => COMPTES.map(([nom, compte]) => [langue, nom, isPt, compte] as const))

  it.each(cas)('%s, %s : mêmes entrées, même ordre, mêmes écrans', async (_langue, _compte, isPt, compte) => {
    const definitions = modules(isPt)
    const categories = buildDefaultCategories(definitions)
    const droits = compte.role ? getDefaultPermissionsForRole(compte.role) : null
    const proCanAccess = (id: string) => (droits ? canAccess(droits, id) : true)
    const navigateTo = vi.fn()
    await act(async () => {
      render(
        <V5Sidebar
          activePage="home" navigateTo={navigateTo} handleLogout={vi.fn()} isProGerant={compte.isProGerant}
          proCanAccess={proCanAccess} isModuleEnabled={() => true} isPt={isPt} pendingBookings={{ length: 0 }}
          unreadMsgCount={0} dynamicCategories={categories} definitionsModules={definitions}
          salarieDeTerrain={compte.salarieDeTerrain} espaceSalarie={compte.espaceSalarie}
        />,
      )
    })
    const retro = entreesDuMenuRetro(navigateTo)
    const menu = menuDuNouveauDesign({
      orgRole: 'pro_societe', isPt, isModuleEnabled: () => true, enAttente: 0, nonLus: 0, isProGerant: compte.isProGerant,
      proCanAccess, categories, salarieDeTerrain: compte.salarieDeTerrain, espaceSalarie: compte.espaceSalarie,
      nouveauxDocuments: 0, definitionsModules: definitions,
    })

    expect(retro.length).toBeGreaterThan(3)
    expect(entreesDuMenu(menu)).toEqual(retro)
    expect(menu.groupes.map((groupe) => groupe.nom)).toEqual(rubriquesDuMenuRetro())
  })

  it('sans matrice des droits chargée, rien de ce qu’elle garde n’est ouvert à un salarié (comme le menu Rétro)', () => {
    const definitions = modules(false)
    const menu = menuDuNouveauDesign({
      orgRole: 'pro_societe', isPt: false, isModuleEnabled: () => true, enAttente: 0, nonLus: 0, isProGerant: false,
      categories: buildDefaultCategories(definitions), salarieDeTerrain: false, espaceSalarie: true,
    })
    expect(entree(menu, 'devis')).toBeUndefined()
    expect(entree(menu, 'factures')).toBeUndefined()
    expect(entree(menu, 'settings')).toBeDefined()
  })
})

describe('menu du nouveau design — pastilles', () => {
  it('agenda : réservations en attente ; messagerie : messages non lus et réservations ; rien ailleurs', () => {
    const menu = menuDuNouveauDesign({ orgRole: 'artisan', isPt: false, isModuleEnabled: () => true, enAttente: 2, nonLus: 3 })
    expect(entree(menu, 'calendar')?.badge).toBe(2)
    expect(entree(menu, 'messages')?.badge).toBe(5)
    expect(entree(menu, 'devis')?.badge).toBeUndefined()
    const calme = menuDuNouveauDesign({ orgRole: 'artisan', isPt: false, isModuleEnabled: () => true, enAttente: 0, nonLus: 0 })
    expect(entree(calme, 'calendar')?.badge).toBeUndefined()
  })

  it('société BTP : nouveaux documents sur « Mon espace salarié », point « en service » sur Fixy', () => {
    const salarie = menuDuNouveauDesign({
      orgRole: 'pro_societe', isPt: false, isModuleEnabled: () => true, enAttente: 0, nonLus: 0, isProGerant: false,
      proCanAccess: () => true, categories: [], salarieDeTerrain: false, espaceSalarie: true, nouveauxDocuments: 4,
    })
    expect(entree(salarie, 'espace_salarie')?.badge).toBe(4)
    // Lue « 4 nouveaux documents », pas « 4 en attente ».
    expect(entree(salarie, 'espace_salarie')?.badgeDocuments).toBe(true)
    expect(entree(salarie, 'settings')?.badgeDocuments).toBeUndefined()
    expect(entree(salarie, SECTIONS_AGENTS_BTP[0])?.pastille).toBe(true)
    expect(salarie.groupes.at(-1)).toMatchObject({ id: 'compte', compte: true })
    const sansDocument = menuDuNouveauDesign({
      orgRole: 'pro_societe', isPt: false, isModuleEnabled: () => true, enAttente: 0, nonLus: 0, categories: [],
      espaceSalarie: true, nouveauxDocuments: 0,
    })
    expect(entree(sansDocument, 'espace_salarie')?.badge).toBeUndefined()
  })
})

describe('menu du nouveau design — recherche rapide', () => {
  it('artisan : chaque entrée du menu une fois, avec sa rubrique, sa description et ses mots-clés', () => {
    const { groupes, cherchables } = menuDuNouveauDesign({
      orgRole: 'artisan', isPt: true, isModuleEnabled: () => true, enAttente: 0, nonLus: 0,
      definitionsModules: [{ id: 'devis', description: 'Criar e enviar orçamentos' }],
    })
    expect(cherchables.map((c) => c.id)).toEqual(groupes.flatMap((g) => g.entrees.map((e) => e.id)))
    expect(cherchables.find((c) => c.id === 'devis')).toMatchObject({
      libelle: 'Orçamentos', rubrique: 'Comercial', description: expect.stringContaining('Criar e enviar orçamentos'),
    })
    // Ancien nom portugais des Serviços (renommés le 17/11/2026) : ceux qui l'ont appris le retrouvent encore.
    expect(cherchables.find((c) => c.id === 'motifs')?.description).toContain('prestações')
  })

  it.each(LANGUES)('artisan, %s : « Chantiers » (écran chantiers_v22) se cherche par la description du module chantiers', (_langue, isPt) => {
    const definitions = modules(isPt)
    const { cherchables } = menuDuNouveauDesign({
      orgRole: 'artisan', isPt, isModuleEnabled: () => true, enAttente: 0, nonLus: 0, definitionsModules: definitions,
    })
    const description = definitions.find((def) => def.id === 'chantiers')?.description
    expect(description).toMatch(/\S/)
    expect(cherchables.find((c) => c.id === 'chantiers_v22')?.description).toContain(description)
  })

  it.each(LANGUES)('artisan, %s : Mon profil et Aide se cherchent comme côté société BTP, Modules par ce que fait sa page', (_langue, isPt) => {
    const definitions = modules(isPt)
    const artisan = menuDuNouveauDesign({
      orgRole: 'artisan', isPt, isModuleEnabled: () => true, enAttente: 0, nonLus: 0, definitionsModules: definitions,
    }).cherchables
    const societe = menuDuNouveauDesign({
      orgRole: 'pro_societe', isPt, isModuleEnabled: () => true, enAttente: 0, nonLus: 0, isProGerant: true,
      proCanAccess: () => true, categories: buildDefaultCategories(definitions), salarieDeTerrain: false,
      espaceSalarie: false, definitionsModules: definitions,
    }).cherchables
    for (const id of ['settings', 'help']) {
      const attendue = (societe.find((c) => c.id === id)?.description ?? '').trim()
      expect(attendue, id).toMatch(/\S/)
      expect(artisan.find((c) => c.id === id)?.description, id).toContain(attendue)
    }
    expect(artisan.find((c) => c.id === 'help')?.description).toContain('FAQ')
    // La page Modules de l'artisan allume et éteint ses modules ; celle de la société réorganise aussi le menu.
    expect(artisan.find((c) => c.id === 'modules')?.description).toContain(isPt ? 'Ativar ou desativar os módulos do menu' : 'Activer ou désactiver les modules du menu')
    expect(societe.find((c) => c.id === 'modules')?.description).toMatch(isPt ? /reorganizar/ : /réorganiser/)
  })

  it.each(LANGUES)('artisan, %s : ce que trouve la recherche (« FAQ », la description des chantiers, Modules)', (_langue, isPt) => {
    const { cherchables } = menuDuNouveauDesign({
      orgRole: 'artisan', isPt, isModuleEnabled: () => true, enAttente: 0, nonLus: 0, definitionsModules: modules(isPt),
    })
    expect(rechercherModules('faq', cherchables).ids).toEqual(['help'])
    expect(rechercherModules(isPt ? 'obras em curso' : 'chantiers en cours', cherchables).meilleur).toBe('chantiers_v22')
    expect(rechercherModules(isPt ? 'desativar' : 'désactiver', cherchables).ids).toEqual(['modules'])
    expect(rechercherModules(isPt ? 'reorganizar' : 'réorganiser', cherchables).ids).toEqual([])
  })

  it('société BTP : agents IA, rubriques puis bloc Compte, chaque module une fois', () => {
    const definitions = modules(false)
    const { cherchables } = menuDuNouveauDesign({
      orgRole: 'pro_societe', isPt: false, isModuleEnabled: () => true, enAttente: 0, nonLus: 0, isProGerant: true,
      proCanAccess: () => true, categories: buildDefaultCategories(definitions), salarieDeTerrain: false,
      espaceSalarie: false, definitionsModules: definitions,
    })
    const ids = cherchables.map((c) => c.id)
    expect(ids.slice(0, SECTIONS_AGENTS_BTP.length)).toEqual([...SECTIONS_AGENTS_BTP])
    expect(ids.slice(-3)).toEqual(['settings', 'modules', 'help'])
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('menu du nouveau design — entrée active et rubrique ouverte', () => {
  it('la messagerie couvre « comm_pro » ; côté BTP, Prestations couvre « prestations » et la bibliothèque', () => {
    expect(entreeActive('artisan', 'messages', 'comm_pro')).toBe(true)
    expect(entreeActive('artisan', 'motifs', 'motifs')).toBe(true)
    expect(entreeActive('artisan', 'motifs', 'prestations')).toBe(false)
    expect(entreeActive('pro_societe', 'motifs', 'prestations')).toBe(true)
    expect(entreeActive('pro_societe', 'motifs', 'bibliotheque')).toBe(true)
    expect(entreeActive('pro_societe', 'devis', 'factures')).toBe(false)
  })

  it('rubrique de l’écran ouvert (rouverte si elle était repliée), aucune pour un écran hors menu', () => {
    const { groupes } = menuDuNouveauDesign({ orgRole: 'artisan', isPt: false, isModuleEnabled: () => true, enAttente: 0, nonLus: 0 })
    expect(groupeDeLaSection(groupes, 'artisan', 'comm_pro')).toBe('communication')
    expect(groupeDeLaSection(groupes, 'artisan', 'settings')).toBe('compte')
    expect(groupeDeLaSection(groupes, 'artisan', 'inexistante')).toBeNull()
  })
})

describe('actions rapides', () => {
  const groupes = (ids: string[]): GroupeMenuNouveau[] => [
    { id: 'g', nom: 'G', entrees: ids.map((id) => ({ id, section: id, libelle: id })) },
  ]

  const ids = (liste: ReturnType<typeof actionsRapides>) => liste.map((action) => action.id)
  const outilsVides = () => ({
    navigateTo: vi.fn(), openDevisForm: vi.fn(), openFactureForm: vi.fn(), setShowNewRdv: vi.fn(), demanderCreation: vi.fn(),
    ecranAffiche: 'home', formulaireOuvert: false,
  })

  it('seulement pour un module au menu que le compte peut modifier, dans l’ordre devis, facture, rendez-vous', () => {
    expect(ids(actionsRapides('artisan', false, groupes(['calendar', 'factures', 'devis']), () => true))).toEqual(['nouveau_devis', 'nouvelle_facture', 'nouveau_rdv'])
    expect(ids(actionsRapides('artisan', false, groupes(['devis', 'clients']), () => true))).toEqual(['nouveau_devis'])
    expect(ids(actionsRapides('artisan', false, groupes(['devis', 'factures']), (module) => module !== 'devis'))).toEqual(['nouvelle_facture'])
    expect(ids(actionsRapides('artisan', false, groupes([]), () => true))).toEqual([])
  })

  it('société BTP : Nova obra, Nova equipa et Registar horas dans l’ordre de la maquette, selon le menu et les droits', () => {
    const tout = groupes(['devis', 'factures', 'calendar', 'chantiers', 'equipes', 'pointage'])
    expect(ids(actionsRapides('pro_societe', false, tout, () => true))).toEqual([
      'nouveau_devis', 'nouveau_chantier', 'nouvelle_facture', 'nouvelle_equipe', 'saisir_heures', 'nouveau_rdv',
    ])
    // Salarié sans écriture sur les obras ni les équipes : seulement ses heures.
    expect(ids(actionsRapides('pro_societe', false, groupes(['chantiers', 'equipes', 'pointage']), (module) => module === 'pointage')))
      .toEqual(['saisir_heures'])
    // Module absent du menu : pas d'action.
    expect(ids(actionsRapides('pro_societe', false, groupes(['devis']), () => true))).toEqual(['nouveau_devis'])
  })

  it('jamais pour un artisan, même avec des entrées du même nom (règle n° 1)', () => {
    expect(ids(actionsRapides('artisan', false, groupes(['chantiers', 'equipes', 'pointage']), () => true))).toEqual([])
  })

  it('libellés en français et en portugais', () => {
    const tout = groupes(['devis', 'factures', 'calendar', 'chantiers', 'equipes', 'pointage'])
    const libelles = (isPt: boolean) => actionsRapides('pro_societe', isPt, tout, () => true).map((a) => a.libelle)
    expect(libelles(false)).toEqual(['Nouveau devis', 'Nouveau chantier', 'Nouvelle facture', 'Nouvelle équipe', 'Saisir des heures', 'Nouveau rendez-vous'])
    expect(libelles(true)).toEqual(['Novo orçamento', 'Nova obra', 'Nova fatura', 'Nova equipa', 'Registar horas', 'Nova marcação'])
  })

  it.each([
    ['nouveau_chantier', 'chantiers', 'chantier'],
    ['nouvelle_equipe', 'equipes', 'equipe'],
    ['saisir_heures', 'pointage', 'heures'],
  ] as const)('%s : l’écran %s, puis la demande de formulaire (posée après le changement d’écran, qui efface la précédente)', (action, ecran, creation) => {
    const outils = outilsVides()
    executerActionRapide(action, outils)
    expect(outils.navigateTo).toHaveBeenCalledWith(ecran)
    expect(outils.demanderCreation).toHaveBeenCalledWith(creation)
    expect(outils.navigateTo.mock.invocationCallOrder[0]).toBeLessThan(outils.demanderCreation.mock.invocationCallOrder[0])
    expect(outils.openDevisForm).not.toHaveBeenCalled()
    expect(outils.openFactureForm).not.toHaveBeenCalled()
    expect(outils.setShowNewRdv).not.toHaveBeenCalled()
  })

  it('« Nouveau rendez-vous » : fenêtre de création ouverte, puis l’agenda', () => {
    const outils = outilsVides()
    executerActionRapide('nouveau_rdv', outils)
    expect(outils.setShowNewRdv).toHaveBeenCalledWith(true)
    expect(outils.navigateTo).toHaveBeenCalledWith('calendar')
    expect(outils.setShowNewRdv.mock.invocationCallOrder[0]).toBeLessThan(outils.navigateTo.mock.invocationCallOrder[0])
  })

  it.each([
    ['nouveau_devis', 'devis', 'openDevisForm', 'openFactureForm'],
    ['nouvelle_facture', 'factures', 'openFactureForm', 'openDevisForm'],
  ] as const)('%s : l’écran %s d’abord, puis le formulaire vierge (comme l’accueil)', (action, ecran, formulaire, autre) => {
    vi.useFakeTimers()
    try {
      const outils = outilsVides()
      executerActionRapide(action, outils)
      expect(outils.navigateTo).toHaveBeenCalledWith(ecran)
      expect(outils[formulaire]).not.toHaveBeenCalled()
      vi.advanceTimersByTime(50)
      expect(outils[formulaire]).toHaveBeenCalledTimes(1)
      expect(outils[formulaire]).toHaveBeenCalledWith()
      expect(outils[autre]).not.toHaveBeenCalled()
      expect(outils.setShowNewRdv).not.toHaveBeenCalled()
      expect(outils.demanderCreation).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['nouveau_devis', 'devis'],
    ['nouvelle_facture', 'factures'],
  ] as const)('%s : un formulaire déjà ouvert sur l’écran %s reste tel quel, ni refermé ni remplacé', (action, ecran) => {
    vi.useFakeTimers()
    try {
      const outils = { ...outilsVides(), ecranAffiche: ecran, formulaireOuvert: true }
      executerActionRapide(action, outils)
      vi.advanceTimersByTime(50)
      expect(outils.navigateTo).not.toHaveBeenCalled()
      expect(outils.openDevisForm).not.toHaveBeenCalled()
      expect(outils.openFactureForm).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('« Nouveau devis », une facture ouverte sur son écran : les devis, puis le formulaire vierge (comme le menu)', () => {
    vi.useFakeTimers()
    try {
      const outils = { ...outilsVides(), ecranAffiche: 'factures', formulaireOuvert: true }
      executerActionRapide('nouveau_devis', outils)
      expect(outils.navigateTo).toHaveBeenCalledWith('devis')
      vi.advanceTimersByTime(50)
      expect(outils.openDevisForm).toHaveBeenCalledTimes(1)
      expect(outils.openFactureForm).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('rôle affiché et écran d’un module', () => {
  it('rôle du compte dans le menu du compte', () => {
    expect(libelleDuRole('artisan', false, false, null)).toBe('Artisan')
    expect(libelleDuRole('artisan', true, false, null)).toBe('Profissional')
    expect(libelleDuRole('pro_societe', false, true, null)).toBe('Gérant')
    expect(libelleDuRole('pro_societe', true, true, null)).toBe('Gerente')
    expect(libelleDuRole('pro_societe', false, false, 'CHEF_CHANTIER')).toBe(ROLE_LABELS.CHEF_CHANTIER.fr)
    expect(libelleDuRole('pro_societe', true, false, 'CHEF_CHANTIER')).toBe(ROLE_LABELS.CHEF_CHANTIER.pt)
    expect(libelleDuRole('pro_societe', false, false, null)).toBe('Collaborateur')
    expect(libelleDuRole('pro_societe', true, false, null)).toBe('Colaborador')
  })

  it('motifs ouvre « prestations » pour une société BTP seulement (règle n° 1)', () => {
    expect(sectionDuModuleSelonLeRole('pro_societe', 'motifs')).toBe('prestations')
    expect(sectionDuModuleSelonLeRole('artisan', 'motifs')).toBe('motifs')
    expect(sectionDuModuleSelonLeRole('pro_societe', 'devis')).toBe('devis')
  })
})

describe('menu du design final — société BTP (23/12/2026)', () => {
  const menuDeLaSociete = (isPt: boolean, renommee?: string) => {
    const definitions = modules(isPt)
    const categories = buildDefaultCategories(definitions)
      .map((rubrique) => (renommee && rubrique.id === 'cat-pilotage' ? { ...rubrique, name: renommee } : rubrique))
    return menuDuNouveauDesign({
      orgRole: 'pro_societe', isPt, isModuleEnabled: () => true, enAttente: 1, nonLus: 2, isProGerant: false,
      proCanAccess: () => true, categories, salarieDeTerrain: false, espaceSalarie: true, nouveauxDocuments: 0,
      definitionsModules: definitions,
    })
  }

  it('en français, les noms de la maquette, dans l’ordre du menu ; mêmes entrées, mêmes écrans, mêmes pastilles', () => {
    const actuel = menuDeLaSociete(false)
    const final = nomsDuDesignFinal(actuel, false)
    expect(final.groupes.map((groupe) => [groupe.nom, ...groupe.entrees.map((e) => e.libelle)])).toEqual([
      ['Agents IA', 'Fixy', 'Max Expert', 'Léa', 'Alfredo', 'Tempo'],
      ['Gestion', 'Tableau de bord', 'Comptes utilisateurs', 'Statistiques', 'Recettes', 'Prestations'],
      ['Chantiers', 'Chantiers', 'Planning Gantt', 'Équipes', 'Pointage des heures', 'Outils et véhicules', 'Estimation des matériaux', 'Agenda', 'Météo', 'Photos de chantier', 'Rapports de chantier'],
      ['Commercial', 'Pipeline', 'Devis', "Appels d'offres / Métrés", "Bourse d'opportunités"],
      ['Facturation', 'Factures', 'Situations de travaux', 'Retenues de garantie'],
      ['Sous-traitance & Achats', 'Sous-traitance', 'Recruter des sous-traitants', 'Devis fournisseurs', 'Marketplace du BTP'],
      ['Finances', 'Comptabilité IA', 'Rentabilité', 'Comptabilité', 'Notes de frais'],
      ['Communication', 'Messages', 'Clients', 'Portail client'],
      ['Administration', 'Conformité', 'Assurances', 'Contrats', 'Horaires de chantier'],
      ['Vitrine', 'Références de chantier', 'Programme de parrainage'],
      ['Compte', 'Mon espace', 'Mon profil', 'Modules', 'Aide'],
    ])
    const sansNoms = (menu: MenuNouveau) => menu.groupes.map((groupe) => ({ ...groupe, nom: '', entrees: groupe.entrees.map((e) => ({ ...e, libelle: '' })) }))
    expect(sansNoms(final)).toEqual(sansNoms(actuel))
  })

  it('en portugais, le menu actuel est déjà celui de la maquette : rien ne change', () => {
    const actuel = menuDeLaSociete(true)
    expect(nomsDuDesignFinal(actuel, true)).toBe(actuel)
  })

  it('une rubrique renommée par l’utilisateur garde son nom', () => {
    expect(nomsDuDesignFinal(menuDeLaSociete(false, 'Ma gestion'), false).groupes[1].nom).toBe('Ma gestion')
  })

  it('recherche rapide : le nouveau nom d’abord, l’ancien retrouve toujours son module', () => {
    const { cherchables } = nomsDuDesignFinal(menuDeLaSociete(false), false)
    expect(cherchables.find((c) => c.id === 'revenus')).toMatchObject({ libelle: 'Recettes', rubrique: 'Gestion' })
    expect(rechercherModules('recettes', cherchables).meilleur).toBe('revenus')
    expect(rechercherModules('revenus', cherchables).ids).toContain('revenus')
    expect(rechercherModules('messagerie', cherchables).ids).toContain('messages')
    expect(rechercherModules('dpgf', cherchables).ids).toContain('dpgf')
    // L'ancien nom d'une rubrique retrouve encore ses modules, comme dans le menu actuel.
    expect(rechercherModules('pilotage', cherchables).ids).toEqual(rechercherModules('pilotage', menuDeLaSociete(false).cherchables).ids)
    // Un module qui ne change pas de nom garde sa description telle quelle.
    const devis = (menu: MenuNouveau) => menu.cherchables.find((c) => c.id === 'devis')
    expect(devis({ groupes: [], cherchables: [...cherchables] })).toEqual(devis(menuDeLaSociete(false)))
  })

  it('actions rapides : « Pointer des heures », que « saisir » retrouve encore ; les autres ne changent pas', () => {
    const toutes = (isPt: boolean) => actionsRapides('pro_societe', isPt, menuDeLaSociete(isPt).groupes, () => true)
    const finales = actionsDuDesignFinal(toutes(false), false)
    expect(finales.map((a) => a.libelle)).toEqual(['Nouveau devis', 'Nouveau chantier', 'Nouvelle facture', 'Nouvelle équipe', 'Pointer des heures', 'Nouveau rendez-vous'])
    expect(finales.map((a) => [a.id, a.module])).toEqual(toutes(false).map((a) => [a.id, a.module]))
    expect(finales.find((a) => a.id === 'saisir_heures')?.motsCles).toBe('Saisir des heures')
    const actuelles = toutes(true)
    expect(actionsDuDesignFinal(actuelles, true)).toBe(actuelles)
  })

  it('fenêtre du compte : la personne puis son rôle ; le rôle seul si son nom manque ou est celui de la société', () => {
    const lire = (texte: string) => texte.replaceAll('\u00a0', ' ')
    expect(lire(personneEtRole(nomDeLaPersonne({ full_name: ' Ana Dias ' }), 'Société Exemple', 'Gérant'))).toBe('Ana Dias · Gérant')
    expect(personneEtRole(nomDeLaPersonne({ full_name: 'Société Exemple' }), 'Société Exemple ', 'Gérant')).toBe('Gérant')
    expect(personneEtRole(nomDeLaPersonne({ full_name: 12 }), undefined, 'Gerente')).toBe('Gerente')
    expect(personneEtRole(nomDeLaPersonne(undefined), undefined, 'Gerente')).toBe('Gerente')
  })
})
