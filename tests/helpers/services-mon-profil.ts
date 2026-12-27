/** Services simulés de « Mon profil », à appeler dans une fabrique `vi.mock` : session, colonnes de la fiche, mot de passe. */
import { vi } from 'vitest'

export const services = {
  jeton: 'jeton-essai' as string | null,
  updateUser: vi.fn(),
  /** Colonnes que la carte des zones et celle des conditions relisent ; `null` : la fiche ne se lit pas. */
  colonnes: {} as Record<string, unknown> | null,
}

/** Une société avec trois zones et aucune condition. */
export function remettreLesServices(): void {
  services.jeton = 'jeton-essai'
  services.colonnes = { intervention_zones: { regions: ['Norte'], departments: ['13 - Porto'], cities: ['Porto'] }, conditions_intervention: null }
  services.updateUser.mockReset().mockResolvedValue({ error: null })
}

export function supabaseDuProfil() {
  const requete: Record<string, unknown> = {
    single: () => Promise.resolve(services.colonnes ? { data: services.colonnes, error: null } : { data: null, error: { code: '42501', message: 'refus' } }),
  }
  for (const methode of ['select', 'eq']) requete[methode] = () => requete
  const getSession = () => Promise.resolve({ data: { session: services.jeton ? { access_token: services.jeton } : null } })
  return { supabase: { from: () => requete, auth: { getSession, updateUser: services.updateUser } } }
}
