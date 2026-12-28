/**
 * Écran Marketplace du BTP du design final (components/dashboard/final/marketplace), monté avec ses vrais hooks : seuls le
 * réseau et la base sont simulés. Ce que l'écran demande, montre et envoie, dans les deux langues, selon les droits et
 * quand une lecture échoue. Les calculs ont leurs propres essais (marketplace-final-calculs).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

type Ligne = Record<string, unknown>
const etat = vi.hoisted(() => ({
  locale: 'fr', succes: vi.fn(), erreur: vi.fn(), attention: vi.fn(), session: true, tables: {} as Record<string, Record<string, unknown>[] | Error>, lectures: [] as string[],
  /** Lectures des demandes que l'essai fait attendre, dans l'ordre. */
  attentes: [] as Promise<void>[],
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, error: etat.erreur, warning: etat.attention } }))
vi.mock('@/lib/supabase', () => {
  const lire = (table: string, lignes: Record<string, unknown>[] | Error) => {
    const garder = (filtre: (ligne: Record<string, unknown>) => boolean): unknown => lire(table, lignes instanceof Error ? lignes : lignes.filter(filtre))
    const requete = {
      eq: (colonne: string, valeur: unknown) => garder((ligne) => ligne[colonne] === valeur),
      in: (colonne: string, valeurs: unknown[]) => { etat.lectures.push(`${table} ${colonne} ${valeurs.join(',')}`); return garder((ligne) => valeurs.includes(ligne[colonne])) },
      order: () => requete, limit: () => requete,
      then: (suite: (reponse: unknown) => unknown) => {
        const attente = table === 'marketplace_demandes' ? etat.attentes.shift() : undefined
        return Promise.resolve(attente).then(() => (lignes instanceof Error ? { data: null, error: lignes } : { data: lignes, error: null })).then(suite)
      },
    }
    return requete
  }
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: etat.session ? { access_token: 'jeton', user: { id: 'compte-1' } } : null } }) },
      from: (table: string) => ({ select: (colonnes: string) => { if (table !== 'marketplace_demandes') etat.lectures.push(`${table} ${colonnes}`); return lire(table, etat.tables[table] ?? []) } }),
    },
  }
})

