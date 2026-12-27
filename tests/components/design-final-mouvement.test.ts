/**
 * Mouvement du design final (mouvement.ts et pastille.ts de components/dashboard/final/commun). Ce qui compte n'est pas
 * l'animation mais ce qui reste après elle : le vrai montant, l'écran complet sans animation, rien qui joue sur un écran
 * quitté.
 */
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import {
  animer, arriverReponse, compter, declarerEntree, entrerAgent, entrerBlocs, entrerEnTete, entrerFrise, lireNombre, mesurerAvecTexteFinal,
} from '@/components/dashboard/final/commun/mouvement'
import { CarteAnneau } from '@/components/dashboard/final/commun/CarteAnneau'
import { CarteBarres } from '@/components/dashboard/final/commun/CarteBarres'
import { metierDe } from '@/components/dashboard/final/commun/metiers'
import { glisserPastille, mouvementReduit } from '@/components/dashboard/final/commun/pastille'

const jouees: Array<{ element: Element; etapes: Keyframe[]; options: KeyframeAnimationOptions }> = []
let images: FrameRequestCallback[] = []
let reduit = false
let guetteurs: Array<{ voir: (...elements: Element[]) => void; suivis: Set<Element> }> = []

class GuetteurSimule {
  suivis = new Set<Element>()
  constructor(private readonly rappel: (entrees: IntersectionObserverEntry[]) => void) {
    guetteurs.push({ suivis: this.suivis, voir: (...elements) => this.rappel(elements.map((target) => ({ target, isIntersecting: true, boundingClientRect: target.getBoundingClientRect() }) as IntersectionObserverEntry)) })
  }
  observe(e: Element) { this.suivis.add(e) }
  unobserve(e: Element) { this.suivis.delete(e) }
  disconnect() { this.suivis.clear() }
}

/** Dessine les images jusqu'à `instant` ms. */
const dessiner = (instant: number) => {
  const aFaire = images
  images = []
  aFaire.forEach((image) => image(instant))
}
const poser = (html: string): HTMLElement => {
  document.body.innerHTML = html
  return document.body.firstElementChild as HTMLElement
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(performance, 'now').mockReturnValue(0)
  vi.stubGlobal('requestAnimationFrame', (image: FrameRequestCallback) => images.push(image))
  vi.stubGlobal('IntersectionObserver', GuetteurSimule)
  vi.stubGlobal('matchMedia', () => ({ matches: reduit }))
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true, writable: true,
    value(this: Element, etapes: Keyframe[], options: KeyframeAnimationOptions) {
      jouees.push({ element: this, etapes, options })
      return { finished: Promise.resolve() }
    },
  })
})
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'animate')
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  jouees.length = 0
  images = []
  guetteurs = []
  reduit = false
})

describe('lireNombre', () => {
  it('lit un montant, un pourcentage ou un compte, et garde ce qui l’entoure', () => {
    expect(lireNombre('36\u202f418,75\u00a0€')).toEqual({ valeur: 36418.75, avant: '', apres: '\u00a0€', decimales: 2, separateur: '\u202f' })
    expect(lireNombre('41,3%')).toMatchObject({ valeur: 41.3, apres: '%', decimales: 1 })
    expect(lireNombre('-3')).toMatchObject({ valeur: 3, avant: '-' })
  })

  it('refuse un texte qui dit autre chose : une date, une phrase, un tiret', () => {
    expect(['—', 'Lot 3', '15/01', '3 sur 5', ''].map(lireNombre)).toEqual([null, null, null, null, null])
  })
})

