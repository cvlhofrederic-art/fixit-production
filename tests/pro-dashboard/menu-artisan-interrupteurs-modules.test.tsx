// tests/pro-dashboard/menu-artisan-interrupteurs-modules.test.tsx
//
// Menu latéral de l'artisan (components/dashboard/V5SidebarArtisan.tsx) et sa page Modules, deux demandes de Frédéric
// du 06/12/2026 :
// 1. Sept entrées du menu ne consultaient pas leur interrupteur de la page Modules (défaut relevé sur origin/main) :
//    Agenda, Chantiers, Prestations, Horaires, Pipeline, Photos Chantier et Bibliothèque. Éteindre « Agenda / Planning »
//    laissait l'entrée Agenda dans le menu. Chaque entrée suit désormais son interrupteur, comme les autres entrées du
//    menu, et une rubrique dont toutes les entrées sont éteintes disparaît avec son titre (comme « Profil Pro » dans ce
//    menu, et comme le menu de la société BTP).
// 2. La page Modules de l'artisan montrait aussi les 19 modules réservés à la société BTP, l'organisation en rubriques
//    (sans effet sur son menu figé), des interrupteurs sans effet (Tableau de bord, Mon profil), et elle lisait un autre
//    réglage que le menu. L'artisan n'y voit plus que ce qui lui est destiné : les entrées de son menu qui ont un
//    interrupteur, sous les rubriques et les libellés du menu, avec le réglage que lit le menu.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'

const etat = vi.hoisted(() => ({ langue: 'fr' as 'fr' | 'pt' }))

vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle }),
  useLocale: () => etat.langue,
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}))

import ModulesArtisan from '@/components/dashboard/ModulesArtisan'
import ModulesSection from '@/components/dashboard/ModulesSection'
import V5SidebarArtisan from '@/components/dashboard/V5SidebarArtisan'
import { useModulesConfig } from '@/hooks/useModulesConfig'
import { useModuleCategories } from '@/hooks/useModuleCategories'
import { ID_MODULE_DICTIONNAIRE } from '@/lib/dictionnaire-materiaux/disponibilite'

const t = (cle: string, repli?: string) => repli ?? cle

/** Les sept modules dont l'entrée ignorait l'interrupteur : identifiant, libellé (français, portugais). */
const SEPT: Array<[module: string, fr: string, pt: string]> = [
  ['calendar', 'Agenda', 'Agenda'],
  ['chantiers', 'Chantiers', 'Obras'],
  ['motifs', 'Prestations', 'Serviços'],
  ['horaires', 'Horaires', 'Horários'],
  ['pipeline', 'Pipeline', 'Pipeline'],
  ['photos_chantier', 'Photos Chantier', 'Fotos de obra'],
  ['bibliotheque', 'Bibliothèque', 'Biblioteca'],
]

/** Menu français tel qu'il est sur main (06/12/2026), tous modules allumés : rien ne doit y changer. */
const MENU_FR = [
  'Tableau de bord', 'Agenda', 'Chantiers', 'Prestations', 'Horaires',
  'Pipeline', 'Devis', 'Bourse aux Marchés',
  'Factures', 'Rapports', 'Photos Chantier', 'Bibliothèque',
  'Messagerie', 'Base clients',
  'Statistiques', 'Revenus', 'Comptabilité', 'Matériaux', 'Marketplace BTP',
  'Conformité', 'Portfolio', 'Parrainage',
  'Mon profil', 'Modules', 'Aide',
]
const RUBRIQUES_FR = ['Principal', 'Commercial', 'Facturation', 'Communication', 'Analyse', 'Profil Pro', 'Compte']

/** Entrées du menu sans interrupteur : toujours dans le menu, sans ligne dans la page Modules. */
const ENTREES_FIXES = {
  fr: ['Tableau de bord', 'Mon profil', 'Modules', 'Aide'],
  pt: ['Painel', 'O meu perfil', 'Módulos', 'Ajuda'],
}

/** Page Modules de l'artisan en français : ses rubriques et ses interrupteurs, dans l'ordre de son menu. */
const PAGE_FR: Section[] = [
  { rubrique: 'Principal', entrees: ['Agenda', 'Chantiers', 'Prestations', 'Horaires'] },
  { rubrique: 'Commercial', entrees: ['Pipeline', 'Devis', 'Bourse aux Marchés'] },
  { rubrique: 'Facturation', entrees: ['Factures', 'Rapports', 'Photos Chantier', 'Bibliothèque'] },
  { rubrique: 'Communication', entrees: ['Messagerie', 'Base clients'] },
  { rubrique: 'Analyse', entrees: ['Statistiques', 'Revenus', 'Comptabilité', 'Matériaux', 'Marketplace BTP'] },
  { rubrique: 'Profil Pro', entrees: ['Conformité', 'Portfolio', 'Parrainage'] },
]

