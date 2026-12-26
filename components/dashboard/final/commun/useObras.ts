'use client'

import { useMemo } from 'react'
import { estLue, type ObraPainel } from '@/hooks/dashboard/usePainelBtp'
import { numerosDesObras } from '@/lib/btp/numero-obra'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { EntreeEcran } from './EcranFinal'
import { donneeOuManque, type Manque } from './manque'

/** Chantier, avec le jour de sa création : son numéro affiché en dépend. */
export interface Obra extends ObraPainel {
  created_at?: string | null
}

export interface ObrasLues {
  /** Chantiers rendus à ce compte ; `toutesLesObras` : ce sont tous ceux de la société. */
  obras: readonly Obra[]
  toutesLesObras: true | Manque
  /** « CH-001 », par identifiant ; vide sur une liste partielle, où un rang serait faux. */
  numeros: ReadonlyMap<string, string>
}

/** Chantiers de la société, tels que ce compte peut les voir. Rien ne s'écrit : l'import des anciens reste à l'écran Chantiers. */
export function useObras({ artisan, droits }: Pick<EntreeEcran, 'artisan' | 'droits'>): ObrasLues & { enLecture: boolean } {
  const compte = artisan.user_id || artisan.id
  const lecture = useBTPData<Obra>({ table: 'chantiers', artisanId: compte, userId: compte, orgRole: 'pro_societe', autoImport: false })
  const { items: obras, loading: enLecture } = lecture
  const toutesLesObras = donneeOuManque(droits.modifie('chantiers'), estLue(lecture), true as const, lecture.coupee)
  const numeros = useMemo(() => (toutesLesObras === true ? numerosDesObras(obras) : new Map<string, string>()), [obras, toutesLesObras])
  return { obras, toutesLesObras, numeros, enLecture }
}
