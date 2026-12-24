/** Cartes chiffrées des écrans de liste (barres, anneau), métier d'un intitulé et pastille aux initiales. */
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { BrickWall, HardHat, Zap } from 'lucide-react'
import { Avatar, initiales } from '@/components/dashboard/final/commun/Avatar'
import { CarteAnneau } from '@/components/dashboard/final/commun/CarteAnneau'
import { CarteBarres } from '@/components/dashboard/final/commun/CarteBarres'
import { metierDe } from '@/components/dashboard/final/commun/metiers'

const BARRES = [
  { cle: 'a', icone: BrickWall, teinte: 'a', libelle: 'Muros', precision: '2 orçamentos', texte: '80 €', valeur: 80 },
  { cle: 'b', icone: Zap, teinte: 'y', libelle: 'Luz', precision: '1 orçamento', texte: '20 €', valeur: 20 },
  { cle: 'c', icone: HardHat, teinte: 'y', libelle: 'Outros', precision: '1 orçamento', texte: '0 €', valeur: 0 },
] as const

describe('CarteBarres', () => {
  const largeurs = (racine: HTMLElement) => [...racine.querySelectorAll<HTMLElement>('.bh-b i')].map((barre) => barre.style.width)

  it('la plus grande valeur remplit la barre ; une valeur nulle garde un trait', () => {
    const { container } = render(<CarteBarres titre="Montante" sousTitre="Sem IVA" barres={BARRES} />)
    expect(largeurs(container)).toEqual(['100%', '25%', '1.5%'])
    expect(container.querySelector('.card')).toHaveClass('es-bh', { exact: false })
    expect(container.querySelector('.card-h')?.innerHTML).toBe('<div><h2 class="card-t strong">Montante</h2><p class="cap">Sem IVA</p></div>')
    expect(screen.getAllByRole('listitem').map((ligne) => ligne.textContent)).toEqual(['Muros2 orçamentos80 €', 'Luz1 orçamento20 €', 'Outros1 orçamento0 €'])
  })

  it('en pourcentage : la barre pleine vaut 100', () => {
    const { container } = render(<CarteBarres titre="Calendário" barres={BARRES} surCent />)
    expect(largeurs(container)).toEqual(['80%', '20%', '1.5%'])
    expect(container.querySelector('.card')).toHaveClass('cem')
    expect(container.querySelector('.cap')).toBeNull()
  })

  it('la ligne montrée du doigt ressort, les autres s’effacent', () => {
    const { container } = render(<CarteBarres titre="Montante" barres={BARRES} />)
    const [, deuxieme] = screen.getAllByRole('listitem')
    fireEvent.pointerEnter(deuxieme)
    expect([container.querySelector('.card')?.className, deuxieme.className]).toEqual(['card es-bh hov', 'tom-y ax-h'])
    fireEvent.pointerLeave(deuxieme)
    expect(container.querySelector('.hov, .ax-h')).toBeNull()
  })
})