import MarketplaceFinal from '@/components/dashboard/final/marketplace/MarketplaceFinal'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof MarketplaceFinal>[0]
const PUBLIQUES = 'GET /api/marketplace-btp?'
const MIENNES = 'GET /api/marketplace-btp?user_id=compte-1&limit=100'
const PUBLIER = 'POST /api/marketplace-btp'
const FICHE = 'GET /api/marketplace-btp/p1'
const CONTACTER = 'POST /api/marketplace-btp/p1/demande'
const REPONDRE = 'PATCH /api/marketplace-btp/m1/demande'
const fiche = (language = 'fr') => ({ id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', phone: '00 11 22', company_city: 'Ville A', language, country: language === 'pt' ? 'PT' : 'FR' }) as unknown as Props['artisan']

const annonce = (id: string, title: string, plus: Ligne = {}): Ligne => ({
  id, title, user_id: 'compte-2', status: 'active', country: 'FR', categorie: 'camions', type_annonce: 'vente', etat: 'bon', prix_vente: 1500, localisation: 'Ville B', vendeur_nom: 'Vendeur Deux', vues: 4,
  created_at: '2030-05-08T10:00:00', photos: [], ...plus,
})
const demande = (id: string, plus: Ligne = {}): Ligne => ({ id, listing_id: 'm1', buyer_user_id: `acheteur-${id}`, type_demande: 'achat', message: `Message ${id}`, status: 'pending', created_at: '2030-05-09T10:00:00', ...plus })
const LOUABLE = annonce('p1', 'Nacelle', { type_annonce: 'vente_location', categorie: 'grues_levage', prix_location_jour: 90, prix_location_mois: 900, marque: 'Marque', modele: 'M1', annee: 2020, description: 'Très bon état.', vues: 7 })
const MA_BENNE = annonce('m1', 'Ma benne', { user_id: 'compte-1', vues: 12, description: 'Peu servi', prix_vente: 800, marque: 'Marque' })
const EN_PAUSE = annonce('m2', 'Mes bâches', { user_id: 'compte-1', status: 'paused', vues: 0, categorie: 'materiaux_second', created_at: '2030-05-01T10:00:00' })

let appels: { route: string; corps?: Ligne }[]
let reponses: Map<string, { corps: unknown; statut: number }>
const repondre = (route: string, corps: unknown, statut = 200) => { reponses.set(route, { corps, statut }) }
/** Réponse que l'essai fait arriver quand il veut. */
function attendue(route: string, statut = 200): (corps: unknown) => Promise<void> {
  let arriver = (_corps: unknown): void => {}
  repondre(route, new Promise((resolve) => { arriver = resolve }), statut)
  return (corps) => act(async () => { arriver(corps) })
}

const ouvrir = async (plus: Partial<Props> = {}) => {
  const vue = render(<MarketplaceFinal {...{ artisan: fiche(), droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn(), ...plus }} />)
  await waitFor(() => expect(screen.queryByText(/^(Chargement|A carregar)…$/)).toBeNull())
  // Les noms et les téléphones se lisent après les demandes, sans retenir l'écran.
  await act(async () => { await new Promise((fin) => { setTimeout(fin, 0) }) })
  return vue
}
const appuyer = (nom: string | RegExp, dans: HTMLElement = document.body) => act(async () => { fireEvent.click(within(dans).getByRole('button', { name: nom })) })
const onglet = (nom: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('tab', { name: nom })) })
const ouvert = () => propre(screen.getByRole('tab', { selected: true }).textContent)
const titres = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => propre(h.textContent))
const carte = (titre: string) => screen.getByRole('heading', { level: 3, name: titre }).closest('article')!
const boutons = (dans: Element) => within(dans as HTMLElement).queryAllByRole('button').map((b) => propre(b.textContent) || b.getAttribute('aria-label'))
const champ = (nom: string | RegExp) => screen.getByLabelText<HTMLInputElement>(nom)
const ecrire = (nom: string | RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
const envois = (route: string) => appels.filter((appel) => appel.route === route)
const valider = () => act(async () => { fireEvent.submit(screen.queryByRole('dialog') ?? screen.getByRole('alertdialog')) })
const envoyer = () => act(async () => { fireEvent.submit(document.querySelector('.se-form')!) })
const publierDEnHaut = () => act(async () => { fireEvent.click(document.querySelector('.page-head .btn-y')!) })
const remplir = async () => {
  await onglet('Nouvelle annonce')
  ecrire(/^Titre/, 'Groupe électrogène')
  ecrire(/^Catégorie/, 'materiel_electro')
  ecrire(/^Type/, 'vente')
  ecrire(/^État/, 'neuf')
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2030, 4, 10, 10, 0) })
  Object.assign(etat, {
    locale: 'fr', session: true, lectures: [], attentes: [],
    tables: {
      marketplace_demandes: [demande('d1', { type_demande: 'location', date_debut: '2030-05-20', date_fin: '2030-05-25', prix_propose: 60 }), demande('d2', { status: 'accepted' }), demande('d3', { status: 'rejected', created_at: '2030-05-10T08:00:00' })],
      profiles_artisan: [
        { user_id: 'acheteur-d1', company_name: 'Entreprise Une', phone: '11 11', active: true }, { user_id: 'acheteur-d2', company_name: 'Entreprise Deux', phone: '22 22', active: true },
        { user_id: 'acheteur-d3', company_name: 'Entreprise Fermée', phone: '33 33', active: false },
      ],
    },
  })
  appels = []
  reponses = new Map()
  repondre(PUBLIQUES, { listings: [LOUABLE, annonce('p2', 'Étais', { country: 'PT', categorie: 'echafaudages' }), MA_BENNE] })
  repondre(MIENNES, { listings: [MA_BENNE, EN_PAUSE] })
  repondre(FICHE, { listing: { ...LOUABLE, vendeur_phone: ' +33 1 23 ' } })
  for (const route of [CONTACTER, REPONDRE, PUBLIER, 'PUT /api/marketplace-btp/m1', 'PUT /api/marketplace-btp/m2', 'DELETE /api/marketplace-btp/m1']) repondre(route, {})
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const route = `${options?.method ?? 'GET'} ${String(url)}`
    appels.push({ route, corps: options?.body ? JSON.parse(String(options.body)) : undefined })
    const { corps, statut } = reponses.get(route) ?? { corps: {}, statut: 404 }
    if (corps instanceof Error) throw corps
    return Response.json(await corps, { status: statut })
  }))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('explorer', () => {
  it('ce que l’écran demande à l’ouverture : deux listes, les demandes en une fois, aucune fiche d’annonce', async () => {
    await ouvrir()
    expect(appels.map(({ route }) => route)).toEqual([PUBLIQUES, MIENNES])
    expect(etat.lectures).toEqual(expect.arrayContaining(['marketplace_demandes listing_id m1,m2', 'profiles_artisan user_id, company_name, active', 'profiles_artisan user_id, phone, active']))
    expect(etat.lectures.filter((lecture) => lecture.startsWith('marketplace_demandes'))).toHaveLength(1)
  })
  it('une carte dit tout de son annonce, et celles du pays viennent d’abord', async () => {
    await ouvrir()
    expect(titres()).toEqual(['Nacelle', 'Ma benne', 'Étais'])
    expect(propre(carte('Nacelle').textContent)).toBe('Grues & levage · Vente ou location · Bon étatNacelle1 500 € (vente) · 90 €/jourVille B · Marque M1 · 2020Il y a 2 jours · 7 vuesTrès bon état.Contacter le vendeur')
    expect(propre(carte('Étais').textContent)).toContain('Ville B · Portugal')
    expect(boutons(carte('Ma benne'))).toHaveLength(0)
    expect(propre(carte('Ma benne').textContent)).toContain('Votre annonce')
  })
  it('les indicateurs et leurs infobulles', async () => {
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual(['Annonces en ligne 3 dont 1 de votre compte', 'À louer 1/3 2 en vente seule', 'Demandes reçues 3 1 à traiter', 'Vues 23 Ma benne'])
    poserLesMiniGraphiques()
    const [, , recues, vues] = container.querySelectorAll('.kpi')
    expect(bulles(recues)).toEqual([['c-a', 'Entreprise Une · En attente'], ['c-r', "Demande d'achat · Refusée"], ['c-g', 'Entreprise Deux · Acceptée']])
    expect(bulles(vues).map(([, texte]) => texte)).toEqual(['Ma benne · 12', 'Nacelle · 7', 'Étais · 4'])
  })
  it('les filtres interrogent le serveur, et laissent les indicateurs sur toutes les annonces', async () => {
    const { container } = await ouvrir()
    repondre('GET /api/marketplace-btp?categorie=echafaudages', { listings: [annonce('p2', 'Étais', { categorie: 'echafaudages' })] })
    await act(async () => { ecrire('Catégorie', 'echafaudages') })
    expect(titres()).toEqual(['Étais'])
    expect(screen.getByText('1 annonce')).toBeTruthy()
    expect(indicateurs(container)[0]).toBe('Annonces en ligne 3 dont 1 de votre compte')
    await act(async () => { ecrire('Type', 'location') })
    expect(appels.map(({ route }) => route)).toContain('GET /api/marketplace-btp?categorie=echafaudages&type=location')
  })
  it('« Filtrer » relit la liste', async () => {
    await ouvrir()
    await appuyer('Filtrer')
    expect(envois(PUBLIQUES)).toHaveLength(2)
  })
  it('la recherche filtre l’onglet ouvert, et ramène à Explorer depuis un onglet sans liste', async () => {
    await ouvrir()
    await onglet('Statistiques')
    await act(async () => { ecrire('Rechercher dans le Marketplace', 'nacelle') })
    expect([ouvert(), titres()]).toEqual(['Explorer', ['Nacelle']])
    await act(async () => { ecrire('Rechercher dans le Marketplace', 'introuvable') })
    expect(screen.getByText('Aucune annonce ne correspond à la recherche')).toBeTruthy()
    await onglet('Mes annonces')
    await act(async () => { ecrire('Rechercher dans le Marketplace', 'bâches') })
    expect([ouvert(), titres()]).toEqual(['Mes annonces', ['Mes bâches']])
    await onglet(/^Demandes/)
    await act(async () => { ecrire('Rechercher dans le Marketplace', 'entreprise une') })
    expect(titres()).toEqual(['Entreprise Une · demande de location'])
  })
  it('à la limite du serveur, la liste se dit incomplète et ne se compte pas', async () => {
    repondre(PUBLIQUES, { listings: Array.from({ length: 50 }, (_, i) => annonce(`a${i}`, `Annonce ${i}`)) })
    const { container } = await ouvrir()
    expect(propre(screen.getByRole('status').textContent)).toBe('51 annonces · Liste incomplète')
    expect(indicateurs(container)[0]).toBe('Annonces en ligne — Liste incomplète')
  })
  it('personne n’a rien publié : une invitation, sans indicateurs', async () => {
    repondre(PUBLIQUES, { listings: [] })
    repondre(MIENNES, { listings: [] })
    const { container } = await ouvrir()
    expect(container.querySelector('.kpi')).toBeNull()
    expect(screen.getByText('Aucune annonce disponible')).toBeTruthy()
    await onglet('Mes annonces')
    expect(screen.getByText("Vous n'avez pas encore publié d'annonces")).toBeTruthy()
    await onglet('Demandes')
    expect(screen.getByText('Aucune demande reçue')).toBeTruthy()
    await onglet('Statistiques')
    expect(indicateurs(container)).toEqual(['Total des annonces 0 publiées depuis ce compte', 'Annonces actives 0 visibles dans Explorer', 'Total des vues 0 sur toutes les annonces', 'Demandes en attente 0 à traiter'])
  })
})