/** Quelques modules de la société BTP, absents du menu de l'artisan (libellés de la page de la société). */
const MODULES_BTP_FR = ['Planification Gantt', 'Équipes', 'Pointage équipes', 'Situations de travaux', 'Contrats', 'Assurances', 'Comptes utilisateurs']

type Section = { rubrique: string; entrees: string[] }

const libelles = (menu: ParentNode): string[] =>
  [...menu.querySelectorAll('button .v5-sb-label')].map((l) => l.textContent ?? '')
const rubriques = (menu: ParentNode): string[] => [...menu.querySelectorAll('.v5-sb-sec-t')].map((r) => r.textContent ?? '')
/** Rubriques du menu et leurs entrées, dans l'ordre. */
const sectionsDuMenu = (menu: ParentNode): Section[] =>
  [...menu.querySelectorAll('.v5-sb-sec')].map((s) => ({ rubrique: s.querySelector('.v5-sb-sec-t')?.textContent ?? '', entrees: libelles(s) }))
/** Cases à cocher de la page Modules, dans l'ordre. */
const cases = (page: ParentNode) => [...page.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
/** Rubriques de la page Modules et leurs interrupteurs (nom accessible de chaque case), dans l'ordre. */
const sectionsDeLaPage = (page: ParentNode): Section[] =>
  [...page.querySelectorAll('section')].map((s) => ({
    rubrique: s.querySelector('h2')?.textContent ?? '',
    entrees: cases(s).map((c) => c.getAttribute('aria-label') ?? ''),
  }))
/** Réglage de modules où seuls les identifiants donnés sont éteints. */
const eteints = (...ids: string[]) => (id: string) => !ids.includes(id)

async function monterMenu(isPt: boolean, isModuleEnabled: (id: string) => boolean = () => true, demandesEnAttente = 0) {
  let vue!: ReturnType<typeof render>
  await act(async () => {
    vue = render(
      <V5SidebarArtisan
        activePage="home"
        navigateTo={vi.fn()}
        handleLogout={vi.fn()}
        isModuleEnabled={isModuleEnabled}
        isPt={isPt}
        pendingBookings={{ length: demandesEnAttente }}
        unreadMsgCount={0}
      />,
    )
  })
  return { ...vue, menu: vue.container.querySelector('aside') as HTMLElement }
}

beforeEach(() => {
  localStorage.clear()
  etat.langue = 'fr'
})
afterEach(() => cleanup())

describe('menu de l’artisan : chaque entrée suit son interrupteur de la page Modules', () => {
  it('tous modules allumés, le menu ne change pas', async () => {
    const { menu } = await monterMenu(false)
    expect(libelles(menu)).toEqual(MENU_FR)
    expect(rubriques(menu)).toEqual(RUBRIQUES_FR)
  })

  it.each(SEPT)('« %s » éteint : son entrée quitte le menu, rien d’autre ne bouge', async (module, menuFr, menuPt) => {
    for (const isPt of [false, true]) {
      const langue = isPt ? 'pt' : 'fr'
      const entree = isPt ? menuPt : menuFr
      const complet = libelles((await monterMenu(isPt)).menu)
      cleanup()
      const { menu } = await monterMenu(isPt, eteints(module))
      expect(complet, langue).toContain(entree)
      expect(libelles(menu), langue).toEqual(complet.filter((l) => l !== entree))
      cleanup()
    }
  })

  /** Rubriques que leurs entrées peuvent vider : entrées (module, libellé français) dans l'ordre du menu. */
  const RUBRIQUES_VIDABLES: Array<[rubrique: string, entrees: Array<[module: string, libelle: string]>]> = [
    ['Commercial', [['pipeline', 'Pipeline'], ['devis', 'Devis'], ['marches', 'Bourse aux Marchés']]],
    ['Facturation', [['factures', 'Factures'], ['rapports', 'Rapports'], ['photos_chantier', 'Photos Chantier'], ['bibliotheque', 'Bibliothèque']]],
    ['Communication', [['messages', 'Messagerie'], ['clients', 'Base clients']]],
    ['Analyse', [['stats', 'Statistiques'], ['revenus', 'Revenus'], ['comptabilite', 'Comptabilité'], ['materiaux', 'Matériaux'], ['marketplace_btp', 'Marketplace BTP']]],
    ['Profil Pro', [['wallet', 'Conformité'], ['portfolio', 'Portfolio'], ['parrainage', 'Parrainage']]],
  ]

  it.each(RUBRIQUES_VIDABLES)('« %s » : toutes ses entrées éteintes, elle disparaît avec son titre ; une seule allumée la garde', async (rubrique, entrees) => {
    const modules = entrees.map(([module]) => module)
    const { menu } = await monterMenu(false, eteints(...modules))
    expect(rubriques(menu)).toEqual(RUBRIQUES_FR.filter((r) => r !== rubrique))
    cleanup()
    // Chaque entrée, seule allumée, garde la rubrique et son titre : aucune ne manque à la condition de la rubrique.
    for (const [module, libelle] of entrees) {
      const { menu: seule } = await monterMenu(false, eteints(...modules.filter((m) => m !== module)))
      expect(rubriques(seule), module).toEqual(RUBRIQUES_FR)
      expect(libelles(seule).filter((l) => entrees.some(([, autre]) => autre === l)), module).toEqual([libelle])
      cleanup()
    }
  })

  it('en portugais, le dictionnaire matériaux suffit à garder la rubrique « Análise »', async () => {
    const analyse = ['stats', 'revenus', 'comptabilite', 'materiaux', 'marketplace_btp']
    const { menu } = await monterMenu(true, eteints(...analyse))
    expect(rubriques(menu)).toContain('Análise')
    expect(libelles(menu)).toContain('Dicionário de materiais')
    cleanup()
    const { menu: sans } = await monterMenu(true, eteints(...analyse, ID_MODULE_DICTIONNAIRE))
    expect(rubriques(sans)).not.toContain('Análise')
  })

  it('« Principal » reste avec le tableau de bord quand ses quatre autres entrées sont éteintes', async () => {
    const { menu } = await monterMenu(false, eteints('calendar', 'chantiers', 'motifs', 'horaires'))
    expect(rubriques(menu)[0]).toBe('Principal')
    expect(libelles(menu).slice(0, 2)).toEqual(['Tableau de bord', 'Pipeline'])
  })

  it('Agenda éteint : les demandes en attente restent signalées sur la Messagerie', async () => {
    const { menu } = await monterMenu(false, eteints('calendar'), 2)
    expect(libelles(menu)).not.toContain('Agenda')
    const messagerie = [...menu.querySelectorAll('button')].find((b) => b.querySelector('.v5-sb-label')?.textContent === 'Messagerie')
    expect(messagerie?.querySelector('.v5-sb-badge')?.textContent).toBe('2')
  })
})

/** Ce que la page du tableau de bord branche pour un artisan : mêmes hooks, organisation sous la clé commune. */
function TableauArtisan({ isPt }: Readonly<{ isPt: boolean }>) {
  const { ALL_MODULES, modulesConfig, setModulesConfig, isModuleEnabled, reorderModuleTo } = useModulesConfig('artisan-1', t, isPt)
  const { categories, setCategories } = useModuleCategories(ALL_MODULES)
  return (
    <>
      <main>
        <ModulesSection
          orgRole="artisan"
          ALL_MODULES={ALL_MODULES}
          modulesConfig={modulesConfig}
          saveModulesConfig={setModulesConfig}
          reorderModuleTo={reorderModuleTo}
          categories={categories}
          setCategories={setCategories}
        />
      </main>
      <V5SidebarArtisan
        activePage="modules"
        navigateTo={vi.fn()}
        handleLogout={vi.fn()}
        isModuleEnabled={isModuleEnabled}
        isPt={isPt}
        pendingBookings={{ length: 0 }}
        unreadMsgCount={0}
      />
    </>
  )
}

const CLE_REGLAGE = 'fixit_modules_config_artisan-1'
/** Organisation du menu en rubriques, clé commune du navigateur (hooks/useModuleCategories.ts). */
const CLE_ORGANISATION_COMMUNE = 'fixit_modules_categories_v3'

async function monterTableau(isPt: boolean) {
  etat.langue = isPt ? 'pt' : 'fr'
  let vue!: ReturnType<typeof render>
  await act(async () => {
    vue = render(<TableauArtisan isPt={isPt} />)
  })
  const menu = vue.container.querySelector('aside') as HTMLElement
  const page = vue.container.querySelector('main') as HTMLElement
  /** Case de l'interrupteur d'un module dans la page Modules, trouvée par son nom accessible (libellé du menu). */
  const interrupteur = (libelle: string) => cases(page).find((c) => c.getAttribute('aria-label') === libelle) ?? null
  return { menu, page, interrupteur }
}

async function basculer(interrupteur: HTMLInputElement | null) {
  expect(interrupteur).not.toBeNull()
  await act(async () => {
    fireEvent.click(interrupteur as HTMLInputElement)
  })
}

async function toutReactiver(page: ParentNode) {
  const bouton = [...page.querySelectorAll('button')].find((b) => b.textContent === '↻ Tout réactiver')
  expect(bouton).toBeDefined()
  await act(async () => {
    fireEvent.click(bouton as HTMLButtonElement)
  })
}

describe('page Modules de l’artisan : seulement ce qui lui est destiné', () => {
  it('français : les rubriques et les entrées à interrupteur de son menu, rien de la société BTP ni de l’organisation', async () => {
    const { page } = await monterTableau(false)
    expect(sectionsDeLaPage(page)).toEqual(PAGE_FR)
    const texte = page.textContent ?? ''
    for (const libelle of MODULES_BTP_FR) expect(texte, libelle).not.toContain(libelle)
    // Ni rubrique à créer, renommer, supprimer ou replier, ni ordre à changer : son menu est figé.
    expect(page.querySelector('input:not([type="checkbox"]), [draggable="true"]')).toBeNull()
    expect([...page.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['↻ Tout réactiver'])
    // Les entrées sans interrupteur sont nommées, au lieu d'interrupteurs qui ne faisaient rien.
    expect(texte).toContain('Tableau de bord, Mon profil, Modules et Aide')
  })

  it.each([['fr', false], ['pt', true]] as const)('%s : mêmes rubriques et mêmes entrées que son menu, sauf les entrées fixes', async (langue, isPt) => {
    const { menu, page } = await monterTableau(isPt)
    const fixes = ENTREES_FIXES[langue]
    expect(libelles(menu)).toEqual(expect.arrayContaining(fixes))
    const attendu = sectionsDuMenu(menu)
      .map(({ rubrique, entrees }) => ({ rubrique, entrees: entrees.filter((e) => !fixes.includes(e)) }))
      .filter(({ entrees }) => entrees.length > 0)
    expect(sectionsDeLaPage(page)).toEqual(attendu)
    // Le dictionnaire des matériaux n'existe qu'en portugais, dans le menu comme dans la page.
    expect(cases(page).some((c) => c.getAttribute('aria-label') === 'Dicionário de materiais')).toBe(isPt)
  })

  it.each([['fr', false], ['pt', true]] as const)('%s : chaque interrupteur retire exactement son entrée du menu, puis la remet', async (_langue, isPt) => {
    const { menu, page } = await monterTableau(isPt)
    const complet = libelles(menu)
    expect(cases(page)).toHaveLength(isPt ? 22 : 21)
    for (const case_ of cases(page)) {
      const libelle = case_.getAttribute('aria-label') ?? ''
      expect(case_.checked, libelle).toBe(true)
      await basculer(case_)
      expect(case_.checked, libelle).toBe(false)
      expect(libelles(menu), libelle).toEqual(complet.filter((l) => l !== libelle))
      await basculer(case_)
      expect(libelles(menu), libelle).toEqual(complet)
    }
  })

  it.each([['fr', false], ['pt', true]] as const)('%s : éteints un à un, les sept quittent le menu, le restent au rechargement, puis reviennent', async (_langue, isPt) => {
    const { menu, interrupteur } = await monterTableau(isPt)
    const complet = libelles(menu)
    const entrees = SEPT.map(([, fr, pt]) => (isPt ? pt : fr))
    for (const entree of entrees) {
      await basculer(interrupteur(entree))
      expect(libelles(menu), entree).not.toContain(entree)
    }
    const sansLesSept = complet.filter((l) => !entrees.includes(l))
    expect(libelles(menu)).toEqual(sansLesSept)

    // Rechargement de la page : les réglages enregistrés gardent les sept entrées hors du menu, et la page les montre
    // éteintes.
    cleanup()
    const recharge = await monterTableau(isPt)
    expect(libelles(recharge.menu)).toEqual(sansLesSept)
    for (const entree of entrees) expect(recharge.interrupteur(entree)?.checked, entree).toBe(false)

    // Rallumées, les entrées reviennent à leur place.
    for (const entree of entrees) await basculer(recharge.interrupteur(entree))
    expect(libelles(recharge.menu)).toEqual(complet)
  })

  it('la page montre l’état que lit le menu, même quand l’ancienne organisation en rubriques dit le contraire', async () => {
    // Agenda éteint dans le réglage du compte ; l'organisation en rubriques (clé commune du navigateur, rien
    // d'enregistré) le dit allumé.
    localStorage.setItem(CLE_REGLAGE, JSON.stringify([{ id: 'calendar', enabled: false, order: 0 }]))
    const { menu, interrupteur } = await monterTableau(false)
    expect(libelles(menu)).not.toContain('Agenda')
    expect(interrupteur('Agenda')?.checked).toBe(false)
    await basculer(interrupteur('Agenda'))
    expect(libelles(menu)).toEqual(MENU_FR)
  })

  it('« Tout réactiver » rallume les modules de l’artisan sans toucher aux autres réglages enregistrés', async () => {
    localStorage.setItem(CLE_REGLAGE, JSON.stringify([
      { id: 'calendar', enabled: false, order: 0 },
      { id: 'devis', enabled: false, order: 1 },
      { id: 'gantt', enabled: false, order: 2 },
    ]))
    const { menu, page } = await monterTableau(false)
    expect(libelles(menu)).not.toContain('Agenda')
    expect(libelles(menu)).not.toContain('Devis')
    await toutReactiver(page)
    expect(libelles(menu)).toEqual(MENU_FR)
    expect(cases(page).every((c) => c.checked)).toBe(true)
    const enregistre = JSON.parse(localStorage.getItem(CLE_REGLAGE) ?? '[]') as Array<{ id: string; enabled: boolean }>
    expect(enregistre.find((m) => m.id === 'calendar')?.enabled).toBe(true)
    // Module de la société BTP, sans entrée dans le menu de l'artisan : laissé tel qu'il était enregistré.
    expect(enregistre.find((m) => m.id === 'gantt')?.enabled).toBe(false)
  })

  it('la page n’écrit plus l’organisation en rubriques, commune au navigateur', async () => {
    // Organisation enregistrée sous la clé commune, que suit aussi une société BTP sans organisation à elle ouverte dans
    // le même navigateur. L'ancienne page de l'artisan la réécrivait à chaque interrupteur.
    const organisation = JSON.stringify([
      { id: 'cat-chantiers', name: 'Chantiers', open: true, modules: [{ id: 'calendar', icon: '📅', name: 'Agenda', on: true }] },
    ])
    localStorage.setItem(CLE_ORGANISATION_COMMUNE, organisation)
    const { page, interrupteur } = await monterTableau(false)
    await basculer(interrupteur('Agenda'))
    await basculer(interrupteur('Devis'))
    await toutReactiver(page)
    expect(localStorage.getItem(CLE_ORGANISATION_COMMUNE)).toBe(organisation)
  })

  it('portugais, réglage vide puis incomplet : la page part de tous les modules allumés et ajoute le module manquant', async () => {
    etat.langue = 'pt'
    const ALL_MODULES = renderHook(() => useModulesConfig('artisan-2', t, true)).result.current.ALL_MODULES
    const enregistrer = vi.fn()
    let vue!: ReturnType<typeof render>
    await act(async () => {
      vue = render(<ModulesArtisan ALL_MODULES={ALL_MODULES} modulesConfig={[]} saveModulesConfig={enregistrer} />)
    })
    const interrupteur = (libelle: string) => cases(vue.container).find((c) => c.getAttribute('aria-label') === libelle) ?? null

    // Aucun réglage chargé : tout est allumé, comme dans le menu ; éteindre Agenda enregistre un réglage complet.
    expect(interrupteur('Agenda')?.checked).toBe(true)
    await basculer(interrupteur('Agenda'))
    expect(enregistrer).toHaveBeenLastCalledWith(ALL_MODULES.map((m, i) => ({ id: m.id, enabled: m.id !== 'calendar', order: i })))

    // Réglage enregistré sans le dictionnaire des matériaux (avant un passage au portugais) : il paraît allumé, comme dans
    // le menu, et l'éteindre l'ajoute au réglage sans toucher aux autres modules.
    const sansDictionnaire = ALL_MODULES.filter((m) => m.id !== ID_MODULE_DICTIONNAIRE).map((m, i) => ({ id: m.id, enabled: true, order: i }))
    expect(sansDictionnaire).toHaveLength(ALL_MODULES.length - 1)
    await act(async () => {
      vue.rerender(<ModulesArtisan ALL_MODULES={ALL_MODULES} modulesConfig={sansDictionnaire} saveModulesConfig={enregistrer} />)
    })
    expect(interrupteur('Dicionário de materiais')?.checked).toBe(true)
    await basculer(interrupteur('Dicionário de materiais'))
    expect(enregistrer).toHaveBeenLastCalledWith([...sansDictionnaire, { id: ID_MODULE_DICTIONNAIRE, enabled: false, order: sansDictionnaire.length }])
  })
})
