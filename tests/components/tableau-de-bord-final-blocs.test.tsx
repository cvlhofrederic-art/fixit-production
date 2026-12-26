/**
 * Blocs du Tableau de bord final montés seuls, avec des chiffres choisis (components/dashboard/final/tableau-de-bord) : ce
 * qui est dessiné correspond aux chiffres. L'allure est comparée à la maquette, en images ; l'écran entier a ses propres
 * tests (tableau-de-bord-final).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))

import ChantiersEnCours from '@/components/dashboard/final/tableau-de-bord/ChantiersEnCours'
import GraphiqueFacturation from '@/components/dashboard/final/tableau-de-bord/GraphiqueFacturation'
import JaugeEncaissement from '@/components/dashboard/final/tableau-de-bord/JaugeEncaissement'
import { PlanningDeLaSemaine } from '@/components/dashboard/final/tableau-de-bord/SemaineEtAlertes'
import type { LigneChantier } from '@/components/dashboard/final/tableau-de-bord/useTableauDeBord'
import type { EvenementSemaine, Facturation, FactureOuverte } from '@/lib/btp/painel'

const AUJOURDHUI = new Date(2026, 11, 23) // mercredi
const decembre = (jour: number) => new Date(2026, 11, jour)
const styles = (elements: Iterable<Element>, ...proprietes: string[]) =>
  [...elements].map((e) => proprietes.map((p) => (e as HTMLElement).style.getPropertyValue(p)).join(' '))

beforeEach(() => { etat.locale = 'fr' })
afterEach(() => { vi.restoreAllMocks() })

describe('graphique facturé et encaissé', () => {
  // Une zone de 400 × 200 px, soit 100 px par mois.
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(200)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 200))
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(120)
  })
  const monter = (facture = [2000, 0, 10000, 4000], encaisse = [0, 2000, 1000, 6000]) => {
    const mois = facture.map((_, i) => new Date(2026, 12 - facture.length + i, 1))
    const { container } = render(<GraphiqueFacturation series={{ mois, facture, encaisse, actifs: [], valeur: [] }} />)
    return container
  }
  const axe = (container: HTMLElement) => [...container.querySelectorAll('.ax-y span')].map((g) => `${g.textContent} ${(g as HTMLElement).style.bottom}`)
  const zoneDuGraphique = () => screen.getByRole('slider', { name: /^Graphique/ })
  const infobulle = () => zoneDuGraphique().querySelector<HTMLElement>('.ax-tip')!

  it('barres et courbe à la hauteur de leurs montants, sur l’axe écrit à gauche', () => {
    const container = monter()
    expect(axe(container)).toEqual(['0 0%', '2\u00a0k€ 20%', '4\u00a0k€ 40%', '6\u00a0k€ 60%', '8\u00a0k€ 80%', '10\u00a0k€ 100%'])
    expect(styles(container.querySelectorAll('.ax-grid i'), 'bottom')).toEqual(['0%', '20%', '40%', '60%', '80%', '100%'])
    expect(styles(container.querySelectorAll('.ax-bar'), 'height')).toEqual(['40px', '0px', '200px', '80px'])
    expect(styles(container.querySelectorAll('.ax-dot'), 'left', 'top')).toEqual(['50px 200px', '150px 160px', '250px 180px', '350px 80px'])
    const courbe = container.querySelector('.ax-svg .ln')!
    expect(courbe.getAttribute('d')).toMatch(/^M50\.0,200\.0C.* 150\.0,160\.0C.* 250\.0,180\.0C.* 350\.0,80\.0$/)
    expect(container.querySelector('.ax-svg')).toHaveAttribute('viewBox', '0 0 400 200')
    // Le mois en cours est le dernier.
    expect([...container.querySelectorAll('.ax-col')].map((c) => c.className)).toEqual(['ax-col', 'ax-col', 'ax-col', 'ax-col cur'])
    expect([...container.querySelectorAll('.ax-dot')].map((c) => c.className)).toEqual(['ax-dot', 'ax-dot', 'ax-dot', 'ax-dot last'])
    expect([...container.querySelectorAll('.ax-x span')].map((m) => m.textContent)).toEqual(['Sept.', 'Oct.', 'Nov.', 'Déc.'])
  })

  it('cumulé : chaque mois s’ajoute aux précédents, et l’axe s’agrandit', () => {
    const container = monter()
    fireEvent.click(screen.getByRole('button', { name: 'Cumulé', pressed: false }))
    expect(screen.getByRole('button', { name: 'Cumulé', pressed: true })).toBeInTheDocument()
    expect(axe(container)).toEqual(['0 0%', '5\u00a0k€ 25%', '10\u00a0k€ 50%', '15\u00a0k€ 75%', '20\u00a0k€ 100%'])
    expect(styles(container.querySelectorAll('.ax-bar'), 'height')).toEqual(['20px', '20px', '120px', '160px'])
    expect(styles(container.querySelectorAll('.ax-dot'), 'top')).toEqual(['200px', '180px', '170px', '110px'])
    fireEvent.click(screen.getByRole('button', { name: 'Mensuel' }))
    expect(styles(container.querySelectorAll('.ax-bar'), 'height')).toEqual(['40px', '0px', '200px', '80px'])
  })

  it('un très petit montant reste visible, un mois négatif (avoir) n’a pas de barre', () => {
    expect(styles(monter([1, -500, 10000, 0]).querySelectorAll('.ax-bar'), 'height')).toEqual(['3px', '0px', '200px', '0px'])
  })

  it('l’infobulle suit le pointeur, à droite du mois ou à gauche s’il n’y a plus la place', () => {
    monter()
    const zone = zoneDuGraphique()
    fireEvent.pointerMove(zone, { clientX: 250 })
    expect(infobulle()).toHaveClass('on')
    expect(infobulle()).toHaveTextContent('Novembre 2026Facturé10 000 €Encaissé1 000 €')
    expect(infobulle().style.transform).toBe('translate(78.0px, 8px)')
    fireEvent.pointerMove(zone, { clientX: 10 })
    expect(infobulle()).toHaveTextContent('Septembre 2026')
    expect(infobulle().style.transform).toBe('translate(102.0px, 8px)')
    fireEvent.pointerLeave(zone, { pointerType: 'mouse' })
    expect(infobulle()).not.toHaveClass('on')
  })

  it('des mois plus anciens arrivent pendant la lecture : l’infobulle s’efface, sans passer d’elle-même à un autre mois', () => {
    const series = (facture: number[]) => ({ mois: facture.map((_, i) => new Date(2026, 12 - facture.length + i, 1)), facture, encaisse: facture, actifs: [], valeur: [] })
    const { rerender } = render(<GraphiqueFacturation series={series([3000, 4000])} />)
    const zone = zoneDuGraphique()
    fireEvent.keyDown(zone, { key: 'ArrowLeft' })
    expect(infobulle()).toHaveTextContent('Décembre 2026Facturé4 000 €')
    rerender(<GraphiqueFacturation series={series([1000, 2000, 3000, 4000])} />)
    expect([infobulle().className, infobulle().textContent]).toEqual(['ax-tip', ''])
    fireEvent.keyDown(zone, { key: 'ArrowLeft' })
    expect(infobulle()).toHaveTextContent('Décembre 2026Facturé4 000 €')
    // Un montant relu, le même nombre de mois : elle reste, et le suit.
    rerender(<GraphiqueFacturation series={series([1000, 2000, 3000, 5000])} />)
    expect(infobulle()).toHaveTextContent('Décembre 2026Facturé5 000 €')
    expect(infobulle()).toHaveClass('on')
  })

  it('au doigt : touché, le graphique garde l’infobulle jusqu’à ce qu’on touche ailleurs ; glissé, elle s’efface d’elle-même', () => {
    vi.useFakeTimers()
    try {
      monter()
      const zone = zoneDuGraphique()
      const auDoigt = (geste: 'pointerDown' | 'pointerMove' | 'pointerLeave') => fireEvent[geste](zone, { clientX: 399, pointerType: 'touch' })
      const attendre = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
      // Un toucher bref choisit aussi le graphique : le navigateur lui donne le focus une fois le doigt levé.
      auDoigt('pointerDown')
      auDoigt('pointerLeave')
      act(() => { zone.focus() })
      attendre(10_000)
      expect(infobulle()).toHaveClass('on')
      expect(infobulle()).toHaveTextContent('Décembre 2026Facturé4 000 €Encaissé6 000 €')
      act(() => { zone.blur() })
      expect(infobulle()).not.toHaveClass('on')
      // Page que l'on fait défiler en partant du graphique : pas de focus.
      auDoigt('pointerDown')
      auDoigt('pointerLeave')
      attendre(2300)
      expect(infobulle()).toHaveClass('on')
      auDoigt('pointerMove')
      attendre(2300)
      expect(infobulle()).toHaveClass('on')
      auDoigt('pointerLeave')
      attendre(2400)
      expect(infobulle()).not.toHaveClass('on')
      auDoigt('pointerDown')
      auDoigt('pointerLeave')
      cleanup()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('les flèches parcourent les mois et s’arrêtent aux deux bouts', () => {
    monter()
    const zone = zoneDuGraphique()
    const apres = (key: string) => {
      fireEvent.keyDown(zone, { key })
      return infobulle().querySelector('.m')?.textContent
    }
    expect(['ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'].map(apres))
      .toEqual(['Septembre 2026', 'Septembre 2026', 'Octobre 2026', 'Novembre 2026', 'Décembre 2026', 'Décembre 2026'])
    expect(['Home', 'ArrowRight', 'End'].map(apres)).toEqual(['Septembre 2026', 'Octobre 2026', 'Décembre 2026'])
  })

  it('un lecteur d’écran y trouve un curseur : le mois en cours d’abord, puis celui que choisissent les flèches', () => {
    monter()
    const zone = zoneDuGraphique()
    const dit = () => [zone.getAttribute('aria-valuenow'), zone.getAttribute('aria-valuetext')?.replace(/\s/g, ' ')]
    expect([zone.getAttribute('aria-valuemin'), zone.getAttribute('aria-valuemax')]).toEqual(['1', '4'])
    expect(dit()).toEqual(['4', 'Décembre 2026, Facturé 4 000 €, Encaissé 6 000 €'])
    fireEvent.keyDown(zone, { key: 'ArrowRight' })
    expect(dit()).toEqual(['1', 'Septembre 2026, Facturé 2 000 €, Encaissé 0 €'])
    fireEvent.click(screen.getByRole('button', { name: 'Cumulé' }))
    fireEvent.keyDown(zone, { key: 'ArrowRight' })
    expect(dit()).toEqual(['2', 'Fin octobre 2026, Facturé 2 000 €, Encaissé 2 000 €'])
    // L'infobulle ne se lit pas une deuxième fois.
    expect(infobulle()).toHaveAttribute('aria-hidden', 'true')
  })

  it.each([
    ['fr', [10000, 4000], 'Facturé -60 % vs novembre', true],
    ['pt', [10000, 4000], 'Faturado -60 % vs novembro', true],
    ['fr', [4000, 10000], 'Facturé +150 % vs novembre', false],
    ['fr', [4000, 4000], 'Facturé 0 % vs novembre', false],
  ])('évolution en %s sur le mois d’avant : %j → « %s »', (locale, facture, texte, enBaisse) => {
    etat.locale = locale
    const pastille = monter(facture, [0, 0]).querySelector('.ax-pill')!
    expect(pastille).toHaveTextContent(texte)
    expect(pastille.classList.contains('down')).toBe(enBaisse)
    expect(pastille.querySelector('svg')).toHaveClass(enBaisse ? 'lucide-trending-down' : 'lucide-trending-up')
  })

  it('rien le mois d’avant : aucune évolution à annoncer', () => {
    expect(monter([5000, 0, 4000], [0, 0, 0]).querySelector('.ax-pill')).toBeNull()
  })

  it('les mêmes chiffres dans un tableau, pour un lecteur d’écran', () => {
    monter()
    const lignes = within(screen.getByRole('table', { name: 'Facturé et encaissé par mois, HT' })).getAllByRole('row')
    expect(lignes.map((l) => [...l.children].map((c) => c.textContent?.replace(/\s/g, ' ')))).toEqual([
      ['Mois', 'Facturé', 'Encaissé'], ['Septembre 2026', '2 000 €', '0 €'], ['Octobre 2026', '0 €', '2 000 €'],
      ['Novembre 2026', '10 000 €', '1 000 €'], ['Décembre 2026', '4 000 €', '6 000 €'],
    ])
  })
})

describe('jauge d’encaissement', () => {
  const monter = (plus: Partial<Facturation>) => {
    const facturation = { facture: 1000, encaisse: 600, reste: 400, taux: 60, ouvertes: [], factures: [], paiements: [], ...plus }
    const { container } = render(<JaugeEncaissement facturation={facturation} aujourdhui={AUJOURDHUI} vers="revenus" aller={vi.fn()} />)
    return container.querySelector<HTMLElement>('.ax-gauge')!
  }

  it.each([
    [100, 41, 'Bon', '#22A050'], [80, 33, 'Bon', '#22A050'], [79.9, 33, 'Moyen', '#F59E0B'],
    [60, 25, 'Moyen', '#F59E0B'], [59.9, 25, 'Faible', '#E5484D'], [0, 0, 'Faible', '#E5484D'],
  ])('%d % : %d traits allumés, « %s »', (taux, allumes, mot, couleur) => {
    const carte = monter({ taux })
    const traits = [...carte.querySelectorAll('.tk')]
    expect(traits).toHaveLength(41)
    // De gauche à droite, sans trou.
    expect(traits.map((t) => t.classList.contains('on'))).toEqual(traits.map((_, i) => i < allumes))
    expect(carte.style.getPropertyValue('--gz')).toBe(couleur)
    const pastille = carte.querySelector('.ax-pill')!
    expect(pastille).toHaveTextContent(mot)
    expect(pastille.classList.contains('down')).toBe(mot !== 'Bon')
  })

  it('demi-cercle de gauche à droite, en passant par le haut', () => {
    const bouts = [...monter({}).querySelectorAll('.tk')].map((t) => ['x1', 'y1', 'x2', 'y2'].map((a) => t.getAttribute(a)).join(' '))
    expect([bouts[0], bouts[20], bouts[40]]).toEqual(['36.0 112.0 14.0 112.0', '120.0 28.0 120.0 6.0', '204.0 112.0 226.0 112.0'])
  })

  it('les quatre plus grosses factures ouvertes : reste, part du total et échéance', () => {
    const ouverte = (client: string, reste: number, echeance: Date | null): FactureOuverte => ({ facture: { id: client }, client, reste, echeance })
    const carte = monter({
      reste: 1200,
      ouvertes: [
        ouverte('Client A', 600, decembre(22)), ouverte('Client B', 300, AUJOURDHUI), ouverte('Client C', 200, decembre(24)),
        ouverte('Client D', 20, null), ouverte('Client E', 10, decembre(30)),
      ],
    })
    const lignes = [...carte.querySelectorAll('.ax-li')]
    expect(lignes.map((l) => l.textContent?.replace(/\s/g, ' '))).toEqual([
      'Client A600 €22/12 · Échue depuis 1 jour', "Client B300 €23/12 · Échéance aujourd'hui", 'Client C200 €24/12 · Échéance dans 1 jour', 'Client D20 €',
    ])
    // Une part minuscule garde un segment allumé.
    expect(lignes.map((l) => l.querySelectorAll('.ax-seg i.on').length)).toEqual([6, 3, 2, 1])
    expect(lignes.map((l) => l.querySelectorAll('.ax-seg i').length)).toEqual([12, 12, 12, 12])
    expect(lignes.map((l) => l.querySelector('.due b')?.className)).toEqual(['dz-late', 'dz-soon', 'dz-soon', undefined])
    expect(styles(carte.querySelectorAll('.ax-seg'), '--sg')).toEqual(['#E5484D', '#F59E0B', '#F59E0B', '#FFD200'])
  })
})

describe('chantiers en cours', () => {
  const chantier = (plus: Partial<LigneChantier>): LigneChantier => ({
    id: plus.titre ?? 'c', titre: 'Muret', chef: null, avancement: 40, enRetard: false, joursPerdus: 0, fin: decembre(23), ...plus,
  })
  const monter = (...chantiers: LigneChantier[]) => {
    render(<ChantiersEnCours chantiers={chantiers} affectes={false} aujourdhui={AUJOURDHUI} aller={vi.fn()} />)
    return screen.getAllByRole('row').slice(1)
  }

  it('avancement et délai : dernier jour, retard en rouge, fin passée un jour chômé, date à venir', () => {
    const lignes = monter(
      chantier({ titre: 'Dernier jour' }),
      chantier({ titre: 'Toiture à refaire', avancement: 100, enRetard: true, joursPerdus: 3, fin: decembre(18) }),
      chantier({ titre: 'Fini dimanche', avancement: 100, fin: decembre(20) }),
      chantier({ titre: 'Demain', avancement: 0, fin: decembre(24) }),
    )
    expect(lignes.map((l) => l.querySelector('.due b')?.getAttribute('title'))).toEqual([
      "Se termine aujourd'hui", 'En retard de 3 jours ouvrés', 'Délai terminé sans jour de travail perdu', 'Se termine dans 1 jour',
    ])
    expect(lignes.map((l) => l.querySelector('.due b')?.className)).toEqual(['dz-soon', 'dz-late', 'dz-soon', 'dz-soon'])
    expect(styles(lignes.map((l) => l.querySelector('.meter i')!), 'width')).toEqual(['40%', '100%', '100%', '0%'])
    expect(lignes.map((l) => l.querySelector('.prog b')?.textContent)).toEqual(['40%', '100%', '100%', '0%'])
    // Rouge pour le seul retard : barre, titre, et un triangle collé à son dernier mot.
    expect(lignes.map((l) => l.querySelector('.prog')?.className)).toEqual(['prog', 'prog av-r', 'prog', 'prog'])
    expect(lignes.map((l) => l.querySelectorAll('.late, svg').length)).toEqual([0, 2, 0, 0])
    expect(lignes[1].querySelector('.nw')).toHaveTextContent('refaire')
    expect(lignes[1].querySelector('.nw svg')).not.toBeNull()
  })
})

describe('planning de la semaine', () => {
  const SEMAINE: EvenementSemaine[] = [
    { jour: '2026-12-21', genre: 'debut', titre: 'Muret' }, { jour: '2026-12-23', genre: 'rendez-vous', titre: 'Visite' },
    { jour: '2026-12-23', genre: 'fin', titre: 'Toiture' }, { jour: '2026-12-27', genre: 'rendez-vous', titre: 'Astreinte' },
  ]

  it.each([
    ['fr', ['Lun Démarrage : Muret', 'Mer Visite', 'Mer Livraison : Toiture', 'Dim Astreinte']],
    ['pt', ['Seg Arranque: Muret', 'Qua Visite', 'Qua Entrega: Toiture', 'Dom Astreinte']],
  ])('en %s : chaque jour a sa couleur, aujourd’hui est marqué', (locale, attendues) => {
    etat.locale = locale
    const { container } = render(<PlanningDeLaSemaine semaine={SEMAINE} aujourdhui={AUJOURDHUI} vers="gantt" aller={vi.fn()} />)
    const lignes = [...container.querySelectorAll('.pl')]
    expect(lignes.map((l) => [...l.children].map((c) => c.textContent?.replace(/\s/g, ' ')).join(' '))).toEqual(attendues)
    expect(lignes.map((l) => l.querySelector('.dp')?.className)).toEqual(['dp d0', 'dp d2 hoje', 'dp d2 hoje', 'dp d6'])
  })
})
