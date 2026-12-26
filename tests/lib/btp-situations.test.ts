/** Montants, numéros et cumuls des situations de travaux (lib/btp/situations.ts) : de l'argent facturé à un client. */
import { describe, expect, it } from 'vitest'
import {
  bilanDesSituations, cumulDeLaSituation, montantDuPoste, postesDe, prochainNumero, situationsParChantier, totalDesPostes, uniteAffichee,
  type PosteSituation, type SituationTravaux,
} from '@/lib/btp/situations'

const poste = (quantite: number, prixUnit: number, avancement: number): PosteSituation => ({ poste: 'Muro', quantite, unite: 'm²', prixUnit, avancement })
let rang = 0
const situation = (plus: Partial<SituationTravaux> = {}): SituationTravaux => {
  rang += 1
  return {
    id: `s${rang}`, chantier_id: '', chantier: 'Obra Norte', client: 'Cliente A', numero: 1, date: '2026-03-10', montantMarche: 1000,
    travaux: [poste(1, 100, 100)], statut: 'envoyée', ...plus,
  }
}
const OBRAS = new Map([['o1', { titre: 'Obra Norte · Rua A', budget: '4000' }], ['o2', { titre: 'Obra Sul', budget: '' }]])
const ranger = (...situations: SituationTravaux[]) => situationsParChantier(situations, OBRAS)
const facturee = (montant: number, plus: Partial<SituationTravaux> = {}) => situation({ travaux: [poste(1, montant, 100)], ...plus })

describe('montants', () => {
  it('un poste vaut quantité × prix × avancement ; le total ne s’arrondit qu’à la fin', () => {
    expect(montantDuPoste(poste(12.5, 48.4, 80))).toBeCloseTo(484)
    expect(totalDesPostes([poste(12.5, 48.4, 80), poste(1, 24500, 14.23)])).toBeCloseTo(3970.35)
    expect(totalDesPostes([])).toBe(0)
    const tiers = poste(1, 0.01, 33.3334)
    expect(ranger(situation({ travaux: [tiers, tiers, tiers] }))[0].situations[0].total).toBe(0.01)
  })

  it('« forfait » se lit « vg » en portugais ; les autres unités ne changent pas', () => {
    expect(['forfait', 'm²', 'palette'].map((unite) => [uniteAffichee(unite, true), uniteAffichee(unite, false)])).toEqual([['vg', 'forfait'], ['m²', 'm²'], ['palette', 'palette']])
  })
})

describe('numéro de la prochaine situation', () => {
  it('le plus grand du même chantier, plus un, même s’il en manque ; 1 pour un chantier sans situation', () => {
    const situations = [situation({ numero: 2 }), situation({ numero: 5 }), situation({ chantier: 'Obra Sul', numero: 9 })]
    expect(prochainNumero(situations, 'Obra Norte')).toBe(6)
    expect(prochainNumero(situations, 'Obra Nova')).toBe(1)
  })
  it('un numéro illisible ne compte pas', () => {
    expect(prochainNumero([situation({ numero: null as unknown as number }), situation({ numero: 'x' as unknown as number })], 'Obra Norte')).toBe(1)
  })
})

describe('postes enregistrés abîmés', () => {
  it('sans liste : aucun poste ; une ligne qui n’en est pas une est écartée', () => {
    for (const travaux of [null, undefined, {}, 'texte', 12]) expect(postesDe(travaux)).toEqual([])
    expect(postesDe([null, 'x', { poste: 'Muro', quantite: 2 }])).toEqual([{ poste: 'Muro', quantite: 2, unite: '', prixUnit: 0, avancement: 0 }])
  })
  it('un nombre écrit en texte se lit ; un nombre illisible vaut zéro, jamais NaN', () => {
    const [lu] = postesDe([{ poste: 7, quantite: '2.5', unite: null, prixUnit: '10', avancement: 'beaucoup' }])
    expect(lu).toEqual({ poste: '7', quantite: 2.5, unite: '', prixUnit: 10, avancement: 0 })
    // Une virgule ne coupe pas les centimes, un texte ne donne pas son seul début.
    expect(postesDe([{ poste: 'Muro', quantite: '12,5', prixUnit: '3 lotes' }])[0]).toMatchObject({ quantite: 12.5, prixUnit: 0 })
  })
})