describe('compter', () => {
  it('part de zéro et finit sur le vrai texte, espaces compris', () => {
    const b = poser('<b>147\u202f250\u00a0€</b>')
    compter(b, 0, 1000)
    expect(b.textContent).toBe('0\u00a0€')
    vi.advanceTimersByTime(0)
    dessiner(500)
    expect(b.textContent).toMatch(/^\d{3}\u202f\d{3}\u00a0€$/)
    expect(b.textContent).not.toBe('147\u202f250\u00a0€')
    dessiner(1000)
    expect(b.textContent).toBe('147\u202f250\u00a0€')
    expect(b.childNodes).toHaveLength(1)
  })

  // Rendu par React : c'est lui qui écrit la nouvelle valeur, à la place du contenu ou dans son nœud.
  it.each([
    ['une autre valeur', () => '7', []],
    ['celle que le compte montre à cet instant', (affiche: string) => affiche, []],
    ['une autre valeur, devant une suite vide', () => '7', [null]],
    ['un tiret, à la place d’un nombre écrit devant un texte vide', () => '—', ['']],
  ])('une nouvelle valeur écrite par React pendant le compte reste : %s', (_cas, suivante, suite) => {
    const nombre = (valeur: string) => createElement('b', null, valeur, ...suite)
    const vue = render(nombre('31\u202f400\u00a0€'))
    const b = vue.container.firstElementChild!
    compter(b, 0, 1000)
    vi.advanceTimersByTime(0)
    dessiner(300)
    const valeur = suivante(b.textContent ?? '')
    vue.rerender(nombre(valeur))
    expect(mesurerAvecTexteFinal(b, () => b.textContent)).toBe(valeur)
    dessiner(600)
    dessiner(1000)
    vi.advanceTimersByTime(5000)
    expect(b.textContent).toBe(valeur)
    vue.rerender(nombre('12'))
    expect(b.textContent).toBe('12')
  })

  it('page traduite pendant le compte : le nombre n’est pas à traduire, le vrai montant revient et React l’écrit encore', () => {
    const vue = render(createElement('b', null, '147\u202f250\u00a0€'))
    const b = vue.container.firstElementChild!
    // Un navigateur qui traduit remplace chaque texte par un autre nœud, sauf où la page l'interdit.
    const traduire = () => {
      if (!b.closest('[translate="no"]')) b.replaceChildren(Object.assign(document.createElement('font'), { textContent: b.textContent }))
    }
    compter(b, 0, 1000)
    vi.advanceTimersByTime(0)
    dessiner(300)
    traduire()
    dessiner(1000)
    expect(b.textContent).toBe('147\u202f250\u00a0€')
    traduire()
    vue.rerender(createElement('b', null, '12'))
    expect(b.innerHTML).toBe('12')
  })

  it('le compte fini, ou interrompu, React écrit encore dans l’élément', () => {
    const nombre = (valeur: string) => createElement('b', null, valeur)
    const vue = render(nombre('120'))
    const b = vue.container.firstElementChild!
    compter(b, 0, 1000)
    vi.advanceTimersByTime(0)
    dessiner(1000)
    expect(b.textContent).toBe('120')
    vue.rerender(nombre('121'))
    expect(b.textContent).toBe('121')
  })

  it('React retire ou complète le nombre pendant le compte : ni erreur, ni reste', () => {
    const nombre = (valeur: string | null, unite?: string) => createElement('b', null, valeur, unite && createElement('small', null, unite))
    const vue = render(nombre('120'))
    const b = vue.container.firstElementChild!
    compter(b, 0, 1000)
    vi.advanceTimersByTime(0)
    dessiner(500)
    vue.rerender(nombre('120', 'h'))
    expect(b.innerHTML.endsWith('<small>h</small>')).toBe(true)
    vue.rerender(nombre(null, 'h'))
    vi.advanceTimersByTime(5000)
    expect(b.innerHTML).toBe('<small>h</small>')
  })

  it('un nombre que React écrit en plusieurs morceaux ne compte pas : l’unité se lirait deux fois', () => {
    const part = (valeur: number) => createElement('b', null, valeur, '%')
    const vue = render(part(40))
    const b = vue.container.firstElementChild!
    compter(b, 0, 1000)
    expect(b.textContent).toBe('40%')
    vi.advanceTimersByTime(5000)
    vue.rerender(part(55))
    expect(b.textContent).toBe('55%')
  })

  it('onglet en arrière-plan : sans image dessinée, le vrai texte revient quand même', () => {
    const b = poser('<b>120</b>')
    compter(b, 100, 1000)
    vi.advanceTimersByTime(1499)
    expect(b.textContent).toBe('0')
    vi.advanceTimersByTime(1)
    expect(b.textContent).toBe('120')
  })

  it('relancé pendant un compte, il repart du vrai nombre', () => {
    const b = poser('<b>120</b>')
    compter(b, 0, 1000)
    compter(b, 0, 1000)
    vi.advanceTimersByTime(5000)
    expect(b.textContent).toBe('120')
  })

  it('la largeur se mesure sur le vrai texte, même pendant le compte', () => {
    const b = poser('<b>147\u202f250\u00a0€</b>')
    compter(b, 0, 1000)
    expect(mesurerAvecTexteFinal(b, () => b.textContent)).toBe('147\u202f250\u00a0€')
    expect(b.textContent).toBe('0\u00a0€')
  })
})

