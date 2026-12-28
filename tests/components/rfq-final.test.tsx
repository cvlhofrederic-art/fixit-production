/**
 * Écran Devis fournisseurs du design final d'une société BTP (components/dashboard/final/rfq), monté avec son vrai hook et ses
 * vrais calculs : seuls le serveur, les messages et la date sont simulés. Les règles de lecture et les bilans ont leurs
 * propres essais (btp-bilan-demandes-de-prix) ; ici, ce que l'écran montre et fait dans les deux langues.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr', jeton: 'jeton-essai' as string | null, succes: vi.fn(), alerte: vi.fn(), erreur: vi.fn() }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, warning: etat.alerte, error: etat.erreur } }))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: etat.jeton ? { access_token: etat.jeton } : null } }) } },
}))

import RfqFinal from '@/components/dashboard/final/rfq/RfqFinal'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'
import { simulerLaRoute, uneDemande, uneOffre, unProduit } from '../helpers/demandes-de-prix'

type Props = Parameters<typeof RfqFinal>[0]
type Ligne = Record<string, unknown>
let route: ReturnType<typeof simulerLaRoute>

const fiche = (language: 'pt' | 'fr') => ({ id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', language }) as unknown as Props['artisan']
const servir = (...rfqs: Ligne[]) => { route.repondre = () => ({ corps: { rfqs } }) }
/** L'écran dans la zone qui défile de la page. */
const ouvrir = async (plus: Partial<Props> = {}) => {
  const zone = document.body.appendChild(document.createElement('div'))
  zone.className = 'v5-ct'
  const props = { artisan: fiche(etat.locale as 'fr' | 'pt'), droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn(), ...plus }
  let vue!: ReturnType<typeof render>
  await act(async () => { vue = render(<RfqFinal {...props} />, { container: zone }) })
  return { ...vue, zone, props }
}
const appuyer = (nom: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name: nom })) })
const bouton = (nom: string | RegExp) => screen.queryByRole('button', { name: nom })
const champ = (nom: string | RegExp) => screen.getByLabelText<HTMLInputElement>(nom)
const ecrire = (nom: string | RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
const detail = (titre: string) => act(async () => { fireEvent.click(screen.getAllByText(titre)[0].closest('tr')!) })
const nouvelle = () => appuyer(/^(Nouvelle demande de prix|Novo pedido de cotação)$/)
const fenetre = () => screen.queryByRole('dialog')
const alerteDeLaFenetre = () => propre(within(fenetre()!).queryByRole('alert')?.textContent)
const ajoutes = () => [...document.querySelectorAll('.cf-it tr')].map((ligne) => [...ligne.querySelectorAll('b, small, .num')].map((e) => propre(e.textContent)))
const envoyer = () => appuyer(/^(Envoyer aux fournisseurs|Enviar aos fornecedores)/)
const methodes = () => route.appels.map(({ methode }) => methode).join(' ')
const remplir = () => {
  ecrire(/^Titre de la demande/, 'Toiture')
  ecrire(/^Nom du produit/, 'Tuile')
}
/** Réponse retenue : `finir` la laisse partir. */
const retenir = (methode: string, corps: unknown, ensuite: Ligne[] = []) => {
  let laisser = () => {}
  route.repondre = (appelee) => (appelee === methode ? new Promise((fini) => { laisser = () => fini({ corps }) }) : { corps: { rfqs: ensuite } })
  return () => act(async () => { laisser() })
}
const offre = (n: number, total: number | null, delai: number | null, plus: Ligne = {}) => uneOffre(n, { total_price: total, delivery_days: delai, ...plus })

const COMPAREE = uneDemande(8, {
  title: 'Isolation de façade', message: 'Livrer rue A', status: 'answered',
  rfq_items: [unProduit(1, { product_ref: 'T-1', category: 'charpente', quantity: 2.5, unit: 'm²', notes: 'rouge' }), unProduit(3, { category: 'inconnue', quantity: 0.125 })],
  offers: [uneOffre(1), offre(2, 130.5, 8), offre(3, 100, 5)],
})
const EN_ATTENTE = uneDemande(7, { offers: [uneOffre(4)] })
const GARDEE = uneDemande(6)
const CLOSE = uneDemande(5, { status: 'closed', offers: [offre(5, 50, 1, { status: 'accepted' }), offre(6, 40, null, { status: 'rejected' })] })

beforeEach(() => {
  Object.assign(etat, { locale: 'fr', jeton: 'jeton-essai' })
  vi.clearAllMocks()
  route = simulerLaRoute()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-01-10T12:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  cleanup()
  document.body.replaceChildren()
})

describe('liste', () => {
  it('chaque demande : métier, message, articles, offres reçues, statut, date', async () => {
    servir(COMPAREE, EN_ATTENTE, GARDEE, CLOSE)
    await ouvrir()
    expect(lignesDuTableau()).toEqual([
      ['Isolation de façadeLivrer rue A', '2', '2', 'Avec réponses', '08/01/2030', 'Voir → Isolation de façade'],
      ['Demande 7Aucun message', '1', '0', 'En attente', '07/01/2030', 'Voir → Demande 7'],
      ['Demande 6Aucun message', '1', '0', 'Non envoyée', '06/01/2030', 'Voir → Demande 6'],
      ['Demande 5Aucun message', '1', '2', 'Clôturé', '05/01/2030', 'Voir → Demande 5'],
    ])
    expect(screen.getAllByRole('columnheader').map((titre) => titre.textContent)).toEqual(['Demande de prix', 'Articles', 'Offres', 'Statut', 'Date', 'Détail'])
  })

  it('indicateurs : une demande sans fournisseur n\'est ni envoyée ni sans réponse', async () => {
    servir(COMPAREE, EN_ATTENTE, GARDEE, CLOSE)
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual([
      'Demandes envoyées 3 1 sans réponse · 1 non envoyée', 'Offres reçues 4 4 fournisseurs ont répondu', 'Économie en comparant 40,50 € entre la meilleure et la moins bonne offre', 'Délai de livraison 5 jours en moyenne',
    ])
    poserLesMiniGraphiques()
    const [envoyees, , economie, delais] = [...container.querySelectorAll('.kpi')].map((carte) => carte.querySelector('.kx') ? bulles(carte) : [])
    expect(envoyees).toEqual([['c-g', 'Isolation de façade · Avec réponses'], ['c-a', 'Demande 7 · En attente'], ['c-n', 'Demande 5 · Clôturé']])
    expect(economie.map(([, texte]) => texte)).toEqual(['Isolation de façade · 30,50 €', 'Demande 5 · 10 €'])
    expect(delais.map(([, texte]) => texte)).toEqual(['Entreprise 5 · 1 jour', 'Entreprise 3 · 5 jours', 'Entreprise 2 · 8 jours'])
  })

  it('comparatif : prix de chaque demande, la meilleure offre en vert, l\'écart ; rien pour un seul prix', async () => {
    servir(COMPAREE, EN_ATTENTE, CLOSE)
    const { container } = await ouvrir()
    expect([...container.querySelectorAll('.pares li')].map((ligne) => propre(ligne.textContent))).toEqual([
      'Isolation de façadedemande du 08/01/2030−30,50 €Entreprise 3100 €Entreprise 2130,50 €', 'Demande 5demande du 05/01/2030−10 €Entreprise 640 €Entreprise 550 €',
    ])
    const barres = [...container.querySelectorAll<HTMLElement>('.par i')].map(({ style }) => [style.width, style.background])
    expect(barres).toEqual([['76.6%', 'rgb(34, 160, 80)'], ['100%', 'rgb(213, 213, 206)'], ['30.7%', 'rgb(34, 160, 80)'], ['38.3%', 'rgb(213, 213, 206)']])
  })

  it('deux offres au même prix : aucune économie affichée ; message long coupé à 70 lettres', async () => {
    servir(uneDemande(3, { message: 'a'.repeat(71), status: 'answered', offers: [offre(1, 80, 2), offre(2, 80, 4)] }), uneDemande(2, { message: 'b'.repeat(70) }))
    const { container } = await ouvrir()
    expect(container.querySelector('.pares .bdg')).toBeNull()
    expect([...container.querySelectorAll('.c-ic small')].map((e) => e.textContent)).toEqual([`${'a'.repeat(70)}…`, 'b'.repeat(70)])
  })

  it('sans aucun prix : des tirets, pas de zéros, et aucun comparatif', async () => {
    servir(EN_ATTENTE)
    const { container } = await ouvrir()
    expect(indicateurs(container).slice(1)).toEqual(['Offres reçues 0 0 fournisseur a répondu', 'Économie en comparant — aucune offre à comparer', 'Délai de livraison — aucun délai reçu'])
    expect(container.querySelector('.pares')).toBeNull()
  })

  it.each([['fr', 'Aucune demande de prix'], ['pt', 'Sem pedidos de cotação']])('compte vide (%s) : la liste le dit, sans indicateurs', async (locale, attendu) => {
    etat.locale = locale
    const { container } = await ouvrir()
    expect(screen.getByRole('table')).toHaveTextContent(attendu)
    expect(container.querySelectorAll('.kpi')).toHaveLength(0)
  })

  it('mille demandes rendues : la liste est peut-être coupée, aucun total n\'est donné', async () => {
    servir(...Array.from({ length: 1000 }, (_, i) => uneDemande(1, { id: `d${i}`, rfq_items: [] })))
    const { container } = await ouvrir()
    expect(indicateurs(container).every((texte) => texte.endsWith('— Liste incomplète'))).toBe(true)
  })
})

describe('lecture en échec', () => {
  it('jamais une liste vide : ce qui manque, pourquoi, et de quoi relire', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    route.repondre = () => { throw new TypeError('coupé') }
    const { container } = await ouvrir()
    expect(screen.queryByRole('table')).toBeNull()
    expect(container).toHaveTextContent('Non chargéVérifiez la connexion, puis réessayez.')
    expect(indicateurs(container)[0]).toBe('Demandes envoyées — Non chargé')
    servir(EN_ATTENTE)
    await appuyer('Réessayer')
    expect(lignesDuTableau()).toHaveLength(1)
    expect(bouton('Réessayer')).toBeNull()
  })

  it('première lecture sans réponse : après quelques secondes, l\'écran le dit et « Réessayer » relit vraiment', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date('2030-01-10T12:00:00Z') })
    route.repondre = () => new Promise(() => {})
    const { container } = await ouvrir()
    expect(bouton('Réessayer')).toBeNull()
    await act(async () => { vi.advanceTimersByTime(60_000) })
    expect(container).toHaveTextContent('Non chargé')
    servir(EN_ATTENTE)
    await appuyer('Réessayer')
    expect(lignesDuTableau()).toHaveLength(1)
  })

  it.each([
    [403, {}, "Votre compte n'a pas accès aux demandes de prix."], [401, {}, 'Session expirée. Reconnectez-vous.'],
    [503, { code: 'perimetre_illisible' }, "Votre accès à la société n'a pas pu être vérifié pour le moment."], [429, {}, 'Trop de demandes en peu de temps.'],
  ])('refus %s : sa raison', async (statut, corps, attendu) => {
    route.repondre = () => ({ statut, corps })
    const { container } = await ouvrir()
    expect(container).toHaveTextContent(attendu)
  })

  it('session perdue : dit aussi, sans appel', async () => {
    etat.jeton = null
    const { container } = await ouvrir()
    expect(route.appels).toHaveLength(0)
    expect(container).toHaveTextContent('Session expirée. Reconnectez-vous.')
  })
})

