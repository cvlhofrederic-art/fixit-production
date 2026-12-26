/**
 * Cadre d'écran, indicateurs, mini graphiques et onglets du design final (components/dashboard/final/commun) : ce que lit
 * et ouvre l'utilisateur. L'allure est comparée à la maquette, en images. jsdom ne met rien en page : les places sont
 * simulées.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { HardHat } from 'lucide-react'

const etat = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))

import { EcranFinal, EnTeteEcran, LienEcran } from '@/components/dashboard/final/commun/EcranFinal'
import { Indicateur, RangeeIndicateurs } from '@/components/dashboard/final/commun/Indicateurs'
import MiniGraphique, { miniGraphiqueVide, type DonneesMiniGraphique } from '@/components/dashboard/final/commun/MiniGraphique'
import { Onglets } from '@/components/dashboard/final/commun/Onglets'

/** Chaque élément d'un graphique fait 10 px de large, l'un après l'autre. */
const poserLesElements = () => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
  const rang = this.parentElement ? [...this.parentElement.children].indexOf(this) : 0
  return this.classList.contains('kx') ? new DOMRect(0, 0, 100, 40) : new DOMRect(rang * 10, 0, 10, 40)
})
const graphique = (donnees: DonneesMiniGraphique, plus: Partial<Parameters<typeof MiniGraphique>[0]> = {}) => {
  const { container } = render(<MiniGraphique donnees={donnees} teinte="y" {...plus} />)
  return container.querySelector<HTMLElement>('.kx')!
}

beforeEach(() => { etat.locale = 'fr' })
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('LienEcran', () => {
  it('change d’écran sans recharger la page ; Ctrl, Maj ou le clic du milieu ouvrent un onglet', () => {
    const aller = vi.fn()
    render(<LienEcran vers="chantiers" aller={aller}>Chantiers</LienEcran>)
    const lien = screen.getByRole('link', { name: 'Chantiers' })
    expect(lien).toHaveAttribute('href', '/fr/pro/dashboard/?p=chantiers')
    expect(fireEvent.click(lien, { ctrlKey: true })).toBe(true)
    expect(fireEvent.click(lien, { shiftKey: true })).toBe(true)
    expect(fireEvent.click(lien, { button: 1 })).toBe(true)
    expect(aller).not.toHaveBeenCalled()
    expect(fireEvent.click(lien)).toBe(false)
    expect(aller).toHaveBeenCalledWith('chantiers')
  })

  it('l’accueil n’a pas de section dans son adresse, la langue reste', () => {
    etat.locale = 'pt'
    render(<LienEcran vers="home" aller={vi.fn()}>Painel</LienEcran>)
    expect(screen.getByRole('link')).toHaveAttribute('href', '/pt/pro/dashboard/')
  })
})

describe('EnTeteEcran', () => {
  it('fil, titre, sous-titre et boutons ; « Lecture seule » dans les deux langues', () => {
    const aller = vi.fn()
    const { container, rerender } = render(<EcranFinal><EnTeteEcran titre="Chantiers" sousTitre="3 chantiers" rubrique="Chantiers et équipes" aller={aller} actions={<button type="button">Nouveau</button>} /></EcranFinal>)
    // Les trois niveaux d'où part toute la feuille du design.
    expect(container.querySelector('.vfx > .vfx-main > .wrap.view > .page-head.mod')).not.toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'Tableau de bord' }))
    expect(aller).toHaveBeenCalledWith('home')
    expect(screen.getByRole('heading', { level: 1, name: 'Chantiers' })).toBeInTheDocument()
    expect(screen.queryByText('Lecture seule')).toBeNull()

    rerender(<EnTeteEcran titre="Chantiers" aller={aller} lectureSeule />)
    expect(screen.getByText('Lecture seule')).toBeInTheDocument()
    expect(container.querySelector('.crumb, .actions, .mod')).toBeNull()
    etat.locale = 'pt'
    rerender(<EnTeteEcran titre="Obras" aller={aller} lectureSeule />)
    expect(screen.getByText('Só leitura')).toBeInTheDocument()
  })

  it('une vue ouverte depuis une liste : le fil y ramène par son propre chemin', () => {
    const [aller, revenir] = [vi.fn(), vi.fn()]
    const { container } = render(<EnTeteEcran titre="Lot 1" rubrique="Commercial" aller={aller} parent={{ nom: 'Liste', vers: 'liste', aller: revenir }} />)
    expect(container.querySelector('.crumb')).toHaveTextContent(/^Tableau de bordCommercialListe$/)
    expect(screen.getByRole('link', { name: 'Liste' })).toHaveAttribute('href', '/fr/pro/dashboard/?p=liste')
    fireEvent.click(screen.getByRole('link', { name: 'Liste' }))
    expect([revenir.mock.calls, aller.mock.calls]).toEqual([[['liste']], []])
  })
})