describe('contacter le vendeur', () => {
  const ouvrirLaFenetre = async () => {
    await ouvrir()
    await appuyer('Contacter le vendeur', carte('Nacelle'))
  }
  it('le téléphone ne se lit que dans la fiche, avec la session', async () => {
    await ouvrirLaFenetre()
    const [, options] = vi.mocked(fetch).mock.calls.find(([url]) => url === '/api/marketplace-btp/p1')!
    expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer jeton')
    expect(screen.getByRole('link', { name: '+33 1 23' }).getAttribute('href')).toBe('tel:+33123')
  })
  it('sans téléphone, ou s’il ne se lit pas, la demande s’écrit quand même', async () => {
    repondre(FICHE, {}, 500)
    await ouvrirLaFenetre()
    expect(within(screen.getByRole('dialog')).queryByRole('link')).toBeNull()
    ecrire(/^Message/, 'Bonjour')
    await valider()
    expect(envois(CONTACTER)).toHaveLength(1)
  })
  it('un achat part sans dates, une location avec les siennes', async () => {
    await ouvrirLaFenetre()
    expect(screen.queryByLabelText('Du')).toBeNull()
    ecrire(/^Message/, '  Bonjour  ')
    await valider()
    expect(envois(CONTACTER)[0].corps).toEqual({ type_demande: 'achat', message: 'Bonjour' })
    expect(etat.succes).toHaveBeenCalledWith("Demande d'achat envoyée à Vendeur Deux")
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await appuyer('Contacter le vendeur', carte('Nacelle'))
    ecrire('Type de demande', 'location')
    expect([champ('Du').value, champ("Jusqu'au").value, champ(/^Message/).value]).toEqual(['2030-05-13', '2030-05-20', ''])
    ecrire(/^Message/, 'Pour une semaine')
    ecrire(/^Prix proposé/, '80')
    await valider()
    expect(envois(CONTACTER)[1].corps).toEqual({ type_demande: 'location', date_debut: '2030-05-13', date_fin: '2030-05-20', message: 'Pour une semaine', prix_propose: 80 })
  })
  it('sans message, avec des dates inversées ou un prix négatif, rien ne part', async () => {
    await ouvrirLaFenetre()
    await valider()
    expect(screen.getByRole('alert').textContent).toContain('Écrivez un message au vendeur.')
    ecrire('Type de demande', 'location')
    ecrire(/^Message/, 'Bonjour')
    ecrire("Jusqu'au", '2030-05-01')
    await valider()
    expect(screen.getByRole('alert').textContent).toContain('La date de fin précède la date de début.')
    ecrire("Jusqu'au", '2030-05-30')
    ecrire(/^Prix proposé/, '-5')
    await valider()
    expect(screen.getByRole('alert').textContent).toContain('Vérifiez le prix proposé.')
    expect(envois(CONTACTER)).toHaveLength(0)
  })
  it('refusée, la demande garde sa fenêtre et son texte ; quittée, elle se retrouve', async () => {
    repondre(CONTACTER, {}, 404)
    await ouvrirLaFenetre()
    ecrire(/^Message/, 'Bonjour')
    await valider()
    expect(screen.getByRole('alert').textContent).toContain("Cette annonce n'est plus disponible.")
    expect(etat.erreur).not.toHaveBeenCalled()
    await appuyer('Annuler')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await appuyer('Contacter le vendeur', carte('Nacelle'))
    expect(champ(/^Message/).value).toBe('Bonjour')
  })
  it('ce qui s’écrit pendant l’envoi n’est pas parti : cela reste', async () => {
    await ouvrirLaFenetre()
    ecrire(/^Message/, 'Bonjour')
    const arriver = attendue(CONTACTER)
    await valider()
    ecrire(/^Message/, 'Bonjour, une précision')
    await arriver({})
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await appuyer('Contacter le vendeur', carte('Nacelle'))
    expect(champ(/^Message/).value).toBe('Bonjour, une précision')
  })
  it('écran quitté pendant l’envoi : le refus se dit quand même, une fois', async () => {
    const { unmount } = await ouvrir()
    await appuyer('Contacter le vendeur', carte('Nacelle'))
    ecrire(/^Message/, 'Bonjour')
    const arriver = attendue(CONTACTER, 404)
    await valider()
    unmount()
    await arriver({})
    expect(etat.erreur.mock.calls).toEqual([["Cette annonce n'est plus disponible."]])
  })
  it('session expirée : rien ne part, et c’est dit', async () => {
    await ouvrirLaFenetre()
    ecrire(/^Message/, 'Bonjour')
    etat.session = false
    await valider()
    expect(screen.getByRole('alert').textContent).toContain('Votre session a expiré')
    expect(envois(CONTACTER)).toHaveLength(0)
  })
})

