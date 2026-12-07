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
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  fetchDocumentsFromSupabase: vi.fn(async () => []),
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
vi.mock('@/lib/i18n/context', async () => (await import('../helpers/simulations-dashboard')).moduleI18nSimule())
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: vi.fn(), info: vi.fn() } }))
vi.mock('@/hooks/dashboard', async () => (await import('../helpers/tableau-de-bord-pro-simule')).moduleHooksDashboardSimule())
vi.mock('@/hooks/useDashboardMessaging', async () => ({ useDashboardMessaging: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().useDashboardMessaging }))
vi.mock('@/hooks/useModulesConfig', async () => ({ useModulesConfig: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().useModulesConfig }))
vi.mock('@/hooks/useModuleCategories', () => ({ useModuleCategories: mocks.useModuleCategories }))
vi.mock('@/hooks/usePermissions', async () => ({ usePermissions: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().usePermissions }))
vi.mock('@/hooks/useNotifications', async () => ({ useNotifications: (await import('../helpers/tableau-de-bord-pro-simule')).hooksConfigurationSimules().useNotifications }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ prefetchBTPTables: mocks.prefetchBTPTables }))
vi.mock('@/lib/bookings-fetch', () => ({ fetchAllBookings: vi.fn(async () => ({ data: [] })) }))
// page.tsx fusionne les documents de la base par fusionnerDocumentsDeLaBase(…, optionsFusionPourRole(role)) : les deux
// fonctions sont simulées, pour qu'un cas qui rend des documents ne bute pas sur un export absent de la simulation.
vi.mock('@/lib/document-sync', () => ({
  fetchDocumentsFromSupabase: mocks.fetchDocumentsFromSupabase,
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
import { droitsSimules, proprietesRecues, remettreDroitsSimules } from '../helpers/tableau-de-bord-pro-simule'
import { canAccess, canWrite, getDefaultPermissionsForRole, type ProTeamRole } from '@/lib/permissions'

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
  return { container: (rendu as ReturnType<typeof render>).container, panneRemontee }
}

/** Composants dynamiques rendus dans la zone centrale (repères `data-dynamique` du module next/dynamic simulé). */
function sectionsAffichees(container: HTMLElement): string[] {
  const zone = container.querySelector('main')
  return zone ? [...zone.querySelectorAll('[data-dynamique]')].map((e) => e.getAttribute('data-dynamique') ?? '') : []
}

beforeEach(() => {
  vi.clearAllMocks()
  remettreDroitsSimules()
  // clearAllMocks n'efface que les appels, pas les implémentations : les deux simulations du client de la société
  // sont reposées à chaque cas, sinon un mockResolvedValue d'un cas précédent fuirait sur le suivant.
  mocks.lireTitulaireSociete.mockResolvedValue(TITULAIRE_SOCIETE)
  mocks.lireDocumentsSociete.mockResolvedValue({ ok: true, valeur: [] })
  mocks.dedupeDocsByIdentity.mockImplementation((prealables: unknown[], ajoutes: unknown[] = []) => [...prealables, ...ajoutes])
  localStorage.clear()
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
    expect(initSettingsForm).toHaveBeenCalledWith(TITULAIRE_SOCIETE.valeur.fiche, '', 'pro_societe')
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

    // Nom exporté ou module de la section rendue (le texte complet du chargeur est long).
    const noms = () => sectionsAffichees(container).map((s) => s.match(/mod\.(\w+)/)?.[1] ?? s.match(/dashboard\/(\w+)/)?.[1] ?? s)
    await waitFor(() => expect(noms()).toEqual(['HomeSection']))
    expect(replaceState).toHaveBeenCalledWith(expect.anything(), '', '/fr/pro/dashboard')
    expect(pushState).not.toHaveBeenCalled()
  })

  it('section BTP connue (?p=chantiers) : affichée telle quelle, adresse inchangée', async () => {
    const { container } = await ouvrir(utilisateur('pro_societe'), { adresse: 'p=chantiers' })

    expect(sectionsAffichees(container)).toEqual([expect.stringContaining('ChantiersBTPV2')])
    expect(replaceState).not.toHaveBeenCalled()
    expect(pushState).not.toHaveBeenCalled()
  })

  it('lien interne vers une section inconnue : l’accueil s’affiche, l’entrée ajoutée mène à l’accueil', async () => {
    const { container } = await ouvrir(utilisateur('pro_societe'))
    const navigateTo = proprietesRecues(mocks.etat, 'V5Sidebar')?.navigateTo as (page: string) => void
    expect(navigateTo).toBeTypeOf('function')

    act(() => { navigateTo('tarifs') })

    await waitFor(() => expect(replaceState).toHaveBeenCalledWith(expect.anything(), '', '/fr/pro/dashboard'))
    expect(pushState).toHaveBeenCalledTimes(1)
    expect(pushState).toHaveBeenCalledWith(expect.anything(), '', '/fr/pro/dashboard?p=tarifs')
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining('HomeSection')])
  })

  it('artisan : adresse de section inconnue, ni redirection ni remplacement d’adresse (comme avant)', async () => {
    const { container } = await ouvrir(utilisateur('artisan'), { adresse: 'p=facture' })

    expect(sectionsAffichees(container)).toEqual([])
    expect(replaceState).not.toHaveBeenCalled()
    expect(pushState).not.toHaveBeenCalled()
  })
})

