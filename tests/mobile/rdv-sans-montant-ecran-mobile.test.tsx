/**
 * Écran mobile du pro (app/(commun)/pro/mobile/page.tsx), carte d'un rendez-vous : une demande sans montant (« Sur devis »,
 * 0 en base, la moitié des réservations au relevé du 22/12/2026) y écrivait un « 0 » isolé. La section Accueil, chargée à la
 * demande, reçoit la carte de la page : elle est réduite ici à deux cartes, avec et sans montant.
 */
import type { ComponentType } from 'react'
import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { Booking } from '@/lib/types'
import { creerBancEcranMobile, simulationsEcranMobile } from '../helpers/ecran-mobile-simule'

const RDV = { artisan_id: 'fiche-artisan', status: 'pending', booking_date: '2026-12-28', booking_time: '10:00:00' }

function SectionReduite({ BookingCard }: { BookingCard?: ComponentType<{ booking: Booking; onProof: () => void; onStatusChange: () => void }> }) {
  if (!BookingCard) return null
  return [80, 0].map((price_ttc) => (
    <BookingCard key={price_ttc} booking={{ ...RDV, id: `rdv-${price_ttc}`, price_ttc } as Booking} onProof={vi.fn()} onStatusChange={vi.fn()} />
  ))
}

const banc = creerBancEcranMobile()
for (const [chemin, fabrique] of Object.entries(simulationsEcranMobile(banc, SectionReduite))) vi.doMock(chemin, fabrique)

it('carte d’un rendez-vous de l’écran mobile : le montant s’il existe, jamais un « 0 » isolé', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) })))
  const { default: MobileDashboard } = await import('@/app/(commun)/pro/mobile/page')
  render(<MobileDashboard />)
  expect(await screen.findByText('80 €', {}, { timeout: 5000 })).toBeInTheDocument()
  expect(screen.queryByText('0')).toBeNull()
  vi.unstubAllGlobals()
})
