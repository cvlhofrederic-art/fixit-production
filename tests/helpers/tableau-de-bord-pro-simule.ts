/**
 * Tableau de bord pro (app/(commun)/pro/dashboard/page.tsx) monté sous jsdom au-delà de son écran de chargement :
 * - lecture de la fiche société (`profiles_artisan … .single()`) pilotée par le test ;
 * - hooks du tableau de bord neutralisés, avec des fonctions espionnes stables (mêmes objets à chaque rendu) ;
 * - sections, barres et assistant chargés par next/dynamic remplacés par des composants vides — ou par un composant
 *   qui plante au rendu, pour éprouver les filets d'erreur (`sectionQuiPlante` : fragment de son chemin d'import).
 * À appeler depuis une fabrique de vi.mock, par import dynamique (comme tests/helpers/simulations-dashboard.ts).
 */
import { createElement } from 'react'
import { vi } from 'vitest'

export interface EtatTableauDeBordSimule {
  /** Réponse de la lecture de la fiche société. */
  fiche: { data: unknown; error: unknown }
  /** Fragment du chemin d'import de la section (next/dynamic) qui doit planter au rendu ; null : aucune. */
  sectionQuiPlante: string | null
  /** Paramètres d'adresse de la page (ex. `p=chantiers`). */
  recherche: string
  /** Dernières propriétés reçues par chaque composant chargé par next/dynamic, rangées par son chargeur. */
  proprietes?: Map<string, Record<string, unknown>>
}

/**
 * `supabase.from` simulé : fiche société lue dans l'état, autres lectures et mises à jour vides. Comme le vrai client,
 * une requête s'attend directement (`await`, `.then()`) : chacune est ici une vraie promesse, augmentée de `single()`
 * pour la lecture (pas d'objet maison portant `then`).
 */
export function fromSimule(etat: EtatTableauDeBordSimule) {
  return vi.fn((table: string) => ({
    select: () => ({
      eq: () => Object.assign(Promise.resolve({ data: [], error: null }), {
        single: async () => (table === 'profiles_artisan' ? etat.fiche : { data: null, error: null }),
      }),
    }),
    // La page lance la mise à jour de last_seen_at par un `.then()` sans argument.
    update: () => ({ eq: () => Promise.resolve({ data: null, error: null }) }),
  }))
}

/**
 * Module next/dynamic simulé : chaque composant rend un repère vide `data-dynamique` portant le texte de son chargeur
 * (chemin d'import, nom exporté), sauf celui dont le chargeur contient `sectionQuiPlante`, qui plante au rendu.
 */
export function moduleDynamicSimule(etat: EtatTableauDeBordSimule) {
  return {
    default: (chargeur: () => unknown) => {
      const source = String(chargeur)
      return function ComposantDynamiqueSimule(props: Record<string, unknown>) {
        etat.proprietes?.set(source, props)
        if (etat.sectionQuiPlante && source.includes(etat.sectionQuiPlante)) throw new Error('panne simulée de la section')
        return createElement('div', { 'data-dynamique': source })
      }
    },
  }
}

/**
 * Composant que la page importe directement (sans next/dynamic), simulé de la même façon : repère vide
 * `data-dynamique` portant son nom, dernières propriétés rangées sous ce nom (lisibles par proprietesRecues).
 */
export function moduleComposantSimule(etat: EtatTableauDeBordSimule, nom: string) {
  return {
    default: function ComposantSimule(props: Record<string, unknown>) {
      etat.proprietes?.set(nom, props)
      return createElement('div', { 'data-dynamique': nom })
    },
  }
}

/** Dernières propriétés reçues par le composant dynamique dont le chargeur contient `fragment`. */
export function proprietesRecues(etat: EtatTableauDeBordSimule, fragment: string): Record<string, unknown> | undefined {
  for (const [source, props] of etat.proprietes ?? []) if (source.includes(fragment)) return props
  return undefined
}

/** Module next/navigation simulé : adresse lue dans l'état, navigation du routeur enregistrée par `push`. */
export function moduleNavigationSimule(etat: EtatTableauDeBordSimule, push: (url: string) => void) {
  return {
    useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
    usePathname: () => '/fr/pro/dashboard',
    useSearchParams: () => new URLSearchParams(etat.recherche),
  }
}

