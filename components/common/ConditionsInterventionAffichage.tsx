'use client'

// Conditions d'intervention d'un pro (lib/conditions-intervention.ts), telles que le particulier les voit : carte
// de la recherche (/fr/recherche, /pt/pesquisar), fiche publique, et aperçu dans « Mon profil » du pro. Rien n'est
// rendu si le pro n'a rien indiqué.

import { useMemo } from 'react'
import { CalendarCheck, Clock, FileCheck } from 'lucide-react'
import {
  dateDuJourLocale,
  lignesConditionsIntervention,
  type CleCondition,
  type ConditionsIntervention,
} from '@/lib/conditions-intervention'

const ICONES: Record<CleCondition, typeof Clock> = {
  visite: Clock,
  debut: CalendarCheck,
  rapport: FileCheck,
}

export function ConditionsInterventionAffichage({ conditions, langue, variante, aujourdhui }: {
  conditions: ConditionsIntervention | null | undefined
  langue: 'fr' | 'pt'
  /** carte : lignes compactes d'une carte de résultat ; fiche : bloc titré de la fiche publique. */
  variante: 'carte' | 'fiche'
  /** Date du jour AAAA-MM-JJ (tests) ; par défaut celle du poste du visiteur. */
  aujourdhui?: string
}) {
  const lignes = useMemo(
    () => lignesConditionsIntervention(conditions, langue, aujourdhui ?? dateDuJourLocale()),
    [conditions, langue, aujourdhui],
  )
  if (lignes.length === 0) return null

  if (variante === 'carte') {
    return (
      <ul className="mt-2 space-y-1" aria-label={langue === 'pt' ? 'Condições de intervenção' : 'Conditions d’intervention'}>
        {lignes.map(({ cle, texte }) => {
          const Icone = ICONES[cle]
          return (
            <li key={cle} className="flex items-start gap-1.5 text-xs text-gray-700">
              <Icone className="w-3 h-3 mt-0.5 flex-shrink-0 text-green-700" aria-hidden="true" />
              <span>{texte}</span>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="mb-8">
      <h2 className="font-display text-2xl font-black text-dark mb-4 tracking-[-0.02em]">
        {langue === 'pt' ? 'Condições de intervenção' : 'Conditions d’intervention'}
      </h2>
      <ul className="space-y-2">
        {lignes.map(({ cle, texte }) => {
          const Icone = ICONES[cle]
          return (
            <li key={cle} className="flex items-start gap-3 text-mid">
              <Icone className="w-5 h-5 mt-0.5 flex-shrink-0 text-green-700" aria-hidden="true" />
              <span>{texte}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
