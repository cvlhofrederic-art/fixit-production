/**
 * Carte, barre d'outils, étiquettes et état vide du design final (écrans de l'espace BTP) : la recherche, les filtres et
 * leur rangée qui défile au téléphone, la couleur de chaque étiquette, le message d'une liste vide.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { StrictMode, useState, type ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import {
  Bath, BrickWall, Building, Clock, DoorOpen, Drill, Droplets, Grid3x3, Hammer, House, Layers, PaintRoller, Pencil, Pipette, Sofa,
  Umbrella, Zap,
} from 'lucide-react'

const etat = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))

import { BarreOutils, Filtres, Recherche, type Filtre } from '@/components/dashboard/final/commun/BarreOutils'
import { Carte } from '@/components/dashboard/final/commun/Carte'
import { EtatVide } from '@/components/dashboard/final/commun/EtatVide'
import {
  BoutonAction, Categorie, Compteur, Contrat, Echeance, EtiquetteChantier, Role, Statut, Tuile, urgenceDe,
  type TeinteTuile, type TonStatut, type TypeDeContrat,
} from '@/components/dashboard/final/commun/Etiquettes'

/** Classes que la feuille du design final habille, avec leur point. */
const HABILLEES = new Set(readFileSync(join(process.cwd(), 'app/(commun)/pro/dashboard/vitfix-pro.css'), 'utf8').match(/\.[a-z][\w-]*/gi))
const classesDe = (racine: ParentNode) => [...racine.querySelectorAll('*')].flatMap((e) => [...e.classList])

beforeEach(() => { etat.locale = 'fr' })
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('carte', () => {
  it('porte son titre, seul ou avec une phrase ; à droite, ce qui agit sur elle', () => {
    const { container, rerender } = render(<Carte titre="Chantiers" className="a-obras" droite={<a href="/x">Tout voir</a>}><p>Contenu</p></Carte>)
    expect(container.innerHTML).toBe('<article class="card a-obras"><div class="card-h"><h2 class="card-t">Chantiers</h2><a href="/x">Tout voir</a></div><p>Contenu</p></article>')
    rerender(<Carte titre="Chantiers" fort sousTitre="Depuis juin" />)
    expect(container.innerHTML).toBe('<article class="card"><div class="card-h"><div><h2 class="card-t strong">Chantiers</h2><p class="cap">Depuis juin</p></div></div></article>')
  })
})

describe('recherche', () => {
  function Ecran({ surFrappe }: Readonly<{ surFrappe: (valeur: string) => void }>) {
    const [valeur, setValeur] = useState('')
    return (
      <BarreOutils>
        <Recherche
          libelle="Rechercher un client" invite="Nom, ville…" valeur={valeur}
          onChanger={(v) => { surFrappe(v); setValeur(v.toUpperCase()) }}
        />
        <button type="button">Nouveau client</button>
      </BarreOutils>
    )
  }

  it('a un nom pour les lecteurs d’écran, une invite, et rend chaque frappe à l’écran, qui garde la main sur la valeur', () => {
    const surFrappe = vi.fn()
    render(<Ecran surFrappe={surFrappe} />)
    const champ = screen.getByRole('searchbox', { name: 'Rechercher un client' })
    expect(champ).toHaveAttribute('placeholder', 'Nom, ville…')

    fireEvent.change(champ, { target: { value: 'client a' } })
    expect(surFrappe).toHaveBeenCalledWith('client a')
    expect(champ).toHaveValue('CLIENT A')
  })

  it('Entrée n’envoie pas la fenêtre où l’on cherche', () => {
    render(<Ecran surFrappe={vi.fn()} />)
    const champ = screen.getByRole('searchbox')
    expect(fireEvent.keyDown(champ, { key: 'Enter' })).toBe(false)
    expect(fireEvent.keyDown(champ, { key: 'e' })).toBe(true)
  })
})

const FILTRES: readonly Filtre<string>[] = Array.from({ length: 8 }, (_, i) => ({ id: `f${i}`, libelle: `Filtre ${i}`, nombre: i * 10 }))

function Rangee({ choix = FILTRES, depart = 'f1' }: Readonly<{ choix?: readonly Filtre<string>[]; depart?: string }>) {
  const [actif, setActif] = useState(depart)
  return <Filtres libelle="Filtrer les clients" choix={choix} actif={actif} onChoisir={setActif} />
}
const rangee = () => screen.getByRole('group', { name: 'Filtrer les clients' })
const filtre = (nom: string) => within(rangee()).getByRole('button', { name: nom })

