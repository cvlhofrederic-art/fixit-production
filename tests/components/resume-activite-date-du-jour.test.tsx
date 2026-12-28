/** « Mon activité » (components/stats/ResumeActivite.tsx) : la demande porte la date du jour de l'appareil (23/12/2026). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { dansLeFuseau } from '../helpers/fuseau'
import ResumeActivite from '@/components/stats/ResumeActivite'

describe('« Mon activité », en France le 1er janvier à 0 h 30', () => {
  dansLeFuseau('Europe/Paris')
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('chaque période est demandée avec la date du jour', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T23:30:00Z') })
    const demande = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({
      resume: { mois_en_cours: { label: 'janvier 2027' } }, phrases: { phrase_principale: '', phrases_details: [], alertes: [], bonne_nouvelle: null },
    }))
    render(<ResumeActivite />)
    await waitFor(() => expect(screen.getByText('janvier 2027')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Mois dernier' }))
    await waitFor(() => expect(demande).toHaveBeenCalledTimes(2))
    expect(demande.mock.calls.map(([url]) => url)).toEqual([
      '/api/stats/resume?periode=mois_en_cours&aujourdhui=2027-01-01',
      '/api/stats/resume?periode=mois_precedent&aujourdhui=2027-01-01',
    ])
  })
})
