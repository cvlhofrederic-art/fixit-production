/**
 * Design « Rétro » (V5) du tableau de bord pro sur téléphone (sous 768 px), société BTP et artisan : le bouton ☰ de
 * l'en-tête (components/dashboard/V5Header.tsx) n'affichait que le voile noir, sans ouvrir le menu (défaut constaté au
 * banc le 06/12/2026 sur origin/main, à 375 px, pour les deux comptes) :
 * - la page ne transmettait pas l'état « menu ouvert » aux menus V5Sidebar et V5SidebarArtisan ;
 * - le menu restait la barre d'icônes de 60 px, sous le voile (z-30) ;
 * - le ☰, placé par rapport à la page et non à l'en-tête, tombait sous le logo du menu : un doigt ne l'atteignait pas.
 * Correction : la page transmet `ouvertSurMobile` ; ouvert, le menu complet passe au-dessus du voile, et la page garde
 * la place de la barre d'icônes au lieu de glisser dessous ; le ☰ est placé dans l'en-tête. Choisir une entrée ou
 * toucher le voile referme le menu. Le menu réduit et le voile suivent le seuil du ☰ (« md:hidden », masqué dès
 * 48rem = 768 px) : à 768 px exactement (tablette en portrait), sans ☰ pour l'ouvrir, le menu reste complet ; au-delà,
 * menu ouvert puis écran pivoté, la page ne reste pas sous le voile.
 * Page montée sous jsdom (banc tests/helpers/tableau-de-bord-pro-simule.ts) ; jsdom n'applique pas les media queries :
 * les règles CSS sont lues dans la feuille, et l'affichage a été vérifié au banc navigateur à 375 px.
 * Le design Rétro n'étant celui par défaut d'aucun espace (06/12/2026), le compte le choisit ici ; le voile du tiroir du
 * nouveau design est vérifié dans coquille-btp.test.tsx.
 */
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { simulerLocation, type LocationSimulee } from '../helpers/simulations-dashboard'

const mocks = vi.hoisted(() => ({
  etat: {
    fiche: { data: null, error: null } as { data: unknown; error: unknown },
    sectionQuiPlante: null as string | null,
    recherche: '',
    proprietes: new Map<string, Record<string, unknown>>(),
  },
  getSession: vi.fn(),
  rappels: [] as Array<(event: string, session: unknown) => unknown>,
  push: vi.fn(),
  useModuleCategories: vi.fn(),
}))

