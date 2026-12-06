// tests/pro-dashboard/menu-artisan-interrupteurs-modules.test.tsx
//
// Menu latéral de l'artisan (components/dashboard/V5SidebarArtisan.tsx) : sept entrées ne consultaient pas leur
// interrupteur de la page Modules (défaut relevé le 06/12/2026 sur origin/main) : Agenda, Chantiers, Prestations,
// Horaires, Pipeline, Photos Chantier et Bibliothèque. Éteindre « Agenda / Planning » laissait l'entrée Agenda dans le
// menu. Correction demandée par Frédéric le 06/12/2026 : chaque entrée suit son interrupteur, comme les autres entrées
// du menu, et une rubrique dont toutes les entrées sont éteintes disparaît avec son titre (comme « Profil Pro » dans ce
// menu, et comme le menu de la société BTP).

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'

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

import ModulesSection from '@/components/dashboard/ModulesSection'
import V5SidebarArtisan from '@/components/dashboard/V5SidebarArtisan'
import { useModulesConfig } from '@/hooks/useModulesConfig'
import { useModuleCategories } from '@/hooks/useModuleCategories'
import { ID_MODULE_DICTIONNAIRE } from '@/lib/dictionnaire-materiaux/disponibilite'

const t = (cle: string, repli?: string) => repli ?? cle

/**
 * Les sept modules dont l'entrée ignorait l'interrupteur : identifiant, libellé dans le menu (français, portugais),
 * libellé de la ligne dans la page Modules (français, portugais).
 */
const SEPT: Array<[module: string, menuFr: string, menuPt: string, pageFr: string, pagePt: string]> = [
  ['calendar', 'Agenda', 'Agenda', 'Agenda / Planning', 'Agenda'],
  ['chantiers', 'Chantiers', 'Obras', 'Chantiers', 'Obras'],
  ['motifs', 'Prestations', 'Serviços', 'Prestations', 'Serviços'],
  ['horaires', 'Horaires', 'Horários', 'Horaires chantier', 'Horários de obra'],
  ['pipeline', 'Pipeline', 'Pipeline', 'Pipeline', 'Pipeline'],
  ['photos_chantier', 'Photos Chantier', 'Fotos de obra', 'Photos Chantier', 'Fotos de obra'],
  ['bibliotheque', 'Bibliothèque', 'Biblioteca', 'Bibliothèque', 'Biblioteca'],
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

const libelles = (menu: ParentNode): string[] =>
  [...menu.querySelectorAll('button .v5-sb-label')].map((l) => l.textContent ?? '')
const rubriques = (menu: ParentNode): string[] => [...menu.querySelectorAll('.v5-sb-sec-t')].map((r) => r.textContent ?? '')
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

describe('page Modules puis menu de l’artisan, avec les réglages réellement enregistrés', () => {
  /** Ce que la page du tableau de bord branche pour un artisan : mêmes hooks, organisation sous la clé commune. */
  function TableauArtisan({ isPt }: Readonly<{ isPt: boolean }>) {
    const { ALL_MODULES, modulesConfig, setModulesConfig, isModuleEnabled, reorderModuleTo } = useModulesConfig('artisan-1', t, isPt)
    const { categories, setCategories } = useModuleCategories(ALL_MODULES)
    return (
      <>
        <ModulesSection
          orgRole="artisan"
          ALL_MODULES={ALL_MODULES}
          modulesConfig={modulesConfig}
          saveModulesConfig={setModulesConfig}
          reorderModuleTo={reorderModuleTo}
          categories={categories}
          setCategories={setCategories}
        />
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

  async function monterTableau(isPt: boolean) {
    etat.langue = isPt ? 'pt' : 'fr'
    let vue!: ReturnType<typeof render>
    await act(async () => {
      vue = render(<TableauArtisan isPt={isPt} />)
    })
    const menu = vue.container.querySelector('aside') as HTMLElement
    /** Case de l'interrupteur d'un module dans la page Modules, trouvée par le libellé de sa ligne. */
    const interrupteur = (libelle: string) => {
      const ligne = [...vue.container.querySelectorAll('.mc-row')].find((l) => l.querySelector('.mc-label')?.textContent === libelle)
      return ligne?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null
    }
    return { menu, interrupteur }
  }

  async function basculer(interrupteur: HTMLInputElement | null) {
    expect(interrupteur).not.toBeNull()
    await act(async () => {
      fireEvent.click(interrupteur as HTMLInputElement)
    })
  }

  it.each([['fr', false], ['pt', true]] as const)('%s : éteints un à un, les sept quittent le menu, le restent au rechargement, puis reviennent', async (_langue, isPt) => {
    const { menu, interrupteur } = await monterTableau(isPt)
    const complet = libelles(menu)
    const entrees = SEPT.map(([, menuFr, menuPt]) => (isPt ? menuPt : menuFr))
    for (const [module, menuFr, menuPt, pageFr, pagePt] of SEPT) {
      const case_ = interrupteur(isPt ? pagePt : pageFr)
      expect(case_?.checked, module).toBe(true)
      await basculer(case_)
      expect(case_?.checked, module).toBe(false)
      expect(libelles(menu), module).not.toContain(isPt ? menuPt : menuFr)
    }
    const sansLesSept = complet.filter((l) => !entrees.includes(l))
    expect(libelles(menu)).toEqual(sansLesSept)

    // Rechargement de la page : les réglages enregistrés gardent les sept entrées hors du menu.
    cleanup()
    const recharge = await monterTableau(isPt)
    expect(libelles(recharge.menu)).toEqual(sansLesSept)

    // Rallumées, les entrées reviennent à leur place.
    for (const [, , , pageFr, pagePt] of SEPT) await basculer(recharge.interrupteur(isPt ? pagePt : pageFr))
    expect(libelles(recharge.menu)).toEqual(complet)
  })
})
