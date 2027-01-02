// tests/components/clients-section-comportement.test.tsx
//
// Base clients (?p=clients), écran de l'artisan, de la société BTP et des autres rôles : ce qu'il lit, montre et
// enregistre. Écrit le 24/12/2026, quand la logique de l'écran en est sortie (hooks/dashboard/useClients.ts), et passé
// aussi sur l'écran d'origine pour prouver que rien n'a bougé ; il décrit l'existant, défauts compris. Les devis, le
// portail client, les rapports et les réservations relisent les fiches du navigateur : elles sont comparées au caractère
// près, ordre des champs compris.
// Déjà couverts ailleurs : adresse de la société (clients-section-btp-adresse), compte connu après coup
// (clients-section-hydration). Vrais dictionnaires FR et PT ; données fictives.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Artisan } from '@/lib/types'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

const lireSession = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: lireSession } } }))

import { LanguageProvider } from '@/lib/i18n/context'
import ClientsSection from '@/components/dashboard/ClientsSection'

type Fiche = Record<string, unknown>
type Role = 'artisan' | 'pro_societe' | 'pro_gestionnaire'

const CLE = 'fixit_manual_clients_fiche-1'
const INSTANT = Date.UTC(2026, 11, 24, 9, 0)
const reseau = vi.fn()
const demanderConfirmation = vi.fn()
const onNewRdv = vi.fn()
const onNewDevis = vi.fn()

/** Rendez-vous d'un client qui a un compte : seuls les terminés comptent dans le chiffre d'affaires. */
const RENDEZ_VOUS = [
  { id: 'r1', date: '2026-03-02', service: 'Peinture', status: 'completed', price: 200, address: 'Rue du Test 1' },
  { id: 'r2', date: '2026-11-20', service: 'Toiture', status: 'confirmed', price: 999 },
  { id: 'r3', date: '2026-07-14', status: 'completed', price: 0, price_ttc: 150.5 },
  { id: 'r4', date: '2025-12-31', service: 'Façade', status: 'cancelled', price: 80 },
]
/** Tel que la route le rend : SIRET toujours vide. */
const COMPTE = { id: 'compte-1', source: 'auth', name: 'Ana Exemple', email: 'ana@example.com', phone: '', address: '', siret: '', type: 'particulier', bookings: RENDEZ_VOUS }
const SYNDIC = { id: 'f1', name: 'Cabinet Alpha', type: 'syndic', phone: '01 00 00 00 01', mainAddress: '1 rue du Test, 13008 Marseille', notes: 'Digicode 1234' }
/** Ancienne fiche : adresse dans `address`, type repris d'une note de réservation, champ que l'écran ne connaît pas. */
const ANCIENNE = { id: 'f2', name: 'Bruno Exemple', type: 'Particulier', address: '2 rua do Teste, Braga', origine: 'import', source: 'auto' }
const A_SIRET = { id: 'f3', name: 'Atelier Gamma', email: 'gamma@example.com', siret: ' 000 000 000 00000 ' }
const BAILLEUR = { id: 'f4', name: 'Diana Exemple', type: 'particulier_bailleur' }

/** Valeurs enregistrées avec les fiches, par famille : les devis les relisent. */
const TYPES = [
  ['particulier', 'particulier_bailleur', 'particulier_secondaire'],
  ['professionnel', 'societe', 'artisan_sous_traitant', 'syndic', 'conciergerie', 'agence_immobiliere', 'promoteur', 'architecte', 'collectivite', 'association'],
]

const DESIGNATIONS_PARTICULIER = ['Domicile', 'Résidence principale', 'Appartement', 'Maison', 'Autre']
const DESIGNATIONS_PROFESSIONNEL = ['Siège social', 'Bureau principal', 'Autre']

const reponse = (corps: unknown, status = 200) => async () => new Response(JSON.stringify(corps), { status })
const enregistrees = () => localStorage.getItem(CLE)
const noms = () => [...document.querySelectorAll('tbody tr td:first-child')].map((cellule) => cellule.textContent)
const ligne = (nom: string) => within(screen.getByText(nom).closest('tr') as HTMLElement)
const cellules = (nom: string) => ligne(nom).getAllByRole('cell').map((cellule) => cellule.textContent)
const cadre = () => document.querySelector('.v5-modal, .v22-modal')
const fenetre = () => within(cadre() as HTMLElement)
const cliquer = (bouton: string) => fireEvent.click(screen.getByRole('button', { name: bouton }))
const remplir = (champ: HTMLElement, value: string) => fireEvent.change(champ, { target: { value } })
const saisir = (exemple: string, valeur: string) => remplir(screen.getByPlaceholderText(exemple), valeur)
const choisir = (affiche: string, valeur: string) => remplir(screen.getByDisplayValue(affiche), valeur)
const finDuChargement = () => waitFor(() => expect(screen.queryByText(/Chargement des clients|A carregar clientes/)).toBeNull())

