'use client'

import { useMemo } from 'react'
import { estLue, type MembrePainel } from '@/hooks/dashboard/usePainelBtp'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import type { FacturePainel } from '@/lib/btp/painel'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import { useLocale } from '@/lib/i18n/context'
import { decrireChantier, type Chantier } from './chantier'
import type { EntreeEcran } from './EcranFinal'
import { useObras, type Obra, type ObrasLues } from './useObras'
import { useTelephones } from './useTelephones'

interface ObrasDecrites extends ObrasLues {
  enLecture: boolean
  relire: () => Promise<unknown>
  aujourdhui: Date
  /** Chaque chantier prêt à montrer, par identifiant, dans l'ordre du serveur. */
  chantiers: ReadonlyMap<string, Chantier>
}

/**
 * Chantiers de la société et ce que ce compte en sait (délai, chef, équipe, numéro du client), pour les écrans qui les
 * montrent sans les modifier. L'écran Chantiers a sa propre lecture. Rien ne s'écrit ici.
 */
export function useObrasDecrites({ artisan, droits, documents }: Pick<EntreeEcran, 'artisan' | 'droits'> & { documents: readonly FacturePainel[] }): ObrasDecrites {
  const isPt = useLocale() === 'pt'
  const compte = artisan.user_id || artisan.id
  const lues = useObras({ artisan, droits })
  const { obras, numeros } = lues
  // Les employés et les équipes complètent un chantier : leur absence n'est pas une panne à annoncer.
  const complement = { artisanId: compte, userId: compte, orgRole: 'pro_societe', autoImport: false, annoncerEchecs: false } as const
  const lectureEmployes = useBTPData<MembrePainel>({ table: 'membres', ...complement })
  const { items: equipes } = useBTPData<{ nom: string; chantierId?: string }>({ table: 'equipes', ...complement })
  const telephoneDe = useTelephones({ artisan, droits, documents, obras })
  // Un compte sans les équipes reçoit une liste vide : « aucun chef désigné » serait faux.
  const employesConnus = droits.modifie('equipes') && estLue(lectureEmployes) && !lectureEmployes.coupee
  const { items: membres } = lectureEmployes
  const paysSociete = paysDeLaSociete(artisan, isPt)
  const jour = cleDate(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  const chantiers = useMemo(() => {
    const employes = employesConnus ? membres.filter(({ actif }) => actif !== false) : undefined
    return new Map(obras.map((obra: Obra) => [obra.id, decrireChantier(obra, { aujourdhui, paysSociete, numeros, employes, equipes, telephoneDe })]))
  }, [obras, aujourdhui, paysSociete, numeros, employesConnus, membres, equipes, telephoneDe])
  return { ...lues, aujourdhui, chantiers }
}
