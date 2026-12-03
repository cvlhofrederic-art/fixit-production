// tests/lib/vitfixsignal-affiche-apparence.test.ts
//
// Affiche A4 de Vitfix Signal (décision du 02/12/2026, maquette « principale » validée par le référent métier) : texte
// exact, plus de « immédiatement », ligne du 112, bandeau noir, logo en texte (« VIT » jaune), cadre jaune du QR code.
// jsPDF est simulé (appels relevés) ; le canvas aussi. Données fictives.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Appel = [string, ...unknown[]]
const appels: Appel[] = []

vi.mock('jspdf', () => ({
  jsPDF: class {
    constructor() {
      return new Proxy(this, {
        get: (_c, nom) => {
          if (typeof nom === 'symbol') return undefined
          return (...args: unknown[]) => {
            appels.push([String(nom), ...args])
            if (nom === 'getTextWidth') return String(args[0]).length * 2
            if (nom === 'splitTextToSize') return [args[0]]
            return nom === 'output' ? new Blob(['%PDF-simule'], { type: 'application/pdf' }) : undefined
          }
        },
      })
    }
  },
}))

const { affichePdfQr, matriceQr, TEXTES_AFFICHE_QR } = await import('@/lib/vitfixsignal/qr')

beforeEach(() => {
  appels.length = 0
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ fillStyle: '', fillRect: () => undefined }) as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (this: HTMLCanvasElement) {
    return `data:image/png;base64,QR-${this.width}x${this.height}`
  })
})
afterEach(() => vi.restoreAllMocks())

const COPRO = { nom: 'Résidence Exemple', adresse: '12 rue Exemple', url: `https://vitfix.io/cabinet-exemple/signalement/${'a'.repeat(32)}/` }
const textes = () => appels.filter((a) => a[0] === 'text').map((a) => String(a[1]))

describe('affiche principale : texte', () => {
  it('texte exact : « … reçoit votre signalement par e-mail. », puis la ligne du 112, sans « immédiatement »', async () => {
    await affichePdfQr({ ...COPRO, matrice: await matriceQr(COPRO.url) })
    expect(TEXTES_AFFICHE_QR.explication).toBe(
      "Décrivez le problème (fuite, panne, ascenseur, parties communes...) et laissez vos coordonnées : l'administrateur de la copropriété reçoit votre signalement par e-mail.",
    )
    expect(TEXTES_AFFICHE_QR.danger).toBe('En cas de danger immédiat (incendie, gaz, personne en danger), appelez le 112.')
    const tous = textes()
    expect(tous).toContain(TEXTES_AFFICHE_QR.explication)
    expect(tous).toContain(TEXTES_AFFICHE_QR.danger)
    expect(tous.indexOf(TEXTES_AFFICHE_QR.danger)).toBeGreaterThan(tous.indexOf(TEXTES_AFFICHE_QR.explication))
    expect(tous.join(' ')).not.toMatch(/immédiatement/)
  })

  it('le nom du produit n’est plus écrit « VITFIX SIGNAL » : logo en texte « VIT » + « FIX » + « Signal »', async () => {
    await affichePdfQr({ ...COPRO, matrice: await matriceQr(COPRO.url) })
    const tous = textes()
    expect(tous).not.toContain('VITFIX SIGNAL')
    expect(tous.slice(0, 4)).toEqual(['VIT', 'FIX', 'Signal', 'Un problème dans la copropriété ?'])
  })
})

describe('affiche principale : couleurs', () => {
  it('bandeau noir de 42 mm, « VIT » jaune, « FIX » et « Signal » blancs, cadre jaune du QR code, QR avec marge de 4 modules', async () => {
    await affichePdfQr({ ...COPRO, matrice: await matriceQr(COPRO.url) })
    expect(appels.find((a) => a[0] === 'setFillColor')).toEqual(['setFillColor', 13, 13, 13])
    expect(appels.find((a) => a[0] === 'rect')).toEqual(['rect', 0, 0, 210, 42, 'F'])
    const i = appels.findIndex((a) => a[0] === 'text' && a[1] === 'VIT')
    expect(appels[i - 1]).toEqual(['setTextColor', 255, 214, 0])
    expect(appels.findIndex((a) => a[0] === 'text' && a[1] === 'FIX')).toBeGreaterThan(i)
    expect(appels.filter((a) => a[0] === 'setFillColor').some((a) => a[1] === 255 && a[2] === 214 && a[3] === 0)).toBe(true)
    const cadre = appels.find((a) => a[0] === 'roundedRect') as Appel
    expect(cadre.slice(3, 5)).toEqual([105, 105])
    const image = appels.find((a) => a[0] === 'addImage') as Appel
    // (modules + 2 × 4 de marge de silence) × 16 pixels par module
    expect(String(image[1])).toMatch(/QR-(\d+)x\1/)
    const cote = Number(/QR-(\d+)x/.exec(String(image[1]))?.[1])
    const m = await matriceQr(COPRO.url)
    expect(cote).toBe((m.taille + 8) * 16)
    for (const ancienne of [[13, 27, 46], [201, 168, 76], [74, 94, 120], [31, 45, 61]]) {
      expect(appels.some((a) => a[0] === 'setTextColor' && a[1] === ancienne[0] && a[2] === ancienne[1] && a[3] === ancienne[2])).toBe(false)
    }
  })
})
