/**
 * Écran Rapports (RapportsSection), espace artisan et société BTP : ce que ses autres essais ne couvrent pas. Chargement,
 * contenu exact rangé dans le navigateur, imports, suggestions, photos, PDF, courriel, suppression. Écrits avant de sortir
 * la logique de l'écran dans useRapports, pour tenir les deux espaces à ce qu'ils faisaient. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { StrictMode, type ComponentProps } from 'react'
import type { Booking, Service } from '@/lib/types'
import {
  CLE_RAPPORTS, FICHE, ID_NOUVEAU, UUID_A, UUID_B, ecrituresDirectes, laisserRepondre, preparerRapports, ranger, ranges,
  rapportRange, session, simulerRoutes, terminerRapports,
} from '../helpers/ecran-rapports-simule'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

vi.mock('@/lib/supabase', async () => (await import('../helpers/ecran-rapports-simule')).supabaseRapports())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/rapport-pdf', () => ({ generateRapportPDF: vi.fn() }))
vi.mock('next/image', () => ({ default: () => null }))

import { generateRapportPDF } from '@/lib/rapport-pdf'
import RapportsSection from '@/components/dashboard/RapportsSection'

beforeEach(preparerRapports)
afterEach(terminerRapports)

const monter = (orgRole: string, props: Partial<ComponentProps<typeof RapportsSection>> = {}) =>
  render(<RapportsSection artisan={FICHE} bookings={[]} services={[]} orgRole={orgRole} {...props} />).container
const cliquer = (nom: string | RegExp, rang = 0) => fireEvent.click(screen.getAllByRole('button', { name: nom })[rang])
const numeros = () => screen.queryAllByRole('row').slice(1).map((ligne) => ligne.querySelector('.v22-ref')?.textContent)

/** Champs de la fenêtre, retrouvés par leur exemple (leurs libellés ne leur sont pas rattachés). */
const CHAMPS = {
  client: 'Jean Dupont', telephone: '06 00 00 00 00', email: 'client@example.com', adresse: /^12 rue de la Paix/,
  chantier: "Adresse d'intervention...", motif: /^Fuite sous evier/, travail: /^Depose et remplacement/,
  materiau: /^Robinet mitigeur/, observations: /^Constatations sur place/, reference: /^Ou saisir manuellement/,
}
const champ = (nom: keyof typeof CHAMPS, rang = 0) => screen.getAllByPlaceholderText<HTMLInputElement>(CHAMPS[nom])[rang]
const ecrire = (nom: keyof typeof CHAMPS, valeur: string, rang = 0) => fireEvent.change(champ(nom, rang), { target: { value: valeur } })
const valeurs = (...noms: Array<keyof typeof CHAMPS>) => noms.map((nom) => champ(nom).value)
const fenetreOuverte = () => screen.queryByPlaceholderText(CHAMPS.client) !== null
/** Liste déroulante, retrouvée par sa première option. */
const deroulante = (premiereOption: string) => screen.getByRole('option', { name: premiereOption }).closest('select') as HTMLSelectElement
const textes = (liste: HTMLSelectElement) => [...liste.options].slice(1).map((option) => option.textContent)
const choisir = (liste: HTMLSelectElement, valeur: string) => fireEvent.change(liste, { target: { value: valeur } })

/** Nouveau rapport avec le strict nécessaire ; `avant` complète la saisie avant l'enregistrement. */
function creer(avant: () => void = () => {}) {
  cliquer('+ Nouveau rapport')
  ecrire('client', 'M. Nouveau')
  ecrire('motif', 'Entretien')
  avant()
  cliquer('Creer le rapport')
}

