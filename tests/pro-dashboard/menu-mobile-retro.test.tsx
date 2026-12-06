/**
 * Design « Rétro » (V5) du tableau de bord pro sur téléphone (≤ 768 px), société BTP et artisan : le bouton ☰ de l'en-tête
 * (components/dashboard/V5Header.tsx) n'affichait que le voile noir, sans ouvrir le menu (défaut constaté au banc le
 * 06/12/2026 sur origin/main, à 375 px, pour les deux comptes) :
 * - la page ne transmettait pas l'état « menu ouvert » aux menus V5Sidebar et V5SidebarArtisan ;
 * - le menu restait la barre d'icônes de 60 px, sous le voile (z-30) ;
 * - le ☰, placé par rapport à la page et non à l'en-tête, tombait sous le logo du menu : un doigt ne l'atteignait pas.
 * Correction : la page transmet `ouvertSurMobile` ; ouvert, le menu complet passe au-dessus du voile ; le ☰ est placé
 * dans l'en-tête. Choisir une entrée ou toucher le voile referme le menu.
 * Page montée sous jsdom (banc tests/helpers/tableau-de-bord-pro-simule.ts) ; jsdom n'applique pas les media queries :
 * les règles CSS sont lues dans la feuille, et l'affichage a été vérifié au banc navigateur à 375 px.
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

    it('toucher le voile referme le menu', async () => {
      const container = await ouvrir(role)
      act(() => { (proprietesRecues(mocks.etat, 'V5Header')?.setSidebarOpen as (ouvert: boolean) => void)(true) })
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

describe('feuille du design V5 — téléphone (≤ 768 px)', () => {
  const css = readFileSync(join(process.cwd(), 'app/(commun)/pro/dashboard/dashboard-v5.css'), 'utf8').replaceAll('\r\n', '\n')
  const debut = css.indexOf('@media (max-width: 768px) {')
  const mobile = css.slice(debut, css.indexOf('\n}\n', debut))
  /** Déclarations de la règle `selecteur` dans le bloc téléphone. */
  const regle = (selecteur: string) => {
    const i = mobile.indexOf(`${selecteur} {`)
    return i < 0 ? '' : mobile.slice(i, mobile.indexOf('}', i))
  }

  it('fermé : barre d’icônes de 60 px, libellés masqués (comme avant)', () => {
    expect(debut).toBeGreaterThan(0)
    expect(regle('.v5-sb:not(.v5-sb-ouvert)')).toContain('width: 60px')
    expect(mobile).toMatch(/\.v5-sb:not\(\.v5-sb-ouvert\) \.v5-sb-label[^{]*\{ display: none; \}/)
  })

  it('ouvert : menu complet, fixé à gauche, au-dessus du voile (z-index 30)', () => {
    const ouvert = regle('.v5-sb.v5-sb-ouvert')
    expect(ouvert).toContain('position: fixed')
    const plan = Number(ouvert.match(/z-index: (\d+)/)?.[1])
    expect(plan).toBeGreaterThan(30)
    // Aucune règle du bloc téléphone ne masque les libellés du menu ouvert (plus de sélecteur « .v5-sb-label » nu).
    expect(mobile).not.toMatch(/(^\s*|,\s*)\.v5-sb-label\s*[,{]/m)
  })

  it('le ☰ est placé dans l’en-tête (en-tête positionné), pas sous le logo du menu', () => {
    expect(regle('.v5-hdr')).toContain('position: relative')
  })
})