describe('mes annonces', () => {
  it('statut, vues, demandes et gestes de chacune', async () => {
    await ouvrir()
    await onglet('Mes annonces')
    expect(propre(carte('Ma benne').textContent)).toBe('ActiveMa benneCamions & véhicules · Vente · 800 € (vente) · 12 vues · 3 demandesMettre en pause')
    expect(boutons(carte('Mes bâches'))).toEqual(['Modifier Mes bâches', 'Activer', 'Supprimer Mes bâches'])
  })
  it('le statut change une fois le serveur d’accord, et un seul envoi part', async () => {
    await ouvrir()
    await onglet('Mes annonces')
    const arriver = attendue('PUT /api/marketplace-btp/m1')
    await appuyer(/Mettre en pause/)
    await appuyer(/Mettre en pause/)
    expect(envois('PUT /api/marketplace-btp/m1')).toEqual([{ route: 'PUT /api/marketplace-btp/m1', corps: { status: 'paused' } }])
    expect(within(carte('Ma benne')).getByText('Active')).toBeTruthy()
    repondre(MIENNES, {}, 500)
    await arriver({})
    expect(within(carte('Ma benne')).getByText('En pause')).toBeTruthy()
    expect(etat.succes).toHaveBeenCalledWith('Annonce mise en pause')
    await onglet('Explorer')
    expect(titres()).not.toContain('Ma benne')
  })
  it('refusé, le statut ne bouge pas et le bouton reprend le focus', async () => {
    repondre('PUT /api/marketplace-btp/m2', {}, 500)
    await ouvrir()
    await onglet('Mes annonces')
    const bouton = screen.getByRole('button', { name: 'Activer Mes bâches' })
    bouton.focus()
    await act(async () => { fireEvent.click(bouton) })
    expect(etat.erreur).toHaveBeenCalledWith('Une erreur est survenue. Réessayez.')
    expect(within(carte('Mes bâches')).getByText('En pause')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(bouton))
  })
  it('supprimer se confirme ; un refus laisse l’annonce', async () => {
    repondre('DELETE /api/marketplace-btp/m1', {}, 500)
    await ouvrir()
    await onglet('Mes annonces')
    await appuyer('Supprimer Ma benne')
    // Un titre d'un seul long mot se coupe au lieu de sortir de la fenêtre.
    expect(document.querySelector('.dlg-p')?.getAttribute('style')).toContain('overflow-wrap: anywhere')
    expect(envois('DELETE /api/marketplace-btp/m1')).toHaveLength(0)
    await valider()
    expect([etat.erreur.mock.calls.length, titres().includes('Ma benne')]).toEqual([1, true])
    repondre('DELETE /api/marketplace-btp/m1', {})
    repondre(MIENNES, {}, 500)
    await valider()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(titres()).toEqual(['Mes bâches'])
    expect(etat.succes).toHaveBeenCalledWith('Annonce supprimée')
  })
  it('modifier : la même annonce, et ce qui est vidé est effacé', async () => {
    await ouvrir()
    await onglet('Mes annonces')
    await appuyer('Modifier Ma benne')
    expect(screen.getByRole('heading', { name: "Modifier l'annonce" })).toBeTruthy()
    expect(champ(/^Titre/).value).toBe('Ma benne')
    ecrire('Description', '')
    ecrire('Prix de vente (€)', '')
    repondre(MIENNES, {}, 500)
    await envoyer()
    const [{ corps }] = envois('PUT /api/marketplace-btp/m1')
    expect(corps).toMatchObject({ title: 'Ma benne', description: '', prix_vente: 0, country: 'FR', marque: 'Marque' })
    // Rien à effacer : un zéro s'afficherait « 0 » dans l'écran d'origine, chez les autres entreprises.
    expect(corps).not.toHaveProperty('prix_location_jour')
    expect(corps).not.toHaveProperty('disponible_de')
    expect(corps).not.toHaveProperty('annee')
    expect(etat.succes).toHaveBeenCalledWith('Annonce mise à jour')
    expect(ouvert()).toBe('Mes annonces')
    expect(propre(carte('Ma benne').textContent)).toContain('Prix à négocier')
  })
  it('« Modifier » : le bouton parti, le focus va à l’onglet ouvert et l’écran repart du haut ; ailleurs, il ne se prend pas', async () => {
    const { container: zone } = await ouvrir()
    zone.classList.add('v5-ct')
    const dessiner = () => act(async () => { await new Promise((fin) => { requestAnimationFrame(fin) }) })
    await onglet('Mes annonces')
    // Une image demandée par l'essai précédent peut encore arriver.
    await dessiner()
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    zone.scrollTop = 80
    await appuyer('Modifier Ma benne')
    await dessiner()
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: "Modifier l'annonce" }))
    expect(zone.scrollTop).toBe(0)
    await appuyer('Annuler')
    const cherche = champ('Rechercher dans le Marketplace')
    cherche.focus()
    await dessiner()
    expect(document.activeElement).toBe(cherche)
  })
  it('ce qui se tape pendant l’enregistrement reste ; ce qui est parti ne revient pas', async () => {
    await ouvrir()
    await onglet('Mes annonces')
    await appuyer('Modifier Ma benne')
    ecrire(/^Titre/, 'Ma benne 2')
    const arriver = attendue('PUT /api/marketplace-btp/m1')
    await envoyer()
    ecrire('Description', 'Une précision')
    await arriver({})
    expect(ouvert()).toBe('Mes annonces')
    await appuyer('Modifier Ma benne')
    expect([champ(/^Titre/).value, champ('Description').value]).toEqual(['Ma benne 2', 'Une précision'])
    repondre('PUT /api/marketplace-btp/m1', {})
    await envoyer()
    expect(screen.getByRole('tab', { name: 'Nouvelle annonce' })).toBeTruthy()
  })
  it('une annonce supprimée emporte sa modification en cours', async () => {
    await ouvrir()
    await onglet('Mes annonces')
    await appuyer('Modifier Ma benne')
    ecrire(/^Titre/, 'Ma benne 2')
    await onglet('Mes annonces')
    await appuyer('Supprimer Ma benne')
    await appuyer('Supprimer', screen.getByRole('alertdialog'))
    expect(screen.getByRole('tab', { name: 'Nouvelle annonce' })).toBeTruthy()
  })
  it('après la pause, le bouton grisé pendant l’envoi reprend le focus', async () => {
    await ouvrir()
    await onglet('Mes annonces')
    const arriver = attendue('PUT /api/marketplace-btp/m1')
    await appuyer(/^Mettre en pause/, carte('Ma benne'))
    // Un navigateur retire le focus au bouton grisé ; jsdom non.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    await arriver({})
    await waitFor(() => expect(document.activeElement).toBe(within(carte('Ma benne')).getByRole('button', { name: /^(Activer|Mettre en pause)/ })))
  })
  it('une modification quittée se retrouve, et « Publier l’annonce » en commence une neuve', async () => {
    await ouvrir()
    await onglet('Mes annonces')
    await appuyer('Modifier Ma benne')
    ecrire(/^Titre/, 'Ma benne 2')
    await onglet('Explorer')
    await onglet("Modifier l'annonce")
    expect(champ(/^Titre/).value).toBe('Ma benne 2')
    await onglet('Mes annonces')
    await appuyer('Modifier Ma benne')
    expect(champ(/^Titre/).value).toBe('Ma benne 2')
    await publierDEnHaut()
    expect([champ(/^Titre/).value, champ('Nom du vendeur').value, champ('Localisation').value]).toEqual(['', 'Société Exemple', 'Ville A'])
    // Ni ce bouton, ni une autre annonce ouverte entre-temps n'effacent ce qui était tapé.
    await onglet('Mes annonces')
    await appuyer('Modifier Mes bâches')
    expect(champ(/^Titre/).value).toBe('Mes bâches')
    await onglet('Mes annonces')
    await appuyer('Modifier Ma benne')
    expect(champ(/^Titre/).value).toBe('Ma benne 2')
    // « Annuler », lui, l'efface.
    await appuyer('Annuler')
    await appuyer('Modifier Ma benne')
    expect(champ(/^Titre/).value).toBe('Ma benne')
  })
  it('rouverte sans avoir été touchée, une annonce reprend ce que dit la base', async () => {
    await ouvrir()
    await onglet('Mes annonces')
    await appuyer('Modifier Ma benne')
    await onglet('Mes annonces')
    repondre(MIENNES, { listings: [{ ...MA_BENNE, title: 'Ma grande benne' }, EN_PAUSE] })
    await appuyer(/^Mettre en pause/, carte('Ma benne'))
    await appuyer('Modifier Ma grande benne')
    expect(champ(/^Titre/).value).toBe('Ma grande benne')
  })
})

