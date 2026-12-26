// tests/components/btp-agents-ia.test.tsx
//
// Agents IA du logiciel BTP (demande du 28/11/2026 : « reproduis exactement pareil que côté syndic ») :
// - menu : rubrique « Agents IA » en tête, cinq agents dans l'ordre du syndic, pastille de Fixy, recherche, fermée au
//   salarié de terrain, absente du menu artisan (règle n° 1) ;
// - page : la page agent du syndic v54 (même composant), branchée sur /api/btp/agent, historique transmis, action de
//   Fixy exécutée seulement après « Confirmer », par le même hook que l'écran Chantiers.

import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'

const h = vi.hoisted(() => ({
  corps: [] as Array<Record<string, unknown>>,
  reponses: [] as Array<Record<string, unknown>>,
  add: vi.fn(async (item: Record<string, unknown>) => ({ id: 'nouveau', ...item }) as Record<string, unknown> | null),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}))
vi.mock('@/lib/fetch-authentifie', () => ({
  fetchAuthentifie: vi.fn(async (_url: string, options: RequestInit) => {
    h.corps.push(JSON.parse(String(options.body)))
    return new Response(JSON.stringify(h.reponses.shift() ?? { response: 'Réponse.' }), { status: 200 })
  }),
}))
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: vi.fn(() => ({ add: h.add })) }))

import V5Sidebar from '@/components/dashboard/V5Sidebar'
import V5SidebarArtisan from '@/components/dashboard/V5SidebarArtisan'
import AgentsIaBtp from '@/components/dashboard/btp/agents-ia/AgentsIaBtp'
import { useModulesConfig } from '@/hooks/useModulesConfig'
import { buildDefaultCategories } from '@/hooks/useModuleCategories'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { AgentBtp } from '@/lib/btp/agents/agents'

beforeEach(() => {
  h.corps = []
  h.reponses = []
  h.add.mockClear()
})
afterEach(() => cleanup())

const traduire = (cle: string) => cle

async function monterMenu(options: { isPt?: boolean; activePage?: string; salarieDeTerrain?: boolean } = {}) {
  const { result } = renderHook(() => useModulesConfig('artisan-test', traduire, options.isPt ?? false))
  const navigateTo = vi.fn()
  await act(async () => {
    render(
      <V5Sidebar
        activePage={options.activePage ?? 'home'}
        navigateTo={navigateTo}
        handleLogout={vi.fn()}
        isProGerant={!options.salarieDeTerrain}
        proCanAccess={(id) => !options.salarieDeTerrain || ['pointage', 'chantiers', 'meteo'].includes(id)}
        isModuleEnabled={() => true}
        isPt={options.isPt ?? false}
        pendingBookings={{ length: 0 }}
        unreadMsgCount={0}
        dynamicCategories={buildDefaultCategories(result.current.ALL_MODULES)}
        definitionsModules={result.current.ALL_MODULES}
        salarieDeTerrain={options.salarieDeTerrain}
      />,
    )
  })
  return { navigateTo }
}

/** Rubrique du menu par son titre. */
const rubrique = (titre: string) => {
  const t = [...document.querySelectorAll('.v5-sb-sec-t')].find((el) => el.textContent === titre)
  return t?.parentElement ?? null
}
const libelles = (bloc: Element) => [...bloc.querySelectorAll('.v5-sb-label')].map((el) => el.textContent)

