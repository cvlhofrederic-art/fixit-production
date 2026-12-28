/**
 * Demandes de prix aux fournisseurs, écran actuel (components/dashboard/RFQSection.tsx) : ce qu'il lit, ce qui part au serveur
 * et ce qui reste après un échec. Écrits avant que la logique ne passe dans useDemandesDePrix (26/12/2026) ; les autres
 * comportements sont dans rfq-ecrans.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const session = vi.hoisted(() => ({ jeton: 'jeton-essai' as string | null }))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: session.jeton ? { access_token: session.jeton } : null } }) } },
}))

import RFQSection from '@/components/dashboard/RFQSection'
import { LanguageProvider } from '@/lib/i18n/context'
import { simulerLaRoute, uneDemande, uneOffre } from '../helpers/demandes-de-prix'

type Props = Parameters<typeof RFQSection>[0]
let route: ReturnType<typeof simulerLaRoute>

const ouvrir = (plus: Partial<Props> = {}, locale: 'fr' | 'pt' = 'fr') => act(async () => {
  render(<LanguageProvider initialLocale={locale}><RFQSection artisan={{ id: 'fiche', country: 'FR' }} orgRole="pro_societe" {...plus} /></LanguageProvider>)
})
const nouvelleDemande = () => {
  fireEvent.click(screen.getByRole('button', { name: '+ Nouvelle demande de prix' }))
  return screen.getByRole('dialog')
}
const blocs = () => [...document.querySelectorAll<HTMLElement>('.fen-rapide-bloc')]
/** Champs d'un produit, dans l'ordre : nom, référence, quantité, unité, catégorie, notes. */
const champs = (bloc: HTMLElement) => [...bloc.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')]
const ecrire = (champ: Element, value: string) => fireEvent.change(champ, { target: { value } })
const titre = () => screen.getByPlaceholderText(/Ex: Matériaux chantier/)
const message = () => document.querySelector('textarea')!
const envoyer = () => act(async () => { fireEvent.submit(document.querySelector('form')!) })
const annonce = () => screen.getByRole('status').textContent
const ajouter = () => fireEvent.click(screen.getByRole('button', { name: '+ Ajouter' }))

beforeEach(() => {
  session.jeton = 'jeton-essai'
  route = simulerLaRoute()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('lecture', () => {
  it('une seule lecture à l\'ouverture, avec la session', async () => {
    await ouvrir()
    expect(route.appels).toEqual([{ url: '/api/rfq', methode: 'GET', entetes: { Authorization: 'Bearer jeton-essai' }, corps: undefined }])
  })

  it('sans session : rien ne part, et l\'écran ne reste pas en chargement', async () => {
    session.jeton = null
    await ouvrir()
    expect(route.appels).toHaveLength(0)
    expect(screen.getByText('Aucune demande de devis')).toBeInTheDocument()
  })

  it('réseau coupé : l\'échec va au journal, sans message à l\'écran', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    route.repondre = () => { throw new TypeError('coupé') }
    await ouvrir()
    expect(journal).toHaveBeenCalledWith('[RFQSection] loadRFQs error', expect.any(TypeError))
    expect(screen.getByText('Aucune demande de devis')).toBeInTheDocument()
    expect(annonce()).toBe('')
  })
})

describe('envoi', () => {
  it('ce qui part : textes sans espaces autour, champs vides absents, produits sans nom écartés, quantité illisible remplacée par 1', async () => {
    await ouvrir({ pays: 'FR', artisan: { id: 'fiche', country: 'PT' } })
    nouvelleDemande()
    ecrire(titre(), '  Toiture  ')
    ecrire(message(), '   ')
    ajouter(); ajouter()
    const [premier, , dernier] = blocs().map(champs)
    ;[' Tuile ', ' T-1 ', '2.5', 'm²', 'charpente', ' rouge '].forEach((valeur, i) => ecrire(premier[i], valeur))
    ecrire(dernier[0], 'Clou')
    ecrire(dernier[2], '')
    await envoyer()
    expect(route.de('POST')).toEqual([{
      url: '/api/rfq', methode: 'POST', entetes: { Authorization: 'Bearer jeton-essai', 'Content-Type': 'application/json' },
      corps: {
        title: 'Toiture', country: 'FR',
        items: [{ product_name: 'Tuile', product_ref: 'T-1', category: 'charpente', quantity: 2.5, unit: 'm²', notes: 'rouge' }, { product_name: 'Clou', quantity: 1, unit: 'unité' }],
      },
    }])
  })

  it('sans pays donné par la page, celui de la fiche ; les unités sont les siennes', async () => {
    await ouvrir({ artisan: { id: 'fiche', country: 'pt' } })
    nouvelleDemande()
    ecrire(titre(), 'Toiture')
    ecrire(champs(blocs()[0])[0], 'Tuile')
    ecrire(message(), ' Vite ')
    await envoyer()
    expect(route.de('POST')[0].corps).toEqual({ title: 'Toiture', message: 'Vite', country: 'PT', items: [{ product_name: 'Tuile', quantity: 1, unit: 'unidade' }] })
  })

  it.each([['   ', 'Tuile', 'Un titre est requis'], ['Toiture', '  ', 'Ajoutez au moins un produit']])('titre « %s », produit « %s » : %s, rien ne part', async (leTitre, produit, attendu) => {
    await ouvrir()
    nouvelleDemande()
    ecrire(titre(), leTitre)
    ecrire(champs(blocs()[0])[0], produit)
    await envoyer()
    expect(annonce()).toBe(attendu)
    expect(route.de('POST')).toHaveLength(0)
  })

  it('réussi : la fenêtre se ferme, la liste est relue, la suivante est vide', async () => {
    await ouvrir()
    nouvelleDemande()
    ecrire(titre(), 'Toiture')
    ecrire(champs(blocs()[0])[0], 'Tuile')
    ajouter()
    await envoyer()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(route.appels.map(({ methode }) => methode)).toEqual(['GET', 'POST', 'GET'])
    nouvelleDemande()
    expect([titre(), ...champs(blocs()[0])].map((champ) => (champ as HTMLInputElement).value)).toEqual(['', '', '', '1', 'unité', '', ''])
    expect(blocs()).toHaveLength(1)
  })

  it.each([['refusé par le serveur', () => ({ statut: 429, corps: {} })], ['réseau coupé', () => { throw new TypeError('coupé') }]])('%s : la fenêtre et la saisie restent', async (_cas, reponse) => {
    await ouvrir()
    nouvelleDemande()
    ecrire(titre(), 'Toiture')
    ecrire(champs(blocs()[0])[0], 'Tuile')
    route.repondre = reponse
    await envoyer()
    expect(annonce()).toBe('Erreur lors de la création')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(titre()).toHaveValue('Toiture')
    expect(route.appels.map(({ methode }) => methode)).toEqual(['GET', 'POST'])
    expect(screen.getByRole('button', { name: 'Envoyer aux fournisseurs →' })).toBeEnabled()
  })

  it('pendant l\'envoi, les deux boutons attendent ; session perdue : rien ne part, sans message', async () => {
    await ouvrir()
    nouvelleDemande()
    ecrire(titre(), 'Toiture')
    ecrire(champs(blocs()[0])[0], 'Tuile')
    session.jeton = null
    await envoyer()
    expect([route.de('POST').length, annonce()]).toEqual([0, ''])
    session.jeton = 'jeton-essai'
    let repondre: (reponse: { corps: unknown }) => void = () => {}
    route.repondre = () => new Promise((fini) => { repondre = fini })
    await envoyer()
    expect(screen.getByRole('button', { name: 'Envoi...' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    await act(async () => { route.repondre = () => ({ corps: { rfqs: [] } }); repondre({ corps: { fournisseurs: 1, envois: 1 } }) })
    expect(annonce()).toBe('Demande envoyée aux fournisseurs !')
  })
})

describe('saisie', () => {
  it('ajouter et retirer un produit ne touche pas aux autres ; fermer la fenêtre garde la saisie', async () => {
    await ouvrir()
    const fenetre = nouvelleDemande()
    expect(within(fenetre).queryAllByText('×')).toHaveLength(1)
    ajouter(); ajouter()
    blocs().forEach((bloc, i) => ecrire(champs(bloc)[0], `Produit ${i + 1}`))
    fireEvent.click(blocs()[1].querySelector('.rfq-retirer')!)
    expect(blocs().map((bloc) => champs(bloc)[0].value)).toEqual(['Produit 1', 'Produit 3'])
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    nouvelleDemande()
    expect(blocs().map((bloc) => champs(bloc)[0].value)).toEqual(['Produit 1', 'Produit 3'])
  })
})

describe('décision', () => {
  const demande = uneDemande(1, { status: 'answered', offers: [uneOffre(1, { total_price: 100 }), uneOffre(2, { total_price: 120 })] })

  it('acceptée : la liste est relue, puis l\'écran y revient ; pendant ce temps, seule cette offre attend', async () => {
    route.repondre = () => ({ corps: { rfqs: [demande] } })
    await ouvrir()
    fireEvent.click(screen.getByText('Demande 1'))
    let repondre: (reponse: { corps: unknown }) => void = () => {}
    route.repondre = (methode) => (methode === 'PATCH' ? new Promise((fini) => { repondre = fini }) : { corps: { rfqs: [{ ...demande, status: 'closed' }] } })
    await act(async () => { fireEvent.click(screen.getAllByText('Accepter')[0]) })
    expect(screen.getByRole('button', { name: '...' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Accepter' })).toBeEnabled()
    await act(async () => { repondre({ corps: { success: true } }) })
    expect(route.appels.map(({ methode }) => methode)).toEqual(['GET', 'PATCH', 'GET'])
    expect(screen.queryByText('Offres reçues')).toBeNull()
    expect(screen.getByText('Clôturé')).toBeInTheDocument()
  })

  it('refus du serveur : le détail reste ouvert et la liste n\'est pas relue', async () => {
    route.repondre = () => ({ corps: { rfqs: [demande] } })
    await ouvrir()
    fireEvent.click(screen.getByText('Demande 1'))
    route.repondre = () => ({ statut: 403, corps: {} })
    await act(async () => { fireEvent.click(screen.getAllByText('Refuser')[1]) })
    expect(route.de('PATCH')[0].corps).toEqual({ offer_id: 'offre-2', status: 'rejected' })
    expect(route.de('GET')).toHaveLength(1)
    expect(annonce()).toBe('Erreur')
    expect(screen.getByText('Offres reçues')).toBeInTheDocument()
  })
})
