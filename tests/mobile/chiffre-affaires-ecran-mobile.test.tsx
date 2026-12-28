/**
 * Accueil de l'appli des artisans (app/(commun)/pro/mobile/page.tsx), par la page entière : « Chiffre d'affaires ».
 * Constat du 28/12/2026 : il n'additionnait que les rendez-vous terminés, jamais les factures. Un artisan qui facture sans
 * passer par les rendez-vous y lisait 0 €. Les factures comptent d'abord, celles de l'appareil et celles de la base ; les
 * rendez-vous seulement s'il n'y a aucune facture, comme sur l'ordinateur.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import MobileHomeSection from '@/components/pro-mobile/pages/MobileHomeSection'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import { creerBancEcranMobile, simulationsEcranMobile } from '../helpers/ecran-mobile-simule'

const banc = creerBancEcranMobile()
for (const [chemin, fabrique] of Object.entries(simulationsEcranMobile(banc, MobileHomeSection))) vi.doMock(chemin, fabrique)

const CLE = `fixit_documents_${banc.fiche.id}`
const facture = (docNumber: string, status: string, montant: number) => ({
  id: docNumber, docType: 'facture', docNumber, status, docDate: '2026-12-02',
  lines: [{ id: 1, description: 'Travaux', qty: 1, unit: 'f', priceHT: montant, tvaRate: 20, totalHT: montant }],
})
const TERMINE = { id: 'rdv-1', artisan_id: banc.fiche.id, status: 'completed', booking_date: '2026-12-10', price_ht: 300, price_ttc: 300 }

type Lecture = (lignes: undefined, echec: () => void) => Promise<object[]>
const baseRepond = (lire: Lecture) => banc.lireDocuments.mockImplementation(lire)
/** La base ne répond qu'à l'appel rendu ici, même si l'écran ne l'a pas encore interrogée. */
function baseEnAttente(): (lus: object[]) => void {
  let repondre: (lus: object[]) => void = () => undefined
  const reponse = new Promise<object[]>((resolve) => { repondre = resolve })
  baseRepond(() => reponse)
  return repondre
}

/** Le montant, puis ce qu'il compte. */
const tuile = () => {
  const [montant, , detail] = [...screen.getByText('mob.revenue').parentElement!.children].map((e) => (e.textContent ?? '').replaceAll(/\s/g, ' '))
  return [montant, detail]
}
async function ouvrir() {
  const { default: MobileDashboard } = await import('@/app/(commun)/pro/mobile/page')
  render(<MobileDashboard />)
  await screen.findByText('mob.revenue', {}, { timeout: 5000 })
}

beforeEach(() => {
  localStorage.clear()
  banc.reservations = [TERMINE]
  baseRepond(async () => [])
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('« Chiffre d’affaires » de l’accueil', () => {
  it('compte les factures de la base, payées ou non, pas les annulées ni les brouillons, et laisse les rendez-vous', async () => {
    baseRepond(async () => [
      facture('F-1', 'paid', 7000), facture('F-2', 'pending', 1200), facture('F-3', 'cancelled', 500), facture('BR-4', 'draft', 90),
    ])
    await ouvrir()
    await waitFor(() => expect(tuile()).toEqual(['8 200 €', '2 mob.invoicesIssued']))
  })

  it('sans aucune facture : les rendez-vous terminés, comme avant', async () => {
    await ouvrir()
    await waitFor(() => expect(tuile()).toEqual(['300 €', '1 mob.completedPlural']))
  })

  it('une facture gardée par l’appareil s’affiche tout de suite ; la base, qui prime, la remplace', async () => {
    localStorage.setItem(CLE, JSON.stringify([facture('F-1', 'envoye', 7000)]))
    const repondre = baseEnAttente()
    await ouvrir()
    expect(tuile()).toEqual(['7 000 €', '1 mob.invoiceIssued'])
    repondre([facture('F-1', 'paid', 7500)])
    await waitFor(() => expect(tuile()).toEqual(['7 500 €', '1 mob.invoiceIssued']))
  })

  it('tant que la base n’a pas répondu, aucun montant : ni 0 €, ni celui des rendez-vous', async () => {
    const repondre = baseEnAttente()
    await ouvrir()
    expect(tuile()).toEqual(['—', ' '])
    repondre([facture('F-1', 'paid', 7000)])
    await waitFor(() => expect(tuile()).toEqual(['7 000 €', '1 mob.invoiceIssued']))
  })

  it.each<[string, Lecture]>([
    ['refuse', async (_lignes, echec) => { echec(); return [] }],
    ['ne répond pas', async () => { throw new Error('réseau') }],
  ])('la base %s : l’écran le dit, puis compte la copie remise par le serveur', async (_cas, lire) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    baseRepond(lire)
    await ouvrir()
    await waitFor(() => expect(tuile()).toEqual(['—', 'mob.invoicesNotLoaded']))
    localStorage.setItem(CLE, JSON.stringify([facture('F-1', 'paid', 7000)]))
    act(() => { globalThis.dispatchEvent(new Event(EVENEMENT_STOCKAGE_RESTAURE)) })
    expect(tuile()).toEqual(['7 000 €', '1 mob.invoiceIssued'])
  })

  it('ne fait que lire : la copie de l’appareil reste telle quelle', async () => {
    const copie = JSON.stringify([facture('F-1', 'envoye', 7000)])
    localStorage.setItem(CLE, copie)
    baseRepond(async () => [facture('F-1', 'paid', 7000), facture('F-2', 'paid', 100)])
    await ouvrir()
    await waitFor(() => expect(tuile()[0]).toBe('7 100 €'))
    expect(localStorage.getItem(CLE)).toBe(copie)
  })
})
