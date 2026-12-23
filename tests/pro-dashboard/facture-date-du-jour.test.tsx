/**
 * Devis transformé en facture depuis le tableau de bord pro (« Aller à la facture »), en France juste après minuit
 * (23/12/2026) : la facture est datée du jour du poste, et une prestation prévue ce jour-là n'est pas prise pour une
 * prestation à venir.
 *
 * La date passait par l'heure UTC, la veille en France entre minuit et 1 h (2 h l'été) : le brouillon et le formulaire
 * recevaient la veille, et l'écran proposait une facture d'acompte pour un travail du jour.
 *
 * Banc de la page entière (tests/helpers/tableau-de-bord-pro-simule.ts) avec le VRAI useBookings.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { simulerLocation, type LocationSimulee } from '../helpers/simulations-dashboard'
import { creerBancPage, proprietesRecues, reinitialiserBancPage, simulationsDeLaPage } from '../helpers/tableau-de-bord-pro-simule'
import { dansLeFuseau } from '../helpers/fuseau'

const banc = creerBancPage()
for (const [chemin, fabrique] of Object.entries(simulationsDeLaPage(banc, { reservationsReelles: true }))) vi.doMock(chemin, fabrique)

const DEVIS_SECTION = 'dashboard/DevisSection'
const FACTURES_SECTION = 'dashboard/FacturesSection'
banc.etat.formulaires = [{ fragment: FACTURES_SECTION, ouvert: 'showFactureForm', document: 'convertingDevis' }]

const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', legal_form: 'EI' }
const UTILISATEUR = {
  id: 'compte-1', email: 'artisan@example.com', app_metadata: { role: 'artisan' }, user_metadata: { company_name: 'Société Exemple' },
  aud: 'authenticated', created_at: '2026-01-01T00:00:00Z',
}
const DEVIS = {
  id: '6f1c2a34-0000-4000-8000-0000000000f2', docNumber: 'DEV-2026-005', docType: 'devis', status: 'accepte', docDate: '2026-12-10',
  clientName: 'Marie Martin', lines: [{ id: 1, description: 'Remplacement du mitigeur', qty: 1, priceHT: 180, tvaRate: 10, totalHT: 180 }],
}

let lieu: LocationSimulee
beforeEach(() => {
  reinitialiserBancPage(banc, FICHE)
  lieu = simulerLocation('/fr/pro/dashboard/')
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  lieu.restaurer()
})

/** « Facturer » de la liste des devis, puis « Aller à la facture » ; rend le brouillon enregistré et le formulaire ouvert. */
async function facturer(devis: Record<string, unknown>) {
  const { default: TableauDeBord } = await import('@/app/(commun)/pro/dashboard/page')
  banc.etat.recherche = 'p=devis'
  banc.getSession.mockResolvedValue({ data: { session: { user: UTILISATEUR, access_token: 'jeton' } }, error: null })
  let container!: HTMLElement
  await act(async () => {
    container = render(<TableauDeBord />).container
    await new Promise((r) => setTimeout(r, 30))
  })
  await waitFor(() => expect(proprietesRecues(banc.etat, DEVIS_SECTION)).toBeDefined())
  const convertir = proprietesRecues(banc.etat, DEVIS_SECTION)?.convertDevisToFacture as (d: unknown) => void
  await act(async () => { convertir(devis) })
  await act(async () => {
    fireEvent.click(screen.getByText('Aller à la facture'))
    // Le formulaire s'ouvre 60 ms après le changement d'écran.
    await new Promise((r) => setTimeout(r, 120))
  })
  const formulaire = await waitFor(() => {
    const trouve = container.querySelector(`main [data-dynamique*="${FACTURES_SECTION}"] form[data-document]`)
    expect(trouve).not.toBeNull()
    return trouve as Element
  })
  return {
    brouillon: (JSON.parse(localStorage.getItem(`fixit_drafts_${FICHE.id}`) || '[]') as Array<Record<string, unknown>>)[0],
    formulaire: JSON.parse(formulaire.getAttribute('data-document') ?? 'null') as Record<string, unknown>,
  }
}

describe('devis → facture, en France le 1er janvier à 0 h 30', () => {
  dansLeFuseau('Europe/Paris')
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T23:30:00Z') }) })

  it('brouillon enregistré et formulaire ouvert : datés du jour, pas de la veille', async () => {
    const { brouillon, formulaire } = await facturer(DEVIS)
    expect(brouillon).toMatchObject({ docType: 'facture', docDate: '2027-01-01' })
    expect(formulaire).toMatchObject({ docType: 'facture', docDate: '2027-01-01' })
  })

  it('prestation du jour : facture ordinaire, sans proposer une facture d’acompte', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { brouillon } = await facturer({ ...DEVIS, prestationDate: '2027-01-01' })
    expect(confirmer).not.toHaveBeenCalled()
    expect(brouillon.factureSubType).toBe('standard')
  })
})