const ecran = (role: Role, langue: 'fr' | 'pt' = 'fr', id: string | null = 'fiche-1') => (
  <LanguageProvider initialLocale={langue}>
    <ClientsSection artisan={id === null ? null : { id } as Artisan} bookings={[]} services={[]} onNewRdv={onNewRdv} onNewDevis={onNewDevis} orgRole={role} />
  </LanguageProvider>
)

/** Ouvre l'écran sur ces fiches du navigateur et ces clients du serveur, lecture finie. */
async function ouvrir(role: Role, { fiches = [], comptes = [], langue }: { fiches?: Fiche[]; comptes?: Fiche[]; langue?: 'fr' | 'pt' } = {}) {
  localStorage.setItem(CLE, JSON.stringify(fiches))
  reseau.mockImplementation(reponse({ clients: comptes }))
  render(ecran(role, langue))
  await finDuChargement()
}

/** Champs qu'écrit la fenêtre, dans leur ordre : ceux de la société y sont pour tous les rôles, même vides. */
const saisie = (champs: Fiche): Fiche => ({
  type: 'particulier', name: '', email: '', phone: '', siret: '', mainAddress: '', mainAddressLabel: 'Domicile', interventionAddresses: [],
  notes: '', firstName: '', lastName: '', street: '', floor: '', apartmentNumber: '', postalCode: '', city: '', country: 'France', ...champs,
})
const nouvelle = (champs: Fiche): Fiche => ({ ...saisie(champs), id: `manual_${INSTANT}`, bookings: [] })
const LIEU = { id: 'l1', label: 'Atelier', address: '9 quai Fictif' }
/** Tous les champs remplis ; ni le nom ni l'adresse sur une ligne ne sont ceux que donnent les champs détaillés. */
const COMPLETE = nouvelle({
  type: 'particulier_secondaire', name: 'Mme Exemple', email: 'carla@example.com', phone: '01 00 00 00 02', siret: '000', mainAddress: '4 rue du Test',
  mainAddressLabel: 'Maison', interventionAddresses: [LIEU], notes: 'Clé au gardien', firstName: 'Carla', lastName: 'Exemple', street: '4 rue du Test',
  floor: '3', apartmentNumber: '12', postalCode: '1000', city: 'Bruxelles', country: 'Belgique', address: '2 rua do Teste, Braga',
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: INSTANT })
  vi.stubGlobal('fetch', reseau)
  vi.stubGlobal('confirm', demanderConfirmation)
  lireSession.mockResolvedValue({ data: { session: null } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetAllMocks()
  localStorage.clear()
})