describe('Rapports : chargement', () => {
  const surAppareil = [rapportRange({ id: UUID_A }), rapportRange({ id: 'rap_1', rapportNumber: 'RAP-2026-002' })]
  const enBase = [
    { id: UUID_A, titre: 'RAP-2026-001', date: '2026-11-03', contenu: { clientName: 'Client de la base', rapportNumber: 'RAP-ANCIEN', interventionDate: '2026-11-02' }, photos: ['p1'], status: 'en_cours' },
    { id: UUID_B, titre: null, date: null, contenu: { rapportNumber: 'RAP-2026-003', interventionDate: '2026-11-04' }, photos: 'abîmé', status: null },
  ]
  // Travaux et matériaux absents en base : deux listes vides, pour que l'écran et le PDF les lisent toujours ainsi.
  const reprisDeLaBase = [
    { clientName: 'Client de la base', rapportNumber: 'RAP-2026-001', interventionDate: '2026-11-03', travaux: [], materiaux: [], id: UUID_A, linkedPhotoIds: ['p1'], status: 'en_cours' },
    { rapportNumber: 'RAP-2026-003', interventionDate: '2026-11-04', travaux: [], materiaux: [], id: UUID_B, linkedPhotoIds: [], status: 'brouillon' },
  ]

  it.each([
    ['artisan', 'la base passe devant et remplace, le reste de l’appareil suit', [...reprisDeLaBase, surAppareil[1]]],
    ['pro_societe', 'l’appareil n’est jamais remplacé, la base ajoute ce qui manque', [...surAppareil, reprisDeLaBase[1]]],
  ])('%s : l’appareil d’abord, puis %s', async (role, _regle, attendus) => {
    ranger(...surAppareil)
    const appels = simulerRoutes({ rapports: { rapports: enBase } })
    monter(role)
    expect(numeros()).toEqual(['RAP-2026-001', 'RAP-2026-002'])
    await laisserRepondre()
    expect(numeros()).toEqual(attendus.map((r) => r.rapportNumber))
    expect(localStorage.getItem(CLE_RAPPORTS)).toBe(JSON.stringify(attendus))
    expect(appels).toEqual([['GET /api/btp?table=rapports'], ['GET /api/artisan-company?artisan_id=fiche-exemple']])
    expect(vi.mocked(fetch).mock.calls[0][1]).toEqual({ headers: { Authorization: 'Bearer jeton-de-test' } })
  })

  it.each(['refus', 'coupure', 'personne de connecté'])('base non lue (%s) : les rapports de l’appareil restent, tels quels', async (panne) => {
    ranger(...surAppareil)
    session.connecte = panne !== 'personne de connecté'
    const appels = simulerRoutes({ rapports: panne === 'refus' ? 'refus' : 'coupure' })
    monter('pro_societe')
    await laisserRepondre()
    expect(numeros()).toEqual(['RAP-2026-001', 'RAP-2026-002'])
    expect(ranges()).toEqual(surAppareil)
    expect(appels.some(([appel]) => appel === 'GET /api/btp?table=rapports')).toBe(session.connecte)
  })

  it('artisan : écran quitté avant les réponses, la base se range quand même dans le navigateur', async () => {
    ranger(...surAppareil)
    simulerRoutes({ rapports: { rapports: enBase } })
    // Mode strict de React : deux lectures à l'ouverture. La première est refusée, la seconde se range.
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({}, { status: 500 }))
    const ecran = () => <StrictMode><RapportsSection artisan={FICHE} bookings={[]} services={[]} orgRole="artisan" /></StrictMode>
    const { rerender, unmount } = render(ecran())
    rerender(ecran())
    unmount()
    expect(ranges()).toEqual(surAppareil)
    await laisserRepondre()
    expect(localStorage.getItem(CLE_RAPPORTS)).toBe(JSON.stringify([...reprisDeLaBase, surAppareil[1]]))
  })

  it('stockage abîmé : la base s’affiche, et la société BTP ne réécrit pas le stockage', async () => {
    localStorage.setItem(CLE_RAPPORTS, '{abîmé')
    simulerRoutes({ rapports: { rapports: enBase } })
    monter('pro_societe')
    expect(screen.getByText('Aucun rapport')).toBeInTheDocument()
    await laisserRepondre()
    expect(numeros()).toEqual(['RAP-2026-001', 'RAP-2026-003'])
    expect(localStorage.getItem(CLE_RAPPORTS)).toBe('{abîmé')
    expect(console.warn).toHaveBeenCalledWith("[storage] rapports de l'appareil illisibles : liste non réécrite", expect.any(SyntaxError))
  })
})

