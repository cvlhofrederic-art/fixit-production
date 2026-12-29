/**
 * Bulle d'information du design final (écrans de l'espace BTP) : ce qui l'ouvre et la ferme, le focus qui entre, reste et
 * revient, les fiches que l'on feuillette, sa place à côté de l'élément cliqué, ses liens. jsdom ne met rien en page : les
 * places et les tailles sont simulées.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { StrictMode, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Flag } from 'lucide-react'

const etat = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))

import { Appeler, fermeUneBulle, useBulle, VoirSurLaCarte, type ContenuBulle, type FicheBulle } from '@/components/dashboard/final/commun/Bulle'
import { Fenetre } from '@/components/dashboard/final/commun/Fenetre'
import MiniGraphique from '@/components/dashboard/final/commun/MiniGraphique'

beforeEach(() => { etat.locale = 'fr' })
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const fiche = (titre: string, reste: Partial<FicheBulle> = {}): FicheBulle => ({ cle: titre, icone: Flag, couleur: '#123456', titre, ...reste })

type Contenu = ContenuBulle & { depart?: number; pointe?: number }

const DEUX_CHANTIERS: Record<string, Contenu> = { 'Chantier A': { fiches: [fiche('Fiche A')] }, 'Chantier B': { fiches: [fiche('Fiche B')] } }

/** Des boutons qui ouvrent chacun leur bulle, comme les pastilles d'un indicateur, dans un écran qui défile. */
function Ecran({ elements = DEUX_CHANTIERS }: Readonly<{ elements?: Record<string, Contenu> }>) {
  const { ouverte, ouvrir, bulle } = useBulle<string>((nom) => elements[nom])
  return (
    <main className="v5-ct vfx-main">
      {Object.entries(elements).map(([nom, contenu]) => (
        <button key={nom} type="button" aria-haspopup="dialog" aria-expanded={ouverte === nom} onClick={(e) => ouvrir(nom, e.currentTarget, contenu)}>{nom}</button>
      ))}
      <button type="button">Ailleurs</button>
      {bulle}
    </main>
  )
}

const bouton = (nom: string) => screen.getByRole('button', { name: nom })
const bulle = () => screen.getByRole('dialog')
/** La bulle affichée, ou rien. */
const bulleAffichee = () => screen.queryByRole('dialog')
const ouvrir = (nom: string) => {
  bouton(nom).focus()
  fireEvent.click(bouton(nom))
}
const ouvrirAvec = (contenu: Contenu) => {
  const rendu = render(<Ecran elements={{ Ouvrir: contenu }} />)
  ouvrir('Ouvrir')
  return rendu
}

