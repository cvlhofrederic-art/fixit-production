// tests/components/portail-client-liste-illisible.test.tsx
//
// Portail client du BTP (components/dashboard/btp/PortailClientSection.tsx) : à l'ouverture, les clients des obras
// s'ajoutent à la liste des clients de la société (stockage local `fixit_manual_clients_<fiche>`, miroir user_storage).
// Jusqu'au 18/12/2026, une liste illisible était lue comme vide (`catch` vide), puis réécrite avec les seuls clients des
// obras : les autres clients disparaissaient sans un mot. Elle reste désormais telle quelle et la page le dit.
// Données fictives.
import React from 'react'
import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/hooks/use-btp-data', () => {
  const obras = [{ id: 'obra-1', titre: 'Remodelação de cozinha', client: 'Ana Costa', adresse: 'Rua de Exemplo 1, Porto',
    dateDebut: '2026-12-01', dateFin: '2026-12-20', budget: '12000', statut: 'En cours', description: '', equipe: '' }]
  return { useBTPData: () => ({ items: obras, loading: false, error: null }) }
})

import { toast } from 'sonner'
import { LanguageProvider } from '@/lib/i18n/context'
import PortailClientSection from '@/components/dashboard/btp/PortailClientSection'

const CLE = 'fixit_manual_clients_fiche-1'
const REFUS = {
  fr: 'Liste des clients illisible : les clients des chantiers n’y ont pas été ajoutés.',
  pt: 'Lista de clientes ilegível: os clientes das obras não foram acrescentados.',
} as const

afterEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

async function ouvrir(langue: 'fr' | 'pt') {
  await act(async () => {
    render(<LanguageProvider initialLocale={langue}><PortailClientSection userId="u1" artisanId="fiche-1" orgRole="pro_societe" /></LanguageProvider>)
  })
}

describe('Portail client : liste des clients de la société', () => {
  it.each(['fr', 'pt'] as const)('%s : illisible → laissée telle quelle, et la page le dit', async (langue) => {
    localStorage.setItem(CLE, '[{"name":"Cliente manual"')
    await ouvrir(langue)
    expect(localStorage.getItem(CLE)).toBe('[{"name":"Cliente manual"')
    expect(toast.error).toHaveBeenCalledWith(REFUS[langue])
  })

  it.each(['fr', 'pt'] as const)('%s : lisible → le client de l’obra s’ajoute aux autres, sans message', async (langue) => {
    localStorage.setItem(CLE, JSON.stringify([{ id: 'c-1', name: 'Cliente manual', source: 'manual' }]))
    await ouvrir(langue)
    const liste = JSON.parse(localStorage.getItem(CLE) ?? '[]') as Array<{ name: string }>
    expect(liste.map((client) => client.name)).toEqual(['Cliente manual', 'Ana Costa'])
    expect(toast.error).not.toHaveBeenCalled()
  })
})
