/**
 * Onglet Documents de l'appli des artisans (app/(commun)/pro/mobile/page.tsx), par la page entière : l'export comptable.
 * Il part des factures, relues au moment du clic, et plus des rendez-vous ; sans réponse de la base, aucun fichier.
 */
import type { ComponentProps, ComponentType } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type MobileDocumentsSection from '@/components/pro-mobile/pages/MobileDocumentsSection'
import { creerBancEcranMobile, simulationsEcranMobile } from '../helpers/ecran-mobile-simule'

type Proprietes = ComponentProps<typeof MobileDocumentsSection>
/** L'onglet lit lui-même les factures : il se charge après les simulations. */
let Documents: ComponentType<Proprietes>
const Onglet = (proprietes: Proprietes) => ('complianceDocs' in proprietes ? <Documents {...proprietes} /> : null)
const banc = creerBancEcranMobile()
banc.fiche.company_name = 'Société d’Essai & Fils'
for (const [chemin, fabrique] of Object.entries(simulationsEcranMobile(banc, Onglet))) vi.doMock(chemin, fabrique)
Documents = (await import('@/components/pro-mobile/pages/MobileDocumentsSection')).default

const facture = (docNumber: string, montant: number) => ({
  id: docNumber, docType: 'facture', docNumber, status: 'pending', docDate: '2026-12-02', clientName: 'Client Essai',
  lines: [{ id: 1, description: 'Travaux', qty: 1, unit: 'f', priceHT: montant, tvaRate: 10, totalHT: montant }],
})
const TERMINE = { id: 'rdv-1', artisan_id: banc.fiche.id, status: 'completed', booking_date: '2026-12-10', price_ht: 300, price_ttc: 300 }

let fichiers: Blob[]
let noms: string[]
/** Ouvre l'onglet Documents, l'export activé dans les réglages. */
async function ouvrir() {
  localStorage.setItem(`fixit_modules_artisan_${banc.fiche.id}`, JSON.stringify({ export_fec: true }))
  const { default: MobileDashboard } = await import('@/app/(commun)/pro/mobile/page')
  render(<MobileDashboard />)
  fireEvent.click(await screen.findByText('mob.nav.docs', {}, { timeout: 5000 }))
  return screen.findByText(/mob\.fecDownload/)
}
const lireFichier = (fichier: Blob) => new Promise<string>((resolve) => {
  const lecteur = new FileReader()
  lecteur.onload = () => resolve(String(lecteur.result))
  lecteur.readAsText(fichier)
})
/** Référence de chaque pièce du fichier enregistré, une fois. */
const pieces = async () => [...new Set((await lireFichier(fichiers[0])).split('\n').slice(1).map((l) => l.split('|')[8]))]

beforeEach(() => {
  localStorage.clear()
  fichiers = []
  noms = []
  banc.reservations = [TERMINE]
  banc.toastError.mockClear()
  banc.lireDocuments.mockImplementation(async () => [])
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) })))
  URL.createObjectURL = (blob) => { fichiers.push(blob as Blob); return 'blob:essai' }
  URL.revokeObjectURL = () => undefined
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { noms.push(this.download) })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Export comptable de l’appli', () => {
  it('écrit les factures et les dépenses, relues au clic, et aucun rendez-vous', async () => {
    banc.lireDocuments.mockImplementation(async () => [facture('F-1', 7000)])
    localStorage.setItem(`fixit_expenses_${banc.fiche.id}`, JSON.stringify([{ label: 'Location', amount: 350, date: '2026-12-03' }]))
    const bouton = await ouvrir()
    await screen.findByText('1 mob.invoiceIssued · mob.fecFormat')
    banc.lireDocuments.mockImplementation(async () => [facture('F-1', 7000), facture('F-2', 1200)])
    fireEvent.click(bouton)
    await waitFor(() => expect(noms).toHaveLength(1))
    expect(noms[0]).toMatch(/^FEC_Societe_d_Essai_Fils_\d{4}-\d\d-\d\d\.txt$/)
    expect(await pieces()).toEqual(['F-1', 'F-2', 'ACH-20261203-000003'])
    expect(banc.toastError).not.toHaveBeenCalled()
  })

  it.each([
    ['sans réponse de la base', async (_lignes: undefined, echec: () => void) => { echec(); return [facture('F-1', 7000)] }],
    ['si la lecture casse', async () => { throw new Error('réseau coupé') }],
  ])('%s : aucun fichier, et l’écran le dit', async (_cas, lire) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    banc.lireDocuments.mockImplementation(lire)
    fireEvent.click(await ouvrir())
    await waitFor(() => expect(banc.toastError).toHaveBeenCalledWith('mob.fecNotRead'))
    expect(fichiers).toHaveLength(0)
  })

  it('rien à exporter : pas de fichier vide, même avec un rendez-vous terminé', async () => {
    fireEvent.click(await ouvrir())
    await waitFor(() => expect(banc.toastWarning).toHaveBeenCalledWith('mob.fecEmpty'))
    expect(fichiers).toHaveLength(0)
  })
})