describe('Rapports : fenêtre', () => {
  it.each([
    ['artisan', '', '0100000000'],
    ['pro_societe', '0200000000', '0200000000'],
  ])('%s : contenu exact d’un nouveau rapport, rangé en tête', async (role, telephoneDeLaFiche, artisanPhone) => {
    const deja = [rapportRange({ id: UUID_A, linkedPhotoIds: ['p1'] }), rapportRange({ id: 'rap_1', rapportNumber: 'RAP-2026-007', status: undefined })]
    ranger(...deja)
    const societe = { name: 'Nom de la société', address: '1 rue Exemple', phone: telephoneDeLaFiche, siret: '222', insuranceName: 'Assureur', insuranceNumber: 'A-1' }
    const appels = simulerRoutes({ societe: { company: societe } })
    monter(role)
    await laisserRepondre()
    creer(() => ecrire('travail', 'Pose'))

    const nouveau = {
      rapportNumber: 'RAP-2026-008', createdAt: '2026-11-15T10:00:00.000Z', linkedBookingId: null, linkedPhotoIds: [], refDevisFact: '',
      artisanName: 'Nom de la société', artisanAddress: '1 rue Exemple', artisanPhone, artisanEmail: 'fiche@example.test',
      artisanSiret: '222', artisanInsurance: 'Assureur n°A-1', clientName: 'M. Nouveau', clientPhone: '', clientEmail: '', clientAddress: '',
      interventionDate: '2026-11-15', startTime: '09:00', endTime: '', siteAddress: '', motif: 'Entretien', travaux: ['Pose'], materiaux: [],
      observations: '', recommendations: '', status: 'termine', sentStatus: 'non_envoye', id: ID_NOUVEAU,
    }
    expect(localStorage.getItem(CLE_RAPPORTS)).toBe(JSON.stringify([nouveau, ...deja]))
    expect(numeros()).toEqual(['RAP-2026-008', 'RAP-2026-001', 'RAP-2026-007'])
    expect(fenetreOuverte()).toBe(false)

    await laisserRepondre()
    const { id, rapportNumber, interventionDate, linkedPhotoIds, status, ...contenu } = nouveau
    const ligne = { titre: rapportNumber, date: interventionDate, contenu, photos: linkedPhotoIds, status }
    if (role === 'artisan') {
      // L'artisan renvoie tous ses rapports à chaque enregistrement : ajout sans identifiant, ou mise à jour.
      expect(ecrituresDirectes.map(([action]) => action)).toEqual(['insert', 'upsert', 'insert'])
      expect(ecrituresDirectes[0]).toEqual(['insert', 'rapports_btp', ligne])
      expect(ecrituresDirectes[1][2]).toMatchObject({ id: UUID_A, titre: 'RAP-2026-001', photos: ['p1'] })
      expect(ecrituresDirectes[2][2]).toMatchObject({ titre: 'RAP-2026-007', photos: [], status: 'brouillon' })
      expect(appels.some(([appel]) => appel.startsWith('POST'))).toBe(false)
    } else {
      expect(ecrituresDirectes).toEqual([])
      expect(appels.at(-1)).toEqual(['POST /api/btp', { table: 'rapports_btp', action: 'insert', data: { ...ligne, contenu: { ...contenu, idLocal: id } } }])
    }
  })

  it('annuler ne garde rien ; modifier garde l’identifiant et la place, et la fenêtre suivante est neuve', async () => {
    ranger(rapportRange({ id: 'rap_1' }), rapportRange({ id: 'rap_2', rapportNumber: 'RAP-2026-002' }))
    const appels = simulerRoutes()
    monter('pro_societe')
    cliquer('✍️', 1)
    expect(screen.getByText('Modifier le rapport')).toBeInTheDocument()
    ecrire('client', 'M. Oublié')
    cliquer('Annuler')
    cliquer('✍️', 1)
    expect(valeurs('client', 'motif', 'travail')).toEqual(['Mme Exemple', 'Fuite', 'Dépose'])
    ecrire('client', 'M. Changé')
    cliquer('Mettre a jour')
    expect(fenetreOuverte()).toBe(false)
    expect(ranges().map((r) => [r.id, r.clientName])).toEqual([['rap_1', 'Mme Exemple'], ['rap_2', 'M. Changé']])

    cliquer('+ Nouveau rapport')
    expect(valeurs('client', 'motif', 'travail')).toEqual(['', '', ''])
    await laisserRepondre()
    // Rapport d'avant l'enregistrement en ligne : il ne vit que sur l'appareil.
    expect(appels.some(([appel]) => appel.startsWith('POST'))).toBe(false)
  })

  it('l’enregistrement attend un client, une date et un motif', () => {
    const conteneur = monter('artisan')
    cliquer('+ Nouveau rapport')
    const bouton = screen.getByRole<HTMLButtonElement>('button', { name: 'Creer le rapport' })
    const date = conteneur.querySelector('input[type="date"]') as HTMLInputElement
    const ferme = () => [bouton.disabled, bouton.style.opacity]
    expect(ferme()).toEqual([true, '0.5'])
    ecrire('client', 'Mme Exemple')
    ecrire('motif', 'Fuite')
    expect(ferme()).toEqual([false, '1'])
    fireEvent.change(date, { target: { value: '' } })
    expect(ferme()).toEqual([true, '0.5'])
  })

  it('travaux et matériaux : une ligne s’ajoute, s’écrit et se retire ; les lignes vides ne sont pas gardées', () => {
    monter('artisan')
    creer(() => {
      ecrire('travail', 'Dépose')
      cliquer('+ Ajouter')
      cliquer('+ Ajouter')
      ecrire('travail', 'Pose', 1)
      cliquer('✕', 1)
      cliquer('+ Ajouter', 1)
      ecrire('materiau', 'Joint', 1)
    })
    expect(ranges()[0]).toMatchObject({ travaux: ['Pose'], materiaux: ['Joint'] })
  })

  it('document à rattacher : ceux du tableau de bord pour la société, ceux du navigateur pour l’artisan, les derniers d’abord', () => {
    const documents = [
      { id: 'd1', docNumber: 'DEV-2026-001', savedAt: '2026-11-01', clientName: 'Mme Exemple', docType: 'devis' },
      { id: 'd2', docNumber: 'FACT-2026-001', savedAt: '2026-11-02', docType: 'facture' },
      { id: 'd3', savedAt: '2026-11-03', docType: 'devis' },
    ]
    localStorage.setItem('fixit_documents_fiche-exemple', JSON.stringify([{ id: 'n1', docNumber: 'DEV-2026-009', docType: 'devis' }]))
    localStorage.setItem('fixit_drafts_fiche-exemple', JSON.stringify([{ id: 'n2', docNumber: 'BR-1', savedAt: '2026-11-01', docType: 'devis' }]))
    const proposes = (role: string) => {
      monter(role, { savedDocuments: documents })
      cliquer('+ Nouveau rapport')
      const liste = deroulante('Aucun document lie')
      choisir(liste, liste.options[1].value)
      return [...textes(liste), champ('reference').value]
    }
    expect(proposes('pro_societe')).toEqual(['FACT-2026-001 — Client — Facture', 'DEV-2026-001 — Mme Exemple — Devis', 'FACT-2026-001'])
    cleanup()
    expect(proposes('artisan')).toEqual(['BR-1 — Client — Devis', 'DEV-2026-009 — Client — Devis', 'BR-1'])
  })
})

