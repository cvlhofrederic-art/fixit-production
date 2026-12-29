/**
 * Devis transformé en facture depuis le tableau de bord pro (app/(commun)/pro/dashboard/page.tsx, « Aller à la
 * facture ») : la facture brouillon reçoit un identifiant stable (UUID), comme tout document neuf (19/12/2026).
 *
 * Elle recevait un identifiant horodaté (Date.now()). La synchronisation (app/api/devis/sync) ne reconnaît un document à
 * son identifiant que s'il est un UUID ; sinon elle le cherche par son numéro : à l'émission, la facture était écrite
 * sur la ligne qui portait déjà ce numéro (une facture en attente pouvait être réécrite), et son brouillon pouvait
 * rester en base à côté. Ce chemin sert l'artisan et l'ancienne mise en page ; la société BTP facture par d'autres
 * boutons.
 *
 * Banc de la page entière (tests/helpers/tableau-de-bord-pro-simule.ts) avec le VRAI useBookings : DevisSection et
 * FacturesSection sont des repères qui rendent un formulaire simulé, figé sur le document reçu.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { simulerLocation, type LocationSimulee } from '../helpers/simulations-dashboard'
import { creerBancPage, proprietesRecues, reinitialiserBancPage, simulationsDeLaPage } from '../helpers/tableau-de-bord-pro-simule'
import { isStableDocId } from '@/lib/devis-utils'

const banc = creerBancPage()
const simulations = simulationsDeLaPage(banc, { reservationsReelles: true })
for (const [chemin, fabrique] of Object.entries(simulations)) vi.doMock(chemin, fabrique)

const DEVIS_SECTION = 'dashboard/DevisSection'
const FACTURES_SECTION = 'dashboard/FacturesSection'
banc.etat.formulaires = [
  { fragment: DEVIS_SECTION, ouvert: 'showDevisForm', document: 'convertingDevis' },
  { fragment: FACTURES_SECTION, ouvert: 'showFactureForm', document: 'convertingDevis' },
]

const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', legal_form: 'EI' }
const UTILISATEUR = {
  id: 'compte-1', email: 'artisan@example.com', app_metadata: { role: 'artisan' }, user_metadata: { company_name: 'Société Exemple' },
  aud: 'authenticated', created_at: '2026-01-01T00:00:00Z',
}
const DEVIS = {
  id: '6f1c2a34-0000-4000-8000-0000000000f1', docNumber: 'DEV-2026-004', docType: 'devis', status: 'accepte',
  clientName: 'Marie Martin', lines: [{ id: 1, description: 'Remplacement du mitigeur', qty: 1, priceHT: 180, tvaRate: 10, totalHT: 180 }],
}

let lieu: LocationSimulee
beforeEach(() => {
  reinitialiserBancPage(banc, FICHE)
  lieu = simulerLocation('/fr/pro/dashboard/')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  lieu.restaurer()
})

/** Document du formulaire de factures affiché dans la zone centrale (null : aucun formulaire). */
function factureOuverte(container: HTMLElement): Record<string, unknown> | null {
  const section = [...container.querySelectorAll('main [data-dynamique]')]
    .find((e) => (e.getAttribute('data-dynamique') ?? '').includes(FACTURES_SECTION))
  const formulaire = section?.querySelector('form[data-document]')
  return formulaire ? JSON.parse(formulaire.getAttribute('data-document') ?? 'null') : null
}

const lesBrouillons = () => JSON.parse(localStorage.getItem(`fixit_drafts_${FICHE.id}`) || '[]') as Array<Record<string, unknown>>

/** « Facturer » de la liste des devis (« Passer en facture » du formulaire prend le même chemin) : la fenêtre s'ouvre. */
async function demanderLaFacture(): Promise<HTMLElement> {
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
  await act(async () => { convertir(DEVIS) })
  return container
}

describe('devis → facture, « Aller à la facture » (artisan)', () => {
  it('« Fermer » ne crée aucune facture, et la fenêtre ne l\'annonce pas comme faite', async () => {
    await demanderLaFacture()
    expect(screen.getByRole('heading', { name: 'Facturer ce devis' })).toBeTruthy()
    expect(screen.getByText(/n’est créée qu’avec «\sAller à la facture\s»/)).toBeTruthy()
    expect(screen.queryByText(/transformé en facture/)).toBeNull()
    await act(async () => { fireEvent.click(screen.getByText('Fermer')) })
    expect(screen.queryByText('Aller à la facture')).toBeNull()
    expect(lesBrouillons()).toEqual([])
  })

  it('la facture brouillon reçoit un UUID, le même dans la liste et dans le formulaire', async () => {
    const container = await demanderLaFacture()
    await act(async () => {
      fireEvent.click(screen.getByText('Aller à la facture'))
      // Le formulaire s'ouvre 60 ms après le changement d'écran.
      await new Promise((r) => setTimeout(r, 120))
    })

    const brouillons = lesBrouillons()
    expect(brouillons).toHaveLength(1)
    expect(brouillons[0]).toMatchObject({ docType: 'facture', status: 'brouillon' })
    expect(isStableDocId(brouillons[0].id)).toBe(true)
    expect(brouillons[0].id).not.toBe(DEVIS.id)
    await waitFor(() => expect(factureOuverte(container)?.id).toBe(brouillons[0].id))
  })
})
