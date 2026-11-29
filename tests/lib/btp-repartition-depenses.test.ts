// tests/lib/btp-repartition-depenses.test.ts — où est parti l'argent d'une obra : matériaux, gasolina, portagens, et le
// reste (lib/btp/rentabilite-obra.ts ; regroupement par obra et par période de components/dashboard/btp/DepensesParObra.tsx).
// Demande de Frédéric du 29/11/2026 : « despesas Gasolina, et despesas materiais [et portagens], comme ça on peut voir
// exactement où on a dépensé quoi par chantier ». Données fictives.

import { describe, expect, it } from 'vitest'
import {
  CATEGORIES_DEPENSE_OBRA, additionnerRepartitions, posteDepense, repartitionDepenses, repartitionDepensesObra,
  totalAutresDepensesHT, totalMateriauxHT,
} from '@/lib/btp/rentabilite-obra'
import { dansLaPeriode, lignesParObra } from '@/components/dashboard/btp/DepensesParObra'

const DEPENSES = [
  { chantier_id: 'c-1', category: 'materiaux', amount: 1000, date: '2026-11-03' },
  { chantier_id: 'c-1', category: 'materiel', amount: '250.5', date: '2026-11-04' },
  { chantier_id: 'c-1', category: 'carburant', amount: 111.5, date: '2026-11-05' },
  { chantier_id: 'c-1', category: 'peage', amount: 12.4, date: '2026-11-05' },
  { chantier_id: 'c-1', category: 'location', amount: 300, date: '2026-11-06' },
  { chantier_id: 'c-1', category: 'transport', amount: 45, date: '2026-12-01' },
  { chantier_id: 'c-2', category: 'carburant', amount: 80, date: '2026-11-10' },
  { chantierId: 'c-2', category: 'peage', amount: 7.6, date: '2026-10-30' },
  { chantier_id: null, category: 'transport', amount: 20, date: '2026-11-12' },
]

describe('répartition des dépenses d’une obra', () => {
  it('la gasolina et les portagens sont proposées juste après les matériaux', () => {
    expect(CATEGORIES_DEPENSE_OBRA.slice(0, 3)).toEqual(['materiaux', 'carburant', 'peage'])
  })

  it('chaque dépense a un poste : matériaux (les deux clés), carburant, péages, sinon autres', () => {
    expect(DEPENSES.map(posteDepense)).toEqual(['materiaux', 'materiaux', 'carburant', 'peages', 'autres', 'autres', 'carburant', 'peages', 'autres'])
    expect(posteDepense({ category: null })).toBe('autres')
  })

  it('obra c-1 : matériaux 1 250,50, gasolina 111,50, portagens 12,40, autres 345 ; les postes font le total', () => {
    const r = repartitionDepensesObra(DEPENSES, 'c-1')
    expect(r).toEqual({ materiaux: 1250.5, carburant: 111.5, peages: 12.4, autres: 345, total: 1719.4 })
    expect(r.materiaux + r.carburant + r.peages + r.autres).toBeCloseTo(r.total, 10)
  })

  it('le calcul de rentabilité est inchangé : la gasolina et les portagens restent dans les « autres dépenses » déduites', () => {
    expect(totalMateriauxHT(DEPENSES, 'c-1')).toBe(1250.5)
    // 111,50 + 12,40 + 300 + 45 : rien n'est compté deux fois, rien ne sort du résultat.
    expect(totalAutresDepensesHT(DEPENSES, 'c-1')).toBe(468.9)
  })

  it('une dépense rattachée par chantierId (forme du hook) compte pour son obra ; une sans obra pour aucune', () => {
    expect(repartitionDepensesObra(DEPENSES, 'c-2')).toEqual({ materiaux: 0, carburant: 80, peages: 7.6, autres: 0, total: 87.6 })
    expect(repartitionDepenses([])).toEqual({ materiaux: 0, carburant: 0, peages: 0, autres: 0, total: 0 })
  })

  it('sommes au centime, sans reste flottant', () => {
    const r = repartitionDepenses([{ category: 'peage', amount: 0.1 }, { category: 'peage', amount: 0.2 }])
    expect(r.peages).toBe(0.3)
    expect(additionnerRepartitions([r, r, r]).peages).toBe(0.9)
  })
})

describe('dépenses par obra et par période (écran Contabilidade d’une société BTP)', () => {
  const titres = new Map([['c-1', 'Moradia Lilás'], ['c-2', 'Telhado Sé']])

  it('période : le jour est lu tel quel (pas de fuseau), au mois, au trimestre ou à l’année', () => {
    expect(dansLaPeriode('2026-11-30', { annee: 2026, mois: 10 })).toBe(true)
    expect(dansLaPeriode('2026-12-01', { annee: 2026, mois: 10 })).toBe(false)
    expect(dansLaPeriode('2026-10-01', { annee: 2026, trimestre: 3 })).toBe(true)
    expect(dansLaPeriode('2026-09-30', { annee: 2026, trimestre: 3 })).toBe(false)
    expect(dansLaPeriode('2025-11-30', { annee: 2026 })).toBe(false)
    expect(dansLaPeriode(null, { annee: 2026 })).toBe(false)
    expect(dansLaPeriode('30/11/2026', { annee: 2026 })).toBe(false)
  })

  it('novembre 2026 : une ligne par obra, la plus dépensière d’abord ; une dépense sans obra n’y figure pas', () => {
    const lignes = lignesParObra(DEPENSES, titres, { annee: 2026, mois: 10 })
    // Le transport du 12 novembre sans obra (frais général repris du navigateur, ou obra supprimée) n'est pas montré.
    expect(lignes.map(l => l.titre)).toEqual(['Moradia Lilás', 'Telhado Sé'])
    // Le transport du 1er décembre et la portagem du 30 octobre sont hors période.
    expect(lignes[0].postes).toEqual({ materiaux: 1250.5, carburant: 111.5, peages: 12.4, autres: 300, total: 1674.4 })
    expect(lignes[1].postes).toEqual({ materiaux: 0, carburant: 80, peages: 0, autres: 0, total: 80 })
  })

  it('obra absente de la liste des titres lue (plafond, compte restreint) : la ligne reste, sans titre inventé', () => {
    const lignes = lignesParObra([{ chantier_id: 'c-9', category: 'peage', amount: 5, date: '2026-11-02' }], titres, { annee: 2026 })
    expect(lignes).toEqual([{ cle: 'c-9', titre: '—', postes: { materiaux: 0, carburant: 0, peages: 5, autres: 0, total: 5 } }])
  })
})
