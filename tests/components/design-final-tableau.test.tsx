/**
 * Tableau adaptatif du design final : toutes les colonnes quand la place suffit, des colonnes rangées sous les autres quand
 * elle manque, une fiche par ligne au téléphone. jsdom ne met rien en page : la place et les largeurs sont simulées.
 */
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => mocks.locale }))

import { ABSENT, euros } from '@/components/dashboard/final/commun/formats'
import { TableauAdaptatif, type Colonne } from '@/components/dashboard/final/commun/TableauAdaptatif'
import { ZoneQuiDefile } from '@/components/dashboard/final/commun/ZoneQuiDefile'

interface Dossier {
  ref: string
  nom: string
  client: string
  debut: string
  montant: string
}

const dossiers = (nombre: number): Dossier[] => Array.from({ length: nombre }, (_, i) => ({
  ref: `D-${i + 1}`, nom: `Dossier ${i + 1}`, client: `Client ${i + 1}`, debut: '01/01/2030', montant: `${i + 1}00 €`,
}))

const COLONNES: Colonne<Dossier>[] = [
  { id: 'ref', titre: 'Réf.', telephone: ['reference'], cellule: (d) => d.ref },
  { id: 'nom', titre: 'Nom', telephone: ['titre'], cellule: (d, rangees) => <span className="c2"><b>{d.nom}</b>{rangees}</span> },
  { id: 'client', titre: 'Client', telephone: ['moitie', 4], etroit: { etape: 2, sous: 'nom' }, cellule: (d) => d.client },
  { id: 'debut', titre: 'Début', telephone: ['tiers', 5], etroit: { etape: 1, sous: 'nom', avant: 'début' }, cellule: (d) => d.debut },
  { id: 'montant', titre: 'Montant', classe: 'num', telephone: ['moitie', 6], etroit: { etape: 3, sous: 'ref', apres: 'HT' }, cellule: (d) => d.montant },
]

type Props = Partial<Parameters<typeof TableauAdaptatif<Dossier>>[0]>

const tableau = (props: Props = {}) => (
  <TableauAdaptatif libelle="Dossiers" colonnes={COLONNES} lignes={dossiers(2)} cleDe={(d) => d.ref} {...props} />
)

/** Zone de `place` pixels, où chaque colonne affichée en prend 100 ; la colonne principale en a `principale`. */
const simulerPlace = (place: number, principale = () => 300) => {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(place)
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function largeur(this: Element) {
    return this.querySelectorAll('thead th:not(.en-x)').length * 100
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(principale)
}

/** Remplace l'observateur de tailles, absent de jsdom, par un que le test déclenche. */
const simulerObservateur = () => {
  const observes = new Set<() => void>()
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly rappel: () => void) {}
    observe() { observes.add(this.rappel) }
    disconnect() { observes.delete(this.rappel) }
  })
  return () => act(() => {
    observes.forEach((rappel) => rappel())
    vi.advanceTimersByTime(100)
  })
}

const cellules = (ligne: number) => Array.from<HTMLTableCellElement>(screen.getAllByRole<HTMLTableRowElement>('row')[ligne].cells)
const cellule = (ligne: number, colonne: number) => cellules(ligne)[colonne]
/** Titres des colonnes encore à leur place. */
const titres = () => cellules(0).filter((titre) => !titre.classList.contains('en-x')).map((titre) => titre.textContent)
const fichesVisibles = () => screen.getAllByRole('row').slice(1).filter((ligne) => !ligne.classList.contains('tc-mais'))

beforeEach(() => { mocks.locale = 'fr' })

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document, 'fonts')
  Reflect.deleteProperty(Element.prototype, 'animate')
})

