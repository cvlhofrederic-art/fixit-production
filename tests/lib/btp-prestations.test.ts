// tests/lib/btp-prestations.test.ts
//
// Règles du catalogue d'une société BTP ajoutées pour l'écran Prestations du design final (lib/btp/prestations.ts : lots
// montrés, marge d'un matériau), et ses calculs d'affichage (components/dashboard/final/prestations/lignes.ts).

import { describe, expect, it } from 'vitest'
import { BrickWall, Construction, Package, Wrench } from 'lucide-react'
import {
  atteintLeRepere, empreinte, fauteDeLaSaisie, habillageDuLot, margeEcrite, prixEcrit, tuileDeLaDepense,
} from '@/components/dashboard/final/prestations/lignes'
import {
  LOTS_PRESTATIONS, lotsAvecPrestations, margeDuMateriau, saisieDe, saisieVierge, type FourchettePrix, type PrestationItem,
} from '@/lib/btp/prestations'
import { propre } from '../helpers/ecran-final'

const fixe = (prix: number): FourchettePrix => ({ min: prix, max: prix })
const element = (plus: Partial<PrestationItem>): PrestationItem => ({ id: 1, name: 'Muro', type: 'prest', lot: 'gros_oeuvre', unit: 'u', price: fixe(10), ...plus })
const cles = (lots: ReturnType<typeof lotsAvecPrestations>) => lots.map(({ key }) => key)

describe('lotsAvecPrestations', () => {
  const electricite = LOTS_PRESTATIONS.filter(({ key }) => key === 'electricite')

  it('ajoute les lots remplis, dans l’ordre des corps d’état, un lot inconnu en dernier et nommé par sa clé', () => {
    const lots = lotsAvecPrestations(electricite, [element({ lot: 'ancien' }), element({ lot: 'peinture' }), element({ lot: 'gros_oeuvre' }), element({ lot: 'ancien' })])
    expect(cles(lots)).toEqual(['gros_oeuvre', 'electricite', 'peinture', 'ancien'])
    expect(lots[3]).toMatchObject({ label: 'ancien', labelPt: 'ancien' })
  })

  it('le lot d’un matériau ou d’une dépense ne compte pas', () => {
    expect(cles(lotsAvecPrestations(electricite, [element({ type: 'mat', lot: 'peinture' }), element({ type: 'frais', lot: 'ancien' })]))).toEqual(['electricite'])
  })
})

describe('marge d’un matériau', () => {
  it('sur le prix d’achat, au plus bas des deux fourchettes', () => {
    expect(margeDuMateriau({ price: { min: 30, max: 99 }, priceAchat: { min: 20, max: 98 } })).toBe(50)
    expect(margeDuMateriau({ price: fixe(15), priceAchat: fixe(20) })).toBe(-25)
  })

  it.each([
    ['sans prix d’achat', fixe(10), null], ['prix d’achat à 0', fixe(10), fixe(0)], ['prix de vente à 0', fixe(0), fixe(10)],
    ['prix illisible d’un ancien catalogue', fixe(10), fixe(Number.NaN)],
  ])('%s : inconnue', (_, price, priceAchat) => {
    expect(margeDuMateriau({ price, priceAchat })).toBeNull()
  })

  it('s’écrit et se colore d’après sa valeur arrondie', () => {
    expect([49.4, 49.6, -4.6].map((marge) => [propre(margeEcrite(marge, '+')), atteintLeRepere(marge)])).toEqual([['+49 %', false], ['+50 %', true], ['−5 %', false]])
    expect(propre(margeEcrite(50))).toBe('50 %')
    // Ni « −0 % » ni « +0 % » mal signé autour de zéro.
    expect(propre(margeEcrite(-0.2))).toBe('0 %')
  })
})

describe('prixEcrit', () => {
  it('fixe ou en fourchette, au centime, TVA ajoutée à la demande', () => {
    expect(propre(prixEcrit(fixe(12.5), false))).toBe('12,50 €')
    expect(propre(prixEcrit({ min: 1200, max: 1350 }, true))).toBe('1 200 € a 1 350 €')
    expect(propre(prixEcrit({ min: 0, max: 9.99 }, false, 20))).toBe('0 € à 11,99 €')
  })

  it('rien pour un prix absent ou laissé vide', () => {
    expect([prixEcrit(null, true), prixEcrit(undefined, true), prixEcrit(fixe(0), true, 23)]).toEqual([null, null, null])
  })
})

it('icône d’un lot, d’une dépense ; neutre quand rien n’est reconnu', () => {
  expect([habillageDuLot('gros_oeuvre').icone, habillageDuLot('ancien').icone]).toEqual([BrickWall, Wrench])
  expect(['Location d’échafaudage', 'Aluguer de andaime', 'Déplacement'].map((nom) => tuileDeLaDepense(nom).icone)).toEqual([Construction, Construction, Package])
})

describe('saisie de la fenêtre', () => {
  const saisie = (plus: Partial<PrestationItem>) => saisieDe(element(plus))

  it('première faute dans l’ordre de la fenêtre', () => {
    expect(fauteDeLaSaisie(saisie({}))).toBeNull()
    expect(fauteDeLaSaisie(saisie({ name: ' ', price: fixe(-1) }))?.champ).toBe('nom')
    expect(fauteDeLaSaisie(saisie({ type: 'mat', price: fixe(-1), priceAchat: { min: 5, max: 2 } }))?.champ).toBe('achat.max')
    expect(fauteDeLaSaisie(saisie({ type: 'mat', price: fixe(-1), priceAchat: fixe(3) }))?.champ).toBe('vente.min')
  })

  it('un maximum resté d’une fourchette décochée n’est pas une faute', () => {
    expect(fauteDeLaSaisie({ ...saisie({ price: { min: 5, max: 2 } }), fourchetteVente: false })).toBeNull()
  })

  it('l’empreinte change avec la saisie, pas avec un champ vidé qui n’a jamais été rempli', () => {
    const vierge = saisieVierge('mat', 'peinture')
    const avec = (champs: Partial<typeof vierge.champs>) => empreinte({ ...vierge, champs: { ...vierge.champs, ...champs } })
    expect(avec({ ref: '' })).toBe(empreinte(vierge))
    expect(avec({ ref: 'A' })).not.toBe(empreinte(vierge))
  })
})