describe('Rapports : imports et suggestions', () => {
  const demande = (champs: Partial<Booking>) => ({ id: 'b1', status: 'confirmed', booking_date: '2026-11-20', booking_time: '14:30:00', ...champs }) as Booking
  const INTERVENTIONS = 'Selectionner une intervention pour pre-remplir...'

  it('intervention : client lu dans les notes, puis complété par son compte ; l’option vide efface le client', async () => {
    simulerRoutes({ client: { name: '', phone: '0622222222', email: 'client@example.test', address: '3 rue Exemple' } })
    const notes = 'Client: Mme Exemple | Tel: 0611111111 | Email: - | Urgent'
    const conteneur = monter('artisan', { bookings: [demande({ address: '2 rue Exemple', services: { name: 'Plomberie' }, notes, client_id: 'c1' })] })
    cliquer('+ Nouveau rapport')
    const liste = deroulante(INTERVENTIONS)
    choisir(liste, 'b1')
    expect(valeurs('client', 'telephone', 'email', 'adresse', 'chantier', 'motif')).toEqual(['Mme Exemple', '0611111111', '', '', '2 rue Exemple', 'Plomberie'])
    expect(liste).toBeDisabled()
    expect(liste.options[0].textContent).toBe('Chargement des donnees client...')
    await laisserRepondre()
    expect(liste).toBeEnabled()
    expect(valeurs('client', 'telephone', 'email', 'adresse')).toEqual(['Mme Exemple', '0622222222', 'client@example.test', '3 rue Exemple'])
    expect([...conteneur.querySelectorAll<HTMLInputElement>('input[type="date"], input[type="time"]')].map((i) => i.value)).toEqual(['2026-11-20', '14:30', ''])

    choisir(liste, '')
    expect(valeurs('client', 'telephone', 'email', 'adresse', 'chantier', 'motif')).toEqual(['', '', '', '3 rue Exemple', '', 'Plomberie'])
  })

  it('intervention : vingt confirmées ou terminées au plus ; notes sans « | » lues jusqu’au point, compte illisible sans effet', async () => {
    simulerRoutes({ client: 'refus' })
    const bookings = [
      demande({ id: 'attente', status: 'pending' }), demande({ id: 'annulee', status: 'cancelled' }),
      demande({ status: 'completed', notes: 'Client: Claire Exemple. Fuite sous évier', client_id: 'c1' }),
      ...Array.from({ length: 21 }, (_, i) => demande({ id: `suivante-${i}` })),
    ]
    monter('pro_societe', { bookings })
    cliquer('+ Nouveau rapport')
    const liste = deroulante(INTERVENTIONS)
    expect(liste.options).toHaveLength(21)
    expect(textes(liste)[0]).toBe('2026-11-20 14:30 — Intervention — Adresse non definie')
    ecrire('motif', 'Motif déjà écrit')
    choisir(liste, 'b1')
    await laisserRepondre()
    expect(valeurs('client', 'telephone', 'motif')).toEqual(['Claire Exemple', '', 'Motif déjà écrit'])
    creer()
    expect(ranges()[0]).toMatchObject({ linkedBookingId: null })
  })

  it('mission de syndic ou de gestionnaire : reprise du navigateur, elle remplit la fenêtre', () => {
    localStorage.setItem('fixit_missions_gest_fiche-exemple', JSON.stringify([{
      id: 'm1', titre: 'Fuite', locataire: 'M. Locataire', immeuble: 'Résidence Exemple', lot: '12', type: 'Plomberie',
      description: 'Fuite au plafond', dateIntervention: '2026-11-21', devis: 'DEV-2026-009', priorite: 'urgente',
    }]))
    localStorage.setItem('canal_artisan_fiche-exemple', JSON.stringify([{ id: 'm2', titre: 'Ordre', date: '2026-11-22' }]))
    monter('artisan')
    cliquer('+ Nouveau rapport')
    cliquer('Mission syndic / pro')
    const liste = deroulante('Selectionner une mission pour pre-remplir...')
    expect(textes(liste)).toEqual(['🏢 Fuite — Résidence Exemple — 2026-11-21 ⚠️ URGENT', '🏛️ Ordre — N/D — 2026-11-22'])
    choisir(liste, 'm1')
    const lieu = 'Résidence Exemple — Lot 12'
    expect(valeurs('client', 'adresse', 'chantier', 'motif', 'observations', 'reference')).toEqual(['M. Locataire', lieu, lieu, 'Plomberie', 'Fuite au plafond', 'DEV-2026-009'])
    choisir(liste, '')
    expect(valeurs('client', 'adresse', 'chantier', 'motif', 'observations')).toEqual(['', lieu, '', '', 'Fuite au plafond'])
  })

  it('client : proposé dès deux lettres, sans doublon, depuis les demandes et les clients ajoutés à la main', async () => {
    localStorage.setItem('fixit_manual_clients_fiche-exemple', JSON.stringify([
      { name: 'claire exemple', phone: '0699999999' }, { name: 'Syndic Exemple', email: 'syndic@example.test', mainAddress: '4 rue Exemple' },
    ]))
    const bookings = [demande({ client_name: 'Claire Exemple', client_phone: '0611111111' }), demande({ name: 'CLAIRE EXEMPLE' })]
    const conteneur = monter('artisan', { bookings })
    const proposes = () => [...conteneur.querySelectorAll('.liste-suggestions button')].map((b) => b.textContent)
    cliquer('+ Nouveau rapport')
    ecrire('client', 'c')
    expect(proposes()).toEqual([])
    ecrire('client', 'ex')
    expect(proposes()).toEqual(['Claire Exemple0611111111', 'Syndic Exemple'])
    fireEvent.blur(champ('client'))
    await waitFor(() => expect(proposes()).toEqual([]))
    // Sans correspondance exacte, le nom le plus proche.
    ecrire('client', 'Clera Exempel')
    expect(proposes()).toEqual(['Claire Exemple0611111111'])
    fireEvent.mouseDown(screen.getByRole('button', { name: /^Claire Exemple/ }))
    expect(valeurs('client', 'telephone')).toEqual(['Claire Exemple', '0611111111'])
    expect(proposes()).toEqual([])

    // Le même choix depuis « Importer depuis base client » : un client sans téléphone garde celui déjà écrit.
    cliquer('📥 Importer depuis base client')
    cliquer(/^Syndic Exemple/)
    expect(valeurs('client', 'telephone', 'email', 'adresse')).toEqual(['Syndic Exemple', '0611111111', 'syndic@example.test', '4 rue Exemple'])
    expect(screen.getByRole('button', { name: '📥 Importer depuis base client' })).toBeInTheDocument()
  })

  it('motif : prestation proposée malgré les accents ou une faute de frappe, cinq au plus', async () => {
    const entretiens = [1, 2, 3, 4, 5, 6].map((rang) => ({ id: `e${rang}`, name: `Entretien ${rang}` }))
    const conteneur = monter('artisan', { services: [{ id: 's1', name: 'Plomberie' }, { id: 's2', name: 'Élagage' }, { id: 's3', name: '' }, ...entretiens] as Service[] })
    const proposes = () => [...conteneur.querySelectorAll('.liste-suggestions button')].map((b) => b.textContent)
    cliquer('+ Nouveau rapport')
    ecrire('motif', 'entretien')
    expect(proposes()).toEqual(['Entretien 1', 'Entretien 2', 'Entretien 3', 'Entretien 4', 'Entretien 5'])
    fireEvent.blur(champ('motif'))
    await waitFor(() => expect(proposes()).toEqual([]))
    ecrire('motif', 'elag')
    expect(proposes()).toEqual(['Élagage'])
    ecrire('motif', 'plonbrie')
    expect(proposes()).toEqual(['Plomberie'])
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Plomberie' }))
    expect(valeurs('motif')).toEqual(['Plomberie'])
    expect(proposes()).toEqual([])
  })
})

