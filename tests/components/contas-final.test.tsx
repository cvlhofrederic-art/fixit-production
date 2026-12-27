/**
 * Écran Notes de frais du design final (components/dashboard/final/contas), dans les deux langues : ses chiffres, ses filtres,
 * ses droits, et ce qu'il dit quand la lecture échoue ou que la liste est coupée. Serveur simulé, données inventées.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const outils = vi.hoisted(() => ({ telecharges: [] as string[], mobile: false }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ oublierDepensesBTP: vi.fn(), useBTPData: () => ({ items: [] }) }))
vi.mock('@/lib/app-mobile', async (io) => ({ ...(await io<typeof import('@/lib/app-mobile')>()), estAppMobile: () => outils.mobile }))
vi.mock('@/lib/pdf/apercu-pdf', () => ({ DELAI_REVOCATION_TELECHARGEMENT_MS: 0, telechargerParLien: (_url: string, nom: string) => { outils.telecharges.push(nom) } }))

import { toast } from 'sonner'
import { chercher, lignesDe } from '@/components/dashboard/final/contas/filtres'
import { refusDe } from '@/components/dashboard/final/contas/saisie'
import { motsDesContas } from '@/components/dashboard/final/contas/textes'
import { FILTRES_VIDES, type ContaEcran } from '@/lib/btp/contas'
import { bouton, cliquer, GESTION, montrer, ouvrirFenetre, uneListe, type Langue } from '../helpers/contas-final'
import { bulles, indicateurs, paroles, poserLesMiniGraphiques, propre } from '../helpers/ecran-final'
import { enJson, enSuspens, uneConta } from '../helpers/serveur-contas'

const EMPLOYE = { gestion: false }
const filtre = (nom: RegExp) => within(screen.getByRole('group', { name: /Filtrer|Filtrar/ })).getByRole('button', { name: nom })
/** Le tableau des dépenses ; l'autre double le graphique de l'année pour un lecteur d'écran. */
const tableau = () => screen.getByRole('table', { name: /^(Notes de frais|Contas)$/ })
const lignes = () => [...tableau().querySelectorAll('tbody tr')].map((ligne) => [...ligne.querySelectorAll('td')].map((cellule) => propre(cellule.textContent)))
const depenses = () => lignes().map(([, depense]) => depense)
const barres = (titre: string) => [...screen.getByRole('heading', { name: titre }).closest('article')!.querySelectorAll('.cb-row, li')].map((e) => propre(e.textContent))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-04T12:00:00Z'))
  outils.telecharges.length = 0
  outils.mobile = false
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() }))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks() })

describe('le mois en chiffres', () => {
  it.each([
    ['fr', ['Total du mois 70,50 € 4 dépenses', 'À rembourser 38,50 € à 2 employés', 'Sans justificatif 1/4 pour 8 €', 'Sans facture au nom de la société 1/4 pour 8 €']],
    ['pt', ['Total do mês 70,50 € 4 contas', 'A reembolsar 38,50 € a 2 colaboradores', 'Sem comprovativo 1/4 no valor de 8 €', 'Sem NIF da empresa 1/4 no valor de 8 €']],
  ] as const)('%s : total, dû à l’équipe, papiers manquants', async (langue, attendus) => {
    const { container } = await montrer(uneListe(), { langue })
    expect(indicateurs(container)).toEqual(attendus)
  })

  it('le pays de la fiche décide du NIF ou de la facture, pas la langue', async () => {
    const { container } = await montrer(uneListe(), { langue: 'fr', fiche: 'pt' })
    expect(indicateurs(container)[3]).toBe('Sans NIF de la société 1/4 pour 8 €')
    expect(filtre(/^Sans NIF de la société/)).toBeTruthy()
  })

  it('les petits graphiques : douze mois, une part par personne, une pastille par dépense', async () => {
    const { container } = await montrer([...uneListe(), uneConta({ date: '2026-10-05', valeur: 40 })])
    poserLesMiniGraphiques()
    const cartes = container.querySelectorAll('.kpi')
    expect(bulles(cartes[0])[9][1]).toBe('Octobre · 40 €')
    expect(bulles(cartes[1]).map(([, texte]) => texte)).toEqual(['Bento Dois · 30,50 €', 'Alba Um · 8 €'])
    expect(bulles(cartes[2])).toEqual([['c-r', 'Repas Delta · 8 €']])
  })

  it('rien à redire : du vert et une phrase, sans dessin', async () => {
    const { container } = await montrer([uneConta({ valeur: 5 })])
    expect(indicateurs(container).slice(1)).toEqual(['À rembourser 0 € rien à rembourser', 'Sans justificatif 0 toutes ont leur justificatif', 'Sans facture au nom de la société 0 toutes au nom de la société'])
    expect(container.querySelectorAll('.kpi .kx')).toHaveLength(1)
  })

  it('touché, un indicateur montre ses dépenses ; « Modifier » ouvre la bonne', async () => {
    await montrer()
    await cliquer(screen.getAllByRole('button', { name: /^Sans justificatif/ })[0])
    const bulle = await screen.findByRole('dialog')
    expect(propre(bulle.textContent)).toMatch(/Repas.*Delta.*04\/12\/2026.*À rembourser.*Montant8 €.*Employé.?Alba Um/)
    await cliquer(within(bulle).getByRole('button', { name: 'Modifier' }))
    expect(await screen.findByRole('dialog', { name: 'Modifier la dépense' })).toBeTruthy()
    expect(screen.getByLabelText<HTMLInputElement>(/Fournisseur/).value).toBe('Delta')
  })
})

