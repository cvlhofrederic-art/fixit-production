/**
 * Onglets « Devis » et « Facture proforma » du formulaire de la société BTP (components/DevisFactureFormBTP.tsx,
 * 25/12/2026) : un document émis, ou déjà au numéro d'une série, ne change plus de type.
 *
 * L'onglet faisait d'un devis validé une facture à son numéro DEV-…, à sa date et à sa place dans la liste. Une société
 * facture un devis depuis la liste (« Facturer »). Vrai formulaire, données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'

const SOCIETE: ArtisanBasic = { id: 'fiche-btp', user_id: 'compte-btp', company_name: 'BATIR TEST SAS', email: 'contact@batir.test' }
const CLE_DOCS = `fixit_documents_${SOCIETE.id}`
const CLE_BROUILLONS = `fixit_drafts_${SOCIETE.id}`

const DEVIS = {
  id: '6f1c2a34-0000-4000-8000-00000000d120', docType: 'devis', docNumber: 'DEV-2026-120', status: 'envoye',
  docTitle: 'Ravalement', docDate: '2026-12-10', sentAt: '2026-12-10T09:00:00.000Z', clientName: 'SCI Test',
  lines: [{ id: 1, description: 'Ravalement de façade', qty: 1, unit: 'f', priceHT: 2000, tvaRate: 20, totalHT: 2000 }],
  materialLines: [], fraisLines: [], customTables: [], notes: '',
}
const FACTURE = { ...DEVIS, id: '6f1c2a34-0000-4000-8000-00000000f120', docType: 'facture', docNumber: 'FACT-2026-120' }
const BROUILLON = { ...DEVIS, docNumber: '', status: 'brouillon', sentAt: undefined }

function ouvrir(document: Record<string, unknown>) {
  const onBack = vi.fn()
  const { container } = render(
    <DevisFactureFormBTP artisan={SOCIETE} services={[]} bookings={[]} onBack={onBack} initialData={document as never} />,
  )
  return { onBack, dateEmission: () => container.querySelector<HTMLInputElement>('input[type="date"]')?.value }
}
const onglet = (nom: 'Devis' | 'Facture proforma') => within(document.querySelector<HTMLElement>('.dv-doc-type-switch')!).getByText(nom)
const bouton = (nom: string) => screen.getByText(nom, { selector: 'button' })
const actif = (nom: 'Devis' | 'Facture proforma') => onglet(nom).classList.contains('active')

formulaireIsoleParTest()
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T10:00:00Z') }) })
afterEach(() => { vi.useRealTimers() })

describe('société BTP : type d’un document déjà validé', () => {
  it('devis validé, onglet « Facture proforma » puis « Valider et enregistrer » : il reste un devis', async () => {
    localStorage.setItem(CLE_DOCS, JSON.stringify([DEVIS]))
    const { onBack } = ouvrir(DEVIS)
    fireEvent.click(onglet('Facture proforma'))
    fireEvent.click(bouton('Valider et enregistrer'))

    await waitFor(() => expect(onBack).toHaveBeenCalled())
    const documents = JSON.parse(localStorage.getItem(CLE_DOCS) || '[]') as Array<Record<string, unknown>>
    expect(documents).toHaveLength(1)
    expect(documents[0]).toMatchObject({ id: DEVIS.id, docType: 'devis', docNumber: 'DEV-2026-120', docDate: '2026-12-10' })
  })

  it('facture validée : l’onglet « Devis » est figé, même quand le sous-type « Acompte » a vidé le numéro affiché', () => {
    ouvrir(FACTURE)
    fireEvent.click(onglet('Devis'))
    expect(actif('Facture proforma')).toBe(true)
    fireEvent.click(screen.getByText('Facture d’acompte'))
    expect(screen.queryByText('FACT-2026-120')).toBeNull()
    expect(onglet('Devis')).toBeDisabled()
  })

  it('ancien brouillon de devis qui porte déjà un numéro DEV : figé aussi', () => {
    ouvrir({ ...BROUILLON, docNumber: 'DEV-2026-007' })
    fireEvent.click(onglet('Facture proforma'))
    expect(actif('Devis')).toBe(true)
  })

  it.each([['sans numéro', ''], ['au numéro provisoire BR', 'BR-2026-003']])(
    'brouillon %s, commencé un autre jour : l’onglet ouvre une facture datée du jour, à côté du devis', (_cas, docNumber) => {
      const brouillon = { ...BROUILLON, docNumber }
      localStorage.setItem(CLE_BROUILLONS, JSON.stringify([brouillon]))
      const { dateEmission } = ouvrir(brouillon)
      expect(dateEmission()).toBe('2026-12-10')
      fireEvent.click(onglet('Facture proforma'))
      expect(actif('Facture proforma')).toBe(true)
      expect(dateEmission()).toBe('2026-12-25')

      // Sous un même identifiant, le brouillon de devis remplaçait celui de la facture au rechargement.
      fireEvent.click(bouton('Enregistrer brouillon'))
      const [devis, facture, ...autres] = JSON.parse(localStorage.getItem(CLE_BROUILLONS) || '[]') as Array<Record<string, unknown>>
      expect(devis).toMatchObject({ id: BROUILLON.id, docType: 'devis', docDate: '2026-12-10' })
      expect(facture).toMatchObject({ docType: 'facture', docDate: '2026-12-25' })
      expect(facture.id).not.toBe(BROUILLON.id)
      expect(autres).toEqual([])
    },
  )

  it('facture en brouillon, onglet « Devis » cliqué pendant la validation : une seule facture, sans brouillon en double', async () => {
    const facture = { ...FACTURE, docNumber: 'BR-2026-001', status: 'brouillon', sentAt: undefined }
    localStorage.setItem(CLE_BROUILLONS, JSON.stringify([facture]))
    let repondre = () => {}
    vi.stubGlobal('fetch', vi.fn((url: unknown) => new Promise((resoudre) => {
      if (String(url).includes('/api/doc-number')) repondre = () => resoudre(new Response(JSON.stringify({ number: 'FACT-2026-121' })))
    })))
    const { onBack } = ouvrir(facture)
    fireEvent.click(bouton('Valider et enregistrer'))
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/doc-number', expect.anything()))
    fireEvent.click(onglet('Devis'))
    repondre()
    await waitFor(() => expect(onBack).toHaveBeenCalled())
    expect(JSON.parse(localStorage.getItem(CLE_DOCS) || '[]')).toMatchObject([{ id: facture.id, docType: 'facture', docNumber: 'FACT-2026-121' }])
    expect(JSON.parse(localStorage.getItem(CLE_BROUILLONS) || '[]')).toEqual([])
  })

  it('aller-retour entre les onglets : le devis retrouve son identifiant et sa date', () => {
    localStorage.setItem(CLE_BROUILLONS, JSON.stringify([BROUILLON]))
    ouvrir(BROUILLON)
    fireEvent.click(onglet('Facture proforma'))
    fireEvent.click(onglet('Devis'))
    fireEvent.click(bouton('Enregistrer brouillon'))
    const documents = JSON.parse(localStorage.getItem(CLE_BROUILLONS) || '[]') as Array<Record<string, unknown>>
    expect(documents).toMatchObject([{ id: BROUILLON.id, docType: 'devis', docDate: '2026-12-10' }])
  })
})
