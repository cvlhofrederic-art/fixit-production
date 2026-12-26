/**
 * Ce qui entoure l'écran Rapports et son hook dans leurs essais : session, écritures directes de l'artisan dans la base,
 * routes lues et appelées. À utiliser dans une fabrique vi.mock asynchrone, comme tests/helpers/mocks-formulaires-devis.ts :
 *   vi.mock('@/lib/supabase', async () => (await import('../helpers/ecran-rapports-simule')).supabaseRapports())
 * Données fictives.
 */
import { act } from '@testing-library/react'
import { vi } from 'vitest'
import type { Artisan } from '@/lib/types'

export const UUID_A = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
export const UUID_B = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e'
/** Instant des essais : le numéro, la date et l'identifiant d'un nouveau rapport en dépendent. */
export const MAINTENANT = new Date('2026-11-15T10:00:00Z')
export const ID_NOUVEAU = `rap_${MAINTENANT.getTime()}`

export const FICHE = {
  id: 'fiche-exemple', user_id: 'compte-exemple', company_name: 'Nom de la fiche', phone: '0100000000', email: 'fiche@example.test',
} as Artisan
export const CLE_RAPPORTS = 'fixit_rapports_fiche-exemple'

/** Rapport déjà rangé dans le navigateur, complété ou changé par `champs`. */
export const rapportRange = (champs: Record<string, unknown>) => ({
  rapportNumber: 'RAP-2026-001', clientName: 'Mme Exemple', interventionDate: '2026-11-02', startTime: '09:00', endTime: '11:30',
  motif: 'Fuite', travaux: ['Dépose'], materiaux: [], status: 'termine', ...champs,
})
export const ranger = (...rapports: unknown[]) => localStorage.setItem(CLE_RAPPORTS, JSON.stringify(rapports))
export const ranges = () => JSON.parse(localStorage.getItem(CLE_RAPPORTS) ?? '[]') as Array<Record<string, unknown>>

/** Écritures directes dans la base (artisan seulement), dans l'ordre. */
export const ecrituresDirectes: Array<[action: 'insert' | 'upsert' | 'delete', table: string, contenu: unknown]> = []
/** Session du navigateur ; `connecte` à faux : personne n'est connecté. */
export const session = { connecte: true }

export const supabaseRapports = () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: session.connecte ? { access_token: 'jeton-de-test' } : null } }) },
    from: (table: string) => ({
      insert: async (ligne: unknown) => { ecrituresDirectes.push(['insert', table, ligne]) },
      upsert: async (ligne: unknown) => { ecrituresDirectes.push(['upsert', table, ligne]) },
      delete: () => ({ eq: async (_colonne: string, id: string) => { ecrituresDirectes.push(['delete', table, id]) } }),
    }),
  },
})

/** Réponse d'une route : son corps, un refus du serveur (500) ou une coupure du réseau. */
type Reponse = object | 'refus' | 'coupure'
export interface Routes {
  /** GET /api/btp?table=rapports. */
  rapports: Reponse
  /** POST /api/btp. */
  ecriture: Reponse
  photos: Reponse
  societe: Reponse
  client: Reponse
}
const ADRESSES: ReadonlyArray<[debut: string, route: keyof Routes]> = [
  ['GET /api/btp?table=rapports', 'rapports'], ['POST /api/btp', 'ecriture'], ['GET /api/artisan-photos?', 'photos'],
  ['GET /api/artisan-company?', 'societe'], ['GET /api/artisan-clients?', 'client'],
]

/** Simule les routes (sans réponse donnée : rien à lire). Rend les appels reçus, dans l'ordre : « GET /api/… », corps envoyé. */
export function simulerRoutes(reponses: Partial<Routes> = {}): Array<[appel: string, corps?: unknown]> {
  const appels: Array<[string, unknown?]> = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const appel = `${init.method ?? 'GET'} ${url}`
    appels.push(init.body ? [appel, JSON.parse(String(init.body))] : [appel])
    const route = ADRESSES.find(([debut]) => appel.startsWith(debut))?.[1]
    const reponse = (route && reponses[route]) ?? {}
    if (reponse === 'coupure') throw new TypeError('Failed to fetch')
    return reponse === 'refus' ? Response.json({ error: 'refusé' }, { status: 500 }) : Response.json(reponse)
  }))
  return appels
}

/** Départ de chaque essai : stockage vide, session ouverte, routes sans contenu, horloge figée, console muette. */
export function preparerRapports(): void {
  localStorage.clear()
  ecrituresDirectes.length = 0
  session.connecte = true
  vi.useFakeTimers({ toFake: ['Date'], now: MAINTENANT })
  simulerRoutes()
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
}

export function terminerRapports(): void {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
}

/** Laisse arriver les réponses en attente, et l'écran les prendre. */
export const laisserRepondre = () => act(async () => { await new Promise((suite) => { setTimeout(suite, 25) }) })
