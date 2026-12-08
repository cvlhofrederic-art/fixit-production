// tests/components/vitfixsignal/constat-dde-signature.test.tsx
//
// Signature tracée à l'écran dans l'outil de constat (décision du 07/12/2026, brouillon soumis pour accord) :
//   - une zone par partie, nommée pour les lecteurs d'écran ; la zone peut rester vide ;
//   - un tracé rend une image PNG rognée à son contour ; « Effacer la signature » rend null et vide la zone ;
//   - zone vide ou navigateur sans dessin : aucune image.
// jsdom ne dessine pas : le contexte 2D est simulé (pixels opaques du tracé donnés par le test).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SignatureConstatDdeQr, { imageSignatureConstatDde } from '@/components/vitfixsignal/constat-dde/SignatureConstatDdeQr'
import { TEXTES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/textes'

const t = TEXTES_CONSTAT_DDE.signature
const LARGEUR = 40
const HAUTEUR = 20

/** Contexte 2D simulé : `opaques` = pixels tracés (x, y). */
function contexteSimule(opaques: Array<[number, number]>) {
  const data = new Uint8ClampedArray(LARGEUR * HAUTEUR * 4)
  for (const [x, y] of opaques) data[(y * LARGEUR + x) * 4 + 3] = 255
  return {
    getImageData: vi.fn(() => ({ data })),
    drawImage: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
    stroke: vi.fn(), save: vi.fn(), restore: vi.fn(), setTransform: vi.fn(), clearRect: vi.fn(),
  }
}

let contexte: ReturnType<typeof contexteSimule> | null
const tailles: Array<[number, number]> = []

beforeEach(() => {
  contexte = contexteSimule([[10, 5], [22, 12]])
  tailles.length = 0
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => contexte) as unknown as HTMLCanvasElement['getContext'])
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (this: HTMLCanvasElement) {
    tailles.push([this.width, this.height])
    return 'data:image/png;base64,AAAA'
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: LARGEUR, height: HAUTEUR } as DOMRect)
})
afterEach(() => vi.restoreAllMocks())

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
})
