/**
 * Coquille du tableau de bord BTP (pro_societe) : page app/(commun)/pro/dashboard/page.tsx montée sous jsdom au-delà de
 * son écran de chargement (banc tests/helpers/tableau-de-bord-pro-simule.ts). Lot « robustesse de la coquille » de
 * l'audit du 11/11/2026 ; chaque sujet vérifie aussi que le tableau de bord artisan est inchangé.
 *
 * - Fiche société au chargement (constats coquille-2, stockage-local-miroir-11, acces-session-4) : une lecture en échec
 *   (réseau, serveur) n'ouvre plus de société de secours « SARL » ; un écran dit que la société n'a pas pu être chargée
 *   et propose de réessayer, sans rien lire ni précharger sous un autre identifiant. Une fiche absente (aucune ligne)
 *   ouvre le tableau de bord comme avant, et un message clair le dit au compte de la société ; la démonstration
 *   (super_admin en vue BTP), qui n'a pas de fiche à elle, n'a pas ce message.
 * - Compte invité dans l'équipe d'une société (25/11/2026) : il n'a pas de fiche à lui et n'est plus ouvert sur une
 *   identité de secours bâtie sur son propre compte. Le serveur lui rend celle de SA société (/api/pro/titulaire),
 *   et ses données BTP sont préchargées sous elle. Un refus du serveur rend l'écran qui le dit — pas un tableau de
 *   bord aux listes vides.
 * - Adresse de section (?p=…) que la société ne peut pas ouvrir (coquille-9, coquille-14) : un identifiant inconnu ou un
 *   écran d'un autre métier ramène à l'accueil, l'adresse remplacée (Retour ne ramène pas sur l'adresse fautive).
 * - Filet d'erreur sur chaque écran (coquille-11) : une panne reste dans la zone de l'écran, sous un titre qui le nomme,
 *   et le menu comme l'en-tête restent affichés. Ce filet n'est posé que pour la société BTP, et seulement dans la zone
 *   centrale : l'assistant Fixy n'en a pas (l'affichage de sa panne reste à choisir).
 * - Organisation du menu (coquille-10) : la page donne à useModuleCategories l'identifiant de la fiche pour une société
 *   BTP (clé propre au compte), aucun pour l'artisan (clé commune, comportement inchangé).
 * - Visionneuse des photos de la messagerie (07/12/2026, artisan et société BTP) : Échap la ferme où que soit le focus,
 *   et elle passe au-dessus de la fenêtre de messagerie d'où elle s'ouvre.
 */
import React from 'react'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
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
  toastError: vi.fn(),
  prefetchBTPTables: vi.fn(),
  seedDemoLocalStorage: vi.fn(),
  fetchDocumentsFromSupabase: vi.fn(async (): Promise<Array<Record<string, unknown>>> => []),
  fetchAllBookings: vi.fn(async (): Promise<{ data: unknown[]; truncated?: boolean }> => ({ data: [] })),
  avoirsEmisHorsBase: vi.fn((): Array<Record<string, unknown>> => []),
  renvoyerAvoirsHorsBase: vi.fn(async () => 0),
  useModuleCategories: vi.fn(),
  lireTitulaireSociete: vi.fn(),
  lireDocumentsSociete: vi.fn(),
  // Vraie fusion, et espionnee : l'ancienne simulation rendait son premier argument et jetait donc les documents
  // de la societe sans qu'aucun cas ne s'en apercoive.
  dedupeDocsByIdentity: vi.fn((prealables: unknown[], ajoutes: unknown[] = []) => [...prealables, ...ajoutes]),
  annulerAlertes: vi.fn(async () => {}),
}))

vi.mock('@/lib/supabase', async () => {
  const { moduleSupabaseSimule } = await import('../helpers/simulations-dashboard')
  const { fromSimule } = await import('../helpers/tableau-de-bord-pro-simule')
  return moduleSupabaseSimule({ auth: { getSession: mocks.getSession, signOut: vi.fn() }, rappels: mocks.rappels, from: fromSimule(mocks.etat) })
})
vi.mock('@/lib/btp/alerte-meteo-telephone', () => ({ annulerAlertesProgrammees: mocks.annulerAlertes }))
vi.mock('next/navigation', async () => (await import('../helpers/tableau-de-bord-pro-simule')).moduleNavigationSimule(mocks.etat, mocks.push))
vi.mock('next/dynamic', async () => (await import('../helpers/tableau-de-bord-pro-simule')).moduleDynamicSimule(mocks.etat))
// Fenêtre de déconnexion du nouveau design : importée directement par la page (chargée avec elle), simulée à l'identique.
vi.mock('@/components/dashboard/nouveau/FenetreDeconnexion', async () =>
  (await import('../helpers/tableau-de-bord-pro-simule')).moduleComposantSimule(mocks.etat, 'FenetreDeconnexion'))
vi.mock('@/lib/i18n/context', async () => (await import('../helpers/simulations-dashboard')).moduleI18nSimule())
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: vi.fn(), info: vi.fn() } }))
vi.mock('@/hooks/dashboard', async () => (await import('../helpers/tableau-de-bord-pro-simule')).moduleHooksDashboardSimule())
vi.mock('@/hooks/useDashboardMessaging', async () => ({ useDashboardMessaging: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().useDashboardMessaging }))
vi.mock('@/hooks/useModulesConfig', async () => ({ useModulesConfig: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().useModulesConfig }))
// Le reste du module (nomDeRubrique…) reste le vrai : le menu du nouveau design nomme ses rubriques avec.
vi.mock('@/hooks/useModuleCategories', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useModuleCategories')>()),
  useModuleCategories: mocks.useModuleCategories,
}))
vi.mock('@/hooks/usePermissions', async () => ({ usePermissions: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().usePermissions }))
vi.mock('@/hooks/useNotifications', async () => ({ useNotifications: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().useNotifications }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ prefetchBTPTables: mocks.prefetchBTPTables }))
vi.mock('@/lib/bookings-fetch', () => ({ fetchAllBookings: mocks.fetchAllBookings }))
// page.tsx fusionne les documents de la base par fusionnerDocumentsDeLaBase(…, optionsFusionPourRole(role)) : les deux
// fonctions sont simulées, pour qu'un cas qui rend des documents ne bute pas sur un export absent de la simulation.
vi.mock('@/lib/document-sync', () => ({
  fetchDocumentsFromSupabase: mocks.fetchDocumentsFromSupabase,
  avoirsEmisHorsBase: mocks.avoirsEmisHorsBase,
  renvoyerAvoirsHorsBase: mocks.renvoyerAvoirsHorsBase,
  persistEmittedDocsToCache: vi.fn(),
  fusionnerDocumentsDeLaBase: vi.fn((_id: string, liste: unknown[]) => liste),
}))
vi.mock('@/lib/devis-utils', () => ({
  dedupeDocsByIdentity: mocks.dedupeDocsByIdentity,
  optionsFusionPourRole: vi.fn(() => undefined),
}))
// Identité et documents d'un compte invité : la page les demande au serveur, qui seul peut les lire.
vi.mock('@/lib/documents/societe-client', () => ({
  lireTitulaireSociete: mocks.lireTitulaireSociete,
  lireDocumentsSociete: mocks.lireDocumentsSociete,
  changerEtatDocumentSociete: vi.fn(),
}))
vi.mock('@/lib/seed-demo-localStorage', () => ({ seedDemoLocalStorage: mocks.seedDemoLocalStorage }))
vi.mock('@/lib/service-utils', () => ({ getPriceRangeLabel: vi.fn(), getPricingUnit: vi.fn(), getCleanDescription: vi.fn() }))
vi.mock('@/lib/messagerie-pro', () => ({ notificationOuvreMessagerie: vi.fn() }))

import DashboardPageWrapper from '@/app/(commun)/pro/dashboard/page'
import { laisserSortir, useSortieGardee } from '@/components/dashboard/final/commun/sortieGardee'
import { droitsSimules, messagerieSimulee, proprietesRecues, remettreDroitsSimules, remettreMessagerieSimulee } from '../helpers/tableau-de-bord-pro-simule'
import { canAccess, canWrite, getDefaultPermissionsForRole, type ProTeamRole } from '@/lib/permissions'
import { cleDesignPro, enregistrerDesignPro, oublierChoixDeLaPage, type DesignPro } from '@/lib/design-pro/preference'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import type TableauDeBordFinal from '@/components/dashboard/final/tableau-de-bord/TableauDeBordFinal'
import type { GroupeMenuNouveau } from '@/components/dashboard/nouveau/menu-nouveau'
import { SECTIONS_AGENTS_BTP } from '@/lib/btp/agents/agents'
import { estFicheEnTeteSeulement } from '@/lib/documents/identite-documents'
import type { Artisan } from '@/lib/types'

type ProprietesAccueilFinal = Parameters<typeof TableauDeBordFinal>[0]

const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', legal_form: 'SAS' }
const ECHEC_RESEAU = { code: '', message: 'TypeError: Failed to fetch', details: '', hint: '' }
const AUCUNE_LIGNE = { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: 'The result contains 0 rows', hint: null }
const ECRAN_ECHEC = 'Impossible de charger votre société'
/** Démonstration : compte super_admin en vue BTP. */
const DEMONSTRATION = { _admin_override: true, _original_role: 'super_admin' }
/** Salarié invité dans l'équipe d'une société (app_metadata posé à l'acceptation de l'invitation). */
const SALARIE_INVITE = { pro_team_role: 'CHEF_CHANTIER', company_id: 'compte-gerant' }
/** Invité avec le rôle Gérant, ou promu Gérant ensuite : rattaché lui aussi à la société d'un autre compte. */
const CO_GERANT_INVITE = { pro_team_role: 'GERANT', company_id: 'compte-gerant' }

/** Ce que /api/pro/titulaire rend à un compte invité : la société de son rattachement, et sa fiche. */
const TITULAIRE_SOCIETE = {
  ok: true as const,
  valeur: {
    societeId: 'compte-gerant',
    ficheId: 'fiche-gerant',
    fiche: { id: 'fiche-gerant', user_id: 'compte-gerant', company_name: 'Société du Gérant', legal_form: 'SAS' },
    roleEquipe: 'SECRETAIRE',
    lisibles: ['devis', 'factures'] as Array<'devis' | 'factures'>,
  },
}

/** Compte connecté : rôle et autres métadonnées posées par le serveur (app_metadata). */
const utilisateur = (role: string, metadonnees: Record<string, unknown> = {}) => ({
  id: 'compte-1',
  email: 'gerant@example.com',
  app_metadata: { role, ...metadonnees },
  user_metadata: { company_name: 'Société Exemple' },
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
})

let lieu: LocationSimulee
let pushState: ReturnType<typeof vi.spyOn>
let replaceState: ReturnType<typeof vi.spyOn>

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Monte le tableau de bord pour `compte` à l'adresse `?{adresse}` ; la section dont le chargeur contient
 * `sectionQuiPlante` plante au rendu. Sans filet, cette panne remonte jusqu'à la racine (React démonte tout l'arbre et
 * act() la relance) : elle est rendue dans `panneRemontee`. Toute autre erreur fait échouer le test.
 */
async function ouvrir(compte: ReturnType<typeof utilisateur>, options: { adresse?: string; sectionQuiPlante?: string } = {}) {
  mocks.etat.recherche = options.adresse ?? ''
  mocks.etat.sectionQuiPlante = options.sectionQuiPlante ?? null
  mocks.getSession.mockResolvedValue({ data: { session: { user: compte, access_token: 'jeton' } }, error: null })
  let rendu: ReturnType<typeof render> | undefined
  let panneRemontee: unknown
  try {
    await act(async () => {
      rendu = render(<DashboardPageWrapper />)
      await attendre(30)
    })
  } catch (erreur) {
    if (!options.sectionQuiPlante) throw erreur
    panneRemontee = erreur
  }
  const { container, rerender } = rendu as ReturnType<typeof render>
  return { container, rerender, panneRemontee }
}

/** Fixy vient d'agir : la page relit ses données ; rend les lectures qu'elle a demandées au serveur. */
async function relireApresFixy(lectures = vi.fn(async (_adresse: string) => Response.json({ data: [] }))) {
  vi.stubGlobal('fetch', lectures)
  try {
    await act(async () => { await (proprietesRecues(mocks.etat, 'AiChatBot')?.onDataRefresh as () => Promise<void>)() })
  } finally {
    vi.unstubAllGlobals()
  }
  return lectures
}

/** Composants dynamiques rendus dans la zone centrale (repères `data-dynamique` du module next/dynamic simulé). */
function sectionsAffichees(container: HTMLElement): string[] {
  const zone = container.querySelector('main')
  return zone ? [...zone.querySelectorAll('[data-dynamique]')].map((e) => e.getAttribute('data-dynamique') ?? '') : []
}

/**
 * Designs du tableau de bord, choisis dans Mon profil et rangés dans le stockage du navigateur pour le compte connecté
 * (ici compte-1, l'utilisateur de tous les cas). Sans choix : le final pour une société BTP (27/12/2026), le nouveau pour
 * un artisan. Les écrans d'avant d'une société vivent encore en Rétro : ses droits sont joués dans les deux designs.
 */
const DESIGNS_SOCIETE: DesignPro[] = ['final', 'retro']
const DESIGNS_ARTISAN: DesignPro[] = ['nouveau', 'retro']
const choisirDesign = (design: DesignPro) => {
  for (const espace of ['societe', 'artisan'] as const) localStorage.setItem(cleDesignPro('compte-1', espace), design)
}

/** Identifiants des entrées du menu du nouveau design, tous groupes confondus, dans l'ordre du menu. */
function entreesDuMenuNouveau(): string[] {
  const groupes = (proprietesRecues(mocks.etat, 'MenuNouveau')?.groupes ?? []) as GroupeMenuNouveau[]
  return groupes.flatMap((groupe) => groupe.entrees.map((entree) => entree.id))
}

/**
 * Ce que la coquille du design choisi reçoit pour le compte. Rétro : les propriétés du menu V5. Nouveau : l'en-tête
 * reçoit salarieDeTerrain (il retire Modules du menu du compte) et le menu reçoit ses entrées déjà filtrées.
 */
function coquilleRecue(design: DesignPro): { navigateTo: unknown; salarieDeTerrain: unknown; espaceSalarie: unknown } {
  if (design === 'retro') {
    const barre = proprietesRecues(mocks.etat, 'V5Sidebar')
    return { navigateTo: barre?.navigateTo, salarieDeTerrain: barre?.salarieDeTerrain, espaceSalarie: barre?.espaceSalarie }
  }
  return {
    navigateTo: proprietesRecues(mocks.etat, 'MenuNouveau')?.navigateTo,
    salarieDeTerrain: proprietesRecues(mocks.etat, 'EnTeteNouveau')?.salarieDeTerrain,
    espaceSalarie: entreesDuMenuNouveau().includes('espace_salarie'),
  }
}

/**
 * Déconnexion offerte par le design choisi : directe dans le menu Rétro ; dans le nouveau design, le menu ouvre une
 * fenêtre de confirmation dont le bouton « Se déconnecter » appelle la déconnexion de la page.
 */
function deconnexionDuDesign(design: DesignPro): () => Promise<void> {
  if (design === 'retro') return proprietesRecues(mocks.etat, 'V5Sidebar')?.handleLogout as () => Promise<void>
  act(() => { (proprietesRecues(mocks.etat, 'MenuNouveau')?.demanderDeconnexion as () => void)() })
  return proprietesRecues(mocks.etat, 'FenetreDeconnexion')?.confirmer as () => Promise<void>
}