describe('détail', () => {
  it('produits, offres triées, meilleur prix, et aucune date de réponse inventée', async () => {
    servir(COMPAREE)
    await ouvrir()
    await detail('Isolation de façade')
    const [produits, offres] = screen.getAllByRole('table').map((table) => within(table).getAllByRole('row').slice(1).map((ligne) => within(ligne).getAllByRole('cell').map((cellule) => propre(cellule.textContent))))
    expect(produits).toEqual([['Tuile 1', 'T-1', '2,50 m²', expect.stringMatching(/\p{L}/u), 'rouge'], ['Tuile 3', '—', '0,125 unité', 'inconnue', '—']])
    expect(offres).toEqual([
      ['E3Entreprise 3 Meilleur prix', '100 €', '5', 'En attente', '—', 'Accepter Entreprise 3Refuser Entreprise 3'],
      ['E2Entreprise 2', '130,50 €', '8', 'En attente', '—', 'Accepter Entreprise 2Refuser Entreprise 2'],
      ['E1Entreprise 1', 'Sans réponse', '—', 'En attente', '—', ''],
    ])
    expect(document.querySelector('.page-head .sub')).toHaveTextContent("Demande du 08/01/2030 à 3 fournisseurs · lien de réponse sans création de compte, valable jusqu'au 15/01/2030")
    expect(document.querySelector('.cf-msg')).toHaveTextContent('Livrer rue A')
    expect(document.querySelector('.tcard.mt .cap')).toHaveTextContent('2 sur 3 avec prix')
  })

  it.each([
    ['répondue', COMPAREE, ['Fournisseurs consultés 3 2 articles demandés', 'Réponses 2/3 1 sans réponse', 'Meilleur prix 100 € Entreprise 3', 'Livraison la plus rapide 5 jours Entreprise 3']],
    ['sans réponse', EN_ATTENTE, ['Fournisseurs consultés 1 1 article demandé', 'Réponses 0/1 1 sans réponse', 'Meilleur prix — en attente des offres', "Lien valable jusqu'au 15/01 encore 5 jours"]],
    ['close', CLOSE, ['Fournisseurs consultés 2 1 article demandé', 'Réponses 2/2 tous ont répondu', 'Meilleur prix 40 € Entreprise 6', 'Livraison la plus rapide 1 jour Entreprise 5']],
    ['non envoyée', GARDEE, ['Fournisseurs consultés 0 1 article demandé', 'Réponses — demande non envoyée', 'Meilleur prix — demande non envoyée', "Lien valable jusqu'au — demande non envoyée"]],
  ])('indicateurs d\'une demande %s', async (_cas, demande, attendus) => {
    servir(demande)
    const { container } = await ouvrir()
    await detail(String(demande.title))
    expect(indicateurs(container)).toEqual(attendus)
  })

  it('mini graphiques : qui a répondu en vert, le meilleur prix marqué ; close sans délai, le lien n\'est plus proposé', async () => {
    servir(COMPAREE, uneDemande(4, { status: 'closed', offers: [offre(7, 90, null, { status: 'accepted' })] }))
    const { container } = await ouvrir()
    await detail('Isolation de façade')
    poserLesMiniGraphiques()
    const [consultes, , prix] = container.querySelectorAll('.kpi')
    expect(bulles(consultes)).toEqual([['c-g', 'Entreprise 3 · 100 €'], ['c-g', 'Entreprise 2 · 130,50 €'], ['c-a', 'Entreprise 1 · sans réponse']])
    expect(bulles(prix).map(([, texte]) => texte)).toEqual(['Entreprise 3 · 100 €', 'Entreprise 2 · 130,50 €'])
    expect([...prix.querySelectorAll('.kx-bars .b')].map((barre) => barre.classList.contains('on'))).toEqual([true, false])
    await appuyer('Retour')
    await detail('Demande 4')
    expect(indicateurs(container)[3]).toBe('Livraison la plus rapide —')
  })

  it('nom de fournisseur sans espace : il passe à la ligne au lieu de sortir de son indicateur', async () => {
    const long = 'Isolamentos'.repeat(6)
    servir(uneDemande(4, { status: 'answered', offers: [offre(1, 100, 5, { supplier_name: long })] }))
    const { container } = await ouvrir()
    await detail('Demande 4')
    const legendes = [...container.querySelectorAll<HTMLElement>('.kpi .cap span')].filter(({ textContent }) => textContent === long)
    expect(legendes.map(({ style }) => style.overflowWrap)).toEqual(['anywhere', 'anywhere'])
  })

  it('non envoyée : dit partout, jamais « envoyée » ni « en attente »', async () => {
    servir(GARDEE)
    const { container } = await ouvrir()
    await detail('Demande 6')
    expect(document.querySelector('.page-head')).toHaveTextContent('Non envoyéeDemande enregistrée le 06/01/2030 · envoyée à aucun fournisseur')
    expect(container).toHaveTextContent("Aucune offre reçue : cette demande n'a été envoyée à aucun fournisseur.")
    expect(container).not.toHaveTextContent(/en attente|avec prix/i)
  })

  it.each([
    ['un seul prix, rien à comparer', uneDemande(4, { status: 'answered', offers: [offre(1, 100, 5), uneOffre(2)] })],
    ['demande close, tout est décidé', CLOSE],
    ['la moins chère déjà refusée', uneDemande(4, { status: 'answered', offers: [offre(1, 100, 5, { status: 'rejected' }), offre(2, 120, 5)] })],
  ])('« Meilleur prix » ne se colle sur aucune offre : %s', async (_cas, demande) => {
    servir(demande)
    await ouvrir()
    await detail(String(demande.title))
    expect(document.querySelector('.tcard.mt')).not.toHaveTextContent('Meilleur prix')
  })

  it.each([
    ['2030-01-15T08:00:00Z', "se termine aujourd'hui", /valable jusqu'au 15\/01\/2030/], ['2030-01-15T10:00:00Z', 'expiré', /lien de réponse expiré le 15\/01\/2030/],
  ])('le %s, le lien : %s', async (maintenant, legende, phrase) => {
    vi.setSystemTime(new Date(maintenant))
    servir(EN_ATTENTE)
    const { container } = await ouvrir()
    await detail('Demande 7')
    expect(indicateurs(container)[3]).toBe(`Lien valable jusqu'au 15/01 ${legende}`)
    expect(document.querySelector('.page-head .sub')).toHaveTextContent(phrase)
  })

  it('Retour ramène à la liste, sur la ligne et au défilement d\'avant ; le clavier va d\'abord au bouton Retour', async () => {
    servir(COMPAREE, EN_ATTENTE)
    const { zone } = await ouvrir()
    zone.scrollTop = 240
    const ligne = screen.getAllByText('Demande 7')[0].closest('tr')!
    await act(async () => { fireEvent.keyDown(ligne, { key: 'Enter' }) })
    expect(zone.scrollTop).toBe(0)
    expect(bouton('Retour')).toHaveFocus()
    await appuyer('Retour')
    expect(zone.scrollTop).toBe(240)
    expect(screen.getAllByText('Demande 7')[0].closest('tr')).toHaveFocus()
  })

  it('le lien « Voir » et celui du fil restent dans l\'écran', async () => {
    servir(EN_ATTENTE)
    const { props } = await ouvrir()
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: /^Voir → ?Demande 7$/ })) })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Demande 7')
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Demandes de prix' })) })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Devis fournisseurs (demandes de prix)')
    expect(props.aller).not.toHaveBeenCalled()
  })
})

