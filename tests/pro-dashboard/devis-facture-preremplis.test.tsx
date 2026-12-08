/**
 * Devis et facture préremplis du tableau de bord pro (app/(commun)/pro/dashboard/page.tsx), artisan et société BTP.
 *
 * Défaut relevé le 06/12/2026 (relecture adverse de la PR #970), présent depuis le 31/03/2026 : cinq entrées posaient
 * le document prérempli et ouvraient le formulaire, PUIS appelaient navigateTo('devis' | 'factures'), qui referme le
 * formulaire de l'écran visé (le menu y ramène à la liste). React applique dans l'ordre les mises à jour d'un même
 * geste, et la dernière l'emporte : l'écran affichait la liste, et le document prérempli restait caché.
 * - Fixy : « Formulaire de devis ouvert ! Les informations ont été pré-remplies », devis comme facture (parcours
 *   critique n° 1 de .claude/rules/testing.md) ;
 * - fiche client : bouton « Devis » ;
 * - Matériaux : export des matériaux vers un devis ;
 * - Messagerie : ordre de mission → devis ;
 * - Agenda : « → devis » d'un rendez-vous (transformBookingToDevis de useBookings).
 * Correction : l'écran d'abord, le formulaire ensuite (ouvrirDevisPrerempli, ouvrirFacturePreremplie). Au passage, deux
 * données préremplies que les formulaires ne lisaient pas : le nom du client de la fiche client (`client_name` au lieu
 * de `clientName`) et la ligne de l'ordre de mission (`quantity` au lieu de `qty`, sans `id`).
 * Relecture adverse du 07/12/2026 : Fixy reste affiché sur l'écran d'un formulaire déjà ouvert. Une seconde demande
 * gardait ce formulaire monté sur le premier document : l'écran est désormais rendu à part (flushSync) avant d'ouvrir.
 *
 * Les autres bancs de la page (tests/helpers/tableau-de-bord-pro-simule.ts) remplacent les setters de useBookings par
 * des espions : l'état final leur échappe. Ici le VRAI useBookings garde ses états (formulaires de devis et de facture,
 * document prérempli). Les sections chargées par next/dynamic sont des repères vides dont on lit les dernières
 * propriétés : DevisSection affiche le formulaire quand showDevisForm est vrai, avec convertingDevis pour données
 * initiales (FacturesSection : showFactureForm). Leur formulaire simulé fige ce document à son montage, comme les vrais.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { simulerLocation, type LocationSimulee } from '../helpers/simulations-dashboard'
import { creerBancPage, proprietesRecues, reinitialiserBancPage, simulationsDeLaPage } from '../helpers/tableau-de-bord-pro-simule'

// Simulations de la page entière, avec le VRAI useBookings ; la page est importée ensuite (ouvrir), après vi.doMock.
const banc = creerBancPage()
const simulations = simulationsDeLaPage(banc, { reservationsReelles: true })
for (const [chemin, fabrique] of Object.entries(simulations)) vi.doMock(chemin, fabrique)

type Role = 'artisan' | 'pro_societe'
type Ecran = 'devis' | 'factures'

const ROLES: Array<[string, Role]> = [['artisan', 'artisan'], ['société BTP', 'pro_societe']]

const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', legal_form: 'SAS' }
const utilisateur = (role: Role) => ({
  id: 'compte-1',
  email: 'gerant@example.com',
  app_metadata: { role },
  user_metadata: { company_name: 'Société Exemple' },
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
})

/** Chargeur next/dynamic de chaque composant lu par ce banc (fragment de son chemin d'import). */
const COMPOSANT = {
  devis: 'dashboard/DevisSection',
  factures: 'dashboard/FacturesSection',
  fixy: 'chat/AiChatBot',
  clients: 'dashboard/ClientsSection',
  materiaux: 'dashboard/MateriauxSection',
  messagerie: 'dashboard/MessagerieArtisan',
  agendaArtisan: 'dashboard/CalendarSection',
  agendaSociete: 'agenda/AgendaBtpSection',
} as const

// Formulaires de DevisSection et FacturesSection : document figé au montage (FormulaireSimule du banc).
banc.etat.formulaires = [
  { fragment: COMPOSANT.devis, ouvert: 'showDevisForm', document: 'convertingDevis' },
  { fragment: COMPOSANT.factures, ouvert: 'showFactureForm', document: 'convertingDevis' },
]

const LIGNE = { id: 1, description: 'Remplacement du mitigeur', qty: 1, unit: 'u', priceHT: 180, tvaRate: 10, totalHT: 180 }

/** Rendez-vous de l'agenda : client et téléphone dans les notes, comme les écrit la prise de rendez-vous. */
const RENDEZ_VOUS = {
  id: 'rdv-1', artisan_id: 'fiche-1', service_id: 'prestation-1', status: 'confirmed',
  booking_date: '2026-12-16', booking_time: '09:30:00', duration_minutes: 60,
  address: '12 rue de la Paix, 69002 Lyon', notes: 'Client: Jean Dupont | Tél: 06 00 00 00 00',
  price_ht: 120, price_ttc: 132, services: { name: 'Débouchage' },
}