describe('publier', () => {
  it('la réponse ne sort pas la personne de ce qu’elle a ouvert entre-temps', async () => {
    await ouvrir()
    await remplir()
    const arriver = attendue(PUBLIER)
    await envoyer()
    await onglet('Mes annonces')
    await appuyer('Modifier Ma benne')
    await arriver({})
    expect(etat.succes).toHaveBeenCalledWith('Annonce publiée sur le Marketplace')
    expect([ouvert(), champ(/^Titre/).value]).toEqual(["Modifier l'annonce", 'Ma benne'])
    await publierDEnHaut()
    expect(champ(/^Titre/).value).toBe('')
  })
  it('les prix et les dates demandés suivent le type', async () => {
    await ouvrir()
    await remplir()
    expect(screen.queryByLabelText('€/jour')).toBeNull()
    ecrire(/^Type/, 'location')
    expect(screen.queryByLabelText('Prix de vente (€)')).toBeNull()
    expect(champ('Disponible à partir du')).toBeTruthy()
  })
  it('ce qui part, sans les champs vides, avec le pays de la société', async () => {
    await ouvrir()
    await remplir()
    ecrire('Prix de vente (€)', '1200.5')
    await envoyer()
    expect(envois(PUBLIER)[0].corps).toEqual({
      title: 'Groupe électrogène', categorie: 'materiel_electro', type_annonce: 'vente', etat: 'neuf', prix_vente: 1200.5, country: 'FR', localisation: 'Ville A', vendeur_nom: 'Société Exemple', vendeur_phone: '00 11 22',
    })
    expect(etat.succes).toHaveBeenCalledWith('Annonce publiée sur le Marketplace')
    expect([ouvert(), envois(MIENNES).length]).toEqual(['Mes annonces', 2])
    await onglet('Nouvelle annonce')
    expect(champ(/^Titre/).value).toBe('')
  })
  it('un champ obligatoire vide est dit, montré, et rien ne part', async () => {
    await ouvrir()
    await onglet('Nouvelle annonce')
    await envoyer()
    expect(etat.attention).toHaveBeenCalledWith('Indiquez le titre')
    expect(document.activeElement).toBe(champ(/^Titre/))
    expect(envois(PUBLIER)).toHaveLength(0)
  })
  it('un double appui ne publie qu’une fois, et l’envoi se voit', async () => {
    await ouvrir()
    await remplir()
    const arriver = attendue(PUBLIER)
    await envoyer()
    await envoyer()
    expect(screen.getByRole('button', { name: 'Publication…' })).toBeTruthy()
    // Changer d'onglet et revenir n'en permet pas un second.
    await onglet('Explorer')
    await onglet('Nouvelle annonce')
    await envoyer()
    expect(envois(PUBLIER)).toHaveLength(1)
    // Tapé pendant l'envoi : c'est une autre annonce, elle reste.
    ecrire(/^Titre/, 'Suivante')
    await arriver({})
    await onglet('Nouvelle annonce')
    expect(champ(/^Titre/).value).toBe('Suivante')
  })
  it('refusée, l’annonce garde sa saisie', async () => {
    repondre(PUBLIER, {}, 429)
    await ouvrir()
    await remplir()
    await envoyer()
    expect(etat.erreur).toHaveBeenCalledWith('Trop de demandes. Réessayez dans une minute.')
    expect([ouvert(), champ(/^Titre/).value]).toEqual(['Nouvelle annonce', 'Groupe électrogène'])
  })
  it('publiée mais liste pas relue : c’est dit', async () => {
    await ouvrir()
    await remplir()
    repondre(MIENNES, {}, 500)
    await envoyer()
    await waitFor(() => expect(etat.attention).toHaveBeenCalledWith(expect.stringContaining("La liste n'a pas été relue")))
  })
})

