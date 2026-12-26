// tests/hooks/useRentabiliteObras.test.ts
//
// Rentabilité par chantier (hooks/dashboard/useRentabiliteObras.ts), commune à l'écran Chantiers et au Tableau de bord
// final. Le calcul lui-même est couvert par tests/lib/btp-rentabilite-obra.test.ts et par les tests de l'écran : ici, ce
// que le hook lui donne (coût de chaque employé, dépenses et pointages du chantier, fériés du pays).

import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRentabiliteObras, type EntreeRentabiliteObras } from '@/hooks/dashboard/useRentabiliteObras'
import type { EmployeChiffre } from '@/lib/btp/cout-employes'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'

const employe = (id: string, daily_cost: number, plus: Partial<EmployeChiffre> = {}): EmployeChiffre =>
  ({ id, prenom: id, nom: '', role: 'Ouvrier', daily_cost, cout_heure: daily_cost / 7, indemnite_jour: 0, actif: true, ...plus })

const chiffrer = (entree: Partial<EntreeRentabiliteObras>) => renderHook(() => useRentabiliteObras({
  employes: [], reglages: { cout_horaire_ouvrier: 10, charges_patronales_pct: 50 } as BTPSettings, depenses: [], pointages: [],
  paysSociete: 'FR', ...entree,
})).result.current

// Du lundi 1er au vendredi 5 février 2027 : cinq jours de travail, aucun férié.
const obra = { id: 'o1', budget: '10000', dateDebut: '2027-02-01', dateFin: '2027-02-05', statut: 'En attente', membres_ids: ['M1'] }

describe('useRentabiliteObras', () => {
  it('chaque employé au coût de sa fiche, matériaux saisis en plus', () => {
    const { getRenta } = chiffrer({ employes: [employe('m1', 100)], depenses: [{ chantierId: 'o1', category: 'materiaux', amount: 4000 }] })
    const renta = getRenta(obra)
    expect(renta?.coutMOPrevu).toBe(500)
    expect(renta?.margePrevuePct).toBe(55) // 10 000 − 500 − 4 000 = 5 500
  })

  it('une autre date de fin : la prolongation se chiffre sans toucher à la fiche', () => {
    const { getRenta } = chiffrer({ employes: [employe('m1', 100)] })
    expect(getRenta(obra, '2027-02-12')?.coutMOPrevu).toBe(1000)
    expect(getRenta(obra)?.coutMOPrevu).toBe(500)
  })

  it('jour passé : les heures pointées sur cette obra seulement, au coût horaire de l’employé, plus son indemnité du jour', () => {
    const pointage = (chantier_id: string, membre_id: string, heures_travaillees: number) => ({ chantier_id, membre_id, date: '2026-02-02', heures_travaillees })
    const { getRenta } = chiffrer({
      employes: [employe('m1', 100, { cout_heure: 20, indemnite_jour: 8 }), employe('m2', 100, { cout_heure: 20 })],
      pointages: [pointage('o1', 'm1', 5), pointage('o2', 'm2', 4)],
    })
    const passee = { ...obra, dateDebut: '2026-02-02', dateFin: '2026-02-02', statut: 'Terminé' }
    expect(getRenta(passee)?.coutMOPrevu).toBe(108) // 5 h × 20 € + 8 €
  })

  it('pas de valeur ou pas de dates : aucun résultat', () => {
    const { getRenta } = chiffrer({})
    expect(getRenta({ ...obra, budget: '' })).toBeNull()
    expect(getRenta({ ...obra, dateFin: '' })).toBeNull()
  })

  it('fériés du pays de l’obra : son code postal, sinon celui de la société', () => {
    const { paysObra, ouvreDeLaFiche } = chiffrer({ paysSociete: 'FR' })
    expect(paysObra('4050-262')).toBe('PT')
    expect(paysObra('')).toBe('FR')
    // Mardi 8 décembre 2026 : férié au Portugal seulement.
    expect(ouvreDeLaFiche({ codePostal: '4050-262', joursTravail: {} })('2026-12-08')).toBe(false)
    expect(ouvreDeLaFiche({ codePostal: '13008', joursTravail: {} })('2026-12-08')).toBe(true)
  })
})
