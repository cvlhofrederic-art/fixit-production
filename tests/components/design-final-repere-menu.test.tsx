/**
 * Menu latéral du design final : à chaque changement d'écran, le repère jaune glisse de l'entrée quittée à l'entrée
 * ouverte (components/dashboard/final/repere-menu.ts), puis il ne reste rien de lui. jsdom ne dessine pas : les places
 * sont données ici.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'

vi.mock('@/lib/auth/panneau-admin', () => ({ useLienPanneauAdmin: () => null }))

import MenuNouveau from '@/components/dashboard/nouveau/MenuNouveau'
import type { GroupeMenuNouveau } from '@/components/dashboard/nouveau/menu-nouveau'
import { CLE_COULEUR_MENU } from '@/components/dashboard/nouveau/reglages-affichage'

const entree = (id: string) => ({ id, section: id, libelle: id })
const GROUPES: GroupeMenuNouveau[] = [
  { id: 'gestion', nom: 'Gestion', entrees: [entree('home'), entree('devis')] },
  { id: 'commercial', nom: 'Commercial', entrees: [entree('factures'), entree('cachee')] },
]
/** Haut de chaque entrée à l'écran ; « cachee » est dans une rubrique repliée, donc sans largeur. */
const HAUTS: Record<string, number> = { home: 100, devis: 200, factures: 900 }

const jouees: Array<{ element: Element; etapes: Keyframe[]; options: KeyframeAnimationOptions }> = []
let droiteDuMenu = 284

beforeEach(() => {
  jouees.length = 0
  droiteDuMenu = 284
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(284)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.matches('.dn-nav')) return new DOMRect(droiteDuMenu - 284, 0, 284, 600)
    const haut = HAUTS[this.getAttribute('data-libelle') ?? '']
    return haut === undefined || !this.isConnected ? new DOMRect() : new DOMRect(droiteDuMenu - 268, haut, 252, 44)
  })
  Element.prototype.animate = function (etapes, options) {
    jouees.push({ element: this, etapes: etapes as Keyframe[], options: options as KeyframeAnimationOptions })
    return { finished: Promise.resolve() } as unknown as Animation
  }
})
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'animate')
  localStorage.clear()
})

const menu = (activePage: string, designFinal = true, groupes = GROUPES) => (
  <MenuNouveau
    orgRole="pro_societe" groupes={groupes} activePage={activePage} navigateTo={() => {}} demanderDeconnexion={() => {}}
    isPt={false} ouvert={false} fermer={() => {}} designFinal={designFinal}
  />
)
const repere = () => document.querySelector<HTMLElement>('.dn-nav > .ax-th')

describe('repère jaune du menu final', () => {
  it('glisse vers l’écran ouvert, puis disparaît sans laisser de trace', async () => {
    const vue = render(menu('home'))
    expect(jouees).toEqual([])
    vue.rerender(menu('devis'))
    expect(repere()?.style.top).toBe('200px')
    expect(jouees[0]).toMatchObject({ etapes: [{ transform: 'translateY(-100px)' }, { transform: 'none' }], options: { duration: 420 } })
    // Le texte de l'entrée ouverte part de la couleur du menu, blanc par défaut, et passe à l'encre sous le repère.
    const ouverte = screen.getByRole('button', { name: 'devis' })
    expect(jouees[1].element).toBe(ouverte)
    expect(jouees[1].etapes[0]).toEqual({ color: '#33332F' })
    await act(async () => {})
    expect(repere()).toBeNull()
    expect(document.querySelector('.dn-nav')?.className).toBe('dn-nav')
    expect(ouverte.className).toBe('dn-item on')
    // Le suivant part de l'écran quitté, pas du premier.
    vue.rerender(menu('home'))
    expect(jouees[2].etapes[0]).toEqual({ transform: 'translateY(100px)' })
  })

  it('menu noir : le texte de l’entrée ouverte part du clair', () => {
    localStorage.setItem(CLE_COULEUR_MENU, 'noir')
    const vue = render(menu('home'))
    vue.rerender(menu('devis'))
    expect(jouees[1].etapes[0]).toEqual({ color: '#D9D9D4' })
  })

  it('d’un bout à l’autre du menu, il part de plus près', () => {
    const vue = render(menu('home'))
    vue.rerender(menu('factures'))
    expect(jouees[0].etapes[0]).toEqual({ transform: 'translateY(-420px)' })
  })

  it('écran ouvert que le compte a rangé dans une autre rubrique : aucun mouvement, puis le repère part bien de lui', () => {
    const vue = render(menu('home'))
    const ranges = [{ ...GROUPES[0], entrees: [entree('devis')] }, { ...GROUPES[1], entrees: [entree('home'), entree('factures')] }]
    vue.rerender(menu('home', true, ranges))
    expect(jouees).toEqual([])
    vue.rerender(menu('devis', true, ranges))
    expect(jouees[0].etapes[0]).toEqual({ transform: 'translateY(-100px)' })
  })

  it.each([
    ['design actuel', 'devis', false, false],
    ['design final choisi à l’instant, même écran', 'home', false, true],
    ['écran absent du menu', 'inconnu', true, true],
    ['entrée d’une rubrique qui se déplie', 'cachee', true, true],
  ])('%s : aucun mouvement', (_cas, suivant, avant, apres) => {
    const vue = render(menu('home', avant))
    vue.rerender(menu(suivant, apres))
    expect(jouees).toEqual([])
  })

  it('tiroir fermé, hors de l’écran : aucun mouvement', () => {
    droiteDuMenu = -10
    const vue = render(menu('home'))
    vue.rerender(menu('devis'))
    expect(jouees).toEqual([])
  })
})
