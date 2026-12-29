// tests/components/vitfixsignal/constat-dde-signature.test.tsx
//
// Signature tracée à l'écran dans l'outil de constat (décision du 07/12/2026, brouillon soumis pour accord) :
//   - une zone par partie, nommée pour les lecteurs d'écran ; la zone peut rester vide ;
//   - un tracé rend une image PNG rognée à son contour ; « Effacer la signature » rend null et vide la zone ;
//   - zone vide ou navigateur sans dessin : aucune image ;
//   - au remontage (« Précédent » puis « Suivant », « Modifier mes réponses »), l'image déjà tracée est redessinée ;
//   - fenêtre redimensionnée ou téléphone tourné : la zone reprend sa taille affichée et le tracé est redessiné ;
//   - densité d'écran bornée (audit du lot 2 du constat Signal'Eau, B4) : l'image ne dépasse jamais le plafond du lien ;
//   - signature reçue par un lien (audit du lot 2, M2) : zone en lecture seule, seul « retirer » est proposé.
// jsdom ne dessine pas : le contexte 2D est simulé (pixels opaques du tracé donnés par le test).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SignatureConstatDdeQr, { imageSignatureConstatDde } from '@/components/vitfixsignal/constat-dde/SignatureConstatDdeQr'
import {
  DENSITE_SIGNATURE_MAX, SIGNATURE_HAUTEUR_MAX as HAUTEUR_MAX_DES_FORMES, SIGNATURE_LARGEUR_MAX as LARGEUR_MAX_DES_FORMES,
} from '@/lib/vitfixsignal/constat-dde/formes'
import { SIGNATURE_HAUTEUR_MAX, SIGNATURE_LARGEUR_MAX } from '@/lib/vitfixsignal/constat-dde/liens'
import { TEXTES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/textes'

const t = TEXTES_CONSTAT_DDE.signature
const LARGEUR = 40
const HAUTEUR = 20

/** Contexte 2D simulé : `opaques` = pixels tracés (x, y), dans une zone de `largeur` × `hauteur` pixels. */
function contexteSimule(opaques: Array<[number, number]>, largeur = LARGEUR, hauteur = HAUTEUR) {
  const data = new Uint8ClampedArray(largeur * hauteur * 4)
  for (const [x, y] of opaques) data[(y * largeur + x) * 4 + 3] = 255
  return {
    getImageData: vi.fn(() => ({ data })),
    drawImage: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
    stroke: vi.fn(), save: vi.fn(), restore: vi.fn(), setTransform: vi.fn(), clearRect: vi.fn(),
  }
}

let contexte: ReturnType<typeof contexteSimule> | null
const tailles: Array<[number, number]> = []
let cadre = { left: 0, top: 0, width: LARGEUR, height: HAUTEUR }

/** Image du navigateur simulée : « chargée » dès que sa source est posée (jsdom ne décode pas les images). */
class ImageSimulee {
  onload: (() => void) | null = null
  width = 20
  height = 10
  #src = ''
  get src() { return this.#src }
  set src(valeur: string) {
    this.#src = valeur
    this.onload?.()
  }
}

beforeEach(() => {
  contexte = contexteSimule([[10, 5], [22, 12]])
  tailles.length = 0
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => contexte) as unknown as HTMLCanvasElement['getContext'])
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (this: HTMLCanvasElement) {
    tailles.push([this.width, this.height])
    return 'data:image/png;base64,AAAA'
  })
  cadre = { left: 0, top: 0, width: LARGEUR, height: HAUTEUR }
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockImplementation(() => cadre as DOMRect)
  vi.stubGlobal('Image', ImageSimulee)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('image du tracé', () => {
  it('rognée au contour du tracé, avec une marge de 6 points bornée à la zone', () => {
    const zone = document.createElement('canvas')
    zone.width = LARGEUR
    zone.height = HAUTEUR
    expect(imageSignatureConstatDde(zone)).toBe('data:image/png;base64,AAAA')
    // Tracé de (10,5) à (22,12) : x de 4 à 28, y de 0 (borné) à 18.
    expect(tailles).toEqual([[24, 18]])
    expect(contexte?.drawImage).toHaveBeenCalledWith(zone, 4, 0, 24, 18, 0, 0, 24, 18)
  })

  // Correction du tour 1 (S1) : la hauteur de la zone suit la taille de la police (rem) ; avec une grande police et un
  // écran dense, elle dépasse le plafond d'une signature de lien (en pixels), et l'envoi de l'invité était refusé à
  // chaque essai. L'image est réduite, dans ses proportions, jamais agrandie.
  it.each([
    ['plus haute que le plafond', 40, 700, [[10, 5], [22, 690]], [4, 0, 24, 696], [19, SIGNATURE_HAUTEUR_MAX]],
    ['plus large que le plafond', 3000, 20, [[10, 5], [2990, 12]], [4, 0, 2992, 18], [SIGNATURE_LARGEUR_MAX, 14]],
    ['au plafond exact', SIGNATURE_LARGEUR_MAX, SIGNATURE_HAUTEUR_MAX, [[0, 0], [SIGNATURE_LARGEUR_MAX - 1, SIGNATURE_HAUTEUR_MAX - 1]],
      [0, 0, SIGNATURE_LARGEUR_MAX, SIGNATURE_HAUTEUR_MAX], [SIGNATURE_LARGEUR_MAX, SIGNATURE_HAUTEUR_MAX]],
  ] as const)('zone %s : l’image tient dans les limites d’une signature de lien', (_cas, largeur, hauteur, opaques, rogne, attendue) => {
    const zone = document.createElement('canvas')
    zone.width = largeur
    zone.height = hauteur
    contexte = contexteSimule(opaques.map(([x, y]) => [x, y]), largeur, hauteur)
    expect(imageSignatureConstatDde(zone)).toBe('data:image/png;base64,AAAA')
    expect(tailles).toEqual([attendue])
    expect(tailles[0][0]).toBeLessThanOrEqual(SIGNATURE_LARGEUR_MAX)
    expect(tailles[0][1]).toBeLessThanOrEqual(SIGNATURE_HAUTEUR_MAX)
    // Tout le tracé rogné est dessiné dans l'image réduite : rien n'est coupé.
    expect(contexte?.drawImage).toHaveBeenCalledWith(zone, ...rogne, 0, 0, ...attendue)
  })

  it('plafonds d’une signature : ceux du contrôle de la réponse d’un lien, dans le module sans dépendance', () => {
    expect([SIGNATURE_LARGEUR_MAX, SIGNATURE_HAUTEUR_MAX]).toEqual([LARGEUR_MAX_DES_FORMES, HAUTEUR_MAX_DES_FORMES])
    expect([LARGEUR_MAX_DES_FORMES, HAUTEUR_MAX_DES_FORMES]).toEqual([2400, 560])
  })

  it('rien de tracé, zone sans taille ou navigateur sans dessin : aucune image', () => {
    const zone = document.createElement('canvas')
    zone.width = LARGEUR
    zone.height = HAUTEUR
    contexte = contexteSimule([])
    expect(imageSignatureConstatDde(zone)).toBeNull()
    contexte = contexteSimule([[1, 1]])
    zone.width = 0
    expect(imageSignatureConstatDde(zone)).toBeNull()
    zone.width = LARGEUR
    contexte = null
    expect(imageSignatureConstatDde(zone)).toBeNull()
    expect(tailles).toEqual([])
  })
})

describe('zone de signature', () => {
  it('une zone nommée par partie, vide au départ, sans lien d’effacement', () => {
    render(<SignatureConstatDdeQr partie="B" signee={false} onChange={vi.fn()} />)
    expect(screen.getByRole('img', { name: 'Zone de signature de la partie B' })).toBeInTheDocument()
    expect(screen.getByText('Signature de la partie B')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(t.vide)
    expect(screen.queryByRole('button', { name: t.effacer })).toBeNull()
  })

  it('un tracé rend son image ; un déplacement sans appui ne trace rien', () => {
    const onChange = vi.fn()
    render(<SignatureConstatDdeQr partie="A" signee={false} onChange={onChange} />)
    const zone = screen.getByRole('img', { name: 'Zone de signature de la partie A' })
    fireEvent.pointerMove(zone, { clientX: 5, clientY: 5 })
    fireEvent.pointerUp(zone)
    expect(contexte?.stroke).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.pointerDown(zone, { clientX: 10, clientY: 5, pointerId: 1 })
    fireEvent.pointerMove(zone, { clientX: 22, clientY: 12, pointerId: 1 })
    fireEvent.pointerUp(zone, { pointerId: 1 })
    expect(contexte?.stroke).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('data:image/png;base64,AAAA')
  })

  it('signée : état annoncé, « Effacer la signature » vide la zone et rend null', () => {
    const onChange = vi.fn()
    render(<SignatureConstatDdeQr partie="A" signee onChange={onChange} />)
    expect(screen.getByRole('status')).toHaveTextContent(t.signee)
    fireEvent.click(screen.getByRole('button', { name: t.effacer }))
    expect(contexte?.clearRect).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('remontée avec une signature déjà tracée : l’image est redessinée dans la zone, entière et centrée', () => {
    render(<SignatureConstatDdeQr partie="A" signee image="data:image/png;base64,BBBB" onChange={vi.fn()} />)
    expect(contexte?.drawImage).toHaveBeenCalledTimes(1)
    const [image, x, y, l, h] = (contexte?.drawImage.mock.calls[0] ?? []) as unknown as [ImageSimulee, number, number, number, number]
    expect(image.src).toBe('data:image/png;base64,BBBB')
    // Image de 20 × 10 dans une zone de 40 × 20 : taille d'origine, centrée.
    expect([x, y, l, h]).toEqual([10, 5, 20, 10])
  })

  it('montée sans signature : rien n’est dessiné', () => {
    render(<SignatureConstatDdeQr partie="A" signee={false} onChange={vi.fn()} />)
    expect(contexte?.drawImage).not.toHaveBeenCalled()
  })

  it('fenêtre redimensionnée ou téléphone tourné : la zone reprend sa taille, le tracé est redessiné ; taille inchangée : rien', () => {
    render(<SignatureConstatDdeQr partie="A" signee image="data:image/png;base64,BBBB" onChange={vi.fn()} />)
    const zone = screen.getByRole('img', { name: 'Zone de signature de la partie A' }) as HTMLCanvasElement
    expect([zone.width, zone.height]).toEqual([LARGEUR, HAUTEUR])
    // Défilement sur téléphone (barre d'adresse qui se replie) : l'événement arrive, la zone n'a pas changé.
    fireEvent(window, new Event('resize'))
    expect(contexte?.drawImage).toHaveBeenCalledTimes(1)
    // Téléphone tourné : la zone est plus étroite ; l'image, trop large, est réduite pour y tenir.
    cadre = { left: 0, top: 0, width: 16, height: HAUTEUR }
    fireEvent(window, new Event('resize'))
    expect([zone.width, zone.height]).toEqual([16, HAUTEUR])
    expect(contexte?.drawImage).toHaveBeenCalledTimes(2)
    const [, x, y, l, h] = (contexte?.drawImage.mock.calls[1] ?? []) as unknown as [ImageSimulee, number, number, number, number]
    expect([x, y, l, h]).toEqual([0, 6, 16, 8])
  })

  it('densité d’écran au-delà du plafond (zoom fort) : la zone reste à la densité 5, sous le plafond de taille d’une signature de lien', () => {
    const densite = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')
    Object.defineProperty(window, 'devicePixelRatio', { value: 8, configurable: true })
    try {
      cadre = { left: 0, top: 0, width: 480, height: 112 }
      render(<SignatureConstatDdeQr partie="B" signee={false} onChange={vi.fn()} />)
      const zone = screen.getByRole('img', { name: 'Zone de signature de la partie B' }) as HTMLCanvasElement
      expect(DENSITE_SIGNATURE_MAX).toBe(5)
      expect([zone.width, zone.height]).toEqual([SIGNATURE_LARGEUR_MAX, SIGNATURE_HAUTEUR_MAX])
      expect(contexte?.scale).toHaveBeenCalledWith(5, 5)
    } finally {
      if (densite) Object.defineProperty(window, 'devicePixelRatio', densite)
      else Reflect.deleteProperty(window, 'devicePixelRatio')
    }
  })

  it('signature reçue par un lien : zone en lecture seule (ni tracé ni « Effacer »), état annoncé ; « retirer » vide la zone et prévient', () => {
    const onChange = vi.fn()
    const onRetirer = vi.fn()
    render(<SignatureConstatDdeQr partie="B" signee image="data:image/png;base64,BBBB" onChange={onChange} recue={{ etat: 'Signature reçue.', retirer: 'Retirer la signature reçue', onRetirer }} />)
    const zone = screen.getByRole('img', { name: 'Zone de signature de la partie B' })
    expect(screen.getByRole('status')).toHaveTextContent('Signature reçue.')
    expect(screen.queryByRole('button', { name: t.effacer })).toBeNull()
    fireEvent.pointerDown(zone, { clientX: 10, clientY: 5, pointerId: 1 })
    fireEvent.pointerMove(zone, { clientX: 22, clientY: 12, pointerId: 1 })
    fireEvent.pointerUp(zone, { pointerId: 1 })
    expect(contexte?.stroke).not.toHaveBeenCalled()
    expect(contexte?.fill).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la signature reçue' }))
    expect(contexte?.clearRect).toHaveBeenCalledTimes(1)
    expect(onRetirer).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('un nouveau tracé après un redimensionnement n’est pas perdu au redimensionnement suivant', () => {
    const onChange = vi.fn()
    const { rerender } = render(<SignatureConstatDdeQr partie="A" signee={false} onChange={onChange} />)
    const zone = screen.getByRole('img', { name: 'Zone de signature de la partie A' })
    fireEvent.pointerDown(zone, { clientX: 10, clientY: 5, pointerId: 1 })
    fireEvent.pointerUp(zone, { pointerId: 1 })
    rerender(<SignatureConstatDdeQr partie="A" signee image="data:image/png;base64,AAAA" onChange={onChange} />)
    // Le tracé en cours n'est pas redessiné par-dessus lui-même.
    expect(contexte?.drawImage).not.toHaveBeenCalledWith(expect.any(ImageSimulee), expect.anything(), expect.anything(), expect.anything(), expect.anything())
    cadre = { left: 0, top: 0, width: 30, height: HAUTEUR }
    fireEvent(window, new Event('resize'))
    const dessins = (contexte?.drawImage.mock.calls ?? []).filter(([i]) => i instanceof ImageSimulee)
    expect(dessins).toHaveLength(1)
    expect((dessins[0][0] as unknown as ImageSimulee).src).toBe('data:image/png;base64,AAAA')
  })
})
