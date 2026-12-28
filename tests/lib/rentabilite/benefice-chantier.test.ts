/** Bénéfice unique d'un chantier (écran Rentabilité du design final) : charges fixes comprises, avant impôt. */
import { describe, expect, it } from 'vitest'
import {
  beneficeDuChantier, budgetPrevu, dureesDuChantier, friseDuSeuil, simuler, type Durees,
} from '@/lib/rentabilite/benefice-chantier'
import { calendrierDeLaFiche } from '@/lib/btp/calendrier-obra'

const durees = (prevus: number, reels: number, parMois = 22): Durees => ({ prevus, reels, parMois })
const compte = (ca: number, couts: number, partFixe: number, jours = durees(20, 10)) => beneficeDuChantier({ ca, couts, partFixe, durees: jours })

describe('beneficeDuChantier', () => {
  it('retire les coûts directs et la part des charges fixes, puis en tire tous les autres chiffres', () => {
    expect(compte(10000, 6000, 1000)).toMatchObject({
      benefice: 3000, marge: 30, coutParJour: 700, parJour: 300, projection: 6600, seuil: 14, badge: 'rentable',
    })
  })

  it('une perte reste une perte : rien n’est ramené à zéro', () => {
    const perte = compte(5000, 7000, 500)
    expect(perte).toMatchObject({ benefice: -2500, marge: -50, parJour: -250, projection: -5500, seuil: 6, badge: 'a_risque' })
    expect(perte.score).toBeLessThan(4)
  })

  it('compte 26 jours par mois pour un chantier qui travaille le samedi', () => {
    expect(compte(10000, 6000, 1000, durees(20, 10, 26)).projection).toBe(7800)
  })

  it('un jour entier du seuil ne se perd pas dans les arrondis', () => {
    // 3 × 0,1 jour : le calcul à virgule donne 2,9999999999999996.
    expect(compte(0.3, 1, 0, durees(10, 10)).seuil).toBe(3)
  })

  it('répartit sur la durée prévue tant que rien n’a commencé', () => {
    expect(compte(10000, 0, 1000, durees(20, 0))).toMatchObject({ coutParJour: 50, parJour: 450, seuil: 200 })
  })

  it('sans dates, ne donne aucun chiffre par jour ; sans coût, aucun seuil', () => {
    expect(compte(1000, 200, 0, durees(0, 0))).toMatchObject({ benefice: 800, coutParJour: null, parJour: null, projection: null, seuil: null })
    expect(compte(1000, 0, 0)).toMatchObject({ benefice: 1000, coutParJour: 0, seuil: null })
  })

  it('sans chiffre d’affaires, la marge n’existe pas', () => {
    expect(compte(0, 300, 0)).toMatchObject({ benefice: -300, marge: null, badge: 'a_risque' })
  })

  it('un reste de calcul ne fait pas une perte', () => {
    expect(compte(0.3, 0.1 + 0.2, 0).benefice).toBe(0)
  })
})

describe('dureesDuChantier', () => {
  const fiche = { statut: 'En cours', dateDebut: '2026-12-07', dateFin: '2026-12-18', joursTravail: undefined }
  const calendrier = calendrierDeLaFiche({}, 'FR')

  it('compte les jours de travail, du début à aujourd’hui ou à la fin d’un chantier terminé', () => {
    expect(dureesDuChantier(fiche, '2026-12-09', calendrier)).toEqual({ prevus: 10, reels: 3, parMois: 22 })
    expect(dureesDuChantier({ ...fiche, statut: 'Terminé' }, '2027-02-01', calendrier).reels).toBe(10)
  })

  it('un chantier à venir n’a aucun jour ; un chantier sans dates non plus', () => {
    expect(dureesDuChantier(fiche, '2026-12-01', calendrier)).toMatchObject({ prevus: 10, reels: 0 })
    expect(dureesDuChantier({ ...fiche, dateDebut: '', dateFin: '' }, '2026-12-09', calendrier)).toMatchObject({ prevus: 0, reels: 0 })
  })
})

it('budgetPrevu : le prix sans la marge prévue, à l’avancement actuel', () => {
  expect(budgetPrevu(20000, 25, 40)).toBe(6000)
  expect(budgetPrevu(20000, 25, 0)).toBe(0)
})

describe('friseDuSeuil', () => {
  const nombre = (traits: ReturnType<typeof friseDuSeuil>['traits'], filtre: (trait: (typeof traits)[number]) => boolean) => traits.filter(filtre).length

  it('partage la durée en 44 traits : tenus jusqu’au seuil, à venir après aujourd’hui', () => {
    const { traits, repere } = friseDuSeuil(11, durees(44, 22))
    expect(traits).toHaveLength(44)
    expect(nombre(traits, ({ tient }) => tient)).toBe(11)
    expect(nombre(traits, ({ aVenir }) => aVenir)).toBe(22)
    expect(repere).toBe(50)
  })

  it('s’allonge jusqu’au seuil, au plus de 40 %', () => {
    expect(friseDuSeuil(12, durees(10, 6)).repere).toBe(50)
    expect(friseDuSeuil(500, durees(10, 7)).repere).toBe(50)
  })
})

describe('simuler', () => {
  const jours = durees(20, 10)
  const base = { ca: 10000, durees: jours, resultat: compte(10000, 6000, 1000, jours) }
  const rien = { jours: 0, ouvriers: 0, surcout: 0 }

  it('sans hypothèse, rend les chiffres de la fiche', () => {
    expect(simuler(base, rien, 22)).toEqual({ impact: 0, benefice: 3000, marge: 30, parJour: 300, score: base.resultat.score, badge: 'rentable' })
  })

  it('un jour de plus coûte un jour moyen du chantier, charges comprises', () => {
    expect(simuler(base, { ...rien, jours: 2 }, 22)).toMatchObject({ impact: 1400, benefice: 1600, marge: 16 })
  })

  it('un ouvrier de plus travaille toute la durée, jours ajoutés compris, 8 heures par jour', () => {
    expect(simuler(base, { ...rien, ouvriers: 1 }, 20).impact).toBe(1600)
    expect(simuler(base, { jours: 2, ouvriers: 1, surcout: 100 }, 20).impact).toBe(1400 + 1920 + 100)
  })

  it('un chantier pas commencé prend du retard dès que les jours ajoutés dépassent la durée prévue', () => {
    const aVenir = { ...base, durees: durees(20, 0), resultat: compte(100000, 1000, 0, durees(20, 0)) }
    expect(simuler(aVenir, rien, 22).score).toBe(aVenir.resultat.score)
    // 30 jours pour 20 prévus : le point du délai tenu se perd, et un autre avec lui.
    expect(simuler(aVenir, { ...rien, jours: 10 }, 22).score).toBe(aVenir.resultat.score - 2)
  })

  it('peut finir en perte, et la note suit', () => {
    expect(simuler(base, { ...rien, surcout: 5000 }, 20)).toMatchObject({ benefice: -2000, marge: -20, parJour: -200, badge: 'a_risque' })
  })
})
