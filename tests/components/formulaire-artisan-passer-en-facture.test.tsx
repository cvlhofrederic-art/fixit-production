/**
 * « Passer en facture » du formulaire de devis de l'artisan (components/DevisFactureForm.tsx, 25/12/2026) : la facture
 * naît à côté du devis, par la conversion de la liste (useBookings.convertDevisToFacture).
 *
 * Le bouton et l'onglet « Facture » changeaient le type du document ouvert : la facture gardait la date, le numéro DEV-…
 * et l'identifiant du devis. Antidatée, hors de la série FACT, elle prenait sa place à l'enregistrement. Un document
 * numéroté ou émis ne change plus de type.
 *
 * Vrais écrans Devis et Factures, vrai formulaire, vrai useBookings. Données fictives.
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/pdf/download-saved-devis', () => ({ downloadSavedDevis: vi.fn() }))
vi.mock('@/lib/pdf/devis-generator-v2', async () => (await import('../helpers/mocks-formulaires-devis')).generateurPdfV2Espion())
vi.mock('@/lib/hooks/useOrgRoleContext', () => ({
  useOrgRoleContext: () => ({ orgRole: 'artisan', isV5: true, useBtpDesign: false }),
}))

import DevisFactureForm from '@/components/DevisFactureForm'
import DevisSection from '@/components/dashboard/DevisSection'
import FacturesSection from '@/components/dashboard/FacturesSection'
import { useBookings } from '@/hooks/dashboard/useBookings'

const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Entreprise Exemple', email: 'contact@exemple.test', phone: '', bio: '' }
const CLE_DOCS = `fixit_documents_${FICHE.id}`
const CLE_BROUILLONS = `fixit_drafts_${FICHE.id}`
const ID_FACTURE = '6f1c2a34-0000-4000-8000-00000000f001'

/** Devis émis le 10/12, complet pour la validation (assurance, immatriculation, ligne chiffrée). */
const DEVIS = {
  id: '6f1c2a34-0000-4000-8000-00000000d042', docType: 'devis', docNumber: 'DEV-2026-042', docTitle: 'Salle de bain',
  docDate: '2026-12-10', status: 'envoye', sentAt: '2026-12-10T09:00:00.000Z', savedAt: '2026-12-10T09:00:00.000Z',
  clientName: 'M. Test', notes: 'Accès par la cour', companyStatus: 'ei', companySiret: '00000000000000', companyRCS: 'RM 00',
  insuranceName: 'Assureur Exemple', insuranceNumber: 'POLICE-1', tvaEnabled: false, acomptesEnabled: false, acomptes: [],
  lines: [{ id: 1, description: 'Pose', qty: 1, unit: 'f', priceHT: 1000, tvaRate: 0, totalHT: 1000 }], materialLines: [], fraisAnnexes: [],
}
const FACTURE = { ...DEVIS, id: '6f1c2a34-0000-4000-8000-00000000f090', docType: 'facture', docNumber: 'FACT-2026-090' }
const { docNumber: _numero, sentAt: _envoi, ...DEVIS_SANS_NUMERO } = DEVIS
const BROUILLON = { ...DEVIS_SANS_NUMERO, status: 'brouillon' }

/** Les deux écrans comme la page du tableau de bord les affiche : Factures dès que la conversion ouvre son formulaire. */
function TableauDeBord({ documents }: Readonly<{ documents: unknown[] }>) {
  const etat = useBookings(FICHE, [], false)
  const communs = {
    artisan: FICHE, services: [], bookings: [], savedDocuments: documents, setSavedDocuments: vi.fn(),
    convertingDevis: etat.convertingDevis, setConvertingDevis: etat.setConvertingDevis,
  }
  if (etat.showFactureForm) {
    return <FacturesSection {...(communs as unknown as Parameters<typeof FacturesSection>[0])}
      showFactureForm setShowFactureForm={etat.setShowFactureForm} openFactureForm={vi.fn()} />
  }
  return <DevisSection {...(communs as unknown as Parameters<typeof DevisSection>[0])}
    showDevisForm={etat.showDevisForm} setShowDevisForm={etat.setShowDevisForm} openDevisForm={vi.fn()}
    convertDevisToFacture={(devis) => etat.convertDevisToFacture(devis as unknown as Record<string, unknown>, ID_FACTURE)} />
}

/** Écran Factures, formulaire ouvert : il est monté sans conversion (aucune prop onConvertToFacture). */
const ecranFacture = (document: unknown = null) => render(
  <FacturesSection {...({
    artisan: FICHE, services: [], bookings: [], savedDocuments: [], setSavedDocuments: vi.fn(), openFactureForm: vi.fn(),
    showFactureForm: true, setShowFactureForm: vi.fn(), convertingDevis: document, setConvertingDevis: vi.fn(),
  } as unknown as Parameters<typeof FacturesSection>[0])} />,
)