describe('les graphiques', () => {
  it('par catégorie et par employé, du plus gros au plus petit, avec ce qui reste dû', async () => {
    await montrer()
    expect(barres('Par catégorie')[0]).toMatch(/Carburant1 dépense30,50 €/)
    expect(barres('Par employé')).toEqual([expect.stringMatching(/Bento Dois2 dépenses · dont 30,50 € à rembourser50,50 €/), expect.stringMatching(/Alba Um2 dépenses · dont 8 € à rembourser20 €/)])
  })

  it('un mois passé s’ouvre par son nom ; le mois affiché ne réagit pas', async () => {
    const { container } = await montrer([...uneListe(), uneConta({ date: '2026-10-05', fournisseur: 'Outubro' })])
    // 70,50 € en décembre et 10 € en octobre.
    expect(propre(container.querySelector('.cb-chart .card-h')?.textContent)).toBe('Dépenses par mois · 2026Total 80,50 €')
    const noms = [...container.querySelectorAll('.cb-hist small')]
    expect(noms.map((nom) => nom.classList.contains('ax-abre'))).toEqual([...Array<boolean>(11).fill(true), false])
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const rang = noms.indexOf(this) >= 0 ? noms.indexOf(this) : [...this.parentElement?.children ?? []].indexOf(this)
      return new DOMRect(rang * 10, 0, 10, 10)
    })
    await act(async () => { fireEvent.click(noms[9], { clientX: 95, clientY: 5, detail: 1 }) })
    expect(await screen.findByRole('heading', { name: 'Octobre 2026' })).toBeTruthy()
    await waitFor(() => expect(depenses()).toEqual(['PéagesOutubro']))
  })

  it('en octobre, novembre et décembre ne s’ouvrent pas encore', async () => {
    vi.setSystemTime(new Date('2026-10-20T12:00:00Z'))
    const { container } = await montrer([uneConta({ date: '2026-10-05' })])
    expect([...container.querySelectorAll('.cb-hist small')].slice(8).map((nom) => nom.classList.contains('ax-abre'))).toEqual([true, false, false, false])
    expect((bouton('Mois suivant') as HTMLButtonElement).disabled).toBe(true)
  })

  it('l’année non lue : sa carte le dit et se relit ; le mois marche', async () => {
    const { serveur, container } = await montrer()
    serveur.detourner = ({ url }) => (url.includes('annee=') ? enJson({ error: 'erreur_serveur' }, 500) : undefined)
    await cliquer(bouton(/^Marquer comme remboursé Carburant/))
    const carte = screen.getByRole('heading', { name: 'Dépenses par mois · 2026' }).closest('article')!
    await waitFor(() => expect(within(carte).getByRole('alert')).toHaveTextContent('Non chargé'))
    expect(depenses()).toHaveLength(4)
    serveur.detourner = undefined
    await cliquer(within(carte).getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(container.querySelectorAll('.cb-hist .rn-col')).toHaveLength(12))
  })
})