beforeEach(() => {
  vi.clearAllMocks()
  remettreDroitsSimules()
  remettreMessagerieSimulee()
  // clearAllMocks n'efface que les appels, pas les implémentations : les deux simulations du client de la société
  // sont reposées à chaque cas, sinon un mockResolvedValue d'un cas précédent fuirait sur le suivant.
  mocks.lireTitulaireSociete.mockResolvedValue(TITULAIRE_SOCIETE)
  mocks.lireDocumentsSociete.mockResolvedValue({ ok: true, valeur: [] })
  mocks.dedupeDocsByIdentity.mockImplementation((prealables: unknown[], ajoutes: unknown[] = []) => [...prealables, ...ajoutes])
  mocks.fetchDocumentsFromSupabase.mockResolvedValue([])
  mocks.avoirsEmisHorsBase.mockReturnValue([])
  localStorage.clear()
  oublierChoixDeLaPage()
  mocks.rappels.length = 0
  mocks.etat.fiche = { data: FICHE, error: null }
  mocks.etat.proprietes.clear()
  mocks.useModuleCategories.mockReturnValue({ categories: [], setCategories: () => {} })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  pushState = vi.spyOn(window.history, 'pushState')
  replaceState = vi.spyOn(window.history, 'replaceState')
  lieu = simulerLocation('/fr/pro/dashboard/')
})

afterEach(() => {
  vi.restoreAllMocks()
  lieu.restaurer()
})

describe('tableau de bord BTP — fiche société au chargement', () => {
  it('lecture en échec : écran « impossible de charger » avec Réessayer, aucune société de secours ouverte', async () => {
    mocks.etat.fiche = { data: null, error: ECHEC_RESEAU }
    const { container } = await ouvrir(utilisateur('pro_societe'))

    expect(await screen.findByText(ECRAN_ECHEC)).toBeInTheDocument()
    // Rien n'est ouvert ni préchargé sous l'identifiant de connexion, aucune donnée de démonstration posée.
    expect(container.querySelector('#artisan-dashboard-v5')).toBeNull()
    expect(mocks.prefetchBTPTables).not.toHaveBeenCalled()
    expect(mocks.seedDemoLocalStorage).not.toHaveBeenCalled()
    expect(mocks.fetchDocumentsFromSupabase).not.toHaveBeenCalled()
    expect(mocks.push).not.toHaveBeenCalled()

    // Si la panne dure, l'écran donne l'adresse de contact du site.
    expect(screen.getByRole('alert').textContent).toContain('contact@vitfix.io')

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(lieu.rechargements).toBe(1)
  })

  it('démonstration (super_admin en vue BTP), lecture en échec : son tableau de bord de démonstration, comme avant', async () => {
    mocks.etat.fiche = { data: null, error: ECHEC_RESEAU }
    const { container } = await ouvrir(utilisateur('pro_societe', DEMONSTRATION))

    await waitFor(() => expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull())
    expect(screen.queryByText(ECRAN_ECHEC)).toBeNull()
    expect(mocks.prefetchBTPTables).toHaveBeenCalledWith(expect.any(Array), 'compte-1')
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it.each([
    ['compte de la société', {}],
    // Son propre identifiant en company_id (écrit dans le compte du gérant par une version antérieure du serveur) :
    // c'est toujours le compte de la société elle-même.
    ['compte de la société portant son propre identifiant de société', { pro_team_role: 'GERANT', company_id: 'compte-1' }],
  ])('fiche absente, %s : le tableau de bord s’ouvre comme avant, et un message durable le signale', async (_cas, metadonnees) => {
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    const { container } = await ouvrir(utilisateur('pro_societe', metadonnees))

    await waitFor(() => expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull())
    // Même ouverture qu'avant : identifiant de connexion, documents du navigateur relus, données BTP préchargées.
    expect(mocks.prefetchBTPTables).toHaveBeenCalledWith(expect.any(Array), 'compte-1')
    expect(screen.queryByText(ECRAN_ECHEC)).toBeNull()
    expect(mocks.toastError).toHaveBeenCalledTimes(1)
    const [message, options] = mocks.toastError.mock.calls[0]
    expect(message).toContain('Fiche société introuvable')
    expect(message).toContain('contact@vitfix.io')
    expect(options).toMatchObject({ duration: Infinity })
  })

  it('démonstration (super_admin en vue BTP) sans fiche : tableau de bord ouvert comme avant, sans message', async () => {
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    const { container } = await ouvrir(utilisateur('pro_societe', DEMONSTRATION))

    await waitFor(() => expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull())
    expect(mocks.prefetchBTPTables).toHaveBeenCalledWith(expect.any(Array), 'compte-1')
    expect(mocks.toastError).not.toHaveBeenCalled()
    // Son identité reste celle de secours : il ne demande pas de société au serveur.
    expect(mocks.lireTitulaireSociete).not.toHaveBeenCalled()
  })

  // ── Compte invité dans l'équipe d'une société (25/11/2026) ───────────────────────────────────────────────
  // Avant, il tombait dans le repli : identité bâtie sur son propre compte (nom tiré de son e-mail, « SARL », ni
  // SIRET ni logo) et documents cherchés sous SON identifiant, donc des listes vides sans un mot.

  it.each([
    ['salarié invité dans une équipe', SALARIE_INVITE],
    // Même chemin avec le rôle Gérant : c'est le rattachement à la société d'un autre compte qui compte.
    ['co-gérant invité dans une équipe', CO_GERANT_INVITE],
  ])('%s : le tableau de bord s’ouvre sur l’identité de SA société', async (_cas, metadonnees) => {
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    const { container } = await ouvrir(utilisateur('pro_societe', metadonnees))

    await waitFor(() => expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull())
    expect(mocks.lireTitulaireSociete).toHaveBeenCalledTimes(1)
    // Les données BTP sont préchargées sous la SOCIÉTÉ, pas sous son propre compte.
    expect(mocks.prefetchBTPTables).toHaveBeenCalledWith(expect.any(Array), 'compte-gerant')
    expect(mocks.lireDocumentsSociete).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(ECRAN_ECHEC)).toBeNull()
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('compte invité : « Mon profil » part de la fiche de la société, sans l’adresse de connexion du salarié', async () => {
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    const { useSettings } = await import('@/hooks/dashboard')
    const { initSettingsForm } = (useSettings as unknown as () => { initSettingsForm: ReturnType<typeof vi.fn> })()
    const { container } = await ouvrir(utilisateur('pro_societe', CO_GERANT_INVITE))

    await waitFor(() => expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull())
    // Sans cet appel, le formulaire restait vide et sans référence : son premier enregistrement aurait effacé nom,
    // coordonnées et mentions légales de la fiche de la société.
    expect(initSettingsForm).toHaveBeenCalledWith(TITULAIRE_SOCIETE.valeur.fiche, '')
  })

  it('compte invité : « Validation automatique » part de la fiche de la société', async () => {
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    mocks.lireTitulaireSociete.mockResolvedValue({
      ...TITULAIRE_SOCIETE,
      valeur: { ...TITULAIRE_SOCIETE.valeur, fiche: { ...TITULAIRE_SOCIETE.valeur.fiche, auto_accept: true } },
    })
    const { useAvailability } = await import('@/hooks/dashboard')
    const { setAutoAccept } = (useAvailability as unknown as () => { setAutoAccept: ReturnType<typeof vi.fn> })()
    const { container } = await ouvrir(utilisateur('pro_societe', CO_GERANT_INVITE))

    await waitFor(() => expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull())
    expect(setAutoAccept).toHaveBeenCalledWith(true)
  })

  it('compte invité, société non résolue : l’écran le dit au lieu d’ouvrir des listes vides', async () => {
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    mocks.lireTitulaireSociete.mockResolvedValue({
      ok: false,
      code: 'societe_non_resolue',
      message: 'refus du serveur',
    })
    const { container } = await ouvrir(utilisateur('pro_societe', SALARIE_INVITE))

    await waitFor(() => expect(screen.queryByText(ECRAN_ECHEC)).not.toBeNull())
    expect(container.querySelector('#artisan-dashboard-v5')).toBeNull()
    // Le message du code de refus est affiché dans la langue de l'écran, pas celui d'une connexion interrompue.
    // (C'est bien le texte local de `messageRefusDocuments`, pas la phrase rendue par le serveur.)
    expect(screen.getByText(/n.est rattaché à aucune société active/)).toBeTruthy()
    // Rien n'est lu ni préchargé sous un autre identifiant.
    expect(mocks.prefetchBTPTables).not.toHaveBeenCalled()
    expect(mocks.lireDocumentsSociete).not.toHaveBeenCalled()
  })

  // CE QUE CE BANC NE PEUT PAS PROUVER : que les lignes rendues par le serveur arrivent dans la liste AFFICHÉE.
  // La fusion a lieu dans l'updater de `setSavedDocuments`, et les sections sont simulées ici par `next/dynamic` :
  // elles ne lisent pas cet état, React n'a donc aucune raison de traiter la mise à jour, et l'updater n'est jamais
  // exécuté (deux cycles `act` de 100 ms n'y changent rien). Les trois `setSavedDocuments(prev => …)` de la page
  // sont dans le même cas, et aucun cas de ce banc ne les observe. À couvrir par un banc des sections, pas ici.
  // L'ÉCHEC de cette lecture, lui, est observable : le toast part directement du `.then`.

  it('compte invité : une lecture des documents en échec se voit, sans fermer l’application', async () => {
    // Une liste vide et muette était le défaut d'origine : un refus doit se dire. Mais il ne doit pas fermer
    // l'application — l'identité de la société, elle, a bien été lue.
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    mocks.lireDocumentsSociete.mockResolvedValue({
      ok: false,
      code: 'lecture_impossible',
      message: 'refus du serveur',
    })
    const { container } = await ouvrir(utilisateur('pro_societe', SALARIE_INVITE))

    await waitFor(() => expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull())
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1))
    expect(mocks.toastError.mock.calls[0][0]).toMatch(/momentanément illisibles/)
    expect(screen.queryByText(ECRAN_ECHEC)).toBeNull()
  })

  it('compte invité sans droit sur les documents : son application s’ouvre, sans aller les chercher', async () => {
    // Un ouvrier pointe ses heures tous les jours : lui refuser l'identité fermerait toute l'application.
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    mocks.lireTitulaireSociete.mockResolvedValue({
      ok: true,
      valeur: { ...TITULAIRE_SOCIETE.valeur, roleEquipe: 'OUVRIER', lisibles: [] },
    })
    const { container } = await ouvrir(utilisateur('pro_societe', { pro_team_role: 'OUVRIER', company_id: 'compte-gerant' }))

    await waitFor(() => expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull())
    expect(mocks.prefetchBTPTables).toHaveBeenCalledWith(expect.any(Array), 'compte-gerant')
    expect(mocks.lireDocumentsSociete).not.toHaveBeenCalled()
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('fiche lue : ni écran d’erreur ni message', async () => {
    const { container } = await ouvrir(utilisateur('pro_societe'))

    await waitFor(() => expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull())
    expect(mocks.toastError).not.toHaveBeenCalled()
    expect(screen.queryByText(ECRAN_ECHEC)).toBeNull()
    expect(mocks.prefetchBTPTables).toHaveBeenCalledWith(expect.any(Array), 'compte-1')
  })

  // Relecture du 26/11/2026 : la page dit au hook si le compte est une société BTP. Seule une société écarte du
  // compteur et des notifications les messages du côté prestataire envoyés par ses autres comptes (co-gérant, secrétaire).
  it('notifications : une société BTP est signalée au hook ; un artisan non (règle n° 1)', async () => {
    const { rappelsNotifications } = await import('../helpers/tableau-de-bord-pro-simule')
    const { container } = await ouvrir(utilisateur('pro_societe'))
    await waitFor(() => expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull())
    await waitFor(() => expect(rappelsNotifications.derniers).toMatchObject({ estSociete: true }))
    cleanup()

    await ouvrir(utilisateur('artisan'), { adresse: 'p=facture' })
    await waitFor(() => expect(rappelsNotifications.derniers).toMatchObject({ estSociete: false }))
  })

  it('artisan : fiche illisible → renvoi vers la connexion, comme avant (aucun écran BTP)', async () => {
    mocks.etat.fiche = { data: null, error: ECHEC_RESEAU }
    await ouvrir(utilisateur('artisan'))

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/fr/auth/login'))
    expect(screen.queryByText(ECRAN_ECHEC)).toBeNull()
    expect(mocks.toastError).not.toHaveBeenCalled()
  })
})

describe('tableau de bord BTP — adresse de section que la société ne peut pas ouvrir', () => {
  it.each([
    ['identifiant inconnu', 'facture'],
    ['écran de la conciergerie', 'proprietes'],
    ['écran du gestionnaire', 'missions'],
    ['chantiers de l’artisan', 'chantiers_v22'],
  ])('%s (?p=%s) : retour à l’accueil, adresse remplacée sans entrée d’historique', async (_cas, section) => {
    const { container } = await ouvrir(utilisateur('pro_societe'), { adresse: `p=${section}` })

    await waitFor(() => expect(sectionsAffichees(container)).toEqual([expect.stringContaining('TableauDeBordFinal')]))
    expect(replaceState).toHaveBeenCalledWith(expect.anything(), '', '/fr/pro/dashboard')
    expect(pushState).not.toHaveBeenCalled()
  })

  it('section BTP connue (?p=chantiers) : affichée telle quelle, adresse inchangée', async () => {
    const { container } = await ouvrir(utilisateur('pro_societe'), { adresse: 'p=chantiers' })

    expect(sectionsAffichees(container)).toEqual([expect.stringContaining('ChantiersFinal')])
    expect(replaceState).not.toHaveBeenCalled()
    expect(pushState).not.toHaveBeenCalled()
  })

  it.each(DESIGNS_SOCIETE)('design %s, lien interne vers une section inconnue : l’accueil s’affiche, l’entrée ajoutée mène à l’accueil', async (design) => {
    choisirDesign(design)
    const { container } = await ouvrir(utilisateur('pro_societe'))
    const navigateTo = coquilleRecue(design).navigateTo as (page: string) => void
    expect(navigateTo).toBeTypeOf('function')

    act(() => { navigateTo('tarifs') })

    await waitFor(() => expect(replaceState).toHaveBeenCalledWith(expect.anything(), '', '/fr/pro/dashboard'))
    expect(pushState).toHaveBeenCalledTimes(1)
    expect(pushState).toHaveBeenCalledWith(expect.anything(), '', '/fr/pro/dashboard?p=tarifs')
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining(design === 'final' ? 'TableauDeBordFinal' : 'HomeSection')])
  })

  it('artisan : adresse de section inconnue, ni redirection ni remplacement d’adresse (comme avant)', async () => {
    const { container } = await ouvrir(utilisateur('artisan'), { adresse: 'p=facture' })

    expect(sectionsAffichees(container)).toEqual([])
    expect(replaceState).not.toHaveBeenCalled()
    expect(pushState).not.toHaveBeenCalled()
  })
})

/** Écran, son composant dans le design final et en Rétro, titre de sa panne. */
const ECRANS_BTP: Array<[string, string, string, string]> = [
  ['equipes', 'EquipesFinal', 'EquipesBTPV2', 'Erreur dans les équipes'],
  ['chantiers', 'ChantiersFinal', 'ChantiersBTPV2', 'Erreur dans les chantiers'],
  ['gantt', 'GanttFinal', 'GanttSection', 'Erreur dans le planning Gantt'],
  ['situations', 'SituationsFinal', 'SituationsTravaux', 'Erreur dans les situations de travaux'],
  ['garanties', 'RetenuesFinal', 'RetenuesGarantieSection', 'Erreur dans les retenues de garantie'],
  ['pointage', 'PointageFinal', 'PointageGeoSection', 'Erreur dans le pointage'],
  ['sous_traitance', 'SubempreitadasFinal', 'SousTraitanceDC4Section', 'Erreur dans la sous-traitance'],
  ['rentabilite', 'RentabilidadeFinal', 'RentabiliteChantierSection', 'Erreur dans la rentabilité'],
  ['compta_btp', 'ContabilidadeIaFinal', 'ComptaBTPSection', 'Erreur dans la comptabilité IA'],
  ['sous_traitance_offres', 'RecrutarFinal', 'SousTraitanceOffresSection', 'Erreur dans le recrutement de sous-traitants'],
  ['dpgf', 'ConcursosFinal', 'DPGFSection', 'Erreur dans les appels d’offres'],
  // Écrans partagés avec l'artisan (et Canal Pro, ouvert à la société par son adresse, sans écran final).
  ['messages', 'MensagensFinal', 'MessagerieArtisan', 'Erreur dans la messagerie'],
  ['wallet', 'ConformidadeFinal', 'WalletConformiteSection', 'Erreur dans la conformité'],
  ['portfolio', 'ReferencesFinal', 'CarnetDeVisiteSection', 'Erreur dans les références'],
  ['photos_chantier', 'PhotosFinal', 'PhotosChantierSection', 'Erreur dans les photos de chantier'],
  ['help', 'AjudaFinal', 'AideSection', 'Erreur dans l’aide'],
  ['canal', 'CanalProSection', 'CanalProSection', 'Erreur dans le Canal Pro'],
]

// Décision du 25/11/2026 : un salarié de terrain n'ouvre que la météo, ses chantiers et le pointage (plus son profil et
// l'aide). Les sections hors matrice des droits (Modules, Portail client…) lui restent fermées, même par l'adresse ;
// elles restent ouvertes aux postes de bureau (la secrétaire), comme avant.
/** Salarié de la société avec les droits par défaut de son rôle (matrice lib/permissions). */
const droitsDe = (role: ProTeamRole) => {
  const droits = getDefaultPermissionsForRole(role)
  Object.assign(droitsSimules, {
    permissions: droits, isGerant: false, proTeamRole: role,
    canAccess: (id: string) => canAccess(droits, id), canWrite: (id: string) => canWrite(droits, id),
  })
  return utilisateur('pro_societe', { pro_team_role: role, company_id: 'compte-gerant' })
}

/** Droits que reçoit un écran du design final : ils décident à la place des propriétés de l'écran d'avant. */
const droitsRecus = (ecran: string) => (proprietesRecues(mocks.etat, ecran) as unknown as Pick<ProprietesAccueilFinal, 'droits'>).droits
const chantiersModifiables = (design: DesignPro) => (design === 'final'
  ? droitsRecus('ChantiersFinal').modifie('chantiers')
  : proprietesRecues(mocks.etat, 'ChantiersBTPV2')?.lectureSeule === false)
const gestesDeLaMeteo = (design: DesignPro) => {
  if (design === 'final') return { importDevis: droitsRecus('MeteoFinal').ouvre('devis'), gestionChantiers: droitsRecus('MeteoFinal').modifie('chantiers') }
  const recues = proprietesRecues(mocks.etat, 'MeteoChantierSection')
  return { importDevis: recues?.importDevis, gestionChantiers: recues?.gestionChantiers }
}

describe('tableau de bord BTP — ce qu’un salarié ouvre par l’adresse', () => {
  const remplaceePar = (section: string) =>
    expect(replaceState).toHaveBeenCalledWith(expect.anything(), '', expect.stringContaining(`p=${section}`))

  it.each(['modules', 'portail_client', 'devis', 'home'])('salarié de terrain, ?p=%s : renvoyé sur le pointage', async (section) => {
    await ouvrir(droitsDe('CHEF_CHANTIER'), { adresse: `p=${section}` })
    await waitFor(() => remplaceePar('pointage'))
  })

  it.each([
    ['final', 'pointage', 'PointageFinal'], ['retro', 'pointage', 'PointageGeoSection'],
    ['final', 'chantiers', 'ChantiersFinal'], ['retro', 'chantiers', 'ChantiersBTPV2'],
    ['final', 'meteo', 'MeteoFinal'], ['retro', 'meteo', 'MeteoChantierSection'],
    ['final', 'settings', 'PerfilFinal'], ['retro', 'settings', 'SettingsSection'],
    ['final', 'help', 'AjudaFinal'], ['retro', 'help', 'AideSection'],
  ] as const)('design %s, salarié de terrain, ?p=%s : %s affiché, adresse inchangée', async (design, section, ecran) => {
    choisirDesign(design)
    const { container } = await ouvrir(droitsDe('OUVRIER'), { adresse: `p=${section}` })
    await attendre(30)
    expect(replaceState).not.toHaveBeenCalled()
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining(ecran)])
  })

  // Les dérogations du gérant arrivent après les droits par défaut : un module qu'il a rouvert à cet employé ne doit
  // pas le renvoyer sur le pointage pendant qu'on les lit.
  it('salarié de terrain, dérogations en cours de lecture : aucun renvoi avant leur réponse', async () => {
    droitsDe('CHEF_CHANTIER')
    droitsSimules.loading = true
    await ouvrir(utilisateur('pro_societe', { pro_team_role: 'CHEF_CHANTIER', company_id: 'compte-gerant' }), { adresse: 'p=dictionnaire_materiaux' })
    await attendre(30)
    expect(replaceState).not.toHaveBeenCalled()
  })

  it.each(DESIGNS_SOCIETE)('design %s, salarié de terrain : menu réduit, chantiers en consultation, météo sans import ni invitation à créer, sans Fixy', async (design) => {
    choisirDesign(design)
    const { container } = await ouvrir(droitsDe('CONDUCTEUR_TRAVAUX'), { adresse: 'p=chantiers' })
    expect(chantiersModifiables(design)).toBe(false)
    expect(coquilleRecue(design)).toMatchObject({ salarieDeTerrain: true })
    expect(container.querySelector('[data-dynamique*="AiChatBot"]')).toBeNull()
    cleanup()
    await ouvrir(droitsDe('CONDUCTEUR_TRAVAUX'), { adresse: 'p=meteo' })
    expect(gestesDeLaMeteo(design)).toEqual({ importDevis: false, gestionChantiers: false })
  })

  // « Mon espace salarié » (04/12/2026) : ouvert à tout sous-compte, même rechargé par son adresse ; fermé au gérant.
  it.each([
    ['OUVRIER', 'final', 'MinhaAreaFinal'], ['OUVRIER', 'retro', 'EspaceSalarieSection'],
    ['SECRETAIRE', 'final', 'MinhaAreaFinal'], ['SECRETAIRE', 'retro', 'EspaceSalarieSection'],
  ] as const)('%s, design %s, ?p=espace_salarie : %s affiché, adresse inchangée', async (role, design, ecran) => {
    choisirDesign(design)
    const { container } = await ouvrir(droitsDe(role), { adresse: 'p=espace_salarie' })
    await attendre(30)
    expect(replaceState).not.toHaveBeenCalled()
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining(ecran)])
    expect(coquilleRecue(design)).toMatchObject({ espaceSalarie: true })
  })

  it('design final, ?p=espace_salarie : le même écran refait, sa rubrique, et la pastille du menu qu’il tient à jour', async () => {
    choisirDesign('final')
    droitsDe('OUVRIER')
    const salarie = utilisateur('pro_societe', { pro_team_role: 'OUVRIER', company_id: 'compte-gerant' })
    const { container } = await ouvrir(salarie, { adresse: 'p=espace_salarie' })
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining('MinhaAreaFinal')])
    expect(container.querySelector('.dn-crumb')).toBeNull()
    const recues = proprietesRecues(mocks.etat, 'MinhaAreaFinal')
    expect(recues).toMatchObject({ rubrique: 'Compte', artisan: expect.objectContaining({ id: 'fiche-1' }) })
    act(() => { (recues?.onNouveauxChange as (n: number) => void)(3) })
    const groupes = proprietesRecues(mocks.etat, 'MenuNouveau')?.groupes as GroupeMenuNouveau[]
    expect(groupes.flatMap(({ entrees }) => entrees).find(({ id }) => id === 'espace_salarie')).toMatchObject({ badge: 3, badgeDocuments: true })
  })

  it('rôle pas encore lu (premier rendu de usePermissions), ?p=espace_salarie : aucun renvoi', async () => {
    // Comme le vrai hook au premier rendu : rôle vide, que isGerant compte comme gérant.
    Object.assign(droitsSimules, { isGerant: true, proTeamRole: null, loading: false })
    await ouvrir(utilisateur('pro_societe', { pro_team_role: 'OUVRIER', company_id: 'compte-gerant' }), { adresse: 'p=espace_salarie' })
    await attendre(30)
    expect(replaceState).not.toHaveBeenCalled()
  })

  it.each(DESIGNS_SOCIETE)('design %s, compte de la société, ?p=espace_salarie : retour à l’accueil, sans entrée de menu', async (design) => {
    choisirDesign(design)
    Object.assign(droitsSimules, { isGerant: true, proTeamRole: 'GERANT' })
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=espace_salarie' })
    await waitFor(() => expect(replaceState).toHaveBeenCalledWith(expect.anything(), '', '/fr/pro/dashboard'))
    expect(coquilleRecue(design)).toMatchObject({ espaceSalarie: false })
  })

  it.each(DESIGNS_SOCIETE)('design %s, secrétaire, ?p=modules : ouvert comme avant, menu complet, Fixy présent', async (design) => {
    choisirDesign(design)
    const { container } = await ouvrir(droitsDe('SECRETAIRE'), { adresse: 'p=modules' })
    await attendre(30)
    expect(replaceState).not.toHaveBeenCalled()
    expect(coquilleRecue(design)).toMatchObject({ salarieDeTerrain: false })
    expect(container.querySelector('[data-dynamique*="AiChatBot"]')).not.toBeNull()
  })

  it('Fixy d’une société : avatar du BTP Pro (30/11/2026) ; l’artisan garde le sien (règle n° 1)', async () => {
    await ouvrir(utilisateur('pro_societe'))
    await waitFor(() => expect(proprietesRecues(mocks.etat, 'AiChatBot')).toMatchObject({ avatarFixy: '/images/agents-btp/fixy-v2.webp' }))
    cleanup()
    mocks.etat.proprietes.clear()

    await ouvrir(utilisateur('artisan'), { adresse: 'p=facture' })
    await waitFor(() => expect(proprietesRecues(mocks.etat, 'AiChatBot')).toBeDefined())
    expect(proprietesRecues(mocks.etat, 'AiChatBot')?.avatarFixy).toBeUndefined()
  })


  it('Fixy vient de changer la fiche : « Mon profil » repart d’elle ; fiche illisible, il reste tel quel', async () => {
    const { useSettings } = await import('@/hooks/dashboard')
    const reglages = (useSettings as unknown as () => Record<string, Mock>)()
    await ouvrir(utilisateur('artisan'), { adresse: 'p=facture' })
    await waitFor(() => expect(proprietesRecues(mocks.etat, 'AiChatBot')).toBeDefined())
    reglages.initSettingsForm.mockClear()
    for (const data of [{ id: 'fiche-relue', bio: 'Présentation écrite par Fixy' }, null]) {
      mocks.etat.fiche = { data, error: data ? null : { message: 'panne' } }
      await relireApresFixy()
    }
    expect(reglages.initSettingsForm).toHaveBeenCalledExactlyOnceWith({ id: 'fiche-relue', bio: 'Présentation écrite par Fixy' }, '')
  })

  // Relevé du 23/12/2026 : « Mon profil » montrait le nouveau nom, les devis et les factures partaient avec l'ancien.
  it.each([
    ['artisan', 'DevisSection'],
    ['pro_societe', 'DevisFinal'],
  ])('%s, nom changé par Fixy : l’en-tête et les devis (%s) le prennent, le reste de la fiche de la page ne bouge pas', async (role, devis) => {
    await ouvrir(utilisateur(role), { adresse: 'p=devis' })
    await waitFor(() => expect(proprietesRecues(mocks.etat, devis)?.artisan).toEqual(FICHE))
    // Autre champ changé : même objet, que des écrans surveillent pour recharger leurs données.
    const avant = proprietesRecues(mocks.etat, devis)?.artisan
    mocks.etat.fiche = { data: { ...FICHE, bio: 'Présentation dictée à Fixy' }, error: null }
    await relireApresFixy()
    expect(proprietesRecues(mocks.etat, devis)?.artisan).toBe(avant)

    mocks.etat.fiche = { data: { ...FICHE, company_name: 'Nom dicté à Fixy', legal_form: null }, error: null }
    await relireApresFixy()
    for (const ecran of ['EnTeteNouveau', devis]) {
      expect(proprietesRecues(mocks.etat, ecran)?.artisan).toEqual({ ...FICHE, company_name: 'Nom dicté à Fixy' })
    }
  })

  // Une action, puis une confirmation dans la foulée : la page se relit deux fois.
  it('deux relectures de suite : la première, finie en dernier, ne remplace pas la seconde', async () => {
    await ouvrir(utilisateur('artisan'), { adresse: 'p=devis' })
    await waitFor(() => expect(proprietesRecues(mocks.etat, 'AiChatBot')).toBeDefined())
    const relire = proprietesRecues(mocks.etat, 'AiChatBot')?.onDataRefresh as () => Promise<void>
    const fiche = (company_name: string) => ({ data: { ...FICHE, company_name }, error: null })
    let finirLaPremiere = (_reponse: Response) => {}
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ data: [] }))
      .mockImplementationOnce(() => new Promise((suite) => { finirLaPremiere = suite })))
    try {
      await act(async () => {
        mocks.etat.fiche = fiche('Lu en premier')
        const premiere = relire()
        await attendre(5)
        mocks.etat.fiche = fiche('Lu en second')
        await relire()
        finirLaPremiere(Response.json({ data: [] }))
        await premiere
      })
    } finally {
      vi.unstubAllGlobals()
    }
    expect(proprietesRecues(mocks.etat, 'DevisSection')?.artisan).toMatchObject({ company_name: 'Lu en second' })
  })

  it.each(DESIGNS_SOCIETE)('design %s, compte de la société : chantiers modifiables, météo complète', async (design) => {
    choisirDesign(design)
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=chantiers' })
    expect(chantiersModifiables(design)).toBe(true)
    expect(coquilleRecue(design)).toMatchObject({ salarieDeTerrain: false })
    cleanup()
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=meteo' })
    expect(gestesDeLaMeteo(design)).toEqual({ importDevis: true, gestionChantiers: true })
  })
})