function ouvrirLeDevis(devis: Record<string, unknown>) {
  localStorage.setItem(devis.status === 'brouillon' ? CLE_BROUILLONS : CLE_DOCS, JSON.stringify([devis]))
  const rendu = render(<TableauDeBord documents={[devis]} />)
  fireEvent.click(screen.getByText('proDash.devis.ouvrir'))
  return rendu
}
const lire = (cle: string) => JSON.parse(localStorage.getItem(cle) || '[]') as Array<Record<string, unknown>>
const enregistres = () => lire(CLE_DOCS)
/** « Valider et envoyer », puis « Enregistrer sans envoyer » : rend la facture émise. */
async function validerLaFacture() {
  fireEvent.click(await screen.findByText('devis.validateAndSend'))
  fireEvent.click(await screen.findByText('Enregistrer sans envoyer'))
  await waitFor(() => expect(enregistres().some((d) => d.docType === 'facture')).toBe(true))
  return enregistres().find((d) => d.docType === 'facture')
}
const numeroDemande = () => waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/doc-number', expect.anything()))
const titre = (type: 'newDevis' | 'newFacture') => screen.queryAllByText(`devis.${type}`).length > 0
const dateEmission = (container: HTMLElement) => container.querySelector<HTMLInputElement>('input[type="date"]')?.value

formulaireIsoleParTest()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T10:00:00Z') })
  vi.stubGlobal('confirm', vi.fn(() => true))
  // Numérotation du serveur : une série par type de document.
  vi.stubGlobal('fetch', vi.fn(async (url: unknown, options?: RequestInit) => {
    if (!String(url).includes('/api/doc-number')) return new Response('{}', { status: 200 })
    const { docType } = JSON.parse(String(options?.body))
    return new Response(JSON.stringify({ number: docType === 'facture' ? 'FACT-2026-091' : 'DEV-2026-043' }), { status: 200 })
  }))
})
afterEach(() => { vi.useRealTimers() })

describe('artisan : « Passer en facture »', () => {
  it('devis émis : il reste ; la facture validée porte la date du jour et un numéro FACT', async () => {
    ouvrirLeDevis(DEVIS)
    fireEvent.click(screen.getByText('devis.convertToFacture'))
    // Le devis émis n'est pas réenregistré en brouillon.
    expect(lire(CLE_BROUILLONS)).toEqual([])
    await validerLaFacture()

    const [devis, facture, ...autres] = enregistres()
    expect(devis).toEqual(DEVIS)
    expect(facture).toMatchObject({
      id: ID_FACTURE, docType: 'facture', docNumber: 'FACT-2026-091', docDate: '2026-12-25', sourceDevisNumber: 'DEV-2026-042',
      // Ce que l'ancien bouton reportait déjà sur la facture : référence du devis, et jour même comme date de prestation.
      prestationDate: '2026-12-25', notes: 'Réf. devis: DEV-2026-042\nAccès par la cour',
    })
    expect(autres).toEqual([])
  })

  it('devis encore en brouillon : il reste, avec le numéro que porte déjà son PDF', async () => {
    ouvrirLeDevis(BROUILLON)
    fireEvent.click(screen.getByText('devis.downloadPdf'))
    await screen.findAllByText('DEV-2026-043')
    fireEvent.click(screen.getByText('devis.convertToFacture'))
    expect(lire(CLE_BROUILLONS)).toMatchObject([{ id: DEVIS.id, docType: 'devis', docNumber: 'DEV-2026-043', status: 'brouillon' }])
    expect(await validerLaFacture()).toMatchObject({ id: ID_FACTURE, docNumber: 'FACT-2026-091', sourceDevisNumber: 'DEV-2026-043' })
  })

  it('devis neuf encore vide : pas de brouillon vide dans la liste', () => {
    const convertir = vi.fn()
    render(<DevisFactureForm artisan={FICHE as never} services={[]} bookings={[]} initialDocType="devis"
      onBack={vi.fn()} onSave={vi.fn()} onConvertToFacture={convertir} />)
    fireEvent.click(screen.getByText('devis.convertToFacture'))
    expect(convertir).toHaveBeenCalledOnce()
    expect(lire(CLE_BROUILLONS)).toEqual([])
  })

  it('refus de la confirmation : le devis reste ouvert, rien n’est créé', () => {
    vi.mocked(confirm).mockReturnValue(false)
    ouvrirLeDevis(DEVIS)
    fireEvent.click(screen.getByText('devis.convertToFacture'))
    expect(titre('newDevis')).toBe(true)
    expect(enregistres()).toEqual([DEVIS])
  })

  it('écran Factures, sans conversion possible : pas de bouton sur un devis commencé là', () => {
    ecranFacture()
    fireEvent.click(screen.getByText('devis.devisTab'))
    expect(titre('newDevis')).toBe(true)
    expect(screen.queryByText('devis.convertToFacture')).toBeNull()
  })
})

