// tests/lib/vitfixsignal-affiche-nom-long.test.ts
//
// Affiche A4 de Vitfix Signal : un nom ou une adresse longs ne passent sur rien d'autre (décision du 03/12/2026). VRAI
// jsPDF : seuls les appels text et roundedRect sont relevés, avec les lignes réellement produites. Données fictives.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pngSynthetique } from '../helpers/png-synthetique'

interface Bloc { texte: string; haut: number; bas: number; taille: number }
const blocs: Bloc[] = []
let cadre = { haut: 0, cote: 0 }

vi.mock('jspdf', async (importOriginal) => {
  const reel = await importOriginal<typeof import('jspdf')>()
  function jsPDF(options: ConstructorParameters<typeof reel.jsPDF>[0]) {
    const pdf = new reel.jsPDF(options)
    const texteReel = pdf.text.bind(pdf)
    const cadreReel = pdf.roundedRect.bind(pdf)
    pdf.text = ((texte: string, x: number, y: number, o?: { maxWidth?: number }) => {
      const taille = pdf.getFontSize()
      const mm = taille * (25.4 / 72)
      const lignes = o?.maxWidth ? (pdf.splitTextToSize(texte, o.maxWidth) as string[]).length : 1
      blocs.push({ texte, taille, haut: y - 0.75 * mm, bas: y + (lignes - 1) * mm * 1.15 + 0.25 * mm })
      return texteReel(texte, x, y, o as never)
    }) as typeof pdf.text
    pdf.roundedRect = ((x: number, y: number, l: number, h: number, rx: number, ry: number, s: string) => {
      cadre = { haut: y, cote: h }
      return cadreReel(x, y, l, h, rx, ry, s)
    }) as typeof pdf.roundedRect
    return pdf
  }
  return { ...reel, jsPDF }
})

const { affichePdfQr, matriceQr, TEXTES_AFFICHE_QR } = await import('@/lib/vitfixsignal/qr')

const URL_FICTIVE = `https://vitfix.io/cabinet-exemple/signalement/${'0'.repeat(32)}/`
const NOM_COURT = 'Résidence Exemple'
const ADRESSE_COURTE = '12 rue Exemple, 99000 Ville Exemple'
const allonger = (texte: string, n: number) => texte.repeat(Math.ceil(n / texte.length)).slice(0, n).trimEnd()
const NOM_2_LIGNES = 'Résidence Exemple du Grand Parc des Tilleuls Fictifs, bâtiments A à K'
const NOM_200 = allonger('Résidence Exemple du Grand Parc des Tilleuls Fictifs, ', 200)
const ADRESSE_300 = allonger('12 rue Exemple de la Longue Avenue Fictive, ', 300)
/** Logo le plus haut que le cadre accepte (20 mm). */
const LOGO = { png: pngSynthetique(320, 320, { couleur: [29, 65, 100, 255] }), largeur: 320, hauteur: 320 }

const bloc = (texte: string) => {
  const b = blocs.find((x) => x.texte === texte)
  if (!b) throw new Error(`texte absent de l'affiche : ${texte}`)
  return b
}

beforeEach(() => { blocs.length = 0; cadre = { haut: 0, cote: 0 } })

describe('affiche : nom et adresse longs', () => {
  it.each([
    ['nom sur deux lignes', NOM_2_LIGNES, ADRESSE_COURTE, false],
    ['nom sur deux lignes, avec logo', NOM_2_LIGNES, ADRESSE_COURTE, true],
    ['nom de 200 caractères', NOM_200, ADRESSE_COURTE, false],
    ['nom de 200 caractères, avec logo', NOM_200, ADRESSE_COURTE, true],
    ['adresse de 300 caractères, avec logo', NOM_COURT, ADRESSE_300, true],
    ['nom de 200 et adresse de 300 caractères, avec logo', NOM_200, ADRESSE_300, true],
  ])('%s : aucun texte ne passe sur un autre, le QR code reste grand', async (_cas, nom, adresse, avecLogo) => {
    await affichePdfQr({ nom, adresse, url: URL_FICTIVE, matrice: await matriceQr(URL_FICTIVE) }, avecLogo ? { logo: LOGO } : {})
    expect(bloc(nom).haut).toBeGreaterThanOrEqual(avecLogo ? 68 : 42)
    expect(bloc(nom).bas).toBeLessThanOrEqual(bloc(adresse).haut)
    expect(bloc(adresse).bas).toBeLessThanOrEqual(cadre.haut)
    expect(cadre.haut + cadre.cote).toBeLessThanOrEqual(bloc(TEXTES_AFFICHE_QR.scannez).haut)
    expect(bloc(TEXTES_AFFICHE_QR.scannez).bas).toBeLessThanOrEqual(bloc(TEXTES_AFFICHE_QR.explication).haut)
    expect(bloc(TEXTES_AFFICHE_QR.explication).bas).toBeLessThanOrEqual(bloc(TEXTES_AFFICHE_QR.danger).haut)
    expect(bloc(TEXTES_AFFICHE_QR.danger).bas).toBeLessThanOrEqual(bloc(URL_FICTIVE).haut)
    expect(cadre.cote).toBeGreaterThanOrEqual(75)
  })

  it.each([['sans logo', false, 0], ['avec logo', true, 22]] as const)('nom et adresse courts, %s : mise en page inchangée', async (_cas, avecLogo, decalage) => {
    await affichePdfQr({ nom: NOM_COURT, adresse: ADRESSE_COURTE, url: URL_FICTIVE, matrice: await matriceQr(URL_FICTIVE) }, avecLogo ? { logo: LOGO } : {})
    expect(bloc(NOM_COURT).taille).toBe(22)
    expect(bloc(NOM_COURT).haut).toBeCloseTo(60 + decalage - 0.75 * 22 * (25.4 / 72), 5)
    expect(bloc(ADRESSE_COURTE).taille).toBe(13)
    expect(bloc(ADRESSE_COURTE).haut).toBeCloseTo(70 + decalage - 0.75 * 13 * (25.4 / 72), 5)
    expect(cadre).toEqual({ haut: 80 + decalage, cote: 105 })
  })

  it('sans adresse : le nom long ne passe pas sur le QR code', async () => {
    await affichePdfQr({ nom: NOM_200, adresse: '', url: URL_FICTIVE, matrice: await matriceQr(URL_FICTIVE) }, { logo: LOGO })
    expect(bloc(NOM_200).bas).toBeLessThanOrEqual(cadre.haut)
  })
})