describe('Indicateur', () => {
  it('avec un lien, toute la carte ouvre l’écran ; sans lien, rien n’est cliquable', () => {
    const aller = vi.fn()
    const { rerender } = render(<Indicateur icone={HardHat} libelle="Chantiers actifs" valeur="7" legende="+ 2 en attente" lien={{ vers: 'chantiers', aller }} />)
    fireEvent.click(screen.getByRole('link', { name: /Chantiers actifs.*7.*\+ 2 en attente/ }))
    expect(aller).toHaveBeenCalledWith('chantiers')
    rerender(<Indicateur icone={HardHat} libelle="Chantiers actifs" valeur="7" />)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('donnée absente : grise et neutre, quelle que soit la couleur demandée', () => {
    const { container } = render(<Indicateur icone={HardHat} ton="bad" libelle="Marge" valeur="—" absent />)
    expect(container.querySelector('.kpi-ic')).toHaveClass('k-n')
    expect(screen.getByText('—')).toHaveClass('muted')
  })
})

describe('Indicateur : complément et jauge', () => {
  it('le complément est à côté de la valeur ; la jauge prend la couleur du ton et reste dans ses bornes', () => {
    const { container, rerender } = render(<Indicateur icone={HardHat} ton="ok" libelle="Actifs" valeur="2" complement={<small>/12</small>} jauge={130} />)
    expect(container.querySelector('.kpi-v')?.innerHTML).toBe('<b>2</b><small>/12</small>')
    const jauge = () => [container.querySelector('.kpi-bar')?.className, container.querySelector<HTMLElement>('.meter i')?.style.width]
    expect(jauge()).toEqual(['kpi-bar av-g', '100%'])
    rerender(<Indicateur icone={HardHat} ton="bad" libelle="Actifs" valeur="2" jauge={-4} />)
    expect(jauge()).toEqual(['kpi-bar av-r', '0%'])
    rerender(<Indicateur icone={HardHat} ton="warn" libelle="Actifs" valeur="2" jauge={42.5} />)
    expect(jauge()).toEqual(['kpi-bar av-o', '42.5%'])
    rerender(<Indicateur icone={HardHat} libelle="Actifs" valeur="2" />)
    expect(jauge()).toEqual([undefined, undefined])
  })
})

describe('Indicateur qui ouvre une bulle', () => {
  const fiche = (titre: string) => ({ cle: titre, icone: HardHat, couleur: '#123456', titre })
  const pastilles = { type: 'pastilles', elements: [{ bulle: 'libre' }, { bulle: 'Chantier B', ouvre: 'Chantier B' }] } as const
  const indicateur = (
    <Indicateur
      icone={HardHat} libelle="En cours" valeur="2" fiches={[fiche('Chantier A'), fiche('Chantier B')]}
      graphique={pastilles} contenuDe={(rang) => ({ fiches: [fiche(`Élément ${rang}`)] })}
    />
  )

  it.each([['la pastille', 'En cours'], ['la valeur', '2']])('%s montre tout ce qu’il compte, une fiche après l’autre', (_, nom) => {
    render(indicateur)
    const bouton = screen.getByRole('button', { name: nom, expanded: false })
    fireEvent.keyDown(bouton, { key: 'a' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.keyDown(bouton, { key: 'Enter' })
    expect(screen.getByRole('dialog', { name: 'Chantier A' })).toHaveTextContent(/^En cours1\/2/)
    expect(bouton).toHaveClass('ax-bo')
    expect(bouton).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(bouton)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(bouton).not.toHaveClass('ax-bo')
  })

  it('un élément du mini graphique ouvre sa propre fiche', () => {
    render(indicateur)
    const element = screen.getByRole('button', { name: 'Chantier B' })
    fireEvent.keyDown(element, { key: ' ' })
    expect(screen.getByRole('dialog', { name: 'Élément 1' })).toBeInTheDocument()
    expect(element).toHaveClass('ax-bo')
    expect(screen.getByRole('button', { name: 'En cours', expanded: false })).toBeInTheDocument()
  })

  it('sans fiche à montrer, rien n’est cliquable', () => {
    render(<Indicateur icone={HardHat} libelle="En cours" valeur="0" fiches={[]} graphique={pastilles} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('RangeeIndicateurs', () => {
  it('nommée pour un lecteur d’écran ; plus basse sur un écran de liste', () => {
    const { rerender } = render(<RangeeIndicateurs libelle="Indicateurs"><i /></RangeeIndicateurs>)
    expect(screen.getByRole('region', { name: 'Indicateurs' }).className).toBe('kpis')
    rerender(<RangeeIndicateurs libelle="Indicateurs" classe="rg"><i /></RangeeIndicateurs>)
    expect(screen.getByRole('region', { name: 'Indicateurs' }).className).toBe('kpis rg')
  })

  it('libellés d’une rangée alignés, valeurs réduites ensemble quand la plus longue déborde', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.textContent === 'Libellé sur deux lignes' ? 40 : 20
    })
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) { return this.textContent === '1 347 250 €' ? 200 : 50 })
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(150)
    const { container } = render(
      <RangeeIndicateurs libelle="Indicateurs">
        <style>{'.kpi-v > b { font-size: 32px }'}</style>
        <Indicateur icone={HardHat} libelle="Libellé sur deux lignes" valeur="1 347 250 €" />
        <Indicateur icone={HardHat} libelle="Court" valeur="7" />
      </RangeeIndicateurs>,
    )
    expect(screen.getByRole('region', { name: 'Indicateurs' })).toBeInTheDocument()
    expect([...container.querySelectorAll<HTMLElement>('.kpi-l')].map((l) => l.style.minHeight)).toEqual(['40px', '40px'])
    // 150 px de place pour 200 px de texte : les trois quarts de la taille, pour les deux.
    expect([...container.querySelectorAll<HTMLElement>('.kpi-v>b')].map((v) => v.style.fontSize)).toEqual(['24px', '24px'])
  })
})

describe('RangeeIndicateurs pendant l’entrée des cartes', () => {
  it('deux rangées : chacune s’aligne de son côté, où que soit chaque carte en train de monter', () => {
    const rangDe = (carte: Element) => [...carte.parentElement!.children].indexOf(carte)
    // Chaque carte est à une hauteur différente à l'écran ; seule sa place dans la page dit sa rangée.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return new DOMRect(0, rangDe(this) * 7, 100, 100) })
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) { return rangDe(this) < 2 ? 0 : 200 })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.textContent?.startsWith('Long') ? 40 : 20 })
    const { container } = render(
      <RangeeIndicateurs libelle="Indicateurs">
        {['Court', 'Long A', 'Bref', 'Net'].map((libelle) => <Indicateur key={libelle} icone={HardHat} libelle={libelle} valeur="7" />)}
      </RangeeIndicateurs>,
    )
    expect([...container.querySelectorAll<HTMLElement>('.kpi-l')].map((l) => l.style.minHeight)).toEqual(['40px', '40px', '20px', '20px'])
  })
})