describe('demandes reçues', () => {
  it('celle à traiter d’abord ; le téléphone seulement une fois acceptée ; une fiche fermée ne donne pas son nom', async () => {
    await ouvrir()
    expect(propre(screen.getByRole('tab', { name: /^Demandes/ }).textContent)).toBe('Demandes1')
    await onglet(/^Demandes/)
    expect(titres()).toEqual(['Entreprise Une · demande de location', "Demande d'achat", "Entreprise Deux · demande d'achat"])
    expect(propre(carte('Entreprise Une · demande de location').textContent)).toBe(
      'En attenteEntreprise Une · demande de locationMa benne · reçue le 09/05/2030 · du 20/05/2030 au 25/05/2030 · prix proposé 60 €« Message d1 »AccepterRefuser')
    expect(screen.getAllByRole('link').filter((lien) => lien.getAttribute('href')?.startsWith('tel:')).map((lien) => lien.textContent)).toEqual(['22 22'])
    // Le numéro des autres n'est pas même demandé à la base.
    expect(etat.lectures[etat.lectures.indexOf('profiles_artisan user_id, phone, active') + 1]).toBe('profiles_artisan user_id acheteur-d2')
  })
  it('un demandeur accepté une fois : son téléphone ne passe pas à sa demande en attente', async () => {
    etat.tables.marketplace_demandes = [demande('d2', { status: 'accepted' }), demande('d4', { buyer_user_id: 'acheteur-d2' })]
    await ouvrir()
    await onglet(/^Demandes/)
    expect(screen.getAllByText('22 22')).toHaveLength(1)
  })
  it('accepter : un seul envoi, avec la réponse automatique, et l’écran change après', async () => {
    await ouvrir()
    await onglet(/^Demandes/)
    const arriver = attendue(REPONDRE)
    // Les deux appuis avant que l'écran ne se redessine : les boutons ne sont pas encore grisés.
    const [accepter, refuser] = [/^Accepter/, /^Refuser/].map((name) => screen.getByRole('button', { name }))
    await act(async () => {
      fireEvent.click(accepter)
      fireEvent.click(refuser)
    })
    expect(envois(REPONDRE)).toEqual([{ route: REPONDRE, corps: { demande_id: 'd1', status: 'accepted', reponse_vendeur: 'Demande acceptée. Nous vous contacterons.' } }])
    expect(screen.queryByText('11 11')).toBeNull()
    etat.tables.marketplace_demandes = new Error('panne')
    await arriver({})
    expect(etat.succes).toHaveBeenCalledWith('Demande de location acceptée · réponse automatique jointe')
    await waitFor(() => expect(screen.getByText('11 11')).toBeTruthy())
    expect(propre(screen.getByRole('tab', { name: /^Demandes/ }).textContent)).toBe('Demandes')
  })
  it('la relecture d’une première réponse, arrivée après celle de la seconde, n’efface pas la seconde', async () => {
    const [premiere, seconde] = [demande('d1'), demande('d2')]
    etat.tables.marketplace_demandes = [premiere, seconde]
    await ouvrir()
    await onglet(/^Demandes/)
    let arriver = (): void => {}
    etat.attentes = [new Promise<void>((resolve) => { arriver = resolve })]
    etat.tables.marketplace_demandes = [{ ...premiere, status: 'rejected' }, seconde]
    await appuyer(/^Refuser/, carte("Entreprise Une · demande d'achat"))
    etat.tables.marketplace_demandes = [{ ...premiere, status: 'rejected' }, { ...seconde, status: 'rejected' }]
    await appuyer(/^Refuser/, carte("Entreprise Deux · demande d'achat"))
    await act(async () => { arriver() })
    expect(screen.queryByRole('button', { name: /^Refuser/ })).toBeNull()
  })
  it('refusé par le serveur, rien ne change', async () => {
    repondre(REPONDRE, {}, 403)
    await ouvrir()
    await onglet(/^Demandes/)
    await appuyer(/^Refuser/)
    expect(etat.erreur).toHaveBeenCalledWith('Seul le compte qui a publié cette annonce peut le faire.')
    expect(screen.getByRole('button', { name: /^Refuser/ })).toBeTruthy()
  })
})