describe('tableau de bord BTP — une panne d’écran reste dans son écran', () => {
  const PANNES = ECRANS_BTP.flatMap(([section, final, retro, titre]) => [['final', section, final, titre], ['retro', section, retro, titre]] as const)
  it.each(PANNES)('design %s, %s : panne de %s → « %s », menu et en-tête toujours affichés', async (design, section, composant, titre) => {
    choisirDesign(design)
    const { container, panneRemontee } = await ouvrir(utilisateur('pro_societe'), { adresse: `p=${section}`, sectionQuiPlante: composant })

    expect(panneRemontee).toBeUndefined()
    await waitFor(() => expect(screen.getByText(titre)).toBeInTheDocument())
    expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull()
    for (const morceau of design === 'retro' ? ['V5Sidebar', 'V5Header'] : ['MenuNouveau', 'EnTeteNouveau']) {
      expect(container.querySelector(`[data-dynamique*="${morceau}"]`), morceau).not.toBeNull()
    }
  })

  // Le design se choisit dans Mon profil : son écran en panne ne doit retenir la société dans aucun des deux.
  it.each([
    ['final', 'PerfilFinal', 'retro', 'SettingsSection'],
    ['retro', 'SettingsSection', 'final', 'PerfilFinal'],
  ] as const)('design %s, Mon profil en panne : la carte « Design » reste, et l’autre design s’ouvre aussitôt', async (design, enPanne, autre, ecran) => {
    choisirDesign(design)
    const { container } = await ouvrir(utilisateur('pro_societe'), { adresse: 'p=settings', sectionQuiPlante: enPanne })
    expect(screen.getByText('Erreur dans les paramètres')).toBeInTheDocument()
    expect(proprietesRecues(mocks.etat, 'CarteDesign')).toEqual({ isPt: false, espace: 'societe' })
    act(() => { enregistrerDesignPro(autre, 'societe') })
    expect(screen.queryByText('Erreur dans les paramètres')).toBeNull()
    expect(container.querySelector(`[data-dynamique*="${ecran}"]`)).not.toBeNull()
  })

  it('artisan, Mon profil en panne : le message seul, comme avant', async () => {
    const { container } = await ouvrir(utilisateur('artisan'), { adresse: 'p=settings', sectionQuiPlante: 'SettingsSection' })
    expect(screen.getByText('Erreur dans les paramètres')).toBeInTheDocument()
    expect(container.querySelector('[data-dynamique*="CarteDesign"]')).toBeNull()
  })

  it('artisan, Mon profil : changer de design garde l’écran ouvert, et la saisie avec lui', async () => {
    const { container } = await ouvrir(utilisateur('artisan'), { adresse: 'p=settings' })
    const ecran = container.querySelector('[data-dynamique*="SettingsSection"]')
    expect(ecran).not.toBeNull()
    act(() => { enregistrerDesignPro('retro', 'artisan') })
    expect(container.querySelector('#artisan-dashboard-v5')?.className).toBe('v5-app')
    expect(container.querySelector('[data-dynamique*="SettingsSection"]')).toBe(ecran)
  })

  // Fixy est rendu hors de la zone centrale : un filet y poserait son cadre d'erreur dans la rangée du tableau de bord,
  // à côté de la zone centrale qu'il rétrécirait. Comment afficher une panne de Fixy reste à choisir ; d'ici là, rien
  // n'est ajouté autour de lui.
  it('assistant Fixy en panne : aucun filet ajouté hors de la zone centrale, la panne remonte comme avant', async () => {
    const { container, panneRemontee } = await ouvrir(utilisateur('pro_societe'), { sectionQuiPlante: 'AiChatBot' })

    expect((panneRemontee as Error | undefined)?.message).toBe('panne simulée de la section')
    expect(screen.queryByText('Erreur dans l’assistant Fixy')).toBeNull()
    expect(container.querySelector('#artisan-dashboard-v5')).toBeNull()
  })

  it.each([
    ['aide', 'help', 'AideSection', 'Erreur dans l’aide'],
    ['écran propre au BTP ouvert par son adresse', 'chantiers', 'ChantiersBTPV2', 'Erreur dans les chantiers'],
  ])('artisan, %s en panne : aucun filet ajouté, la panne remonte comme avant', async (_cas, section, composant, titre) => {
    const { container, panneRemontee } = await ouvrir(utilisateur('artisan'), { adresse: `p=${section}`, sectionQuiPlante: composant })

    expect((panneRemontee as Error | undefined)?.message).toBe('panne simulée de la section')
    expect(screen.queryByText(titre)).toBeNull()
    expect(container.querySelector('#artisan-dashboard-v5')).toBeNull()
  })
})