describe('filtres', () => {
  it('forment un groupe nommé où un seul filtre est choisi ; le nombre se lit avec le libellé', () => {
    render(<Rangee />)
    expect(within(rangee()).getAllByRole('button', { pressed: true })).toEqual([filtre('Filtre 1 10')])

    fireEvent.click(filtre('Filtre 4 40'))
    expect(within(rangee()).getAllByRole('button', { pressed: true })).toEqual([filtre('Filtre 4 40')])
  })

  it('n’avancent que si l’écran accepte le choix', () => {
    const surChoix = vi.fn()
    render(<Filtres libelle="Filtrer les clients" choix={FILTRES} actif="f0" onChoisir={surChoix} />)
    fireEvent.click(filtre('Filtre 2 20'))
    expect(surChoix).toHaveBeenCalledWith('f2')
    expect(filtre('Filtre 0 0')).toHaveAttribute('aria-pressed', 'true')
    expect(filtre('Filtre 2 20')).toHaveAttribute('aria-pressed', 'false')
  })

  it('un filtre qui ne laisse rien voir montre son zéro comme un autre nombre', () => {
    render(<Rangee />)
    expect(within(filtre('Filtre 0 0')).getByText('0').tagName).toBe(within(filtre('Filtre 1 10')).getByText('10').tagName)
  })

  it('se passent de nombre, ou en séparent les milliers, et donnent le nom complet d’un libellé coupé', () => {
    render(<Rangee choix={[{ id: 'f1', libelle: 'Chantier A', titre: 'Chantier A, rue des Essais' }, { id: 'f2', libelle: 'Factures', nombre: 1234 }]} />)
    expect(filtre('Chantier A')).toHaveAttribute('title', 'Chantier A, rue des Essais')
    expect(filtre('Factures 1\u202f234')).toBeInTheDocument()
  })

  it('restent en place, sans répondre, pour un compte qui ne peut rien changer', () => {
    render(<Rangee choix={FILTRES.map((f) => ({ ...f, desactive: true }))} />)
    fireEvent.click(filtre('Filtre 4 40'))
    expect(within(rangee()).getAllByRole('button', { pressed: true })).toEqual([filtre('Filtre 1 10')])
  })
})

/** Rangée de 300 px de large où chaque filtre en prend 110 : 880 px au total, comme sur un téléphone. */
function simulerTelephone() {
  const ecran = {
    largeur: 300,
    /** Décalage donné aux filtres par un glissement en cours. */
    enRoute: 0,
    /** Un élément observé change de taille : la rangée, ou un filtre quand sa police arrive. */
    redimensionner: () => { act(() => { observateurs.forEach((prevenir) => { prevenir() }) }) },
  }
  const observateurs = new Set<() => void>()
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly prevenir: () => void) {}
    observe() { observateurs.add(this.prevenir) }
    disconnect() { observateurs.delete(this.prevenir) }
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const rangee = this.matches('.chip') ? this.parentElement : null
    const x = rangee ? [...rangee.querySelectorAll('.chip')].indexOf(this) * 110 - rangee.scrollLeft + ecran.enRoute : 0
    return new DOMRect(x, 0, rangee ? 110 : ecran.largeur, 34)
  })
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.chip') ? [...(this.parentElement?.querySelectorAll('.chip') ?? [])].indexOf(this) * 110 : 0
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.chip') ? 110 : ecran.largeur
  })
  // jsdom accepte n'importe quel défilement ; un navigateur s'arrête aux deux bouts.
  const defilements = new WeakMap<Element, number>()
  vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockImplementation(function (this: Element) { return defilements.get(this) ?? 0 })
  vi.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation(function (this: Element, x: number) {
    defilements.set(this, Math.max(0, Math.min(x, this.scrollWidth - this.clientWidth)))
  })
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => ecran.largeur)
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
    return this.querySelectorAll('.chip').length * 110
  })
  return ecran
}

