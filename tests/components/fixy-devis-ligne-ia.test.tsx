// Fixy (components/chat/AiChatBot.tsx), réponse de l'IA : « fais un devis pour Dupont, élagage, 850 euros » rend une
// action open_devis_form { clientName, clientAddress, service, amount } (exemple du prompt de app/api/fixy-ai/route.ts).
// Le formulaire ne lit que `lines` : la prestation et le montant n'y arrivaient jamais, le devis s'ouvrait sans ligne
// (suite de la PR #976, 09/12/2026). La ligne suit désormais la règle de la lecture locale du message : montant dicté =
// ce que paie le client, HT au taux normal du pays de l'écran ; sans montant, prix unique de la prestation du catalogue
// de même nom (relectures du 09/12/2026 : le catalogue enregistre une fourchette ; ni un mot commun ni un nom seulement
// contenu dans la prestation dictée ne suffisent).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt', donnees: {} as Record<string, unknown>, action: 'open_devis_form', iaEnPanne: false, enregistre: true }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle, locale: etat.locale }),
  useLocale: () => etat.locale,
}))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
// L'IA répond par une action côté client (formulaire prérempli) ; aucun client enregistré.
vi.mock('@/lib/fetch-authentifie', () => ({
  // IA en panne : { success: false } sans réponse, Fixy lit alors le message lui-même (processMessageFallback).
  fetchAuthentifie: vi.fn(async (url: string) => new Response(JSON.stringify(url.startsWith('/api/fixy-ai')
    ? (etat.iaEnPanne ? { success: false } : { success: true, response: 'Voici le document.', client_actions: [{ type: etat.action, data: etat.donnees }] })
    : { clients: [] }), { status: 200 })),
}))

import AiChatBot from '@/components/chat/AiChatBot'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import type { Artisan } from '@/lib/types'

const TEXTES = {
  fr: { bouton: 'Fixy — votre assistant', champ: "Message pour l'assistant IA" },
  pt: { bouton: 'Fixy, o seu assistente', champ: 'Mensagem para o assistente IA' },
}
// Prestations telles que les écrans du catalogue les enregistrent (hooks/dashboard/useServices.ts) : prix minimum dans
// price_ht, maximum dans price_ttc, étiquette [unit|min|max] dans la description.
const CATALOGUE = [
  { id: 's1', name: 'Taille de haies', description: '[unit:forfait|min:150|max:150] [scope:mo]', price_ht: 150, price_ttc: 150 },
  { id: 's2', name: 'Élagage d’arbres', description: '[unit:forfait|min:400|max:900] [scope:mo]', price_ht: 400, price_ttc: 900 },
]

/**
 * Demande un document à Fixy, confirme (carte de la réponse de l'IA ; « ✓ Confirmer » de la lecture locale), et rend les
 * données transmises au formulaire (onCreateDevis) ou, pour un rendez-vous, à l'agenda (onCreateRdv).
 */
async function demander(
  message: string, confirmer = '✅ Confirmer', services = CATALOGUE, rappel: 'onCreateDevis' | 'onCreateRdv' = 'onCreateDevis',
  horaires: Parameters<typeof AiChatBot>[0]['availability'] = [],
): Promise<Record<string, unknown>> {
  const rappels = { onCreateDevis: vi.fn(), onCreateRdv: vi.fn(async () => etat.enregistre) }
  const textes = TEXTES[etat.locale]
  render(
    <AiChatBot
      artisan={{ id: 'art-fixy-ligne', company_name: 'Jardins Exemple' } as unknown as Artisan}
      bookings={[]} services={services} availability={horaires} dayServices={{}} absences={[]}
      onCreateRdv={rappels.onCreateRdv} onCreateDevis={rappels.onCreateDevis} onNavigate={vi.fn()}
    />,
  )
  fireEvent.keyDown(await screen.findByTitle(textes.bouton), { key: 'Enter' })
  const champ = screen.getByLabelText(textes.champ)
  fireEvent.change(champ, { target: { value: message } })
  fireEvent.submit(champ.closest('form')!)
  fireEvent.click(await screen.findByRole('button', { name: confirmer }))
  await waitFor(() => expect(rappels[rappel]).toHaveBeenCalledTimes(1))
  return rappels[rappel].mock.calls[0][0]
}