// Avoirs restés dans le navigateur (09/12/2026) : chaque avoir BTP était refusé par la base faute de lien vers sa
// facture. Une société BTP les relève dans SON cache AVANT la fusion avec la base (qui réécrit ce cache), puis les
// renvoie sous sa fiche ; l'artisan n'émet pas d'avoirs de ce type : rien n'est relevé ni renvoyé (règle n° 1).
describe('tableau de bord — avoirs restés dans le navigateur', () => {
  const DOCUMENTS_BASE = [{ id: 'f1', docNumber: 'FACT-2026-101', docType: 'facture', status: 'pending' }]
  const AVOIR = { id: 'a1', docType: 'facture', factureSubType: 'avoir', docNumber: 'AV-2026-101', status: 'envoye' }

  it('société BTP : relevés avant la fusion avec la base (qui réécrit le cache), puis renvoyés sous la fiche de la société', async () => {
    mocks.fetchDocumentsFromSupabase.mockResolvedValue(DOCUMENTS_BASE)
    mocks.avoirsEmisHorsBase.mockReturnValue([AVOIR])
    const { useBookings } = await import('@/hooks/dashboard')
    const setSavedDocuments = vi.mocked(useBookings(null as never, [], false).setSavedDocuments)
    const { fusionnerDocumentsDeLaBase } = await import('@/lib/document-sync')
    await ouvrir(utilisateur('pro_societe'))
    await waitFor(() => expect(mocks.renvoyerAvoirsHorsBase).toHaveBeenCalledWith([AVOIR], 'fiche-1'))
    expect(mocks.avoirsEmisHorsBase).toHaveBeenCalledWith('fiche-1', DOCUMENTS_BASE)
    // La fusion est la fonction passée à setSavedDocuments : le relevé la précède.
    const appelFusion = setSavedDocuments.mock.calls.findIndex(([arg]) => typeof arg === 'function')
    expect(appelFusion).toBeGreaterThanOrEqual(0)
    expect(mocks.avoirsEmisHorsBase.mock.invocationCallOrder[0]).toBeLessThan(setSavedDocuments.mock.invocationCallOrder[appelFusion])
    ;(setSavedDocuments.mock.calls[appelFusion][0] as (prev: unknown[]) => unknown[])([])
    expect(fusionnerDocumentsDeLaBase).toHaveBeenCalledWith('fiche-1', [], DOCUMENTS_BASE, undefined)
  })

  it('société BTP sans avoir hors base : aucun renvoi', async () => {
    mocks.fetchDocumentsFromSupabase.mockResolvedValue(DOCUMENTS_BASE)
    await ouvrir(utilisateur('pro_societe'))
    await waitFor(() => expect(mocks.avoirsEmisHorsBase).toHaveBeenCalled())
    expect(mocks.renvoyerAvoirsHorsBase).not.toHaveBeenCalled()
  })

  it('artisan : rien n’est relevé ni renvoyé', async () => {
    mocks.fetchDocumentsFromSupabase.mockResolvedValue(DOCUMENTS_BASE)
    mocks.avoirsEmisHorsBase.mockReturnValue([AVOIR])
    await ouvrir(utilisateur('artisan'))
    await waitFor(() => expect(mocks.fetchDocumentsFromSupabase).toHaveBeenCalled())
    await act(async () => { await attendre(20) })
    expect(mocks.avoirsEmisHorsBase).not.toHaveBeenCalled()
    expect(mocks.renvoyerAvoirsHorsBase).not.toHaveBeenCalled()
  })
})

describe('tableau de bord — identifiant donné à l’organisation du menu', () => {
  /** Identifiant de compte donné au dernier appel de useModuleCategories. */
  const dernierIdentifiant = () => mocks.useModuleCategories.mock.calls.at(-1)?.[1]

  it('société BTP : l’organisation du menu est rangée sous l’identifiant de sa fiche', async () => {
    await ouvrir(utilisateur('pro_societe'))
    expect(dernierIdentifiant()).toBe('fiche-1')
  })

  it('artisan : aucun identifiant, la clé commune reste celle d’avant', async () => {
    await ouvrir(utilisateur('artisan'))
    expect(mocks.useModuleCategories).toHaveBeenCalled()
    expect(mocks.useModuleCategories.mock.calls.every((appel) => appel[1] === undefined)).toBe(true)
  })
})

// Agenda et horaires d'un compte invité (28/11/2026) : ceux de la fiche de SA société. La page les chargeait sous son
// propre compte, qui n'est la ligne d'aucune fiche : créneaux vides, absences enregistrées nulle part.
describe('tableau de bord — fiche de l’agenda et des horaires', () => {
  type HookEspion = Mock<(...args: unknown[]) => unknown>
  const hooksAgenda = async () => {
    const hooks = await import('@/hooks/dashboard') as unknown as { useAbsences: HookEspion; useAvailability: HookEspion }
    const { loadCalendarData, rafraichirHoraires } = hooks.useAvailability() as Record<'loadCalendarData' | 'rafraichirHoraires', HookEspion>
    return { useAbsences: hooks.useAbsences, loadCalendarData, rafraichirHoraires }
  }

  it('compte invité, ?p=calendar : agenda de la fiche de la société, sans créneaux par défaut ; cache sous son compte', async () => {
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    const { useAbsences, loadCalendarData } = await hooksAgenda()
    await ouvrir(utilisateur('pro_societe', CO_GERANT_INVITE), { adresse: 'p=calendar' })

    await waitFor(() => expect(loadCalendarData).toHaveBeenCalledWith('fiche-gerant', false))
    expect(loadCalendarData).not.toHaveBeenCalledWith('compte-1')
    expect(useAbsences).toHaveBeenLastCalledWith('compte-1', false, 'fiche-gerant')
  })

  it('artisan, ?p=calendar : sa fiche, comme avant', async () => {
    const { useAbsences, loadCalendarData } = await hooksAgenda()
    await ouvrir(utilisateur('artisan'), { adresse: 'p=calendar' })

    await waitFor(() => expect(loadCalendarData).toHaveBeenCalledWith('fiche-1', true))
    expect(useAbsences).toHaveBeenLastCalledWith('fiche-1', false, 'fiche-1')
  })

  it('Horaires du design final, « Réessayer » : les absences relues vont aussi à l’agenda', async () => {
    choisirDesign('final')
    const hooks = await import('@/hooks/dashboard') as unknown as { useAbsences: HookEspion }
    const { setAbsences } = hooks.useAbsences() as { setAbsences: HookEspion }
    const { loadCalendarData } = await hooksAgenda()
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=horaires' })
    setAbsences.mockClear()
    const absence = { id: 'absence-1', start_date: '2030-01-07', end_date: '2030-01-08', reason: 'essai' }
    loadCalendarData.mockResolvedValueOnce([absence])
    await act(async () => { await (proprietesRecues(mocks.etat, 'HorairesFinal')?.relire as () => Promise<void>)() })
    expect(loadCalendarData).toHaveBeenLastCalledWith('fiche-1', true)
    expect(setAbsences).toHaveBeenCalledOnce()
    expect((setAbsences.mock.calls[0][0] as (avant: unknown[]) => unknown[])([])).toEqual([expect.objectContaining({ id: 'absence-1' })])
  })

  it.each([['lues', [], []], ['en panne', null, null]])('Horaires du design final, prestations %s : une panne ne passe pas pour une liste vide', async (_cas, data, recues) => {
    const { supabase } = await import('@/lib/supabase')
    const from = vi.mocked(supabase.from) as unknown as Mock<(table: string) => unknown>
    const simule = from.getMockImplementation()!
    from.mockImplementation((table) => (table === 'services' ? { select: () => ({ eq: async () => ({ data }) }) } : simule(table)))
    try {
      choisirDesign('final')
      await ouvrir(utilisateur('pro_societe'), { adresse: 'p=horaires' })
      expect(proprietesRecues(mocks.etat, 'HorairesFinal')?.services).toEqual(recues)
    } finally {
      from.mockImplementation(simule)
    }
  })

  // La page les lisait à part et les posait une fois tout le reste arrivé : l'heure changée entre-temps par le pro
  // revenait à celle d'avant (23/12/2026).
  it.each([
    ['artisan : sa fiche', 'artisan', {}, 'fiche-1'],
    ['compte invité : celle de la société', 'pro_societe', CO_GERANT_INVITE, 'fiche-gerant'],
  ])('Fixy vient d’agir, %s, relue par useAvailability et par lui seul', async (_cas, role, metadonnees, fiche) => {
    if (role === 'pro_societe') mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    const { rafraichirHoraires } = await hooksAgenda()
    await ouvrir(utilisateur(role, metadonnees), { adresse: 'p=horaires' })
    await waitFor(() => expect(proprietesRecues(mocks.etat, 'AiChatBot')).toBeDefined())
    rafraichirHoraires.mockClear()
    const lectures = await relireApresFixy()
    expect(rafraichirHoraires).toHaveBeenCalledExactlyOnceWith(fiche)
    expect(lectures.mock.calls.filter(([adresse]) => String(adresse).startsWith('/api/availability'))).toEqual([])
  })
})

// Mon profil d'un compte invité sans fiche à lui (07/12/2026) : il y voit la fiche de sa société, que le serveur n'écrit
// qu'avec le module `settings` en FULL. La page passe la règle (peutModifierFicheDeMonProfil, lib/permissions.ts) à Mon
// profil, qui s'affiche en lecture seule sans ce droit : ni l'interrupteur « Validation automatique des RDV », ni champ
// modifiable, ni bouton d'enregistrement (tests/components/mon-profil-lecture-seule.test.tsx). Elle lui dit aussi, une
// fois pour toutes à la lecture, si le serveur n'a envoyé que l'en-tête de la fiche : Mon profil cache alors le reste.
describe('tableau de bord — Mon profil modifiable ou en lecture seule', () => {
  /** Droits par défaut du rôle, ceux que usePermissions donne avant les dérogations du gérant. */
  const droitsDuRole = (role: ProTeamRole) => {
    const droits = getDefaultPermissionsForRole(role)
    Object.assign(droitsSimules, {
      permissions: droits, isGerant: role === 'GERANT', proTeamRole: role,
      canAccess: (id: string) => canAccess(droits, id), canWrite: (id: string) => canWrite(droits, id),
    })
  }
  /** Fiche entière, secrets retirés : toutes les colonnes de la ligne (`select('*')`), `null` compris. */
  const FICHE_SOCIETE_ENTIERE = { ...TITULAIRE_SOCIETE.valeur.fiche, slug: 'societe-du-gerant', email: 'contact@exemple.test', phone: null, bio: 'Présentation.' }
  /**
   * Réponse de /api/pro/titulaire au rôle, selon la règle du serveur (lib/btp/titulaire-documents.ts) : la fiche entière
   * au compte qui lit des devis ou des factures, ou qui peut modifier la fiche ; l'en-tête seul (TITULAIRE_SOCIETE) sinon.
   */
  const reponseDuServeur = (role: ProTeamRole) => {
    const droits = getDefaultPermissionsForRole(role)
    const lisibles = (['devis', 'factures'] as const).filter((famille) => canAccess(droits, famille))
    const entiere = lisibles.length > 0 || canWrite(droits, 'settings')
    const fiche = entiere ? FICHE_SOCIETE_ENTIERE : TITULAIRE_SOCIETE.valeur.fiche
    return { ok: true as const, valeur: { ...TITULAIRE_SOCIETE.valeur, roleEquipe: role, lisibles, fiche } }
  }
  /** Mon profil affiché : celui du design final (société, par défaut) ou celui d'avant (artisan, société en Rétro). */
  const recu = () => proprietesRecues(mocks.etat, 'PerfilFinal') ?? proprietesRecues(mocks.etat, 'SettingsSection')

  it.each(DESIGNS_SOCIETE.flatMap((design) => ([
    ['OUVRIER', false, true],
    ['CHEF_CHANTIER', false, true],
    ['CONDUCTEUR_TRAVAUX', false, true],
    ['COMPTABLE', false, false],
    ['SECRETAIRE', true, false],
    ['GERANT', true, false],
  ] as const).map((cas) => [design, ...cas] as const)))('design %s, invité %s sans fiche à lui, ?p=settings : modifiable → %s, fiche réduite à l’en-tête → %s', async (design, role, modifiable, enTete) => {
    choisirDesign(design)
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    mocks.lireTitulaireSociete.mockResolvedValue(reponseDuServeur(role))
    droitsDuRole(role)
    await ouvrir(utilisateur('pro_societe', { pro_team_role: role, company_id: 'compte-gerant' }), { adresse: 'p=settings' })
    await waitFor(() => expect(recu()?.ficheModifiable).toBe(modifiable))
    expect(proprietesRecues(mocks.etat, design === 'final' ? 'PerfilFinal' : 'SettingsSection')).toBe(recu())
    expect(recu()?.ficheEnTeteSeulement).toBe(enTete)
    // La fiche reçue du serveur et l'identité du compte, sans autre colonne : sa forme reste celle que le serveur a choisie.
    const artisan = recu()?.artisan as Artisan
    expect(artisan).toMatchObject({ id: 'compte-1', user_id: 'compte-gerant', fiche_societe_id: 'fiche-gerant', company_name: 'Société du Gérant' })
    expect(estFicheEnTeteSeulement(artisan)).toBe(enTete)
  })

  // Horaires (ouvert par dérogation du gérant) remet la présentation de la société dans `artisan` après un
  // enregistrement (useAvailability). La décision prise à la lecture tient : Mon profil ne rouvre pas, vides, les
  // coordonnées et les réglages que le serveur ne transmet pas à ce compte.
  it.each(DESIGNS_SOCIETE)('design %s, salarié de terrain : la fiche que Horaires complète ensuite reste, pour Mon profil, réduite à l’en-tête', async (design) => {
    choisirDesign(design)
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    mocks.lireTitulaireSociete.mockResolvedValue(reponseDuServeur('OUVRIER'))
    droitsDuRole('OUVRIER')
    await ouvrir(utilisateur('pro_societe', { pro_team_role: 'OUVRIER', company_id: 'compte-gerant' }), { adresse: 'p=settings' })
    await waitFor(() => expect(recu()?.ficheEnTeteSeulement).toBe(true))
    const { useAvailability } = await import('@/hooks/dashboard')
    const [artisan, setArtisan] = vi.mocked(useAvailability).mock.lastCall as unknown as [Artisan, (a: Artisan) => void]
    act(() => { setArtisan({ ...artisan, bio: 'Présentation de la société.' }) })
    await waitFor(() => expect(recu()?.artisan).toMatchObject({ bio: 'Présentation de la société.' }))
    expect(recu()?.ficheEnTeteSeulement).toBe(true)
  })

  // Droits simulés vides (ceux de beforeEach) : seule la fiche à lui rend Mon profil modifiable.
  it.each([
    ['gérant titulaire', utilisateur('pro_societe'), 'final'],
    ['gérant titulaire, en Rétro', utilisateur('pro_societe'), 'retro'],
    ['invité qui a sa propre fiche', utilisateur('pro_societe', SALARIE_INVITE), 'final'],
    ['artisan', utilisateur('artisan'), 'nouveau'],
  ] as const)('%s, ?p=settings : Mon profil modifiable', async (_cas, compte, design) => {
    choisirDesign(design)
    await ouvrir(compte, { adresse: 'p=settings' })
    await waitFor(() => expect(recu()?.ficheModifiable).toBe(true))
    expect(recu()?.ficheEnTeteSeulement).toBe(false)
  })
})

