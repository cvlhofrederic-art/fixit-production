/**
 * Fenêtre de Fixy et barre des devis dans le design final (défauts vus par Frédéric le 28/12/2026) : quatre raccourcis serrés
 * sur une rangée, leurs emojis passaient sur les mots d'à côté ; au téléphone, le bouton « Envoyer » était coupé ; la barre
 * d'un devis flottait au milieu du document. La mise en page vient de coquille-finale.css, par des repères posés dans la
 * fenêtre : jsdom ne met rien en page, on vérifie donc que la feuille et la fenêtre parlent bien des mêmes repères.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle, locale: etat.locale }),
  useLocale: () => etat.locale,
}))
vi.mock('sonner', async () => (await import('@/tests/helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/fetch-authentifie', () => ({
  fetchAuthentifie: vi.fn(async () => new Response(JSON.stringify({ clients: [] }), { status: 200 })),
}))

import AiChatBot from '@/components/chat/AiChatBot'

const feuille = readFileSync(join(process.cwd(), 'app/(commun)/pro/dashboard/coquille-finale.css'), 'utf8').replaceAll('\r\n', '\n')

beforeEach(() => {
  localStorage.clear()
  // jsdom n'a pas scrollIntoView (fil des messages de Fixy).
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => { cleanup() })

describe('Fenêtre de Fixy dans le design final', () => {
  it.each([
    ['fr', ['Nouveau RDV', 'Mes dispos', 'Faire un devis', 'Mon planning'], 'Fixy — votre assistant'],
    ['pt', ['Nova marcação', 'Disponibilidades', 'Fazer orçamento', 'Planeamento'], 'Fixy, o seu assistente'],
  ])('%s : les quatre raccourcis et la ligne de saisie portent les repères que la feuille met en page', async (locale, raccourcis, bulle) => {
    etat.locale = locale
    render(
      <AiChatBot
        artisan={{ id: 'fiche', company_name: 'Exemple' } as never} bookings={[]} services={[]} availability={[]} dayServices={{}} absences={[]}
        onCreateRdv={vi.fn()} onCreateDevis={vi.fn()} onNavigate={vi.fn()}
      />,
    )
    fireEvent.keyDown(await screen.findByTitle(bulle), { key: 'Enter' })
    const fenetre = screen.getByRole('dialog')
    expect(fenetre).toHaveClass('fixy-cadre')
    const rangee = fenetre.querySelector<HTMLElement>('.fixy-raccourcis')
    expect(within(rangee as HTMLElement).getAllByRole('button').map((bouton) => bouton.lastChild?.textContent)).toEqual(raccourcis)
    expect(within(fenetre).getByRole('textbox').parentElement).toHaveClass('fixy-saisie')
    expect(feuille).toContain('.dn-app.dn-final .fixy-raccourcis { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }')
    expect(feuille).toContain('.dn-app.dn-final .fixy-saisie > input { min-width: 0; }')
    expect(feuille).toMatch(/@media \(max-width: 760px\), \(max-height: 712px\) \{\s*\.dn-app\.dn-final \.fixy-cadre \{/)
  })
})

describe('Barre du total d’un devis ou d’une facture', () => {
  it('sous elle, la zone qui défile ne garde pas la marge de la bulle, qui la tenait au milieu du document', () => {
    const barre = readFileSync(join(process.cwd(), 'components/dashboard/final/editeur/BarreDuBas.tsx'), 'utf8')
    expect(barre).toContain('className="card oc-barra"')
    expect(feuille).toContain('.v5-app.dn-app.dn-final .v5-ct:has(.vfx .oc-barra) { padding-bottom: 10px; }')
  })
})
