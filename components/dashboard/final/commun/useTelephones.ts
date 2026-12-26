'use client'

import { useCallback, useMemo } from 'react'
import { useClients } from '@/hooks/dashboard/useClients'
import { clientDe, type FacturePainel } from '@/lib/btp/painel'
import { nomNormalise, rattachementAuxChantiers } from '@/lib/rentabilite/ca-chantier'
import type { EntreeEcran } from './EcranFinal'
import type { Obra } from './useObras'

interface EntreeTelephones extends Pick<EntreeEcran, 'artisan' | 'droits'> {
  /** Devis et factures chargés par la page. */
  documents: ReadonlyArray<FacturePainel | null | undefined>
  obras: readonly Pick<Obra, 'id' | 'client'>[]
}

const enTexte = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur).trim() : '')

/**
 * Numéro du client d'un chantier : celui de son devis ou de sa facture, sinon celui de la fiche au même nom. Un compte qui
 * n'ouvre pas Clients ne lit pas ces fiches.
 */
export function useTelephones({ artisan, droits, documents, obras }: EntreeTelephones) {
  const { clients } = useClients({ artisan: droits.ouvre('clients') ? artisan : null, orgRole: 'pro_societe' })
  const desDocuments = useMemo(() => {
    const chantierDe = rattachementAuxChantiers(obras)
    const numeros = new Map<string, string>()
    for (const doc of documents) {
      const numero = doc && enTexte((doc as { clientPhone?: unknown }).clientPhone)
      if (!doc || !numero) continue
      const { chantierId } = chantierDe({ chantierId: doc.chantierId, clientName: clientDe(doc) })
      if (chantierId && !numeros.has(chantierId)) numeros.set(chantierId, numero)
    }
    return numeros
  }, [documents, obras])
  const desFiches = useMemo(() => new Map(clients.filter(Boolean).map(({ name, phone }) => [nomNormalise(enTexte(name)), enTexte(phone)])), [clients])
  return useCallback(
    ({ id, client }: Pick<Obra, 'id' | 'client'>): string | undefined => desDocuments.get(id) ?? (desFiches.get(nomNormalise(client)) || undefined),
    [desDocuments, desFiches],
  )
}