describe('décision sur une offre', () => {
  const ouvrirLesOffres = async () => {
    servir(COMPAREE)
    const vue = await ouvrir()
    await detail('Isolation de façade')
    return vue
  }
  const statutsDesOffres = () => [...document.querySelectorAll('.tcard.mt tbody .st')].map((e) => e.textContent)

  it('acceptée : enregistrée, le détail reste ouvert et à jour, et l\'écran dit que le fournisseur n\'est pas prévenu', async () => {
    await ouvrirLesOffres()
    const finir = retenir('PATCH', { success: true }, [{ ...COMPAREE, status: 'closed', offers: [offre(3, 100, 5, { status: 'accepted' }), offre(2, 130.5, 8, { status: 'rejected' }), uneOffre(1, { status: 'rejected' })] }])
    await appuyer('Accepter Entreprise 3')
    for (const nom of ['Accepter Entreprise 3', 'Refuser Entreprise 3', 'Accepter Entreprise 2', 'Refuser Entreprise 2']) expect(bouton(nom)).toBeDisabled()
    expect(statutsDesOffres()).toEqual(['En attente', 'En attente', 'En attente'])
    await finir()
    expect(route.de('PATCH').map(({ corps }) => corps)).toEqual([{ offer_id: 'offre-3', status: 'accepted' }])
    expect(etat.succes).toHaveBeenCalledWith(expect.stringMatching(/^Offre d'Entreprise 3 acceptée · les autres ont été refusées et la demande a été clôturée\. Prévenez le fournisseur : Vitfix ne lui envoie rien/), expect.anything())
    expect(statutsDesOffres()).toEqual(['Acceptée', 'Refusée', 'Refusée'])
    expect(document.querySelector('.page-head .st')).toHaveTextContent('Clôturé')
    expect(bouton(/Accepter|Refuser/)).toBeNull()
  })

  it.each([
    ['fr', 'Accepter Entreprise 1', /^Offre d'Entreprise 1 acceptée · la demande a été clôturée\. Prévenez/], ['pt', 'Aceitar Entreprise 1', /^Proposta de Entreprise 1 aceite · o pedido foi encerrado\. Avise/],
  ])('acceptée, un seul fournisseur : le message ne parle pas des autres (%s)', async (locale, geste, attendu) => {
    etat.locale = locale
    servir(uneDemande(4, { status: 'answered', offers: [offre(1, 100, 5)] }))
    await ouvrir()
    await detail('Demande 4')
    await appuyer(geste)
    expect(etat.succes).toHaveBeenCalledWith(expect.stringMatching(attendu), expect.anything())
  })

  it('refusée : les autres offres restent à décider', async () => {
    await ouvrirLesOffres()
    route.repondre = (methode) => (methode === 'PATCH' ? { corps: { success: true } } : { corps: { rfqs: [{ ...COMPAREE, offers: [offre(3, 100, 5, { status: 'rejected' }), offre(2, 130.5, 8)] }] } })
    bouton('Refuser Entreprise 3')!.focus()
    await appuyer('Refuser Entreprise 3')
    expect(etat.succes).toHaveBeenCalledWith("Offre d'Entreprise 3 refusée. Le fournisseur n'est pas prévenu.")
    expect(bouton('Refuser Entreprise 3')).toBeNull()
    expect(bouton('Accepter Entreprise 2')).toBeEnabled()
    expect(bouton('Accepter Entreprise 2')).toHaveFocus()
  })

  it('enregistrée, mais relecture en échec : l\'offre décidée ne se propose plus', async () => {
    await ouvrirLesOffres()
    route.repondre = (methode) => (methode === 'PATCH' ? { corps: { success: true } } : { statut: 500, corps: {} })
    await appuyer('Accepter Entreprise 2')
    expect(statutsDesOffres()).toEqual(['Refusée', 'Acceptée', 'Refusée'])
    await appuyer('Retour')
    expect(document.body).toHaveTextContent("La liste n'est peut-être plus à jour.")
    expect(lignesDuTableau()).toHaveLength(1)
  })

  it('deux appuis avant la réponse : une seule décision part', async () => {
    await ouvrirLesOffres()
    const finir = retenir('PATCH', { success: true }, [COMPAREE])
    const accepter = bouton('Accepter Entreprise 3')!
    await act(async () => { accepter.click(); bouton('Accepter Entreprise 2')!.click() })
    await finir()
    expect(route.de('PATCH')).toHaveLength(1)
  })

  it.each([
    [409, "Cette offre est déjà décidée, ou la demande est close : rien n'a changé.", true], [404, "Cette offre n'existe plus : rien n'a changé.", true],
    [403, "Votre compte n'a pas le droit d'accepter ou de refuser une offre : rien n'a changé.", false], [500, "Le serveur n'a pas confirmé la décision. Vérifiez le statut de l'offre avant de recommencer.", true],
  ])('refus %s : dit, le statut affiché ne change pas', async (statut, message, relue) => {
    await ouvrirLesOffres()
    route.repondre = (methode) => (methode === 'PATCH' ? { statut, corps: {} } : { corps: { rfqs: [COMPAREE] } })
    bouton('Accepter Entreprise 3')!.focus()
    await appuyer('Accepter Entreprise 3')
    expect(etat.erreur).toHaveBeenCalledWith(message)
    expect(bouton('Accepter Entreprise 3')).toHaveFocus()
    expect(etat.succes).not.toHaveBeenCalled()
    expect(statutsDesOffres()).toEqual(['En attente', 'En attente', 'En attente'])
    expect(route.de('GET')).toHaveLength(relue ? 2 : 1)
  })
})

describe('nouvelle demande', () => {
  it('un produit tapé sans « Ajouter » part avec la demande', async () => {
    await ouvrir()
    await nouvelle()
    remplir()
    await appuyer('Ajouter')
    expect(champ(/^Nom du produit/)).toHaveFocus()
    expect(ajoutes()).toEqual([['Tuile', '', '1 unité']])
    ecrire(/^Nom du produit/, 'Clou')
    ecrire('Quantité', '12')
    ecrire('Notes (optionnel)', 'galvanisé')
    await envoyer()
    expect(route.de('POST')[0].corps).toEqual({
      title: 'Toiture', country: 'FR', items: [{ product_name: 'Tuile', quantity: 1, unit: 'unité' }, { product_name: 'Clou', quantity: 12, unit: 'unité', notes: 'galvanisé' }],
    })
  })

  it.each([
    ['sans titre', '', 'Tuile', '', '1', 'Indiquez le titre de la demande.', /^Titre de la demande/], ['sans produit', 'Toiture', ' ', '', '1', 'Ajoutez au moins un produit.', /^Nom du produit/],
    ['produit sans nom mais annoté', 'Toiture', '', 'rouge', '1', 'Indiquez le nom du produit.', /^Nom du produit/], ['quantité vide', 'Toiture', 'Tuile', '', '', 'Indiquez une quantité supérieure à zéro.', 'Quantité'],
    ['quantité nulle', 'Toiture', 'Tuile', '', '0', 'Indiquez une quantité supérieure à zéro.', 'Quantité'],
  ])('%s : rien ne part, le champ est montré', async (_cas, titre, nom, notes, quantite, message, fautif) => {
    await ouvrir()
    await nouvelle()
    ecrire(/^Titre de la demande/, titre)
    ecrire(/^Nom du produit/, nom)
    ecrire('Notes (optionnel)', notes)
    ecrire('Quantité', quantite)
    await envoyer()
    expect(alerteDeLaFenetre()).toBe(message)
    expect(champ(fautif)).toHaveAttribute('aria-invalid', 'true')
    expect(champ(fautif)).toHaveFocus()
    expect(route.de('POST')).toHaveLength(0)
    ecrire(fautif, '5')
    expect(alerteDeLaFenetre()).toBeUndefined()
  })

  it('« Ajouter » contrôle le produit : nom, quantité, quantité mal tapée', async () => {
    await ouvrir()
    await nouvelle()
    await appuyer('Ajouter')
    expect(alerteDeLaFenetre()).toBe('Indiquez le nom du produit.')
    ecrire(/^Nom du produit/, 'Tuile')
    Object.defineProperty(champ('Quantité'), 'validity', { value: { badInput: true } })
    await appuyer('Ajouter')
    expect(alerteDeLaFenetre()).toBe('Vérifiez la quantité.')
    expect(champ('Quantité')).toHaveFocus()
    expect(ajoutes()).toHaveLength(0)
  })

  it('Entrée dans un champ du produit l\'ajoute, sans envoyer la demande', async () => {
    await ouvrir()
    await nouvelle()
    remplir()
    await act(async () => { fireEvent.keyDown(champ('Notes (optionnel)'), { key: 'Enter' }) })
    expect(ajoutes()).toHaveLength(1)
    expect(champ(/^Nom du produit/)).toHaveValue('')
    expect(route.de('POST')).toHaveLength(0)
  })

  it('reprendre un produit ajouté garde celui qui se tapait ; en retirer un n\'emporte pas les autres', async () => {
    await ouvrir()
    await nouvelle()
    for (const nom of ['Tuile', 'Clou', 'Latte']) { ecrire(/^Nom du produit/, nom); await appuyer('Ajouter') }
    ecrire(/^Nom du produit/, 'Vis')
    await appuyer('Modifier Clou')
    expect(champ(/^Nom du produit/)).toHaveValue('Clou')
    ecrire(/^Nom du produit/, 'Clou long')
    await appuyer('Retirer Tuile')
    expect(champ(/^Nom du produit/)).toHaveValue('Clou long')
    expect(champ(/^Nom du produit/)).toHaveFocus()
    await appuyer('Terminé')
    expect(champ(/^Nom du produit/)).toHaveValue('Vis')
    await appuyer('Retirer Latte')
    expect([...ajoutes().map(([nom]) => nom), champ(/^Nom du produit/).value]).toEqual(['Clou long', 'Vis'])
  })

  it('d\'un produit à l\'autre, les champs sont neufs : une quantité illisible ne reste pas affichée chez le suivant', async () => {
    await ouvrir()
    await nouvelle()
    remplir()
    await appuyer('Ajouter')
    const avant = champ('Quantité')
    await appuyer('Modifier Tuile')
    expect(champ('Quantité')).not.toBe(avant)
  })

  it('un produit ajouté puis vidé de son nom ne disparaît pas de l\'envoi sans le dire', async () => {
    await ouvrir()
    await nouvelle()
    remplir()
    await appuyer('Ajouter')
    ecrire(/^Nom du produit/, 'Clou')
    await appuyer('Modifier Tuile')
    ecrire(/^Nom du produit/, '')
    await envoyer()
    expect(alerteDeLaFenetre()).toBe('Indiquez le nom du produit.')
    expect(route.de('POST')).toHaveLength(0)
  })

  it('le produit en faute n\'est plus celui des champs : il y revient, sans rien perdre des autres', async () => {
    await ouvrir()
    await nouvelle()
    remplir()
    await appuyer('Ajouter')
    ecrire(/^Nom du produit/, 'Clou')
    await appuyer('Ajouter')
    await appuyer('Modifier Tuile')
    ecrire('Quantité', '0')
    await appuyer('Modifier Clou')
    await envoyer()
    expect(champ(/^Nom du produit/)).toHaveValue('Tuile')
    expect(alerteDeLaFenetre()).toBe('Indiquez une quantité supérieure à zéro.')
    expect(champ('Quantité')).toHaveFocus()
    ecrire('Quantité', '3')
    await envoyer()
    expect(route.de('POST')[0].corps).toMatchObject({ items: [{ product_name: 'Tuile', quantity: 3 }, { product_name: 'Clou', quantity: 1 }] })
  })

  it('au-delà de cent produits, le dit avant d\'envoyer', async () => {
    await ouvrir()
    await nouvelle()
    ecrire(/^Titre de la demande/, 'Toiture')
    const dansLaFenetre = (selecteur: string) => fenetre()!.querySelector(selecteur)!
    for (let i = 0; i < 101; i++) {
      fireEvent.change(dansLaFenetre('.cf-add input'), { target: { value: `P${i}` } })
      fireEvent.click(dansLaFenetre('.cf-add .btn'))
    }
    await envoyer()
    expect(alerteDeLaFenetre()).toMatch(/100 produits au plus/)
    expect(route.de('POST')).toHaveLength(0)
    await act(async () => { fireEvent.click(document.querySelector('.cf-it button[aria-label="Retirer P0"]')!) })
    await envoyer()
    expect(route.de('POST')).toHaveLength(1)
  })

  it('fermée puis rouverte, la fenêtre garde la saisie', async () => {
    await ouvrir()
    await nouvelle()
    remplir()
    await appuyer('Annuler')
    expect(fenetre()).toBeNull()
    await nouvelle()
    expect([champ(/^Titre de la demande/).value, champ(/^Nom du produit/).value]).toEqual(['Toiture', 'Tuile'])
  })

  it.each([
    ['aucun fournisseur', { fournisseurs: 0, envois: 0 }, 'alerte', /^Demande enregistrée\. Aucun fournisseur.*rien n'a été envoyé\.$/],
    ['aucun e-mail', { fournisseurs: 3, envois: 0 }, 'alerte', /^Demande enregistrée, mais aucun e-mail n'est parti\.$/],
    ['une partie', { fournisseurs: 3, envois: 1 }, 'alerte', /^Demande envoyée à 1 fournisseur sur 3 : les autres e-mails ne sont pas partis\.$/],
    ['tous', { fournisseurs: 3, envois: 3 }, 'succes', /^Demande envoyée à 3 fournisseurs · lien valable 7 jours$/],
  ] as const)('enregistrée, %s : l\'écran dit ce qui est parti, puis ouvre la demande', async (_cas, envoi, ton, attendu) => {
    await ouvrir()
    await nouvelle()
    remplir()
    route.repondre = (methode) => ({ corps: methode === 'POST' ? { rfq: { id: 'demande-6' }, ...envoi } : { rfqs: [GARDEE] } })
    await envoyer()
    expect(etat[ton].mock.calls[0][0]).toMatch(attendu)
    expect(etat.succes.mock.calls.length + etat.alerte.mock.calls.length).toBe(1)
    expect(methodes()).toBe('GET POST GET')
    expect(fenetre()).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Demande 6')
    await appuyer('Retour')
    await nouvelle()
    expect(champ(/^Titre de la demande/)).toHaveValue('')
  })

  it.each([
    [429, { error: 'Limite de 20 demandes par 24 heures atteinte. Réessayez demain.' }, /24 heures : rien n'est parti\. Réessayez demain/, false],
    [429, { error: 'Too many requests.' }, /^Trop de demandes en peu de temps/, false], [403, {}, /n'a pas le droit.*rien n'a été enregistré ni envoyé/, false], [400, {}, /^Le serveur a refusé ces informations/, false],
    [500, {}, /a pu être enregistrée\. Vérifiez la liste/, true], [503, { code: 'perimetre_illisible' }, /n'a pas pu être vérifié/, false],
  ])('refus %s : la fenêtre et la saisie restent, avec la raison', async (statut, corps, attendu, relue) => {
    await ouvrir()
    await nouvelle()
    remplir()
    route.repondre = (methode) => (methode === 'POST' ? { statut, corps } : { corps: { rfqs: [] } })
    await envoyer()
    expect(alerteDeLaFenetre()).toMatch(attendu)
    expect(champ(/^Titre de la demande/)).toHaveValue('Toiture')
    expect(methodes()).toBe(relue ? 'GET POST GET' : 'GET POST')
    expect(etat.succes).not.toHaveBeenCalled()
  })

  it('session perdue : dite, rien ne part', async () => {
    await ouvrir()
    await nouvelle()
    remplir()
    etat.jeton = null
    await envoyer()
    expect(alerteDeLaFenetre()).toBe('Session expirée. Reconnectez-vous.')
    expect(route.de('POST')).toHaveLength(0)
  })

  it('pendant l\'envoi, la fenêtre ne se ferme pas et un second envoi ne part pas', async () => {
    await ouvrir()
    await nouvelle()
    remplir()
    const finir = retenir('POST', { rfq: { id: 'demande-6' }, fournisseurs: 1, envois: 1 }, [GARDEE])
    await envoyer()
    expect(bouton('Annuler')).toBeDisabled()
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }) })
    await act(async () => { fireEvent.submit(document.querySelector('form')!) })
    expect(fenetre()).not.toBeNull()
    await finir()
    expect(route.de('POST')).toHaveLength(1)
  })

  it('ce qui se tape pendant l\'envoi n\'entre pas dans la fenêtre : la réponse l\'effacerait', async () => {
    await ouvrir()
    await nouvelle()
    remplir()
    await appuyer('Ajouter')
    ecrire(/^Nom du produit/, 'Clou')
    let refuser = () => {}
    route.repondre = () => new Promise((fini) => { refuser = () => fini({ statut: 400, corps: {} }) })
    await envoyer()
    ecrire(/^Titre de la demande/, 'Autre')
    ecrire(/^Message/, 'Autre')
    ecrire(/^Nom du produit/, 'Autre')
    await appuyer('Ajouter')
    await appuyer('Retirer Tuile')
    const contenu = () => [champ(/^Titre de la demande/).value, champ(/^Message/).value, champ(/^Nom du produit/).value, ajoutes().length]
    expect(contenu()).toEqual(['Toiture', '', 'Clou', 1])
    await act(async () => { refuser() })
    ecrire(/^Nom du produit/, 'Vis')
    expect(contenu()).toEqual(['Toiture', '', 'Vis', 1])
  })

  it('demande suivante commencée pendant la relecture : sa fenêtre reste, et un envoi trop tôt se dit', async () => {
    await ouvrir()
    await nouvelle()
    remplir()
    let relue = () => {}
    route.repondre = (methode) => (methode === 'POST' ? { corps: { rfq: { id: 'demande-6' }, fournisseurs: 1, envois: 1 } } : new Promise((fini) => { relue = () => fini({ corps: { rfqs: [GARDEE] } }) }))
    await envoyer()
    await nouvelle()
    remplir()
    await envoyer()
    expect(alerteDeLaFenetre()).toMatch(/celle-ci n'est pas partie/)
    await act(async () => { relue() })
    expect(champ(/^Titre de la demande/)).toHaveValue('Toiture')
    expect(route.de('POST')).toHaveLength(1)
    await appuyer('Annuler')
    expect(lignesDuTableau()).toHaveLength(1)
  })

  it('écran quitté pendant l\'envoi : un refus se dit quand même', async () => {
    const { unmount } = await ouvrir()
    await nouvelle()
    remplir()
    let refuser = () => {}
    route.repondre = () => new Promise((fini) => { refuser = () => fini({ statut: 403, corps: {} }) })
    await envoyer()
    unmount()
    await act(async () => { refuser() })
    expect(etat.erreur).toHaveBeenCalledWith(expect.stringMatching(/rien n'a été enregistré ni envoyé/))
  })

  it.each([
    ['fr', 'Chaque fournisseur inscrit reçoit un e-mail avec un lien pour répondre sans créer de compte, valable 7 jours.'],
    ['pt', 'Cada fornecedor inscrito recebe um e-mail com um link para responder sem criar conta, válido 7 dias.'],
  ])('la fenêtre dit qui reçoit la demande, sans donner de nombre (%s)', async (locale, phrase) => {
    etat.locale = locale
    await ouvrir()
    await nouvelle()
    expect(within(fenetre()!).getByText(phrase)).toBeInTheDocument()
  })
})

describe('droits et langues', () => {
  it('lecture seule : tout se lit, rien ne s\'écrit', async () => {
    servir(COMPAREE)
    const { container } = await ouvrir({ droits: ferme({ modules: ['rfq_btp'] }) })
    expect(container).toHaveTextContent('Lecture seule')
    expect(indicateurs(container)[0]).toBe('Demandes envoyées 1 0 sans réponse')
    expect(bouton('Nouvelle demande de prix')).toBeNull()
    await detail('Isolation de façade')
    expect(container).toHaveTextContent('Lecture seule')
    expect(bouton(/Accepter|Refuser/)).toBeNull()
  })

  it('société portugaise lue en français : ses unités et ses catégories, en français', async () => {
    await ouvrir({ artisan: fiche('pt') })
    await nouvelle()
    const unites = [...(champ('Unité') as unknown as HTMLSelectElement).options]
    expect([unites[0].value, unites[0].text]).toEqual(['unidade', 'unité'])
    remplir()
    await envoyer()
    expect(route.de('POST')[0].corps).toMatchObject({ country: 'PT', items: [{ unit: 'unidade' }] })
  })

  it('en portugais, aucun mot français', async () => {
    etat.locale = 'pt'
    servir(...[COMPAREE, EN_ATTENTE, GARDEE, CLOSE].map((demande) => ({ ...demande, title: `Pedido ${String(demande.id)}`, message: null, rfq_items: [unProduit(1, { product_name: 'Telha', unit: 'unidade' })] })))
    await ouvrir()
    const dites = paroles(document.body)
    for (const id of ['demande-8', 'demande-7', 'demande-6']) {
      await detail(`Pedido ${id}`)
      dites.push(...paroles(document.body))
      await appuyer('Voltar')
    }
    await nouvelle()
    await envoyer()
    dites.push(...paroles(document.body))
    expect(dites.filter((texte) => /\b(demande|devis|fournisseur|offre|prix|voir|retour|jours|aucune?|envoyée?|délai|produit|titre)s?\b/i.test(texte) && !/^Pedido demande/.test(texte) && !texte.includes('demande-'))).toEqual([])
    expect(alerteDeLaFenetre()).toBe('Indique o título do pedido.')
  })
})