const ECRANS_BTP: Array<[string, string, string]> = [
  ['equipes', 'EquipesBTPV2', 'Erreur dans les équipes'],
  ['chantiers', 'ChantiersBTPV2', 'Erreur dans les chantiers'],
  ['gantt', 'GanttSection', 'Erreur dans le planning Gantt'],
  ['situations', 'SituationsTravaux', 'Erreur dans les situations de travaux'],
  ['garanties', 'RetenuesGarantieSection', 'Erreur dans les retenues de garantie'],
  ['pointage', 'PointageGeoSection', 'Erreur dans le pointage'],
  ['sous_traitance', 'SousTraitanceDC4Section', 'Erreur dans la sous-traitance'],
  ['rentabilite', 'RentabiliteChantierSection', 'Erreur dans la rentabilité'],
  ['compta_btp', 'ComptaBTPSection', 'Erreur dans la comptabilité IA'],
  ['sous_traitance_offres', 'SousTraitanceOffresSection', 'Erreur dans le recrutement de sous-traitants'],
  ['dpgf', 'DPGFSection', 'Erreur dans les appels d’offres'],
  // Écrans partagés avec l'artisan (et Canal Pro, ouvert à la société par son adresse).
  ['messages', 'MessagerieArtisan', 'Erreur dans la messagerie'],
  ['wallet', 'WalletConformiteSection', 'Erreur dans la conformité'],
  ['portfolio', 'CarnetDeVisiteSection', 'Erreur dans les références'],
  ['photos_chantier', 'PhotosChantierSection', 'Erreur dans les photos de chantier'],
  ['help', 'AideSection', 'Erreur dans l’aide'],
  ['canal', 'CanalProSection', 'Erreur dans le Canal Pro'],
]

