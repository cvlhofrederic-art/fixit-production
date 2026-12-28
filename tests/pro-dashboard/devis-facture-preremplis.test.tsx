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
 * Suites du 09/12/2026 (« fais au mieux » de Frédéric) : la fiche client passe la fiche entière, pas le seul nom ;
 * l'ordre de mission ne recopie plus le nom du contact dans l'adresse du client et prend le prix du catalogue hors taxe
 * (prix TTC posé en HT, à 0 %) ; Précédent et Suivant referment le formulaire ouvert ; la société BTP reçoit une ligne
 * de Fixy au taux de TVA de ses documents (lib/devis-prerempli.ts).
 *
 * Les autres bancs de la page (tests/helpers/tableau-de-bord-pro-simule.ts) remplacent les setters de useBookings par
 * des espions : l'état final leur échappe. Ici le VRAI useBookings garde ses états (formulaires de devis et de facture,
 * document prérempli). Les sections chargées par next/dynamic sont des repères vides dont on lit les dernières
 * propriétés : DevisSection affiche le formulaire quand showDevisForm est vrai, avec convertingDevis pour données
 * initiales (FacturesSection : showFactureForm). Leur formulaire simulé fige ce document à son montage, comme les vrais.
 * Design final de la société BTP (par défaut depuis le 27/12/2026) : l'éditeur (EditeurFinal) prend la place de la liste
 * et reçoit le document par `ouvert` ; les mêmes gestes partent des écrans refaits. La société est jouée dans ses deux designs.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { simulerLocation, type LocationSimulee } from '../helpers/simulations-dashboard'
import { creerBancPage, proprietesRecues, reinitialiserBancPage, simulationsDeLaPage } from '../helpers/tableau-de-bord-pro-simule'
import { cleDesignPro, espaceDuDesign, type DesignPro } from '@/lib/design-pro/preference'
import { lignePreremplie } from '@/lib/devis-prerempli'
import { materiauxDuTicket } from '@/lib/btp/ticket-scanne'

// Simulations de la page entière, avec le VRAI useBookings ; la page est importée ensuite (ouvrir), après vi.doMock.
const banc = creerBancPage()
const simulations = simulationsDeLaPage(banc, { reservationsReelles: true })
for (const [chemin, fabrique] of Object.entries(simulations)) vi.doMock(chemin, fabrique)

type Role = 'artisan' | 'pro_societe'
type Ecran = 'devis' | 'factures'

const CAS: Array<[string, Role, DesignPro]> = [
  ['artisan', 'artisan', 'nouveau'],
  ['société BTP', 'pro_societe', 'final'],
  ['société BTP en Rétro', 'pro_societe', 'retro'],
]

const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', legal_form: 'SAS' }
const utilisateur = (role: Role) => ({
  id: 'compte-1',
  email: 'gerant@example.com',
  app_metadata: { role },
  user_metadata: { company_name: 'Société Exemple' },
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
})

/** Chargeur next/dynamic de chaque composant lu par ce banc (fragment de son chemin d'import), et geste de la messagerie. */
const COMPOSANTS_AVANT = {
  devis: 'dashboard/DevisSection',
  factures: 'dashboard/FacturesSection',
  fixy: 'chat/AiChatBot',
  clients: 'dashboard/ClientsSection',
  materiaux: 'dashboard/MateriauxSection',
  messagerie: 'dashboard/MessagerieArtisan',
  agendaArtisan: 'dashboard/CalendarSection',
  agendaSociete: 'agenda/AgendaBtpSection',
  proposerDevis: 'onProposerDevis',
} as const
const COMPOSANTS_FINAUX = {
  ...COMPOSANTS_AVANT,
  devis: 'devis/DevisFinal',
  factures: 'factures/FacturesFinal',
  clients: 'clients/ClientsFinal',
  messagerie: 'mensagens/MensagensFinal',
  agendaSociete: 'agenda/AgendaFinal',
  proposerDevis: 'proposerDevis',
} as const
const EDITEUR_FINAL = 'editeur/EditeurFinal'

