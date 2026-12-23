/**
 * Date d'émission proposée par les deux formulaires de devis et factures (artisan et société BTP) et par le bouton
 * « → Avoir » (23/12/2026) : le jour du poste, pas le jour UTC, qui est la veille en France entre minuit et 1 h (2 h
 * l'été). Un document déjà émis garde sa date. Échéance de la facture artisan : le bon jour, à toute heure.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { dansLeFuseau } from '../helpers/fuseau'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/pdf/download-saved-devis', () => ({ downloadSavedDevis: vi.fn() }))
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))
// Seule une société BTP a le bouton « → Avoir ».
vi.mock('@/lib/hooks/useOrgRoleContext', () => ({
  useOrgRoleContext: () => ({ orgRole: 'pro_societe', isV5: true, useBtpDesign: true }),
}))

import DevisFactureForm from '@/components/DevisFactureForm'
import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import FacturesSection from '@/components/dashboard/FacturesSection'

type Fiche = Parameters<typeof FacturesSection>[0]['artisan']
const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Entreprise Exemple', email: 'contact@exemple.test', phone: '', bio: '' } as Fiche

const LIGNES = [{ id: 1, description: 'Pose', qty: 1, unit: 'f', priceHT: 1000, tvaRate: 10, totalHT: 1000 }]
/** Facture tirée d'un devis du 10/12 : jamais antidatée, sa date d'émission est celle du jour. */
const FACTURE_A_EMETTRE = {
  id: '6f1c2a34-0000-4000-8000-00000000d001', docType: 'facture', docNumber: '', docTitle: 'Salle de bain', docDate: '2026-12-10',
  status: 'brouillon', clientName: 'M. Test', lines: LIGNES, materialLines: [], fraisLines: [],
}
const FACTURE_EMISE = { ...FACTURE_A_EMETTRE, docNumber: 'FACT-2026-090', status: 'envoye', sentAt: '2026-12-10T09:00:00.000Z' }

const FORMULAIRES = [
  ['artisan', (document?: unknown) => (
    <DevisFactureForm artisan={FICHE} services={[]} bookings={[]} onBack={vi.fn()} initialData={document as never} />
  )],
  ['société BTP', (document?: unknown) => (
    <DevisFactureFormBTP artisan={FICHE} services={[]} bookings={[]} onBack={vi.fn()} initialData={document as never} />
  )],
] as const

/** Valeurs des champs date du formulaire ; la première est la date d'émission dans les deux formulaires. */
const champsDate = (ecran: ReactElement) =>
  [...render(ecran).container.querySelectorAll<HTMLInputElement>('input[type="date"]')].map((champ) => champ.value)

formulaireIsoleParTest()
afterEach(() => { vi.useRealTimers() })

describe('date d’émission proposée, en France le 1er janvier à 0 h 30', () => {
  dansLeFuseau('Europe/Paris')
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T23:30:00Z') }) })

  for (const [qui, formulaire] of FORMULAIRES) {
    it(`${qui} : devis nouveau`, () => {
      expect(champsDate(formulaire())[0]).toBe('2027-01-01')
    })

    it(`${qui} : facture à émettre, tirée d’un devis de décembre`, () => {
      expect(champsDate(formulaire(FACTURE_A_EMETTRE))[0]).toBe('2027-01-01')
    })

    it(`${qui} : facture déjà émise, sa date ne bouge pas`, () => {
      expect(champsDate(formulaire(FACTURE_EMISE))[0]).toBe('2026-12-10')
    })
  }

  it('artisan : échéance proposée trente jours après le jour du poste', () => {
    // Condition de paiement libre : l'échéance n'est pas recalculée, celle qui est proposée à l'ouverture reste.
    expect(champsDate(FORMULAIRES[0][1]({ ...FACTURE_A_EMETTRE, paymentCondition: 'Selon convention' }))).toContain('2027-01-31')
  })

  it('société BTP : avoir préparé depuis une facture émise', () => {
    const openFactureForm = vi.fn()
    render(
      <FacturesSection
        artisan={FICHE} services={[]} bookings={[]}
        savedDocuments={[FACTURE_EMISE] as unknown as Parameters<typeof FacturesSection>[0]['savedDocuments']} setSavedDocuments={vi.fn()}
        showFactureForm={false} setShowFactureForm={vi.fn()} convertingDevis={null} setConvertingDevis={vi.fn()} openFactureForm={openFactureForm}
      />,
    )
    fireEvent.click(screen.getByTitle('proDash.factures.toAvoirTitle'))
    fireEvent.change(screen.getByPlaceholderText(/erreur de facturation/i), { target: { value: 'Annulation de la commande' } })
    fireEvent.click(screen.getByText("Préparer l'avoir"))
    expect(openFactureForm.mock.calls[0][0]).toMatchObject({ factureSubType: 'avoir', docDate: '2027-01-01' })
  })
})

/**
 * Une facture sans marque de rendu (lib/version-rendu.ts) vient d'un devis d'avant le 13/11/2026. Son échéance « fin de mois »
 * tombait la veille du dernier jour du mois, à toute heure, alors que le PDF téléchargé depuis la liste donnait le bon jour.
 */
describe('artisan : échéance d’une facture tirée d’un ancien devis, en France en plein jour', () => {
  dansLeFuseau('Europe/Paris')
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T10:00:00Z') }) })
  const EMISE = { ...FACTURE_EMISE, docDate: '2026-12-23', sentAt: '2026-12-23T09:00:00.000Z' }

  it.each([
    ['jamais émise : dernier jour du mois', FACTURE_A_EMETTRE, '2027-01-30', '2027-01-31'],
    ['émise avec cette échéance, puis rouverte : elle ne bouge pas', EMISE, '2027-01-31', '2027-01-31'],
    ['émise avec l’ancien calcul : l’échéance imprimée reste', EMISE, '2027-01-30', '2027-01-30'],
    ['au rendu complet : toujours le dernier jour du mois', { ...EMISE, versionRendu: 2 }, '2027-01-30', '2027-01-31'],
  ])('%s', (_cas, facture, paymentDue, attendue) => {
    expect(champsDate(FORMULAIRES[0][1]({ ...facture, paymentCondition: '30 jours fin de mois', paymentDue }))).toContain(attendue)
  })

  it('acompte émis le lendemain de sa facture, dont il recopie l’échéance : la sienne est recalculée', () => {
    expect(champsDate(FORMULAIRES[0][1]({ ...EMISE, factureSubType: 'acompte', paymentCondition: '30 jours', paymentDue: '2027-01-21' }))).toContain('2027-01-22')
  })
})

describe('artisan : échéance à l’heure de la Martinique', () => {
  dansLeFuseau('America/Martinique')
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T15:00:00Z') }) })

  it('trente jours après le 1er janvier : le 31', () => {
    expect(champsDate(FORMULAIRES[0][1]({ ...FACTURE_A_EMETTRE, versionRendu: 2, paymentCondition: '30 jours' }))).toContain('2027-01-31')
  })
})
