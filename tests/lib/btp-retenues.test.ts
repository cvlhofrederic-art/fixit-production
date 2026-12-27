// tests/lib/btp-retenues.test.ts — calculs des retenues de garantie (lib/btp/retenues.ts), que le design final utilisera :
// jour de la libération, jours restants, ordre de la liste, taux admis, totaux par statut.

import { describe, expect, it } from 'vitest'
import {
  dateLiberationPrevue, joursAvantLiberation, montantDeLaRetenue, retenuesParLiberation, tauxAdmis, totauxParStatut, type Retenue,
} from '@/lib/btp/retenues'
import { dansLeFuseau } from '../helpers/fuseau'

// Une date enregistrée est un jour, pas un instant : le résultat ne dépend pas du fuseau de l'appareil.
describe.each(['Europe/Lisbon', 'America/Guadeloupe', 'Pacific/Auckland'])('libération un an après la fin des travaux (%s)', (fuseau) => {
  dansLeFuseau(fuseau)

  it.each([
    ['2026-06-30', '2027-06-30'], ['2026-12-31', '2027-12-31'], ['2027-02-28', '2028-02-28'],
    // Pas de 29 février l'année d'après : le 1er mars.
    ['2028-02-29', '2029-03-01'],
  ])('%s → %s', (fin, liberation) => {
    expect(dateLiberationPrevue(fin)).toBe(liberation)
  })

  it('jours restants : 0 le jour même, négatifs ensuite, sans souci d’heure d’été', () => {
    const jours = ['2025-12-24', '2025-12-25', '2025-12-23', '2026-06-22'].map(fin => joursAvantLiberation(fin, '2026-12-24'))
    expect(jours).toEqual([0, 1, -1, 180])
  })
})

describe('retenue sans fin des travaux', () => {
  it.each(['', '2026-02-31', '30/06/2026'])('« %s » : ni date ni jours restants', (fin) => {
    expect([dateLiberationPrevue(fin), joursAvantLiberation(fin, '2026-12-24')]).toEqual(['', null])
  })
})

it('de la prochaine à libérer à la plus lointaine, puis celles sans date, puis celles déjà libérées', () => {
  const retenue = (id: string, dateFinTravaux: string, statut = 'active') => ({ id, dateFinTravaux, statut }) as Retenue
  const recues = [
    retenue('libérée', '2025-01-10', 'libérée'), retenue('sans date', ''), retenue('lointaine', '2026-11-30'),
    retenue('demandée', '2026-02-01', 'mainlevée_demandée'), retenue('échue', '2025-12-20'),
  ]
  expect(retenuesParLiberation(recues, '2026-12-24').map(({ id, liberation, joursRestants }) => [id, liberation, joursRestants])).toEqual([
    ['échue', '2026-12-20', -4], ['demandée', '2027-02-01', 39], ['lointaine', '2027-11-30', 341], ['sans date', '', null], ['libérée', '2026-01-10', -348],
  ])
  // La liste reçue garde son ordre.
  expect(recues[0].id).toBe('libérée')
})

it('taux admis : entre 1 et 10, et 5 quand rien n’est saisi', () => {
  expect([0, Number.NaN, 0.5, 1, 7.5, 10, 25, -3].map(tauxAdmis)).toEqual([5, 5, 1, 1, 7.5, 10, 10, 1])
})

describe('montants', () => {
  const retenue = (statut: string, montantRetenu: number) => ({ statut, montantRetenu }) as Retenue

  it('montant retenu : le taux du marché', () => {
    expect([montantDeLaRetenue(12000, 7.5), montantDeLaRetenue(48250, 5), montantDeLaRetenue(12000, 0)]).toEqual([900, 2412.5, 0])
  })

  it('totaux par statut : une libération demandée n’est ni en cours ni libérée, un statut inconnu ne compte pas', () => {
    expect(totauxParStatut([
      retenue('active', 1000), retenue('libérée', 40), retenue('mainlevée_demandée', 300), retenue('active', 500.5), retenue('autre', 7),
    ])).toEqual({
      active: { nombre: 2, montant: 1500.5 },
      mainlevée_demandée: { nombre: 1, montant: 300 },
      libérée: { nombre: 1, montant: 40 },
    })
  })

  it('aucune retenue : tout à zéro', () => {
    const rien = { nombre: 0, montant: 0 }
    expect(totauxParStatut([])).toEqual({ active: rien, mainlevée_demandée: rien, libérée: rien })
  })
})
