/**
 * Pièces communes à Recettes et à Statistiques, puis aux écrans d'argent suivants : bande du mois, écart avec le mois
 * d'avant, graphique en colonnes. jsdom ne met rien en page : les places sont simulées.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))

import { BandeDuMois } from '@/components/dashboard/final/commun/BandeDuMois'
import { Colonnes, detailDuMois, TableauDesMois } from '@/components/dashboard/final/commun/Colonnes'
import { Variation } from '@/components/dashboard/final/commun/Variation'

const MARS = new Date(2027, 2, 1)

beforeEach(() => { etat.locale = 'fr' })
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('BandeDuMois', () => {
  type Montants = Pick<Parameters<typeof BandeDuMois>[0], 'facture' | 'depenses'>
  /** Valeurs, tons des pastilles et parts de la barre. */
  const lire = (montants: Montants) => {
    const { container, unmount } = render(<BandeDuMois mois={MARS} {...montants} />)
    const textes = (selecteur: string) => [...container.querySelectorAll<HTMLElement>(selecteur)]
    const lu = {
      valeurs: textes('.mb-v b').map((e) => e.textContent?.replace(/\s/g, ' ')), tons: textes('.kpi-ic').map((e) => e.className.replace('kpi-ic k-', '')),
      barre: textes('.mb-bar i').map((e) => e.style.width), perte: container.querySelector('.mb-bar')?.classList.contains('neg'),
    }
    unmount()
    return lu
  }

  it('ce qui reste du facturé et sa marge ; bonne à partir de 25 %', () => {
    expect(lire({ facture: 1000, depenses: 750 })).toEqual({ valeurs: ['1 000 €', '750 €', '250 €', '25%'], tons: ['y', 'y', 'ok', 'ok'], barre: ['75%', '25%'], perte: false })
    expect(lire({ facture: 1000, depenses: 800 }).tons).toEqual(['y', 'y', 'ok', 'warn'])
  })

  it('plus de dépenses que de facturé : une perte, la barre pleine', () => {
    expect(lire({ facture: 100, depenses: 150 })).toEqual({ valeurs: ['100 €', '150 €', '-50 €', '-50%'], tons: ['y', 'y', 'bad', 'warn'], barre: ['100%', '0%'], perte: true })
  })

  it('rien de facturé : aucune marge, plutôt que 0 % ; ni dépense, ni barre', () => {
    expect(lire({ facture: 0, depenses: 80 })).toEqual({ valeurs: ['0 €', '80 €', '-80 €', '—'], tons: ['y', 'y', 'bad', 'n'], barre: ['100%', '0%'], perte: true })
    expect(lire({ facture: 0, depenses: 0 })).toEqual({ valeurs: ['0 €', '0 €', '0 €', '—'], tons: ['y', 'y', 'ok', 'n'], barre: ['0%', '0%'], perte: false })
  })

  it('un montant manque : ce qui en dépend aussi, sans barre trompeuse', () => {
    expect(lire({ facture: 1000, depenses: 'ferme' })).toEqual({ valeurs: ['1 000 €', '—', '—', '—'], tons: ['y', 'n', 'n', 'n'], barre: ['0%', '0%'], perte: false })
    expect(lire({ facture: 'non lue', depenses: 40 })).toEqual({ valeurs: ['—', '40 €', '—', '—'], tons: ['n', 'y', 'n', 'n'], barre: ['0%', '0%'], perte: false })
  })

  it('« Net en poche » dit ce qu’il ne compte pas', () => {
    render(<BandeDuMois mois={MARS} facture={10} depenses={0} />)
    expect(screen.getByTitle(/avant salaires, charges fixes et impôts/)).toHaveTextContent('Net en poche')
  })
})