describe('base clients : lecture', () => {
  it('« Chargement » jusqu’à la réponse, puis les clients qui ont un compte, puis les fiches saisies, dans leur ordre', async () => {
    let repondre: (reponseDuServeur: Response) => void = () => {}
    reseau.mockReturnValue(new Promise<Response>((resolve) => { repondre = resolve }))
    lireSession.mockResolvedValue({ data: { session: { access_token: 'jeton' } } })
    localStorage.setItem(CLE, JSON.stringify([SYNDIC, ANCIENNE]))
    render(ecran('artisan'))
    await waitFor(() => expect(reseau).toHaveBeenCalled())

    expect(screen.getByText('Chargement des clients...')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    expect(reseau.mock.calls).toEqual([['/api/artisan-clients?artisan_id=fiche-1', { headers: { Authorization: 'Bearer jeton' } }]])

    const recue = await reponse({ clients: [COMPTE] })()
    await act(async () => { repondre(recue) })
    await finDuChargement()
    expect(noms()).toEqual(['Ana Exemple', 'Cabinet Alpha', 'Bruno Exemple'])
  })

  it('fiche d’artisan inconnue : rien n’est demandé ; une autre ensuite : ses clients et son stockage ; sans session, aucun jeton', async () => {
    localStorage.setItem('fixit_manual_clients_fiche-2', JSON.stringify([A_SIRET]))
    localStorage.setItem(CLE, JSON.stringify([SYNDIC]))
    reseau.mockImplementation(reponse({ clients: [COMPTE] }))
    const { rerender } = render(ecran('artisan', 'fr', null))
    expect(screen.getByText('Chargement des clients...')).toBeInTheDocument()
    expect(lireSession).not.toHaveBeenCalled()
    rerender(ecran('artisan'))
    await finDuChargement()

    reseau.mockImplementation(reponse({ clients: [] }))
    rerender(ecran('artisan', 'fr', 'fiche-2'))
    expect(screen.getByText('Chargement des clients...')).toBeInTheDocument()
    await finDuChargement()
    expect(noms()).toEqual(['Atelier Gamma'])
    expect(reseau.mock.calls).toEqual([1, 2].map((n) => [`/api/artisan-clients?artisan_id=fiche-${n}`, { headers: {} }]))

    demanderConfirmation.mockReturnValue(true)
    cliquer('Suppr.')
    expect(localStorage.getItem('fixit_manual_clients_fiche-2')).toBe('[]')
    expect(enregistrees()).toBe(JSON.stringify([SYNDIC]))
  })

  it.each<[string, () => void, unknown[][]]>([
    ['refus du serveur', () => reseau.mockImplementation(reponse({ error: 'refus' }, 500)), [['Clients fetch failed (state preserved):', new Error('HTTP 500')]]],
    ['réponse sans liste', () => reseau.mockImplementation(reponse({})), []],
    ['session illisible', () => lireSession.mockRejectedValue(new Error('verrou')), []],
  ])('%s : le chargement se termine, les clients déjà lus restent', async (_cas, preparer, journalises) => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem(CLE, JSON.stringify([SYNDIC]))
    reseau.mockImplementation(reponse({ clients: [COMPTE] }))
    const { rerender } = render(ecran('pro_societe', 'fr', 'fiche-0'))
    await finDuChargement()
    preparer()
    rerender(ecran('pro_societe'))
    await finDuChargement()
    expect(noms()).toEqual(['Ana Exemple', 'Cabinet Alpha'])
    expect(journal.mock.calls).toEqual(journalises)
  })

  it.each(['[{"name":"Cabinet', 'null'])('fiches illisibles (%s) : liste vide, le stockage n’est pas touché', async (texte) => {
    localStorage.setItem(CLE, texte)
    reseau.mockImplementation(reponse({ clients: [] }))
    render(ecran('artisan'))
    await finDuChargement()
    expect(screen.getByText('Pas encore de clients')).toBeInTheDocument()
    expect(enregistrees()).toBe(texte)
  })
})