describe('rangement par chantier', () => {
  it('le chantier qui a la situation la plus récente d’abord, et dans un chantier la plus récente d’abord', () => {
    const chantiers = ranger(
      situation({ id: 'a1', chantier_id: 'o1', date: '2026-01-05' }), situation({ id: 'b1', chantier_id: 'o2', date: '2026-02-01' }),
      situation({ id: 'a2', chantier_id: 'o1', date: '2026-03-01', numero: 2 }), situation({ id: 'a3', chantier_id: 'o1', date: '2026-03-01', numero: 3 }),
    )
    expect(chantiers.map(({ nom, situations }) => [nom, situations.map(({ id }) => id)])).toEqual([['Obra Norte · Rua A', ['a3', 'a2', 'a1']], ['Obra Sul', ['b1']]])
  })
  it('sans chantier lié : par le nom écrit ; un chantier lié mais disparu garde le nom écrit', () => {
    const chantiers = ranger(situation({ chantier: 'Obra Antiga' }), situation({ chantier: 'Obra Antiga' }), situation({ chantier_id: 'perdu', chantier: 'Obra Perdida' }))
    expect(chantiers.map(({ nom, obra, situations }) => [nom, obra, situations.length])).toEqual([['Obra Antiga', '', 2], ['Obra Perdida', 'perdu', 1]])
  })
  it('sans chantier lié mais avec le nom d’un seul chantier : elle le rejoint, et son montant entre dans le cumul', () => {
    const reprise = facturee(300, { id: 'reprise', chantier: ' obra sul ', date: '2025-05-01' })
    const [chantier, ...autres] = ranger(facturee(200, { id: 'neuve', chantier_id: 'o2', chantier: 'Obra Sul', numero: 2 }), reprise)
    expect(autres).toEqual([])
    expect(chantier).toMatchObject({ obra: 'o2', nom: 'Obra Sul' })
    expect(cumulDeLaSituation(chantier, 'neuve')).toEqual({ montant: 500, part: 50 })
    // Sans la liste des chantiers, le nom écrit sur une situation liée suffit.
    expect(situationsParChantier([facturee(200, { chantier_id: 'o9', chantier: 'Obra Sul' }), reprise], new Map())).toHaveLength(1)
  })
  it('deux chantiers du même nom, ou un nom vide : rien ne se devine', () => {
    const jumeaux = new Map([['o1', { titre: 'Obra Sul' }], ['o2', { titre: 'Obra Sul' }], ['o3', { titre: '' }]])
    expect(situationsParChantier([situation({ chantier: 'Obra Sul' }), situation({ chantier: '' })], jumeaux).map(({ obra }) => obra)).toEqual(['', ''])
  })
  it('champs vides d’une ancienne fiche : ni plantage ni date inventée ; le client vient de la première situation qui en a un', () => {
    const vide = { id: 'v', chantier: null, client: null, numero: null, date: null, montantMarche: null, travaux: null, statut: null } as unknown as SituationTravaux
    const [chantier] = ranger(vide, situation({ chantier: '', client: 'Cliente B', date: '2025-01-01' }))
    expect(chantier).toMatchObject({ nom: '', client: 'Cliente B', contrat: 1000 })
    expect(chantier.situations[1]).toMatchObject({ id: 'v', date: '', numero: 0, client: '', total: 0, travaux: [] })
  })
  it('contrat : celui de la situation la plus récente ; à zéro, le montant du chantier ; sinon aucun', () => {
    const ancienne = { chantier_id: 'o1', date: '2026-01-01', montantMarche: 900 }
    expect(ranger(situation(ancienne), situation({ chantier_id: 'o1', montantMarche: 1200 }))[0].contrat).toBe(1200)
    expect(ranger(situation(ancienne), situation({ chantier_id: 'o1', montantMarche: 0 }))[0].contrat).toBe(4000)
    expect(ranger(situation({ chantier_id: 'o2', montantMarche: 0 }))[0].contrat).toBe(0)
  })
})

describe('cumul facturé', () => {
  const mois = (m: number, montant: number, plus: Partial<SituationTravaux> = {}) => facturee(montant, { id: `m${m}`, date: `2026-0${m}-01`, numero: m, ...plus })
  it('toutes les situations du chantier jusqu’à celle ouverte, brouillons compris', () => {
    const [chantier] = ranger(mois(1, 100), mois(2, 250.55, { statut: 'brouillon' }), mois(3, 900))
    expect(cumulDeLaSituation(chantier, 'm2')).toEqual({ montant: 350.55, part: 35.055 })
    // Au-delà du contrat, le vrai pourcentage.
    expect(cumulDeLaSituation(chantier, 'm3')).toEqual({ montant: 1250.55, part: 125.055 })
  })
  it('sans contrat : aucun pourcentage', () => {
    expect(cumulDeLaSituation(ranger(mois(1, 100, { montantMarche: 0 }))[0], 'm1')).toEqual({ montant: 100, part: null })
  })
})

describe('bilan de la société', () => {
  it('un brouillon ne compte nulle part ; envoyées et validées attendent, la part payée se rapporte à l’émis', () => {
    const bilan = bilanDesSituations(ranger(
      facturee(500, { statut: 'brouillon', date: '2026-05-01' }), facturee(300, { statut: 'payée', date: '2026-02-01' }),
      facturee(200.1, { statut: 'validée', date: '2026-03-01' }), facturee(100.2, { statut: 'envoyée', date: '2026-01-01' }),
    ))
    // Dans l'ordre des dates.
    expect(bilan.emises.map(({ total }) => total)).toEqual([100.2, 300, 200.1])
    expect([bilan.emis, bilan.paye, bilan.attendu]).toEqual([600.3, 300, 300.3])
    expect(bilan.partPayee).toBeCloseTo(49.975, 3)
    expect([bilan.payees.length, bilan.validees.length, bilan.envoyees.length]).toEqual([1, 1, 1])
  })
  it('avancement moyen : un chantier compte une fois, sans brouillon ; un chantier sans contrat ne compte pas', () => {
    const bilan = bilanDesSituations(ranger(
      facturee(100, { chantier: 'A' }), facturee(300, { chantier: 'A', numero: 2 }), facturee(500, { chantier: 'A', statut: 'brouillon', numero: 3 }),
      facturee(800, { chantier: 'B' }), facturee(50, { chantier: 'C', montantMarche: 0 }), facturee(10, { chantier: 'D', statut: 'brouillon' }),
    ))
    expect(bilan.avancements.map(({ chantier, part }) => [chantier.nom, part])).toEqual([['B', 80], ['A', 40]])
    expect(bilan.avancementMoyen).toBe(60)
  })
  it('un chantier facturé au-delà de son contrat est à 100 %, il ne compense pas les autres', () => {
    const bilan = bilanDesSituations(ranger(facturee(1500, { chantier: 'A' }), facturee(500, { chantier: 'B' })))
    expect(bilan.avancementMoyen).toBe(75)
  })
  it('rien d’émis : ni part payée ni avancement', () => {
    expect(bilanDesSituations(ranger(situation({ statut: 'brouillon' })))).toMatchObject({ emis: 0, partPayee: null, avancementMoyen: null, attendu: 0 })
  })
})
