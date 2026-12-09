// Fixy (components/chat/AiChatBot.tsx), réponse de l'IA : « fais un devis pour Dupont, élagage, 850 euros » rend une
// action open_devis_form { clientName, clientAddress, service, amount } (exemple du prompt de app/api/fixy-ai/route.ts).
// Le formulaire ne lit que `lines` : la prestation et le montant n'y arrivaient jamais, le devis s'ouvrait sans ligne
// (suite de la PR #976, 09/12/2026). La ligne suit désormais la règle de la lecture locale du message : montant dicté =
// ce que paie le client, HT au taux normal du pays de l'écran ; sans montant, prix de la prestation du catalogue.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt', donnees: {} as Record<string, unknown>, action: 'open_devis_form' }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle, locale: etat.locale }),
  useLocale: () => etat.locale,
}))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
// L'IA répond par une action côté client (formulaire prérempli) ; aucun client enregistré.
vi.mock('@/lib/fetch-authentifie', () => ({
  fetchAuthentifie: vi.fn(async (url: string) => new Response(JSON.stringify(url.startsWith('/api/fixy-ai')
    ? { success: true, response: 'Voici le document.', client_actions: [{ type: etat.action, data: etat.donnees }] }
    : { clients: [] }), { status: 200 })),
}))

import AiChatBot from '@/components/chat/AiChatBot'
import type { Artisan } from '@/lib/types'

const TEXTES = {
  fr: { bouton: 'Fixy — votre assistant', champ: "Message pour l'assistant IA" },
  pt: { bouton: 'Fixy, o seu assistente', champ: 'Mensagem para o assistente IA' },
}
const CATALOGUE = [
  { id: 's1', name: 'Taille de haies', price_ht: 150, price_ttc: 180 },
  { id: 's2', name: 'Élagage d’arbres', price_ht: 400, price_ttc: 480 },
]

/** Demande un document à Fixy, confirme la carte, et rend les données transmises au formulaire. */
async function demander(message: string): Promise<Record<string, unknown>> {
  const onCreateDevis = vi.fn()
  const textes = TEXTES[etat.locale]
  render(
    <AiChatBot
      artisan={{ id: 'art-fixy-ligne', company_name: 'Jardins Exemple' } as unknown as Artisan}
      bookings={[]} services={CATALOGUE} availability={[]} dayServices={{}} absences={[]}
      onCreateRdv={vi.fn()} onCreateDevis={onCreateDevis} onNavigate={vi.fn()}
    />,
  )
  fireEvent.keyDown(await screen.findByTitle(textes.bouton), { key: 'Enter' })
  const champ = screen.getByLabelText(textes.champ)
  fireEvent.change(champ, { target: { value: message } })
  fireEvent.submit(champ.closest('form')!)
  fireEvent.click(await screen.findByRole('button', { name: '✅ Confirmer' }))
  await waitFor(() => expect(onCreateDevis).toHaveBeenCalledTimes(1))
  return onCreateDevis.mock.calls[0][0]
}

beforeEach(() => {
  localStorage.clear()
  etat.locale = 'fr'
  etat.action = 'open_devis_form'
  // jsdom n'a pas scrollIntoView (défilement du fil de messages)
  Element.prototype.scrollIntoView = vi.fn()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Fixy, réponse de l’IA : ligne du devis préparé', () => {
  it('prestation et montant dictés : une ligne, montant TTC ramené HT à 20 % en France', async () => {
    etat.donnees = { clientName: 'Dupont', clientAddress: 'Résidence Les Pins', service: 'Élagage', amount: 850 }
    const devis = await demander('fait un devis pour dupont résidence les pins élagage huit cent cinquante euros')
    expect(devis).toMatchObject({ docType: 'devis', clientName: 'Dupont', clientAddress: 'Résidence Les Pins' })
    expect(devis.lines).toEqual([expect.objectContaining({
      // Prestation reconnue au catalogue : son nom ; le montant dicté prime sur son prix.
      description: 'Élagage d’arbres', qty: 1, priceHT: 708.33, tvaRate: 20, totalHT: 708.33, prixTtc: 850,
    })])
  })

  it('facture sur /pt, montant en texte : 23 %', async () => {
    etat.locale = 'pt'
    etat.action = 'open_facture_form'
    etat.donnees = { clientName: 'Silva', service: 'Pintura de fachada', amount: '123' }
    const fatura = await demander('fatura para o Silva, pintura de fachada, 123 euros')
    expect(fatura.docType).toBe('facture')
    expect(fatura.lines).toEqual([expect.objectContaining({ description: 'Pintura de fachada', priceHT: 100, tvaRate: 23, prixTtc: 123 })])
  })

  it('prestation du catalogue sans montant : son prix', async () => {
    etat.donnees = { clientName: 'Lefevre', service: 'Taille de haies' }
    const devis = await demander('devis lefevre taille de haies')
    expect(devis.lines).toEqual([expect.objectContaining({ description: 'Taille de haies', priceHT: 150, tvaRate: 20, prixTtc: 180 })])
  })

  it('lignes déjà données par l’IA : gardées telles quelles', async () => {
    const lignes = [{ id: 9, description: 'Déplacement', qty: 1, unit: 'u', priceHT: 40, tvaRate: 20, totalHT: 40 }]
    etat.donnees = { clientName: 'Dupont', service: 'Élagage', amount: 850, lines: lignes }
    const devis = await demander('devis dupont')
    expect(devis.lines).toEqual(lignes)
  })

  it('ni prestation, ni montant, ni description : pas de ligne (le formulaire en ouvre une vide)', async () => {
    etat.donnees = { clientName: 'Dupont' }
    const devis = await demander('devis pour dupont')
    expect(devis).not.toHaveProperty('lines')
  })
})
