/**
 * Assistant du client (components/chat/FixyChatGeneric.tsx) : il envoie la date du jour de l'appareil (23/12/2026). Sans
 * elle, la route /api/fixy-chat prend celle du serveur, à l'heure UTC : la veille en France juste après minuit.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { dansLeFuseau } from '../helpers/fuseau'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())

import FixyChatGeneric from '@/components/chat/FixyChatGeneric'

describe('assistant du client, en France le 1er janvier à 0 h 30', () => {
  dansLeFuseau('Europe/Paris')
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T23:30:00Z') })
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('le message part avec la date du jour, à côté du nom et du contexte', async () => {
    const envoi = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ success: true, response: 'Bonne année' }))
    render(<FixyChatGeneric role="locataire" userName="Client Exemple" context={{ immeuble: 'Résidence Exemple' }} getAuthToken={async () => 'jeton'} />)

    fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' })
    const saisie = screen.getByLabelText('Votre message')
    fireEvent.change(saisie, { target: { value: 'Quel jour sommes-nous ?' } })
    fireEvent.keyDown(saisie, { key: 'Enter' })
    await waitFor(() => expect(screen.getByText('Bonne année')).toBeTruthy())

    expect(envoi).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(envoi.mock.calls[0][1]?.body)).context)
      .toEqual({ aujourdhui: '2027-01-01', userName: 'Client Exemple', immeuble: 'Résidence Exemple' })
  })
})
