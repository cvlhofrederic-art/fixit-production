// tests/lib/btp-contas-obra.test.ts — contas rattachées à une obra, comptées dans ses dépenses hors IVA récupérable
// (décision du 06/12/2026, lib/btp/contas-obra.ts), et date proposée pour une nouvelle conta (lib/btp/contas.ts).
// Données inventées.

import { describe, it, expect } from 'vitest'
import {
  avecLesContasDeLObra, categorieDepenseDeLaConta, depenseDeLaConta, estDepenseDeConta, fusionnerDepenses, regleIvaConta,
  type LigneContaObra,
} from '@/lib/btp/contas-obra'
import { CATEGORIES_CONTA, dateParDefautConta } from '@/lib/btp/contas'
import { posteDepense, repartitionDepensesObra, totalAutresDepensesHT, totalMateriauxHT } from '@/lib/btp/rentabilite-obra'

const OBRA = 'a1b2c3d4-0000-4000-8000-000000000001'
const ligne = (champs: Partial<LigneContaObra> = {}): LigneContaObra => ({
  id: 'c0ffee00-0000-4000-8000-000000000001', categorie: 'materiaux', valeur: 123, date_depense: '2026-12-03',
  fournisseur: 'Leroy Merlin', description: null, nom_employe: 'João Silva', chantier_id: OBRA, ...champs,
})

describe('part récupérable de l’IVA d’une conta (pays de la société, catégorie)', () => {
  it('Portugal : materiais et ferramentas 23 % récupérable, gasóleo 50 %, tout le reste compte la valeur payée', () => {
    const montant = (categorie: string) => depenseDeLaConta(ligne({ categorie }), 'PT')!.amount
    expect(montant('materiaux')).toBe(100)
    expect(montant('outillage')).toBe(100)
    expect(montant('carburant')).toBe(111.5)
    for (const c of ['peage', 'repas', 'hebergement', 'stationnement', 'entretien_vehicule', 'transport', 'autre']) {
      expect(montant(c), c).toBe(123)
    }
  })

  it('France : matériaux et outillage 20 % récupérable, carburant 80 % (véhicule de tourisme), le reste en entier', () => {
    const montant = (categorie: string) => depenseDeLaConta(ligne({ categorie, valeur: 120 }), 'FR')!.amount
    expect(montant('materiaux')).toBe(100)
    expect(montant('outillage')).toBe(100)
    expect(montant('carburant')).toBe(104)
    expect(montant('hebergement')).toBe(120)
    expect(montant('peage')).toBe(120)
  })

  it('pays inconnu : la valeur payée, partout (jamais un bénéfice surestimé)', () => {
    for (const c of CATEGORIES_CONTA) expect(regleIvaConta(c, null)).toEqual({ taux: 0, deductible: 0 })
    expect(depenseDeLaConta(ligne(), null)!.amount).toBe(123)
  })
})

describe('une conta en dépense d’obra', () => {
  it('lecture seule, marquée, avec l’employé et la valeur payée ; libellé : fournisseur, description, sinon catégorie', () => {
    const d = depenseDeLaConta(ligne({ valeur: '61.50', date_depense: '2026-12-03T00:00:00' }), 'PT')!
    expect(d).toMatchObject({
      id: 'conta:c0ffee00-0000-4000-8000-000000000001', chantier_id: OBRA, category: 'materiaux', amount: 50, label: 'Leroy Merlin',
      date: '2026-12-03', origine: 'conta', conta_id: 'c0ffee00-0000-4000-8000-000000000001', conta_categorie: 'materiaux',
      employe: 'João Silva', valeur_paga: 61.5, notes: null,
    })
    expect(estDepenseDeConta(d)).toBe(true)
    expect(estDepenseDeConta({ id: 'x', category: 'materiaux', amount: 10 })).toBe(false)
    expect(depenseDeLaConta(ligne({ fournisseur: '  ', description: 'Cimento' }), 'PT')!.label).toBe('Cimento')
    expect(depenseDeLaConta(ligne({ fournisseur: null, categorie: 'peage' }), 'PT')!.label).toBe('Portagens')
    expect(depenseDeLaConta(ligne({ fournisseur: null, categorie: 'peage' }), 'FR')!.label).toBe('Péages')
  })

  it('sans obra, ou valeur illisible : aucune dépense d’obra', () => {
    expect(depenseDeLaConta(ligne({ chantier_id: null }), 'PT')).toBeNull()
    expect(depenseDeLaConta(ligne({ valeur: 'abc' }), 'PT')).toBeNull()
    expect(depenseDeLaConta(ligne({ valeur: 0 }), 'PT')).toBeNull()
  })

  it('postes : portagens, gasolina et materiais comme la fiche de l’obra ; les ferramentas ne remplacent pas l’estimation des matériaux', () => {
    expect(categorieDepenseDeLaConta('peage')).toBe('peage')
    expect(categorieDepenseDeLaConta('carburant')).toBe('carburant')
    expect(categorieDepenseDeLaConta('materiaux')).toBe('materiaux')
    expect(categorieDepenseDeLaConta('transport')).toBe('transport')
    for (const c of ['outillage', 'repas', 'hebergement', 'stationnement', 'entretien_vehicule', 'autre'] as const) {
      expect(categorieDepenseDeLaConta(c), c).toBe('autre')
    }
    const ferramenta = depenseDeLaConta(ligne({ categorie: 'outillage' }), 'PT')!
    expect(posteDepense(ferramenta)).toBe('autres')
    // Une boîte de vis seule : aucun achat de matériaux, l'estimation de 15 % reste ; elle compte dans les autres dépenses.
    expect(totalMateriauxHT([ferramenta], OBRA)).toBeNull()
    expect(totalAutresDepensesHT([ferramenta], OBRA)).toBe(100)
  })

  it('compte dans la répartition de l’obra avec les dépenses saisies, sans double compte', () => {
    const saisies = [{ id: 'd1', chantier_id: OBRA, category: 'materiaux', amount: 200, date: '2026-12-05' }]
    const contas = [
      depenseDeLaConta(ligne({ id: 'c1', categorie: 'carburant' }), 'PT')!,
      depenseDeLaConta(ligne({ id: 'c2', categorie: 'peage', valeur: 2.35 }), 'PT')!,
    ]
    expect(repartitionDepensesObra([...saisies, ...contas], OBRA)).toEqual({
      materiaux: 200, carburant: 111.5, peages: 2.35, autres: 0, total: 313.85,
    })
  })
})