// Décision du 25/11/2026 : un salarié de terrain n'ouvre que la météo, ses chantiers et le pointage (plus son profil et
// l'aide). Les sections hors matrice des droits (Modules, Portail client…) lui restent fermées, même par l'adresse ;
// elles restent ouvertes aux postes de bureau (la secrétaire), comme avant.
describe('tableau de bord BTP — ce qu’un salarié ouvre par l’adresse', () => {
  const droitsDe = (role: ProTeamRole) => {
    const droits = getDefaultPermissionsForRole(role)
    Object.assign(droitsSimules, {
      permissions: droits, isGerant: false, proTeamRole: role,
      canAccess: (id: string) => canAccess(droits, id), canWrite: (id: string) => canWrite(droits, id),
    })
    return utilisateur('pro_societe', { pro_team_role: role, company_id: 'compte-gerant' })
  }
  const remplaceePar = (section: string) =>
    expect(replaceState).toHaveBeenCalledWith(expect.anything(), '', expect.stringContaining(`p=${section}`))

  it.each(['modules', 'portail_client', 'devis', 'home'])('salarié de terrain, ?p=%s : renvoyé sur le pointage', async (section) => {
    await ouvrir(droitsDe('CHEF_CHANTIER'), { adresse: `p=${section}` })
    await waitFor(() => remplaceePar('pointage'))
  })

  it.each([
    ['pointage', 'PointageGeoSection'],
    ['chantiers', 'ChantiersBTPV2'],
    ['meteo', 'MeteoChantierSection'],
    ['settings', 'SettingsSection'],
    ['help', 'AideSection'],
  ])('salarié de terrain, ?p=%s : %s affiché, adresse inchangée', async (section, ecran) => {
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

  it('salarié de terrain : menu réduit, chantiers en consultation, météo sans import ni invitation à créer, sans Fixy', async () => {
    const { container } = await ouvrir(droitsDe('CONDUCTEUR_TRAVAUX'), { adresse: 'p=chantiers' })
    expect(proprietesRecues(mocks.etat, 'ChantiersBTPV2')).toMatchObject({ lectureSeule: true })
    expect(proprietesRecues(mocks.etat, 'V5Sidebar')).toMatchObject({ salarieDeTerrain: true })
    expect(container.querySelector('[data-dynamique*="AiChatBot"]')).toBeNull()
    cleanup()
    await ouvrir(droitsDe('CONDUCTEUR_TRAVAUX'), { adresse: 'p=meteo' })
    expect(proprietesRecues(mocks.etat, 'MeteoChantierSection')).toMatchObject({ importDevis: false, gestionChantiers: false })
  })

  // « Mon espace salarié » (04/12/2026) : ouvert à tout sous-compte, même rechargé par son adresse ; fermé au gérant.
  it.each(['OUVRIER', 'SECRETAIRE'] as const)('%s, ?p=espace_salarie : son espace affiché, adresse inchangée', async (role) => {
    const { container } = await ouvrir(droitsDe(role), { adresse: 'p=espace_salarie' })
    await attendre(30)
    expect(replaceState).not.toHaveBeenCalled()
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining('EspaceSalarieSection')])
    expect(proprietesRecues(mocks.etat, 'V5Sidebar')).toMatchObject({ espaceSalarie: true })
  })

  it('rôle pas encore lu (premier rendu de usePermissions), ?p=espace_salarie : aucun renvoi', async () => {
    // Comme le vrai hook au premier rendu : rôle vide, que isGerant compte comme gérant.
    Object.assign(droitsSimules, { isGerant: true, proTeamRole: null, loading: false })
    await ouvrir(utilisateur('pro_societe', { pro_team_role: 'OUVRIER', company_id: 'compte-gerant' }), { adresse: 'p=espace_salarie' })
    await attendre(30)
    expect(replaceState).not.toHaveBeenCalled()
  })

  it('compte de la société, ?p=espace_salarie : retour à l’accueil, sans entrée de menu', async () => {
    Object.assign(droitsSimules, { isGerant: true, proTeamRole: 'GERANT' })
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=espace_salarie' })
    await waitFor(() => expect(replaceState).toHaveBeenCalledWith(expect.anything(), '', '/fr/pro/dashboard'))
    expect(proprietesRecues(mocks.etat, 'V5Sidebar')).toMatchObject({ espaceSalarie: false })
  })

  it('secrétaire, ?p=modules : ouvert comme avant, menu complet, Fixy présent', async () => {
    const { container } = await ouvrir(droitsDe('SECRETAIRE'), { adresse: 'p=modules' })
    await attendre(30)
    expect(replaceState).not.toHaveBeenCalled()
    expect(proprietesRecues(mocks.etat, 'V5Sidebar')).toMatchObject({ salarieDeTerrain: false })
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

  it('compte de la société : chantiers modifiables, météo complète', async () => {
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=chantiers' })
    expect(proprietesRecues(mocks.etat, 'ChantiersBTPV2')).toMatchObject({ lectureSeule: false })
    expect(proprietesRecues(mocks.etat, 'V5Sidebar')).toMatchObject({ salarieDeTerrain: false })
    cleanup()
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=meteo' })
    expect(proprietesRecues(mocks.etat, 'MeteoChantierSection')).toMatchObject({ importDevis: true, gestionChantiers: true })
  })
})

describe('tableau de bord BTP — une panne d’écran reste dans son écran', () => {
  it.each(ECRANS_BTP)('%s : panne de %s → « %s », menu et en-tête toujours affichés', async (section, composant, titre) => {
    const { container, panneRemontee } = await ouvrir(utilisateur('pro_societe'), { adresse: `p=${section}`, sectionQuiPlante: composant })

    expect(panneRemontee).toBeUndefined()
    await waitFor(() => expect(screen.getByText(titre)).toBeInTheDocument())
    expect(container.querySelector('#artisan-dashboard-v5')).not.toBeNull()
    expect(container.querySelector('[data-dynamique*="V5Sidebar"]')).not.toBeNull()
    expect(container.querySelector('[data-dynamique*="V5Header"]')).not.toBeNull()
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
    const { loadCalendarData } = hooks.useAvailability() as { loadCalendarData: HookEspion }
    return { useAbsences: hooks.useAbsences, loadCalendarData }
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
})

// « Validation automatique des RDV » de Mon profil (07/12/2026) : un compte invité sans fiche à lui la change sur la
// fiche de sa société, que le serveur n'écrit qu'avec le module `settings` en FULL. La page passe la règle
// (peutChangerValidationAuto, lib/permissions.ts) à Mon profil, qui ne propose plus l'interrupteur sans ce droit.
describe('tableau de bord — « Validation automatique des RDV » de Mon profil', () => {
  /** Droits par défaut du rôle, ceux que usePermissions donne avant les dérogations du gérant. */
  const droitsDuRole = (role: ProTeamRole) => {
    const droits = getDefaultPermissionsForRole(role)
    Object.assign(droitsSimules, {
      permissions: droits, isGerant: role === 'GERANT', proTeamRole: role,
      canAccess: (id: string) => canAccess(droits, id), canWrite: (id: string) => canWrite(droits, id),
    })
  }
  const proposee = () => proprietesRecues(mocks.etat, 'SettingsSection')?.validationAutoModifiable

  it.each([
    ['OUVRIER', false],
    ['CHEF_CHANTIER', false],
    ['CONDUCTEUR_TRAVAUX', false],
    ['COMPTABLE', false],
    ['SECRETAIRE', true],
    ['GERANT', true],
  ] as const)('invité %s sans fiche à lui, ?p=settings : interrupteur proposé → %s', async (role, attendu) => {
    mocks.etat.fiche = { data: null, error: AUCUNE_LIGNE }
    droitsDuRole(role)
    await ouvrir(utilisateur('pro_societe', { pro_team_role: role, company_id: 'compte-gerant' }), { adresse: 'p=settings' })
    await waitFor(() => expect(proposee()).toBe(attendu))
  })

  // Droits simulés vides (ceux de beforeEach) : seule la fiche à lui fait proposer l'interrupteur.
  it.each([
    ['gérant titulaire', utilisateur('pro_societe')],
    ['invité qui a sa propre fiche', utilisateur('pro_societe', SALARIE_INVITE)],
    ['artisan', utilisateur('artisan')],
  ])('%s, ?p=settings : interrupteur proposé', async (_cas, compte) => {
    await ouvrir(compte, { adresse: 'p=settings' })
    await waitFor(() => expect(proposee()).toBe(true))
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

  const seDeconnecter = async () => {
    await act(async () => { await (proprietesRecues(mocks.etat, 'V5Sidebar')?.handleLogout as () => Promise<void>)() })
  }

  it('déconnexion d’une société BTP : les alertes programmées sur le téléphone sont annulées, avant la fin de session', async () => {
    mocks.annulerAlertes.mockClear()
    const { supabase } = await import('@/lib/supabase')
    const { annulerNotification } = await import('@/lib/notifications')
    const finDeSession = vi.mocked(supabase.auth.signOut)
    finDeSession.mockClear()
    let finirAnnulation: () => void = () => {}
    mocks.annulerAlertes.mockImplementationOnce(() => new Promise<void>(r => { finirAnnulation = r }))
    await ouvrir(utilisateur('pro_societe'))
    let deconnexion: Promise<void> = Promise.resolve()
    await act(async () => { deconnexion = (proprietesRecues(mocks.etat, 'V5Sidebar')?.handleLogout as () => Promise<void>)() })
    expect(mocks.annulerAlertes).toHaveBeenCalledWith(annulerNotification)
    // Tant que l'annulation n'est pas finie, la session n'est pas fermée.
    expect(finDeSession).not.toHaveBeenCalled()
    await act(async () => { finirAnnulation(); await deconnexion })
    expect(finDeSession).toHaveBeenCalledTimes(1)
  })

  it('déconnexion d’un artisan : rien n’est annulé (règle n° 1)', async () => {
    mocks.annulerAlertes.mockClear()
    await ouvrir(utilisateur('artisan'))
    expect(proprietesRecues(mocks.etat, 'V5Sidebar')).toBeDefined()
    await seDeconnecter()
    expect(mocks.annulerAlertes).not.toHaveBeenCalled()
  })
})

// Agenda de la société BTP (29/11/2026) : écran à part pour la société (plusieurs agendas, rendez-vous typés,
// chantiers), l'agenda de l'artisan inchangé (règle n° 1) ; rappels montés hors de la zone centrale pour une société
// qui voit l'agenda, jamais pour l'artisan.
describe('tableau de bord — agenda de la société BTP', () => {
  it('société BTP, ?p=calendar : AgendaBtpSection, avec la fiche et la navigation', async () => {
    const { container } = await ouvrir(utilisateur('pro_societe'), { adresse: 'p=calendar' })
    expect(sectionsAffichees(container)).toEqual([expect.stringContaining('AgendaBtpSection')])
    expect(proprietesRecues(mocks.etat, 'AgendaBtpSection')).toMatchObject({
      artisan: expect.objectContaining({ id: 'fiche-1' }), onNavigate: expect.any(Function),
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

  it('société BTP (Agenda BTP) : la date du rendez-vous n\'est pas reprise comme début du chantier', async () => {
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=calendar' })
    const versDevis = proprietesRecues(mocks.etat, 'AgendaBtpSection')?.transformBookingToDevis as (b: unknown) => void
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

  it('société BTP : pas de début du chantier, date souhaitée dans les notes', async () => {
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=messages' })
    const proposer = proprietesRecues(mocks.etat, 'MessagerieArtisan')?.onProposerDevis as (m: unknown) => void
    expect(proposer).toBeTypeOf('function')
    act(() => { proposer(MISSION) })
    const devis = await devisPrerempli()
    expect(devis.prestationDate).toBe('')
    expect(devis.notes).toBe('Mission : Fuite toiture\nLieu d\'intervention : 1 rue Exemple\nDate souhaitée : 20/12/2026')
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

  it('Agenda BTP : langueDocument « pt » pour une fiche portugaise sur un écran français', async () => {
    mocks.etat.fiche = { data: { ...FICHE, language: 'pt' }, error: null }
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=calendar' })
    const versDevis = proprietesRecues(mocks.etat, 'AgendaBtpSection')?.transformBookingToDevis as (b: unknown) => void
    expect(versDevis).toBeTypeOf('function')
    act(() => { versDevis(RENDEZ_VOUS) })
    expect((await reservations()).transformBookingToDevis).toHaveBeenCalledWith(RENDEZ_VOUS, { dateDuRendezVous: false, langueDocument: 'pt' })
  })

  it('ordre de mission : notes portugaises, date souhaitée en jj/mm/aaaa, pas de début du chantier', async () => {
    mocks.etat.fiche = { data: { ...FICHE, language: 'pt' }, error: null }
    await ouvrir(utilisateur('pro_societe'), { adresse: 'p=messages' })
    const proposer = proprietesRecues(mocks.etat, 'MessagerieArtisan')?.onProposerDevis as (m: unknown) => void
    expect(proposer).toBeTypeOf('function')
    act(() => { proposer(MISSION) })
    const appels = (await reservations()).setConvertingDevis.mock.calls
    const devis = appels[appels.length - 1]?.[0] as Record<string, unknown>
    expect(devis.notes).toBe('Missão: Fuga no telhado\nLocal de intervenção: Rua Exemplo 1, Porto\nData pretendida: 20/12/2026')
    expect(devis.prestationDate).toBe('')
  })
})