vi.mock('@/lib/supabase', async () => {
  const { moduleSupabaseSimule } = await import('../helpers/simulations-dashboard')
  const { fromSimule } = await import('../helpers/tableau-de-bord-pro-simule')
  return moduleSupabaseSimule({ auth: { getSession: mocks.getSession, signOut: vi.fn() }, rappels: mocks.rappels, from: fromSimule(mocks.etat) })
})
vi.mock('@/lib/btp/alerte-meteo-telephone', () => ({ annulerAlertesProgrammees: vi.fn(async () => {}) }))
vi.mock('next/navigation', async () => (await import('../helpers/tableau-de-bord-pro-simule')).moduleNavigationSimule(mocks.etat, mocks.push))
vi.mock('next/dynamic', async () => (await import('../helpers/tableau-de-bord-pro-simule')).moduleDynamicSimule(mocks.etat))
vi.mock('@/lib/i18n/context', async () => (await import('../helpers/simulations-dashboard')).moduleI18nSimule())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('@/hooks/dashboard', async () => (await import('../helpers/tableau-de-bord-pro-simule')).moduleHooksDashboardSimule())
vi.mock('@/hooks/useDashboardMessaging', async () => ({ useDashboardMessaging: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().useDashboardMessaging }))
vi.mock('@/hooks/useModulesConfig', async () => ({ useModulesConfig: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().useModulesConfig }))
vi.mock('@/hooks/useModuleCategories', () => ({ useModuleCategories: mocks.useModuleCategories }))
vi.mock('@/hooks/usePermissions', async () => ({ usePermissions: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().usePermissions }))
vi.mock('@/hooks/useNotifications', async () => ({ useNotifications: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().useNotifications }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ prefetchBTPTables: vi.fn() }))
vi.mock('@/lib/bookings-fetch', () => ({ fetchAllBookings: vi.fn(async () => ({ data: [] })) }))
vi.mock('@/lib/document-sync', () => ({
  fetchDocumentsFromSupabase: vi.fn(async () => []),
  avoirsEmisHorsBase: vi.fn(() => []),
  renvoyerAvoirsHorsBase: vi.fn(async () => 0),
  persistEmittedDocsToCache: vi.fn(),
  fusionnerDocumentsDeLaBase: vi.fn((_id: string, liste: unknown[]) => liste),
}))
vi.mock('@/lib/devis-utils', () => ({
  dedupeDocsByIdentity: vi.fn((prealables: unknown[], ajoutes: unknown[] = []) => [...prealables, ...ajoutes]),
  optionsFusionPourRole: vi.fn(() => undefined),
}))
vi.mock('@/lib/documents/societe-client', () => ({
  lireTitulaireSociete: vi.fn(async () => ({ ok: false })),
  lireDocumentsSociete: vi.fn(async () => ({ ok: true, valeur: [] })),
  changerEtatDocumentSociete: vi.fn(),
}))
vi.mock('@/lib/seed-demo-localStorage', () => ({ seedDemoLocalStorage: vi.fn() }))
vi.mock('@/lib/service-utils', () => ({ getPriceRangeLabel: vi.fn(), getPricingUnit: vi.fn(), getCleanDescription: vi.fn() }))
vi.mock('@/lib/messagerie-pro', () => ({ notificationOuvreMessagerie: vi.fn() }))

import DashboardPageWrapper from '@/app/(commun)/pro/dashboard/page'
import V5Sidebar from '@/components/dashboard/V5Sidebar'
import V5SidebarArtisan from '@/components/dashboard/V5SidebarArtisan'
import { proprietesRecues, remettreDroitsSimules } from '../helpers/tableau-de-bord-pro-simule'
import { cleDesignPro, oublierChoixDeLaPage } from '@/lib/design-pro/preference'

const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', legal_form: 'SAS' }
const utilisateur = (role: string) => ({
  id: 'compte-1',
  email: 'gerant@example.com',
  app_metadata: { role },
  user_metadata: { company_name: 'Société Exemple' },
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
})

let lieu: LocationSimulee

beforeEach(() => {
  vi.clearAllMocks()
  remettreDroitsSimules()
  localStorage.clear()
  oublierChoixDeLaPage()
  for (const espace of ['societe', 'artisan'] as const) localStorage.setItem(cleDesignPro('compte-1', espace), 'retro')
  mocks.rappels.length = 0
  mocks.etat.fiche = { data: FICHE, error: null }
  mocks.etat.recherche = ''
  mocks.etat.proprietes.clear()
  mocks.useModuleCategories.mockReturnValue({ categories: [], setCategories: () => {} })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  lieu = simulerLocation('/fr/pro/dashboard/')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  lieu.restaurer()
})

async function ouvrir(role: 'pro_societe' | 'artisan') {
  mocks.getSession.mockResolvedValue({ data: { session: { user: utilisateur(role), access_token: 'jeton' } }, error: null })
  let rendu: ReturnType<typeof render> | undefined
  await act(async () => {
    rendu = render(<DashboardPageWrapper />)
    await new Promise((r) => setTimeout(r, 30))
  })
  await waitFor(() => expect(proprietesRecues(mocks.etat, 'V5Header')).toBeDefined())
  return (rendu as ReturnType<typeof render>).container
}

const voile = (container: HTMLElement) => container.querySelector('.fixed.inset-0.z-30')