describe('base clients : liste et fiche dépliée', () => {
  it('recherche dans le nom, l’e-mail, le téléphone, l’adresse, le SIRET et les notes, pas dans les lieux ni le type', async () => {
    await ouvrir('artisan', { comptes: [COMPTE], fiches: [SYNDIC, { ...ANCIENNE, interventionAddresses: [LIEU] }, A_SIRET] })
    const attendus: Array<[string, string[]]> = [
      ['ALPHA', ['Cabinet Alpha']], ['ana@', ['Ana Exemple']], ['00 00 01', ['Cabinet Alpha']], ['do teste', ['Bruno Exemple']],
      ['000 000', ['Atelier Gamma']], ['digicode', ['Cabinet Alpha']], ['exemple', ['Ana Exemple', 'Bruno Exemple']], ['syndic', []], ['quai', []],
    ]
    for (const [cherche, trouves] of attendus) {
      saisir('Rechercher…', cherche)
      expect(noms(), cherche).toEqual(trouves)
    }
    expect(screen.getByText('Aucun résultat')).toBeInTheDocument()
    expect(screen.queryByText('+ Créer mon premier client')).toBeNull()
  })

  it('familles : professionnel par son type ou par un SIRET ; les nombres portent sur toute la liste', async () => {
    await ouvrir('pro_societe', { comptes: [COMPTE], fiches: [SYNDIC, ANCIENNE, A_SIRET, BAILLEUR] })
    saisir('Rechercher…', 'exemple')
    const filtre = screen.getByDisplayValue('Tous (5)')
    expect(within(filtre).getAllByRole('option').map((o) => o.textContent)).toEqual(['Tous (5)', 'B2C (3)', 'B2B (2)'])
    saisir('Rechercher…', '')
    remplir(filtre, 'entreprises')
    expect(noms()).toEqual(['Cabinet Alpha', 'Atelier Gamma'])
    remplir(filtre, 'particuliers')
    expect(noms()).toEqual(['Ana Exemple', 'Bruno Exemple', 'Diana Exemple'])
  })

  it('ligne : libellé du type, contact, nombre de rendez-vous, chiffre d’affaires des rendez-vous terminés', async () => {
    await ouvrir('artisan', { comptes: [COMPTE], fiches: [SYNDIC, ANCIENNE, A_SIRET], langue: 'pt' })
    expect(cellules('Cabinet Alpha').slice(0, 5)).toEqual(['Cabinet Alpha', 'Administração de condomínio', '01 00 00 00 01', '0', '—'])
    expect(cellules('Ana Exemple').slice(0, 5)).toEqual(['Ana Exemple', 'Particular', 'ana@example.com', '4', '350,5 €'])
    // Type inconnu : le libellé de la famille.
    expect(cellules('Bruno Exemple')[1]).toBe('Particular')
    expect(cellules('Atelier Gamma')[1]).toBe('B2B')
  })

  it.each<Role>([
    'pro_societe', 'pro_gestionnaire',
  ])('%s, client qui a un compte : rendez-vous du plus récent au plus ancien, ni « Modifier » ni « Supprimer »', async (role) => {
    await ouvrir(role, { comptes: [COMPTE] })
    fireEvent.click(screen.getByText('Ana Exemple'))
    expect(screen.getByText('Compte Fixit')).toBeInTheDocument()
    expect(screen.getAllByText(/^(Toiture|Intervention|Peinture|Façade)$/).map((e) => e.textContent)).toEqual(['Toiture', 'Intervention', 'Peinture', 'Façade'])
    expect(screen.queryByRole('button', { name: /Modifier|Suppr/ })).toBeNull()
    cliquer('RDV')
    expect(onNewRdv.mock.calls).toEqual([['Ana Exemple']])
    fireEvent.click(screen.getAllByRole('button', { name: 'Devis' }).at(-1) as HTMLElement)
    expect(onNewDevis.mock.calls).toEqual([[COMPTE]])
  })

  it('« Devis » reçoit toute la fiche, marquée « manual » ; la fiche enregistrée garde sa propre source', async () => {
    await ouvrir('artisan', { fiches: [ANCIENNE] })
    cliquer('Devis')
    expect(onNewDevis.mock.calls).toEqual([[{ ...ANCIENNE, source: 'manual' }]])
    expect(enregistrees()).toBe(JSON.stringify([ANCIENNE]))
  })

  it('autres rôles : ville tirée de l’adresse, montant arrondi, date du dernier rendez-vous, onglets', async () => {
    await ouvrir('pro_gestionnaire', { comptes: [{ ...COMPTE, address: '3 rue du Test, 69002 Lyon' }], fiches: [SYNDIC] })
    expect(cellules('Ana Exemple')).toEqual(['Ana Exemple', 'B2C', '69002 Lyon', '4', '351 €', '20 nov.'])
    expect(cellules('Cabinet Alpha')).toEqual(['Cabinet Alpha01 00 00 00 01', 'B2B', '13008 Marseille', '0', '—', '—'])
    cliquer('B2C (1)')
    expect(noms()).toEqual(['Ana Exemple'])
  })
})

