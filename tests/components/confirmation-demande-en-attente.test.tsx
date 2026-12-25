/**
 * Page de confirmation (app/(commun)/confirmation/page.tsx) : une demande que le professionnel doit encore valider, ou
 * qu'il a refusée, y était titrée « Réservation confirmée ! » (relevé du 22/12/2026).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import PageConfirmation from '@/app/(commun)/confirmation/page'
import { LanguageProvider } from '@/lib/i18n/context'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('id=reservation-1') }))
vi.mock('@/lib/realtime-reconnect', () => ({ subscribeWithReconnect: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: null } }) },
    channel: () => ({ on: () => ({}) }),
    removeChannel: vi.fn(),
  },
}))

const TEXTES = {
  fr: {
    envoyee: 'Réservation envoyée !', attente: 'En attente de confirmation.', confirmee: 'Réservation confirmée !',
    annulee: 'Réservation annulée', rappel: 'Vous recevrez un rappel avant votre rendez-vous.',
    envoi: "Votre demande a bien été envoyée à l'artisan", delai: "L'artisan a 48 h pour vous répondre, à compter de votre demande.",
  },
  pt: {
    envoyee: 'Reserva enviada!', attente: 'A aguardar confirmação.', confirmee: 'Reserva confirmada!',
    annulee: 'Reserva cancelada', rappel: 'Receberá um lembrete antes da sua marcação.',
    envoi: 'O seu pedido foi enviado ao profissional', delai: 'O profissional tem 48 h para lhe responder, a contar do seu pedido.',
  },
}

async function titreAffiche(locale: 'fr' | 'pt', status: string, created_at = '2026-12-20T09:00:00Z') {
  const reservation = { id: 'reservation-1', status, booking_date: '2026-12-23', booking_time: '10:00:00', duration_minutes: 60, created_at }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    json: async () => ({ data: url.startsWith('/api/booking-detail') ? reservation : [] }),
  })))
  render(<LanguageProvider initialLocale={locale}><PageConfirmation /></LanguageProvider>)
  return (await screen.findByRole('heading', { level: 1 })).textContent
}

afterEach(() => vi.unstubAllGlobals())

describe.each(['fr', 'pt'] as const)('page de confirmation sous la locale %s', (locale) => {
  const textes = TEXTES[locale]

  it('demande à valider par le professionnel : envoyée et en attente, pas confirmée', async () => {
    expect(await titreAffiche(locale, 'pending')).toBe(textes.envoyee)
    // Rien après la phrase : la date limite n'est pas rendue par la route, elle s'affichait « Invalid Date » sans garde.
    expect(screen.getByText(textes.attente).closest('p')).toHaveTextContent(new RegExp(`^⏳ ${textes.attente}$`))
    expect(document.body.textContent).not.toContain(textes.confirmee)
    // Le délai donné au professionnel dans sa notification ; la page promettait un contact « dans les 30 minutes ».
    expect(document.body.textContent).toContain(textes.delai)
    // Lue sans cache : sinon l'attente restait affichée au premier rechargement après l'accord du professionnel.
    expect(fetch).toHaveBeenCalledWith('/api/booking-detail?id=reservation-1', expect.objectContaining({ cache: 'no-store' }))
  })

  it('rendez-vous demandé pour le lendemain : les 48 h finiraient après lui, elles ne sont pas annoncées', async () => {
    expect(await titreAffiche(locale, 'pending', '2026-12-22T09:00:00Z')).toBe(textes.envoyee)
    expect(document.body.textContent).not.toContain('48 h')
  })

  it('réservation confirmée : titre inchangé, aucune attente annoncée', async () => {
    expect(await titreAffiche(locale, 'confirmed')).toBe(textes.confirmee)
    expect(screen.queryByText(textes.attente)).toBeNull()
    expect(screen.getByText(textes.envoi)).toBeInTheDocument()
    expect(screen.getByText(textes.rappel)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/48 h|30 minut/)
  })

  it('demande refusée ou annulée : le titre le dit, sans envoi ni rappel annoncés', async () => {
    expect(await titreAffiche(locale, 'cancelled')).toBe(textes.annulee)
    expect(screen.queryByText(textes.envoi)).toBeNull()
    expect(screen.queryByText(textes.rappel)).toBeNull()
  })
})

// La confirmation portugaise écrivait « TTC », et un montant décimal perdait ses centimes (« 61,5 € »).
it.each([
  ['fr', { price_ht: 1200, price_ttc: 1200 }, '1\u202f200 €TTC'],
  ['fr', { price_ht: 120, price_ttc: 180.5 }, '120 € – 180,50 €TTC'],
  ['pt', { price_ht: 61.5, price_ttc: 123 }, '61,50 € – 123 €c/ IVA'],
] as const)('montant de la demande sous la locale %s : %o se lit « %s »', async (locale, montants, lu) => {
  const reservation = { id: 'reservation-1', status: 'pending', booking_date: '2026-12-23', booking_time: '10:00:00', ...montants }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ json: async () => ({ data: url.startsWith('/api/booking-detail') ? reservation : [] }) })))
  render(<LanguageProvider initialLocale={locale}><PageConfirmation /></LanguageProvider>)
  await screen.findByRole('heading', { level: 1 })
  expect(document.body.textContent).toContain(lu)
})