describe('Rapports : photos, PDF, envoi et suppression', () => {
  it('salarié : fiche et photos de sa société ; photos liées, retirées, puis rangées avec le rapport', async () => {
    const appels = simulerRoutes({ photos: { data: [{ id: 'p1', taken_at: '2026-11-01T10:00:00Z' }, { id: 'p2', taken_at: '2026-11-02T10:00:00Z' }] } })
    monter('pro_societe', { artisan: { ...FICHE, fiche_societe_id: 'fiche-de-sa-societe' } })
    cliquer('+ Nouveau rapport')
    expect(screen.getByRole('button', { name: 'Chargement...' })).toBeDisabled()
    await laisserRepondre()
    expect(appels.map(([appel]) => appel)).toEqual([
      'GET /api/btp?table=rapports', 'GET /api/artisan-company?artisan_id=fiche-de-sa-societe', 'GET /api/artisan-photos?artisan_id=fiche-de-sa-societe',
    ])
    cliquer('+ Ajouter des photos')
    cliquer(/01\/11\/2026/)
    cliquer(/02\/11\/2026/)
    expect(screen.getByText('2 photos selectionnees')).toBeInTheDocument()
    cliquer(/01\/11\/2026/)
    ecrire('client', 'Mme Exemple')
    ecrire('motif', 'Fuite')
    cliquer('Creer le rapport')
    expect(ranges()[0]).toMatchObject({ linkedPhotoIds: ['p2'] })
    expect(within(screen.getAllByRole('row')[1]).getByText(/1 photo/)).toBeInTheDocument()
  })

  it('PDF : la ligne montre celui qui se prépare ; un échec rend le bouton', async () => {
    ranger(rapportRange({ id: 'rap_1' }), rapportRange({ id: 'rap_2' }))
    const panne = new Error('mémoire pleine')
    let echouer = () => {}
    vi.mocked(generateRapportPDF).mockImplementationOnce(() => new Promise((_suite, refuser) => { echouer = () => refuser(panne) }))
    monter('artisan')
    cliquer('Télécharger', 1)
    expect(screen.getAllByRole('button', { name: /⏳|Télécharger/ }).map((b) => [b.textContent, (b as HTMLButtonElement).disabled])).toEqual([['Télécharger', false], ['⏳', true]])
    await laisserRepondre()
    echouer()
    await laisserRepondre()
    expect(console.error).toHaveBeenCalledWith('PDF error:', panne)
    expect(screen.getAllByRole('button', { name: 'Télécharger' })).toHaveLength(2)
    expect(generateRapportPDF).toHaveBeenCalledWith(ranges()[1], [], 'fr-FR', 'artisan', undefined)
  })

  it('courriel : lien exact, puis rapport marqué envoyé', () => {
    const ouvrir = vi.spyOn(window, 'open').mockReturnValue(null)
    ranger(rapportRange({ id: 'rap_1', clientEmail: 'client+1@example.test', artisanName: 'Nom de la société', artisanPhone: '0100000000' }))
    monter('artisan')
    cliquer('Email')
    const corps = "Bonjour Mme Exemple,\n\nVeuillez trouver ci-joint le rapport d'intervention RAP-2026-001 du 02/11/2026.\n\nCordialement,\nNom de la société\n0100000000"
    expect(ouvrir.mock.calls).toEqual([[`mailto:client%2B1%40example.test?subject=${encodeURIComponent('Rapport RAP-2026-001 — Nom de la société')}&body=${encodeURIComponent(corps)}`]])
    expect(ranges()[0]).toMatchObject({ sentStatus: 'envoye', sentAt: '2026-11-15T10:00:00.000Z' })
    expect(screen.queryByRole('button', { name: 'Marquer envoyé' })).toBeNull()
  })

  it.each([
    ['artisan', UUID_A, [['delete', 'rapports_btp', UUID_A]]],
    ['artisan', 'rap_1', []],
    ['pro_societe', 'rap_1', []],
  ])('suppression (%s, %s) : rien sans confirmation, puis la ligne, et la base de l’artisan', async (role, id, effacements) => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
    ranger(rapportRange({ id }))
    const appels = simulerRoutes()
    monter(role)
    cliquer('🗑️')
    expect(ranges()).toHaveLength(1)
    cliquer('🗑️')
    expect(confirmer.mock.calls).toEqual([['Supprimer ce rapport ?'], ['Supprimer ce rapport ?']])
    expect(screen.getByText('Aucun rapport')).toBeInTheDocument()
    await laisserRepondre()
    expect(localStorage.getItem(CLE_RAPPORTS)).toBe('[]')
    expect(ecrituresDirectes).toEqual(effacements)
    expect(appels.some(([appel]) => appel.startsWith('POST'))).toBe(false)
  })

  it('stockage plein : le rapport reste affiché, la console le dit', () => {
    monter('artisan')
    remplirLeStockage()
    creer()
    expect(numeros()).toEqual(['RAP-2026-001'])
    expect(console.warn).toHaveBeenCalledWith('[storage] saveRapports', expect.any(DOMException))
    expect(ranges()).toEqual([])
  })
})
