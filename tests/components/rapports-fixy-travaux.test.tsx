// tests/components/rapports-fixy-travaux.test.tsx — rapport confirmé dans la discussion avec Fixy (26/12/2026).
//
// Fixy donne les travaux en un seul texte (« Réparation fuite »), et la carte de la discussion le rangeait tel quel.
// L'écran Rapports le lisait comme une liste : il tombait en entier, à chaque ouverture, pour l'artisan comme pour la
// société BTP. Le texte est maintenant rangé en lignes, et un rapport déjà rangé en un seul texte s'affiche.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Artisan } from '@/lib/types'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })) } },
}))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr', useTranslation: () => ({ t: (cle: string) => cle }) }))
vi.mock('@/lib/rapport-pdf', () => ({ generateRapportPDF: vi.fn(async () => {}) }))
vi.mock('@/components/dashboard/rapports/RapportPDFPreview', () => ({ default: () => null }))
vi.mock('next/image', () => ({ default: () => null }))

import { generateRapportPDF } from '@/lib/rapport-pdf'
import RapportsSection from '@/components/dashboard/RapportsSection'
import DocumentPreviewCard from '@/components/chat/DocumentPreviewCard'

const ARTISAN = { id: 'fiche-1' } as unknown as Artisan
const CLE = 'fixit_rapports_fiche-1'
const json = (corps: unknown) => new Response(JSON.stringify(corps), { status: 200, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  localStorage.clear()
  vi.mocked(generateRapportPDF).mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    json(String(url).startsWith('/api/btp') ? { rapports: [{ id: 'base-1', titre: 'RAP-2', contenu: { clientName: 'Client en base', travaux: 'Pose du carrelage' } }] } : { data: [] }))
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const rapportDeFixy = (travaux: unknown, materiaux?: unknown) =>
  ({ id: 'rapport_1', clientName: 'Fontaine', motif: 'Fuite salle de bain', status: 'termine', travaux, materiaux })

describe('Écran Rapports : rapport rangé par Fixy en un seul texte', () => {
  it.each(['artisan', 'pro_societe'])('%s : l’écran s’affiche, une ligne par travail', async (orgRole) => {
    localStorage.setItem(CLE, JSON.stringify([rapportDeFixy('Réparation fuite\nJoints changés', 'Joint silicone')]))
    render(<RapportsSection artisan={ARTISAN} bookings={[]} services={[]} orgRole={orgRole} />)
    expect(await screen.findByText(/Réparation fuite/)).toBeInTheDocument()
    expect(screen.getByText(/Joints changés/)).toBeInTheDocument()
    expect(await screen.findByText(/Pose du carrelage/)).toBeInTheDocument()
  })

  it('son PDF reçoit des listes, même quand rien n’est dit des matériaux', async () => {
    localStorage.setItem(CLE, JSON.stringify([rapportDeFixy('Réparation fuite')]))
    vi.mocked(globalThis.fetch).mockImplementation(async () => json({ data: [] }))
    render(<RapportsSection artisan={ARTISAN} bookings={[]} services={[]} orgRole="pro_societe" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Télécharger' }))
    await waitFor(() => expect(generateRapportPDF).toHaveBeenCalledTimes(1))
    expect(vi.mocked(generateRapportPDF).mock.calls[0][0]).toMatchObject({ travaux: ['Réparation fuite'], materiaux: [] })
  })
})

describe('Discussion avec Fixy : « Confirmer » un rapport', () => {
  it('range les travaux et les matériaux en listes', () => {
    const data = { travaux: 'Réparation fuite', materiaux: ['Joint', 'Colle'], observations: 'Joints changés', status: 'termine' }
    render(
      <DocumentPreviewCard
        msg={{ id: 'm1', role: 'assistant', content: '', documentPreview: { type: 'rapport', clientName: 'Fontaine', service: 'Fuite', status: 'Brouillon', data } }}
        artisanId="fiche-1" onCreateDevis={vi.fn()} onNavigate={vi.fn()} setMessages={vi.fn()} addMessage={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Confirmer/ }))
    expect(JSON.parse(localStorage.getItem(CLE) || '[]')).toEqual([
      expect.objectContaining({ clientName: 'Fontaine', travaux: ['Réparation fuite'], materiaux: ['Joint', 'Colle'], observations: 'Joints changés' }),
    ])
  })
})