// Alerte météo du téléphone (26/11/2026) : le composant qui programme les notifications est monté pour toute société
// BTP, hors de la zone centrale (il ne dépend pas de l’écran ouvert), jamais pour l’artisan (règle n° 1).
describe('tableau de bord — alerte météo du téléphone', () => {
  it.each([['p=chantiers'], ['p=meteo'], ['p=pointage'], [undefined]])('société BTP, %s : monté, avec la fiche, le compte et la langue', async (adresse) => {
    const { container } = await ouvrir(utilisateur('pro_societe'), adresse ? { adresse } : {})
    expect(container.querySelector('[data-dynamique*="AlertesMeteoTelephone"]')).not.toBeNull()
    expect(proprietesRecues(mocks.etat, 'AlertesMeteoTelephone')).toMatchObject({ artisanId: 'fiche-1', userId: expect.any(String), isPt: false })
  })

  it('artisan : jamais monté', async () => {
    const { container } = await ouvrir(utilisateur('artisan'))
    expect(container.querySelector('[data-dynamique*="AlertesMeteoTelephone"]')).toBeNull()
  })

  it.each(DESIGNS_SOCIETE)('design %s, déconnexion d’une société BTP : les alertes programmées sur le téléphone sont annulées, avant la fin de session', async (design) => {
    choisirDesign(design)
    mocks.annulerAlertes.mockClear()
    const { supabase } = await import('@/lib/supabase')
    const { annulerNotification } = await import('@/lib/notifications')
    const finDeSession = vi.mocked(supabase.auth.signOut)
    finDeSession.mockClear()
    let finirAnnulation: () => void = () => {}
    mocks.annulerAlertes.mockImplementationOnce(() => new Promise<void>(r => { finirAnnulation = r }))
    await ouvrir(utilisateur('pro_societe'))
    const seDeconnecter = deconnexionDuDesign(design)
    let deconnexion: Promise<void> = Promise.resolve()
    await act(async () => { deconnexion = seDeconnecter() })
    expect(mocks.annulerAlertes).toHaveBeenCalledWith(annulerNotification)
    // Tant que l'annulation n'est pas finie, la session n'est pas fermée.
    expect(finDeSession).not.toHaveBeenCalled()
    await act(async () => { finirAnnulation(); await deconnexion })
    expect(finDeSession).toHaveBeenCalledTimes(1)
  })

  it.each(DESIGNS_ARTISAN)('design %s, déconnexion d’un artisan : rien n’est annulé (règle n° 1)', async (design) => {
    choisirDesign(design)
    mocks.annulerAlertes.mockClear()
    const { supabase } = await import('@/lib/supabase')
    const finDeSession = vi.mocked(supabase.auth.signOut)
    finDeSession.mockClear()
    await ouvrir(utilisateur('artisan'))
    const seDeconnecter = deconnexionDuDesign(design)
    expect(seDeconnecter).toBeTypeOf('function')
    await act(async () => { await seDeconnecter() })
    expect(finDeSession).toHaveBeenCalledTimes(1)
    expect(mocks.annulerAlertes).not.toHaveBeenCalled()
  })
})