describe('filtres au téléphone', () => {
  it('le choix vient au milieu de la rangée, dès l’ouverture puis à chaque clic', () => {
    simulerTelephone()
    render(<Rangee depart="f3" />)
    expect(rangee().scrollLeft).toBe(3 * 110 - 95)
    fireEvent.click(filtre('Filtre 5 50'))
    expect(rangee().scrollLeft).toBe(5 * 110 - 95)
  })

  it('un fondu à droite dit qu’il reste des filtres ; il disparaît au bout, et quand tout tient', () => {
    const ecran = simulerTelephone()
    render(<Rangee />)
    expect(rangee()).toHaveClass('ax-scr')

    rangee().scrollLeft = 880 - 300
    fireEvent.scroll(rangee())
    expect(rangee()).not.toHaveClass('ax-scr')

    rangee().scrollLeft = 0
    fireEvent.scroll(rangee())
    expect(rangee()).toHaveClass('ax-scr')

    ecran.largeur = 1000
    ecran.redimensionner()
    expect(rangee()).not.toHaveClass('ax-scr')
  })

  it('téléphone tourné : le choix revient au milieu ; police arrivée en retard : le défilement fait à la main reste', () => {
    const ecran = simulerTelephone()
    render(<Rangee depart="f5" />)
    ecran.largeur = 200
    ecran.redimensionner()
    expect(rangee().scrollLeft).toBe(5 * 110 - 45)

    rangee().scrollLeft = 20
    ecran.redimensionner()
    expect(rangee().scrollLeft).toBe(20)
  })

  it('ne suit plus rien une fois retirée de l’écran', () => {
    const ecran = simulerTelephone()
    const { unmount } = render(<Rangee />)
    const ancienne = rangee()
    unmount()
    ancienne.classList.remove('ax-scr')
    ecran.redimensionner()
    expect(ancienne).not.toHaveClass('ax-scr')
  })

  describe('avec animations', () => {
    let trajets: { cible: Element; depart: unknown; arriver: () => void; cancel: () => void }[] = []
    const desFiltres = () => trajets.filter(({ cible }) => cible.matches('.chip'))

    beforeEach(() => {
      trajets = []
      // jsdom ne sait pas animer : on note ce qui part, et on décide de l'arrivée.
      Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        value(this: Element, etapes: Keyframe[]) {
          const fin = new EventTarget()
          const cancel = vi.fn()
          trajets.push({ cible: this, depart: etapes[0]?.transform, arriver: () => { fin.dispatchEvent(new Event('finish')) }, cancel })
          return Object.assign(fin, { finished: Promise.resolve(), cancel })
        },
      })
    })
    afterEach(() => { Reflect.deleteProperty(Element.prototype, 'animate') })

    it('rien ne bouge à l’ouverture ; ensuite toute la rangée glisse depuis son ancienne place', () => {
      simulerTelephone()
      render(<Rangee depart="f2" />, { wrapper: StrictMode })
      expect(trajets).toHaveLength(0)

      fireEvent.click(filtre('Filtre 5 50'))
      expect(desFiltres()).toHaveLength(FILTRES.length)
      expect(new Set(desFiltres().map(({ depart }) => depart))).toEqual(new Set(['translateX(330px)']))
    })

    it('le fondu se règle à l’arrivée : en route, la rangée paraît plus longue', () => {
      simulerTelephone()
      render(<Rangee depart="f2" />)
      fireEvent.click(filtre('Filtre 5 50'))
      rangee().scrollLeft = 880 - 300
      expect(rangee()).toHaveClass('ax-scr')
      desFiltres()[0]?.arriver()
      expect(rangee()).not.toHaveClass('ax-scr')
    })

    it('deux choix rapprochés : la rangée repart d’où on la voit, sans saut', () => {
      const ecran = simulerTelephone()
      render(<Rangee depart="f0" />)
      fireEvent.click(filtre('Filtre 4 40')) // la rangée avance de 345 px
      const premiers = desFiltres()
      premiers.forEach(({ cancel }) => { vi.mocked(cancel).mockImplementation(() => { ecran.enRoute = 0 }) })
      ecran.enRoute = 200 // il lui en reste 200 à parcourir quand le second clic arrive
      trajets = []

      fireEvent.click(filtre('Filtre 5 50')) // 110 px de plus
      for (const { cancel } of premiers) expect(cancel).toHaveBeenCalledTimes(1)
      expect(new Set(desFiltres().map(({ depart }) => depart))).toEqual(new Set(['translateX(310px)']))
    })

    it('la pastille prend la couleur du filtre choisi, pas celle qu’il a encore au début de son fondu', () => {
      simulerTelephone()
      render(<Rangee depart="f0" />)
      const lire = window.getComputedStyle.bind(window)
      vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
        const style = lire(element)
        if (!element.matches('.chip')) return style
        const couleur = (element as HTMLElement).style.transition === 'none' ? 'rgb(1, 2, 3)' : 'rgb(255, 255, 255)'
        return new Proxy(style, { get: (cible, cle) => (cle === 'backgroundColor' ? couleur : Reflect.get(cible, cle)) })
      })
      fireEvent.click(filtre('Filtre 4 40'))
      expect(rangee().querySelector<HTMLElement>('.ax-th')?.style.background).toBe('rgb(1, 2, 3)')
      expect(filtre('Filtre 4 40').style.transition).toBe('')
    })

    it('rien ne glisse depuis un filtre qui a quitté la liste, ni quand le système réduit les animations', () => {
      simulerTelephone()
      const rendu = (choix: readonly Filtre<string>[], actif: string) =>
        <Filtres libelle="Filtrer les clients" choix={choix} actif={actif} onChoisir={vi.fn()} />
      const { rerender } = render(rendu(FILTRES, 'f1'))
      rerender(rendu(FILTRES.slice(2), 'f6'))
      expect(trajets).toHaveLength(0)

      vi.stubGlobal('matchMedia', () => ({ matches: true }))
      rerender(rendu(FILTRES.slice(2), 'f3'))
      expect(filtre('Filtre 3 30')).toHaveAttribute('aria-pressed', 'true')
      expect(trajets).toHaveLength(0)
    })
  })
})

