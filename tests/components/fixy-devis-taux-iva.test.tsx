// Fixy (components/chat/AiChatBot.tsx) — devis dicté quand l'IA ne répond pas (lecture locale du message), constat du
// 20/11/2026 : sur /pt, la ligne préparée partait à 20 % et le montant dicté (TTC) était divisé par 1,2. Elle part
// désormais au taux normal portugais (23 %, montant ÷ 1,23) ; en France, 20 % et ÷ 1,2 comme avant.
// Le 18/12/2026 : la croix qui ferme Fixy n'avait pas de nom pour les lecteurs d'écran (une icône seule).
// Le 23/12/2026 : entre 0 h et 1 h en France (2 h l'été), « Mon agenda » listait encore les rendez-vous de la veille.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

const langue = vi.hoisted(() => ({ locale: 'pt' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle, locale: langue.locale }),
  useLocale: () => langue.locale,
}))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
// L'IA ne répond pas (« success: false ») : Fixy lit le message lui-même. Aucun client enregistré.
vi.mock('@/lib/fetch-authentifie', () => ({
  fetchAuthentifie: vi.fn(async (url: string) => new Response(
    JSON.stringify(url.startsWith('/api/fixy-ai') ? { success: false } : { clients: [] }), { status: 200 },
  )),
}))

import AiChatBot from '@/components/chat/AiChatBot'
import type { Artisan } from '@/lib/types'
import { dansLeFuseau } from '../helpers/fuseau'

const TEXTES = {
  pt: { bouton: 'Fixy, o seu assistente', champ: 'Mensagem para o assistente IA', oui: 'sim' },
  fr: { bouton: 'Fixy — votre assistant', champ: "Message pour l'assistant IA", oui: 'oui' },
}

/** Ouvre la fenêtre de Fixy dans la langue de l'écran. */
async function ouvrirFixy(onCreateDevis = vi.fn(), bookings: Array<Record<string, unknown>> = []) {
  render(
    <AiChatBot
      artisan={{ id: 'art-fixy-iva', company_name: 'Canalizações Exemplo' } as unknown as Artisan}
      bookings={bookings as never} services={[]} availability={[]} dayServices={{}} absences={[]}
      onCreateRdv={vi.fn()} onCreateDevis={onCreateDevis} onNavigate={vi.fn()}
    />,
  )
  fireEvent.keyDown(await screen.findByTitle(TEXTES[langue.locale].bouton), { key: 'Enter' })
}

/** Écrit un message à Fixy et l'envoie. */
function envoyer(texte: string) {
  const champ = screen.getByLabelText(TEXTES[langue.locale].champ)
  fireEvent.change(champ, { target: { value: texte } })
  fireEvent.submit(champ.closest('form')!)
}

/** Dicte un devis à Fixy, confirme, et rend les données transmises au formulaire. */
async function dicterDevis(message: string): Promise<{ lines?: Array<Record<string, unknown>> }> {
  const onCreateDevis = vi.fn()
  const textes = TEXTES[langue.locale]
  await ouvrirFixy(onCreateDevis)
  envoyer(message)
  await waitFor(() => expect(screen.getByLabelText(textes.champ)).not.toBeDisabled())
  await waitFor(() => expect(document.body.textContent).toMatch(/\((sim\/não|oui\/non)\)/))
  envoyer(textes.oui)
  await waitFor(() => expect(onCreateDevis).toHaveBeenCalledTimes(1))
  return onCreateDevis.mock.calls[0][0]
}

beforeEach(() => {
  localStorage.clear()
  langue.locale = 'pt'
  // jsdom n'a pas scrollIntoView (défilement du fil de messages)
  Element.prototype.scrollIntoView = vi.fn()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Fixy : devis dicté, taux de la ligne préparée', () => {
  it('sur /pt : 23 %, montant dicté c/ IVA ÷ 1,23', async () => {
    const devis = await dicterDevis('Faz um orçamento para o Silva de 123 euros')
    expect(devis.lines).toHaveLength(1)
    expect(devis.lines![0]).toMatchObject({ tvaRate: 23, priceHT: 100, totalHT: 100 })
  })

  it('en France : 20 %, montant TTC ÷ 1,2 (inchangé)', async () => {
    langue.locale = 'fr'
    const devis = await dicterDevis('Fais un devis pour Dupont de 120 euros')
    expect(devis.lines).toHaveLength(1)
    expect(devis.lines![0]).toMatchObject({ tvaRate: 20, priceHT: 100, totalHT: 100 })
  })
})

describe('Fixy : « Mon agenda » à 0 h 30, heure de Paris', () => {
  dansLeFuseau('Europe/Paris')
  afterEach(() => { vi.useRealTimers() })

  it('les rendez-vous de la veille ne sont plus à venir', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T23:30:00Z') })
    langue.locale = 'fr'
    const rdv = (booking_date: string, client: string) => ({ id: client, booking_date, booking_time: '10:00', status: 'confirmed', notes: `Client: ${client}` })
    await ouvrirFixy(undefined, [rdv('2026-12-21', 'Mme Hier'), rdv('2026-12-22', 'Mme Jour')])
    envoyer('Mon agenda')
    await waitFor(() => expect(document.body.textContent).toContain('Mme Jour'))
    expect(document.body.textContent).toContain('mardi 22 décembre 2026')
    expect(document.body.textContent).not.toContain('Mme Hier')
  })
})

describe('Fixy : la croix de fermeture a un nom', () => {
  it.each([['pt', 'Fechar o Fixy'], ['fr', 'Fermer Fixy']] as const)('%s : « %s », et elle ferme la fenêtre', async (locale, nom) => {
    langue.locale = locale
    await ouvrirFixy()
    expect(screen.getByLabelText(TEXTES[locale].champ)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: nom }))
    expect(screen.queryByLabelText(TEXTES[locale].champ)).toBeNull()
  })
})