describe('tableau avec toute la place', () => {
  it('un titre de colonne s’explique au survol', () => {
    render(tableau({ colonnes: COLONNES.map((colonne) => (colonne.id === 'montant' ? { ...colonne, aide: 'Hors taxes' } : colonne)) }))
    expect(screen.getByRole('columnheader', { name: 'Montant' })).toHaveAttribute('title', 'Hors taxes')
    expect(screen.getByRole('columnheader', { name: 'Client' })).not.toHaveAttribute('title')
  })

  it('garde chaque colonne à sa place, même sans observateur de tailles ni mise en page', () => {
    render(tableau())
    expect(screen.getByRole('table', { name: 'Dossiers' })).toBeTruthy()
    expect(titres()).toEqual(['Réf.', 'Nom', 'Client', 'Début', 'Montant'])
    expect(cellule(1, 1).textContent).toBe('Dossier 1')
  })

  it('un pixel de trop n’est qu’un arrondi du navigateur : rien ne se range', () => {
    simulerPlace(499)
    render(tableau())
    expect(titres()).toHaveLength(5)
  })

  it('donne à chaque cellule sa place, son rang et son titre dans la fiche du téléphone', () => {
    render(tableau())
    expect(cellules(1).map((c) => [c.className, c.style.order, c.dataset.l])).toEqual([
      ['tc-r', '', undefined], ['tc-tt', '', undefined], ['tc-m', '4', 'Client'], ['tc-q', '5', 'Début'], ['num tc-m', '6', 'Montant'],
    ])
  })

  it('retire de la fiche du téléphone les actions d’une ligne qui n’en a pas', () => {
    const actions: Colonne<Dossier> = { id: 'actions', titre: 'Actions', telephone: ['actions'], cellule: (d) => (d.ref === 'D-1' ? ABSENT : <button type="button">Ouvrir</button>) }
    render(tableau({ colonnes: [...COLONNES, actions] }))
    expect([1, 2].map((ligne) => cellule(ligne, 5).className)).toEqual(['tc-a tc-x', 'tc-a'])
  })

  it('garde une colonne jamais montrée, que la feuille de style compte', () => {
    render(tableau({ colonnes: COLONNES.map((c) => (c.id === 'client' ? { ...c, cachee: true } : c)) }))
    expect([cellule(0, 2).hidden, cellule(1, 2).hidden, cellule(1, 3).hidden]).toEqual([true, true, false])
  })

  it('dit pourquoi la liste est vide', () => {
    render(tableau({ lignes: [], vide: 'Aucun dossier.' }))
    expect(screen.getByRole('cell', { name: 'Aucun dossier.' }).getAttribute('colspan')).toBe('5')
  })
})

