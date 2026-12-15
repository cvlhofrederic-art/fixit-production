'use client'

import { useEffect, useState } from 'react'
import type { ContexteSeguros } from '@/lib/btp/seguros-regles'
// Mêmes en-têtes et même fuseau que l'écran Seguros : « aujourd'hui » est le jour du téléphone.
import { enTetes, fuseauDuTelephone } from '../pointage/useContextePointage'

/**
 * Assurances de la société pour l'alerte du Painel BTP (05/12/2026) : une lecture de GET /api/btp/seguros à l'ouverture
 * du Painel, seulement quand `actif` (compte pro_societe). Rend null tant que rien n'est lu, et pour un compte sans
 * accès au module (403), table absente (`disponible: false`) ou lecture en échec : le Painel n'affiche alors aucune
 * alerte d'assurance, et l'écran Seguros reste le lieu où une panne se dit.
 */
export function useSegurosAccueil(actif: boolean): ContexteSeguros | null {
  const [contexte, setContexte] = useState<ContexteSeguros | null>(null)

  useEffect(() => {
    if (!actif) return
    let abandonne = false
    void (async () => {
      try {
        const res = await fetch(`/api/btp/seguros?fuseau=${encodeURIComponent(fuseauDuTelephone())}`, {
          headers: await enTetes(), cache: 'no-store',
        })
        if (!res.ok) {
          // 403 : ce compte n'a pas le module (salarié, comptable sans droit…), ce n'est pas une panne.
          if (res.status !== 403) console.warn('[accueil BTP] assurances non lues : statut', res.status)
          return
        }
        const corps = await res.json() as Partial<ContexteSeguros> | null
        if (abandonne || !corps?.disponible || !Array.isArray(corps.seguros) || !Array.isArray(corps.viaturas)) return
        if (typeof corps.aujourdhui !== 'string') return
        setContexte(corps as ContexteSeguros)
      } catch (err) {
        console.warn('[accueil BTP] assurances non lues :', err instanceof Error ? err.message : err)
      }
    })()
    return () => { abandonne = true }
  }, [actif])

  return contexte
}