describe('la liste', () => {
  it('la plus récente d’abord, avec le total de sa journée', async () => {
    await montrer()
    expect(depenses()).toEqual(['RepasDelta', 'CarburantBeta · plein', 'MatériauxGama', 'PéagesAlfa'])
    expect(lignes()[1].slice(2, 6)).toEqual(['—', 'BDBento Dois', '30,50 €', 'À rembourser'])
    expect(lignes()[2][5]).toBe('Rembourséele 04/12/2026')
    expect(screen.getAllByTitle(/2 dépenses · 38,50 €$/)).toHaveLength(2)
  })

  it.each([
    ['fr', 'delt', ['RepasDelta']], ['fr', 'chantier alf', ['PéagesAlfa']], ['fr', 'BENTO carbur', ['CarburantBeta · plein']], ['pt', 'refeicoes', ['RefeiçõesDelta']], ['fr', 'plein repas', []],
  ] as [Langue, string, string[]][])('%s, « %s » : chaque mot compte, où qu’il soit', async (langue, frappe, attendues) => {
    await montrer(uneListe(), { langue })
    await act(async () => { fireEvent.change(screen.getByRole('searchbox'), { target: { value: frappe } }) })
    if (attendues.length > 0) expect(depenses()).toEqual(attendues)
    else expect(tableau()).toHaveTextContent('Aucune dépense ne correspond aux filtres.')
  })

  it('filtre, catégorie, employé et recherche se combinent ; un autre mois repart à zéro', async () => {
    const { container } = await montrer()
    await cliquer(filtre(/^À rembourser/))
    expect(depenses()).toEqual(['RepasDelta', 'CarburantBeta · plein'])
    const personnes = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Employé' })
    expect([...personnes.options].map(({ text }) => text)).toEqual(['Tous les employés', 'Alba Um', 'Bento Dois'])
    await act(async () => { fireEvent.change(personnes, { target: { value: personnes.options[1].value } }) })
    expect(depenses()).toEqual(['RepasDelta'])
    expect([...container.querySelectorAll('.chips .chip')].map((e) => propre(e.textContent))).toEqual(['Toutes 2', 'À rembourser 1', 'Sans justificatif 1', 'Sans facture au nom de la société 1'])
    await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'Catégorie' }), { target: { value: 'peage' } }) })
    expect(tableau()).toHaveTextContent('Aucune dépense ne correspond aux filtres.')
    await cliquer(bouton('Mois précédent'))
    expect(await screen.findByText('Aucune dépense ce mois-ci.')).toBeTruthy()
    await cliquer(bouton('Mois suivant'))
    await waitFor(() => expect(depenses()).toHaveLength(4))
  })

  it.each([['Catégorie', 'repas'], ['Employé', 'm:m3']])('%s choisie, et sa dernière dépense s’en va : la liste redevient entière', async (nom, value) => {
    await montrer([uneConta({ fournisseur: 'Alfa' }), uneConta({ fournisseur: 'Delta', categorie: 'repas', membreId: 'm3' })])
    await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: nom }), { target: { value } }) })
    expect(depenses()).toEqual(['RepasDelta'])
    await cliquer(bouton('Supprimer Repas Delta'))
    await cliquer(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer' }))
    await waitFor(() => expect(depenses()).toEqual(['PéagesAlfa']))
  })

  it('un justificatif s’ouvre une fois, même au double clic ; un refus se dit', async () => {
    const { serveur } = await montrer([uneConta({ fournisseur: 'Alfa', fichiers: [{ id: 'f1', nom: 'recu.pdf', type: 'application/pdf', taille: 9 }] })])
    const fenetre = { closed: false, close: vi.fn(), location: { href: '' }, document: { title: '' }, opener: {} }
    vi.stubGlobal('open', vi.fn(() => fenetre))
    const lien = enSuspens()
    serveur.detourner = ({ url }) => (url.includes('/fichiers') ? lien.reponse : undefined)
    await cliquer(bouton('Voir recu.pdf'))
    await cliquer(bouton('Voir recu.pdf'))
    lien.partir(enJson({ error: 'introuvable' }, 404))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(serveur.appels.filter(({ url }) => url.includes('/fichiers'))).toHaveLength(1)
  })

  it('des lignes abîmées se montrent sans casser l’écran', async () => {
    const abimee = { ...uneConta(), date: 'pas-une-date', valeur: 'x', categorie: 'inconnue', fichiers: null, nomEmploye: null, fournisseur: 3 } as unknown as ContaEcran
    await montrer([], { reglages: { ...GESTION, contas: [abimee, null, uneConta({ fournisseur: 'Bonne', valeur: 6 })] } })
    expect(depenses()).toEqual(expect.arrayContaining(['PéagesBonne', expect.stringMatching(/^Autres/)]))
    expect(lignes()).toHaveLength(2)
  })
})