describe('place qui manque', () => {
  it('range les colonnes une à une, dans l’ordre des étapes, et s’arrête dès que le tableau tient', () => {
    simulerPlace(400)
    const { unmount } = render(tableau())
    expect(titres()).toEqual(['Réf.', 'Nom', 'Client', 'Montant'])
    expect(cellule(1, 1).textContent).toBe('Dossier 1début01/01/2030')
    unmount()
    simulerPlace(300)
    render(tableau())
    expect(titres()).toEqual(['Réf.', 'Nom', 'Montant'])
    expect(cellule(1, 1).textContent).toBe('Dossier 1début01/01/2030Client 1')
  })

  it('continue tant que la colonne principale est trop serrée pour se lire', () => {
    simulerPlace(2000, () => (titres().length > 3 ? 180 : 210))
    render(tableau())
    expect(titres()).toEqual(['Réf.', 'Nom', 'Montant'])
  })

  it('met une valeur rangée à la fin de la cellule qui ne lui réserve pas de place, sans rien perdre', () => {
    simulerPlace(200)
    render(tableau())
    expect(titres()).toEqual(['Réf.', 'Nom'])
    expect(cellule(1, 0).textContent).toBe('D-1100 €HT')
  })

  it('applique l’étape 0 d’office, et masque une colonne qui n’a pas d’accueil', () => {
    simulerPlace(400)
    const colonnes = COLONNES.map((c) => (c.id === 'client' ? { ...c, etroit: { etape: 0 } } : c))
    render(tableau({ colonnes }))
    expect(titres()).toEqual(['Réf.', 'Nom', 'Début', 'Montant'])
    expect(screen.queryByText('Client 1')).toBeNull()
  })

  it('ne range ni valeur absente ni montant nul, mais garde un vrai zéro', () => {
    simulerPlace(200)
    const [dossier] = dossiers(1)
    const ranger = (valeur: string | number) => {
      const colonnes = COLONNES.map((c) => (c.id === 'client' ? { ...c, cellule: () => valeur } : c))
      const { unmount } = render(tableau({ colonnes, lignes: [{ ...dossier, nom: 'Abri', debut: ABSENT, montant: euros(0) }] }))
      const contenu = [cellule(1, 0).textContent, cellule(1, 1).textContent]
      unmount()
      return contenu
    }
    expect(ranger('')).toEqual(['D-1', 'Abri'])
    expect(ranger(0)).toEqual(['D-1', 'Abri0'])
  })

  it('juge une valeur sur ce qu’elle affiche : un montant nul en gras ou un composant sans donnée ne prend pas de place', () => {
    simulerPlace(200)
    const Sansdate = () => null
    const [dossier] = dossiers(1)
    const ranger = (client: ReactNode, debut: ReactNode) => {
      const colonnes = COLONNES.map((c) => ({ ...c, cellule: { client: () => client, debut: () => debut }[c.id] ?? c.cellule }))
      const { unmount } = render(tableau({ colonnes, lignes: [dossier] }))
      const montrees = Array.from(cellule(1, 1).querySelectorAll('.en-c:not([hidden])'), (rangement) =>
        Array.from(rangement.querySelectorAll('.en-p:not([hidden])'), (valeur) => valeur.textContent)).flat()
      const vide = cellule(1, 1).querySelector('.en-c:not([hidden])') === null
      unmount()
      return vide ? null : montrees
    }
    // Rien à montrer : la marge du rangement ne reste pas non plus.
    expect(ranger(<b>{euros(0)}</b>, <Sansdate />)).toBeNull()
    expect(ranger(<b>{euros(120)}</b>, <Sansdate />)).toEqual([euros(120)])
    expect(ranger(<b>{euros(0)}</b>, <b>01/01/2030</b>)).toEqual(['début01/01/2030'])
  })

  it('ne range pas une cellule grisée', () => {
    simulerPlace(300)
    const colonnes = COLONNES.map((c) => (c.id === 'client' ? { ...c, classeCellule: (d: Dossier) => (d.ref === 'D-1' ? 'z' : undefined), cellule: () => '0 h' } : c))
    render(tableau({ colonnes }))
    expect([1, 2].map((ligne) => cellule(ligne, 1).textContent)).toEqual(['Dossier 1début01/01/2030', 'Dossier 2début01/01/20300 h'])
  })

  it('sépare d’un point deux textes rangés ; une étiquette se détache déjà par sa couleur', () => {
    simulerPlace(300)
    const colonnes = COLONNES.map((c) => (c.id === 'client' ? { ...c, cellule: (d: Dossier) => <span className="bdg">{d.client}</span> } : c))
    render(tableau({ colonnes, lignes: dossiers(1) }))
    const [debut, client] = Array.from(cellule(1, 1).querySelectorAll('.en-p'))
    expect([debut.classList.contains('en-t'), client.classList.contains('en-t')]).toEqual([true, false])
  })

  it('le point suit le contenu quand il change, et une valeur vide entre deux textes ne l’efface pas', () => {
    simulerPlace(200)
    const ranger = (client: ReactNode, debut: ReactNode = '01/01/2030') => tableau({
      lignes: dossiers(1),
      colonnes: COLONNES.map((c) => ({ ...c, cellule: { client: () => client, debut: () => debut }[c.id] ?? c.cellule, ...(c.id === 'montant' && { etroit: { etape: 3, sous: 'nom' } }) })),
    })
    // La feuille écrit le point devant un texte dont le voisin de gauche en est un aussi.
    const points = () => Array.from(cellule(1, 1).querySelectorAll('.en-t + .en-t:not([hidden])'), (valeur) => valeur.textContent)
    const { rerender } = render(ranger('Client 1'))
    expect(points()).toEqual(['Client 1', '100 €'])
    rerender(ranger(<span className="bdg">Client 1</span>))
    expect(points()).toEqual([])
    rerender(ranger(<b>{euros(0)}</b>))
    expect(points()).toEqual(['100 €'])
    rerender(ranger(<b>{euros(0)}</b>, <span className="bdg">Début</span>))
    expect(points()).toEqual([])
  })

  it('aligne les colonnes rangées sur le texte d’une cellule qui commence par une photo', () => {
    simulerPlace(300)
    const avecPhoto = (photo: ReactNode) => {
      const colonnes = COLONNES.map((c) => (c.id === 'nom' ? { ...c, cellule: (d: Dossier) => <>{photo}{d.nom}</> } : c))
      const { unmount } = render(tableau({ colonnes, lignes: dossiers(1) }))
      const alignees = cellule(1, 1).querySelector('.en-c')?.classList.contains('en-av')
      unmount()
      return alignees
    }
    expect([avecPhoto(<span className="who" />), avecPhoto(null)]).toEqual([true, false])
  })

  it('réduit les boutons à leur icône en gardant leur nom dans la bulle', () => {
    simulerPlace(500)
    const actions: Colonne<Dossier> = {
      id: 'actions', titre: 'Actions', telephone: ['actions'], etroit: { etape: 1, forme: 'icones' },
      cellule: () => <><button type="button" className="btn">Modifier</button><button type="button" className="btn" title="Ouvrir le dossier">Ouvrir</button></>,
    }
    render(tableau({ colonnes: [...COLONNES.map((c) => ({ ...c, etroit: undefined })), actions], lignes: dossiers(1) }))
    expect(titres()).toHaveLength(6)
    expect(screen.getByRole('table').className).toContain('en-i')
    expect(screen.getAllByRole('button').map((bouton) => bouton.title)).toEqual(['Modifier', 'Ouvrir le dossier'])
  })

  it('la bulle d’un bouton suit son texte, et un bouton ajouté a la sienne', () => {
    simulerPlace(500)
    const avec = (boutons: ReactNode) => tableau({
      lignes: dossiers(1),
      colonnes: [...COLONNES.map((c) => ({ ...c, etroit: undefined })), { id: 'actions', titre: 'Actions', etroit: { etape: 1, forme: 'icones' }, cellule: () => <div>{boutons}</div> }],
    })
    const { rerender } = render(avec(<button type="button" className="btn">Marquer comme envoyé</button>))
    rerender(avec(<><button type="button" className="btn">Rouvrir</button><button type="button" className="btn">Écrire</button></>))
    expect(screen.getAllByRole('button').map((bouton) => bouton.title)).toEqual(['Rouvrir', 'Écrire'])
  })

  it.each([['deuxRangs', 'en-r'], ['resume', 'en-b']] as const)('change la présentation d’une colonne sans la ranger : %s', (forme, attendue) => {
    simulerPlace(400)
    render(tableau({ colonnes: COLONNES.map((c) => ({ ...c, etroit: c.id === 'montant' ? { etape: 1, forme } : undefined })) }))
    expect(titres()).toHaveLength(5)
    expect(screen.getByRole('table')).toHaveClass('en', attendue)
  })

  it.each([
    ['une colonne inconnue', 'clien', undefined],
    ['une colonne qui se range aussi', 'client', { etape: 2, sous: 'nom' }],
  ])('refuse à toute largeur une colonne rangée sous %s : sa valeur ne serait plus nulle part', (_, sous, etroitDuClient) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const colonnes = COLONNES.map((c) => ({ ...c, etroit: { debut: { etape: 1, sous }, client: etroitDuClient }[c.id] }))
    expect(() => render(tableau({ colonnes }))).toThrow('« debut » se range sous une colonne qui n\'existe pas, ou qui se range aussi')
  })

  it('laisse les totaux sous leur colonne quand d’autres sont rangées', () => {
    simulerPlace(300)
    const colonnes = COLONNES.map((c) => (c.id === 'montant' ? { ...c, etroit: undefined, total: '300 €' } : c))
    render(tableau({ colonnes, libelleTotal: 'Total' }))
    expect(titres()).toEqual(['Réf.', 'Nom', 'Montant'])
    expect(screen.getByRole('rowheader', { name: 'Total' }).getAttribute('colspan')).toBe('2')
    expect(screen.getByText('300 €').className).toBe('num')
  })

  it('un titre de total sans aucun total prend toute la ligne', () => {
    render(tableau({ libelleTotal: 'Aucun total' }))
    expect(screen.getByRole('rowheader', { name: 'Aucun total' }).getAttribute('colspan')).toBe('5')
  })

  it('reprend les mesures quand la place change, sans osciller pour une barre de défilement', () => {
    vi.useFakeTimers()
    const observer = simulerObservateur()
    simulerPlace(395)
    render(tableau())
    expect(titres()).toHaveLength(3)
    // La barre de défilement disparaît et rend 15 px, assez pour une colonne de plus : on ne repart pas pour si peu.
    simulerPlace(410)
    observer()
    expect(titres()).toHaveLength(3)
    // Elle revient, et la colonne principale est devenue trop serrée.
    simulerPlace(395, () => (titres().length > 2 ? 180 : 210))
    observer()
    expect(titres()).toHaveLength(2)
    // Ces 15 px viennent cette fois de la fenêtre.
    simulerPlace(410)
    vi.stubGlobal('innerWidth', window.innerWidth + 15)
    observer()
    expect(titres()).toHaveLength(4)
    // Le menu se replie.
    simulerPlace(900)
    observer()
    expect(titres()).toHaveLength(5)
  })

  it('place plus étroite : un bouton déjà rangé reste le même élément et garde le focus', () => {
    vi.useFakeTimers()
    const observer = simulerObservateur()
    simulerPlace(300)
    const colonnes = COLONNES.map((c) => (c.id === 'client' ? { ...c, cellule: () => <button type="button">Libérer</button> } : c))
    render(tableau({ colonnes, lignes: dossiers(1) }))
    const bouton = screen.getByRole('button')
    expect(cellule(1, 1)).toContainElement(bouton)
    bouton.focus()
    simulerPlace(290)
    observer()
    expect(titres()).toHaveLength(2)
    expect(bouton).toHaveFocus()
  })

  it('se remesure quand une police a fini de charger, même si la place a diminué entre-temps', () => {
    vi.useFakeTimers()
    const polices = new EventTarget()
    Object.defineProperty(document, 'fonts', { value: polices, configurable: true })
    simulerPlace(300)
    const { unmount } = render(tableau())
    expect(titres()).toHaveLength(3)
    // Les lettres de la vraie police sont plus étroites : tout tient, dans moins de place.
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(250)
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(290)
    act(() => {
      polices.dispatchEvent(new Event('loadingdone'))
      vi.advanceTimersByTime(100)
    })
    expect(titres()).toHaveLength(5)
    const oublier = vi.spyOn(polices, 'removeEventListener')
    unmount()
    expect(oublier).toHaveBeenCalledWith('loadingdone', expect.any(Function))
  })

  it('retiré de l’écran, il ne se remesure plus', () => {
    vi.useFakeTimers()
    const observes = new Set<() => void>()
    vi.stubGlobal('ResizeObserver', class {
      constructor(private readonly rappel: () => void) {}
      observe() { observes.add(this.rappel) }
      disconnect() { observes.delete(this.rappel) }
    })
    simulerPlace(300)
    const { unmount } = render(tableau())
    simulerPlace(200)
    act(() => { observes.forEach((rappel) => rappel()) })
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(observes.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('se remesure quand le filtre change : une longue valeur disparue rend sa place à une colonne', () => {
    simulerPlace(300)
    const { rerender } = render(tableau({ filtre: 'tous' }))
    simulerPlace(500)
    rerender(tableau({ filtre: 'tous', lignes: dossiers(1) }))
    expect(titres()).toHaveLength(3)
    rerender(tableau({ filtre: 'en cours', lignes: dossiers(1) }))
    expect(titres()).toHaveLength(5)
  })

  it('un autre tableau rendu à la même place (onglets) ne garde ni colonnes rangées ni fiches ouvertes en plus', () => {
    simulerPlace(300)
    const { rerender } = render(tableau({ lignes: dossiers(30) }))
    fireEvent.click(screen.getByRole('button', { name: /Afficher 15 de plus/ }))
    rerender(tableau({ lignes: dossiers(30), colonnes: COLONNES.slice(0, 3) }))
    expect(titres()).toEqual(['Réf.', 'Nom', 'Client'])
    expect(fichesVisibles()).toHaveLength(10)
  })

  it('un détail large range une colonne ; refermé, il lui rend sa place sans revenir à dix fiches', () => {
    let large = 0
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(500)
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(() => titres().length * 100 + large)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300)
    const avecDetail = (ouvert: boolean) => {
      large = ouvert ? 150 : 0
      return tableau({ lignes: dossiers(30), ligneDepliee: (d) => ({ hidden: !ouvert || d.ref !== 'D-1', children: 'Détail' }) })
    }
    const { rerender } = render(avecDetail(false))
    fireEvent.click(screen.getByRole('button', { name: /Afficher 15 de plus/ }))
    rerender(avecDetail(true))
    expect(titres()).toHaveLength(3)
    rerender(avecDetail(false))
    expect(titres()).toHaveLength(5)
    expect(fichesVisibles().filter((ligne) => !ligne.classList.contains('tc-l'))).toHaveLength(25)
  })

  it('ne range rien au téléphone : chaque ligne y est une fiche', () => {
    vi.stubGlobal('innerWidth', 390)
    simulerPlace(300)
    render(tableau())
    expect(titres()).toHaveLength(5)
  })
})

describe('longue liste au téléphone', () => {
  it('va jusqu’à la ligne demandée, puis donne la suite à partir d’elle', () => {
    const { rerender } = render(tableau({ lignes: dossiers(40), jusqua: 'D-3' }))
    expect(fichesVisibles()).toHaveLength(10)
    rerender(tableau({ lignes: dossiers(40), jusqua: 'D-18' }))
    expect(fichesVisibles()).toHaveLength(18)
    fireEvent.click(screen.getByRole('button', { name: 'Afficher 15 de plus encore 22' }))
    expect(fichesVisibles()).toHaveLength(33)
    rerender(tableau({ lignes: dossiers(40), jusqua: 'inconnue' }))
    expect(fichesVisibles()).toHaveLength(33)
  })

  it('montre dix fiches, puis quinze de plus à chaque demande, et la lecture reprend à la première ajoutée', () => {
    render(tableau({ lignes: dossiers(27) }))
    expect(fichesVisibles()).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: 'Afficher 15 de plus encore 17' }))
    expect(fichesVisibles()).toHaveLength(25)
    expect(document.activeElement).toBe(screen.getAllByRole('row')[11])
    fireEvent.click(screen.getByRole('button', { name: 'Afficher 2 de plus encore 2' }))
    expect(fichesVisibles()).toHaveLength(27)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('repart à dix fiches quand le filtre change, pas quand la liste se met à jour', () => {
    const { rerender } = render(tableau({ filtre: 'tous', lignes: dossiers(30) }))
    fireEvent.click(screen.getByRole('button'))
    rerender(tableau({ filtre: 'tous', lignes: dossiers(29) }))
    expect(fichesVisibles()).toHaveLength(25)
    rerender(tableau({ filtre: 'en cours', lignes: dossiers(29) }))
    expect(fichesVisibles()).toHaveLength(10)
  })

  it('cache la ligne de détail avec sa fiche', () => {
    render(tableau({ lignes: dossiers(11), ligneDepliee: (d) => ({ children: `Détail de ${d.ref}` }) }))
    const detail = (ref: string) => screen.getByText(`Détail de ${ref}`).closest('tr')
    expect(detail('D-10')?.classList.contains('tc-mais')).toBe(false)
    expect(detail('D-11')?.classList.contains('tc-mais')).toBe(true)
  })

  it('parle portugais', () => {
    mocks.locale = 'pt'
    const { rerender } = render(tableau({ lignes: dossiers(12) }))
    expect(screen.getByRole('button', { name: 'Mostrar mais 2 faltam 2' })).toBeTruthy()
    rerender(tableau({ lignes: dossiers(11) }))
    expect(screen.getByRole('button', { name: 'Mostrar mais 1 falta 1' })).toBeTruthy()
  })
})

