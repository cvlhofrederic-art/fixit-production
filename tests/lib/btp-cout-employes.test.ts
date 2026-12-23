// tests/lib/btp-cout-employes.test.ts
//
// Coût des employés d'une société BTP (lib/btp/cout-employes.ts), sorti de l'écran Chantiers le 23/12/2026. Les montants
// du moteur de paie ont leurs propres tests : ici, ce que chaque fiche lui donne et ce qui en ressort.

import { describe, expect, it } from 'vitest'
import { calculateEmployeeCost } from '@/lib/payroll/engine'
import { chiffrerEmployes, coutJourParDefaut } from '@/lib/btp/cout-employes'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'

/** Réglages de la société : seuls les champs lus par le calcul. */
const reglages = (champs: Partial<BTPSettings>) => champs as BTPSettings

describe('chiffrerEmployes', () => {
  it('salaire net renseigné : le moteur de paie, avec les taux du pays quand la fiche n’en porte pas', async () => {
    const [employe] = await chiffrerEmployes(
      [{ id: 'm1', prenom: 'Ana', nom: 'Dias', salaire_net_mensuel: 1200, heures_hebdo: 40, panier_repas_jour: 6, indemnite_trajet_jour: 4 }],
      reglages({ country: 'PT', company_type: 'lda' }),
    )
    const attendu = calculateEmployeeCost({
      country: 'PT', company_type: 'lda', net_salary: 1200, heures_hebdo: 40, panier_repas_jour: 6, indemnite_trajet_jour: 4,
      prime_mensuelle: 0, overrides: {},
    })
    expect(employe).toMatchObject({ id: 'm1', prenom: 'Ana', nom: 'Dias', role: 'Ouvrier', actif: true, indemnite_jour: 10 })
    expect(employe.daily_cost).toBeCloseTo(attendu.cost_per_day, 2)
    expect(employe.cout_heure).toBeCloseTo(attendu.cost_per_hour, 2)
  })

  it('sans salaire : coût horaire de la fiche, sinon des réglages, chargé, sur 7 heures', async () => {
    const chiffres = await chiffrerEmployes(
      [{ id: 'm1', cout_horaire: 20, charges_patronales_pct: 50, actif: false }, { id: 'm2', poste: 'Pintor' }],
      reglages({ cout_horaire_ouvrier: 10, charges_patronales_pct: 25 }),
    )
    expect(chiffres).toEqual([
      { id: 'm1', prenom: '', nom: '', role: 'Ouvrier', daily_cost: 210, cout_heure: 30, indemnite_jour: 0, actif: false },
      { id: 'm2', prenom: '', nom: '', role: 'Pintor', daily_cost: 87.5, cout_heure: 12.5, indemnite_jour: 0, actif: true },
    ])
  })

  it('les taux de charges et la prime de la fiche passent avant ceux du pays', async () => {
    const [employe] = await chiffrerEmployes(
      [{ id: 'm1', salaire_net: 1100, heures_hebdo: 40, panier_repas_jour: 6, charges_salariales_pct: 18, charges_patronales_pct: 30, prime_mensuelle: 150 }],
      reglages({ country: 'PT', company_type: 'lda' }),
    )
    const attendu = calculateEmployeeCost({
      country: 'PT', company_type: 'lda', net_salary: 1100, heures_hebdo: 40, panier_repas_jour: 6, indemnite_trajet_jour: 0,
      prime_mensuelle: 150, overrides: { employee_charge_rate: 0.18, employer_charge_rate: 0.3 },
    })
    expect(employe.daily_cost).toBeCloseTo(attendu.cost_per_day, 2)
    expect(employe.cout_heure).toBeCloseTo(attendu.cost_per_hour, 2)
  })

  it('société portugaise sans forme juridique enregistrée : les taux d’une Lda, 35 heures par semaine', async () => {
    const [employe] = await chiffrerEmployes([{ id: 'm1', salaire_net_mensuel: 1100 }], reglages({ country: 'PT' }))
    const attendu = calculateEmployeeCost({
      country: 'PT', company_type: 'lda', net_salary: 1100, heures_hebdo: 35, panier_repas_jour: 0, indemnite_trajet_jour: 0,
      prime_mensuelle: 0, overrides: {},
    })
    expect(employe.daily_cost).toBeCloseTo(attendu.cost_per_day, 2)
  })

  it('ni salaire, ni coût horaire, ni réglages : 15 € de l’heure et 45 % de charges', async () => {
    const [employe] = await chiffrerEmployes([{ id: 'm1' }], reglages({}))
    expect(employe).toMatchObject({ daily_cost: 152.25, cout_heure: 21.75, indemnite_jour: 0 })
  })

  it('coutJourParDefaut : réglages, sinon 15 € de l’heure et 45 % de charges', () => {
    expect(coutJourParDefaut({ cout_horaire_ouvrier: 20, charges_patronales_pct: 50 })).toBe(210)
    expect(coutJourParDefaut({ cout_horaire_ouvrier: 0, charges_patronales_pct: 0 })).toBeCloseTo(152.25)
  })
})