describe('menu BTP — rubrique « Agents IA »', () => {
  it('en tête du menu, les cinq agents du syndic dans le même ordre, pastille sur Fixy', async () => {
    await monterMenu()
    const titres = [...document.querySelectorAll('.v5-sb-nav .v5-sb-sec-t')].map((el) => el.textContent)
    expect(titres[0]).toBe('Agents IA')
    const bloc = rubrique('Agents IA')!
    expect(libelles(bloc)).toEqual(['Fixy', 'Max Expert', 'Léa', 'Alfredo', 'Tempo'])
    expect(bloc.querySelectorAll('.v5-sb-pastille')).toHaveLength(1)
    expect(within(bloc as HTMLElement).getByRole('button', { name: /Fixy/ }).querySelector('.v5-sb-pastille')).not.toBeNull()
  })

  it('chaque entrée ouvre la section de son agent, marquée quand elle est ouverte', async () => {
    const { navigateTo } = await monterMenu({ activePage: 'agent_lea' })
    const bloc = rubrique('Agents IA') as HTMLElement
    const attendus = [['Fixy', 'agent_fixy'], ['Max Expert', 'agent_max'], ['Léa', 'agent_lea'], ['Alfredo', 'agent_alfredo'], ['Tempo', 'agent_tempo']]
    for (const [nom, section] of attendus) {
      // Icône et pastille sont aria-hidden : le nom accessible de l'entrée est celui de l'agent.
      fireEvent.click(within(bloc).getByRole('button', { name: nom }))
      expect(navigateTo).toHaveBeenLastCalledWith(section)
    }
    const marquees = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'page')
    expect(marquees.map((b) => b.querySelector('.v5-sb-label')?.textContent)).toEqual(['Léa'])
  })

  it('en portugais : « Agentes IA »', async () => {
    await monterMenu({ isPt: true })
    expect(libelles(rubrique('Agentes IA')!)).toEqual(['Fixy', 'Max Expert', 'Léa', 'Alfredo', 'Tempo'])
  })

  it('la recherche de modules trouve un agent par son rôle, Entrée l’ouvre', async () => {
    const { navigateTo } = await monterMenu()
    const champ = screen.getByRole('textbox', { name: 'Rechercher un module' })
    fireEvent.change(champ, { target: { value: 'juridique' } })
    expect(libelles(rubrique('Agents IA')!)).toEqual(['Max Expert'])
    fireEvent.keyDown(champ, { key: 'Enter' })
    expect(navigateTo).toHaveBeenLastCalledWith('agent_max')
  })

  it('fermée au salarié de terrain (comme la bulle Fixy)', async () => {
    await monterMenu({ salarieDeTerrain: true })
    expect(rubrique('Agents IA')).toBeNull()
    expect(screen.queryByText('Max Expert')).toBeNull()
  })

  it('absente du menu artisan (règle n° 1)', () => {
    render(
      <V5SidebarArtisan activePage="home" navigateTo={vi.fn()} handleLogout={vi.fn()} isModuleEnabled={() => true}
        isPt={false} pendingBookings={{ length: 0 }} unreadMsgCount={0} />,
    )
    expect(screen.queryByText('Agents IA')).toBeNull()
    expect(screen.queryByText('Max Expert')).toBeNull()
  })
})

async function poser(question: string, agent: string) {
  fireEvent.change(screen.getByLabelText(`Question pour ${agent}`), { target: { value: question } })
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
  await waitFor(() => expect(screen.queryByText('Rédaction en cours…')).toBeNull())
}

