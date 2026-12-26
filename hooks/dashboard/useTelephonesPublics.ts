'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

/** Téléphones que des entreprises montrent sur leur fiche publique. Une fiche fermée, ou sans numéro, n'y est pas. */
export function useTelephonesPublics(fiches: readonly string[]): ReadonlyMap<string, string> {
  const [numeros, setNumeros] = useState<ReadonlyMap<string, string>>(new Map())
  const cle = [...new Set(fiches)].filter(Boolean).join(',')
  useEffect(() => {
    if (!cle) return
    let quittee = false
    const lire = async () => {
      const { data, error } = await supabase.from('profiles_artisan').select('id, phone, active').in('id', cle.split(',')).eq('active', true)
      // Sans numéro, il n'y a pas de bouton « Contacter » : rien d'autre ne manque à l'écran.
      if (error) console.warn('[recrutement] téléphones non lus :', error.message)
      if (quittee || !data) return
      setNumeros(new Map(data.flatMap(({ id, phone }) => (typeof phone === 'string' && phone.trim() ? [[id, phone.trim()] as const] : []))))
    }
    void lire()
    return () => { quittee = true }
  }, [cle])
  return numeros
}
