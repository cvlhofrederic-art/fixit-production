'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

/** Chaque lecture écrit ses colonnes en toutes lettres : un essai les compare à celles qu'un compte connecté peut lire. */
const LECTURES = {
  telephoneParFiche: { cle: 'id', donnee: 'phone', lire: (fiches: string[]) => supabase.from('profiles_artisan').select('id, phone, active').in('id', fiches).eq('active', true) },
  telephoneParCompte: { cle: 'user_id', donnee: 'phone', lire: (comptes: string[]) => supabase.from('profiles_artisan').select('user_id, phone, active').in('user_id', comptes).eq('active', true) },
  nomParCompte: { cle: 'user_id', donnee: 'company_name', lire: (comptes: string[]) => supabase.from('profiles_artisan').select('user_id, company_name, active').in('user_id', comptes).eq('active', true) },
} as const

/** Ce que des entreprises montrent sur leur fiche publique. Une fiche fermée, ou qui ne le donne pas, n'y est pas. */
export function useFichesPubliques(lecture: keyof typeof LECTURES, valeurs: readonly string[]): ReadonlyMap<string, string> {
  const [lus, setLus] = useState<ReadonlyMap<string, string>>(new Map())
  const demandees = [...new Set(valeurs)].filter(Boolean).join(',')
  useEffect(() => {
    if (!demandees) return
    let quittee = false
    const lire = async () => {
      const { cle, donnee, lire: interroger } = LECTURES[lecture]
      const { data, error } = await interroger(demandees.split(','))
      // Sans numéro ni nom, l'écran s'en passe : rien d'autre n'y manque.
      if (error) console.warn(`[fiches publiques] ${lecture} non lu :`, error.message)
      if (quittee || !data) return
      const lignes: Record<string, unknown>[] = data
      setLus(new Map(lignes.flatMap(({ [cle]: fiche, [donnee]: valeur }) => (typeof fiche === 'string' && typeof valeur === 'string' && valeur.trim() ? [[fiche, valeur.trim()] as const] : []))))
    }
    void lire()
    return () => { quittee = true }
  }, [lecture, demandees])
  return lus
}

/** Téléphones que des entreprises montrent sur leur fiche publique. */
export const useTelephonesPublics = (fiches: readonly string[]): ReadonlyMap<string, string> => useFichesPubliques('telephoneParFiche', fiches)
