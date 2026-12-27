// tests/components/motifs-etapes-refusees.test.tsx
//
// Motifs / Serviços (components/dashboard/MotifsSection.tsx, artisan et société BTP) : les étapes d'un nouveau motif
// s'enregistrent après lui, une par une (/api/service-etapes). Jusqu'au 18/12/2026, un refus du serveur passait sous
// silence (réponse non lue, `catch` vide) : le motif semblait créé avec ses étapes, qui n'existaient pas. Le motif reste
// enregistré (non bloquant) et la page dit que ses étapes manquent. Données fictives.
import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }))

import { toast } from 'sonner'
import { LanguageProvider } from '@/lib/i18n/context'
import type { Service } from '@/lib/types'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import { getCleanDescription, getPriceRangeLabel, getPricingUnit } from '@/lib/service-utils'
import MotifsSection from '@/components/dashboard/MotifsSection'

type Proprietes = React.ComponentProps<typeof MotifsSection>
type Langue = 'fr' | 'pt'

const FORMULAIRE: Proprietes['motifForm'] = {
  name: 'Réparation de fuite', description: '', duration_minutes: '', price_min: '', price_max: '', pricing_unit: 'forfait',
  validation_auto: false, delai_minimum_heures: 0, scope: 'mo', cost_ht: '', margin_pct: '',
}
const TEXTES = {
  fr: { ajouter: '+ Ajouter', etape: 'Ex: Diagnostic visuel', creer: fr.proDash.motifs.creerLeMotif,
    refus: 'Motif enregistré, mais pas ses étapes : ajoutez-les en le modifiant.' },
  pt: { ajouter: '+ Adicionar', etape: 'Ex.: Diagnóstico visual', creer: pt.proDash.motifs.creerLeMotif,
    refus: 'Serviço guardado, mas as etapas não: adicione-as ao editá-lo.' },
} as const

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

/** Crée un motif avec deux étapes ; rend les envois à /api/service-etapes, qui répond `statutEtapes`. */
async function creerAvecDeuxEtapes(langue: Langue, orgRole: Proprietes['orgRole'], statutEtapes: number) {
  const envois: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (adresse: RequestInfo | URL) => {
    const etapes = String(adresse).startsWith('/api/service-etapes')
    if (etapes) envois.push(String(adresse))
    return new Response('{}', { status: etapes ? statutEtapes : 200, headers: { 'Content-Type': 'application/json' } })
  }))
  const saveMotif = vi.fn(async () => ({ id: 'motif-1' } as Service))
  const proprietes: Proprietes = {
    services: [], showMotifModal: true, setShowMotifModal: vi.fn(), editingMotif: null, motifForm: FORMULAIRE,
    setMotifForm: vi.fn(), savingMotif: false, openNewMotif: vi.fn(), openEditMotif: vi.fn(), saveMotif,
    toggleMotifActive: vi.fn(), deleteMotif: vi.fn(),
    getPriceRangeLabel: (s: Service) => getPriceRangeLabel(s, '—'), getPricingUnit, getCleanDescription, orgRole,
  }
  await act(async () => {
    render(<LanguageProvider initialLocale={langue}><MotifsSection {...proprietes} /></LanguageProvider>)
  })
  for (const etape of ['Diagnostic', 'Réparation']) {
    fireEvent.click(screen.getByRole('button', { name: TEXTES[langue].ajouter }))
    const champs = screen.getAllByPlaceholderText(TEXTES[langue].etape)
    fireEvent.change(champs[champs.length - 1], { target: { value: etape } })
  }
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: TEXTES[langue].creer })) })
  expect(saveMotif).toHaveBeenCalledTimes(1)
  return envois
}

const CAS = (['fr', 'pt'] as const).flatMap((langue) => (['artisan', 'pro_societe'] as const).map((orgRole) => ({ langue, orgRole })))

describe('Motifs : étapes d’un nouveau motif refusées par le serveur', () => {
  it.each(CAS)('$orgRole, $langue : refus → le motif reste créé, la page dit que ses étapes manquent', async ({ langue, orgRole }) => {
    const envois = await creerAvecDeuxEtapes(langue, orgRole, 500)
    // Dès le premier refus, la suite n'est pas envoyée (elle échouerait de même) : un seul message.
    expect(envois).toHaveLength(1)
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith(TEXTES[langue].refus)
  })

  it.each(CAS)('$orgRole, $langue : étapes enregistrées → aucun message d’erreur', async ({ langue, orgRole }) => {
    const envois = await creerAvecDeuxEtapes(langue, orgRole, 201)
    expect(envois).toHaveLength(2)
    expect(toast.error).not.toHaveBeenCalled()
  })
})
