/**
 * Comptabilité & Fiscalité (design final), refaite à la main : des sociétés tirées au hasard, dont chaque chiffre est recalculé
 * ici en centimes, sans rien reprendre du code vérifié, puis comparé au sien.
 */
import { describe, expect, it } from 'vitest'
import { resultatAnnuel, type Contabilidade } from '@/components/dashboard/final/contabilidade/useContabilidade'
import { compte, deLaPeriode, depensesDesChantiers, depensesHT, depensesSaisies, totalDesVentes, tvaDeductible, ventesDe } from '@/lib/btp/contabilidade'
import type { PeriodeCompta } from '@/lib/btp/depenses-par-obra'
import type { Facture } from '@/lib/btp/factures'
import { facturationDuPainel } from '@/lib/btp/painel'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'
import { numeroDe } from '@/lib/documents/liste-effective'

type Pays = 'FR' | 'PT'

/** Suite de nombres toujours la même pour une même graine. */
function tirage(graine: number) {
  let etat = graine
  const suivant = (): number => {
    etat = (etat * 48271) % 2147483647
    return etat / 2147483647
  }
  const entre = (min: number, max: number): number => Math.floor(min + suivant() * (max - min + 1))
  return { entre, un: <T,>(liste: readonly T[]): T => liste[entre(0, liste.length - 1)] }
}

const DATES = [
  '2029-12-31', '2030-01-01', '2030-01-31', '2030-03-31', '2030-04-01', '2030-06-30', '2030-07-01', '2030-09-30', '2030-10-01', '2030-12-31', '2031-01-01', '2030-02-14', '2030-08-09', '2030-11-23',
] as const
const TAUX: Readonly<Record<Pays, readonly number[]>> = { FR: [20, 10, 5.5, 0], PT: [23, 13, 6, 0] }
const REGIMES = [{}, {}, {}, { tvaEnabled: false }, { autoliquidationBTP: true }, { regimeTva: 'franchise_293b' }] as const

interface Ligne { cents: number; taux: number }
/** Ce que l'on sait d'une facture au moment de l'écrire : assez pour en refaire les comptes. */
interface Piece { numero: string; date: string; lignes: Ligne[]; taxee: boolean; compte: boolean }

/** Arrondi au centime d'un montant de TVA, un demi-centime s'éloignant de zéro. */
const taxeEnCents = (base: number, taux: number): number => {
  const milliemes = base * Math.round(taux * 10)
  return Math.sign(milliemes) * Math.floor((Math.abs(milliemes) + 500) / 1000)
}
function comptesDe({ lignes, taxee }: Piece): { ht: number; tva: number } {
  const bases = new Map<number, number>()
  for (const { cents, taux } of lignes) bases.set(taux, (bases.get(taux) ?? 0) + cents)
  const tva = taxee ? [...bases].reduce((total, [taux, base]) => total + taxeEnCents(base, taux), 0) : 0
  return { ht: lignes.reduce((total, { cents }) => total + cents, 0), tva }
}

function societe(graine: number, pays: Pays) {
  const { entre, un } = tirage(graine)
  const pieces: Piece[] = []
  const documents: object[] = []
  const ajouter = (numero: string, date: string, lignes: Ligne[], regime: object, compteDansLeTotal: boolean, plus: object = {}) => {
    pieces.push({ numero, date, lignes, taxee: Object.keys(regime).length === 0, compte: compteDansLeTotal })
    const enregistrees = lignes.map(({ cents, taux }, id) => ({ id, description: 'Travaux', qty: 1, priceHT: cents / 100, totalHT: cents / 100, tvaRate: taux }))
    documents.push({ docType: 'facture', docNumber: numero, docDate: date, clientName: 'Client A', status: 'envoye', lines: enregistrees, ...regime, ...plus })
  }
  const lignesAuHasard = (): Ligne[] => Array.from({ length: entre(1, 4) }, () => ({ cents: entre(1, 900_000), taux: un(TAUX[pays]) }))

  for (let i = 1; i <= 12; i += 1) {
    const [numero, date, lignes, regime] = [`F-${i}`, un(DATES), lignesAuHasard(), un(REGIMES)]
    const paiement = entre(0, 1) === 0 ? {} : { status: 'paid', paidAt: un(DATES) }
    const genre = entre(0, 6)
    if (genre === 0) ajouter(numero, date, lignes, regime, false, { status: un(['brouillon', 'annule']) })
    else ajouter(numero, date, lignes, regime, true, paiement)
    // Un acompte pris sur cette facture n'en est qu'un paiement ; celui d'un devis est une vente.
    if (genre === 1) ajouter(`A-${i}`, un(DATES), [{ cents: Math.max(1, Math.floor(lignes[0].cents / 3)), taux: lignes[0].taux }], regime, false, { factureSubType: 'acompte', parentInvoiceNumber: numero })
    if (genre === 2) ajouter(`A-${i}`, un(DATES), lignesAuHasard(), regime, true, { factureSubType: 'acompte', parentInvoiceNumber: `D-${i}`, sourceDevisNumber: `D-${i}` })
    if (genre === 3) ajouter(`V-${i}`, un(DATES), lignes.map(({ cents, taux }) => ({ cents: -Math.ceil(cents / 2), taux })), regime, true, { factureSubType: 'avoir', parentInvoiceNumber: numero })
  }

  const saisies = Array.from({ length: 6 }, (_, i) => ({ cents: entre(0, 200_000), date: un(DATES), id: String(i) }))
  const surChantier = Array.from({ length: 6 }, (_, i) => ({ cents: entre(0, 200_000), date: un(DATES), id: `c${i}`, chantier: entre(0, 3) > 0 }))
  return { pieces, documents, saisies, surChantier }
}

