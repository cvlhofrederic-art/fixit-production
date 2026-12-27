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
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
import { syncDocumentSafe } from '@/lib/document-sync'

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
const CORRIGE = { ...BROUILLON, clientName: 'Mme Corrigée' }
const AUTRE_BROUILLON = { ...BROUILLON, id: '6f1c2a34-0000-4000-8000-00000000d099', clientName: 'Autre client' }

/** La liste de la page relit les documents du navigateur. */
const relireLaListe = vi.fn()

/** Les deux écrans comme la page du tableau de bord les affiche : Factures dès que la conversion ouvre son formulaire. */
function TableauDeBord({ documents, rendezVous }: Readonly<{ documents: unknown[]; rendezVous: unknown[] }>) {
  const etat = useBookings(FICHE, [], false)
  const communs = {
    artisan: FICHE, services: [], bookings: rendezVous, savedDocuments: documents, setSavedDocuments: relireLaListe,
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

function ouvrirLeDevis(devis: Record<string, unknown>, rendezVous: unknown[] = []) {
  localStorage.setItem(devis.status === 'brouillon' ? CLE_BROUILLONS : CLE_DOCS, JSON.stringify([devis]))
  const rendu = render(<TableauDeBord documents={[devis]} rendezVous={rendezVous} />)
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
/** Devis lié à un rendez-vous (« Import rapide »), fenêtre d'envoi ouverte. */
const RENDEZ_VOUS = [{ id: 'rdv-1', status: 'confirmed', booking_date: '2026-12-20', client_name: 'M. Test', price_ttc: 500, services: { name: 'Pose' } }]
const importerLeRendezVous = () => fireEvent.change(
  screen.getByRole('option', { name: 'devis.quickImportPlaceholder' }).closest('select')!, { target: { value: 'rdv-1' } })
async function envoyerParVitfix() {
  fireEvent.click(await screen.findByText('devis.validateAndSend'))
  fireEvent.click(await screen.findByText('devis.sendViaVitfix'))
}
/** Laisse finir ce qui est en attente (numéro, message, enregistrement). */
const unTour = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })
/** Messages partis vers la messagerie Vitfix. */
const messages = () => vi.mocked(fetch).mock.calls
  .filter(([url]) => String(url).includes('/api/booking-messages')).map(([, options]) => JSON.parse(String(options?.body)))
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

  // Brouillon écrit par la page à la conversion, rouvert depuis la liste avant toute sauvegarde automatique : son numéro
  // provisoire partait au client comme numéro de facture.
  it('brouillon « BR-… » rouvert depuis la liste : la facture validée prend un numéro FACT, son onglet reste libre', async () => {
    const brouillon = { ...FACTURE, docNumber: 'BR-2026-001', status: 'brouillon', sentAt: undefined }
    localStorage.setItem(CLE_BROUILLONS, JSON.stringify([brouillon]))
    ecranFacture(brouillon)
    expect(screen.getByText('devis.devisTab')).toBeEnabled()
    expect(await validerLaFacture()).toMatchObject({ id: FACTURE.id, docNumber: 'FACT-2026-091', status: 'envoye' })
    expect(enregistres()).toHaveLength(1)
    expect(lire(CLE_BROUILLONS)).toEqual([])
  })

  it.each([
    ['devis', 'DEV-2026-043', 'devis_sent'],
    ['facture', 'FACT-2026-091', 'text'],
  ])('%s d’un rendez-vous importé : part par la messagerie Vitfix, avec le numéro sous lequel il est enregistré', async (type, numero, genre) => {
    ouvrirLeDevis(BROUILLON, RENDEZ_VOUS)
    importerLeRendezVous()
    if (type === 'facture') fireEvent.click(screen.getByText('devis.convertToFacture'))
    await envoyerParVitfix()
    await waitFor(() => expect(enregistres().some((d) => d.docType === type)).toBe(true))

    const [message] = messages()
    expect(message).toMatchObject({ booking_id: 'rdv-1', type: genre })
    expect(message.content).toContain(`N°${numero} `)
    // Le serveur refuse un devis dont le message ne porte pas le numéro.
    if (type === 'devis') expect(message.metadata.docNumber).toBe(numero)
    const emis = enregistres().find((d) => d.docType === type)
    expect(emis).toMatchObject({ docNumber: numero, status: 'envoye' })
    // Le document émis ne garde pas le lien avec le rendez-vous.
    expect(emis).not.toHaveProperty('linkedBookingId')
  })

  it('messagerie Vitfix sans réseau : aucun numéro fabriqué par le navigateur ; réseau revenu, celui du serveur', async () => {
    const serveur = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))
    ouvrirLeDevis(BROUILLON, RENDEZ_VOUS)
    importerLeRendezVous()
    await envoyerParVitfix()
    expect(await screen.findByText('❌ devis.sendError')).toBeInTheDocument()
    expect(messages()).toEqual([])

    vi.mocked(fetch).mockImplementation(serveur)
    fireEvent.click(screen.getByText('devis.sendViaVitfix'))
    await waitFor(() => expect(enregistres()).toMatchObject([{ id: BROUILLON.id, docNumber: 'DEV-2026-043' }]))
    expect(messages()).toMatchObject([{ metadata: { docNumber: 'DEV-2026-043' } }])
  })

  it('PDF téléchargé hors ligne : la messagerie Vitfix ne reprend pas le numéro compté par le navigateur', async () => {
    const serveur = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))
    ouvrirLeDevis(BROUILLON, RENDEZ_VOUS)
    importerLeRendezVous()
    fireEvent.click(screen.getByText('devis.downloadPdf'))
    await screen.findAllByText('DEV-2026-001')
    await envoyerParVitfix()
    expect(await screen.findByText('❌ devis.sendError')).toBeInTheDocument()
    expect(messages()).toEqual([])
    // Le serveur ignore ce numéro et pourrait le redonner : le brouillon ne le prend pas non plus.
    expect(lire(CLE_BROUILLONS)).toEqual([BROUILLON])

    vi.mocked(fetch).mockImplementation(serveur)
    fireEvent.click(screen.getByText('devis.sendViaVitfix'))
    await waitFor(() => expect(enregistres()).toMatchObject([{ id: BROUILLON.id, docNumber: 'DEV-2026-043' }]))
    expect(messages()).toMatchObject([{ metadata: { docNumber: 'DEV-2026-043' } }])
  })

  // Compteurs en phase, le cas courant : le serveur donne le numéro que le navigateur venait de compter.
  it('PDF téléchargé hors ligne, puis message refusé et renvoyé : le numéro du serveur se garde, un seul est tiré', async () => {
    const numeros = ['DEV-2026-043', 'DEV-2026-044']
    let refus = 1
    localStorage.setItem(CLE_DOCS, JSON.stringify([{ ...DEVIS, id: AUTRE_BROUILLON.id, docNumber: 'DEV-2026-042' }]))
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))
    ouvrirLeDevis(BROUILLON, RENDEZ_VOUS)
    importerLeRendezVous()
    fireEvent.click(screen.getByText('devis.downloadPdf'))
    await screen.findAllByText('DEV-2026-043')

    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes('/api/doc-number')) return new Response(JSON.stringify({ number: numeros.shift() }))
      return new Response('{}', { status: String(url).includes('/api/booking-messages') && refus-- > 0 ? 500 : 200 })
    })
    await envoyerParVitfix()
    expect(await screen.findByText('❌ devis.sendError')).toBeInTheDocument()
    fireEvent.click(screen.getByText('devis.sendViaVitfix'))
    await waitFor(() => expect(enregistres()).toHaveLength(2))
    expect(messages().map((m) => m.metadata.docNumber)).toEqual(['DEV-2026-043', 'DEV-2026-043'])
    expect(enregistres()[1]).toMatchObject({ id: BROUILLON.id, docNumber: 'DEV-2026-043', status: 'envoye' })
    expect(numeros).toEqual(['DEV-2026-044'])
  })

  it('message refusé par le serveur : le brouillon garde le numéro déjà tiré', async () => {
    const serveur = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (url, options) =>
      String(url).includes('/api/booking-messages') ? new Response('{}', { status: 500 }) : serveur(url, options))
    ouvrirLeDevis(BROUILLON, RENDEZ_VOUS)
    importerLeRendezVous()
    await envoyerParVitfix()
    expect(await screen.findByText('❌ devis.sendError')).toBeInTheDocument()
    expect(lire(CLE_BROUILLONS)).toMatchObject([{ id: BROUILLON.id, docType: 'devis', docNumber: 'DEV-2026-043', status: 'brouillon' }])
    expect(enregistres()).toEqual([])
  })

  // Le formulaire a été quitté pendant l'envoi : l'échec réécrivait tout le brouillon, avec le contenu d'avant.
  it.each([
    ['brouillon corrigé : la correction reste, avec le numéro', async () => {
      localStorage.setItem(CLE_BROUILLONS, JSON.stringify([AUTRE_BROUILLON, CORRIGE]))
    }, [AUTRE_BROUILLON, { ...CORRIGE, docNumber: 'DEV-2026-043' }], 1],
    ['brouillon numéroté : il garde le sien', async () => {
      localStorage.setItem(CLE_BROUILLONS, JSON.stringify([{ ...CORRIGE, docNumber: 'DEV-2026-044' }]))
    }, [{ ...CORRIGE, docNumber: 'DEV-2026-044' }], 0],
    ['brouillon supprimé : il ne revient pas', async () => { localStorage.setItem(CLE_BROUILLONS, '[]') }, [], 0],
    ['devis rouvert et émis : il reste émis, sans brouillon à côté', async () => {
      fireEvent.click(screen.getByText('proDash.devis.ouvrir'))
      fireEvent.click(await screen.findByText('devis.validateAndSend'))
      fireEvent.click(await screen.findByText('Enregistrer sans envoyer'))
      await waitFor(() => expect(enregistres()).toMatchObject([{ docNumber: 'DEV-2026-044', status: 'envoye' }]))
    }, [], 0],
  ])('message refusé, entre-temps %s', async (_cas, entreTemps, attendus, ecritures) => {
    let refuser = () => {}
    const numeros = ['DEV-2026-043', 'DEV-2026-044']
    vi.mocked(fetch).mockImplementation((url) => new Promise((resoudre) => {
      if (String(url).includes('/api/booking-messages')) refuser = () => resoudre(new Response('{}', { status: 500 }))
      else resoudre(new Response(String(url).includes('/api/doc-number') ? JSON.stringify({ number: numeros.shift() }) : '{}'))
    }))
    ouvrirLeDevis(BROUILLON, RENDEZ_VOUS)
    importerLeRendezVous()
    await envoyerParVitfix()
    await waitFor(() => expect(messages()).toHaveLength(1))
    fireEvent.click(screen.getByText('devis.cancel'))
    fireEvent.click(screen.getByText(/devis\.back/))
    await entreTemps()
    const emis = enregistres()
    relireLaListe.mockClear()
    vi.mocked(syncDocumentSafe).mockClear()
    refuser()
    await unTour()
    expect(lire(CLE_BROUILLONS)).toEqual(attendus)
    expect(enregistres()).toEqual(emis)
    // Le numéro gardé part aussi au serveur et dans la liste ; sinon rien n'est réécrit.
    expect(relireLaListe).toHaveBeenCalledTimes(ecritures)
    expect(vi.mocked(syncDocumentSafe).mock.calls).toEqual(ecritures ? [[attendus.at(-1), FICHE.id]] : [])
  })

  it.each([
    ['message accepté', 200],
    // Le document est émis par l'autre bouton : l'envoi qui échoue ensuite ne le remet pas en brouillon.
    ['message refusé', 500],
  ])('« Enregistrer sans envoyer » pendant que l’envoi Vitfix attend son numéro, %s : un seul numéro tiré, un seul document', async (_cas, status) => {
    const reponses: Array<() => void> = []
    vi.mocked(fetch).mockImplementation((url) => new Promise((resoudre) => {
      if (!String(url).includes('/api/doc-number')) return resoudre(new Response('{}', { status }))
      const number = `DEV-2026-04${3 + reponses.length}`
      reponses.push(() => resoudre(new Response(JSON.stringify({ number }))))
    }))
    ouvrirLeDevis(BROUILLON, RENDEZ_VOUS)
    importerLeRendezVous()
    await envoyerParVitfix()
    await waitFor(() => expect(reponses).toHaveLength(1))
    fireEvent.click(screen.getByText('Enregistrer sans envoyer'))
    await unTour()
    for (const repondre of [...reponses].reverse()) repondre()
    await waitFor(() => expect(messages()).toHaveLength(1))
    await unTour()
    expect(reponses).toHaveLength(1)
    expect(messages()[0].metadata.docNumber).toBe('DEV-2026-043')
    expect(enregistres()).toMatchObject([{ id: BROUILLON.id, docNumber: 'DEV-2026-043', status: 'envoye' }])
    expect(lire(CLE_BROUILLONS)).toEqual([])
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
    ['messagerie Vitfix (fenêtre d’envoi fermée)', async () => {
      importerLeRendezVous()
      await envoyerParVitfix()
      fireEvent.click(screen.getByText('devis.cancel'))
    }],
  ])('%s en préparation, numéro DEV demandé : ni onglet « Facture », ni « Passer en facture »', async (_cas, lancer) => {
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {}))
    ouvrirLeDevis({ ...BROUILLON, clientEmail: 'client@exemple.test' }, RENDEZ_VOUS)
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

  it.each([
    ['le serveur a numéroté le devis', () => new Response(JSON.stringify({ number: 'DEV-2026-043' })), 'DEV-2026-043'],
    ['le navigateur a numéroté le devis', () => new Response('{}', { status: 503 }), 'DEV-2026-001'],
  ])('devis puis facture validés pendant l’attente, %s et la demande de la facture échoue : elle garde sa série FACT', async (_cas, reponseDuDevis, numeroDuDevis) => {
    const demandes: Array<(reponse: Response) => void> = []
    vi.mocked(fetch).mockImplementation((url) => new Promise((resoudre) => {
      if (String(url).includes('/api/doc-number')) demandes.push(resoudre)
    }))
    ouvrirLeDevis(BROUILLON)
    fireEvent.click(screen.getByText('devis.validateAndSend'))
    fireEvent.click(await screen.findByText('Enregistrer sans envoyer'))
    await waitFor(() => expect(demandes).toHaveLength(1))
    fireEvent.click(screen.getByText('devis.cancel'))
    fireEvent.click(screen.getByText('devis.factureTab'))
    fireEvent.click(screen.getByText('devis.validateAndSend'))
    fireEvent.click(await screen.findByText('Enregistrer sans envoyer'))
    await waitFor(() => expect(demandes).toHaveLength(2))

    demandes[0](reponseDuDevis())
    await waitFor(() => expect(enregistres()).toHaveLength(1))
    demandes[1](new Response('{}', { status: 503 }))
    await waitFor(() => expect(enregistres()).toHaveLength(2))
    expect(enregistres()).toMatchObject([
      { docType: 'devis', docNumber: numeroDuDevis }, { docType: 'facture', docNumber: 'FACT-2026-001' },
    ])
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