describe('ligne qui s’ouvre', () => {
  const avecBouton: Colonne<Dossier>[] = [...COLONNES, { id: 'actions', titre: 'Actions', cellule: (d) => <button type="button">Modifier {d.ref}</button> }]

  it('double clic : ouverte une seule fois', () => {
    const onOuvrir = vi.fn()
    render(tableau({ onOuvrir }))
    fireEvent.click(screen.getByText('Dossier 1'), { detail: 1 })
    fireEvent.click(screen.getByText('Dossier 1'), { detail: 2 })
    expect(onOuvrir).toHaveBeenCalledTimes(1)
  })

  it('s’ouvre au clic, avec Entrée ou avec Espace, une seule fois par appui', () => {
    const onOuvrir = vi.fn()
    render(tableau({ onOuvrir }))
    const ligne = screen.getAllByRole('row')[2]
    expect(ligne.tabIndex).toBe(0)
    fireEvent.click(within(ligne).getByText('Client 2'))
    fireEvent.keyDown(ligne, { key: 'Enter' })
    expect(fireEvent.keyDown(ligne, { key: ' ' }), 'Espace ne fait pas défiler la page').toBe(false)
    fireEvent.keyDown(ligne, { key: 'Tab' })
    fireEvent.keyDown(ligne, { key: 'Enter', repeat: true })
    expect(onOuvrir.mock.calls.map(([dossier]) => dossier.ref)).toEqual(['D-2', 'D-2', 'D-2'])
  })

  it('laisse ses boutons agir seuls', () => {
    const onOuvrir = vi.fn()
    render(tableau({ colonnes: avecBouton, onOuvrir }))
    const bouton = screen.getByRole('button', { name: 'Modifier D-1' })
    fireEvent.click(bouton)
    fireEvent.keyDown(bouton, { key: 'Enter' })
    expect(onOuvrir).not.toHaveBeenCalled()
  })

  it('ne réagit pas à un clic dans une fenêtre ouverte depuis une de ses cellules', () => {
    const onOuvrir = vi.fn()
    const colonnes = [...COLONNES, { id: 'fenetre', titre: 'Fenêtre', cellule: (d: Dossier) => createPortal(<p>Fenêtre de {d.ref}</p>, document.body) }]
    render(tableau({ colonnes, onOuvrir, lignes: dossiers(1) }))
    fireEvent.click(screen.getByText('Fenêtre de D-1'))
    expect(onOuvrir).not.toHaveBeenCalled()
  })

  it('montre son détail juste dessous, sur toute la largeur du tableau', () => {
    simulerPlace(400)
    const ligneDepliee = (d: Dossier) => (d.ref === 'D-1' ? { className: 'detail', children: <p>Détail de {d.ref}</p> } : null)
    render(tableau({ ligneDepliee }))
    const [, premiere, detail, seconde] = screen.getAllByRole('row')
    expect(premiere.textContent).toContain('D-1')
    expect(within(detail).getByRole('cell').getAttribute('colspan')).toBe('4')
    expect(detail.textContent).toBe('Détail de D-1')
    expect(seconde.textContent).toContain('D-2')
  })
})