const PERIODES: readonly { periode: PeriodeCompta; mois: readonly number[] }[] = [
  { periode: { annee: 2030 }, mois: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  ...[0, 1, 2, 3].map((trimestre) => ({ periode: { annee: 2030, trimestre }, mois: [1, 2, 3].map((rang) => trimestre * 3 + rang) })),
  ...Array.from({ length: 12 }, (_, rang) => ({ periode: { annee: 2030, mois: rang }, mois: [rang + 1] })),
]
const dans = (mois: readonly number[]) => ({ date }: { date: string }): boolean => date.startsWith('2030-') && mois.includes(Number(date.slice(5, 7)))
const somme = (valeurs: readonly number[]): number => valeurs.reduce((total, valeur) => total + valeur, 0)

/** Part hors taxe d'un montant payé, au centime. */
const horsTaxe = (cents: number, pays: Pays): number => Math.round((cents * 100) / (pays === 'PT' ? 123 : 120))
/** 2030 : 15 % jusqu'à 50 000 € puis 17 % au Portugal ; 15 % jusqu'à 42 500 € puis 25 % en France. */
function impotALaMain(resultat: number, pays: Pays): number {
  if (resultat <= 0) return 0
  const [plafond, general] = pays === 'PT' ? [5_000_000, 17] : [4_250_000, 25]
  return (Math.min(resultat, plafond) * 15 + Math.max(0, resultat - plafond) * general) / 100
}

describe.each(['FR', 'PT'] as const)('société tirée au hasard, %s', (pays) => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('n° %i', (rang) => {
    const { pieces, documents, saisies, surChantier } = societe(rang * 7919, pays)
    const facturation = facturationDuPainel(documents as never)
    const ventes = ventesDe(documents as Facture[], facturation, pays)
    // Facture par facture : celles d'ici, et celles que l'écran Recettes additionne.
    const attendues = new Map(pieces.filter((piece) => piece.compte).map((piece) => [piece.numero, comptesDe(piece)]))
    expect(new Map(ventes.filter(compte).map(({ doc, ht, tva }) => [numeroDe(doc), { ht: Math.round(ht * 100), tva: Math.round((tva ?? NaN) * 100) }]))).toEqual(attendues)
    expect(facturation.factures.reduce((total, { montantHT }) => total + Math.round(montantHT * 100), 0)).toBe(somme([...attendues.values()].map(({ ht }) => ht)))

    const depenses = [
      ...depensesSaisies(saisies.map(({ cents, date, id }) => ({ id, date, amount: cents / 100, label: 'x', category: 'materiel', notes: '' })), pays === 'PT' ? 0.23 : 0.2),
      ...depensesDesChantiers(surChantier.map(({ cents, date, id, chantier }) => ({ id, date, amount: cents / 100, label: 'x', category: 'materiaux', chantier_id: chantier ? 'o1' : null })) as unknown as DepenseObra[]),
    ]
    for (const { periode, mois } of PERIODES) {
      const retenues = pieces.filter((piece) => piece.compte && dans(mois)(piece)).map(comptesDe)
      const [ht, tva] = [somme(retenues.map((un) => un.ht)), somme(retenues.map((un) => un.tva))]
      const lu = totalDesVentes(deLaPeriode(ventes, periode))
      expect([lu.ht, lu.tva, lu.ttc].map((valeur) => Math.round((valeur ?? NaN) * 100))).toEqual([ht, tva, ht + tva])

      const [ici, chantiers] = [saisies.filter(dans(mois)), surChantier.filter((depense) => depense.chantier && dans(mois)(depense))]
      const partHt = somme(ici.map(({ cents }) => horsTaxe(cents, pays)))
      const lues = deLaPeriode(depenses, periode)
      expect([depensesHT(lues), tvaDeductible(lues)].map((valeur) => Math.round(valeur * 100)))
        .toEqual([partHt + somme(chantiers.map(({ cents }) => cents)), somme(ici.map(({ cents }) => cents)) - partHt])
      if (periode.mois !== undefined || periode.trimestre !== undefined) continue
      const resultat = ht - partHt - somme(chantiers.map(({ cents }) => cents))
      const annuel = resultatAnnuel({ ventes, depensesDe: (choisie) => deLaPeriode(depenses, choisie), pays } as Contabilidade, 2030)
      if (typeof annuel === 'string') throw new Error(annuel)
      expect(Math.round(annuel.resultat * 100)).toBe(resultat)
      expect(Math.abs(annuel.impot * 100 - impotALaMain(resultat, pays))).toBeLessThanOrEqual(0.51)
    }
  })
})

it('impôt aux seuils, et sans bénéfice', () => {
  const impot = (recettes: number, pays: Pays) => {
    const annuel = resultatAnnuel({ ventes: [{ jour: '2030-12-31', ht: recettes, tva: 0, ttc: recettes }], depensesDe: () => [], pays } as unknown as Contabilidade, 2030)
    return typeof annuel === 'string' ? annuel : annuel.impot
  }
  expect([-10, 0, 42500, 42501, 142500].map((ht) => impot(ht, 'FR'))).toEqual([0, 0, 6375, 6375.25, 31375])
  expect([-10, 0, 50000, 50001, 150000].map((ht) => impot(ht, 'PT'))).toEqual([0, 0, 7500, 7500.17, 24500])
})