/** Ordre de mission reçu dans la Messagerie (MessageBubble → onProposerDevis). */
const MISSION = {
  titre: 'Fuite en toiture', description: 'Fuite en toiture au 3e étage', adresse: '8 avenue des Lilas, 13008 Marseille',
  date_souhaitee: '2026-12-20', contactName: 'Cabinet Syndic Exemple',
}

let lieu: LocationSimulee
let pushState: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  reinitialiserBancPage(banc, FICHE)
  pushState = vi.spyOn(window.history, 'pushState')
  lieu = simulerLocation('/fr/pro/dashboard/')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  lieu.restaurer()
})

/** Monte le tableau de bord du compte sur la section `section` (?p=…), une fois le composant `attendu` affiché. */
async function ouvrir(role: Role, section: string, attendu: string): Promise<HTMLElement> {
  // Import après les vi.doMock du haut du fichier : la page et ses dépendances reçoivent les simulations.
  const { default: TableauDeBord } = await import('@/app/(commun)/pro/dashboard/page')
  banc.etat.recherche = `p=${section}`
  banc.getSession.mockResolvedValue({ data: { session: { user: utilisateur(role), access_token: 'jeton' } }, error: null })
  let rendu: ReturnType<typeof render> | undefined
  await act(async () => {
    rendu = render(<TableauDeBord />)
    await new Promise((r) => setTimeout(r, 30))
  })
  await waitFor(() => expect(proprietesRecues(banc.etat, attendu)).toBeDefined())
  return (rendu as ReturnType<typeof render>).container
}

/**
 * Joue un geste de l'utilisateur : le rappel `nom` reçu par le composant dynamique `fragment`, appelé avec `args` dans
 * act(). React applique ensemble les mises à jour qu'il pose, comme pour un clic. Les propriétés enregistrées sont
 * vidées juste avant l'appel : celles qu'on lit ensuite viennent des rendus qui ont suivi le geste.
 */
async function jouer(fragment: string, nom: string, ...args: unknown[]): Promise<void> {
  const rappel = proprietesRecues(banc.etat, fragment)?.[nom]
  expect(typeof rappel, `${nom} reçu par ${fragment}`).toBe('function')
  banc.etat.proprietes.clear()
  await act(async () => { (rappel as (...valeurs: unknown[]) => void)(...args) })
}

/**
 * Écran affiché dans la zone centrale : ce que DevisSection ou FacturesSection reçoit pour décider liste ou formulaire
 * (`ouvert`), et le document que montre son formulaire, figé à son montage (`document` ; null : aucun formulaire).
 */
function formulaireDe(container: HTMLElement, ecran: Ecran): { ouvert: unknown; document: unknown } {
  const zone = container.querySelector('main')
  const section = zone ? [...zone.querySelectorAll('[data-dynamique]')]
    .find((e) => (e.getAttribute('data-dynamique') ?? '').includes(COMPOSANT[ecran])) : undefined
  expect(section, `écran ${ecran} affiché`).toBeDefined()
  const recues = proprietesRecues(banc.etat, COMPOSANT[ecran])
  const formulaire = section?.querySelector('form[data-document]')
  return {
    ouvert: ecran === 'devis' ? recues?.showDevisForm : recues?.showFactureForm,
    document: formulaire ? JSON.parse(formulaire.getAttribute('data-document') ?? 'null') : null,
  }
}