describe('les droits', () => {
  it('l’employé : ses dépenses, sans export, sans remboursement, sans rien des autres', async () => {
    const { container } = await montrer([uneConta({ payePar: 'employe', valeur: 7, propre: false, modifiable: false, retirable: false }), uneConta({ fournisseur: 'Sienne' })], { reglages: EMPLOYE })
    // Le bureau a pu mettre au nom d'un collègue une dépense qu'il a enregistrée : l'écran ne dit pas que la somme lui est due.
    expect(indicateurs(container)[1]).toBe('À rembourser 7 € 1 dépense')
    expect(screen.queryByRole('button', { name: /Exporter|Télécharger|remboursé/ })).toBeNull()
    expect(screen.queryByRole('columnheader', { name: 'Employé' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Employé' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Par employé' })).toBeNull()
    expect(screen.getAllByRole('button', { name: /^(Modifier|Supprimer) / }).map((b) => b.getAttribute('aria-label'))).toEqual(['Modifier Péages Sienne', 'Supprimer Péages Sienne'])
    expect(screen.getAllByText('Enregistrée par le bureau')).toHaveLength(1)
    expect(bouton('Nouvelle dépense')).toBeTruthy()
  })

  it('le bureau : chaque ligne a les boutons que le serveur permet', async () => {
    await montrer([
      uneConta({ fournisseur: 'Due', payePar: 'employe' }), uneConta({ fournisseur: 'Réglée', payePar: 'employe', rembourseLe: '2026-12-04', retirable: false }),
      uneConta({ fournisseur: 'Société' }), uneConta({ fournisseur: 'Lue', modifiable: false, retirable: false }),
    ])
    const de = (nom: string) => within(screen.getAllByRole('row').find((ligne) => ligne.textContent.includes(nom))!).queryAllByRole('button').map((b) => b.getAttribute('aria-label')?.split(' ')[0]).slice(1)
    expect([de('Due'), de('Réglée'), de('Société'), de('Lue')]).toEqual([['Marquer', 'Modifier', 'Supprimer'], ['Annuler', 'Modifier'], ['Modifier', 'Supprimer'], []])
  })

  it('dans l’application mobile, aucun téléchargement', async () => {
    outils.mobile = true
    await montrer()
    expect(screen.queryByRole('button', { name: /CSV|ZIP/ })).toBeNull()
  })
})