describe('fusion des dépenses saisies et des contas (liste de la route)', () => {
  it('la plus récente d’abord, ordre de chaque liste gardé à date égale', () => {
    const saisies = [{ id: 'd1', date: '2026-12-05' }, { id: 'd2', date: '2026-12-03' }, { id: 'd3', date: '2026-11-01' }]
    const contas = [{ id: 'c1', date: '2026-12-04' }, { id: 'c2', date: '2026-12-03' }, { id: 'c3', date: '2026-10-01' }]
    expect(fusionnerDepenses(saisies, contas).map(l => l.id)).toEqual(['d1', 'c1', 'd2', 'c2', 'd3', 'c3'])
    expect(fusionnerDepenses(saisies, []).map(l => l.id)).toEqual(['d1', 'd2', 'd3'])
    expect(fusionnerDepenses([], contas).map(l => l.id)).toEqual(['c1', 'c2', 'c3'])
  })
})

describe('Contabilidade IA : la vue de rentabilité avec les contas de l’obra', () => {
  const vue = {
    chantier_id: OBRA, titre: 'Moradia Gaia', total_materiaux: 1000, total_autres: 50, total_depenses: 1050,
    cout_total: 3050, benefice_net: 1950,
  }

  it('ajoute les contas aux matériaux, aux autres dépenses, au coût ; les retire du bénéfice', () => {
    const depenses = [
      // Déjà comptée par la vue (depenses_btp) : ne s'ajoute pas une seconde fois.
      { id: 'd1', chantier_id: OBRA, category: 'materiaux', amount: 1000 },
      depenseDeLaConta(ligne({ id: 'c1', categorie: 'materiaux' }), 'PT')!,
      depenseDeLaConta(ligne({ id: 'c2', categorie: 'carburant' }), 'PT')!,
      depenseDeLaConta(ligne({ id: 'c3', categorie: 'peage', valeur: 2.35, chantier_id: 'autre-obra' }), 'PT')!,
    ]
    expect(avecLesContasDeLObra(vue, depenses)).toEqual({
      ...vue, total_materiaux: 1100, total_autres: 161.5, total_depenses: 1261.5, cout_total: 3261.5, benefice_net: 1738.5,
    })
  })

  it('sans conta de l’obra : la ligne telle quelle ; montants de la base rendus en texte lus en nombres', () => {
    expect(avecLesContasDeLObra(vue, [{ id: 'd1', chantier_id: OBRA, category: 'peage', amount: 5 }])).toBe(vue)
    const enTexte = { ...vue, total_materiaux: '1000' as unknown as number, cout_total: '3050.00' as unknown as number }
    expect(avecLesContasDeLObra(enTexte, [depenseDeLaConta(ligne(), 'PT')!])).toMatchObject({ total_materiaux: 1100, cout_total: 3150 })
  })
})

describe('date proposée pour une nouvelle conta', () => {
  it('mois en cours : aujourd’hui ; mois passé : son dernier jour ; mois illisible ou à venir : aujourd’hui', () => {
    expect(dateParDefautConta('2026-12', '2026-12-04')).toBe('2026-12-04')
    expect(dateParDefautConta('2026-11', '2026-12-04')).toBe('2026-11-30')
    expect(dateParDefautConta('2026-02', '2026-12-04')).toBe('2026-02-28')
    expect(dateParDefautConta('2024-02', '2026-12-04')).toBe('2024-02-29')
    expect(dateParDefautConta('2027-01', '2026-12-04')).toBe('2026-12-04')
    expect(dateParDefautConta('n/a', '2026-12-04')).toBe('2026-12-04')
  })
})