for (const [role, menu] of [['pro_societe', 'V5Sidebar'], ['artisan', 'V5SidebarArtisan']] as const) {
  describe(`page — ☰ du design Rétro (${role})`, () => {
    it('le ☰ ouvre le menu (état transmis au menu) ; une entrée choisie le referme', async () => {
      const container = await ouvrir(role)
      expect(proprietesRecues(mocks.etat, menu)).toMatchObject({ ouvertSurMobile: false })
      const ouvrirMenu = proprietesRecues(mocks.etat, 'V5Header')?.setSidebarOpen as (ouvert: boolean) => void
      act(() => { ouvrirMenu(true) })
      expect(proprietesRecues(mocks.etat, menu)).toMatchObject({ ouvertSurMobile: true })
      expect(voile(container)).not.toBeNull()

      const navigateTo = proprietesRecues(mocks.etat, menu)?.navigateTo as (page: string) => void
      act(() => { navigateTo('help') })
      expect(proprietesRecues(mocks.etat, menu)).toMatchObject({ ouvertSurMobile: false })
      expect(voile(container)).toBeNull()
    })

    it('toucher le voile referme le menu ; le voile n’existe que là où le ☰ existe (« md:hidden »)', async () => {
      const container = await ouvrir(role)
      act(() => { (proprietesRecues(mocks.etat, 'V5Header')?.setSidebarOpen as (ouvert: boolean) => void)(true) })
      // Un téléphone que l'on fait pivoter au-delà de 768 px, menu ouvert, ne garde pas la page sous le voile.
      expect(voile(container)?.classList.contains('md:hidden')).toBe(true)
      // Voile décoratif, caché aux lecteurs d'écran (au clavier, le ☰ referme le menu).
      expect(voile(container)?.getAttribute('aria-hidden')).toBe('true')
      fireEvent.click(voile(container) as Element)
      expect(proprietesRecues(mocks.etat, menu)).toMatchObject({ ouvertSurMobile: false })
      expect(voile(container)).toBeNull()
    })
  })
}

describe('menus V5 — classe du menu ouvert', () => {
  const proprietesCommunes = {
    activePage: 'home', navigateTo: vi.fn(), handleLogout: vi.fn(), isModuleEnabled: () => true, isPt: false,
    pendingBookings: { length: 0 }, unreadMsgCount: 0,
  }

  it('société BTP : « v5-sb-ouvert » seulement quand le menu est ouvert', () => {
    const { container, rerender } = render(<V5Sidebar {...proprietesCommunes} isProGerant proCanAccess={() => true} ouvertSurMobile={false} />)
    expect(container.querySelector('aside')?.className).toBe('v5-sb')
    rerender(<V5Sidebar {...proprietesCommunes} isProGerant proCanAccess={() => true} ouvertSurMobile />)
    expect(container.querySelector('aside')?.className).toBe('v5-sb v5-sb-ouvert')
  })

  it('artisan : de même', () => {
    const { container, rerender } = render(<V5SidebarArtisan {...proprietesCommunes} />)
    expect(container.querySelector('aside')?.className).toBe('v5-sb')
    rerender(<V5SidebarArtisan {...proprietesCommunes} ouvertSurMobile />)
    expect(container.querySelector('aside')?.className).toBe('v5-sb v5-sb-ouvert')
  })
})