describe('base clients : fenêtre et enregistrement', () => {
  it.each<Role>(['artisan', 'pro_gestionnaire'])('%s, nouveau client : enregistré en tête, tel que saisi, puis la fenêtre se rouvre vide', async (role) => {
    await ouvrir(role, { fiches: [ANCIENNE] })
    cliquer('+ Nouveau client')
    saisir('Jean Dupont', '  ')
    expect(screen.getByRole('button', { name: 'Créer le client' })).toBeDisabled()
    saisir('Jean Dupont', ' Carla Exemple ')
    saisir('contact@example.com', 'carla@example.com')
    saisir('12 rue de la Paix, 75001 Paris', '4 rue du Test')
    choisir('Domicile', 'Maison')
    cliquer('Créer le client')

    const attendue = nouvelle({ name: ' Carla Exemple ', email: 'carla@example.com', mainAddress: '4 rue du Test', mainAddressLabel: 'Maison' })
    expect(enregistrees()).toBe(JSON.stringify([attendue, ANCIENNE]))
    expect(noms()).toEqual([' Carla Exemple ', 'Bruno Exemple'])
    cliquer('+ Nouveau client')
    expect(screen.getByPlaceholderText('Jean Dupont')).toHaveValue('')
    expect(screen.getByDisplayValue('Domicile')).toBeInTheDocument()
  })

  it('société BTP, particulier : prénom ou nom exigé, nom composé ; adresse avec étage, appartement et pays', async () => {
    await ouvrir('pro_societe')
    cliquer('+ Nouveau client')
    saisir('Jean', '  ')
    expect(screen.getByRole('button', { name: 'Créer le client' })).toBeDisabled()
    saisir('Dupont', 'Exemple')
    expect(screen.getByRole('button', { name: 'Créer le client' })).toBeEnabled()
    saisir('Jean', 'Carla')
    const adresse = { street: '4 rue du Test', floor: '3', apartmentNumber: '12', postalCode: '1000', city: 'Bruxelles' }
    const exemples = ['14 rue Colbert', 'Étage (ex: 3)', 'N° appartement (ex: 12)', 'Code postal', 'Ville']
    Object.values(adresse).forEach((valeur, i) => saisir(exemples[i], valeur))
    choisir('France', 'Belgique')
    cliquer('Créer le client')
    expect(enregistrees()).toBe(JSON.stringify([nouvelle({
      name: 'Carla Exemple', mainAddress: '4 rue du Test, Étage 3 Apt 12, 1000 Bruxelles, Belgique', firstName: 'Carla', lastName: 'Exemple',
      ...adresse, country: 'Belgique',
    })]))

    // La France ne s'écrit pas dans l'adresse.
    cliquer('Modifier')
    choisir('Belgique', 'France')
    fireEvent.click(fenetre().getByRole('button', { name: 'Modifier' }))
    expect(JSON.parse(enregistrees() ?? '[]')).toEqual([expect.objectContaining({ country: 'France', mainAddress: '4 rue du Test, Étage 3 Apt 12, 1000 Bruxelles' })])
  })

  it.each<[Role, string[]]>([
    ['pro_societe', DESIGNATIONS_PARTICULIER], ['artisan', DESIGNATIONS_PROFESSIONNEL], ['pro_gestionnaire', DESIGNATIONS_PROFESSIONNEL],
  ])('%s : changer de type remet la désignation de sa famille ; celles proposées dépendent du rôle', async (role, duBailleur) => {
    const proposees = () => within(screen.getByDisplayValue(/^(Domicile|Siège social)$/)).getAllByRole('option').map((o) => o.textContent)
    await ouvrir(role)
    cliquer('+ Nouveau client')
    expect([...document.querySelectorAll('optgroup')].map((famille) => [...famille.querySelectorAll('option')].map((o) => o.value))).toEqual(TYPES)
    expect(proposees()).toEqual(DESIGNATIONS_PARTICULIER)
    // Premier champ : le prénom pour une société, le nom complet pour les autres. Le prénom ne passe pas devant la raison sociale.
    remplir(fenetre().getAllByRole('textbox')[0], 'Carla')
    choisir('Particulier', 'particulier_bailleur')
    expect(proposees()).toEqual(duBailleur)
    choisir('Propriétaire bailleur', 'professionnel')
    expect(proposees()).toEqual(DESIGNATIONS_PROFESSIONNEL)
    saisir('AJA Associés, Groupe Martin...', 'Société Delta')
    saisir('123 456 789 00012', '000')
    choisir('Professionnel', 'architecte')
    cliquer('Créer le client')
    const prenom = role === 'pro_societe' ? { firstName: 'Carla' } : {}
    expect(enregistrees()).toBe(JSON.stringify([nouvelle({ type: 'architecte', name: 'Société Delta', siret: '000', mainAddressLabel: 'Siège social', ...prenom })]))
  })

  it('modification : préremplie, enregistrée à la même place, sans perdre les champs que l’écran ne connaît pas', async () => {
    const avant = { ...ANCIENNE, type: 'professionnel', interventionAddresses: [LIEU] }
    await ouvrir('artisan', { fiches: [SYNDIC, avant, A_SIRET] })
    fireEvent.click(ligne('Bruno Exemple').getByRole('button', { name: 'Modifier' }))
    expect(screen.getByDisplayValue('2 rua do Teste, Braga')).toBeInTheDocument()
    cliquer('+ Ajouter un lieu')
    vi.setSystemTime(INSTANT + 1)
    cliquer('+ Ajouter un lieu')
    // La première croix ferme la fenêtre, les suivantes retirent un lieu : ici, le deuxième.
    fireEvent.click(fenetre().getAllByRole('button', { name: '✕' })[2])
    remplir(screen.getAllByPlaceholderText('Ex: Résidence Les Tilleuls')[0], 'Dépôt')
    remplir(screen.getAllByPlaceholderText('Adresse complète...')[1], '5 quai Fictif')
    saisir('Informations utiles sur ce client...', 'Sonner deux fois')
    fireEvent.click(fenetre().getByRole('button', { name: 'Modifier' }))

    const apres = {
      ...avant,
      ...saisie({
        type: 'professionnel', name: 'Bruno Exemple', mainAddress: '2 rua do Teste, Braga', mainAddressLabel: 'Siège social', notes: 'Sonner deux fois',
        interventionAddresses: [{ ...LIEU, label: 'Dépôt' }, { id: String(INSTANT + 1), label: '', address: '5 quai Fictif' }],
      }),
    }
    expect(enregistrees()).toBe(JSON.stringify([SYNDIC, apres, A_SIRET]))
    expect(cadre()).toBeNull()
  })

  it.each<Role>([
    'artisan', 'pro_societe', 'pro_gestionnaire',
  ])('%s : abandonner n’écrit rien, modifier sans rien changer ne perd aucun champ, « Nouveau client » en crée ensuite un autre', async (role) => {
    const societe = role === 'pro_societe'
    await ouvrir(role, { fiches: [COMPLETE] })
    fireEvent.click(screen.getByText('Mme Exemple'))
    const modifier = () => fireEvent.click(screen.getAllByRole('button', { name: 'Modifier' }).at(-1) as HTMLElement)
    for (const abandonner of ['✕', 'Annuler']) {
      modifier()
      saisir('06 00 00 00 00', '09 00 00 00 09')
      fireEvent.click(fenetre().getAllByRole('button', { name: abandonner })[0])
      expect(cadre(), abandonner).toBeNull()
    }
    expect(enregistrees()).toBe(JSON.stringify([COMPLETE]))

    modifier()
    fireEvent.click(fenetre().getByRole('button', { name: 'Modifier' }))
    // Une société recompose le nom et l'adresse à chaque enregistrement ; les autres rôles les gardent tels quels.
    const compose = { name: 'Carla Exemple', mainAddress: '4 rue du Test, Étage 3 Apt 12, 1000 Bruxelles, Belgique' }
    const apres = { ...COMPLETE, ...(societe ? compose : {}) }
    expect(enregistrees()).toBe(JSON.stringify([apres]))

    cliquer('+ Nouveau client')
    saisir(societe ? 'Dupont' : 'Jean Dupont', 'Silva')
    cliquer('Créer le client')
    expect(enregistrees()).toBe(JSON.stringify([nouvelle({ name: 'Silva', lastName: societe ? 'Silva' : '' }), apres]))
  })

  it('suppression : confirmée à chaque fois, seule la fiche choisie part', async () => {
    demanderConfirmation.mockReturnValueOnce(false).mockReturnValueOnce(true)
    await ouvrir('artisan', { comptes: [COMPTE], fiches: [SYNDIC, ANCIENNE] })
    const supprimer = () => fireEvent.click(ligne('Cabinet Alpha').getByRole('button', { name: 'Suppr.' }))
    supprimer()
    expect(enregistrees()).toBe(JSON.stringify([SYNDIC, ANCIENNE]))
    supprimer()
    expect(enregistrees()).toBe(JSON.stringify([ANCIENNE]))
    expect(noms()).toEqual(['Ana Exemple', 'Bruno Exemple'])
    expect(demanderConfirmation.mock.calls).toEqual([['Supprimer ce client ?'], ['Supprimer ce client ?']])
  })

  it('stockage plein : l’erreur remonte, rien n’est écrit, la fenêtre reste sur « Sauvegarde... »', async () => {
    const erreurs: unknown[] = []
    const noter = (evenement: ErrorEvent) => { evenement.preventDefault(); erreurs.push(evenement.error) }
    await ouvrir('artisan', { fiches: [SYNDIC] })
    cliquer('+ Nouveau client')
    saisir('Jean Dupont', 'Carla Exemple')
    remplirLeStockage()
    window.addEventListener('error', noter)
    cliquer('Créer le client')
    window.removeEventListener('error', noter)

    expect(erreurs).toEqual([expect.objectContaining({ name: 'QuotaExceededError' })])
    expect(enregistrees()).toBe(JSON.stringify([SYNDIC]))
    expect(noms()).toEqual(['Carla Exemple', 'Cabinet Alpha'])
    expect(screen.getByRole('button', { name: 'Sauvegarde...' })).toBeDisabled()
  })
})