describe('ouverture et fermeture', () => {
  it('sort de l’écran qui défile, porte le titre de la fiche et prend le focus', () => {
    render(<Ecran />)
    ouvrir('Chantier A')
    expect(bulle()).toHaveAccessibleName('Fiche A')
    expect(bulle()).toHaveFocus()
    expect(screen.getByRole('main')).not.toContainElement(bulle())
    expect(bulle().parentElement).toHaveClass('vfx')
    expect(bouton('Chantier A')).toHaveAttribute('aria-expanded', 'true')
  })

  it.each([
    ['Échap', () => fireEvent.keyDown(bulle(), { key: 'Escape' })],
    ['la croix', () => fireEvent.click(bouton('Fermer'))],
  ])('%s la ferme et rend le focus à l’élément de départ', (_, fermer) => {
    render(<Ecran />)
    ouvrir('Chantier A')
    fermer()
    expect(bulleAffichee()).not.toBeInTheDocument()
    expect(bouton('Chantier A')).toHaveFocus()
    expect(bouton('Chantier A')).toHaveAttribute('aria-expanded', 'false')
  })

  it.each([
    ['sur un bouton', () => { bouton('Ailleurs').focus(); return bouton('Ailleurs') }],
    ['dans une zone vide', () => { bulle().blur(); return document.body }],
  ])('un clic %s la ferme et laisse le focus où il est allé ; un clic dans la bulle la garde', (_, deplacerLeFocus) => {
    vi.useFakeTimers()
    render(<Ecran />)
    ouvrir('Chantier A')
    fireEvent.click(screen.getByText('Fiche A'))
    act(() => { vi.runAllTimers() })
    expect(bulle()).toHaveAccessibleName('Fiche A')

    const cible = deplacerLeFocus()
    fireEvent.click(cible)
    act(() => { vi.runAllTimers() })
    expect(bulleAffichee()).not.toBeInTheDocument()
    expect(cible).toHaveFocus()
  })

  it('un bouton de la fiche fait son travail puis la ferme ; un lien la laisse ouverte', () => {
    const accepter = vi.fn()
    ouvrirAvec({ fiches: [fiche('Fiche A', {
      lignes: [{ libelle: 'Adresse', valeur: 'Adresse A', action: <VoirSurLaCarte adresse="Adresse A" /> }],
      actions: <button type="button" onClick={accepter}>Accepter</button>,
    })] })
    fireEvent.click(screen.getByRole('link'))
    expect(bulle()).toHaveAccessibleName('Fiche A')

    bouton('Accepter').focus()
    fireEvent.click(bouton('Accepter'))
    expect(accepter).toHaveBeenCalledOnce()
    expect(bulleAffichee()).not.toBeInTheDocument()
    expect(bouton('Ouvrir')).toHaveFocus()
  })

  it('un second clic sur le même élément la ferme, sans la rouvrir ; un troisième la rouvre', () => {
    vi.useFakeTimers()
    render(<Ecran />)
    // Dans un navigateur, React peut se redessiner entre deux écouteurs du même clic.
    bouton('Chantier A').addEventListener('click', () => { flushSync(() => {}) })
    ouvrir('Chantier A')
    ouvrir('Chantier A')
    expect(bulleAffichee()).not.toBeInTheDocument()
    act(() => { vi.runAllTimers() })
    expect(bulleAffichee()).not.toBeInTheDocument()
    ouvrir('Chantier A')
    act(() => { vi.runAllTimers() })
    expect(bulle()).toHaveAccessibleName('Fiche A')
  })

  it('une seule bulle à la fois : un autre élément prend sa place, même dans un autre indicateur', () => {
    vi.useFakeTimers()
    render(<><Ecran /><Ecran elements={{ 'Rendez-vous': { fiches: [fiche('Fiche du rendez-vous')] } }} /></>)
    ouvrir('Chantier A')
    for (const [nom, titre] of [['Chantier B', 'Fiche B'], ['Rendez-vous', 'Fiche du rendez-vous']]) {
      ouvrir(nom)
      act(() => { vi.runAllTimers() })
      expect(bulle()).toHaveAccessibleName(titre)
      expect(bulle()).toHaveFocus()
      expect(screen.getAllByRole('button', { expanded: true })).toEqual([bouton(nom)])
    }
  })

  it('part avec l’élément qui l’a ouverte, ou avec l’écran', () => {
    const { rerender, unmount } = render(<Ecran />)
    ouvrir('Chantier A')
    rerender(<Ecran elements={{ 'Chantier B': DEUX_CHANTIERS['Chantier B'] }} />)
    expect(bulleAffichee()).not.toBeInTheDocument()
    ouvrir('Chantier B')
    unmount()
    expect(bulleAffichee()).not.toBeInTheDocument()
  })

  it('part avec la ligne qu’un filtre retire de l’écran', () => {
    function Liste({ lignes }: Readonly<{ lignes: string[] }>) {
      const { ouvrir: ouvrirLaLigne, bulle: bulleDeLaLigne } = useBulle<string>((nom) => ({ fiches: [fiche(nom)] }))
      return <>{lignes.map((nom) => <button key={nom} type="button" onClick={(e) => ouvrirLaLigne(nom, e.currentTarget)}>{nom}</button>)}{bulleDeLaLigne}</>
    }
    const { rerender } = render(<Liste lignes={['Ligne A', 'Ligne B']} />)
    ouvrir('Ligne B')
    expect(bulle()).toHaveAccessibleName('Ligne B')
    rerender(<Liste lignes={['Ligne A']} />)
    expect(bulleAffichee()).not.toBeInTheDocument()
  })

  it('part avec la demande qu’elle vient d’accepter : le focus va à l’écran, pas en haut de la page', async () => {
    function Demandes() {
      const [demandes, setDemandes] = useState(['Demande A', 'Demande B'])
      const accepter = (nom: string) => setDemandes((avant) => avant.filter((d) => d !== nom))
      return (
        <Ecran elements={Object.fromEntries(demandes.map((nom) => [nom, {
          fiches: [fiche(`Fiche ${nom}`, { actions: <button type="button" onClick={() => accepter(nom)}>Accepter</button> })],
        }]))}
        />
      )
    }
    render(<Demandes />)
    ouvrir('Demande B')
    bouton('Accepter').focus()
    fireEvent.click(bouton('Accepter'))
    await act(async () => {})
    expect(bulleAffichee()).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Demande B' })).toBeNull()
    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('le clic qui la ferme n’ouvre pas le formulaire d’un créneau vide ; le suivant, si', () => {
    vi.useFakeTimers()
    const formulaire = vi.fn()
    // Un créneau de l'agenda : une zone vide, pas un bouton.
    render(<><Ecran /><div onClick={() => { if (!fermeUneBulle()) formulaire() }}>Créneau</div></>)
    ouvrir('Chantier A')
    fireEvent.click(screen.getByText('Créneau'))
    expect(formulaire).not.toHaveBeenCalled()
    act(() => { vi.runAllTimers() })
    expect(bulleAffichee()).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Créneau'))
    expect(formulaire).toHaveBeenCalledOnce()
  })

  it('un écran sur iPhone : toucher une zone vide envoie un clic, parce que l’écran l’écoute tant qu’elle est ouverte', () => {
    render(<Ecran />)
    const ecouter = vi.spyOn(screen.getByRole('main'), 'addEventListener')
    ouvrir('Chantier A')
    const signal = ecouter.mock.calls.filter(([type]) => type === 'click').map(([, , options]) => (options as AddEventListenerOptions).signal)
    expect(signal.map((s) => s?.aborted)).toEqual([false])
    fireEvent.keyDown(bulle(), { key: 'Escape' })
    expect(signal.map((s) => s?.aborted)).toEqual([true])
  })

  it('une liste vide n’ouvre rien', () => {
    ouvrirAvec({ fiches: [], titre: 'En cours' })
    expect(bulleAffichee()).not.toBeInTheDocument()
  })

  it('Tab et Maj+Tab restent dans la bulle', () => {
    ouvrirAvec({ fiches: [fiche('Fiche', { actions: <button type="button">Voir</button> })] })
    fireEvent.keyDown(bulle(), { key: 'Tab', shiftKey: true })
    expect(bouton('Voir')).toHaveFocus()
    fireEvent.keyDown(bouton('Voir'), { key: 'Tab' })
    expect(bouton('Fermer')).toHaveFocus()
  })
})

describe('données qui changent pendant qu’elle est ouverte', () => {
  const liste = (...fiches: FicheBulle[]): Record<string, Contenu> => ({ Demandes: { fiches, titre: 'À valider' } })

  it('montre l’état du moment, et garde la bonne fiche quand une autre arrive avant elle', () => {
    const { rerender } = render(<Ecran elements={liste(fiche('Demande A', { detail: 'En attente' }), fiche('Demande B'))} />)
    ouvrir('Demandes')
    rerender(<Ecran elements={liste(fiche('Demande C'), fiche('Demande A', { detail: 'Annulée par le client' }), fiche('Demande B'))} />)
    expect(bulle()).toHaveAccessibleName('Demande A')
    expect(bulle()).toHaveTextContent('Annulée par le client')
    expect(bulle()).toHaveTextContent('2/3')
  })

  it('se retire avec la fiche montrée, et ne revient pas d’elle-même', () => {
    const { rerender } = render(<Ecran elements={liste(fiche('Demande A'), fiche('Demande B'))} />)
    ouvrir('Demandes')
    rerender(<Ecran elements={liste(fiche('Demande B'))} />)
    expect(bulleAffichee()).not.toBeInTheDocument()
    expect(bouton('Demandes')).toHaveFocus()
    expect(bouton('Demandes')).toHaveAttribute('aria-expanded', 'false')
    rerender(<Ecran elements={liste(fiche('Demande A'), fiche('Demande B'))} />)
    expect(bulleAffichee()).not.toBeInTheDocument()
  })
})

describe('ouverte depuis une fenêtre', () => {
  const dansUneFenetre = (contenu: ReactNode) => {
    const fermer = vi.fn()
    render(<Fenetre ecran="Chantiers" titre="Nouveau chantier" icone={Flag} couleur="y" fermer={fermer}>{contenu}</Fenetre>)
    return fermer
  }
  const deLaFiche = () => screen.getByRole('dialog', { name: 'Fiche A' })

  it('Échap ne ferme qu’elle ; le suivant ferme la fenêtre', () => {
    const fermer = dansUneFenetre(<Ecran />)
    ouvrir('Chantier A')
    fireEvent.keyDown(deLaFiche(), { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Fiche A' })).toBeNull()
    expect(fermer).not.toHaveBeenCalled()
    expect(bouton('Chantier A')).toHaveFocus()
    fireEvent.keyDown(bouton('Chantier A'), { key: 'Escape' })
    expect(fermer).toHaveBeenCalledOnce()
  })

  it('Tab reste dans la bulle', () => {
    dansUneFenetre(<Ecran />)
    ouvrir('Chantier A')
    fireEvent.keyDown(deLaFiche(), { key: 'Tab' })
    expect(within(deLaFiche()).getByRole('button', { name: 'Fermer' })).toHaveFocus()
  })
})

describe('fiche', () => {
  const COMPLETE = fiche('Fiche A', {
    detail: 'Réf. A',
    quand: 'Aujourd’hui',
    lignes: [{ libelle: 'Client', valeur: 'Client A', action: <button type="button">Écrire</button> }, { libelle: 'Adresse', valeur: 'Adresse A' }],
    avancement: 40,
    informations: [{ libelle: 'Équipe', valeur: 'Équipe A' }, { libelle: 'Rappels', valeur: 0 }],
    actions: <button type="button">Voir</button>,
  })

  it('dit tout ce qu’elle sait, dans l’ordre', () => {
    ouvrirAvec({ fiches: [COMPLETE] })
    expect(bulle().textContent).toBe('Fiche ARéf. AAujourd’huiClientClient AÉcrireAdresseAdresse AAvancement40\u00a0%ÉquipeÉquipe ARappels0Voir')
  })

  it('une information absente ne laisse ni ligne, ni cadre, ni étiquette', () => {
    const vides = [{ libelle: 'Client', valeur: undefined }, { libelle: 'Téléphone', valeur: '', action: <button type="button">Appeler</button> }]
    ouvrirAvec({ fiches: [fiche('Fiche A', { lignes: vides, informations: vides })] })
    expect(bulle().textContent).toBe('Fiche A')
    expect(within(bulle()).getAllByRole('button')).toEqual([bouton('Fermer')])
    expect(bulle().querySelector('.bl-q, .bl-k, .bl-p, dl, .bl-f')).toBeNull()
  })

  it('un avancement calculé se lit en entier', () => {
    ouvrirAvec({ fiches: [fiche('Fiche A', { avancement: 100 / 3 })] })
    expect(within(bulle()).getByText('33 %')).toBeInTheDocument()
  })

  it('se lit en portugais', () => {
    etat.locale = 'pt'
    ouvrirAvec({ fiches: [COMPLETE, fiche('Fiche B')], titre: 'Lista' })
    expect(within(bulle()).getByText('Avanço')).toBeInTheDocument()
    for (const nom of ['Anterior', 'Seguinte', 'Fechar']) expect(bouton(nom)).toBeInTheDocument()
  })

  it('n’emploie que des classes habillées par la feuille du design', () => {
    const habillees = new Set(readFileSync(join(process.cwd(), 'app/(commun)/pro/dashboard/vitfix-pro.css'), 'utf8').match(/\.[a-z][\w-]*/gi))
    ouvrirAvec({ fiches: [COMPLETE, fiche('Fiche B')], titre: 'En cours' })
    const employees = [bulle(), ...bulle().querySelectorAll('*')].flatMap((e) => [...e.classList]).filter((c) => !c.startsWith('lucide'))
    expect(employees.filter((classe) => !habillees.has(`.${classe}`))).toEqual([])
  })
})

describe('liens', () => {
  it.each([
    ['fr', 'Appeler le +351 900 000 000', "Voir l'adresse sur la carte"],
    ['pt', 'Ligar para +351 900 000 000', 'Ver a morada no mapa'],
  ])('%s : appeler, et voir l’adresse sur la carte', (locale, appeler, voir) => {
    etat.locale = locale
    render(<><Appeler numero="+351 900 000 000" /><VoirSurLaCarte adresse="1 rue A & B, 1000 Ville" /></>)
    expect(screen.getByRole('link', { name: appeler })).toHaveAttribute('href', 'tel:+351900000000')
    const carte = screen.getByRole('link', { name: voir })
    expect(carte).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=1%20rue%20A%20%26%20B%2C%201000%20Ville')
    expect(carte).toHaveAttribute('target', '_blank')
    expect(carte).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it.each([
    ['900 000 000', '+351900000000'],
    ['+33 (0)1 00 00 00 00', '+33100000000'],
    ['900 000 000 / 900 000 001', '+351900000000'],
    ['900 000 000 (bureau 2)', '+351900000000'],
    ['Tél. : 600 000 000', '600000000'],
  ])('« %s » appelle un seul numéro', (saisie, numero) => {
    render(<Appeler numero={saisie} />)
    expect(screen.getByRole('link')).toHaveAttribute('href', `tel:${numero}`)
  })

  it('sans numéro, pas de bouton', () => {
    expect(render(<Appeler numero="à demander" />).container).toBeEmptyDOMElement()
  })
})

describe('plusieurs fiches', () => {
  const TROIS: Contenu = { fiches: ['Fiche A', 'Fiche B', 'Fiche C'].map((titre) => fiche(titre)), titre: 'En cours' }
  const montree = () => [screen.getByText(/^Fiche/).textContent, screen.getByText(/^\d\/\d$/).textContent]

  it('se feuillettent dans les deux sens, en boucle, sous le nom de la liste', () => {
    ouvrirAvec(TROIS)
    expect(within(bulle()).getByText('En cours')).toBeInTheDocument()
    const vues = ['Précédent', 'Suivant', 'Suivant', 'Suivant'].map((nom) => {
      fireEvent.click(bouton(nom))
      return montree()
    })
    expect(vues).toEqual([['Fiche C', '3/3'], ['Fiche A', '1/3'], ['Fiche B', '2/3'], ['Fiche C', '3/3']])
    expect(bulle()).toHaveAccessibleName('Fiche C')
  })

  it('s’ouvrent à la fiche voulue', () => {
    ouvrirAvec({ ...TROIS, depart: 1 })
    expect(montree()).toEqual(['Fiche B', '2/3'])
  })

  it('gardent le focus sur le bouton qui les tourne', () => {
    ouvrirAvec(TROIS)
    bouton('Suivant').focus()
    fireEvent.click(bouton('Suivant'))
    expect(bouton('Suivant')).toHaveFocus()
  })

  it('ce qu’un bouton retient ne passe pas à la fiche suivante', () => {
    function Refuser() {
      const [sur, setSur] = useState(false)
      return <span onClick={() => setSur(true)}>{sur ? 'Confirmer ?' : 'Refuser'}</span>
    }
    ouvrirAvec({ fiches: [fiche('Fiche A', { actions: <Refuser /> }), fiche('Fiche B', { actions: <Refuser /> })], titre: 'À valider' })
    fireEvent.click(screen.getByText('Refuser'))
    expect(bulle()).toHaveTextContent('Confirmer ?')
    fireEvent.click(bouton('Suivant'))
    expect(bulle()).toHaveTextContent(/Fiche BRefuser$/)
  })

  // Vue Mois au téléphone : la bulle s'accroche au jour, chaque ligne montre sa fiche. Résultats relevés dans la maquette.
  it.each([
    [['A'], ['Fiche A', '1/2']],
    [['B'], ['Fiche B', '2/2']],
    [['A', 'B'], ['Fiche B', '2/2']],
    [['A', 'B', 'B'], null],
    [['A', 'Suivant', 'A'], ['Fiche A', '1/2']],
    [['A', 'Suivant', 'B'], null],
    [['A', 'A'], null],
    [['à côté'], ['Fiche A', '1/2']],
    [['à côté', 'à côté'], null],
  ] as const)('lignes d’un même jour, touchées dans l’ordre %j', (gestes, attendu) => {
    vi.useFakeTimers()
    function Jour() {
      const { ouvrir: ouvrirLeJour, bulle: bulleDuJour } = useBulle<string>(() => ({ fiches: [fiche('Fiche A'), fiche('Fiche B')], titre: 'Mer. 23/12' }))
      return (
        <div>
          {['A', 'B', 'à côté'].map((ligne, i) => (
            <button key={ligne} type="button" onClick={(e) => { if (e.currentTarget.parentElement) ouvrirLeJour('23/12', e.currentTarget.parentElement, { depart: i === 2 ? -1 : i }) }}>{ligne}</button>
          ))}
          {bulleDuJour}
        </div>
      )
    }
    render(<Jour />)
    for (const geste of gestes) {
      fireEvent.click(bouton(geste))
      act(() => { vi.runAllTimers() })
    }
    if (attendu) expect(montree()).toEqual(attendu)
    else expect(bulleAffichee()).not.toBeInTheDocument()
  })

  it('une fiche seule n’a ni compteur ni flèches', () => {
    ouvrirAvec({ fiches: [fiche('Fiche A')] })
    expect(bulle().textContent).toBe('Fiche A')
  })
})

describe('place à l’écran', () => {
  const HAUTEUR = 400
  const LARGEUR = 338

  const poser = (element: Element, [left, top, width, height]: [number, number, number, number]) =>
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ x: left, y: top, width, height }))

  /** Fenêtre de 1000 × `hauteur` ; l'écran, déjà défilé de `defile`, en occupe le bas et la droite. `ancre` : sa place. */
  const ouvrirA = (ancre: [number, number, number, number], { hauteur = 800, defile = 0, pointe }: { hauteur?: number; defile?: number; pointe?: number } = {}) => {
    vi.stubGlobal('innerWidth', 1000)
    vi.stubGlobal('innerHeight', hauteur)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(LARGEUR)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function haut(this: HTMLElement) { return this.classList.contains('bl-c') ? HAUTEUR : 0 })
    render(<Ecran elements={{ Ouvrir: { fiches: [fiche('Fiche A')], pointe } }} />)
    const zone = screen.getByRole('main')
    poser(zone, [200, 80, 800, hauteur - 80])
    Object.defineProperties(zone, { clientHeight: { value: hauteur - 80 }, scrollHeight: { value: 2000 } })
    zone.scrollTop = defile
    poser(bouton('Ouvrir'), ancre)
    ouvrir('Ouvrir')
    return zone
  }
  /** Côté, bord gauche, bord haut, et distance entre le bord gauche et la flèche. */
  const place = () => {
    const { style, dataset } = bulle()
    return [dataset.l === 'b' ? 'dessous' : 'dessus', ...[style.left, style.top, style.getPropertyValue('--sx')].map(Number.parseFloat)]
  }

  it.each([
    ['sous l’ancre, centrée', [500, 200, 20, 20], ['dessous', 341, 232, 169]],
    ['au-dessus quand la place manque dessous', [500, 600, 20, 20], ['dessus', 341, 188, 169]],
    ['à 12 px du bord droit, la flèche restant sur l’ancre', [940, 200, 20, 20], ['dessous', 650, 232, 300]],
    ['à 12 px du bord gauche, la flèche restant dans la bulle', [200, 200, 20, 20], ['dessous', 212, 232, 22]],
  ] as const)('%s', (_, ancre, attendue) => {
    ouvrirA([...ancre])
    expect(place()).toEqual(attendue)
    expect(bulle()).not.toHaveClass('sem-s')
  })

  it('dans une ligne large, montre l’endroit du clic', () => {
    ouvrirA([200, 200, 780, 60], { pointe: 300 })
    expect(place()).toEqual(['dessous', 331, 272, 169])
  })

  it('suit son ancre quand l’écran défile, du même côté, et se ferme quand elle n’est plus visible', () => {
    const zone = ouvrirA([500, 200, 20, 20])
    poser(bouton('Ouvrir'), [500, 100, 20, 20])
    fireEvent.scroll(zone)
    expect(place()).toEqual(['dessous', 341, 132, 169])

    // L'ancre passe sous la barre du haut.
    poser(bouton('Ouvrir'), [500, 40, 20, 20])
    fireEvent.scroll(zone)
    expect(bulleAffichee()).not.toBeInTheDocument()
    expect(bouton('Ouvrir')).toHaveFocus()
  })

  it.each([
    // 376 px de libres sous l'ancre et 356 au-dessus, pour une bulle de 400.
    ['dessous', 380, 324],
    // L'inverse.
    ['dessus', 400, 276],
  ])('aucun côté ne suffit : l’écran glisse juste ce qu’il faut pour la voir entière, %s', (cote, haut, defile) => {
    const zone = ouvrirA([500, haut, 20, 20], { defile: 300 })
    expect(place()[0]).toBe(cote)
    expect(zone.scrollTop).toBe(defile)
  })

  it('écran très court : il glisse sans cacher l’ancre, le contenu défile, et la bulle qui couvre l’ancre n’a plus de flèche', () => {
    const zone = ouvrirA([500, 200, 20, 20], { hauteur: 330 })
    // L'ancre, qui finit à 220, remonte à 44 px sous le haut de l'écran.
    expect(220 - zone.scrollTop).toBe(80 + 44)
    expect(bulle()).toHaveStyle({ maxHeight: '260px' })
    expect(bulle()).toHaveClass('sem-s')
  })

  it('au téléphone, la barre d’adresse qui se replie ne la change pas de côté ; tourner l’appareil, si', () => {
    ouvrirA([500, 600, 20, 20])
    vi.stubGlobal('innerHeight', 1400)
    fireEvent(window, new Event('resize'))
    expect(place()[0]).toBe('dessus')

    vi.stubGlobal('innerWidth', 1200)
    fireEvent(window, new Event('resize'))
    expect(place()[0]).toBe('dessous')
  })

  it('l’écran finit de changer de largeur après la fenêtre : elle reste accrochée', () => {
    let changer = () => {}
    const suivis: Element[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(rappel: () => void) { changer = rappel }
      observe(element: Element) { suivis.push(element) }
      disconnect() { suivis.length = 0 }
    })
    const zone = ouvrirA([500, 200, 20, 20])
    expect(suivis).toEqual([zone])
    poser(bouton('Ouvrir'), [460, 200, 20, 20])
    act(() => { changer() })
    expect(place()).toEqual(['dessous', 301, 232, 169])
    fireEvent.keyDown(bulle(), { key: 'Escape' })
    expect(suivis).toEqual([])
  })

  it('le défilement de son propre contenu ne la déplace pas', () => {
    ouvrirA([500, 200, 20, 20])
    poser(bouton('Ouvrir'), [500, 100, 20, 20])
    fireEvent.scroll(bulle().querySelector('.bl-c')!)
    expect(place()).toEqual(['dessous', 341, 232, 169])
  })

  it('se ferme quand son ancre est masquée, même hors de l’écran qui défile', () => {
    ouvrirA([500, 200, 20, 20])
    Object.defineProperty(bouton('Ouvrir'), 'checkVisibility', { value: () => false })
    fireEvent(window, new Event('resize'))
    expect(bulleAffichee()).not.toBeInTheDocument()
  })

  it('se ferme quand la semaine de l’agenda, qui défile de côté, cache son ancre', () => {
    vi.stubGlobal('innerWidth', 1000)
    function Semaine() {
      const { ouvrir: ouvrirLeCreneau, bulle: bulleDuCreneau } = useBulle<string>(() => ({ fiches: [fiche('Fiche A')] }))
      return <main className="v5-ct"><div className="agg-sc" role="grid"><button type="button" onClick={(e) => ouvrirLeCreneau('8 h', e.currentTarget)}>8 h</button></div>{bulleDuCreneau}</main>
    }
    render(<Semaine />)
    poser(screen.getByRole('main'), [0, 0, 1000, 800])
    poser(screen.getByRole('grid'), [300, 0, 600, 800])
    poser(bouton('8 h'), [400, 200, 80, 20])
    ouvrir('8 h')
    expect(bulle()).toBeInTheDocument()
    poser(bouton('8 h'), [200, 200, 80, 20])
    fireEvent.scroll(screen.getByRole('grid'))
    expect(bulleAffichee()).not.toBeInTheDocument()
  })
})

describe('mouvement', () => {
  let jouees: { cible: Element; finir: () => void }[] = []
  const desBulles = () => jouees.filter(({ cible }) => cible.matches('.ag-pop'))

  beforeEach(() => {
    jouees = []
    // jsdom ne sait pas animer : on note ce qui part, et on décide de la fin.
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value(this: Element) {
        let finir = () => {}
        const finished = new Promise<void>((resoudre) => { finir = resoudre })
        jouees.push({ cible: this, finir })
        return { finished }
      },
    })
  })
  afterEach(() => {
    cleanup()
    Reflect.deleteProperty(Element.prototype, 'animate')
    // Bulles qui s'effaçaient encore : elles ne sont plus à React.
    document.body.replaceChildren()
  })

  it('entre une seule fois, même si l’écran se redessine ou si React rejoue ses effets', async () => {
    const { rerender } = render(<Ecran />, { wrapper: StrictMode })
    ouvrir('Chantier A')
    rerender(<Ecran />)
    await act(async () => {})
    expect(desBulles().map(({ cible }) => cible)).toEqual([bulle()])
  })

  it('à la fermeture, elle s’efface à sa place sans gêner la page, puis disparaît', async () => {
    render(<Ecran />)
    ouvrir('Chantier A')
    fireEvent.keyDown(bulle(), { key: 'Escape' })
    expect(bouton('Chantier A')).toHaveFocus()
    await act(async () => {})
    expect(bulle()).toHaveProperty('inert', true)

    desBulles().at(-1)?.finir()
    await waitFor(() => { expect(bulleAffichee()).not.toBeInTheDocument() })
  })

  it('celle qui s’efface garde son contenu défilé là où il était', async () => {
    render(<Ecran />)
    ouvrir('Chantier A')
    const remis: number[] = []
    // Retirée de la page puis remise, une zone défilée revient en haut.
    Object.defineProperty(bulle().querySelector('.bl-c'), 'scrollTop', { get: () => 120, set: (haut: number) => { remis.push(haut) } })
    fireEvent.keyDown(bulle(), { key: 'Escape' })
    await act(async () => {})
    expect(remis).toEqual([120])
  })

  it('celle qui se ferme reste derrière celle qui s’ouvre', async () => {
    render(<Ecran />)
    ouvrir('Chantier A')
    ouvrir('Chantier B')
    await act(async () => {})
    expect(screen.getAllByRole('dialog').map((e) => e.querySelector('.bl-t')?.textContent)).toEqual(['Fiche A', 'Fiche B'])
    expect(screen.getAllByRole('dialog')[1]).toHaveFocus()
  })

  it('jamais placée, son ancre étant hors de la vue : rien ne paraît', async () => {
    render(<Ecran />)
    vi.spyOn(screen.getByRole('main'), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 80, 1000, 700))
    vi.spyOn(bouton('Chantier A'), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 20, 40, 20))
    ouvrir('Chantier A')
    await act(async () => {})
    expect(jouees).toHaveLength(0)
    expect(bulleAffichee()).not.toBeInTheDocument()
  })

  it('l’élément cliqué s’entoure d’une onde, sauf dans une liste où il touche ses voisins', () => {
    const onde = () => jouees.some(({ cible }) => cible === bouton('Chantier A'))
    const { unmount } = render(<Ecran />)
    ouvrir('Chantier A')
    expect(onde()).toBe(true)
    unmount()
    jouees = []
    render(<ul><li><Ecran /></li></ul>)
    ouvrir('Chantier A')
    expect(onde()).toBe(false)
  })

  it('d’une fiche à l’autre, elle ne change de hauteur que si la suivante est plus grande ou plus petite', () => {
    const hauteurs: Record<string, number> = { 'Fiche A': 200, 'Fiche B': 200, 'Fiche C': 300 }
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function haut(this: HTMLElement) {
      const titre = this.matches('.bl-c, .ag-pop') ? this.querySelector('.bl-t')?.textContent : null
      return (titre && hauteurs[titre]) || 0
    })
    ouvrirAvec({ fiches: ['Fiche A', 'Fiche B', 'Fiche C'].map((titre) => fiche(titre)), titre: 'En cours' })
    const animees = () => desBulles().length
    expect(animees()).toBe(1)
    fireEvent.click(bouton('Suivant'))
    expect(animees()).toBe(1)
    fireEvent.click(bouton('Suivant'))
    expect(animees()).toBe(2)
  })

  it('rien ne bouge quand le système réduit les animations', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    render(<Ecran />)
    ouvrir('Chantier A')
    fireEvent.keyDown(bulle(), { key: 'Escape' })
    await act(async () => {})
    expect(jouees).toHaveLength(0)
    expect(bulleAffichee()).not.toBeInTheDocument()
  })
})

it('se branche sur les pastilles d’un indicateur : la pastille ouverte se voit et s’entend', () => {
  function Indicateur() {
    const { ouverte, ouvrir: ouvrirPastille, bulle: bulleOuverte } = useBulle<number>((rang) => ({ fiches: [fiche(`Fiche ${rang + 1}`)] }))
    const elements = ['Chantier A', 'Chantier B'].map((nom) => ({ bulle: nom, ouvre: nom }))
    return (
      <>
        <MiniGraphique donnees={{ type: 'pastilles', elements }} teinte="y" ouverte={ouverte} onOuvrir={ouvrirPastille} />
        {bulleOuverte}
      </>
    )
  }
  render(<Indicateur />)
  const pastille = bouton('Chantier B')
  pastille.focus()
  fireEvent.keyDown(pastille, { key: 'Enter' })
  expect(bulle()).toHaveAccessibleName('Fiche 2')
  expect(pastille).toHaveClass('ax-bo')
  expect(pastille).toHaveAttribute('aria-expanded', 'true')

  fireEvent.keyDown(bulle(), { key: 'Escape' })
  expect(bulleAffichee()).not.toBeInTheDocument()
  expect(pastille).toHaveFocus()
  expect(pastille).not.toHaveClass('ax-bo')
})
