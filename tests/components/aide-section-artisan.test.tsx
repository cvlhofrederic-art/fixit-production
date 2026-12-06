/**
 * Aide du tableau de bord artisan (orgRole 'artisan', design V5) : « Abrir pedido de suporte » / « Ouvrir un ticket »
 * annonçait « Pedido criado: resposta em 24 h » / « Ticket créé — réponse sous 24h » sans rien transmettre, à côté d'une
 * adresse qui n'est pas celle du site et d'un numéro d'exemple (défaut constaté le 06/12/2026 sur origin/main). Même
 * correction que la société BTP (audit du 11/11/2026, tests/components/aide-section-btp.test.tsx) : l'adresse de
 * contact du site (lib/constants.ts), sans numéro d'exemple, et le bouton ouvre un e-mail vers elle.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { simulerLocation, type LocationSimulee } from '../helpers/simulations-dashboard'

const mocks = vi.hoisted(() => ({ locale: 'fr', toastInfo: vi.fn() }))

vi.mock('@/lib/i18n/context', () => ({ useLocale: () => mocks.locale }))
vi.mock('sonner', () => ({ toast: { info: mocks.toastInfo, error: vi.fn(), success: vi.fn() } }))

import AideSection from '@/components/dashboard/AideSection'
import { CONTACT_EMAIL } from '@/lib/constants'

let lieu: LocationSimulee

beforeEach(() => {
  vi.clearAllMocks()
  mocks.locale = 'fr'
  lieu = simulerLocation('/fr/artisan/dashboard/')
})

afterEach(() => {
  lieu.restaurer()
})

describe('Aide — artisan', () => {
  it('portugais : « Abrir pedido de suporte » abre um e-mail para o endereço de contacto do site, sem falso aviso', () => {
    mocks.locale = 'pt'
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="artisan" />)
    expect(container.textContent).toContain(CONTACT_EMAIL)
    expect(container.textContent).not.toContain('support@vitfix.io')

    fireEvent.click(screen.getByRole('button', { name: 'Abrir pedido de suporte' }))
    expect(mocks.toastInfo).not.toHaveBeenCalled()
    expect(lieu.navigations).toHaveLength(1)
    const lien = new URL(lieu.navigations[0])
    expect(lien.protocol).toBe('mailto:')
    expect(lien.pathname).toBe(CONTACT_EMAIL)
    expect(lien.searchParams.get('subject')).toBe('Pedido de assistência: profissional')
  })

  it('français : adresse du site, aucun numéro d’exemple, « Ouvrir un ticket » écrit à cette adresse', () => {
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="artisan" />)
    expect(container.textContent).toContain(CONTACT_EMAIL)
    expect(container.textContent).not.toContain('04 91 00 00 00')
    expect(container.textContent).not.toContain('support@vitfix.io')

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir un ticket' }))
    expect(mocks.toastInfo).not.toHaveBeenCalled()
    const lien = new URL(lieu.navigations[0])
    expect(lien.pathname).toBe(CONTACT_EMAIL)
    expect(lien.searchParams.get('subject')).toBe('Demande d’assistance — Artisan')
  })

  it('la réponse « Comment contacter le support ? » donne la même adresse, sans téléphone', () => {
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="artisan" />)
    fireEvent.click(screen.getByText('Comment contacter le support ?'))
    const reponse = container.querySelector('.v5-faq-a')
    expect(reponse?.textContent).toContain(CONTACT_EMAIL)
    expect(reponse?.textContent).not.toMatch(/Tél|04 91|support@/)
  })
})