// Formulaires de DevisSection et FacturesSection, éditeur final : document figé au montage (FormulaireSimule du banc).
banc.etat.formulaires = [
  { fragment: COMPOSANTS_AVANT.devis, ouvert: 'showDevisForm', document: 'convertingDevis' },
  { fragment: COMPOSANTS_AVANT.factures, ouvert: 'showFactureForm', document: 'convertingDevis' },
  { fragment: EDITEUR_FINAL, ouvert: 'genre', document: 'ouvert' },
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

/** Fiche client (ClientsSection), adresse détaillée comme l'enregistre la société BTP. */
const CLIENT = {
  id: 'client-1', name: 'Jean Dupont', email: 'jean.dupont@example.com', phone: '06 00 00 00 00', type: 'particulier',
  mainAddress: '12 rue de la Paix, 69002 Lyon', firstName: 'Jean', lastName: 'Dupont', street: '12 rue de la Paix',
  postalCode: '69002', city: 'Lyon', country: 'France', notes: 'Digicode 1234', bookings: [],
}

/** Catalogue de prestations de la page (useServices simulé : mêmes objets à chaque rendu). */
async function catalogue(): Promise<Array<Record<string, unknown>>> {
  const { useServices } = await import('@/hooks/dashboard')
  return (useServices as unknown as () => { services: Array<Record<string, unknown>> })().services
}

let lieu: LocationSimulee
let pushState: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  reinitialiserBancPage(banc, FICHE)
  pushState = vi.spyOn(window.history, 'pushState')
  lieu = simulerLocation('/fr/pro/dashboard/')
})

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  lieu.restaurer()
  ;(await catalogue()).length = 0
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

/** Composant de la zone centrale dont le chargeur contient ce fragment. */
const affiche = (container: HTMLElement, fragment: string) => [...container.querySelectorAll('main [data-dynamique]')]
  .find((e) => (e.getAttribute('data-dynamique') ?? '').includes(fragment))

/**
 * Écran affiché dans la zone centrale : liste ou formulaire (`ouvert`), et le document que montre le formulaire, figé à
 * son montage (`document` ; null : aucun formulaire). Écrans d'avant : ce que DevisSection ou FacturesSection reçoit pour
 * décider ; design final : l'éditeur affiché à la place de la liste, du bon genre.
 */
function formulaireDe(container: HTMLElement, ecran: Ecran): { ouvert: unknown; document: unknown } {
  const documentDe = (section: Element | undefined) =>
    JSON.parse(section?.querySelector('form[data-document]')?.getAttribute('data-document') ?? 'null') as unknown
  const editeur = affiche(container, EDITEUR_FINAL)
  if (editeur) {
    expect(proprietesRecues(banc.etat, EDITEUR_FINAL)?.genre).toBe(ecran === 'devis' ? 'devis' : 'facture')
    expect(affiche(container, COMPOSANTS_FINAUX[ecran]), 'liste derrière l’éditeur').toBeUndefined()
    return { ouvert: true, document: documentDe(editeur) }
  }
  if (affiche(container, COMPOSANTS_FINAUX[ecran])) return { ouvert: false, document: null }
  const section = affiche(container, COMPOSANTS_AVANT[ecran])
  expect(section, `écran ${ecran} affiché`).toBeDefined()
  const recues = proprietesRecues(banc.etat, COMPOSANTS_AVANT[ecran])
  return { ouvert: ecran === 'devis' ? recues?.showDevisForm : recues?.showFactureForm, document: documentDe(section) }
}