/** Module @/hooks/dashboard simulé : états vides, fonctions espionnes, mêmes objets à chaque rendu. */
export function moduleHooksDashboardSimule() {
  const services = { services: [], setServices: vi.fn() }
  const absences = { absences: [], setAbsences: vi.fn() }
  const disponibilites = { setDayServices: vi.fn(), setAutoAccept: vi.fn(), loadCalendarData: vi.fn(async () => []) }
  const calendrier = {}
  const reglages = { initSettingsForm: vi.fn() }
  const reservations = {
    bookings: [], setBookings: vi.fn(), savedDocuments: [], setSavedDocuments: vi.fn(),
    pendingBookings: [], completedBookings: [], totalRevenue: 0,
    setShowDevisForm: vi.fn(), setShowFactureForm: vi.fn(), setConvertingDevis: vi.fn(),
    // Fenêtre « nouveau rendez-vous » de l'agenda (ouverte par l'accueil et par la recherche rapide du nouveau design).
    showNewRdv: false, setShowNewRdv: vi.fn(),
    autoAddClientFromBooking: vi.fn(), transformBookingToDevis: vi.fn(), convertDevisToFacture: vi.fn(),
  }
  return {
    useServices: () => services,
    // Espions : un banc peut lire avec quels identifiants la page monte l'agenda (compte, fiche affichée).
    useAbsences: vi.fn((..._args: unknown[]) => absences),
    useAvailability: vi.fn((..._args: unknown[]) => disponibilites),
    useCalendar: () => calendrier,
    useSettings: () => reglages,
    useBookings: () => reservations,
  }
}

/**
 * Droits d'équipe simulés (usePermissions) : le compte de la société par défaut. Un test peut les changer pour monter
 * le tableau de bord d'un salarié ; remettreDroitsSimules() (beforeEach) les rend au compte de la société.
 */
export const droitsSimules = {
  permissions: {} as Record<string, string>,
  isGerant: true,
  proTeamRole: null as string | null,
  /** Dérogations du gérant en cours de lecture (usePermissions) : la garde des sections attend leur réponse. */
  loading: false,
  canAccess: (_module: string) => true,
  canWrite: (_module: string) => true,
}

export function remettreDroitsSimules(): void {
  Object.assign(droitsSimules, {
    permissions: {}, isGerant: true, proTeamRole: null, loading: false, canAccess: () => true, canWrite: () => true,
  })
}

/** Derniers rappels passés à useNotifications par la page : ce qu'elle transmet au hook (société BTP ou non…). */
export const rappelsNotifications: { derniers: Record<string, unknown> | null } = { derniers: null }

/**
 * Messagerie du tableau de bord simulée (useDashboardMessaging) : vide par défaut, même objet à chaque rendu. Un cas
 * peut y poser la visionneuse des photos (dashMsgFullscreenImg et son setter) ; remettreMessagerieSimulee la vide.
 */
export const messagerieSimulee: { valeur: Record<string, unknown> } = { valeur: {} }

export function remettreMessagerieSimulee(): void {
  messagerieSimulee.valeur = {}
}

/** Hooks de configuration et d'équipe simulés : mêmes objets à chaque rendu. */
export function hooksConfigurationSimules() {
  const modules = { ALL_MODULES: [], modulesConfig: [], isModuleEnabled: () => true }
  const permissions = droitsSimules
  const notifications = {
    notifications: [], setNotifications: vi.fn(), showNotifDropdown: false, setShowNotifDropdown: vi.fn(),
    unreadNotifCount: 0, setUnreadNotifCount: vi.fn(), unreadMsgCount: 0, refreshUnreadMsgCount: vi.fn(),
  }
  return {
    useModulesConfig: () => modules,
    usePermissions: () => permissions,
    useNotifications: (_userId?: unknown, _artisanId?: unknown, rappels?: Record<string, unknown>) => {
      rappelsNotifications.derniers = rappels ?? null
      return notifications
    },
    useDashboardMessaging: () => messagerieSimulee.valeur,
  }
}