describe('Variation', () => {
  const lire = (props: Parameters<typeof Variation>[0]) => {
    const { container, unmount } = render(<Variation {...props} />)
    const lu = [container.querySelector('.kpi-d')?.className, container.textContent?.replace(/\s/g, ' ')]
    unmount()
    return lu
  }

  it('monte, baisse ou ne bouge pas ; en % ou en points, dans les deux langues', () => {
    expect(lire({ ecart: 12.34, mois: MARS })).toEqual(['kpi-d up', '+12,3 %vsfévrier'])
    expect(lire({ ecart: -5, mois: MARS, enPoints: true })).toEqual(['kpi-d down', '−5,0 ptsvsfévrier'])
    // Arrondi à zéro : ni hausse, ni baisse.
    expect(lire({ ecart: -0.04, mois: MARS })).toEqual(['kpi-d eq', '0,0 %vsfévrier'])
    etat.locale = 'pt'
    expect(lire({ ecart: 2, mois: new Date(2027, 0, 20), enPoints: true })).toEqual(['kpi-d up', '+2,0 p.p.vsdezembro'])
  })

  it('rien à comparer : rien d’écrit', () => {
    expect([lire({ ecart: null, mois: MARS }), lire({ ecart: Infinity, mois: MARS })]).toEqual([[undefined, ''], [undefined, '']])
  })
})