describe('mouvement', () => {
  /** Note chaque élément animé, au lieu de l'animer. */
  const noterLesAnimations = () => {
    const animes: string[] = []
    Element.prototype.animate = function animate(this: Element) {
      animes.push([this.localName, ...this.classList].join('.'))
      return {} as Animation
    }
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    return animes
  }

  it('un détail qui s’ouvre arrive avec sa ligne, se déroule, puis ses éléments suivent ; il se referme sans rien jouer', () => {
    const animes = noterLesAnimations()
    const detail = <div className="ob-det"><ul><li>Étape</li></ul><span className="st ok">Fait</span></div>
    const avecDetail = (ouvert: boolean) => tableau({ lignes: dossiers(1), ligneDepliee: () => ({ hidden: !ouvert, className: 'ob-d', children: detail }) })
    const { rerender } = render(avecDetail(false))
    expect(animes).toEqual([])
    rerender(avecDetail(true))
    expect(animes).toEqual(['tr.ob-d.tc-l', 'span.st.ok', 'div.ob-det', 'li'])
    rerender(avecDetail(false))
    expect(animes).toHaveLength(4)
  })

  it('les huit premières fiches ajoutées arrivent l’une après l’autre, sans que l’écran saute', () => {
    const animes = noterLesAnimations()
    const viser = vi.spyOn(HTMLElement.prototype, 'focus')
    render(tableau({ lignes: dossiers(30) }))
    fireEvent.click(screen.getByRole('button'))
    expect(animes).toHaveLength(8)
    expect(viser).toHaveBeenCalledWith({ preventScroll: true })
  })
})