describe('feuille du design V5 — téléphone (sous 48rem, seuil du ☰)', () => {
  const css = readFileSync(join(process.cwd(), 'app/(commun)/pro/dashboard/dashboard-v5.css'), 'utf8').replaceAll('\r\n', '\n')
  /** Contenu du bloc `@media <condition> {`, jusqu'à son accolade fermante en début de ligne. */
  const bloc = (condition: string) => {
    const debut = css.indexOf(`@media ${condition} {`)
    return debut < 0 ? '' : css.slice(debut, css.indexOf('\n}\n', debut))
  }
  // Exact inverse du « md:hidden » du ☰ (Tailwind 4 : `@media (width >= 48rem)`, servi en `min-width: 48rem`), avec la
  // forme classique pour Safari et iOS antérieurs à 16.4 (tests/lib/requetes-media-anciens-safari.test.ts).
  const telephone = bloc('(width < 48rem), (max-width: 47.99rem)')
  const jusqua768 = bloc('(max-width: 768px)')
  /** Déclarations de la règle `selecteur` dans un bloc. */
  const regle = (texte: string, selecteur: string) => {
    const i = texte.indexOf(`${selecteur} {`)
    return i < 0 ? '' : texte.slice(i, texte.indexOf('}', i))
  }

  it('fermé : barre d’icônes de 60 px, libellés masqués (comme avant)', () => {
    expect(telephone).not.toBe('')
    expect(regle(telephone, '.v5-sb:not(.v5-sb-ouvert)')).toContain('width: 60px')
    expect(telephone).toMatch(/\.v5-sb:not\(\.v5-sb-ouvert\) \.v5-sb-label[^{]*\{ display: none; \}/)
  })

  it('ouvert : menu complet, fixé à gauche, au-dessus du voile (z-index 30) ; la page garde sa place', () => {
    const ouvert = regle(telephone, '.v5-sb.v5-sb-ouvert')
    expect(ouvert).toContain('position: fixed')
    const plan = Number(ouvert.match(/z-index: (\d+)/)?.[1])
    expect(plan).toBeGreaterThan(30)
    // Sorti du flux, le menu ouvert libère ses 60 px : la page les garde au lieu de glisser sous le menu.
    expect(regle(telephone, '.v5-sb.v5-sb-ouvert ~ .v5-main')).toContain('margin-left: 60px')
    // Aucune règle du bloc téléphone ne masque les libellés du menu ouvert (plus de sélecteur « .v5-sb-label » nu).
    expect(telephone).not.toMatch(/(^\s*|,\s*)\.v5-sb-label\s*[,{]/m)
  })

  it('à 768 px, où le ☰ est masqué (« md:hidden »), le menu reste complet : aucune règle du menu dans le bloc ≤ 768 px', () => {
    expect(jusqua768).not.toBe('')
    expect(jusqua768).not.toContain('.v5-sb')
  })

  it('le ☰ est placé dans l’en-tête (en-tête positionné), pas sous le logo du menu', () => {
    expect(regle(jusqua768, '.v5-hdr')).toContain('position: relative')
  })
})

// Coquille V22 (conciergerie, gestionnaire) : son menu, components/dashboard/V22Sidebar.tsx, branché sur la page (rôle,
// ☰ de l'en-tête V22, écran actif, déconnexion). Entrées et interrupteurs : menu-v22-interrupteurs-modules.test.tsx.
describe('coquille V22 — menu branché sur la page', () => {
  it.each([
    ['pro_conciergerie', 'proDash.sidebar.channelManager', 'proDash.sidebar.ordresMission'],
    ['pro_gestionnaire', 'proDash.sidebar.ordresMission', 'proDash.sidebar.channelManager'],
  ] as const)('%s : le menu de son rôle, ouvert par le ☰, refermé par l’entrée choisie ; Déconnexion', async (role, sienne, autre) => {
    mocks.getSession.mockResolvedValue({ data: { session: { user: utilisateur(role), access_token: 'jeton' } }, error: null })
    const { container } = render(<DashboardPageWrapper />)
    const menu = () => container.querySelector<HTMLElement>('aside.v22-sidebar')
    const ligne = (libelle: string) => [...(menu()?.querySelectorAll<HTMLElement>('.v22-sidebar-item') ?? [])].find((l) => l.textContent === libelle)
    await waitFor(() => expect(ligne(sienne)).toBeDefined())
    expect(ligne(autre)).toBeUndefined()
    expect(proprietesRecues(mocks.etat, 'V5Sidebar') ?? proprietesRecues(mocks.etat, 'V5SidebarArtisan')).toBeUndefined()

    expect(menu()?.classList.contains('-translate-x-full')).toBe(true)
    fireEvent.click([...container.querySelectorAll('header button')].find((b) => b.textContent === '☰') as Element)
    expect(menu()?.classList.contains('translate-x-0')).toBe(true)
    fireEvent.click(ligne(sienne) as Element)
    expect(ligne(sienne)?.classList.contains('active')).toBe(true)
    expect(menu()?.classList.contains('-translate-x-full')).toBe(true)

    fireEvent.click(ligne('proDash.logout') as Element)
    await waitFor(() => expect(lieu.navigations).toContain('/fr/'))
  })
})