describe('sans animation', () => {
  const ECRAN = '<div><div class="page-head"><div class="h1row"><h1>Titre</h1></div></div><section class="kpis"><article class="card kpi"><span class="kpi-v"><b>12</b></span></article></section></div>'

  it('réglage « réduire les animations » : rien ne joue, rien n’est caché, aucun compteur', () => {
    reduit = true
    const vue = poser(ECRAN)
    entrerEnTete(vue)
    entrerBlocs(vue)()
    expect(mouvementReduit()).toBe(true)
    expect(animer(vue, [])).toBeNull()
    expect(jouees).toEqual([])
    expect(vue.innerHTML).toBe(poser(ECRAN).innerHTML)
  })

  it('navigateur sans Web Animations : pareil', () => {
    Reflect.deleteProperty(Element.prototype, 'animate')
    const vue = poser(ECRAN)
    entrerEnTete(vue)
    entrerBlocs(vue)
    expect(vue.querySelector('b')?.textContent).toBe('12')
    expect(guetteurs).toEqual([])
  })
})

describe('entrée d’un écran', () => {
  const ECRAN = `<div>
    <div class="page-head"><div class="h1row"><h1>Titre</h1></div></div>
    <section class="kpis"><article class="card kpi" data-haut="10"><span class="kpi-v"><b>12</b></span></article></section>
    <article class="card" data-haut="5000"><div class="card-h"></div></article>
    <article class="card" data-haut="5000" hidden></article>
  </div>`

  beforeEach(() => {
    // jsdom ne met rien en page : la place vient de `data-haut`.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return new DOMRect(0, Number(this.getAttribute('data-haut') ?? 0), 300, this === document.documentElement ? 900 : 100)
    })
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList)
  })

  it('un bloc hors de l’écran attend d’être visible, et ne joue qu’une fois', () => {
    const vue = poser(ECRAN)
    entrerBlocs(vue)
    const [visible, dessous, cache] = [...vue.querySelectorAll('.card')]
    expect(jouees.some((j) => j.element === visible)).toBe(true)
    expect(visible).not.toHaveClass('ax-wait')
    expect(dessous).toHaveClass('ax-wait')
    expect(cache).not.toHaveClass('ax-wait')

    jouees.length = 0
    guetteurs[0].voir(dessous)
    expect(dessous).not.toHaveClass('ax-wait')
    expect(jouees.some((j) => dessous.contains(j.element))).toBe(true)
    expect(guetteurs[0].suivis.size).toBe(0)
  })

  it('écran quitté avant : plus rien n’est guetté ni en attente', () => {
    const vue = poser(ECRAN)
    entrerBlocs(vue)()
    expect(guetteurs[0].suivis.size).toBe(0)
    expect(vue.querySelector('.ax-wait')).toBeNull()
  })

  it('un graphique entre avec sa carte, plus après qu’il s’est retiré', () => {
    const jouer = vi.fn()
    const vue = poser(ECRAN)
    const retirer = declarerEntree(vue.querySelector('.kpi-v')!, jouer)
    entrerBlocs(vue)
    expect(jouer).toHaveBeenCalledTimes(1)
    retirer()
    entrerBlocs(vue)
    expect(jouer).toHaveBeenCalledTimes(1)
  })

  it('la barre du mois se découvre de gauche à droite ; le tableau caché d’un graphique ne joue pas', () => {
    const vue = poser(`<div><section class="card"><div class="mb-bar"></div>
      <table class="ax-sr"><tbody><tr id="caché"></tr></tbody></table><table><tbody><tr id="montré"></tr></tbody></table></section></div>`)
    entrerBlocs(vue)
    expect(jouees.find((j) => j.element.matches('.mb-bar'))?.etapes).toEqual([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }])
    expect(jouees.map((j) => j.element.id).filter(Boolean)).toEqual(['montré'])
  })

  it('cartes à barres et à anneau : les barres et les segments se remplissent, le total compte', () => {
    const { container } = render(createElement('div', null,
      createElement(CarteBarres, { titre: 'Montante', barres: [{ ...metierDe('Muro'), cle: 'a', libelle: 'Muros', precision: '', texte: '80 €', valeur: 80 }] }),
      createElement(CarteAnneau, { titre: 'Estados', parts: [{ cle: 'a', libelle: 'Pedida', texte: '80 €', couleur: '#111', valeur: 80 }], total: '80 €', legende: 'retidos' }),
    ))
    entrerBlocs(container.firstElementChild as HTMLElement)
    const trait = container.querySelector('.sg')?.getAttribute('stroke-dasharray')
    expect(jouees.find((j) => j.element.matches('.bh-b i'))?.etapes).toEqual([{ transform: 'scaleX(0)' }, { transform: 'none' }])
    expect(jouees.find((j) => j.element.matches('.sg'))?.etapes).toEqual([{ strokeDasharray: `0 ${(2 * Math.PI * 46).toFixed(2)}` }, { strokeDasharray: trait }])
    expect(jouees.filter((j) => j.element.matches('.bh-t, .anel li'))).toHaveLength(2)
    expect(container.querySelector('.anel-c b')).toHaveTextContent('0 €')
  })

  it('carte à image : l’image se découvre de haut en bas, puis ses étiquettes arrivent l’une après l’autre', () => {
    const vue = poser('<div class="view"><div class="fo-g"><figure class="fo-c"><button class="fo-img"><i class="i"></i></button><b class="pill">Un</b><b class="pill">Deux</b></figure></div></div>')
    entrerBlocs(vue)
    const de = (choix: string) => jouees.filter(({ element }) => element.matches(choix))
    expect(de('.fo-img').map(({ etapes }) => etapes.map(({ clipPath }) => clipPath))).toEqual([['inset(0 0 100% 0)', 'inset(0 0 0% 0)']])
    const debut = Number(de('.fo-img')[0].options.delay)
    expect(de('.fo-img .i').map(({ options }) => Number(options.delay) - debut)).toContain(380)
    expect(de('.pill').map(({ options }) => Number(options.delay) - debut)).toEqual([520, 580])
  })

  it('étapes d’une situation de travaux : chaque point se pose, puis son nom, une étape après l’autre', () => {
    const etape = '<li><button class="am-s"><span class="dot"></span><span class="nom">Étape</span></button></li>'
    const vue = poser(`<div class="view"><div class="am-wrap"><article class="card am-det"><ol class="am-steps">${etape}${etape}</ol></article></div></div>`)
    entrerBlocs(vue)
    const debuts = (choix: string) => jouees.filter(({ element }) => element.matches(choix)).map(({ options }) => Number(options.delay))
    const [point, suivant] = debuts('.am-steps .dot')
    expect(suivant - point).toBe(130)
    expect(debuts('.am-steps .nom')).toEqual([point + 100, suivant + 100])
  })

  it('colonne du pipeline : elle monte, son nombre compte, puis ses huit premières cartes arrivent l’une après l’autre', () => {
    const vue = poser(`<div class="view"><div class="kb pp-kb"><section class="kcol pp-col"><h3><span class="kcount">9</span></h3>${'<a class="kcard pp-c">Carte</a>'.repeat(9)}</section></div></div>`)
    entrerBlocs(vue)
    const debuts = (choix: string) => jouees.filter(({ element }) => element.matches(choix)).map(({ options }) => Number(options.delay))
    const [colonne] = debuts('.pp-col')
    expect(debuts('.pp-c').map((debut) => debut - colonne)).toEqual([160, 220, 280, 340, 400, 460, 520, 580])
    const montrees = [vue.querySelector('.kcount')?.textContent]
    vi.advanceTimersByTime(5000)
    expect([...montrees, vue.querySelector('.kcount')?.textContent]).toEqual(['0', '9'])
  })

  it('agent IA : portrait, phrase, puis chaque question ; sinon ses huit dernières bulles, chacune de son côté', () => {
    entrerAgent(poser('<section><div class="agt-ola"><span class="agt-av"></span><p>Bonjour</p><button class="agt-q"></button><button class="agt-q"></button></div></section>'), 0)
    expect(jouees.map(({ element, options }) => [element.className || element.tagName, options.delay])).toEqual([['agt-av', 0], ['P', 320], ['agt-q', 900], ['agt-q', 990]])
    jouees.length = 0
    entrerAgent(poser(`<section>${'<div class="agt-m eu"></div><div class="agt-m ia"></div>'.repeat(5)}</section>`), 0)
    expect(jouees).toHaveLength(8)
    expect(jouees.slice(0, 2).map(({ etapes }) => etapes[0].transform)).toEqual(['translate(18px,10px) scale(.96)', 'translate(-18px,10px) scale(.96)'])
  })

  it('réponse d’un agent IA : ses lignes arrivent l’une après l’autre, 26 au plus', () => {
    arriverReponse(poser(`<div><div class="agt-b">${'<p>Ligne</p>'.repeat(40)}</div></div>`))
    expect(jouees.map(({ element }) => element.tagName).filter((nom) => nom === 'P')).toHaveLength(26)
    expect(jouees.slice(1, 3).map(({ options }) => options.delay)).toEqual([60, 115])
  })

  it('le masque du titre part à la fin de son entrée', async () => {
    const vue = poser(ECRAN)
    entrerEnTete(vue)
    expect(vue.querySelector('.h1row')).toHaveClass('ax-clip')
    await Promise.resolve()
    await Promise.resolve()
    expect(vue.querySelector('.h1row')).not.toHaveClass('ax-clip')
  })
})

