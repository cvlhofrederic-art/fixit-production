// tests/lib/fiscalite-fr.test.ts
//
// Fiscalité française de la Comptabilité (lib/fiscalite-fr.ts) : taux de l'IS écrits, prochaine CA3, calendrier fiscal.
// Dates relevées le 26/12/2026 sur service-public.gouv.fr, impots.gouv.fr, le BOFiP et urssaf.fr (en-tête du module).

import { describe, expect, it } from 'vitest'
import { CALENDRIER_SOCIETE_FR_EN_PORTUGAIS, calendrierFiscalFr, libelleTauxIs, prochaineCa3 } from '@/lib/fiscalite-fr'

it('taux de l’IS : celui de 25 % n’est écrit que s’il s’applique', () => {
  expect([-5_000, 24_000, 42_500, 42_501].map(libelleTauxIs)).toEqual(['15%', '15%', '15%', '15% / 25%'])
})

describe('prochaineCa3', () => {
  const lue = (mois: number, jour: number) => prochaineCa3(new Date(2027, mois, jour))

  it('du 15 au 24 du mois ; passé le 24, celle du mois suivant', () => {
    expect([lue(0, 1), lue(0, 24), lue(0, 25), lue(1, 28), lue(11, 24), lue(11, 25), lue(11, 31)].map(({ date }) => date))
      .toEqual(['15-24 janv.', '15-24 janv.', '15-24 févr.', '15-24 mars', '15-24 déc.', '15-24 janv.', '15-24 janv.'])
  })

  it('au trimestre : janvier, avril, juillet et octobre, écrits quand le mois affiché en est un autre', () => {
    const ensemble = 'TVA (CA3) mensuelle ou trimestrielle'
    const trimestre = (mois: string) => `TVA (CA3) mensuelle ; trimestrielle : 15-24 ${mois}`
    expect(Array.from({ length: 12 }, (_, m) => lue(m, 15).detail)).toEqual([
      ensemble, trimestre('avr.'), trimestre('avr.'), ensemble, trimestre('juil.'), trimestre('juil.'),
      ensemble, trimestre('oct.'), trimestre('oct.'), ensemble, trimestre('janv.'), trimestre('janv.'),
    ])
    expect([lue(2, 25), lue(11, 25)].map(({ detail }) => detail)).toEqual([ensemble, ensemble])
  })

  it('dite en portugais : les mêmes dates', () => {
    expect(prochaineCa3(new Date(2027, 1, 10), true)).toEqual({ date: '15-24 fev.', detail: 'TVA (CA3) mensal; trimestral: 15-24 abr.' })
    expect(prochaineCa3(new Date(2027, 2, 25), true)).toEqual({ date: '15-24 abr.', detail: 'TVA (CA3) mensal ou trimestral' })
  })
})

// Le calendrier vaut toute l'année : il porte chaque échéance que la tuile « Prochaine déclaration » peut annoncer.
describe('calendrierFiscalFr', () => {
  const lignes = (societe: boolean, factureLaTva?: boolean) => calendrierFiscalFr(societe, factureLaTva).map(({ titre, detail, date }) => [titre, detail, date].join(' | '))

  it('société : TVA, quatre acomptes d’IS et liasse, aucune échéance d’indépendant', () => {
    expect(lignes(true)).toEqual([
      'CA3 — Déclaration TVA | Chaque mois, ou en janv., avr., juil. et oct. | 15-24',
      'Acompte IS — 1er versement | Un quart du dernier IS déclaré, s\'il dépasse 3\u00a0000\u00a0€ | 15 mars',
      'Liasse fiscale | Dépôt 2065, clôture au 31/12 | 18-20 mai ⚠️',
      'Acompte IS — 2e versement | Puis 15 sept. et 15 déc. | 15 juin',
    ])
  })

  it('société qui lit ses écrans en portugais : les mêmes jours, dans le même ordre', () => {
    const jours = (calendrier: typeof CALENDRIER_SOCIETE_FR_EN_PORTUGAIS) => calendrier.map(({ date }) => date.match(/\d+/g))
    expect(jours(CALENDRIER_SOCIETE_FR_EN_PORTUGAIS)).toEqual(jours(calendrierFiscalFr(true)))
  })

  it('indépendant : quatre échéances de l’URSSAF, CFE et revenus, ni CA3 ni impôt sur les sociétés', () => {
    expect(lignes(false)).toEqual([
      'Déclaration URSSAF | Trimestrielle | 30 avr.',
      'Déclaration revenus | Modèle 2042-C-PRO | mai-juin ⚠️',
      'Déclaration URSSAF | Puis 31 oct. et 31 janv. | 31 juil.',
      'CFE — Cotisation foncière | Avis d\'imposition | 15 déc.',
    ])
  })

  it('indépendant qui facture la TVA : la CA3 en plus', () => {
    expect(lignes(false, true)).toEqual([lignes(true)[0], ...lignes(false)])
  })
})