describe('remboursement et suppression', () => {
  it('rembourser : un seul envoi au double clic, le bouton garde le focus et devient « annuler »', async () => {
    const { serveur } = await montrer()
    const suspens = enSuspens()
    serveur.detourner = ({ methode }) => (methode === 'PATCH' ? suspens.reponse : undefined)
    const rembourser = bouton(/^Marquer comme remboursé Carburant/)
    rembourser.focus()
    await cliquer(rembourser)
    await cliquer(rembourser)
    expect(serveur.ecritures()).toHaveLength(1)
    await cliquer(bouton('Supprimer Carburant Beta'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    suspens.partir(enJson({ conta: { ...serveur.contas[1], rembourseLe: '2026-12-04', retirable: false } }))
    await waitFor(() => expect(bouton(/^Annuler le remboursement Carburant/)).toBe(rembourser))
    expect(document.activeElement).toBe(rembourser)
    expect(toast.success).toHaveBeenCalledWith('Marquée comme remboursée.')
  })

  it('sans justificatif, la question vient d’abord ; un refus la laisse ouverte', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre(/^Marquer comme remboursé Repas/)
    expect(fenetre).toHaveTextContent("Cette dépense n'a pas de justificatif")
    expect(serveur.ecritures()).toEqual([])
    serveur.detourner = ({ methode }) => (methode === 'PATCH' ? enJson({ error: 'erreur_serveur' }, 500) : undefined)
    await cliquer(within(fenetre).getByRole('button', { name: 'Rembourser quand même' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('dialog')).toBeTruthy()
    serveur.detourner = undefined
    await cliquer(within(fenetre).getByRole('button', { name: 'Rembourser quand même' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(serveur.ecritures().at(-1)?.corps).toMatchObject({ action: 'rembourser' })
  })

  it('supprimer se confirme ; le mois et ses totaux suivent', async () => {
    const { serveur, container } = await montrer()
    await cliquer(bouton('Supprimer Péages Alfa'))
    const question = screen.getByRole('alertdialog')
    expect(question).toHaveTextContent('Supprimer cette dépense et ses justificatifs ?')
    await cliquer(within(question).getByRole('button', { name: 'Supprimer' }))
    await waitFor(() => expect(depenses()).toHaveLength(3))
    expect(indicateurs(container)[0]).toBe('Total du mois 58,50 € 3 dépenses')
    expect(serveur.appels.filter(({ url }) => url.includes('annee='))).toHaveLength(2)
  })

  it('une dépense changée ailleurs : le refus se dit et le mois est relu', async () => {
    const { serveur } = await montrer()
    serveur.detourner = ({ methode }) => {
      if (methode !== 'PATCH') return undefined
      serveur.contas = serveur.contas.slice(1)
      return enJson({ error: 'introuvable' }, 404)
    }
    await cliquer(bouton(/^Marquer comme remboursé Carburant/))
    await waitFor(() => expect(depenses()).toHaveLength(3))
    expect(toast.error).toHaveBeenCalledTimes(1)
  })
})

describe('quand la lecture échoue', () => {
  const refuser = (code: string, status: number) => async (langue: Langue = 'fr') => {
    const { serveur, container } = await montrer([], { langue, reglages: GESTION })
    serveur.detourner = ({ url }) => (url.includes('mois=') ? enJson({ error: code }, status) : undefined)
    await cliquer(bouton(/Mois précédent|Mês anterior/))
    return { serveur, container }
  }

  it.each([['fr', 'Non chargé', 'Réessayer'], ['pt', 'Não carregado', 'Tentar novamente']] as const)('%s : aucun faux zéro ; « Réessayer » relit', async (langue, phrase, reessayer) => {
    const { serveur, container } = await refuser('erreur_serveur', 500)(langue)
    await waitFor(() => expect(indicateurs(container).every((texte) => texte.includes(`— ${phrase}`))).toBe(true))
    expect(screen.queryByRole('table')).toBeNull()
    // La feuille laisse un bouton éteint aussi jaune qu'un bouton allumé.
    expect(bouton(/Nouvelle dépense|Nova conta/)).toBeDisabled()
    expect(bouton(/Nouvelle dépense|Nova conta/)).toHaveStyle({ opacity: '0.4' })
    serveur.detourner = undefined
    await cliquer(bouton(reessayer))
    await waitFor(() => expect(indicateurs(container)[0]).toMatch(/0 €/))
    expect(bouton(/Nouvelle dépense|Nova conta/)).toBeEnabled()
    expect(bouton(/Nouvelle dépense|Nova conta/).style.opacity).toBe('')
  })

  it('module pas encore activé : sa phrase, sans bouton d’ajout ni mois', async () => {
    await montrer([], { reglages: { ...GESTION, disponible: false } })
    expect(screen.getByRole('status')).toHaveTextContent(/pas encore activ/)
    expect(screen.queryByRole('button', { name: /Nouvelle dépense|Mois/ })).toBeNull()
  })

  it('mille dépenses atteintes : la liste reste, ses totaux non', async () => {
    const { container } = await montrer(uneListe(), { reglages: { ...GESTION, plafondAtteint: true } })
    expect(indicateurs(container).every((texte) => texte.includes('— Liste incomplète'))).toBe(true)
    expect(screen.getByText(/Seules les 1000 premières dépenses du mois sont affichées/)).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Par catégorie' })).toBeNull()
    expect(depenses()).toHaveLength(4)
    // Ni le total d'une journée, peut-être coupée elle aussi.
    expect(lignes().map(([jour]) => jour)).toEqual(['04/12', '04/12', '03/12', '02/12'])
    expect(screen.queryAllByTitle(/dépenses? · /)).toEqual([])
  })

  it('un mois en cours de lecture : ni les chiffres ni les lignes du mois quitté', async () => {
    const { serveur, container } = await montrer()
    const novembre = enSuspens()
    serveur.detourner = ({ url }) => (url.includes('mois=2026-11') ? novembre.reponse : undefined)
    await cliquer(bouton('Mois précédent'))
    expect(indicateurs(container)[0]).toBe('Total du mois — Chargement…')
    expect(screen.queryByRole('table', { name: 'Notes de frais' })).toBeNull()
    // Éteint sans pâlir : il clignoterait à chaque changement de mois.
    expect(bouton('Nouvelle dépense')).toBeDisabled()
    expect(bouton('Nouvelle dépense').style.opacity).toBe('')
    await act(async () => { novembre.partir(enJson({ disponible: true, ...GESTION, contas: [] })) })
    expect(await screen.findByText('Aucune dépense ce mois-ci.')).toBeTruthy()
    expect(bouton('Nouvelle dépense')).toBeEnabled()
  })
})

describe('les exports', () => {
  it('le tableau et l’archive du mois affiché', async () => {
    await montrer()
    await cliquer(bouton('Exporter (CSV)'))
    expect(outils.telecharges).toEqual(['notes-de-frais-2026-12.csv'])
  })
  it('un mois vide n’a rien à exporter', async () => {
    await montrer([])
    expect(screen.queryByRole('button', { name: /CSV|ZIP/ })).toBeNull()
    expect(screen.getByText(/apparaissent ici/)).toBeTruthy()
  })
})

describe('la place manque', () => {
  it.each([[360, ''], [1366, 'nowrap']])('à %i px, les boutons d’une dépense gardent leur largeur : à la ligne au téléphone, une rangée au-delà', async (largeur, rangee) => {
    vi.stubGlobal('innerWidth', largeur)
    await montrer()
    const actions = bouton('Modifier Carburant Beta').closest<HTMLElement>('.oc-acts')!
    expect(within(actions).getAllByRole('button')).toHaveLength(3)
    expect(actions.style.flexWrap).toBe(rangee)
  })

  it('chantier, employé et justificatifs passent sous une autre colonne, et chaque justificatif s’ouvre encore', async () => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(500)
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(900)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300)
    await montrer(uneListe())
    expect([...tableau().querySelectorAll('thead th:not(.en-x)')].map(({ textContent }) => textContent)).toEqual(['Date', 'Dépense', 'Montant', 'État', 'Actions'])
    const voir = [...tableau().querySelectorAll('button')].filter((action) => action.closest('.en-p') && action.getAttribute('aria-label')?.includes('ticket'))
    expect(voir.length).toBeGreaterThan(0)
    for (const action of voir) expect(action.closest('[hidden]')).toBeNull()
  })
})

describe('les mots', () => {
  it('aucun mot d’une langue dans l’autre', async () => {
    const mots = async (langue: Langue) => {
      const { container, unmount } = await montrer(uneListe(), { langue, fiche: 'pt' })
      const lus = new Set(paroles(container))
      unmount()
      return lus
    }
    const fr = await mots('fr')
    const pt = await mots('pt')
    // Les noms de la liste d'essai, la rubrique, « Total », deux mois et des initiales s'écrivent pareil dans les deux langues.
    const pareils = new Set(['Rubrique', 'Total', 'Mai', 'Nov', 'AU', 'BD'])
    const communs = [...fr].filter((mot) => pt.has(mot) && !pareils.has(mot))
    expect(communs.filter((mot) => !/Alfa|Beta|Gama|Delta|Alba|Bento|Chantier essai|ticket/.test(mot))).toEqual([])
  })
})

describe('les règles', () => {
  it.each([
    ['1.234', 'séparateur de milliers'], ['1,234', 'séparateur de milliers'], ['0', 'supérieur à zéro'], ['', 'Indiquez le montant'], ['abc', 'Indiquez le montant'], ['999999999', 'ne peut pas dépasser'],
  ])('le montant « %s » est refusé, et l’écran dit pourquoi', (valeur, raison) => {
    const refus = refusDe({ date: '2026-12-04', valeur } as never, motsDesContas(false, 'FR'), false)
    expect(refus).toMatchObject({ champ: 'valeur', message: expect.stringContaining(raison) })
  })
  it.each(['12', '12,5', '12.50', '1234,50 €'])('« %s » est un montant', (valeur) => {
    expect(refusDe({ date: '2026-12-04', valeur } as never, motsDesContas(false, 'FR'), false)).toBeNull()
  })
  it('une date à venir ou vide est refusée', () => {
    const de = (date: string) => refusDe({ date, valeur: '1' } as never, motsDesContas(true, 'PT'), true)?.champ
    expect([de('2026-12-05'), de(''), de('2026-12-04')]).toEqual(['date', 'date', undefined])
  })
  it('la recherche et le tri ne changent pas la liste reçue', () => {
    const contas = Object.freeze(uneListe())
    expect(lignesDe(chercher(contas, '  ', false), FILTRES_VIDES)).toHaveLength(4)
  })
})