describe('frise d’un planning', () => {
  const ligne = (nom: string, gauche: number, haut: number) => `<div class="pg-r" data-haut="${haut}"><div class="pg-l"><b>${nom}</b></div><button class="pg-bt" style="left:${gauche}%"></button></div>`
  const placer = () => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function placeSimulee(this: Element) {
    return this.matches('.v5-ct') ? new DOMRect(0, 0, 800, 600) : new DOMRect(0, Number(this.closest<HTMLElement>('[data-haut]')?.dataset.haut ?? 0), 100, 40)
  })

  it('chaque barre se découvre, et d’autant plus tard qu’elle commence tard', () => {
    placer()
    const zone = poser(`<div class="v5-ct"><div class="pg-card"><div class="pg-r pg-h"></div>${ligne('A', 10, 100)}${ligne('B', 60, 140)}</div></div>`)
    entrerFrise(zone.firstElementChild!, 40)
    const retards = jouees.filter(({ element }) => element.matches('.pg-bt')).map(({ options }) => options.delay as number)
    expect(retards).toHaveLength(2)
    expect(retards[1] - retards[0]).toBe(14 + 50 * 9)
  })
  it('une ligne hors de la vue ne s’anime pas : elle est déjà là quand on y arrive', () => {
    placer()
    const zone = poser(`<div class="v5-ct"><div class="pg-card">${ligne('A', 10, 100)}${ligne('B', 60, 900)}</div></div>`)
    entrerFrise(zone.firstElementChild!, 0)
    expect(jouees.filter(({ element }) => element.matches('.pg-bt'))).toHaveLength(1)
  })
})

describe('pastille d’un groupe d’onglets', () => {
  it('glisse vers la nouvelle option, puis disparaît sans laisser de trace', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 40))
    const groupe = poser('<div class="tog3"><button>A</button><button>B</button></div>')
    const [a, b] = [...groupe.querySelectorAll('button')]
    glisserPastille(groupe, a, b)
    expect(groupe.querySelectorAll('.ax-th')).toHaveLength(1)
    expect(b).toHaveClass('ax-lim')
    await Promise.resolve()
    await Promise.resolve()
    dessiner(400)
    expect(groupe.querySelector('.ax-th')).toBeNull()
    expect([groupe.className, b.className]).toEqual(['tog3', ''])
  })

  it('même option, ou option absente : rien', () => {
    const groupe = poser('<div class="tog3"><button>A</button></div>')
    const a = groupe.querySelector('button')!
    glisserPastille(groupe, a, a)
    glisserPastille(groupe, undefined, a)
    expect(jouees).toEqual([])
  })
})
