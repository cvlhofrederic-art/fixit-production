/**
 * Fixy ouvert au-dessus d'une fenêtre de l'écran (relecture du 18/12/2026) : Fixy (z-index 50, rendu après le contenu)
 * passe au-dessus des voiles des fenêtres d'Obras, d'Equipas et des contrats, que useFermetureParEchap ferme à Échap
 * par un écouteur posé sur window. Échap tapée dans Fixy ne ferme que Fixy : une saisie en cours dans la fenêtre de
 * l'écran (« Nouveau chantier » à moitié rempli) n'est pas perdue.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'

vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle, locale: 'fr' }),
  useLocale: () => 'fr',
}))
vi.mock('sonner', async () => (await import('@/tests/helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/fetch-authentifie', () => ({
  fetchAuthentifie: vi.fn(async () => new Response(JSON.stringify({ clients: [] }), { status: 200 })),
}))

import AiChatBot from '@/components/chat/AiChatBot'
import { ContratsSection } from '@/components/dashboard/GestionnaireSections'

const FENETRE = 'proDash.gestionnaire.contrats.nouveauContratModal'
const CHAMP_FIXY = "Message pour l'assistant IA"

beforeEach(() => {
  localStorage.clear()
  // jsdom n'a pas scrollIntoView (fil des messages de Fixy).
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => { cleanup() })

describe('Échap dans Fixy, fenêtre « Nouveau contrat » ouverte dessous', () => {
  it('Fixy se ferme, la fenêtre de l’écran reste ouverte', async () => {
    render(
      <>
        <ContratsSection artisan={{ id: 'fiche' } as never} />
        <AiChatBot
          artisan={{ id: 'fiche', company_name: 'Exemple' } as never}
          bookings={[]} services={[]} availability={[]} dayServices={{}} absences={[]}
          onCreateRdv={vi.fn()} onCreateDevis={vi.fn()} onNavigate={vi.fn()}
        />
      </>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'proDash.gestionnaire.contrats.nouveauContratBtn' }))
    expect(screen.getByRole('dialog', { name: FENETRE })).toBeInTheDocument()
    fireEvent.keyDown(await screen.findByTitle('Fixy — votre assistant'), { key: 'Enter' })
    fireEvent.keyDown(screen.getByLabelText(CHAMP_FIXY), { key: 'Escape' })
    expect(screen.queryByLabelText(CHAMP_FIXY)).toBeNull()
    expect(screen.getByRole('dialog', { name: FENETRE })).toBeInTheDocument()
    // Échap tapée hors de Fixy ferme bien la fenêtre de l'écran.
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: FENETRE })).toBeNull()
  })
})
