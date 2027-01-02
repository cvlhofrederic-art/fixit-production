import { useCallback } from 'react'
import type { ChantierProposeFixy } from '@/lib/btp/agents/actions-fixy'
import { useBTPData, type OptionsCreation } from '@/lib/hooks/use-btp-data'

/**
 * Création d'un chantier proposé par Fixy, partagée par sa page actuelle et par celle du design final : même hook que
 * l'écran Chantiers (POST /api/btp, cache, relecture). Ni reprise des anciennes données du navigateur ni message de
 * chargement : ces pages n'affichent pas la liste. Rend le chantier enregistré, ou null si le serveur ne l'a pas pris.
 */
export function useCreationChantierFixy({ artisanId, userId }: Readonly<{ artisanId: string; userId: string }>) {
  const { add } = useBTPData<ChantierProposeFixy & { id: string; statut: string }>({ table: 'chantiers', artisanId, userId, autoImport: false, annoncerEchecs: false })
  return useCallback((chantier: ChantierProposeFixy, ...options: [OptionsCreation?]) => add({ ...chantier, statut: 'En attente' }, ...options), [add])
}