// Deux designs par espace, au choix dans Mon profil : le nouveau (06/12/2026 pour l'artisan ; le design final depuis le
// 27/12/2026 pour la société BTP), par défaut, et le Rétro (la coquille V5 d'avant). Mêmes entrées de menu, mêmes
// droits, même déconnexion ; la société BTP a en plus ses écrans refaits.
describe('tableau de bord — design de chaque espace, au choix du compte', () => {
  /** Rubrique de l'organisation du menu (useModuleCategories), modules allumés. */
  const rubrique = (id: string, modules: string[]) => ({
    id, name: id, open: true, modules: modules.map((module) => ({ id: module, icon: '•', name: module, on: true })),
  })
  const actionsProposees = () => (proprietesRecues(mocks.etat, 'EnTeteNouveau')?.actions as Array<{ id: string }>).map((action) => action.id)
  /** Ouvre un écran par le menu. */
  const aller = (section: string, design: DesignPro) => act(async () => { (coquilleRecue(design).navigateTo as (section: string) => void)(section) })

  it.each([
    ['société BTP', 'pro_societe', 'V5Sidebar', 'v5-app dn-app dn-final'],
    ['artisan', 'artisan', 'V5SidebarArtisan', 'v5-app dn-app'],
  ] as const)('%s : menu et en-tête du nouveau design ; ceux du design V5 en Rétro', async (_cas, role, menuRetro, racine) => {
    const { container } = await ouvrir(utilisateur(role))
    expect(container.querySelector('#artisan-dashboard-v5')?.className).toBe(racine)
    expect(proprietesRecues(mocks.etat, 'MenuNouveau')).toMatchObject({ orgRole: role, activePage: 'home', isPt: false, ouvert: false })
    expect(proprietesRecues(mocks.etat, 'EnTeteNouveau')).toMatchObject({ isPt: false, artisan: expect.objectContaining({ id: 'fiche-1' }) })
    expect(container.querySelector('[data-dynamique*="V5Sidebar"]')).toBeNull()
    expect(container.querySelector('[data-dynamique*="V5Header"]')).toBeNull()
    cleanup()

    choisirDesign('retro')
    const retro = (await ouvrir(utilisateur(role))).container
    expect(retro.querySelector('#artisan-dashboard-v5')?.className).toBe('v5-app')
    expect(retro.querySelector(`[data-dynamique*="${menuRetro}"]`)).not.toBeNull()
    expect(retro.querySelector('[data-dynamique*="V5Header"]')).not.toBeNull()
    expect(retro.querySelector('[data-dynamique*="MenuNouveau"]')).toBeNull()
    expect(retro.querySelector('[data-dynamique*="EnTeteNouveau"]')).toBeNull()
  })

  // Design final (23/12/2026) : la coquille du nouveau design, avec les noms de la maquette dans le menu.
  const nomsDuMenu = () => ((proprietesRecues(mocks.etat, 'MenuNouveau')?.groupes ?? []) as GroupeMenuNouveau[])
    .flatMap((groupe) => [groupe.nom, ...groupe.entrees.map((entree) => entree.libelle)])

  it.each([
    ['compte de la société', 'pro_societe', {}, true],
    ['compte invité dans l’équipe', 'pro_societe', CO_GERANT_INVITE, true],
    ['super admin en vue BTP', 'pro_societe', DEMONSTRATION, true],
    // Règle n° 1 : l'espace artisan garde son design, même pour le super admin.
    ['artisan', 'artisan', {}, false],
    ['super admin en vue artisan', 'artisan', DEMONSTRATION, false],
  ] as const)('%s qui n’a jamais choisi : le design final, noms de la maquette compris, dans l’espace société seulement', async (_cas, role, metadonnees, final) => {
    mocks.useModuleCategories.mockReturnValue({ categories: [{ ...rubrique('cat-pilotage', ['home', 'revenus', 'pointage']), name: 'Pilotage' }], setCategories: () => {} })
    const { container } = await ouvrir(utilisateur(role, metadonnees))
    // La classe dn-final ouvre coquille-finale.css : sans elle, la coquille reste celle de l'artisan.
    expect(container.querySelector('#artisan-dashboard-v5')?.className).toBe(final ? 'v5-app dn-app dn-final' : 'v5-app dn-app')
    expect([proprietesRecues(mocks.etat, 'MenuNouveau')?.designFinal, proprietesRecues(mocks.etat, 'EnTeteNouveau')?.designFinal]).toEqual([final, final])
    expect(container.querySelector('[data-dynamique*="V5Sidebar"]')).toBeNull()
    expect(nomsDuMenu().includes('Gestion')).toBe(final)
    expect(nomsDuMenu().includes('Recettes')).toBe(final)
    // La barre du haut suit : nom d'une action rapide, et « Déconnexion » dans la recherche.
    const { actions, cherchables } = proprietesRecues(mocks.etat, 'EnTeteNouveau') as Record<'actions' | 'cherchables', Array<{ id: string; libelle: string }>>
    expect(actions.some((action) => action.libelle === 'Pointer des heures')).toBe(final)
    expect(cherchables.at(-1)?.id === 'deconnexion').toBe(final)
    // L'accueil suit : un seul Tableau de bord monté, celui du design.
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining(final ? 'TableauDeBordFinal' : 'HomeSection')])
  })

  it('société : un choix d’avant l’ouverture du design final (27/12/2026) ne la retient plus ; un choix fait depuis, si', async () => {
    localStorage.setItem('fixit_design_pro_compte-1', 'retro')
    const { container } = await ouvrir(utilisateur('pro_societe'))
    const racine = () => container.querySelector('#artisan-dashboard-v5')?.className
    expect(racine()).toBe('v5-app dn-app dn-final')
    act(() => { enregistrerDesignPro('retro', 'societe') })
    expect(racine()).toBe('v5-app')
    cleanup()
    expect((await ouvrir(utilisateur('pro_societe'))).container.querySelector('#artisan-dashboard-v5')?.className).toBe('v5-app')
  })

  it.each([
    ['un autre onglet', () => new StorageEvent('storage', { key: cleDesignPro('compte-1', 'societe') })],
    ['un autre appareil', () => new Event(EVENEMENT_STOCKAGE_RESTAURE)],
  ] as const)('société, design changé depuis %s pendant qu’on se sert d’un écran : il reste ouvert avec sa saisie, le suivant change', async (_cas, evenement) => {
    const { container } = await ouvrir(utilisateur('pro_societe'), { adresse: 'p=clients' })
    const ecran = () => container.querySelector('main [data-dynamique]') as HTMLElement
    const clients = ecran()
    expect(clients.dataset.dynamique).toContain('ClientsFinal')
    fireEvent.pointerDown(clients)
    localStorage.setItem(cleDesignPro('compte-1', 'societe'), 'retro')
    act(() => { globalThis.dispatchEvent(evenement()) })
    // Le même élément, jamais refermé : ce qui y était tapé est toujours là.
    expect(ecran()).toBe(clients)
    await aller('devis', 'final')
    expect(container.querySelector('#artisan-dashboard-v5')?.className).toBe('v5-app')
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining('DevisSection')])
  })

  it.each([
    ['pro_societe', 'final', ['Recettes', "Bourse d'opportunités", 'Pointage des heures', 'Factures']],
    ['pro_societe', 'retro', ['Revenus', 'Marchés', 'Pointage', 'Factures']],
    ['artisan', 'nouveau', ['Revenus', 'Marchés', 'Pointage', 'Factures']],
  ] as const)('titre de l’onglet, %s en %s : le nom que l’écran porte dans son menu', async (role, design, titres) => {
    choisirDesign(design)
    await ouvrir(utilisateur(role))
    const lus: string[] = []
    for (const page of ['revenus', 'marches', 'pointage', 'factures']) {
      await aller(page, design)
      lus.push(document.title)
    }
    expect(lus).toEqual(titres.map((titre) => `Vitfix - ${titre}`))
  })

  /** Écrans refaits d'après la maquette : leur composant, et celui d'avant, gardé en Rétro. */
  const ECRANS_REFAITS = [
    ['home', 'TableauDeBordFinal', 'HomeSection'],
    ['revenus', 'RecettesFinal', 'StatsRevenusSection'],
    ['stats', 'StatistiquesFinal', 'StatsRevenusSection'],
    ['devis', 'DevisFinal', 'DevisSection'],
    ['factures', 'FacturesFinal', 'FacturesSection'],
    ['comptabilite', 'ContabilidadeFinal', 'ComptabiliteSection'],
    ['situations', 'SituationsFinal', 'SituationsTravaux'],
    ['garanties', 'RetenuesFinal', 'RetenuesGarantieSection'],
    ['rentabilite', 'RentabilidadeFinal', 'RentabiliteChantierSection'],
    ['contrats', 'ContratsFinal', 'ContratsSection'],
    ['motifs', 'PrestationsFinal', 'PrestationsBTPSection'],
    ['prestations', 'PrestationsFinal', 'PrestationsBTPSection'],
    ['bibliotheque', 'PrestationsFinal', 'PrestationsBTPSection'],
    ['rapports', 'RapportsFinal', 'RapportsSection'],
    ['clients', 'ClientsFinal', 'ClientsSection'],
    ['portail_client', 'PortalClienteFinal', 'PortailClientSection'],
    ['chantiers', 'ChantiersFinal', 'ChantiersBTPV2'],
    ['equipes', 'EquipesFinal', 'EquipesBTPV2'],
    ['photos_chantier', 'PhotosFinal', 'PhotosChantierSection'],
    ['portfolio', 'ReferencesFinal', 'CarnetDeVisiteSection'],
    ['gantt', 'GanttFinal', 'GanttSection'],
    ['calendar', 'AgendaFinal', 'AgendaBtpSection'],
    ['messages', 'MensagensFinal', 'MessagerieArtisan'],
    ['comm_pro', 'MensagensFinal', 'MessagerieArtisan'],
    ['outillage', 'OutillageFinal', 'OutillageSection'],
    ['pointage', 'PointageFinal', 'PointageGeoSection'],
    ['horaires', 'HorairesFinal', 'HorairesSection'],
    ['gestion_comptes', 'ComptesFinal', 'CompteUtilisateursSection'],
    ['meteo', 'MeteoFinal', 'MeteoChantierSection'],
    ['dpgf', 'ConcursosFinal', 'DPGFSection'],
    ['pipeline', 'PipelineFinal', 'PipelineSection'],
    ['marches', 'BolsaFinal', 'BourseAuxMarchesSection'],
    ['sous_traitance', 'SubempreitadasFinal', 'SousTraitanceDC4Section'],
    ['sous_traitance_offres', 'RecrutarFinal', 'SousTraitanceOffresSection'],
    ['rfq_btp', 'RfqFinal', 'RFQSection'],
    ['marketplace_btp', 'MarketplaceFinal', 'MarketplaceProBTPSection'],
    ['estimation_materiaux', 'EstimativaFinal', 'EstimationMateriauxSection'],
    ['dictionnaire_materiaux', 'DicionarioFinal', 'DictionnaireMateriauxSection'],
    ['modules', 'ModulosFinal', 'ModulesSection'],
    ['compta_btp', 'ContabilidadeIaFinal', 'ComptaBTPSection'],
    ['contas', 'ContasFinal', 'ContasSection'],
    ['help', 'AjudaFinal', 'AideSection'],
    ['parrainage', 'ParrainageFinal', 'ParrainageSection'],
    ['seguros', 'SegurosFinal', 'SegurosSection'],
    ['agent_fixy', 'AgentesFinal', 'AgentsIaBtp'],
    ['agent_max', 'AgentesFinal', 'AgentsIaBtp'],
    ['agent_lea', 'AgentesFinal', 'AgentsIaBtp'],
    ['agent_alfredo', 'AgentesFinal', 'AgentsIaBtp'],
    ['agent_tempo', 'AgentesFinal', 'AgentsIaBtp'],
    ['wallet', 'ConformidadeFinal', 'WalletConformiteSection'],
    ['settings', 'PerfilFinal', 'SettingsSection'],
  ] as const

  it.each(ECRANS_REFAITS)('écran %s : %s et son propre fil dans le design final ; %s en Rétro', async (ecran, final, retro) => {
    const menu = [{ ...rubrique('cat-pilotage', ['home', 'chantiers', 'revenus', 'stats', 'devis', 'factures', 'garanties', 'contrats', 'motifs', 'rapports', 'clients', 'equipes', 'outillage', 'horaires', 'gestion_comptes', 'photos_chantier', 'meteo', 'gantt', 'pointage', 'calendar', 'situations', 'dpgf', 'pipeline', 'marches', 'sous_traitance', 'sous_traitance_offres', 'rfq_btp', 'marketplace_btp', 'estimation_materiaux', 'dictionnaire_materiaux', 'portail_client', 'rentabilite', 'modules', 'messages', 'compta_btp', 'help', 'parrainage', 'portfolio', 'seguros', 'agent_fixy', 'agent_max', 'agent_lea', 'agent_alfredo', 'agent_tempo', 'wallet', 'comptabilite', 'settings', 'contas']), name: 'Pilotage' }]
    mocks.useModuleCategories.mockReturnValue({ categories: menu, setCategories: () => {} })
    const options = ecran === 'home' ? {} : { adresse: `p=${ecran}` }
    choisirDesign('final')
    const vueFinale = (await ouvrir(utilisateur('pro_societe'), options)).container
    expect(sectionsAffichees(vueFinale)).toEqual([expect.stringContaining(final)])
    expect(vueFinale.querySelector('.dn-crumb')).toBeNull()
    // L'écran reçoit la rubrique où le menu le range, sous le nom de la maquette.
    expect(proprietesRecues(mocks.etat, final)).toMatchObject({ rubrique: ecran.startsWith('agent_') ? 'Agents IA' : 'Gestion', artisan: expect.objectContaining({ id: 'fiche-1' }) })
    cleanup()

    choisirDesign('retro')
    const vueRetro = (await ouvrir(utilisateur('pro_societe'), options)).container
    expect(sectionsAffichees(vueRetro)).toEqual([expect.stringContaining(retro)])
    expect(vueRetro.querySelector('.dn-crumb')).toBeNull()
  })

  it.each([['devis', 'DevisFinal', 'devis'], ['factures', 'FacturesFinal', 'facture']] as const)('design final, %s : l’éditeur final à la place de la liste, sur le document demandé, et jamais celui de l’autre écran', async (ecran, liste, genre) => {
    const { useBookings } = await import('@/hooks/dashboard') as unknown as { useBookings: () => Record<string, unknown> }
    const reservations = useBookings()
    mocks.useModuleCategories.mockReturnValue({ categories: [{ ...rubrique('cat-pilotage', ['home', 'devis', 'factures']), name: 'Pilotage' }], setCategories: () => {} })
    choisirDesign('final')
    const ouverture = genre === 'devis' ? 'showDevisForm' : 'showFactureForm'
    const avec = async (document: unknown) => {
      cleanup()
      Object.assign(reservations, { [ouverture]: true, convertingDevis: document })
      return (await ouvrir(utilisateur('pro_societe'), { adresse: `p=${ecran}` })).container
    }
    try {
      const vue = await avec({ id: 'doc-1', docType: genre })
      expect(sectionsAffichees(vue)).toEqual([expect.stringContaining('EditeurFinal')])
      const editeur = proprietesRecues(mocks.etat, 'EditeurFinal') as Record<string, (...valeurs: unknown[]) => void>
      expect(editeur).toMatchObject({ genre, cle: `${genre}-doc-1`, ouvert: { id: 'doc-1' }, artisan: expect.objectContaining({ id: 'fiche-1' }) })

      // Écran quitté par le menu : l'éditeur répond d'abord, et rien ne change tant qu'il retient la suite.
      const vers = editeur.aller as (page: string) => void
      const retenues: Array<() => void> = []
      const { unmount } = renderHook(() => useSortieGardee((suite) => retenues.push(suite) > 0))
      act(() => vers('home'))
      expect(sectionsAffichees(vue)).toEqual([expect.stringContaining('EditeurFinal')])
      act(() => laisserSortir(retenues[0]))
      expect(sectionsAffichees(vue)).not.toEqual([expect.stringContaining('EditeurFinal')])
      unmount()
      act(() => vers(ecran))

      // Passer à un autre document, puis rendre la liste.
      act(() => { editeur.ouvrirEditeur({ id: 'doc-2', docType: genre }) })
      expect(reservations.setConvertingDevis).toHaveBeenLastCalledWith({ id: 'doc-2', docType: genre })
      act(() => { editeur.fermer() })
      expect(reservations[genre === 'devis' ? 'setShowDevisForm' : 'setShowFactureForm']).toHaveBeenLastCalledWith(false)
      expect(reservations.setConvertingDevis).toHaveBeenLastCalledWith(null)

      // Un devis resté choisi n'entre pas dans l'éditeur de factures.
      if (genre === 'facture') {
        await avec({ id: 'devis-1', docType: 'devis' })
        expect(proprietesRecues(mocks.etat, 'EditeurFinal')).toMatchObject({ cle: 'facture-neuf', ouvert: null })
      }
    } finally {
      delete reservations[ouverture]
      reservations.convertingDevis = null
    }
    cleanup()
    const rendue = (await ouvrir(utilisateur('pro_societe'), { adresse: `p=${ecran}` })).container
    expect(sectionsAffichees(rendue)).toEqual([expect.stringContaining(liste)])
  })

  it('design final : un écran que la maquette ne montre pas garde celui d’avant et le fil de la page', async () => {
    mocks.useModuleCategories.mockReturnValue({ categories: [{ ...rubrique('cat-pilotage', ['home', 'materiaux']), name: 'Pilotage' }], setCategories: () => {} })
    choisirDesign('final')
    const { container } = await ouvrir(utilisateur('pro_societe'), { adresse: 'p=materiaux' })
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining('MateriauxSection')])
    expect(container.querySelector('.dn-crumb')).toHaveTextContent('Tableau de bordGestion')
  })

  it('design final : un écran montre un chantier dans la liste ; servi ou non, la demande ne survit pas à un changement d’écran', async () => {
    choisirDesign('final')
    const { container } = await ouvrir(utilisateur('pro_societe'))
    const recu = (ecran: string) => proprietesRecues(mocks.etat, ecran) as {
      ouvrirChantier: (id: string) => void; aller: (page: string) => void; chantierDemande: string | null; chantierServi: () => void
    }
    act(() => { recu('TableauDeBordFinal').ouvrirChantier('obra-7') })
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining('ChantiersFinal')])
    expect(recu('ChantiersFinal').chantierDemande).toBe('obra-7')
    act(() => { recu('ChantiersFinal').chantierServi() })
    expect(recu('ChantiersFinal').chantierDemande).toBeNull()

    // Déjà sur l'écran Chantiers, la demande y arrive aussi.
    act(() => { recu('ChantiersFinal').ouvrirChantier('obra-8') })
    expect(recu('ChantiersFinal').chantierDemande).toBe('obra-8')
    act(() => { recu('ChantiersFinal').aller('home') })
    act(() => { recu('TableauDeBordFinal').aller('chantiers') })
    expect(recu('ChantiersFinal').chantierDemande).toBeNull()
  })

  it.each([true, false])('le menu sait si l’organisation du compte est lue : %s', async (ready) => {
    mocks.useModuleCategories.mockReturnValue({ categories: [], setCategories: () => {}, ready })
    await ouvrir(utilisateur('pro_societe'))
    expect(proprietesRecues(mocks.etat, 'MenuNouveau')).toMatchObject({ rubriquesLues: ready })
  })

  it('recherche rapide : y choisir l’écran déjà affiché le rouvre dans le design final ; celui de l’artisan ne bouge pas', async () => {
    const { container } = await ouvrir(utilisateur('pro_societe'))
    const choisir = (ecran: string) => act(() => {
      (proprietesRecues(mocks.etat, 'EnTeteNouveau')?.ouvrirParLaRecherche as (page: string) => void)(ecran)
    })
    const menu = () => proprietesRecues(mocks.etat, 'MenuNouveau')
    const zone = container.querySelector('main') as HTMLElement
    zone.scrollTop = 300
    choisir('home')
    expect([menu()?.activePage, menu()?.reouvertures, zone.scrollTop]).toEqual(['home', 1, 0])
    choisir('devis')
    expect([menu()?.activePage, menu()?.reouvertures]).toEqual(['devis', 1])
    cleanup()

    const zoneArtisan = (await ouvrir(utilisateur('artisan'))).container.querySelector('main') as HTMLElement
    zoneArtisan.scrollTop = 300
    choisir('home')
    expect([menu()?.activePage, menu()?.reouvertures, zoneArtisan.scrollTop]).toEqual(['home', 0, 300])
  })

  it.each([
    ['pro_societe', 'Ana Dias · Gérant'],
    ['artisan', 'Artisan'],
  ])('%s : la fenêtre du compte dit « %s » ; seul le design final y nomme la personne connectée', async (role, attendue) => {
    const compte = utilisateur(role)
    await ouvrir({ ...compte, user_metadata: { ...compte.user_metadata, full_name: 'Ana Dias' } } as typeof compte)
    expect(String(proprietesRecues(mocks.etat, 'EnTeteNouveau')?.libelleRole).replaceAll('\u00a0', ' ')).toBe(attendue)
  })

  it('design final : le voile du menu reste dans la page pour ses fondus, et ne couvre que le menu ouvert', async () => {
    choisirDesign('final')
    const { container } = await ouvrir(utilisateur('pro_societe'))
    const voile = () => container.querySelector('.fixed.inset-0.z-30')
    expect([voile()?.classList.contains('dn-voile-menu'), voile()?.classList.contains('ouvert')]).toEqual([true, false])
    act(() => { (proprietesRecues(mocks.etat, 'EnTeteNouveau')?.ouvrirMenu as () => void)() })
    expect(voile()?.classList.contains('ouvert')).toBe(true)
    fireEvent.click(voile() as Element)
    expect(proprietesRecues(mocks.etat, 'MenuNouveau')).toMatchObject({ ouvert: false })
    expect(voile()?.classList.contains('ouvert')).toBe(false)
    // jsdom n'applique pas la feuille : fermé, le voile n'arrête aucun clic.
    const lire = (fichier: string) => readFileSync(join(process.cwd(), 'app/(commun)/pro/dashboard', fichier), 'utf8')
    expect(lire('page.tsx')).toContain("import './coquille-finale.css'")
    const feuille = lire('coquille-finale.css')
    expect(feuille).toMatch(/\.dn-app\.dn-final \.dn-voile-menu \{[^}]*pointer-events: none/)
    expect(feuille).toMatch(/\.dn-app\.dn-final \.dn-voile-menu\.ouvert \{[^}]*pointer-events: auto/)
  })

  it.each([
    ['pro_societe', 'le design final ferme le tiroir, comme sa maquette', false, true],
    ['artisan', 'le tiroir reste ouvert derrière la fenêtre', true, false],
  ])('%s, « Déconnexion » depuis le tiroir du menu : %s', async (role, _cas, tiroirOuvert, designFinal) => {
    await ouvrir(utilisateur(role))
    const recu = (composant: string) => proprietesRecues(mocks.etat, composant)
    act(() => {
      ;(recu('EnTeteNouveau')?.ouvrirMenu as () => void)()
      ;(recu('MenuNouveau')?.demanderDeconnexion as () => void)()
    })
    expect([recu('MenuNouveau')?.ouvert, recu('FenetreDeconnexion')?.designFinal]).toEqual([tiroirOuvert, designFinal])
  })

  it('design final : l’accueil reçoit les droits du compte, et sait quand devis et factures sont lus', async () => {
    let repondre: (documents: Array<Record<string, unknown>>) => void = () => {}
    mocks.fetchDocumentsFromSupabase.mockReturnValue(new Promise((resoudre) => { repondre = resoudre }))
    choisirDesign('final')
    Object.assign(droitsSimules, { isGerant: false, proTeamRole: 'COMPTABLE', canAccess: (id: string) => id !== 'chantiers', canWrite: (id: string) => id === 'factures' })
    await ouvrir(utilisateur('pro_societe'))
    const accueil = () => proprietesRecues(mocks.etat, 'TableauDeBordFinal') as unknown as ProprietesAccueilFinal
    const { ouvre, modifie } = accueil().droits
    expect(['chantiers', 'factures', 'portail_client'].filter(ouvre)).toEqual(['factures', 'portail_client'])
    expect(['home', 'factures'].filter(modifie)).toEqual(['factures'])
    expect(accueil()).toMatchObject({ messagesNonLus: 1, expediteurs: ['Ana Dias'] })
    expect(accueil().lectureDocuments).toBe('en cours')
    await act(async () => { repondre([]); await attendre(0) })
    expect(accueil().lectureDocuments).toBe('faite')
    cleanup()

    // Le gérant ouvre et modifie tout, sans dépendre de la matrice.
    Object.assign(droitsSimules, { isGerant: true, proTeamRole: 'GERANT' })
    await ouvrir(utilisateur('pro_societe'))
    expect([accueil().droits.ouvre('chantiers'), accueil().droits.modifie('home')]).toEqual([true, true])
  })

  it('design final : l’accueil sait où en sont les rendez-vous des clients, relus aussi après une action de Fixy', async () => {
    let repondre: (lus: { data: unknown[]; truncated: boolean }) => void = () => {}
    mocks.fetchAllBookings.mockReturnValueOnce(new Promise((resoudre) => { repondre = resoudre }))
    choisirDesign('final')
    await ouvrir(utilisateur('pro_societe'))
    const lecture = () => (proprietesRecues(mocks.etat, 'TableauDeBordFinal') as unknown as ProprietesAccueilFinal).lectureReservations
    expect(lecture()).toBe('en cours')
    await act(async () => { repondre({ data: [], truncated: true }); await attendre(0) })
    expect(lecture()).toBe('en échec')
    // Coupée en route, la lecture a déjà rendu les rendez-vous les plus récents.
    mocks.fetchAllBookings.mockResolvedValueOnce({ data: [{ id: 'r1', status: 'pending' }], truncated: true })
    await relireApresFixy()
    expect(lecture()).toBe('faite')
    mocks.fetchAllBookings.mockResolvedValueOnce({ data: [], truncated: true })
    await relireApresFixy()
    expect(lecture()).toBe('en échec')
    // L'accueil peut les redemander.
    mocks.fetchAllBookings.mockClear()
    const { relireReservations } = proprietesRecues(mocks.etat, 'TableauDeBordFinal') as unknown as ProprietesAccueilFinal
    await act(async () => { relireReservations(); await attendre(0) })
    expect(lecture()).toBe('faite')
    expect(mocks.fetchAllBookings.mock.calls).toEqual([[expect.anything(), 'fiche-1']])
  })

  it('design final, compte invité ou démonstration sans fiche : aucun rendez-vous de client à attendre', async () => {
    mocks.etat.fiche = { data: null, error: null }
    choisirDesign('final')
    await ouvrir(utilisateur('pro_societe', DEMONSTRATION))
    expect(mocks.fetchAllBookings).not.toHaveBeenCalled()
    expect(proprietesRecues(mocks.etat, 'TableauDeBordFinal')).toMatchObject({ lectureReservations: 'faite' })
  })

  it('design final, devis et factures en échec : l’accueil le sait, et les fait relire sans perdre un devis enregistré entre-temps', async () => {
    const devis = (totalHT: number) => ({ id: 'devis-1', docNumber: 'DEV-2026-012', status: 'envoye', totalHT })
    const enregistrerIci = (totalHT: number) => localStorage.setItem('fixit_documents_fiche-1', JSON.stringify([devis(totalHT)]))
    const { useBookings } = await import('@/hooks/dashboard')
    const setSavedDocuments = vi.mocked(useBookings(null as never, [], false).setSavedDocuments)
    const { fusionnerDocumentsDeLaBase } = await import('@/lib/document-sync')
    enregistrerIci(1000)
    choisirDesign('final')
    mocks.fetchDocumentsFromSupabase.mockResolvedValue([devis(1000)])
    mocks.fetchDocumentsFromSupabase.mockImplementationOnce(async (_lignes?: unknown, surEchec?: () => void) => { surEchec?.(); return [] })
    await ouvrir(utilisateur('pro_societe'))
    const accueil = () => proprietesRecues(mocks.etat, 'TableauDeBordFinal') as unknown as ProprietesAccueilFinal
    expect(accueil().lectureDocuments).toBe('en échec')
    expect(mocks.fetchDocumentsFromSupabase).toHaveBeenCalledTimes(1)
    // Le formulaire de devis écrit d'abord dans le navigateur ; ici, son envoi n'est pas encore arrivé en base.
    enregistrerIci(1500)
    await act(async () => { accueil().relireDocuments(); await attendre(0) })
    expect(mocks.fetchDocumentsFromSupabase).toHaveBeenCalledTimes(2)
    expect(accueil().lectureDocuments).toBe('faite')
    const fusions = setSavedDocuments.mock.calls.map(([valeur]) => valeur).filter((valeur) => typeof valeur === 'function')
    expect(fusions).toHaveLength(1)
    ;(fusions[0] as (prev: unknown[]) => unknown[])([])
    // À identité égale, le dernier l'emporte.
    expect(vi.mocked(fusionnerDocumentsDeLaBase).mock.calls[0]).toEqual(['fiche-1', [], [devis(1500), devis(1000), devis(1500)], undefined])
  })

  it.each([
    ['pro_societe', 'final', true],
    ['pro_societe', 'retro', false],
    ['artisan', 'nouveau', false],
  ] as const)('%s, design %s : un écran s’ouvre en haut et prend le focus : %s', async (role, design, arrive) => {
    choisirDesign(design)
    const { container } = await ouvrir(utilisateur(role, DEMONSTRATION))
    const zone = container.querySelector('main')!
    zone.scrollTop = 240
    await aller('messages', design)
    expect([zone.scrollTop, document.activeElement === zone]).toEqual(arrive ? [0, true] : [240, false])
    expect([zone.getAttribute('tabindex'), zone.getAttribute('style')]).toEqual(arrive ? ['-1', 'outline: none;'] : [null, null])
  })

  it('design final, compte de démonstration sans fiche dont le navigateur refuse le stockage : factures lues en base', async () => {
    mocks.etat.fiche = { data: null, error: null }
    choisirDesign('final')
    const { getItem } = Storage.prototype
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, cle) {
      if (cle.startsWith('fixit_documents_')) throw new DOMException('refusé', 'SecurityError')
      return getItem.call(this, cle)
    })
    await ouvrir(utilisateur('pro_societe', DEMONSTRATION))
    expect(mocks.fetchDocumentsFromSupabase).toHaveBeenCalledTimes(1)
    expect(proprietesRecues(mocks.etat, 'TableauDeBordFinal')).toMatchObject({ lectureDocuments: 'faite' })
  })

  it('compte de démonstration sans fiche, brouillons illisibles dans le navigateur : les documents émis ne sont pas perdus', async () => {
    mocks.etat.fiche = { data: null, error: null }
    const { useBookings } = await import('@/hooks/dashboard')
    const compte = utilisateur('pro_societe', DEMONSTRATION)
    const emis = { id: 'facture-1', docNumber: 'FACT-2026-009', status: 'envoye' }
    localStorage.setItem(`fixit_documents_${compte.id}`, JSON.stringify([emis]))
    localStorage.setItem(`fixit_drafts_${compte.id}`, '[{')
    await ouvrir(compte)
    expect(useBookings(null as never, [], false).setSavedDocuments).toHaveBeenCalledWith([emis])
  })

  it('le choix fait dans Mon profil s’applique tout de suite, sans recharger la page', async () => {
    const { container } = await ouvrir(utilisateur('pro_societe'))
    act(() => { enregistrerDesignPro('retro', 'societe') })
    expect(container.querySelector('#artisan-dashboard-v5')?.className).toBe('v5-app')
    expect(container.querySelector('[data-dynamique*="V5Sidebar"]')).not.toBeNull()
    expect(container.querySelector('[data-dynamique*="MenuNouveau"]')).toBeNull()
    act(() => { enregistrerDesignPro('final', 'societe') })
    expect(container.querySelector('#artisan-dashboard-v5')?.className).toBe('v5-app dn-app dn-final')
    expect(container.querySelector('[data-dynamique*="MenuNouveau"]')).not.toBeNull()
    expect(container.querySelector('[data-dynamique*="V5Sidebar"]')).toBeNull()
  })

  it.each(['pro_societe', 'artisan'])('%s, tiroir ouvert : le voile suit le seuil du tiroir (900 px), pas celui du ☰ Rétro ; le toucher referme le menu', async (role) => {
    const { container } = await ouvrir(utilisateur(role))
    act(() => { (proprietesRecues(mocks.etat, 'EnTeteNouveau')?.ouvrirMenu as () => void)() })
    expect(proprietesRecues(mocks.etat, 'MenuNouveau')).toMatchObject({ ouvert: true })
    const voile = container.querySelector('.fixed.inset-0.z-30')
    expect(voile?.classList.contains('dn-voile-menu')).toBe(true)
    // Le « md:hidden » du Rétro le masquerait dès 768 px : tiroir ouvert sans voile entre 768 et 900 px.
    expect(voile?.classList.contains('md:hidden')).toBe(false)
    fireEvent.click(voile as Element)
    expect(proprietesRecues(mocks.etat, 'MenuNouveau')).toMatchObject({ ouvert: false })
    // jsdom n'applique pas les media queries : la règle est lue dans la feuille, au seuil du tiroir.
    const feuille = readFileSync(join(process.cwd(), 'app/(commun)/pro/dashboard/design-nouveau.css'), 'utf8').replaceAll('\r\n', '\n')
    expect(feuille).toContain('@media (width <= 900px), (max-width: 900px) {\n  /* Fermé, le tiroir')
    expect(feuille).toContain('@media (width > 900px), (min-width: 901px) { .dn-app .dn-voile-menu { display: none; } }')
    // Chaque seuil du menu est une liste : la syntaxe d'intervalle (une largeur entre 900 et 901 px est l'un ou l'autre),
    // puis sa forme classique, pour Safari avant 16.4. Jamais l'une sans l'autre.
    const sansCommentaires = feuille.replaceAll(/\/\*[\s\S]*?\*\//g, '')
    const seuils = [...sansCommentaires.matchAll(/@media ([^{]*)\{/g)].map(m => m[1].trim()).filter(q => /\b90[01]px/.test(q))
    expect(seuils.length).toBeGreaterThanOrEqual(4)
    for (const requete of seuils) {
      const parties = requete.split(', ').map(partie => partie.replace('(pointer: coarse) and ', ''))
      expect([['(width > 900px)', '(min-width: 901px)'], ['(width <= 900px)', '(max-width: 900px)']]).toContainEqual(parties)
    }
  })

  it('société BTP, gérant : agents IA en tête du menu, puis Mon profil, Modules et Aide ; pas d’espace salarié', async () => {
    await ouvrir(utilisateur('pro_societe'))
    expect(entreesDuMenuNouveau()).toEqual([...SECTIONS_AGENTS_BTP, 'settings', 'modules', 'help'])
  })

  it('société BTP, salarié de terrain : les rubriques que la matrice lui accorde, ni agents IA ni Modules', async () => {
    mocks.useModuleCategories.mockReturnValue({
      categories: [rubrique('cat-terrain', ['chantiers', 'meteo', 'pointage', 'devis'])], setCategories: () => {},
    })
    await ouvrir(droitsDe('OUVRIER'), { adresse: 'p=pointage' })
    expect(entreesDuMenuNouveau()).toEqual(['chantiers', 'meteo', 'pointage', 'espace_salarie', 'settings', 'help'])
    expect(proprietesRecues(mocks.etat, 'EnTeteNouveau')).toMatchObject({ salarieDeTerrain: true })
  })

  it('société BTP : actions rapides des modules du menu que le compte peut modifier', async () => {
    mocks.useModuleCategories.mockReturnValue({ categories: [rubrique('cat-commercial', ['devis', 'factures', 'calendar'])], setCategories: () => {} })
    await ouvrir(utilisateur('pro_societe'))
    expect(actionsProposees()).toEqual(['nouveau_devis', 'nouvelle_facture', 'nouveau_rdv'])
    cleanup()

    // Devis en lecture seule : l'entrée Devis reste au menu, l'action « Nouveau devis » n'est plus proposée.
    Object.assign(droitsSimules, { isGerant: false, proTeamRole: 'SECRETAIRE', canAccess: () => true, canWrite: (id: string) => id !== 'devis' })
    await ouvrir(utilisateur('pro_societe', { pro_team_role: 'SECRETAIRE', company_id: 'compte-gerant' }))
    expect(entreesDuMenuNouveau()).toContain('devis')
    expect(actionsProposees()).toEqual(['nouvelle_facture', 'nouveau_rdv'])
  })

  it.each([
    ['pro_societe', 'DevisFinal', 'AgendaFinal'],
    ['artisan', 'DevisSection', 'CalendarSection'],
  ])('%s, actions rapides : « Nouveau devis » ouvre les devis (%s) puis le formulaire, « Nouveau rendez-vous » l’agenda (%s) sur la création', async (role, devis, agenda) => {
    const { container } = await ouvrir(utilisateur(role))
    const { useBookings } = await import('@/hooks/dashboard') as unknown as { useBookings: () => Record<string, Mock> }
    const reservations = useBookings()
    const lancer = proprietesRecues(mocks.etat, 'EnTeteNouveau')?.lancerAction as (id: string) => void

    act(() => { lancer('nouveau_devis') })
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining(devis)])
    await waitFor(() => expect(reservations.setShowDevisForm).toHaveBeenLastCalledWith(true))
    expect(reservations.setConvertingDevis).toHaveBeenLastCalledWith(null)

    act(() => { lancer('nouveau_rdv') })
    expect(reservations.setShowNewRdv).toHaveBeenCalledWith(true)
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining(agenda)])
  })

  it.each([
    ['pro_societe', 'EditeurFinal', 'FacturesFinal'],
    ['artisan', 'DevisSection', 'FacturesSection'],
  ])('%s, « Nouveau devis » sur un devis déjà ouvert : rien n’est refermé ni remplacé ; « Nouvelle facture » ouvre les factures', async (role, ouvert, suivant) => {
    const { useBookings } = await import('@/hooks/dashboard') as unknown as { useBookings: () => Record<string, unknown> }
    const reservations = useBookings()
    reservations.showDevisForm = true
    try {
      const { container } = await ouvrir(utilisateur(role), { adresse: 'p=devis' })
      expect(sectionsAffichees(container)).toEqual([expect.stringContaining(ouvert)])
      const lancer = proprietesRecues(mocks.etat, 'EnTeteNouveau')?.lancerAction as (id: string) => void
      const setShowDevisForm = reservations.setShowDevisForm as Mock
      const setConvertingDevis = reservations.setConvertingDevis as Mock
      setShowDevisForm.mockClear()
      setConvertingDevis.mockClear()

      act(() => { lancer('nouveau_devis') })
      await act(async () => { await attendre(80) })
      expect(setShowDevisForm).not.toHaveBeenCalled()
      expect(setConvertingDevis).not.toHaveBeenCalled()
      expect(sectionsAffichees(container)).toEqual([expect.stringContaining(ouvert)])

      // Une autre action quitte l'écran, comme le menu : la facture s'ouvre, vierge.
      act(() => { lancer('nouvelle_facture') })
      expect(sectionsAffichees(container)).toEqual([expect.stringContaining(suivant)])
      await waitFor(() => expect(reservations.setShowFactureForm).toHaveBeenLastCalledWith(true))
      expect(setConvertingDevis).toHaveBeenLastCalledWith(null)
    } finally {
      delete reservations.showDevisForm
    }
  })

  it.each([
    ['pro_societe', 'EditeurFinal', 'DevisFinal'],
    ['artisan', 'FacturesSection', 'DevisSection'],
  ])('%s, « Nouvelle facture » sur une facture déjà ouverte : rien n’est refermé ni remplacé ; « Nouveau devis » ouvre les devis', async (role, ouvert, suivant) => {
    const { useBookings } = await import('@/hooks/dashboard') as unknown as { useBookings: () => Record<string, unknown> }
    const reservations = useBookings()
    reservations.showFactureForm = true
    try {
      const { container } = await ouvrir(utilisateur(role), { adresse: 'p=factures' })
      expect(sectionsAffichees(container)).toEqual([expect.stringContaining(ouvert)])
      const lancer = proprietesRecues(mocks.etat, 'EnTeteNouveau')?.lancerAction as (id: string) => void
      const setShowFactureForm = reservations.setShowFactureForm as Mock
      const setConvertingDevis = reservations.setConvertingDevis as Mock
      setShowFactureForm.mockClear()
      setConvertingDevis.mockClear()

      act(() => { lancer('nouvelle_facture') })
      await act(async () => { await attendre(80) })
      expect(setShowFactureForm).not.toHaveBeenCalled()
      expect(setConvertingDevis).not.toHaveBeenCalled()
      expect(sectionsAffichees(container)).toEqual([expect.stringContaining(ouvert)])

      // Une autre action quitte l'écran, comme le menu : le devis s'ouvre, vierge.
      act(() => { lancer('nouveau_devis') })
      expect(sectionsAffichees(container)).toEqual([expect.stringContaining(suivant)])
      await waitFor(() => expect(reservations.setShowDevisForm).toHaveBeenLastCalledWith(true))
      expect(setConvertingDevis).toHaveBeenLastCalledWith(null)
    } finally {
      delete reservations.showFactureForm
    }
  })

  it('« Saisir des heures » pas encore servie, puis Précédent et Suivant : la saisie ne se rouvre pas', async () => {
    const { container } = await ouvrir(utilisateur('pro_societe'))
    const lancer = proprietesRecues(mocks.etat, 'EnTeteNouveau')?.lancerAction as (id: string) => void
    const pointageAffiche = () => sectionsAffichees(container).some((source) => source.includes('PointageFinal'))

    act(() => { lancer('saisir_heures') })
    expect(pointageAffiche()).toBe(true)
    expect(proprietesRecues(mocks.etat, 'PointageFinal')).toMatchObject({ saisieDemandee: true })

    // Précédent avant que l'écran ait servi la demande (l'écran simulé ne la sert jamais), puis Suivant.
    window.location.search = ''
    act(() => { fireEvent.popState(window) })
    expect(pointageAffiche()).toBe(false)
    window.location.search = '?p=pointage'
    act(() => { fireEvent.popState(window) })
    expect(pointageAffiche()).toBe(true)
    expect(proprietesRecues(mocks.etat, 'PointageFinal')).toMatchObject({ saisieDemandee: false })
  })

  it('téléphone : le bouton menu de l’en-tête ouvre le menu, qui se referme de lui-même', async () => {
    await ouvrir(utilisateur('artisan'))
    act(() => { (proprietesRecues(mocks.etat, 'EnTeteNouveau')?.ouvrirMenu as () => void)() })
    expect(proprietesRecues(mocks.etat, 'MenuNouveau')).toMatchObject({ ouvert: true })
    act(() => { (proprietesRecues(mocks.etat, 'MenuNouveau')?.fermer as () => void)() })
    expect(proprietesRecues(mocks.etat, 'MenuNouveau')).toMatchObject({ ouvert: false })
  })

  it('déconnexion : « Annuler » referme la fenêtre sans rien fermer ; le menu du compte ouvre la même fenêtre', async () => {
    const { supabase } = await import('@/lib/supabase')
    const finDeSession = vi.mocked(supabase.auth.signOut)
    finDeSession.mockClear()
    const { container } = await ouvrir(utilisateur('pro_societe'))
    const fenetre = () => container.querySelector('[data-dynamique*="FenetreDeconnexion"]')
    expect(fenetre()).toBeNull()

    act(() => { (proprietesRecues(mocks.etat, 'MenuNouveau')?.demanderDeconnexion as () => void)() })
    expect(fenetre()).not.toBeNull()
    expect(proprietesRecues(mocks.etat, 'FenetreDeconnexion')).toMatchObject({ isPt: false, nomCompte: 'Société Exemple' })
    act(() => { (proprietesRecues(mocks.etat, 'FenetreDeconnexion')?.annuler as () => void)() })
    expect(fenetre()).toBeNull()
    expect(finDeSession).not.toHaveBeenCalled()

    act(() => { (proprietesRecues(mocks.etat, 'EnTeteNouveau')?.demanderDeconnexion as () => void)() })
    expect(fenetre()).not.toBeNull()
    await act(async () => { await (proprietesRecues(mocks.etat, 'FenetreDeconnexion')?.confirmer as () => Promise<void>)() })
    expect(finDeSession).toHaveBeenCalledTimes(1)
  })
})