beforeEach(() => {
  localStorage.clear()
  etat.locale = 'fr'
  etat.action = 'open_devis_form'
  etat.iaEnPanne = false
  etat.enregistre = true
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
    etat.donnees = { clientName: 'Dupont', clientAddress: 'Résidence Les Pins', service: 'Élagage d’arbres', amount: 850 }
    const devis = await demander('fait un devis pour dupont résidence les pins élagage huit cent cinquante euros')
    expect(devis).toMatchObject({ docType: 'devis', clientName: 'Dupont', clientAddress: 'Résidence Les Pins' })
    expect(devis.lines).toEqual([expect.objectContaining({
      // Prestation nommée au catalogue : son nom ; le montant dicté prime sur sa fourchette de prix.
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

  it('prestation du catalogue sans montant : son prix unique, le même avec ou sans TVA', async () => {
    etat.donnees = { clientName: 'Lefevre', service: 'Taille de haies' }
    const devis = await demander('devis lefevre taille de haies')
    expect(devis.lines).toEqual([expect.objectContaining({ description: 'Taille de haies', priceHT: 150, tvaRate: 20, memePrixSansTva: true })])
    expect((devis.lines as object[])[0]).not.toHaveProperty('prixTtc')
  })

  it('prestation du catalogue à fourchette, sans montant : prix à fixer (le minimum était pris comme HT)', async () => {
    etat.donnees = { clientName: 'Lefevre', service: 'Élagage d’arbres' }
    const devis = await demander('devis lefevre élagage')
    expect(devis.lines).toEqual([expect.objectContaining({ description: 'Élagage d’arbres', priceHT: 0, totalHT: 0 })])
  })

  it('un seul mot commun avec le catalogue : l’intitulé dicté, sans le prix d’une autre prestation', async () => {
    etat.donnees = { clientName: 'Lefevre', service: 'Taille de rosiers' }
    const devis = await demander('devis lefevre taille de rosiers')
    expect(devis.lines).toEqual([expect.objectContaining({ description: 'Taille de rosiers', priceHT: 0 })])
  })

  it('nom d’une prestation seulement contenu dans la prestation dictée : l’intitulé dicté, sans son prix', async () => {
    etat.donnees = { clientName: 'Lefevre', service: 'Taille de haies et évacuation des déchets' }
    const devis = await demander('devis lefevre taille de haies et évacuation des déchets')
    expect(devis.lines).toEqual([expect.objectContaining({ description: 'Taille de haies et évacuation des déchets', priceHT: 0 })])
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

  it('l’IA reçoit chaque prestation avec son étiquette : sa consigne annonce le prix lu dedans (18/12/2026)', async () => {
    etat.donnees = { clientName: 'Lefevre', service: 'Taille de haies' }
    await demander('devis lefevre taille de haies')
    const [, envoi] = vi.mocked(fetchAuthentifie).mock.calls.filter(([url]) => String(url).startsWith('/api/fixy-ai')).at(-1)!
    const { context } = JSON.parse(String((envoi as RequestInit).body))
    expect(context.services).toEqual(CATALOGUE.map(s => expect.objectContaining({ id: s.id, description: s.description })))
  })

  it('l’IA reçoit la plage RDV du jour, pas la plage « visite » : elle annonçait fermé un jour ouvert (22/12/2026)', async () => {
    etat.donnees = { clientName: 'Lefevre' }
    const plage = (slot_type: string, is_available: boolean) => (
      { id: slot_type, day_of_week: 1, slot_type, is_available, start_time: '08:00', end_time: '17:30' }
    )
    await demander('devis lefevre', undefined, undefined, undefined, [plage('visite', false), plage('rdv', true)])
    const envoi = vi.mocked(fetchAuthentifie).mock.calls.findLast(([url]) => String(url).startsWith('/api/fixy-ai'))?.[1]
    expect(JSON.parse(String((envoi as RequestInit).body)).context.availability).toEqual([expect.objectContaining({ id: 'rdv', is_available: true })])
  })
})

describe('Fixy, IA en panne : lecture locale du message', () => {
  it('prestation du catalogue reconnue : son prix unique, annoncé comme prix du catalogue et non comme montant TTC', async () => {
    etat.iaEnPanne = true
    const devis = await demander('fais un devis pour Lefevre taille de haies', '✓ Confirmer')
    // Titre en gras, valeur dans le paragraphe qui le contient.
    expect(screen.getByText(/Prix du catalogue/).parentElement?.textContent).toContain('Prix du catalogue : 150.00€')
    expect(screen.queryByText(/Montant TTC/)).toBeNull()
    expect(devis.lines).toEqual([expect.objectContaining({ description: 'Taille de haies', priceHT: 150, memePrixSansTva: true })])
  })

  it('prestation à fourchette : aucun prix annoncé (le maximum l’était, la ligne s’ouvrait au minimum)', async () => {
    etat.iaEnPanne = true
    const devis = await demander('fais un devis pour Lefevre élagage d’arbres', '✓ Confirmer')
    expect(screen.queryByText(/Prix du catalogue|Montant TTC/)).toBeNull()
    expect(devis.lines).toEqual([expect.objectContaining({ description: 'Élagage d’arbres', priceHT: 0 })])
  })

  // 18/12/2026 : le séparateur de milliers coupait le montant dicté, la ligne partait à 250 €.
  it('montant « 1 250 € » : la ligne part à 1 250 € TTC', async () => {
    etat.iaEnPanne = true
    const devis = await demander('fais un devis pour Lefevre taille de haies 1 250 €', '✓ Confirmer')
    expect(screen.getByText(/Montant TTC/).parentElement?.textContent).toContain('Montant TTC : 1250.00€')
    expect(devis.lines).toEqual([expect.objectContaining({ description: 'Taille de haies', priceHT: 1041.67, tvaRate: 20, prixTtc: 1250 })])
  })

  it('sur /pt, « 1.250 € » : la ligne part à 1 250 € c/ IVA', async () => {
    etat.iaEnPanne = true
    etat.locale = 'pt'
    const devis = await demander('orçamento para o Sr. Silva 1.250 €', '✓ Confirmar')
    expect(devis.lines).toEqual([expect.objectContaining({ description: 'Serviço', priceHT: 1016.26, tvaRate: 23, prixTtc: 1250 })])
  })

  // 18/12/2026 : la première prestation dont un mot figurait dans le message était réservée (« Taille de haies » pour
  // « taille de rosiers »), et l'agenda en reprenait la durée et le prix.
  it('rendez-vous : la prestation nommée en entier est réservée', async () => {
    etat.iaEnPanne = true
    const rosiers = {
      id: 's3', name: 'Taille de rosiers', description: '[unit:forfait|min:80|max:80] [scope:mo]', price_ht: 80, price_ttc: 80,
    }
    const rdv = await demander('RDV mardi 15h taille de rosiers Mme Dupont', '✓ Confirmer', [...CATALOGUE, rosiers], 'onCreateRdv')
    expect(rdv).toMatchObject({ time: '15:00', service_id: 's3' })
  })

  // 19/12/2026 : l'adresse lue gardait le montant qui la suit, le devis s'ouvrait à l'adresse « 12 rue des Lilas 250 € ».
  it('adresse suivie du montant : le devis part à l’adresse seule, avec le montant dicté', async () => {
    etat.iaEnPanne = true
    const devis = await demander('fais un devis pour Lefevre au 12 rue des Lilas 250 €', '✓ Confirmer')
    expect(devis).toMatchObject({ clientAddress: '12 rue des Lilas', address: '12 rue des Lilas' })
    expect(devis.lines).toEqual([expect.objectContaining({ prixTtc: 250 })])
  })

  it('rendez-vous : l’adresse s’arrête avant le montant', async () => {
    etat.iaEnPanne = true
    const rdv = await demander('RDV mardi 15h au 12 rue des Lilas 80 € Mme Dupont', '✓ Confirmer', CATALOGUE, 'onCreateRdv')
    expect(rdv).toMatchObject({ time: '15:00', address: '12 rue des Lilas' })
  })

  // 26/12/2026 : « RDV créé avec succès » s'affichait sans attendre la base, même quand elle refusait le rendez-vous.
  it.each([
    [true, 'fr' as const, 'RDV mardi 15h taille de haies Mme Dupont', '✓ Confirmer', /RDV créé avec succès/, /Une erreur est survenue/],
    [false, 'fr' as const, 'RDV mardi 15h taille de haies Mme Dupont', '✓ Confirmer', /Une erreur est survenue/, /RDV créé avec succès/],
    [false, 'pt' as const, 'Marcação terça 15h Sra. Dupont', '✓ Confirmar', /Ocorreu um erro ao criar a marcação/, /Marcação criada com sucesso/],
  ])('rendez-vous enregistré : %s (%s) → Fixy dit ce qui s’est passé', async (enregistre, locale, message, confirmer, dit, tait) => {
    Object.assign(etat, { iaEnPanne: true, enregistre, locale })
    await demander(message, confirmer, CATALOGUE, 'onCreateRdv')
    expect(await screen.findByText(dit)).toBeInTheDocument()
    expect(screen.queryByText(tait)).toBeNull()
    expect(screen.queryByRole('button', { name: confirmer })).toBeNull()
  })
})