describe.each(ROLES)('tableau de bord pro (%s) — devis et facture préremplis', (_libelle, role) => {
  it('Fixy, « crée un devis » : le formulaire de devis s’ouvre sur les informations préremplies', async () => {
    const container = await ouvrir(role, 'home', COMPOSANT.fixy)
    const devis = { docType: 'devis', clientName: 'Marie Martin', lines: [LIGNE] }

    await jouer(COMPOSANT.fixy, 'onCreateDevis', devis)

    expect(formulaireDe(container, 'devis')).toEqual({ ouvert: true, document: devis })
    // L'écran est bien changé : adresse ?p=devis ajoutée à l'historique.
    expect(pushState).toHaveBeenLastCalledWith({}, '', '/fr/pro/dashboard?p=devis')
  })

  it('Fixy, « crée une facture » : le formulaire de facture s’ouvre sur les informations préremplies', async () => {
    const container = await ouvrir(role, 'home', COMPOSANT.fixy)
    const facture = { docType: 'facture', clientName: 'Marie Martin', lines: [LIGNE] }

    await jouer(COMPOSANT.fixy, 'onCreateDevis', facture)

    expect(formulaireDe(container, 'factures')).toEqual({ ouvert: true, document: facture })
    expect(pushState).toHaveBeenLastCalledWith({}, '', '/fr/pro/dashboard?p=factures')
  })

  it('fiche client, bouton « Devis » : le formulaire s’ouvre au nom du client, dans le champ que lit le formulaire', async () => {
    const container = await ouvrir(role, 'clients', COMPOSANT.clients)

    await jouer(COMPOSANT.clients, 'onNewDevis', 'Jean Dupont')

    expect(formulaireDe(container, 'devis')).toEqual({ ouvert: true, document: { docType: 'devis', clientName: 'Jean Dupont' } })
  })

  it('Matériaux, export vers un devis : le formulaire s’ouvre sur les lignes exportées', async () => {
    const container = await ouvrir(role, 'materiaux', COMPOSANT.materiaux)
    const lignes = [LIGNE, { ...LIGNE, id: 2, description: 'Flexible inox 50 cm', qty: 2, priceHT: 12, totalHT: 24 }]

    await jouer(COMPOSANT.materiaux, 'onExportDevis', lignes)

    expect(formulaireDe(container, 'devis')).toEqual({ ouvert: true, document: { docType: 'devis', lines: lignes } })
  })

  it('Messagerie, ordre de mission → devis : le formulaire s’ouvre sur la mission, ligne au format du formulaire', async () => {
    const container = await ouvrir(role, 'messages', COMPOSANT.messagerie)

    await jouer(COMPOSANT.messagerie, 'onProposerDevis', MISSION)

    const { ouvert, document } = formulaireDe(container, 'devis')
    expect(ouvert).toBe(true)
    expect(document).toMatchObject({
      docType: 'devis',
      docTitle: 'Fuite en toiture',
      clientName: 'Cabinet Syndic Exemple',
      interventionAddress: '8 avenue des Lilas, 13008 Marseille',
      // Société BTP : la date souhaitée n'est pas le début du chantier (elle reste dans les notes).
      prestationDate: role === 'pro_societe' ? '' : '2026-12-20',
      lines: [{ id: 1, description: 'Fuite en toiture au 3e étage', qty: 1, unit: 'forfait', priceHT: 0, tvaRate: 0, totalHT: 0 }],
    })
    expect((document as { lines: Array<Record<string, unknown>> }).lines[0]).not.toHaveProperty('quantity')
  })

  it('Agenda, « → devis » d’un rendez-vous : le formulaire s’ouvre sur le rendez-vous', async () => {
    const agenda = role === 'pro_societe' ? COMPOSANT.agendaSociete : COMPOSANT.agendaArtisan
    const container = await ouvrir(role, 'calendar', agenda)

    await jouer(agenda, 'transformBookingToDevis', RENDEZ_VOUS)

    const { ouvert, document } = formulaireDe(container, 'devis')
    expect(ouvert).toBe(true)
    expect(document).toMatchObject({
      docType: 'devis',
      docTitle: 'Débouchage',
      clientName: 'Jean Dupont',
      clientPhone: '06 00 00 00 00',
      interventionAddress: '12 rue de la Paix, 69002 Lyon',
      // Société BTP : la date du rendez-vous n'est pas le début du chantier de son devis (02/12/2026).
      prestationDate: role === 'pro_societe' ? '' : '2026-12-16',
    })
    expect(pushState).toHaveBeenLastCalledWith({}, '', '/fr/pro/dashboard?p=devis')
  })

  it.each<[Ecran, string]>([
    ['devis', 'devis'],
    ['factures', 'facture'],
  ])('menu « %s », formulaire prérempli ouvert : retour à la liste, comme avant', async (ecran, docType) => {
    const container = await ouvrir(role, 'home', COMPOSANT.fixy)
    await jouer(COMPOSANT.fixy, 'onCreateDevis', { docType, clientName: 'Marie Martin' })
    expect(formulaireDe(container, ecran).ouvert).toBe(true)

    // Fixy reçoit navigateTo tel quel (onNavigate) : c'est aussi ce qu'appelle l'entrée du menu.
    await jouer(COMPOSANT.fixy, 'onNavigate', ecran)

    expect(formulaireDe(container, ecran).ouvert).toBe(false)
  })

  it.each<[Ecran, string]>([
    ['devis', 'devis'],
    ['factures', 'facture'],
  ])('Fixy, nouvelle demande sur l’écran « %s », formulaire précédent ouvert : il montre le nouveau document', async (ecran, docType) => {
    const container = await ouvrir(role, 'home', COMPOSANT.fixy)
    const premier = { docType, clientName: 'Marie Martin', lines: [LIGNE] }
    const second = { docType, clientName: 'Jean Dupont', lines: [{ ...LIGNE, description: 'Débouchage de l’évier' }] }
    await jouer(COMPOSANT.fixy, 'onCreateDevis', premier)
    expect(formulaireDe(container, ecran)).toEqual({ ouvert: true, document: premier })

    // Fixy reste affiché sur l'écran du formulaire ouvert : on lui demande un autre document.
    await jouer(COMPOSANT.fixy, 'onCreateDevis', second)

    expect(formulaireDe(container, ecran)).toEqual({ ouvert: true, document: second })
  })
})