describe('MiniGraphique', () => {
  it('rien à dessiner : aucun graphique', () => {
    const vides: DonneesMiniGraphique[] = [
      { type: 'barres', valeurs: [3], bulle: () => '' }, { type: 'courbe', valeurs: [], bulle: () => '' },
      { type: 'pastilles', elements: [] }, { type: 'cases', elements: [] }, { type: 'parts', elements: [{ valeur: 0, bulle: '' }] },
    ]
    for (const donnees of vides) {
      expect(miniGraphiqueVide(donnees), donnees.type).toBe(true)
      expect(render(<MiniGraphique donnees={donnees} teinte="y" />).container, donnees.type).toBeEmptyDOMElement()
    }
  })

  it('barres : hauteurs en proportion, une valeur petite reste visible, une perte descend sous zéro', () => {
    const barres = [...graphique({ type: 'barres', valeurs: [100, 1, 0, -100], enCours: 0, bulle: () => '' }).querySelectorAll<HTMLElement>('.b')]
    expect(barres.map((b) => b.querySelector('i')!.style.height)).toEqual(['50%', '8%', '4%', '50%'])
    expect(barres.map((b) => b.className)).toEqual(['b on', 'b', 'b', 'b neg'])
  })

  it('barres : tous les mois d’un trimestre se mettent en avant', () => {
    const barres = [...graphique({ type: 'barres', valeurs: [1, 2, 3, 4], enCours: [1, 2], bulle: () => '' }).querySelectorAll('.b')]
    expect(barres.map((b) => b.className)).toEqual(['b', 'b on', 'b on', 'b'])
  })

  it('l’infobulle suit le pointeur et s’efface en gardant son texte ; au doigt, elle reste le temps d’être lue', () => {
    vi.useFakeTimers()
    poserLesElements()
    const kx = graphique({ type: 'barres', valeurs: [4, 5, 6], bulle: (i) => `Mois ${i + 1}` })
    const infobulle = kx.querySelector('.kx-tip')!
    fireEvent.pointerMove(kx, { clientX: 14, clientY: 5 })
    expect(infobulle).toHaveClass('on')
    expect(infobulle).toHaveTextContent('Mois 2')
    fireEvent.pointerLeave(kx, { pointerType: 'mouse' })
    expect(infobulle).not.toHaveClass('on')
    expect(infobulle).toHaveTextContent('Mois 2')

    fireEvent.pointerDown(kx, { clientX: 25, clientY: 5, pointerType: 'touch' })
    fireEvent.pointerLeave(kx, { pointerType: 'touch' })
    expect(infobulle).toHaveClass('on')
    expect(infobulle).toHaveTextContent('Mois 3')
    act(() => { vi.runAllTimers() })
    expect(infobulle).not.toHaveClass('on')
  })

  it.each<[string, DonneesMiniGraphique]>([
    ['barres', { type: 'barres', valeurs: [4, 5, 6], bulle: () => 'Mois' }],
    ['courbe', { type: 'courbe', valeurs: [4, 5, 6], bulle: () => 'Mois' }],
    ['graduations', { type: 'graduations', pourcentage: 40, couleur: 'g', bulle: 'Marge' }],
  ])('%s, téléphone tourné : l’infobulle s’efface, sa place n’est plus la bonne', (_cas, donnees) => {
    const kx = graphique(donnees)
    const infobulle = kx.querySelector('.kx-tip')!
    fireEvent.pointerDown(kx, { clientX: 14, clientY: 5, pointerType: 'touch' })
    expect(infobulle).toHaveClass('on')
    act(() => { globalThis.dispatchEvent(new Event('resize')) })
    expect(infobulle).not.toHaveClass('on')
  })

  it.each(['barres', 'courbe'] as const)('%s, un mois plus ancien arrive : l’infobulle s’efface au lieu de passer à un autre mois', (type) => {
    const donnees = (...valeurs: number[]): DonneesMiniGraphique => ({ type, valeurs, bulle: (i) => `${valeurs[i]} €` })
    const { container, rerender } = render(<MiniGraphique donnees={donnees(4, 5)} teinte="y" />)
    const infobulle = container.querySelector('.kx-tip')!
    fireEvent.pointerMove(container.querySelector('.kx')!, { clientX: 14, clientY: 5 })
    expect(infobulle).toHaveClass('on')
    rerender(<MiniGraphique donnees={donnees(3, 4, 5)} teinte="y" />)
    expect([infobulle.classList.contains('on'), infobulle.textContent]).toEqual([false, ''])
  })

  it('graduations : bornées à l’échelle, objectif placé', () => {
    const traits = (pourcentage: number) => graphique({ type: 'graduations', pourcentage, maximum: 40, objectif: 25, couleur: 'g', bulle: '' })
    const [total] = [traits(400)].map((kx) => kx.querySelectorAll(':scope>i').length)
    expect(traits(400).querySelectorAll('i.on')).toHaveLength(total)
    expect(traits(-5).querySelectorAll('i.on')).toHaveLength(0)
    expect(traits(20).querySelectorAll('i.on')).toHaveLength(total / 2)
    expect(traits(20).querySelector<HTMLElement>('.kx-goal')!.style.left).toBe('62.5%')
  })

  it('parts : une part nulle ne prend pas de place', () => {
    const parts = graphique({ type: 'parts', elements: [{ valeur: 3, bulle: '' }, { valeur: 0, bulle: '' }, { valeur: 1, bulle: '' }] })
    expect([...parts.querySelectorAll<HTMLElement>(':scope>i')].map((i) => i.style.flexGrow)).toEqual(['3', '1'])
  })

  it('courbe : tracée à la largeur de la carte, le dernier point marqué', () => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(106)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(40)
    const kx = graphique({ type: 'courbe', valeurs: [0, 50, 100], bulle: (i) => `v${i}` })
    expect(kx.querySelector('path.l')!.getAttribute('d')).toMatch(/^M0\.0,37\.0C.*100\.0,5\.0$/)
    expect(kx.querySelector<HTMLElement>('.ax-dot')!.style.left).toBe('100px')
  })

  it('une case qui s’ouvre est un bouton : clic, clic juste à côté, Entrée ; les autres ne répondent pas', () => {
    poserLesElements()
    const onOuvrir = vi.fn()
    const kx = graphique({ type: 'cases', elements: [{ couleur: 'y', bulle: 'Lundi', ouvre: 'Voir lundi' }, { bulle: 'Mardi' }] }, { onOuvrir, ouverte: 0 })
    const lundi = screen.getByRole('button', { name: 'Voir lundi', expanded: true })
    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(kx, { clientX: 11, clientY: 5 })
    fireEvent.keyDown(lundi, { key: 'Enter' })
    expect(onOuvrir.mock.calls).toEqual([[0, lundi], [0, lundi]])
    fireEvent.click(kx, { clientX: 18, clientY: 5 })
    fireEvent.keyDown(lundi, { key: 'a' })
    expect(onOuvrir).toHaveBeenCalledTimes(2)
  })

  it('pastilles sur deux rangées : celle que l’on touche s’ouvre, même sous une autre', () => {
    const onOuvrir = vi.fn()
    const elements = ['Chantier A', 'Chantier B'].map((nom) => ({ bulle: nom, ouvre: nom }))
    graphique({ type: 'pastilles', elements }, { onOuvrir }) // sans mise en page, jsdom les empile au même endroit
    const seconde = screen.getByRole('button', { name: 'Chantier B' })
    fireEvent.click(seconde, { clientX: 5, clientY: 25 })
    expect(onOuvrir.mock.calls).toEqual([[1, seconde]])
  })

  it('sans case à ouvrir, le graphique est muet pour un lecteur d’écran : la carte dit déjà le chiffre', () => {
    expect(graphique({ type: 'pastilles', elements: [{ bulle: 'Ana' }] })).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('Onglets', () => {
  const choix = [{ id: 'a', libelle: 'A' }, { id: 'b', libelle: 'B', desactive: true }, { id: 'c', libelle: 'C' }] as const

  it('au clavier : flèches, début et fin, en sautant un onglet désactivé ; un seul arrêt avec Tab', () => {
    const onChoisir = vi.fn()
    render(<Onglets libelle="Vues" choix={choix} actif="a" onChoisir={onChoisir} />)
    const groupe = screen.getByRole('tablist', { name: 'Vues' })
    expect(screen.getAllByRole('tab').map((o) => o.tabIndex)).toEqual([0, -1, -1])
    for (const key of ['ArrowRight', 'ArrowLeft', 'End', 'Home']) fireEvent.keyDown(groupe, { key })
    expect(onChoisir.mock.calls.flat()).toEqual(['c', 'c', 'c', 'a'])
    expect(screen.getByRole('tab', { name: 'A' })).toHaveFocus()
    fireEvent.keyDown(groupe, { key: 'x' })
    // Alt + flèche : la page précédente du navigateur.
    expect(fireEvent.keyDown(groupe, { key: 'ArrowLeft', altKey: true })).toBe(true)
    expect(onChoisir).toHaveBeenCalledTimes(4)
  })

  it('trop larges pour l’écran, les onglets s’estompent à droite jusqu’au bout du défilement', () => {
    render(<Onglets genre="ecran" libelle="Vues" choix={choix} actif="a" onChoisir={vi.fn()} />)
    const groupe = screen.getByRole('tablist')
    expect(groupe).toHaveClass('tog3 se-tabs', { exact: true })
    Object.defineProperties(groupe, { scrollWidth: { value: 500 }, clientWidth: { value: 300 } })
    fireEvent.scroll(groupe)
    expect(groupe).toHaveClass('tog3 se-tabs ax-scr', { exact: true })
    groupe.scrollLeft = 200
    fireEvent.scroll(groupe)
    expect(groupe).toHaveClass('tog3 se-tabs', { exact: true })
  })

  it('dans une fenêtre, rien ne s’estompe : le dernier choix resterait à moitié effacé', () => {
    render(<div className="dlg"><Onglets genre="affichage" libelle="Calcul" choix={choix} actif="a" onChoisir={vi.fn()} /></div>)
    const groupe = screen.getByRole('group', { name: 'Calcul' })
    Object.defineProperties(groupe, { scrollWidth: { value: 170 }, clientWidth: { value: 160 } })
    fireEvent.scroll(groupe)
    expect(groupe).toHaveClass('tog3', { exact: true })
  })

  it('réglage d’affichage : des boutons enfoncés ou non, pas des onglets', () => {
    const onChoisir = vi.fn()
    render(<Onglets genre="affichage" libelle="Affichage" choix={choix} actif="a" onChoisir={onChoisir} />)
    expect(screen.getByRole('group', { name: 'Affichage' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'C', pressed: false }))
    expect(onChoisir).toHaveBeenCalledWith('c')
    expect(screen.getByRole('button', { name: 'A', pressed: true })).toBeInTheDocument()
  })
})
