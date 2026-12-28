/** Défilement jusqu'au détail ouvert depuis une liste (components/dashboard/final/commun/montrerLeDetail.ts). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { montrerLeDetail } from '@/components/dashboard/final/commun/montrerLeDetail'

/** Une liste de 200 à 800 dans une zone qui commence à 70 et a déjà défilé de 500. Rend le défilement obtenu. */
function defilement(detail: { haut: number; contenuJusquA: number }): number {
  document.body.innerHTML = '<div class="v5-ct"><div class="liste"></div><div class="detail"><article></article></div></div>'
  const places: Record<string, DOMRect> = {
    'v5-ct': new DOMRect(0, 70, 1000, 700), liste: new DOMRect(0, 200, 400, 600), detail: new DOMRect(500, detail.haut, 400, 600),
    '': new DOMRect(500, detail.haut, 400, detail.contenuJusquA - detail.haut),
  }
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return places[this.className] })
  const zone = document.querySelector<HTMLElement>('.v5-ct')!
  zone.scrollTop = 500
  montrerLeDetail(document.querySelector<HTMLElement>('.liste'))
  return zone.scrollTop
}

describe('détail ouvert', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it.each([
    ['sous la liste : l\'écran descend', { haut: 900, contenuJusquA: 1200 }, 1330],
    ['à côté, encore à l\'écran : rien ne bouge', { haut: -300, contenuJusquA: 120 }, 500],
    ['à côté, sorti par le haut : l\'écran remonte', { haut: -300, contenuJusquA: 60 }, 130],
  ])('%s', (_cas, detail, attendu) => {
    expect(defilement(detail)).toBe(attendu)
  })

  it('hors d\'un écran, ou sans détail : sans effet', () => {
    document.body.innerHTML = '<div class="liste"></div>'
    expect(() => montrerLeDetail(document.querySelector<HTMLElement>('.liste'))).not.toThrow()
    expect(() => montrerLeDetail(null)).not.toThrow()
  })
})