describe('échéances', () => {
  it.each([
    [-1, 'late'], [0, 'soon'], [7, 'soon'], [8, 'mid'], [21, 'mid'], [22, 'ok'],
  ] as const)('à %i jours : %s', (jours, urgence) => {
    expect(urgenceDe(jours)).toBe(urgence)
  })

  it('un chantier n’est en retard que s’il a perdu un jour de travail', () => {
    render(<><Echeance jours={-1} retard={false}>samedi</Echeance><Echeance jours={-3} retard>jeudi</Echeance></>)
    expect(screen.getByText('samedi')).toHaveClass('dz-soon')
    expect(screen.getByText('jeudi')).toHaveClass('dz-late')
  })

  it('une date réglée n’alerte plus, même passée', () => {
    render(<Echeance jours={-40} reglee titre="Terminé il y a 40 jours">12/01</Echeance>)
    expect(screen.getByText('12/01')).toHaveClass('dz-done', { exact: true })
    expect(screen.getByTitle('Terminé il y a 40 jours')).toHaveTextContent('12/01')
  })

  it('ce que dit la bulle au survol est aussi écrit pour un lecteur d’écran et sur un téléphone ; rien à dire, rien d’écrit', () => {
    const { container, rerender } = render(<Echeance jours={-3} retard titre="En retard de 3 jours ouvrés">18/12</Echeance>)
    expect(container.querySelector('.due > .ax-sr')).toHaveTextContent('· En retard de 3 jours ouvrés')
    rerender(<Echeance jours={5}>18/12</Echeance>)
    expect(container.querySelector('.due')).toHaveTextContent(/^18\/12$/)
  })
})