describe('CarteAnneau', () => {
  const PARTS = [
    { cle: 'pedida', libelle: 'Pedida', texte: '75 €', couleur: '#111', valeur: 75 },
    { cle: 'curso', libelle: 'Em curso', texte: '25 €', couleur: '#222', valeur: 25 },
  ]
  const tour = 2 * Math.PI * 46
  const traits = (racine: HTMLElement) => [...racine.querySelectorAll('.sg')].map((s) => [s.getAttribute('stroke-dasharray'), s.getAttribute('stroke-dashoffset')])

  it('une part par segment, à la suite, et sa part du total dans la légende', () => {
    const { container } = render(<CarteAnneau titre="Por estado" parts={PARTS} total="100 €" legende="retidos" />)
    expect(traits(container)).toEqual([[`${(tour * 0.75 - 2.4).toFixed(2)} ${tour.toFixed(2)}`, '0.00'], [`${(tour * 0.25 - 2.4).toFixed(2)} ${tour.toFixed(2)}`, (-tour * 0.75).toFixed(2)]])
    expect(container.querySelector('.anel-c')?.innerHTML).toBe('<b>100 €</b><small>retidos</small>')
    expect(screen.getAllByRole('listitem').map((ligne) => ligne.textContent)).toEqual(['Pedida75 €75\u00a0%', 'Em curso25 €25\u00a0%'])
  })

  it('une seule part : l’anneau est fermé ; aucune valeur : pas de division par zéro', () => {
    const { container, rerender } = render(<CarteAnneau titre="Por estado" parts={PARTS.slice(0, 1)} total="75 €" legende="retidos" />)
    expect(traits(container)).toEqual([[`${tour.toFixed(2)} ${tour.toFixed(2)}`, '0.00']])
    rerender(<CarteAnneau titre="Por estado" parts={[{ ...PARTS[0], valeur: 0 }]} total="0 €" legende="retidos" />)
    expect([traits(container)[0][0], screen.getByRole('listitem').textContent]).toEqual([`0.60 ${tour.toFixed(2)}`, 'Pedida75 €0\u00a0%'])
  })

  it('un segment et sa ligne ressortent ensemble', () => {
    const { container } = render(<CarteAnneau titre="Por estado" parts={PARTS} total="100 €" legende="retidos" />)
    const montres = () => [...container.querySelectorAll<HTMLElement>('.ax-h')].map((e) => [e.tagName.toLowerCase(), e.dataset.k])
    fireEvent.pointerEnter(container.querySelectorAll('.sg')[1])
    expect(montres()).toEqual([['circle', '1'], ['li', '1']])
    fireEvent.pointerLeave(container.querySelectorAll('.sg')[1])
    fireEvent.pointerEnter(screen.getAllByRole('listitem')[0])
    expect([montres(), container.querySelector('.card')?.className]).toEqual([[['circle', '0'], ['li', '0']], 'card es-an hov'])
  })
})

describe('metierDe', () => {
  const famille = (intitule: string) => metierDe(intitule).famille

  it.each([
    ['g', ['Impermeabilização do terraço', 'Étanchéité du toit-terrasse', 'Traitement de l’humidité']],
    ['v', ['Isolamento pelo exterior', 'ITE maison', 'Faux plafond et cloisons', 'Remplacement de deux portes', 'Pavimento em carvalho', 'Teto falso']],
    ['p', ['Casa de banho da suite', 'Salle d’eau du RDC', 'Peinture de façade', 'Pintura do muro']],
    ['t', ['Telhado e caleiras', 'Réfection de toiture', 'Pose de gouttières']],
    ['a', ['Reabilitação de fachada', 'Ravalement', 'Muro de suporte', 'Gros œuvre et maçonnerie', 'Mur de clôture']],
    ['y', ['Quadro elétrico', 'Mise aux normes électriques', 'Éclairage de la cour']],
    ['b', ['Canalização do prédio', 'Plomberie', 'Rede de água']],
    ['m', ['Remodelação de loja', 'Rénovation complète', 'Aménagement de combles']],
    ['autres', ['', 'Moradia em banda', 'Gabinete do arquiteto', 'Maison individuelle', 'Émurienne', 'Reportée']],
  ] as const)('famille %s', (attendue, intitules) => {
    expect(intitules.map((intitule) => [intitule, famille(intitule)])).toEqual(intitules.map((intitule) => [intitule, attendue]))
  })

  it('le premier métier reconnu donne l’icône ; aucun : le casque', () => {
    expect([metierDe('Muro'), metierDe('Moradia')]).toEqual([{ icone: BrickWall, teinte: 'a', famille: 'a' }, { icone: HardHat, teinte: 'y', famille: 'autres' }])
  })
})

describe('Avatar', () => {
  it('deux initiales, sans les petits mots ni la ponctuation', () => {
    expect(['Ana et Rui de Sousa', 'Élodie', 'Jean-Paul Dias', '(Antiga) Oficina', '', 'Condomínio do Prédio 12'].map(initiales)).toEqual(['AR', 'É', 'JD', 'AO', '', 'CP'])
  })

  it('un nom garde sa couleur ; les initiales ne sont pas lues en plus du nom', () => {
    const { container } = render(<><Avatar nom="Ana Dias" className="mg-av" /><Avatar nom="Ana Dias" /><Avatar nom="Eva Dias" /></>)
    const [a, b, c] = container.querySelectorAll<HTMLElement>('.av')
    expect([a.className, a.getAttribute('aria-hidden'), a.style.background === b.style.background, a.style.background === c.style.background]).toEqual(['av mg-av', 'true', true, false])
  })
})
