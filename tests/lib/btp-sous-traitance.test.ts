/** Contrats de sous-traitance (lib/btp/sous-traitance.ts) : lignes enregistrées, totaux, spécialités. */
import { describe, expect, it } from 'vitest'
import { bilanDesSousTraitances, lireSousTraitances, montantDe, partDuBudget, specialitesDe } from '@/lib/btp/sous-traitance'

const ligne = (id: string, plus: Record<string, unknown> = {}) => ({ id, entreprise: `Entreprise ${id}`, lot: 'Peinture', montantMarche: 100, tauxTVA: 23, statut: 'agréé', ...plus })
const lire = (...lignes: unknown[]) => lireSousTraitances(lignes)

describe('contrats enregistrés', () => {
  it('du plus récent au plus ancien, avec leur montant taxes comprises', () => {
    const lus = lire(ligne('a', { created_at: '2030-01-01T09:00:00Z' }), ligne('b', { created_at: '2030-01-03T09:00:00Z', montantMarche: '250,5' }))
    expect(lus.map(({ id, ttc }) => [id, Math.round(ttc * 100) / 100])).toEqual([['b', 308.12], ['a', 123]])
  })

  it('un taux de 0 % enregistré reste 0 %, même quand la liste le rend à 20', () => {
    expect(lire(ligne('a', { taux_tva: 0, tauxTVA: 20 }))[0]).toMatchObject({ tauxTVA: 0, ttc: 100 })
  })

  it('ligne abîmée : lisible, sans statut ni date inventés', () => {
    const [abime] = lire(null, 4, { id: 'x', entreprise: null, lot: 5, montantMarche: 'abc', statut: 'autre', dateAgrement: 'hier', dc4Genere: 'oui' })
    expect(abime).toMatchObject({ id: 'x', entreprise: '', lot: '5', montantMarche: 0, ttc: 0, statut: null, dateAgrement: '', dc4Genere: false })
  })
})

describe('totaux', () => {
  it('les refusés ne sont pas dans le montant confié', () => {
    const bilan = bilanDesSousTraitances(lire(ligne('a', { montantMarche: 100 }), ligne('b', { montantMarche: 300, statut: 'en_attente' }), ligne('c', { montantMarche: 50, statut: 'refusé' }), ligne('d', { montantMarche: 7, statut: '?' })))
    expect(bilan.montantRetenu).toBe(407)
    expect(bilan.retenus.map(({ id }) => id)).toEqual(['b', 'a', 'd'])
    expect(Object.values(bilan.parStatut).map((contrats) => contrats.map(({ id }) => id))).toEqual([['b'], ['a'], ['c']])
  })

  it('des centimes sans reste', () => {
    expect(montantDe(lire(ligne('a', { montantMarche: 0.1 }), ligne('b', { montantMarche: 0.2 })))).toBe(0.3)
  })

  it('part du budget : rien sans budget lisible', () => {
    expect(partDuBudget(250, 1000)).toBe(25)
    expect(partDuBudget(250, '1000')).toBe(25)
    expect([undefined, null, 0, -4, 'abc'].map((budget) => partDuBudget(250, budget))).toEqual([null, null, null, null, null])
  })
})

describe('spécialités', () => {
  const specialites = (...lignes: unknown[]) => specialitesDe(bilanDesSousTraitances(lire(...lignes)).retenus)

  it('un même lot écrit autrement ne fait qu\'une spécialité, sous son nom du plus gros contrat', () => {
    expect(specialites(ligne('a', { lot: 'electricite', montantMarche: 10 }), ligne('b', { lot: 'Électricité', montantMarche: 90 }), ligne('c', { lot: 'Peinture', montantMarche: 20 }))).toEqual([
      { lot: 'Électricité', montant: 100, entreprises: ['Entreprise b', 'Entreprise a'] }, { lot: 'Peinture', montant: 20, entreprises: ['Entreprise c'] }])
  })

  it('une entreprise deux fois compte pour une', () => {
    expect(specialites(ligne('a', { entreprise: 'Société Exemple' }), ligne('b', { entreprise: 'societe exemple' }))[0].entreprises).toHaveLength(1)
  })

  it('six au plus, sans celles à 0 €', () => {
    const montres = specialites(...Array.from({ length: 8 }, (_, i) => ligne(String(i), { lot: `Lot ${i}`, montantMarche: i * 10 })))
    expect(montres.map(({ lot }) => lot)).toEqual(['Lot 7', 'Lot 6', 'Lot 5', 'Lot 4', 'Lot 3', 'Lot 2'])
    expect(specialites(ligne('a', { montantMarche: 0 }))).toEqual([])
  })
})