describe('autres étiquettes', () => {
  const classeDe = (element: ReactElement) => render(element).container.firstElementChild?.className

  it('un rôle a la même couleur dans un compte et dans une fiche d’employé, et chaque rôle a la sienne', () => {
    expect(classeDe(<Role type="CHEF_CHANTIER">A</Role>)).toBe(classeDe(<Role type="chef_chantier">A</Role>))
    const roles = ['GERANT', 'CONDUCTEUR_TRAVAUX', 'CHEF_CHANTIER', 'SECRETAIRE', 'COMPTABLE', 'OUVRIER'] as const
    expect(new Set(roles.map((type) => classeDe(<Role type={type}>A</Role>))).size).toBe(roles.length)
  })

  it('un associé-gérant ne se confond pas avec un indépendant', () => {
    expect(classeDe(<Contrat type="gerant">A</Contrat>)).not.toBe(classeDe(<Contrat type="independant">A</Contrat>))
  })

  it('l’étiquette d’un chantier porte sa couleur et s’ouvre d’un clic', () => {
    const ouvrir = vi.fn()
    render(<EtiquetteChantier couleur="#123456" titre="Chantier A, rue des Essais" onClick={ouvrir}>Chantier A</EtiquetteChantier>)
    const etiquette = screen.getByRole('button', { name: 'Chantier A' })
    expect(etiquette.style.getPropertyValue('--co')).toBe('#123456')
    expect(etiquette).toHaveAttribute('title', 'Chantier A, rue des Essais')
    fireEvent.click(etiquette)
    expect(ouvrir).toHaveBeenCalledTimes(1)
  })

  it('un bouton d’action dit ce qu’il fait, et sur quoi', () => {
    const modifier = vi.fn()
    render(
      <>
        <BoutonAction icone={Pencil} libelle="Modifier" objet="Client A" onClick={modifier} />
        <BoutonAction icone={Pencil} libelle="Envoyer" disabled onClick={modifier} />
      </>,
    )
    const bouton = screen.getByRole('button', { name: 'Modifier Client A' })
    expect(bouton).toHaveAttribute('title', 'Modifier')
    fireEvent.click(bouton)
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(modifier).toHaveBeenCalledTimes(1)
  })

  it('chaque variante est habillée par la feuille du design', () => {
    const tons: TonStatut[] = ['ok', 'info', 'warn', 'bad', 'yel', 'mute']
    const contrats: TypeDeContrat[] = ['cdi', 'cdd', 'interim', 'apprenti', 'stage', 'independant', 'gerant']
    // `r` n'est habillée que dans certains contextes (voir TeinteTuile).
    const teintes: TeinteTuile[] = ['a', 'b', 'g', 'm', 'p', 't', 'v', 'y']
    const familles = ['amber', 'blue', 'green', 'grey', 'pink', 'teal', 'violet', 'yellow'] as const
    const roles = ['gerant', 'conducteur_travaux', 'chef_chantier', 'secretaire', 'comptable', 'ouvrier'] as const
    const rangees = [undefined, 'pg-cs', 'es-fs', 'lotes', 'fo-chips', 'pf-zm'] as const
    const recherches = [undefined, 'oc-q', 'mk-q'] as const
    const barres = [undefined, 'bo-tb', 'mk-f', 'pg-esc'] as const
    const { container } = render(
      <>
        {tons.map((ton) => <Statut key={ton} ton={ton} icone={Clock}>État</Statut>)}
        {[-1, 0, 10, 30].map((jours) => <Echeance key={jours} jours={jours}>date</Echeance>)}
        <Echeance jours={0} reglee>date</Echeance>
        {familles.map((teinte) => <Categorie key={teinte} teinte={teinte}>Type</Categorie>)}
        {roles.map((type) => <Role key={type} type={type}>Rôle</Role>)}
        {contrats.map((type) => <Contrat key={type} type={type}>Contrat</Contrat>)}
        {teintes.map((teinte) => <Tuile key={teinte} icone={Clock} teinte={teinte} grande />)}
        <Compteur>3</Compteur><Compteur alerte>3</Compteur>
        <EtiquetteChantier couleur="#123456">Chantier A</EtiquetteChantier>
        <BoutonAction icone={Pencil} libelle="Supprimer" danger />
        {rangees.map((classe) => <Filtres key={classe ?? ''} libelle="Filtrer" choix={FILTRES} actif="f0" onChoisir={vi.fn()} classe={classe} />)}
        {recherches.map((classe) => <Recherche key={classe ?? ''} libelle="Rechercher" invite="" valeur="" onChanger={vi.fn()} classe={classe} />)}
        {barres.map((classe) => <BarreOutils key={classe ?? ''} classe={classe}>Outils</BarreOutils>)}
        <EtatVide icone={Clock} phrase="Phrase" /><EtatVide carte />
      </>,
    )
    expect(classesDe(container).filter((classe) => !classe.startsWith('lucide') && !HABILLEES.has(`.${classe}`))).toEqual([])
  })

  it('sans teinte, la feuille reconnaît l’icône de chaque corps d’état', () => {
    const corps = [
      Bath, BrickWall, Building, DoorOpen, Drill, Droplets, Grid3x3, Hammer, House, Layers, PaintRoller, Pipette, Sofa, Umbrella, Zap,
    ]
    for (const icone of corps) {
      const { container } = render(<Tuile icone={icone} />)
      expect(classesDe(container).some((classe) => classe.startsWith('lucide-') && HABILLEES.has(`.${classe}`))).toBe(true)
    }
  })
})

describe('état vide', () => {
  it.each([['fr', 'Aucun résultat.'], ['pt', 'Nenhum resultado.']])('sans titre, en %s : « %s »', (locale, texte) => {
    etat.locale = locale
    render(<EtatVide />)
    // Annoncé pendant la frappe d'une recherche.
    expect(screen.getByRole('status')).toHaveTextContent(texte)
  })

  it('dit pourquoi la liste est vide, et propose de la commencer', () => {
    const creer = vi.fn()
    render(
      <EtatVide icone={Clock} titre="Aucune heure saisie" phrase="Les heures de l’équipe arrivent ici.">
        <button type="button" onClick={creer}>Saisir des heures</button>
      </EtatVide>,
    )
    expect(screen.queryByText('Aucun résultat.')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByText('Aucune heure saisie')).toBeInTheDocument()
    expect(screen.getByText('Les heures de l’équipe arrivent ici.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Saisir des heures' }))
    expect(creer).toHaveBeenCalledTimes(1)
  })
})