describe('artisan : onglets « Devis » et « Facture »', () => {
  it.each([
    ['émis', DEVIS],
    ['en brouillon, numéro déjà réservé par un aperçu', { ...BROUILLON, docNumber: 'DEV-2026-042' }],
    ['marqué envoyé depuis la liste, sans numéro', DEVIS_SANS_NUMERO],
  ])('devis %s : l’onglet « Facture » ne change plus son type', (_cas, devis) => {
    ouvrirLeDevis(devis)
    fireEvent.click(screen.getByText('devis.factureTab'))
    expect(titre('newFacture')).toBe(false)
    expect(screen.getByText('devis.factureTab')).toBeDisabled()
  })

  it('facture émise : l’onglet « Devis » non plus', () => {
    ecranFacture(FACTURE)
    fireEvent.click(screen.getByText('devis.devisTab'))
    expect(titre('newDevis')).toBe(false)
  })

  it.each([
    ['PDF', async () => { fireEvent.click(screen.getByText('devis.downloadPdf')) }],
    ['e-mail (fenêtre d’envoi fermée)', async () => {
      fireEvent.click(screen.getByText('devis.validateAndSend'))
      fireEvent.click(await screen.findByText('Envoyer par email (PDF joint)'))
      fireEvent.click(screen.getByText('devis.cancel'))
    }],
  ])('%s en préparation, numéro DEV demandé : ni onglet « Facture », ni « Passer en facture »', async (_cas, lancer) => {
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {}))
    ouvrirLeDevis({ ...BROUILLON, clientEmail: 'client@exemple.test' })
    await lancer()
    await numeroDemande()
    expect(screen.getByText('devis.factureTab')).toBeDisabled()
    expect(screen.getByText('devis.convertToFacture')).toBeDisabled()
  })

  it('validation en attente du numéro, fenêtre fermée, onglet « Facture » : un seul devis, émis à sa place', async () => {
    let repondre = () => {}
    vi.mocked(fetch).mockImplementation((url) => new Promise((resoudre) => {
      if (String(url).includes('/api/doc-number')) repondre = () => resoudre(new Response(JSON.stringify({ number: 'DEV-2026-043' })))
    }))
    ouvrirLeDevis(BROUILLON)
    fireEvent.click(screen.getByText('devis.validateAndSend'))
    fireEvent.click(await screen.findByText('Enregistrer sans envoyer'))
    await numeroDemande()
    fireEvent.click(screen.getByText('devis.cancel'))
    fireEvent.click(screen.getByText('devis.factureTab'))
    repondre()
    await waitFor(() => expect(enregistres()).toMatchObject([{ id: BROUILLON.id, docType: 'devis', docNumber: 'DEV-2026-043' }]))
    expect(lire(CLE_BROUILLONS)).toEqual([])
  })

  it('brouillon sans numéro, commencé un autre jour : l’onglet ouvre une facture datée du jour, sous un autre identifiant', async () => {
    const { container } = ouvrirLeDevis(BROUILLON)
    expect(dateEmission(container)).toBe('2026-12-10')
    fireEvent.click(screen.getByText('devis.factureTab'))
    expect(titre('newFacture')).toBe(true)
    expect(dateEmission(container)).toBe('2026-12-25')

    // Au rechargement, la liste réunit devis et factures par identifiant : le brouillon de devis masquait la facture émise.
    const facture = await validerLaFacture()
    expect(facture?.id).not.toBe(BROUILLON.id)
    expect(lire(CLE_BROUILLONS)).toEqual([BROUILLON])
  })

  it('aller-retour entre les onglets : le devis retrouve son identifiant et sa date', () => {
    ouvrirLeDevis(BROUILLON)
    fireEvent.click(screen.getByText('devis.factureTab'))
    fireEvent.click(screen.getByText('devis.devisTab'))
    fireEvent.click(screen.getByText('devis.saveDraft'))
    expect(lire(CLE_BROUILLONS)).toMatchObject([{ id: BROUILLON.id, docType: 'devis', docDate: '2026-12-10' }])
  })
})