describe('statistiques', () => {
  it('seulement les annonces du compte', async () => {
    const { container } = await ouvrir()
    await onglet('Statistiques')
    expect(indicateurs(container)).toEqual(['Total des annonces 2 publiées depuis ce compte', 'Annonces actives 1 visibles dans Explorer', 'Total des vues 12 sur toutes les annonces', 'Demandes en attente 1 à traiter'])
    const [barres, anneau] = [...container.querySelectorAll('.es-r2 > *')].map((e) => propre(e.textContent))
    expect(barres).toContain('Ma benneActive · 3 demandes')
    expect(anneau).toContain('Camions & véhicules')
  })
  it('sans aucune vue, la carte le dit', async () => {
    repondre(MIENNES, { listings: [{ ...MA_BENNE, vues: 0 }] })
    await ouvrir()
    await onglet('Statistiques')
    expect(screen.getByText("Aucune vue comptée pour l'instant")).toBeTruthy()
  })
})

describe('ce qui ne se lit pas', () => {
  it('la liste publique : « Non chargé », jamais zéro, et « Filtrer » la relit', async () => {
    repondre(PUBLIQUES, {}, 500)
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual(['Annonces en ligne — Non chargé', 'À louer — Non chargé', 'Demandes reçues 3 1 à traiter', 'Vues — Non chargé'])
    expect(titres()).toHaveLength(0)
    expect(container.querySelector('.card .vazio')?.textContent).toBe('Non chargé')
    repondre(PUBLIQUES, { listings: [LOUABLE] })
    await appuyer('Filtrer')
    expect(titres()).toEqual(['Nacelle', 'Ma benne'])
  })
  it('les annonces du compte : ni zéro, ni « pas encore publié », ni nombre de demandes', async () => {
    repondre(MIENNES, {}, 500)
    const { container } = await ouvrir()
    expect(indicateurs(container)[2]).toBe('Demandes reçues — Non chargé')
    await onglet('Statistiques')
    expect(indicateurs(container).every((texte) => texte.endsWith('— Non chargé'))).toBe(true)
    await onglet('Mes annonces')
    expect(container.querySelector('.am-vazio b')?.textContent).toBe('Non chargé')
    await appuyer('Réessayer')
    expect(etat.erreur).toHaveBeenCalledWith('Une erreur est survenue. Réessayez.')
    const arriver = attendue(MIENNES)
    await appuyer('Réessayer')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Réessayer' }).disabled).toBe(true)
    await arriver({ listings: [MA_BENNE] })
    expect(propre(carte('Ma benne').textContent)).toContain('3 demandes')
  })
  it('les demandes : l’annonce se tait sur leur nombre', async () => {
    etat.tables.marketplace_demandes = new Error('panne')
    const { container } = await ouvrir()
    await onglet('Mes annonces')
    expect(propre(carte('Ma benne').textContent)).toBe('ActiveMa benneCamions & véhicules · Vente · 800 € (vente) · 12 vuesMettre en pause')
    await onglet('Demandes')
    expect(container.querySelector('.am-vazio b')?.textContent).toBe('Non chargé')
    etat.tables.marketplace_demandes = [demande('d1')]
    await appuyer('Réessayer')
    expect(titres()).toEqual(["Entreprise Une · demande d'achat"])
  })
  it('des listes coupées par le serveur le disent, et ne se comptent nulle part', async () => {
    etat.tables.marketplace_demandes = Array.from({ length: 500 }, (_, i) => demande(`d${i}`))
    repondre(MIENNES, { listings: [MA_BENNE, ...Array.from({ length: 99 }, (_, i) => annonce(`n${i}`, `Annonce ${i}`, { user_id: 'compte-1' }))] })
    const { container } = await ouvrir()
    expect(indicateurs(container)[2]).toBe('Demandes reçues — Liste incomplète')
    expect(screen.getByRole('tab', { name: 'Demandes' })).toBeTruthy()
    await onglet('Mes annonces')
    expect(propre(carte('Ma benne').textContent)).not.toContain('demande')
    expect(container.querySelector('.mk-list > .cap')?.textContent).toBe('Liste incomplète')
    await onglet('Demandes')
    expect(container.querySelector('.mk-list > .cap')?.textContent).toBe('Liste incomplète')
    await onglet('Statistiques')
    expect(indicateurs(container).every((texte) => texte.endsWith('— Liste incomplète'))).toBe(true)
  })
  it('une réponse en retard n’efface pas la dernière', async () => {
    await ouvrir()
    const arriver = attendue('GET /api/marketplace-btp?categorie=camions')
    await act(async () => { ecrire('Catégorie', 'camions') })
    // En attendant, la liste déjà lue répond.
    expect(titres()).toEqual(['Ma benne'])
    repondre('GET /api/marketplace-btp?categorie=echafaudages', { listings: [annonce('p2', 'Étais', { categorie: 'echafaudages' })] })
    await act(async () => { ecrire('Catégorie', 'echafaudages') })
    await arriver({ listings: [annonce('p9', 'Camion', { categorie: 'echafaudages' })] })
    expect(titres()).toEqual(['Étais'])
  })
  it('d’un filtre à l’autre, la liste entière déjà lue répond en attendant', async () => {
    await ouvrir()
    repondre('GET /api/marketplace-btp?categorie=camions', { listings: [] })
    await act(async () => { ecrire('Catégorie', 'camions') })
    attendue('GET /api/marketplace-btp?categorie=echafaudages')
    await act(async () => { ecrire('Catégorie', 'echafaudages') })
    expect(titres()).toEqual(['Étais'])
  })
  it('la relecture d’un premier changement, arrivée après celle du second, n’efface pas le second', async () => {
    await ouvrir()
    await onglet('Mes annonces')
    const arriver = attendue(MIENNES)
    await appuyer(/^Mettre en pause/, carte('Ma benne'))
    repondre(MIENNES, { listings: [{ ...MA_BENNE, status: 'paused' }, { ...EN_PAUSE, status: 'active' }] })
    await appuyer(/^Activer/, carte('Mes bâches'))
    await arriver({ listings: [{ ...MA_BENNE, status: 'paused' }, EN_PAUSE] })
    expect(boutons(carte('Mes bâches'))).toContain('Mettre en pause')
  })
  it('une ligne abîmée ne casse pas l’écran', async () => {
    repondre(PUBLIQUES, { listings: [null, { id: 'x' }, LOUABLE] })
    repondre(MIENNES, { listings: [null, { id: 'y', user_id: 'compte-1' }] })
    etat.tables.marketplace_demandes = [{ id: 'z', listing_id: 'y' }]
    await ouvrir()
    expect(titres()).toEqual(['Nacelle', '—'])
    await onglet('Mes annonces')
    expect(titres()).toEqual(['—'])
    await onglet(/^Demandes/)
    expect(titres()).toEqual(['Demande de location'])
  })
})