describe('Colonnes', () => {
  const MOIS = [0, 1, 2].map((m) => new Date(2027, m, 1))
  const SERIE = { mois: MOIS, valeurs: [100, 50, 0], libelle: 'Encaissé', couleur: '#000' }
  /** Trois colonnes de 10 px, espacées de 10 px. */
  const poser = () => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.classList.contains('ax-cc') ? new DOMRect(Number((this as HTMLElement).dataset.n) * 20, 0, 10, 40) : new DOMRect(0, 0, 60, 40)
  })
  const ouvrir = (nombre = 3, onChoisir?: (rang: number) => void) => {
    const { container, rerender } = render(<Graphique nombre={nombre} onChoisir={onChoisir} />)
    return {
      zone: container.querySelector<HTMLElement>('.ax-cg')!, avec: (n: number) => rerender(<Graphique nombre={n} />),
      infobulle: () => container.querySelector('.ax-tip')?.textContent?.replace(/\s/g, ' '), montree: () => [...container.querySelectorAll<HTMLElement>('.ax-h')].map((c) => c.dataset.n),
    }
  }
  function Graphique({ nombre, onChoisir }: Readonly<{ nombre: number; onChoisir?: (rang: number) => void }>) {
    return (
      <Colonnes libelle="Encaissements" nombre={nombre} enCours={nombre - 1} detail={(i) => detailDuMois(SERIE, i, etat.locale === 'pt')} onChoisir={onChoisir} className="essai">
        {(classeDe) => MOIS.slice(0, nombre).map((mois, i) => <div key={mois.getTime()} data-n={i} className={classeDe(i)} />)}
      </Colonnes>
    )
  }

  it('la colonne la plus proche du pointeur se détache et dit son mois, son montant et son écart', () => {
    poser()
    const { zone, infobulle, montree } = ouvrir()
    fireEvent.pointerMove(zone, { clientX: 14 })
    expect([montree(), infobulle()]).toEqual([['0'], 'Janvier 2027Encaissé100 €'])
    fireEvent.pointerMove(zone, { clientX: 16 })
    expect([montree(), infobulle()]).toEqual([['1'], 'Février 2027Encaissé50 €vs mois précédent−50,0 %'])
    expect(zone.querySelector('.ax-tip p:last-child')).toHaveClass('d', 'dn')
    fireEvent.pointerLeave(zone)
    // L'infobulle garde son texte pendant qu'elle s'efface.
    expect([montree(), zone.className, infobulle()]).toEqual([[], 'essai ax-cg', 'Février 2027Encaissé50 €vs mois précédent−50,0 %'])
  })

  it('une colonne s’ouvre : Entrée sur celle que montre le clavier, ou un clic sur son nom', () => {
    const onOuvrir = vi.fn()
    render(
      <Colonnes className="x" libelle="Chantiers" nombre={2} enCours={0} detail={(i) => detailDuMois(SERIE, i, false)} onOuvrir={onOuvrir}>
        {(classeDe) => ['A', 'B'].map((nom, i) => <div key={nom} className={classeDe(i)}><i>{`barre ${nom}`}</i><small className="ax-abre">{nom}</small></div>)}
      </Colonnes>,
    )
    const zone = screen.getByRole('slider', { name: 'Chantiers' })
    fireEvent.keyDown(zone, { key: 'Enter' })
    fireEvent.click(screen.getByText('barre B'))
    expect(onOuvrir).not.toHaveBeenCalled()
    fireEvent.keyDown(zone, { key: 'End' })
    fireEvent.keyDown(zone, { key: 'Enter' })
    expect(onOuvrir.mock.calls.map(([rang]) => rang)).toEqual([1])
    fireEvent.click(screen.getByText('A'))
    expect(onOuvrir.mock.calls.map(([rang]) => rang)).toEqual([1, 0])
  })

  it('le nom d’une colonne ouverte au clavier est sous le bord de l’écran : l’écran glisse d’abord', () => {
    const { container } = render(
      <div className="v5-ct">
        <Colonnes className="x" libelle="Chantiers" nombre={1} enCours={0} detail={(i) => detailDuMois(SERIE, i, false)} onOuvrir={vi.fn()}>
          {(classeDe) => <div className={classeDe(0)}><small className="ax-abre">A</small></div>}
        </Colonnes>
      </div>,
    )
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.matches('.v5-ct') ? new DOMRect(0, 0, 300, 400) : new DOMRect(0, 390, 50, 20)
    })
    const zone = screen.getByRole('slider', { name: 'Chantiers' })
    fireEvent.keyDown(zone, { key: 'Home' })
    fireEvent.keyDown(zone, { key: 'Enter' })
    expect(container.querySelector('.v5-ct')?.scrollTop).toBe(18)
  })

  it('au clavier : flèches, Début, Fin et Échap ; un lecteur d’écran y trouve un curseur', () => {
    const { zone, infobulle, montree } = ouvrir()
    const lu = () => [zone.getAttribute('aria-valuenow'), zone.getAttribute('aria-valuetext')?.replace(/\s/g, ' ')]
    expect(screen.getByRole('slider', { name: 'Encaissements' })).toBe(zone)
    expect([zone.getAttribute('aria-valuemin'), zone.getAttribute('aria-valuemax'), ...lu()]).toEqual(['1', '3', '3', 'Mars 2027, Encaissé 0 €, vs mois précédent −100,0 %'])
    fireEvent.keyDown(zone, { key: 'ArrowRight' })
    expect(lu()).toEqual(['1', 'Janvier 2027, Encaissé 100 €'])
    fireEvent.keyDown(zone, { key: 'ArrowRight' })
    expect(montree()).toEqual(['1'])
    fireEvent.keyDown(zone, { key: 'Escape' })
    expect(montree()).toEqual([])
    fireEvent.keyDown(zone, { key: 'End' })
    expect([montree(), infobulle()]).toEqual([['2'], 'Mars 2027Encaissé0 €vs mois précédent−100,0 %'])
    fireEvent.keyDown(zone, { key: 'Home' })
    expect(montree()).toEqual(['0'])
  })

  it('choisir une colonne : au clic, la plus proche ; au clavier, Entrée sur celle qui est montrée', () => {
    poser()
    const choisir = vi.fn()
    const { zone } = ouvrir(3, choisir)
    fireEvent.keyDown(zone, { key: 'Enter' })
    expect(choisir).not.toHaveBeenCalled()
    fireEvent.click(zone, { clientX: 26 })
    fireEvent.keyDown(zone, { key: 'Home' })
    fireEvent.keyDown(zone, { key: 'Enter' })
    fireEvent.keyDown(zone, { key: 'Enter', repeat: true })
    expect(choisir.mock.calls).toEqual([[1], [0]])
  })

  it('au doigt : l’infobulle reste le temps d’être lue', () => {
    vi.useFakeTimers()
    poser()
    const { zone, montree } = ouvrir()
    fireEvent.pointerDown(zone, { clientX: 5, pointerType: 'touch' })
    fireEvent.pointerLeave(zone, { pointerType: 'touch' })
    act(() => { vi.advanceTimersByTime(2000) })
    expect(montree()).toEqual(['0'])
    act(() => { vi.advanceTimersByTime(1000) })
    expect(montree()).toEqual([])
  })

  it('un mois de plus arrive : l’infobulle s’efface au lieu de passer à un autre mois', () => {
    const { zone, avec, montree } = ouvrir(2)
    fireEvent.keyDown(zone, { key: 'ArrowRight' })
    expect(montree()).toEqual(['0'])
    avec(3)
    expect(montree()).toEqual([])
  })

  it('les mêmes chiffres en tableau, pour un lecteur d’écran', () => {
    render(<TableauDesMois titre="Encaissements" {...SERIE} />)
    expect(screen.getByRole('table', { name: 'Encaissements' }).textContent?.replace(/\s/g, ' ')).toBe('EncaissementsMoisEncaisséJanvier 2027100 €Février 202750 €Mars 20270 €')
  })
})