// Agenda de la société BTP (29/11/2026) : écran à part pour la société (plusieurs agendas, rendez-vous typés,
// chantiers), l'agenda de l'artisan inchangé (règle n° 1) ; rappels montés hors de la zone centrale pour une société
// qui voit l'agenda, jamais pour l'artisan.
describe('tableau de bord — agenda de la société BTP', () => {
  it.each([
    ['final', 'AgendaFinal', 'aller'],
    ['retro', 'AgendaBtpSection', 'onNavigate'],
  ] as const)('design %s, société BTP, ?p=calendar : %s, avec la fiche et la navigation (%s)', async (design, agenda, navigation) => {
    choisirDesign(design)
    const { container } = await ouvrir(utilisateur('pro_societe'), { adresse: 'p=calendar' })
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining(agenda)])
    expect(proprietesRecues(mocks.etat, agenda)).toMatchObject({
      artisan: expect.objectContaining({ id: 'fiche-1' }), [navigation]: expect.any(Function),
    })
    expect(container.querySelector('[data-dynamique*="RappelsAgendaBtp"]')).not.toBeNull()
    expect(proprietesRecues(mocks.etat, 'RappelsAgendaBtp')).toMatchObject({ ficheId: 'fiche-1', isPt: false })
  })

  it('artisan, ?p=calendar : CalendarSection comme avant, sans rappels de l’agenda BTP', async () => {
    const { container } = await ouvrir(utilisateur('artisan'), { adresse: 'p=calendar' })
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining('CalendarSection')])
    expect(container.querySelector('[data-dynamique*="RappelsAgendaBtp"]')).toBeNull()
  })
})