describe('page d’un agent BTP — couleurs du BTP pro (29/11/2026)', () => {
  const theme = readFileSync(join(process.cwd(), 'components/dashboard/btp/agents-ia/AgentsIaBtp.module.css'), 'utf8')

  it('les couleurs de la page sont celles du thème BTP V5 : jaune, gris, cartes blanches, police système', () => {
    const valeur = (nom: string) => theme.match(new RegExp(`${nom}:\\s*([^;]+);`))?.[1].trim()
    // Jaune du design Rétro en repli ; le nouveau design du tableau de bord pro y met son jaune (variables --tv-*).
    expect(valeur('--v54-gold-500')).toBe('var(--tv-primary-fill, #FFC107)')
    expect(valeur('--v54-gold-700')).toBe('var(--tv-primary-fill-hover, #FFA000)')
    expect(valeur('--v54-paper')).toBe('#FFFFFF')
    expect(valeur('--v54-line-strong')).toBe('#E0E0E0')
    expect(valeur('--v54-ink')).toBe('#1a1a1a')
    expect(valeur('--v54-font-serif')).toBe('var(--v54-font-sans)')
    // Texte foncé sur le jaune (le blanc du syndic y serait illisible).
    expect(valeur('--v54-texte-sur-or')).toBe('#1a1a1a')
  })

  it('avatars sur fond blanc, Max compris (30/11/2026) : plus de règle d’avatar propre à un agent', () => {
    // La règle du 29/11/2026 (image de Max du syndic, fond bleu plein, étirée sur le cadre) n'a plus lieu d'être.
    expect(theme).not.toMatch(/data-agent-btp='/)
    render(<AgentsIaBtp agent="max" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    const avatars = document.querySelectorAll('[data-agent-btp="max"] img')
    expect([...avatars].map((img) => img.getAttribute('src'))).toEqual(['/images/agents-btp/max.webp', '/images/agents-btp/max.webp'])
  })

  it('toute la hauteur de la zone de contenu : conversation dans la zone étirée, notifications à côté (29/11/2026)', () => {
    render(<AgentsIaBtp agent="max" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    const zone = document.querySelector('[data-zone-agent]')
    expect(zone?.querySelector('aside')).not.toBeNull()
    expect(zone?.querySelector('main')).not.toBeNull()
    // La zone des notifications reste hors de la zone étirée (elle ne doit pas prendre 100 % de hauteur).
    expect(zone?.querySelector('[role="region"]')).toBeNull()
    expect(document.querySelector('[data-agent-btp] [role="region"]')).not.toBeNull()
    // Règles : hauteur pleine au-dessus de 1 100 px, minimum de 600 px levé, messages qui défilent dans la fenêtre.
    const regles = theme.slice(theme.indexOf('@media (min-width: 1101px)'))
    expect(regles).toMatch(/\.zone > div \{\s*height: 100%;/)
    expect(regles).toMatch(/\.zone main \[aria-live\] \{\s*min-height: 0;/)
  })

  it('la bulle de l’utilisateur prend la couleur de texte du thème (blanc par défaut, côté syndic)', async () => {
    render(<AgentsIaBtp agent="tempo" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    await poser('Planning ?', 'Tempo')
    const bulle = screen.getByText('Planning ?')
    expect(bulle.style.color).toBe('var(--v54-texte-sur-or, #fff)')
    expect(bulle.style.background).toBe('var(--v54-gold-500)')
  })
})

describe('page d’un agent BTP — la page agent du syndic v54', () => {
  it('Max d’une société portugaise lu en français : sujets du Portugal, pas les DTU', () => {
    render(<AgentsIaBtp agent="max" isPt={false} artisanId="fiche-1" userId="societe-1" pays="PT" />)
    expect(screen.getByText(/contrats de travaux au Portugal/)).toBeVisible()
    expect(document.body.textContent).not.toMatch(/DTU|décennale/)
  })

  it('rendu : cadre du BTP (pas celui du syndic), avatar, nom, sous-titre, accueil et questions de l’agent', () => {
    render(<AgentsIaBtp agent="tempo" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    // Thème BTP (29/11/2026) : ni le conteneur #syndic-dashboard-v54, qui porte les couleurs et les polices du syndic.
    expect(document.getElementById('syndic-dashboard-v54')).toBeNull()
    expect(document.querySelector('[data-agent-btp]')?.getAttribute('data-agent-btp')).toBe('tempo')
    expect(screen.getByRole('heading', { name: /Tempo/ })).toBeVisible()
    expect(screen.getByText('Planification IA')).toBeVisible()
    expect(screen.getByText('J’organise votre planning, vos équipes et vos échéances.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Chantiers en retard' })).toBeVisible()
    expect(document.querySelector('img')?.getAttribute('src')).toBe('/images/agents-btp/tempo.webp')
    // Aucune conversation inventée dans le panneau (le syndic y affiche des exemples).
    expect(screen.getByText(/Aucune conversation pour le moment/)).toBeVisible()
    // Hook des chantiers sans reprise des anciennes données ni message de chargement.
    expect(vi.mocked(useBTPData)).toHaveBeenCalledWith(expect.objectContaining({ table: 'chantiers', autoImport: false, annoncerEchecs: false }))
  })

  it('question → /api/btp/agent avec l’agent, la langue et l’historique ; réponse affichée', async () => {
    h.reponses = [{ response: 'Deux chantiers en retard.' }, { response: 'Le Garage Martin.' }]
    render(<AgentsIaBtp agent="tempo" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    await poser('Chantiers en retard ?', 'Tempo')
    expect(screen.getByText('Deux chantiers en retard.')).toBeVisible()
    expect(h.corps[0]).toEqual({ agent: 'tempo', message: 'Chantiers en retard ?', locale: 'fr' })
    await poser('Lequel en premier ?', 'Tempo')
    expect(h.corps[1]).toEqual({
      agent: 'tempo', message: 'Lequel en premier ?', locale: 'fr',
      conversation_history: [{ role: 'user', content: 'Chantiers en retard ?' }, { role: 'assistant', content: 'Deux chantiers en retard.' }],
    })
  })

  it('IA injoignable (fallback) : message d’erreur de la page, rien dans l’historique', async () => {
    h.reponses = [{ response: '⚠️ indisponible', fallback: true, error: 'llm_unreachable' }, { response: 'Ok.' }]
    render(<AgentsIaBtp agent="lea" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    await poser('Rentabilité ?', 'Léa')
    expect(screen.getByText(/une erreur s'est produite/)).toBeVisible()
    await poser('Et maintenant ?', 'Léa')
    expect(h.corps[1].conversation_history).toEqual([{ role: 'user', content: 'Rentabilité ?' }])
  })

  it('Fixy : carte « Créer un chantier », rien n’est créé avant « Confirmer », puis création par le hook', async () => {
    h.reponses = [{
      response: 'Je prépare le chantier.',
      action: { type: 'create_chantier', chantier: { titre: 'Garage Martin', ville: 'Lyon', budget: 8000 } },
    }]
    render(<AgentsIaBtp agent="fixy" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    await poser('Crée le chantier Garage Martin à Lyon', 'Fixy')
    const carte = screen.getByRole('group', { name: 'Créer un chantier' })
    expect(within(carte).getByText('Chantier : Garage Martin')).toBeVisible()
    expect(within(carte).getByText('Ville : Lyon')).toBeVisible()
    expect(h.add).not.toHaveBeenCalled()
    fireEvent.click(within(carte).getByRole('button', { name: 'Confirmer' }))
    await waitFor(() => expect(screen.getByText(/Chantier « Garage Martin » créé/)).toBeVisible())
    expect(h.add).toHaveBeenCalledWith({ titre: 'Garage Martin', ville: 'Lyon', budget: 8000, statut: 'En attente' })
    expect(screen.queryByRole('group', { name: 'Créer un chantier' })).toBeNull()
  })

  it('Fixy : « Ignorer » ne crée rien ; création refusée → la carte reste pour réessayer', async () => {
    h.reponses = [
      { response: 'Prêt.', action: { type: 'create_chantier', chantier: { titre: 'A' } } },
      { response: 'Prêt.', action: { type: 'create_chantier', chantier: { titre: 'B' } } },
    ]
    render(<AgentsIaBtp agent="fixy" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    await poser('Crée A', 'Fixy')
    fireEvent.click(within(screen.getByRole('group', { name: 'Créer un chantier' })).getByRole('button', { name: 'Ignorer' }))
    expect(h.add).not.toHaveBeenCalled()
    h.add.mockResolvedValueOnce(null)
    await poser('Crée B', 'Fixy')
    fireEvent.click(within(screen.getByRole('group', { name: 'Créer un chantier' })).getByRole('button', { name: 'Confirmer' }))
    await waitFor(() => expect(h.add).toHaveBeenCalledTimes(1))
    // La carte est revenue à l'état proposé : « Confirmer » est de nouveau actif pour réessayer.
    await waitFor(() => expect(within(screen.getByRole('group', { name: 'Créer un chantier' })).getByRole('button', { name: 'Confirmer' })).toBeEnabled())
    expect(screen.queryByText(/créé\./)).toBeNull()
  })

  it('une action reçue pour un autre agent, ou mal formée, n’affiche aucune carte', async () => {
    h.reponses = [{ response: 'Réponse.', action: { type: 'create_chantier', chantier: { titre: 'X' } } }]
    render(<AgentsIaBtp agent="max" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    await poser('Question', 'Max Expert')
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('« + Nouvelle conversation » repart d’un fil vide', async () => {
    h.reponses = [{ response: 'Bonjour !' }, { response: 'Re.' }]
    render(<AgentsIaBtp agent="alfredo" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    await poser('Bonjour', 'Alfredo')
    fireEvent.click(screen.getByRole('button', { name: '+ Nouvelle conversation' }))
    expect(screen.queryByText('Bonjour !')).toBeNull()
    await poser('Relance', 'Alfredo')
    expect(h.corps[1]).toEqual({ agent: 'alfredo', message: 'Relance', locale: 'fr' })
  })

  // Avatars propres au BTP Pro (30/11/2026, « uniquement pour BTP Pro PT et FR ») : vignette de l'en-tête et grand
  // rond de l'accueil, en français comme en portugais. Fixy : seconde image fournie le 30/11/2026 (fixy-v2.webp).
  const IMAGE_ATTENDUE: Record<AgentBtp, string> = {
    fixy: '/images/agents-btp/fixy-v2.webp',
    max: '/images/agents-btp/max.webp',
    lea: '/images/agents-btp/lea.webp',
    alfredo: '/images/agents-btp/alfredo.webp',
    tempo: '/images/agents-btp/tempo.webp',
  }
  it.each(['fixy', 'max', 'lea', 'alfredo', 'tempo'].flatMap((agent) => [[agent, 'fr'], [agent, 'pt']]))(
    'avatar de %s (%s) : son image du BTP dans l’en-tête et l’accueil',
    (agent, langue) => {
      render(<AgentsIaBtp agent={agent as AgentBtp} isPt={langue === 'pt'} artisanId="fiche-1" userId="societe-1" />)
      const sources = [...document.querySelectorAll(`[data-agent-btp="${agent}"] img`)].map((img) => img.getAttribute('src'))
      const attendue = IMAGE_ATTENDUE[agent as AgentBtp]
      expect(sources).toEqual([attendue, attendue])
    },
  )

  it('en portugais : textes de l’agent et langue envoyée', async () => {
    render(<AgentsIaBtp agent="fixy" isPt artisanId="fiche-1" userId="societe-1" />)
    expect(screen.getByText('Olá! Em que posso ajudar nas suas obras hoje?')).toBeVisible()
    fireEvent.change(screen.getByRole('textbox', { name: /Fixy/ }), { target: { value: 'Obras?' } })
    fireEvent.submit(screen.getByRole('textbox', { name: /Fixy/ }).closest('form')!)
    await waitFor(() => expect(h.corps[0]).toEqual({ agent: 'fixy', message: 'Obras?', locale: 'pt' }))
  })
})