describe('zone qui défile', () => {
  const zone = () => screen.getByTestId('contenu').parentElement as HTMLElement
  const dimensionner = (contenu: number, place: number) => {
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(contenu)
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(place)
  }

  it('annonce la suite par un fondu, qui s’efface au bout, et se fait défiler au clavier', () => {
    render(<ZoneQuiDefile libelle="Dossiers en cours"><table data-testid="contenu" /></ZoneQuiDefile>)
    expect(zone().tabIndex).toBe(-1)
    dimensionner(520, 314)
    fireEvent.scroll(zone())
    expect(zone().className).toBe('tbl ax-scr')
    expect(screen.getByRole('region', { name: 'Dossiers en cours' }).tabIndex).toBe(0)
    zone().scrollLeft = 206
    fireEvent.scroll(zone())
    expect(zone().className).toBe('tbl')
    expect(screen.getByRole('region').tabIndex).toBe(0)
  })

  it('dans une fenêtre, elle défile au clavier sans fondu', () => {
    render(<div className="dlg"><ZoneQuiDefile libelle="Dossiers en cours"><table data-testid="contenu" /></ZoneQuiDefile></div>)
    dimensionner(520, 314)
    fireEvent.scroll(zone())
    expect(zone().className).toBe('tbl')
    expect(screen.getByRole('region', { name: 'Dossiers en cours' }).tabIndex).toBe(0)
  })

  it('reste un simple cadre quand tout est visible', () => {
    render(<ZoneQuiDefile libelle="Dossiers en cours"><table data-testid="contenu" /></ZoneQuiDefile>)
    dimensionner(316, 314)
    fireEvent.scroll(zone())
    expect(zone().className).toBe('tbl')
    expect(screen.queryByRole('region')).toBeNull()
  })

  it('suit la taille de son contenu, et ne suit plus rien une fois retirée', () => {
    const observes = new Map<Element, () => void>()
    vi.stubGlobal('ResizeObserver', class {
      constructor(private readonly prevenir: () => void) {}
      observe(element: Element) { observes.set(element, this.prevenir) }
      disconnect() { observes.clear() }
    })
    const { unmount } = render(<ZoneQuiDefile libelle="Dossiers en cours"><table data-testid="contenu" /></ZoneQuiDefile>)
    const element = zone()
    dimensionner(520, 314)
    act(() => { observes.get(screen.getByTestId('contenu'))?.() })
    expect(element.className).toBe('tbl ax-scr')
    const oublier = vi.spyOn(element, 'removeEventListener')
    unmount()
    expect(observes.size).toBe(0)
    expect(oublier).toHaveBeenCalledWith('scroll', expect.any(Function))
  })
})
