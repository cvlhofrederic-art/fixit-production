import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  type AccessLevel,
  type ProTeamRole,
  getEffectivePermissions,
  getDefaultPermissionsForRole,
  canAccess as _canAccess,
  canWrite as _canWrite,
  isGerantRole,
  ALL_PRO_MODULES,
} from '@/lib/permissions'
import type { Artisan } from '@/lib/types'

interface UsePermissionsReturn {
  permissions: Record<string, AccessLevel>
  proTeamRole: ProTeamRole | null
  isGerant: boolean
  loading: boolean
  canAccess: (moduleId: string) => boolean
  canWrite: (moduleId: string) => boolean
}

type Derogation = { module_id: string; access_level: AccessLevel }

// Hors préfixe `fixit_` : jamais envoyée au miroir du serveur (lib/storage-sync.ts), qui la refusait d'ailleurs à chaque
// session avec un avertissement (caractère `:`). Propre au compte : rien n'est repris d'un autre compte du navigateur.
const cleDerogations = (userId: string) => `vitfix_derogations_v1:${userId}`

const estDerogation = (d: unknown): d is Derogation =>
  typeof d === 'object' && d !== null && typeof (d as Derogation).module_id === 'string'
  && ['FULL', 'READ', 'NONE'].includes((d as Derogation).access_level)

/**
 * Dérogations bien formées, ou null (donnée absente, abîmée ou d'une autre forme) : sert aux derniers droits gardés
 * sur ce navigateur, qui se prennent entiers ou pas du tout.
 */
export function derogationsValides(brut: unknown): Derogation[] | null {
  if (!Array.isArray(brut)) return null
  const lignes = brut.filter(estDerogation)
  return lignes.length === brut.length ? lignes.map(d => ({ module_id: d.module_id, access_level: d.access_level })) : null
}

/**
 * Dérogations rendues par le serveur : une ligne mal formée est écartée seule. Rejeter toute la réponse ramenait le menu
 * aux défauts du rôle, et rouvrait à l'écran un module que le gérant avait fermé.
 */
export function derogationsDuServeur(brut: unknown): Derogation[] {
  if (!Array.isArray(brut)) return []
  return brut.filter(estDerogation).map(d => ({ module_id: d.module_id, access_level: d.access_level }))
}

/** Dernières dérogations lues pour ce compte sur ce navigateur ; null s'il n'y en a pas. */
export function derogationsConnues(userId: string): Derogation[] | null {
  try {
    const brut = localStorage.getItem(cleDerogations(userId))
    return brut === null ? null : derogationsValides(JSON.parse(brut))
  } catch (err) {
    console.warn('[permissions] derniers droits connus illisibles', err instanceof Error ? err.message : err)
    return null
  }
}

function memoriserDerogations(userId: string, derogations: Derogation[]): void {
  try {
    localStorage.setItem(cleDerogations(userId), JSON.stringify(derogations))
  } catch (err) {
    console.warn('[permissions] derniers droits connus non enregistrés', err instanceof Error ? err.message : err)
  }
}

/**
 * Droits d'un sous-compte : ses derniers droits connus sur ce navigateur d'abord, puis ceux du serveur, mémorisés.
 * Pendant une panne (503 `perimetre_illisible`, réseau), le menu ne retombe plus sur les défauts du rôle, qui
 * rouvraient les modules fermés par le gérant et cachaient ceux qu'il avait ouverts (28/11/2026). Le serveur, lui,
 * applique toujours les vrais droits.
 */
async function appliquerDroitsDuCompte(role: ProTeamRole, appliquer: (droits: Record<string, AccessLevel>) => void): Promise<void> {
  try {
    const { supabase } = await import('@/lib/supabase')
    const { data: { session } } = await supabase.auth.getSession()
    const userId = session?.user?.id
    const connues = userId ? derogationsConnues(userId) : null
    if (connues) appliquer(getEffectivePermissions(role, connues))
    if (!session?.access_token) return
    const res = await fetch('/api/pro/team/permissions?self=true', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
    if (!res.ok) {
      console.warn('[permissions] droits du compte non relus (' + res.status + ') : derniers droits connus gardés')
      return
    }
    const data = await res.json()
    const overrides = derogationsDuServeur(data?.overrides)
    appliquer(getEffectivePermissions(role, overrides))
    if (userId) memoriserDerogations(userId, overrides)
  } catch (err) {
    console.warn('[permissions] droits du compte non relus : derniers droits connus gardés', err instanceof Error ? err.message : err)
  }
}

/**
 * Hook to resolve effective permissions for the current pro_societe user.
 * - Gérant (owner, no company_id in metadata): all FULL
 * - Sub-account: default permissions for role, merged with overrides from API
 */
export function usePermissions(
  orgRole: string,
  artisan: Artisan | null,
): UsePermissionsReturn {
  const [permissions, setPermissions] = useState<Record<string, AccessLevel>>({})
  const [proTeamRole, setProTeamRole] = useState<ProTeamRole | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Only applies to pro_societe
    if (orgRole !== 'pro_societe') {
      // Non-pro_societe: give full access to everything
      const full = Object.fromEntries(ALL_PRO_MODULES.map(m => [m, 'FULL' as AccessLevel]))
      setPermissions(full)
      setProTeamRole(null)
      setLoading(false)
      return
    }

    const loadPermissions = async () => {
      try {
        // Check if user has pro_team_role in localStorage (set at login)
        const storedRole = typeof window !== 'undefined'
          ? localStorage.getItem('fixit_pro_team_role')
          : null
        const storedCompanyId = typeof window !== 'undefined'
          ? localStorage.getItem('fixit_pro_company_id')
          : null

        // If no stored role or no company_id → this is the gérant
        if (!storedRole || !storedCompanyId) {
          const full = Object.fromEntries(ALL_PRO_MODULES.map(m => [m, 'FULL' as AccessLevel]))
          setPermissions(full)
          setProTeamRole('GERANT')
          setLoading(false)
          return
        }

        // Sub-account: start with defaults for the role
        const role = storedRole as ProTeamRole
        setProTeamRole(role)
        const defaults = getDefaultPermissionsForRole(role)
        setPermissions(defaults) // Instant UI with defaults

        // Fetch overrides from API (derniers droits connus d'abord)
        await appliquerDroitsDuCompte(role, setPermissions)
      } catch {
        // Fallback: all FULL (fail open for gérant)
        const full = Object.fromEntries(ALL_PRO_MODULES.map(m => [m, 'FULL' as AccessLevel]))
        setPermissions(full)
      } finally {
        setLoading(false)
      }
    }

    // Le tableau de bord se rend d'abord comme celui d'un artisan (droits déjà « lus », ci-dessus) : sans cette ligne, les
    // défauts du rôle passaient pour les droits du compte, et l'écran que le gérant a ouvert renvoyait à l'accueil.
    setLoading(true)
    void loadPermissions()
  }, [orgRole, artisan?.id])

  const isGerant = useMemo(() => isGerantRole(proTeamRole), [proTeamRole])

  const canAccess = useCallback(
    (moduleId: string) => _canAccess(permissions, moduleId),
    [permissions]
  )

  const canWrite = useCallback(
    (moduleId: string) => _canWrite(permissions, moduleId),
    [permissions]
  )

  return { permissions, proTeamRole, isGerant, loading, canAccess, canWrite }
}
