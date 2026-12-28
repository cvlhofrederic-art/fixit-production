'use client'

import { useEffect, useState } from 'react'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import type { EntreeEcran } from '../commun/EcranFinal'
import { useObras } from '../commun/useObras'

/** Ce qu'une ligne dit d'un chantier. */
export interface TitreDeChantier {
  nom: string
  client: string
  /** « CH-001 » ; vide pour un compte qui ne reçoit pas toute la liste, où un rang serait faux. */
  numero: string
}

export interface TitresDesChantiers {
  titreDe: (idChantier: string) => TitreDeChantier
  enLecture: boolean
  relireLesChantiers: () => void
}

const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')

/** Titres rendus par la rentabilité. Sans eux, les dépenses restent justes : seuls les noms manquent. */
async function titresDeLaRentabilite(): Promise<Map<string, string>> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await authFetch('/api/btp?table=rentabilite', session?.access_token ?? '')
    if (!res.ok) throw new Error(`rentabilite ${res.status}`)
    const { rentabilite }: { rentabilite?: ({ chantier_id?: unknown; titre?: unknown } | null)[] } = await res.json()
    return new Map((rentabilite ?? []).map((ligne) => [texte(ligne?.chantier_id), texte(ligne?.titre)]))
  } catch (erreur) {
    console.warn('[contabilidade] titres des chantiers non chargés :', erreur)
    return new Map()
  }
}

/**
 * Nom, client et numéro d'un chantier. Le compte d'un comptable ne voit pas les chantiers : leurs titres lui viennent de la
 * rentabilité, à laquelle il a droit.
 */
export function useTitresDesChantiers(entree: EntreeEcran): TitresDesChantiers {
  const { obras, toutesLesObras, numeros, enLecture, relire } = useObras(entree)
  const [titres, setTitres] = useState<ReadonlyMap<string, string>>(new Map())
  const sansChantiers = toutesLesObras === 'ferme'
  useEffect(() => {
    if (!sansChantiers) return
    let actif = true
    void titresDeLaRentabilite().then((lus) => { if (actif) setTitres(lus) })
    return () => { actif = false }
  }, [sansChantiers])

  const titreDe = (idChantier: string): TitreDeChantier => {
    const obra = obras.find(({ id }) => id === idChantier)
    return { nom: texte(obra?.titre) || (titres.get(idChantier) ?? ''), client: texte(obra?.client), numero: numeros.get(idChantier) ?? '' }
  }
  return { titreDe, enLecture, relireLesChantiers: () => { void relire() } }
}