describe.each(CAS)('tableau de bord pro (%s) — devis et facture préremplis', (_libelle, role, design) => {
  const COMPOSANT = design === 'final' ? COMPOSANTS_FINAUX : COMPOSANTS_AVANT

  beforeEach(() => { localStorage.setItem(cleDesignPro('compte-1', espaceDuDesign(role)), design) })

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

  it('fiche client, bouton « Devis » : le formulaire s’ouvre sur la fiche entière, comme le choix du client dans le formulaire', async () => {
    const container = await ouvrir(role, 'clients', COMPOSANT.clients)

    await jouer(COMPOSANT.clients, 'onNewDevis', CLIENT)

    const coordonnees = {
      docType: 'devis', clientName: 'Jean Dupont', clientEmail: 'jean.dupont@example.com', clientPhone: '06 00 00 00 00',
      clientAddress: '12 rue de la Paix, 69002 Lyon', clientType: 'particulier',
    }
    // Société BTP : identité et adresse détaillées (champs obligatoires de son formulaire), comme dans clientSelect.
    expect(formulaireDe(container, 'devis')).toEqual({
      ouvert: true,
      document: role === 'pro_societe'
        ? {
          ...coordonnees, clientFirstName: 'Jean', clientLastName: 'Dupont', clientStreet: '12 rue de la Paix',
          clientPostalCode: '69002', clientCity: 'Lyon', clientCountry: 'France',
        }
        : coordonnees,
    })
  })

  it('Matériaux, export vers un devis : le formulaire s’ouvre sur les lignes exportées', async () => {
    const container = await ouvrir(role, 'materiaux', COMPOSANT.materiaux)
    const lignes = [LIGNE, { ...LIGNE, id: 2, description: 'Flexible inox 50 cm', qty: 2, priceHT: 12, totalHT: 24 }]

    await jouer(COMPOSANT.materiaux, 'onExportDevis', lignes)

    expect(formulaireDe(container, 'devis')).toEqual({ ouvert: true, document: { docType: 'devis', lines: lignes } })
  })

  it('Messagerie, ordre de mission → devis : le formulaire s’ouvre sur la mission, ligne au format du formulaire', async () => {
    const container = await ouvrir(role, 'messages', COMPOSANT.messagerie)

    await jouer(COMPOSANT.messagerie, COMPOSANT.proposerDevis, MISSION)

    const { ouvert, document } = formulaireDe(container, 'devis')
    expect(ouvert).toBe(true)
    expect(document).toMatchObject({
      docType: 'devis',
      docTitle: 'Fuite en toiture',
      clientName: 'Cabinet Syndic Exemple',
      interventionAddress: '8 avenue des Lilas, 13008 Marseille',
      // Société BTP : la date souhaitée n'est pas le début du chantier (elle reste dans les notes).
      prestationDate: role === 'pro_societe' ? '' : '2026-12-20',
    })
    // Aucune prestation du catalogue : ligne à 0 au taux normal ; l'artisan la reçoit avec son repère (à 0 % dans son
    // formulaire s'il est sans TVA), la société au taux de ses documents.
    const ligne = { id: 1, description: 'Fuite en toiture au 3e étage', qty: 1, unit: 'f', priceHT: 0, tvaRate: 20, totalHT: 0 }
    expect((document as { lines: unknown }).lines).toEqual([role === 'pro_societe' ? ligne : { ...ligne, memePrixSansTva: true }])
    // L'adresse du donneur d'ordre est inconnue : le nom du contact n'y est plus recopié.
    expect(document).not.toHaveProperty('clientAddress')
  })

  // Prestations telles que les écrans du catalogue les enregistrent (hooks/dashboard/useServices.ts) : prix minimum dans
  // price_ht, maximum dans price_ttc, étiquette [unit|min|max] dans la description.
  const PRESTATIONS = [
    { id: 'prestation-1', name: 'Réparation de toiture', price_ht: 150, price_ttc: 600, description: 'Tuiles [unit:forfait|min:150|max:600] [scope:mo]' },
    { id: 'prestation-2', name: 'Fuite', price_ht: 90, price_ttc: 90, description: '[unit:forfait|min:90|max:90] [scope:mo]' },
  ]

  it('Messagerie, ordre de mission → devis : prestation du catalogue à prix unique, ce prix (le maximum était posé en HT, à 0 %)', async () => {
    ;(await catalogue()).push(...PRESTATIONS)
    const container = await ouvrir(role, 'messages', COMPOSANT.messagerie)

    await jouer(COMPOSANT.messagerie, COMPOSANT.proposerDevis, MISSION)

    // « Fuite en toiture au 3e étage » : « Fuite », nom entier, passe avant « toiture », mot seul.
    const ligne = { id: 1, description: 'Fuite', qty: 1, unit: 'f', priceHT: 90, tvaRate: 20, totalHT: 90 }
    expect((formulaireDe(container, 'devis').document as { lines: unknown }).lines)
      .toEqual([role === 'pro_societe' ? ligne : { ...ligne, memePrixSansTva: true }])
  })

  it('Messagerie, ordre de mission → devis : prestation du catalogue à fourchette, prix à fixer', async () => {
    ;(await catalogue()).push(...PRESTATIONS)
    const container = await ouvrir(role, 'messages', COMPOSANT.messagerie)

    await jouer(COMPOSANT.messagerie, COMPOSANT.proposerDevis, { ...MISSION, titre: 'Toiture', description: 'Réparation de toiture côté rue' })

    const ligne = { id: 1, description: 'Réparation de toiture', qty: 1, unit: 'f', priceHT: 0, tvaRate: 20, totalHT: 0 }
    expect((formulaireDe(container, 'devis').document as { lines: unknown }).lines)
      .toEqual([role === 'pro_societe' ? ligne : { ...ligne, memePrixSansTva: true }])
  })

  // Une table propre à cette entrée passait la tonne en « kg », et en « u » les unités qu’elle ignorait (« m² », « jour »,
  // « sac » du catalogue de la société BTP, dont le formulaire montrait un forfait en « m² », 23/12/2026).
  it.each([
    ['tonne', 't'], ['m3', 'm3'], ['m²', 'm2'], ['jour', 'j'], ['sac', 'sac'],
  ])('Messagerie, ordre de mission → devis : prestation au « %s », « %s » sur la ligne', async (unite, attendue) => {
    ;(await catalogue()).push({ id: 'prestation-1', name: 'Fuite', price_ht: 90, price_ttc: 90, description: `[unit:${unite}|min:90|max:90]` })
    const container = await ouvrir(role, 'messages', COMPOSANT.messagerie)

    await jouer(COMPOSANT.messagerie, COMPOSANT.proposerDevis, MISSION)

    expect((formulaireDe(container, 'devis').document as { lines: unknown[] }).lines[0]).toMatchObject({ unit: attendue, priceHT: 90 })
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

  it.each<[Ecran, string]>([
    ['devis', 'devis'],
    ['factures', 'facture'],
  ])('Précédent puis Suivant du navigateur, formulaire « %s » ouvert : retour à la liste, l’ancien document ne revient pas', async (ecran, docType) => {
    const container = await ouvrir(role, 'home', COMPOSANT.fixy)
    await jouer(COMPOSANT.fixy, 'onCreateDevis', { docType, clientName: 'Marie Martin', lines: [LIGNE] })
    expect(formulaireDe(container, ecran).ouvert).toBe(true)

    // Précédent : retour à l'accueil (?p absent) ; Suivant : de nouveau sur l'écran du formulaire.
    for (const recherche of ['', `?p=${ecran}`]) {
      window.location.search = recherche
      await act(async () => { window.dispatchEvent(new PopStateEvent('popstate')) })
    }

    expect(formulaireDe(container, ecran)).toEqual({ ouvert: false, document: null })
  })

  it.each<[Ecran, string]>([
    ['devis', 'devis'],
    ['factures', 'facture'],
  ])('lien d’évitement « Aller au contenu principal », formulaire « %s » ouvert : il reste ouvert (même écran)', async (ecran, docType) => {
    const container = await ouvrir(role, 'home', COMPOSANT.fixy)
    const document = { docType, clientName: 'Marie Martin', lines: [LIGNE] }
    await jouer(COMPOSANT.fixy, 'onCreateDevis', document)

    // Une ancre de la page (#main-content) déclenche popstate sans changer d'écran (?p=… inchangé).
    window.location.search = `?p=${ecran}`
    window.location.hash = '#main-content'
    await act(async () => { window.dispatchEvent(new PopStateEvent('popstate')) })

    expect(formulaireDe(container, ecran)).toEqual({ ouvert: true, document })
  })

  it.each<[Ecran, string]>([
    ['devis', 'devis'],
    ['factures', 'facture'],
  ])('Fixy sur l’écran « %s » : pas de seconde entrée de cet écran, Précédent puis Suivant referment le formulaire', async (ecran, docType) => {
    // Historique du navigateur simulé : l'accueil, puis la liste de l'écran, où Fixy ouvre le document. Une seconde entrée
    // du même écran faisait de Précédent un retour sur place, formulaire ouvert (seconde relecture du 09/12/2026).
    const pile = ['', `?p=${ecran}`]
    let position = 1
    const rechercheDe = (url?: string | URL | null) => new URL(String(url), 'https://vitfix.io').search
    pushState.mockImplementation((_etat: unknown, _titre: string, url?: string | URL | null) => {
      position += 1
      pile.splice(position, pile.length, rechercheDe(url))
    })
    vi.spyOn(window.history, 'replaceState').mockImplementation((_etat, _titre, url) => { pile[position] = rechercheDe(url) })
    const aller = async (pas: number) => {
      position += pas
      window.location.search = pile[position]
      await act(async () => { window.dispatchEvent(new PopStateEvent('popstate')) })
    }
    window.location.search = `?p=${ecran}`
    const container = await ouvrir(role, ecran, COMPOSANT.fixy)
    await jouer(COMPOSANT.fixy, 'onCreateDevis', { docType, clientName: 'Marie Martin', lines: [LIGNE] })
    expect(formulaireDe(container, ecran).ouvert).toBe(true)

    await aller(-1)
    await aller(+1)

    expect(pile).toEqual(['', `?p=${ecran}`])
    expect(formulaireDe(container, ecran)).toEqual({ ouvert: false, document: null })
  })

  it('Fixy, ligne à prix TTC (montant dicté) : la société BTP la reçoit au taux de ses documents, l’artisan telle quelle', async () => {
    // Société aux documents portugais (IVA 23 %), écran en français : Fixy a préparé la ligne à 20 %.
    banc.etat.fiche = { data: { ...FICHE, language: 'pt' }, error: null }
    const container = await ouvrir(role, 'home', COMPOSANT.fixy)
    const ligne = lignePreremplie({ id: 1, description: 'Élagage', tauxTva: 20, montantTtc: 850 })

    await jouer(COMPOSANT.fixy, 'onCreateDevis', { docType: 'devis', clientName: 'Marie Martin', lines: [ligne] })

    const { document } = formulaireDe(container, 'devis')
    expect((document as { lines: unknown }).lines).toEqual(role === 'pro_societe'
      // 850 € c/ IVA ÷ 1,23 ; repère TTC retiré (son formulaire applique toujours l'IVA)
      ? [{ id: 1, description: 'Élagage', qty: 1, unit: 'u', priceHT: 691.06, tvaRate: 23, totalHT: 691.06 }]
      // Le formulaire de l'artisan décide : HT avec TVA, TTC à 0 % en franchise
      : [{ id: 1, description: 'Élagage', qty: 1, unit: 'u', priceHT: 708.33, tvaRate: 20, totalHT: 708.33, prixTtc: 850 }])
  })

  it.runIf(role === 'pro_societe')('Fixy, ticket de caisse scanné : un devis s’ouvre sur ses articles, aux matériaux, au taux des documents', async () => {
    banc.etat.fiche = { data: { ...FICHE, language: 'pt' }, error: null }
    const container = await ouvrir(role, 'home', COMPOSANT.fixy)
    const materialLines = materiauxDuTicket([{ description: 'Ciment', qty: 3, unit: 'sac', priceHT: 11.5 }], 20)

    await jouer(COMPOSANT.fixy, 'onCreateDevis', { docType: 'devis', materialLines })

    expect(formulaireDe(container, 'devis')).toEqual({
      ouvert: true,
      document: { docType: 'devis', materialLines: [{ id: 1, description: 'Ciment', qty: 3, unit: 'sac', priceHT: 11.5, tvaRate: 23, totalHT: 34.5 }] },
    })
  })
})
