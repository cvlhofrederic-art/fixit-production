/**
 * Écran mobile du pro (app/(commun)/pro/mobile/page.tsx, que l'appli Vitfix Pro affiche aussi) monté sous jsdom, pour
 * les bancs qui l'éprouvent par la page entière (tests/mobile/*-ecran-mobile.test.tsx) : le test pose ces modules par
 * vi.doMock, puis importe la page.
 * - Client Supabase. Lectures du chargement : la fiche du compte (`select(SELECT_PROPRE_FICHE).eq('user_id', …).single()`) et ses
 *   prestations (`select('*').eq(…)` attendu tel quel : `banc.prestations`, vide au départ). Écritures notées dans
 *   `banc.ecritures` :
 *   `update(valeur).eq(colonne, id).select(colonnes)`, dont la réponse (`{ data, error, status }`, comme postgrest-js)
 *   vient de `banc.reponseEcriture` ; `insert(valeur).select().single()`, qui rend la ligne écrite avec l'identifiant
 *   `ligne-creee`, comme la base, sauf si le test pose `banc.refusCreation`.
 * - Notification reçue en direct : `banc.notifier(ligne)`.
 * - Rendez-vous : `banc.reservations`. Devis et factures de la base : `banc.lireDocuments`. Vides au départ.
 * - Sections chargées par next/dynamic : toutes remplacées par `section`, que le test réduit à ce qu'il éprouve.
 */
import type { ComponentType } from 'react'
import { vi, type Mock } from 'vitest'

export interface BancEcranMobile {
  fiche: { id: string; user_id: string; company_name: string; auto_accept: boolean; legal_form?: string; language?: string }
  prestations: Record<string, unknown>[]
  ecritures: Record<string, unknown>[]
  reponseEcriture: Mock
  /** Texte rédigé du rapport d'une intervention (`bookings.rapport_ia_texte_brut`), lu par `.maybeSingle()`. */
  rapport?: { address?: string; rapport_ia_texte_brut: string; rapport_ia_source: string; rapport_ia_genere_le: string | null }
  /** Réponse d'une création que la base refuse. */
  refusCreation?: { data: null; error: { message: string }; status: number }
  notifier: (ligne: Record<string, unknown>) => void
  reservations: Record<string, unknown>[]
  lireDocuments: Mock
  toastError: Mock
  toastWarning: Mock
  toastSuccess: Mock
  locale: string
  /** Texte d'une clé : la clé elle-même au départ ; `lireVraisTextes(banc, langue)` pose le dictionnaire. */
  t: (cle: string, defaut?: string) => string
}

export function creerBancEcranMobile(): BancEcranMobile {
  return {
    fiche: { id: 'fiche-artisan', user_id: 'compte-artisan', company_name: 'Atelier Test', auto_accept: false },
    prestations: [],
    ecritures: [],
    reponseEcriture: vi.fn(),
    notifier: () => undefined,
    reservations: [],
    lireDocuments: vi.fn(async () => []),
    toastError: vi.fn(),
    toastWarning: vi.fn(),
    toastSuccess: vi.fn(),
    locale: 'fr',
    t: (cle) => cle,
  }
}

/** Met l'écran dans une langue, avec les textes de son dictionnaire. */
export async function lireVraisTextes(banc: BancEcranMobile, langue: 'fr' | 'pt'): Promise<void> {
  const { traducteurPour } = await vi.importActual<typeof import('@/lib/i18n/context')>('@/lib/i18n/context')
  banc.locale = langue
  banc.t = traducteurPour(langue)
}

/** Modules que la page importe, simulés et rangés par chemin d'import, pour vi.doMock. */
export function simulationsEcranMobile(banc: BancEcranMobile, section: ComponentType<never>): Record<string, () => object> {
  const canal = {
    on: (_type: string, _filtre: unknown, recevoir: (evenement: { new: Record<string, unknown> }) => void) => {
      banc.notifier = (ligne) => recevoir({ new: ligne })
      return canal
    },
  }
  const lecture = (table: string) => Object.assign(Promise.resolve({ data: table === 'services' ? banc.prestations : [], error: null }), {
    single: async () => ({ data: table === 'profiles_artisan' ? { ...banc.fiche } : null, error: null }),
    maybeSingle: async () => ({ data: table === 'bookings' ? banc.rapport ?? null : null, error: null }),
  })
  const miseAJour = (table: string, valeur: unknown) => ({
    eq: (colonne: string, id: unknown) => ({
      select: (colonnes: string) => {
        banc.ecritures.push({ table, valeur, filtre: { [colonne]: id }, colonnes })
        return banc.reponseEcriture()
      },
    }),
  })
  const insertion = (table: string, valeur: Record<string, unknown>) => ({
    select: () => ({
      single: async () => {
        banc.ecritures.push({ table, valeur })
        return banc.refusCreation ?? { data: { id: 'ligne-creee', ...valeur }, error: null }
      },
    }),
  })
  const supabase = {
    auth: { getSession: async () => ({ data: { session: { user: { id: banc.fiche.user_id }, access_token: 'jeton-de-test' } } }) },
    channel: () => canal,
    removeChannel: () => undefined,
    from: (table: string) => ({
      select: () => ({ eq: () => lecture(table) }),
      update: (valeur: unknown) => miseAJour(table, valeur),
      insert: (valeur: Record<string, unknown>) => insertion(table, valeur),
    }),
  }
  return {
    '@/lib/supabase': () => ({ supabase }),
    sonner: () => ({ toast: { error: banc.toastError, success: banc.toastSuccess, warning: banc.toastWarning } }),
    'next/navigation': () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }),
    'next/image': () => ({ default: () => null }),
    '@/lib/i18n/context': () => ({ useTranslation: () => ({ t: banc.t, locale: banc.locale }) }),
    '@/lib/bookings-fetch': () => ({ fetchAllBookings: async () => ({ data: banc.reservations }) }),
    '@/lib/document-sync': () => ({ fetchDocumentsFromSupabase: banc.lireDocuments }),
    '@/lib/realtime-reconnect': () => ({ subscribeWithReconnect: () => undefined }),
    'next/dynamic': () => ({ default: () => section }),
  }
}