// Décision de Frédéric du 02/12/2026 (« pas cohérent ») : un devis créé depuis un rendez-vous de l'Agenda BTP ne prend
// plus la date du rendez-vous comme début du chantier (« Início da obra ») ; l'agenda de l'artisan garde son comportement.
describe('devis créé depuis un rendez-vous de l\'agenda', () => {
  const RENDEZ_VOUS = { id: 'b1', booking_date: '2026-12-16', booking_time: '09:30:00', status: 'confirmed', notes: 'Client: Mme Exemple' }
  const transformation = async () => {
    const { useBookings } = await import('@/hooks/dashboard')
    return (useBookings as unknown as () => { transformBookingToDevis: Mock })().transformBookingToDevis
  }

  it.each([['final', 'AgendaFinal'], ['retro', 'AgendaBtpSection']] as const)('design %s, société BTP (%s) : la date du rendez-vous n\'est pas reprise comme début du chantier', async (design, agenda) => {
    choisirDesign(design)
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=calendar' })
    const versDevis = proprietesRecues(mocks.etat, agenda)?.transformBookingToDevis as (b: unknown) => void
    expect(versDevis).toBeTypeOf('function')
    act(() => { versDevis(RENDEZ_VOUS) })
    // Note du rendez-vous dans la langue des documents de la société (03/12/2026) : ici une fiche française.
    expect(await transformation()).toHaveBeenCalledWith(RENDEZ_VOUS, { dateDuRendezVous: false, langueDocument: 'fr' })
  })

  it('artisan (agenda de l\'artisan) : inchangé, la date du rendez-vous reste la date de prestation', async () => {
    await ouvrir(utilisateur('artisan'), { adresse: 'p=calendar' })
    const versDevis = proprietesRecues(mocks.etat, 'CalendarSection')?.transformBookingToDevis as (b: unknown) => void
    expect(versDevis).toBeTypeOf('function')
    act(() => { versDevis(RENDEZ_VOUS) })
    expect(await transformation()).toHaveBeenCalledWith(RENDEZ_VOUS, { dateDuRendezVous: true })
  })
})

// Ordre de mission reçu par la messagerie (03/12/2026, « Fait au mieux méthode pro ») : pour une société BTP, la date
// souhaitée par le donneur d'ordre n'est pas le début du chantier de son devis ; elle reste dans les notes. Artisan inchangé.
describe('devis prérempli depuis un ordre de mission', () => {
  const MISSION = { titre: 'Fuite toiture', description: 'Fuite toiture', adresse: '1 rue Exemple', contactName: 'Syndic Exemple', date_souhaitee: '2026-12-20' }
  const devisPrerempli = async () => {
    const { useBookings } = await import('@/hooks/dashboard')
    const appels = (useBookings as unknown as () => { setConvertingDevis: Mock })().setConvertingDevis.mock.calls
    return appels[appels.length - 1]?.[0] as Record<string, unknown>
  }

  it.each([
    ['final', 'MensagensFinal', 'proposerDevis'],
    ['retro', 'MessagerieArtisan', 'onProposerDevis'],
  ] as const)('design %s, société BTP (%s, %s) : pas de début du chantier, date souhaitée dans les notes', async (design, messages, geste) => {
    choisirDesign(design)
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=messages' })
    const proposer = proprietesRecues(mocks.etat, messages)?.[geste] as (m: unknown) => void
    expect(proposer).toBeTypeOf('function')
    act(() => { proposer(MISSION) })
    const devis = await devisPrerempli()
    expect(devis.prestationDate).toBe('')
    expect(devis.notes).toBe('Mission : Fuite toiture\nLieu d\'intervention : 1 rue Exemple\nDate souhaitée : 20/12/2026')
  })

  it.each([['proposerDevis', 'devis'], ['facturer', 'facture']] as const)('design final, %s : le même document prérempli, de type %s', async (geste, docType) => {
    choisirDesign('final')
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=messages' })
    const chiffrer = proprietesRecues(mocks.etat, 'MensagensFinal')?.[geste] as (m: unknown) => void
    act(() => { chiffrer(MISSION) })
    const { useBookings } = await import('@/hooks/dashboard')
    const page = (useBookings as unknown as () => { setConvertingDevis: Mock; setShowDevisForm: Mock; setShowFactureForm: Mock })()
    expect(page.setConvertingDevis.mock.lastCall?.[0]).toMatchObject({ docType, clientName: 'Syndic Exemple', prestationDate: '', interventionAddress: '1 rue Exemple' })
    expect(docType === 'devis' ? page.setShowDevisForm : page.setShowFactureForm).toHaveBeenCalledWith(true)
  })

  it.each([['calendar', 'AgendaFinal', 'openDashMessages'], ['messages', 'MensagensFinal', 'ouvrirMessagesDuRendezVous']])('design final, ?p=%s : les messages d’un rendez-vous s’ouvrent dans la fenêtre du design, une seule', async (section, ecran, geste) => {
    const ancienne = vi.fn()
    messagerieSimulee.valeur = { openDashMessages: ancienne }
    choisirDesign('final')
    await ouvrir(utilisateur('pro_societe'), { adresse: `p=${section}` })
    const rendezVous = { id: 'rdv-1' }
    act(() => { (proprietesRecues(mocks.etat, ecran)?.[geste] as (r: unknown) => void)(rendezVous) })
    const recues = proprietesRecues(mocks.etat, 'MessagesRendezVous')
    expect(recues).toMatchObject({ rendezVous, compte: 'compte-1' })
    expect(ancienne).not.toHaveBeenCalled()
  })

  it('artisan : inchangé, la date souhaitée reste la date de prestation', async () => {
    await ouvrir(utilisateur('artisan'), { adresse: 'p=messages' })
    const proposer = proprietesRecues(mocks.etat, 'MessagerieArtisan')?.onProposerDevis as (m: unknown) => void
    expect(proposer).toBeTypeOf('function')
    act(() => { proposer(MISSION) })
    const devis = await devisPrerempli()
    expect(devis.prestationDate).toBe('2026-12-20')
    // Notes de l'artisan inchangées (règle n° 1) : date longue dans la langue de l'écran.
    expect(devis.notes).toBe('Mission : Fuite toiture\nLieu d\'intervention : 1 rue Exemple\nDate souhaitée : dimanche 20 décembre 2026')
  })
})

// Langue des documents de la société, pas de l'écran (03/12/2026) : une société portugaise ouverte sur /fr reçoit une note
// de rendez-vous et des notes d'ordre de mission en portugais (visibles par son client sur le PDF).
describe('notes d\'un devis BTP prérempli : langue des documents de la société', () => {
  const RENDEZ_VOUS = { id: 'b1', booking_date: '2026-12-16', booking_time: '09:30:00', status: 'confirmed', notes: 'Client: Cliente Exemplo' }
  const MISSION = { titre: 'Fuga no telhado', description: 'Fuga no telhado', adresse: 'Rua Exemplo 1, Porto', contactName: 'Administração Exemplo', date_souhaitee: '2026-12-20' }
  const reservations = async () => {
    const { useBookings } = await import('@/hooks/dashboard')
    return (useBookings as unknown as () => { transformBookingToDevis: Mock; setConvertingDevis: Mock })()
  }

  it.each([['final', 'AgendaFinal'], ['retro', 'AgendaBtpSection']] as const)('design %s, %s : langueDocument « pt » pour une fiche portugaise sur un écran français', async (design, agenda) => {
    choisirDesign(design)
    mocks.etat.fiche = { data: { ...FICHE, language: 'pt' }, error: null }
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=calendar' })
    const versDevis = proprietesRecues(mocks.etat, agenda)?.transformBookingToDevis as (b: unknown) => void
    expect(versDevis).toBeTypeOf('function')
    act(() => { versDevis(RENDEZ_VOUS) })
    expect((await reservations()).transformBookingToDevis).toHaveBeenCalledWith(RENDEZ_VOUS, { dateDuRendezVous: false, langueDocument: 'pt' })
  })

  it.each([
    ['final', 'MensagensFinal', 'proposerDevis'],
    ['retro', 'MessagerieArtisan', 'onProposerDevis'],
  ] as const)('design %s, ordre de mission (%s, %s) : notes portugaises, date souhaitée en jj/mm/aaaa, pas de début du chantier', async (design, messages, geste) => {
    choisirDesign(design)
    mocks.etat.fiche = { data: { ...FICHE, language: 'pt' }, error: null }
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=messages' })
    const proposer = proprietesRecues(mocks.etat, messages)?.[geste] as (m: unknown) => void
    expect(proposer).toBeTypeOf('function')
    act(() => { proposer(MISSION) })
    const appels = (await reservations()).setConvertingDevis.mock.calls
    const devis = appels[appels.length - 1]?.[0] as Record<string, unknown>
    expect(devis.notes).toBe('Missão: Fuga no telhado\nLocal de intervenção: Rua Exemplo 1, Porto\nData pretendida: 20/12/2026')
    expect(devis.prestationDate).toBe('')
  })
})

describe('tableau de bord — visionneuse des photos de la messagerie (artisan et société BTP)', () => {
  const PHOTO = '/photo-essai.jpg'
  /** Fond plein écran de la visionneuse : parent de sa photo. */
  const visionneuse = (container: HTMLElement) => container.querySelector('img[alt="Photo"]')?.parentElement ?? null

  it.each([
    ['société BTP', 'pro_societe'],
    ['artisan', 'artisan'],
  ] as const)('%s : Échap la ferme alors que le focus est resté sur la page ; une autre touche ne fait rien', async (_cas, role) => {
    const fermer = vi.fn()
    messagerieSimulee.valeur = { dashMsgFullscreenImg: PHOTO, setDashMsgFullscreenImg: fermer }
    const { container } = await ouvrir(utilisateur(role))
    expect(visionneuse(container)).not.toBeNull()
    // Le clic sur la vignette ne donne le focus à rien : il reste sur la page, hors de la visionneuse.
    expect(visionneuse(container)?.contains(document.activeElement)).toBe(false)
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(fermer).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(fermer).toHaveBeenCalledWith(null)
  })

  it('ouverte puis refermée en cours de session : Échap ne la ferme que pendant qu’elle est ouverte', async () => {
    const fermer = vi.fn()
    const poser = (photo: string | null) => { messagerieSimulee.valeur = { dashMsgFullscreenImg: photo, setDashMsgFullscreenImg: fermer } }
    poser(null)
    const { container, rerender } = await ouvrir(utilisateur('artisan'))
    // Clic sur la vignette : la photo arrive à un rendu suivant, l'écouteur se pose à ce moment-là.
    poser(PHOTO)
    rerender(<DashboardPageWrapper />)
    expect(visionneuse(container)).not.toBeNull()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(fermer).toHaveBeenCalledTimes(1)
    // Refermée : l'écouteur est retiré, Échap ne la touche plus.
    poser(null)
    rerender(<DashboardPageWrapper />)
    expect(visionneuse(container)).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(fermer).toHaveBeenCalledTimes(1)
  })

  it('visionneuse fermée : Échap ne la touche pas', async () => {
    const fermer = vi.fn()
    messagerieSimulee.valeur = { dashMsgFullscreenImg: null, setDashMsgFullscreenImg: fermer }
    const { container } = await ouvrir(utilisateur('pro_societe'))
    expect(visionneuse(container)).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(fermer).not.toHaveBeenCalled()
  })

  it('elle passe au-dessus de la fenêtre de messagerie d’où elle s’ouvre, quelle que soit la feuille qui la règle', async () => {
    messagerieSimulee.valeur = { dashMsgFullscreenImg: PHOTO, setDashMsgFullscreenImg: vi.fn() }
    const { container } = await ouvrir(utilisateur('artisan'))
    const classes = visionneuse(container)?.className.split(' ') ?? []
    const niveaux = classes.filter((c) => c.startsWith('z-[') && c.endsWith(']')).map((c) => Number(c.slice(3, -1)))
    expect(niveaux).toHaveLength(1)
    // jsdom ne calcule pas l'empilement : le z-index du voile de la messagerie est lu dans les feuilles de la page.
    const dossier = 'app/(commun)/pro/dashboard'
    const feuilles = ['app/globals.css', ...readdirSync(join(process.cwd(), dossier)).filter((f) => f.endsWith('.css')).map((f) => `${dossier}/${f}`)]
    const voiles = feuilles.flatMap((chemin) => zIndexDesRegles(chemin, '.v22-modal-overlay'))
    expect(voiles).toEqual(expect.arrayContaining([1000, 200]))
    expect(niveaux[0]).toBeGreaterThan(Math.max(...voiles))
  })
})

/** z-index des règles d'une feuille dont un sélecteur se termine par `fin` (commentaires retirés, sans expression régulière). */
function zIndexDesRegles(chemin: string, fin: string): number[] {
  let css = readFileSync(join(process.cwd(), chemin), 'utf8')
  for (let debut = css.indexOf('/*'); debut >= 0; debut = css.indexOf('/*')) {
    const finCommentaire = css.indexOf('*/', debut + 2)
    css = css.slice(0, debut) + (finCommentaire < 0 ? '' : css.slice(finCommentaire + 2))
  }
  const valeurs: number[] = []
  for (const bloc of css.split('}')) {
    const ouverture = bloc.lastIndexOf('{')
    if (ouverture < 0) continue
    const selecteurs = bloc.slice(0, ouverture).split('{').pop() ?? ''
    if (!selecteurs.split(',').some((s) => s.trim().endsWith(fin))) continue
    for (const declaration of bloc.slice(ouverture + 1).split(';')) {
      const [propriete, valeur] = declaration.split(':').map((x) => x.trim())
      if (propriete === 'z-index') valeurs.push(Number(valeur))
    }
  }
  return valeurs
}