describe('droits', () => {
  it('en lecture seule : tout se lit, rien ne s’écrit', async () => {
    await ouvrir({ droits: ferme({ modules: ['marketplace_btp'] }) })
    expect(screen.getByText('Lecture seule')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Publier|Contacter/ })).toBeNull()
    await onglet('Mes annonces')
    expect(boutons(carte('Ma benne'))).toHaveLength(0)
    await onglet(/^Demandes/)
    expect(boutons(carte('Entreprise Une · demande de location'))).toHaveLength(0)
    await onglet('Nouvelle annonce')
    expect(screen.getByText('Consultation en lecture seule')).toBeTruthy()
  })
})

describe('portugais', () => {
  it('aucun mot français, onglet par onglet et dans les fenêtres', async () => {
    etat.locale = 'pt'
    const { container } = await ouvrir({ artisan: fiche('pt') })
    const dits = new Set<string>(paroles(container))
    const ajouter = () => { for (const mot of paroles(document.body)) dits.add(mot) }
    await appuyer('Contactar vendedor', carte('Nacelle'))
    ajouter()
    await appuyer('Cancelar')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    for (const nom of ['Os meus anúncios', 'Novo anúncio', /^Pedidos/, 'Estatísticas']) {
      await onglet(nom)
      ajouter()
    }
    await onglet('Os meus anúncios')
    await appuyer('Eliminar Ma benne')
    ajouter()
    const donnees = /Ma benne|Mes bâches|Nacelle|Étais|Entreprise|Société|Vendeur Deux|Ville|Très bon|Message d|Marque|Rubrique/
    const francais = [...dits].filter((mot) => !donnees.test(mot) && /\b(annonces?|demandes?|vues?|prix|jour|le|la|les|du|au|une?|vente|louer|votre|reçue|envoyer|supprimer|publier|matéri\w*)\b/i.test(mot))
    expect(francais).toEqual([])
    expect([...dits]).toEqual(expect.arrayContaining(['Anúncios ativos', 'Pedidos recebidos', 'O seu anúncio', 'Pausar', 'Aceitar', 'Confirmar eliminação']))
  })
  it('les réponses et les refus aussi', async () => {
    etat.locale = 'pt'
    await ouvrir({ artisan: fiche('pt') })
    await onglet(/^Pedidos/)
    await appuyer(/^Recusar/)
    expect(envois(REPONDRE)[0].corps).toMatchObject({ status: 'rejected', reponse_vendeur: 'Lamentamos, não está disponível.' })
    expect(etat.succes).toHaveBeenCalledWith('Pedido de aluguer recusado · resposta automática incluída')
  })
})
