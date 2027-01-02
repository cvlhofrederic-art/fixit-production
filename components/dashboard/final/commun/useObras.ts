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
  /** Position de la fiche : elle déclenche le pointage, un écran qui en cherche une ne l'écrit jamais ici. */
  latitude?: number | null
  longitude?: number | null
  alerteMeteo?: boolean
}

export interface ObrasLues {
  /** Chantiers rendus à ce compte ; `toutesLesObras` : ce sont tous ceux de la société. */
  obras: readonly Obra[]
  toutesLesObras: true | Manque
  /** « CH-001 », par identifiant ; vide sur une liste partielle, où un rang serait faux. */
  numeros: ReadonlyMap<string, string>
}

interface LectureDesObras extends ObrasLues {
  enLecture: boolean
  /** La liste que ce compte peut recevoir, ne serait-ce que ses chantiers à lui, est arrivée entière. */
  listeRecue: true | Manque
  relire: () => Promise<unknown>
}

/**
 * Chantiers de la société, tels que ce compte peut les voir. Rien ne s'écrit : l'import des anciens reste à l'écran Chantiers.
 * `annoncerEchecs` faux : un écran dont les chantiers ne sont pas le sujet (devis en cours de saisie) n'en dit pas l'échec.
 */
export function useObras({ artisan, droits, annoncerEchecs }: Pick<EntreeEcran, 'artisan' | 'droits'> & { annoncerEchecs?: boolean }): LectureDesObras {
  const compte = artisan.user_id || artisan.id
  const lecture = useBTPData<Obra>({ table: 'chantiers', artisanId: compte, userId: compte, orgRole: 'pro_societe', autoImport: false, annoncerEchecs })
  const { items: obras, loading: enLecture } = lecture
  const listeRecue = donneeOuManque(true, estLue(lecture), true as const, lecture.coupee)
  const toutesLesObras = droits.modifie('chantiers') ? listeRecue : 'ferme'
  const numeros = useMemo(() => (toutesLesObras === true ? numerosDesObras(obras) : new Map<string, string>()), [obras, toutesLesObras])
  return { obras, toutesLesObras, listeRecue, numeros, enLecture, relire: lecture.refresh }
}
