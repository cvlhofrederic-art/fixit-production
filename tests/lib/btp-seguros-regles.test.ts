// tests/lib/btp-seguros-regles.test.ts — règles pures du module Seguros (04/12/2026) : dates, état d'une assurance,
// coût annuel, saisie acceptée ou refusée, lecture d'une ligne de seguros_btp.

import { describe, expect, it } from 'vitest'
import {
  TYPES_SEGURO,
  ajouterJours,
  ajouterMois,
  colonnesDuSeguro,
  coutAnnuel,
  dateValide,
  echeanceSuivante,
  etatSeguro,
  joursEntre,
  parEcheance,
  resumeSeguros,
  seguroPourEcran,
  seguroSchema,
  type SeguroEcran,
} from '@/lib/btp/seguros-regles'

const VIATURA = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d03'

const saisieVehicule = (autres: Record<string, unknown> = {}) => ({
  categorie: 'vehicule', viaturaId: VIATURA, objet: null, typeAssurance: 'tiers', assureur: 'Fidelidade',
  numeroPolice: 'AU-123', dateDebut: '2026-03-01', echeance: '2027-03-01', prime: 412.5, periodicite: 'annuelle',
  intermediaire: null, notes: null, ...autres,
})

const seguro = (autres: Partial<SeguroEcran> = {}): SeguroEcran => ({
  id: 's1', categorie: 'vehicule', viaturaId: VIATURA, objet: null, typeAssurance: 'tiers', assureur: 'Fidelidade',
  numeroPolice: null, dateDebut: null, echeance: '2027-03-01', prime: null, periodicite: 'annuelle', intermediaire: null,
  notes: null, renouveleLe: null, ...autres,
})

describe('dates', () => {
  it('ajouterJours : en avant, en arrière, au-delà du mois et de l’année', () => {
    expect(ajouterJours('2026-12-05', 30)).toBe('2027-01-04')
    expect(ajouterJours('2026-12-05', 7)).toBe('2026-12-12')
    expect(ajouterJours('2026-12-05', 0)).toBe('2026-12-05')
    expect(ajouterJours('2028-02-28', 1)).toBe('2028-02-29')
    expect(ajouterJours('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('dateValide refuse ce qui n’est pas un jour du calendrier', () => {
    expect(dateValide('2026-12-04')).toBe(true)
    expect(dateValide('2028-02-29')).toBe(true)
    for (const d of ['2027-02-29', '2026-13-01', '2026-04-31', '04/12/2026', '2026-12-4', '', null, 20261204]) expect(dateValide(d), String(d)).toBe(false)
  })

  it('ajouterMois ramène au dernier jour d’un mois plus court', () => {
    expect(ajouterMois('2026-01-31', 1)).toBe('2026-02-28')
    expect(ajouterMois('2028-01-31', 1)).toBe('2028-02-29')
    expect(ajouterMois('2028-02-29', 12)).toBe('2029-02-28')
    expect(ajouterMois('2026-12-15', 1)).toBe('2027-01-15')
    expect(ajouterMois('2026-08-31', 6)).toBe('2027-02-28')
    expect(ajouterMois('2026-03-31', 3)).toBe('2026-06-30')
  })

  it('echeanceSuivante : un an plus tard, quel que soit le paiement ; expirée depuis longtemps, le premier anniversaire après aujourd’hui', () => {
    const aujourdhui = '2026-12-04'
    expect(echeanceSuivante('2026-12-20', aujourdhui)).toBe('2027-12-20')
    // Expirée depuis quatre jours : l'anniversaire suivant.
    expect(echeanceSuivante('2026-11-30', aujourdhui)).toBe('2027-11-30')
    // Expirée depuis 2025 : 01/03/2026 serait encore passé.
    expect(echeanceSuivante('2025-03-01', aujourdhui)).toBe('2027-03-01')
    // L'anniversaire tombe aujourd'hui : il est déjà atteint, le suivant.
    expect(echeanceSuivante('2025-12-04', aujourdhui)).toBe('2027-12-04')
    // 29 février : 28/02 les années communes, compté depuis l'échéance (pas de dérive d'une année sur l'autre).
    expect(echeanceSuivante('2028-02-29', aujourdhui)).toBe('2029-02-28')
    expect(echeanceSuivante('2024-02-29', aujourdhui)).toBe('2027-02-28')
  })

  it('une assurance payée au mois n’est pas « à renouveler » en permanence : son renouvellement est annuel', () => {
    // Renouvelée le 31/01/2027 en paiement mensuel : prochaine échéance le 31/01/2028, à jour pendant onze mois.
    const prochaine = echeanceSuivante('2027-01-31', '2027-01-31')
    expect(prochaine).toBe('2028-01-31')
    expect(etatSeguro('2027-02-01', prochaine)).toBe('a_jour')
    expect(etatSeguro('2027-12-31', prochaine)).toBe('a_jour')
    expect(etatSeguro('2028-01-01', prochaine)).toBe('a_renouveler')
  })

  it('joursEntre compte les jours, passage à l’heure d’été compris', () => {
    expect(joursEntre('2026-12-04', '2026-12-04')).toBe(0)
    expect(joursEntre('2026-12-04', '2027-01-03')).toBe(30)
    expect(joursEntre('2027-03-20', '2027-04-02')).toBe(13)
    expect(joursEntre('2026-12-04', '2026-12-01')).toBe(-3)
  })
})

describe('état d’une assurance', () => {
  it('expirée la veille, à renouveler du jour J-30 au jour même, à jour au-delà', () => {
    const aujourdhui = '2026-12-04'
    expect(etatSeguro(aujourdhui, '2026-12-03')).toBe('expire')
    expect(etatSeguro(aujourdhui, '2026-12-04')).toBe('a_renouveler')
    expect(etatSeguro(aujourdhui, '2027-01-03')).toBe('a_renouveler')
    expect(etatSeguro(aujourdhui, '2027-01-04')).toBe('a_jour')
  })

  it('coût annuel : la prime de chaque période ramenée à un an', () => {
    expect(coutAnnuel(null, 'annuelle')).toBe(0)
    expect(coutAnnuel(412.5, 'annuelle')).toBe(412.5)
    expect(coutAnnuel(200, 'semestrielle')).toBe(400)
    expect(coutAnnuel(33.33, 'mensuelle')).toBe(399.96)
    expect(coutAnnuel(100.1, 'trimestrielle')).toBe(400.4)
  })

  it('résumé : expirées, à renouveler, coût annuel des seules assurances en vigueur', () => {
    const r = resumeSeguros([
      seguro({ id: 'a', echeance: '2026-11-30', prime: 100 }),
      seguro({ id: 'b', echeance: '2026-12-20', prime: 50, periodicite: 'mensuelle' }),
      seguro({ id: 'c', echeance: '2027-06-01' }),
    ], '2026-12-04')
    // L'assurance expirée (100 € par an) n'entre plus dans le coût : 50 € par mois seulement.
    expect(r).toEqual({ total: 3, expires: 1, aRenouveler: 1, coutAnnuel: 600 })
  })

  it('parEcheance : à échéance et assureur égaux, par identifiant (même ordre à chaque lecture)', () => {
    const tries = parEcheance([
      seguro({ id: 'c', echeance: '2027-06-01' }), seguro({ id: 'a', echeance: '2027-06-01' }), seguro({ id: 'b', echeance: '2027-06-01' }),
    ])
    expect(tries.map(s => s.id)).toEqual(['a', 'b', 'c'])
  })

  it('parEcheance : la plus proche d’abord, puis par assureur', () => {
    const tries = parEcheance([
      seguro({ id: 'c', echeance: '2027-06-01', assureur: 'Zurich' }),
      seguro({ id: 'b', echeance: '2027-01-01', assureur: 'Tranquilidade' }),
      seguro({ id: 'a', echeance: '2027-01-01', assureur: 'Allianz' }),
    ])
    expect(tries.map(s => s.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('saisie (seguroSchema)', () => {
  it('accepte une assurance de viatura complète, prime arrondie au centime, textes vides devenus null', () => {
    const lu = seguroSchema.parse(saisieVehicule({ prime: 412.499, notes: '   ', numeroPolice: '' }))
    expect(lu).toMatchObject({ prime: 412.5, notes: null, numeroPolice: null, assureur: 'Fidelidade' })
  })

  it('une viatura : du répertoire, ou écrite en clair ; sinon refusée', () => {
    expect(seguroSchema.safeParse(saisieVehicule({ viaturaId: null, objet: 'Renault Kangoo AA-00-BB' })).success).toBe(true)
    expect(seguroSchema.safeParse(saisieVehicule({ viaturaId: null, objet: null })).success).toBe(false)
    expect(seguroSchema.safeParse(saisieVehicule({ viaturaId: null, objet: '   ' })).success).toBe(false)
  })

  it('l’entreprise : jamais de viatura, et un type de l’entreprise', () => {
    const base = saisieVehicule({ categorie: 'societe', viaturaId: null, typeAssurance: 'accidents_travail' })
    expect(seguroSchema.safeParse(base).success).toBe(true)
    expect(seguroSchema.safeParse({ ...base, viaturaId: VIATURA }).success).toBe(false)
    expect(seguroSchema.safeParse({ ...base, typeAssurance: 'tiers' }).success).toBe(false)
    expect(seguroSchema.safeParse(saisieVehicule({ typeAssurance: 'accidents_travail' })).success).toBe(false)
  })

  it('refuse : assureur vide, dates impossibles, début après l’échéance, prime négative ou démesurée, périodicité inconnue', () => {
    for (const autres of [
      { assureur: '  ' },
      { echeance: '2027-02-30' },
      { echeance: null },
      { dateDebut: '2027-03-02' },
      { prime: -1 },
      { prime: 10_000_000 },
      { prime: Number.POSITIVE_INFINITY },
      { periodicite: 'quinzaine' },
      { categorie: 'maison' },
      { viaturaId: 'pas-un-uuid' },
      { notes: 'x'.repeat(501) },
    ]) {
      expect(seguroSchema.safeParse(saisieVehicule(autres)).success, JSON.stringify(autres)).toBe(false)
    }
    // Le début le jour même de l'échéance reste admis (contrainte date_debut <= echeance).
    expect(seguroSchema.safeParse(saisieVehicule({ dateDebut: '2027-03-01' })).success).toBe(true)
  })

  it('chaque catégorie a ses types, dont « autre »', () => {
    expect(TYPES_SEGURO.vehicule).toContain('autre')
    expect(TYPES_SEGURO.societe).toContain('autre')
    for (const types of Object.values(TYPES_SEGURO)) for (const t of types) expect(t).toMatch(/^[a-z_]{1,40}$/)
  })

  it('colonnesDuSeguro : les colonnes de la table, viatura vidée pour l’entreprise', () => {
    const colonnes = colonnesDuSeguro(seguroSchema.parse(saisieVehicule()))
    expect(Object.keys(colonnes).sort()).toEqual([
      'assureur', 'categorie', 'date_debut', 'echeance', 'intermediaire', 'notes', 'numero_police', 'objet', 'periodicite', 'prime',
      'type_assurance', 'viatura_id',
    ])
    expect(colonnes.viatura_id).toBe(VIATURA)
    // Second filet derrière le schéma : une assurance de l'entreprise n'écrit jamais de viatura.
    const societe = seguroSchema.parse(saisieVehicule({ categorie: 'societe', viaturaId: null, typeAssurance: 'multirisque' }))
    expect(colonnesDuSeguro({ ...societe, viaturaId: VIATURA }).viatura_id).toBeNull()
  })
})

describe('lecture (seguroPourEcran)', () => {
  it('lit une ligne de la base, prime numérique ou en texte', () => {
    expect(seguroPourEcran({
      id: 's1', categorie: 'vehicule', viatura_id: VIATURA, type_assurance: 'tiers', assureur: 'Fidelidade', echeance: '2027-03-01',
      prime: '412.50', periodicite: 'semestrielle', renouvele_le: '2026-12-04T10:00:00Z', date_debut: '2026-09-01', numero_police: '',
    })).toEqual(seguro({ prime: 412.5, periodicite: 'semestrielle', renouveleLe: '2026-12-04', dateDebut: '2026-09-01' }))
  })

  it('ignore une ligne illisible ; une viatura sur une assurance de l’entreprise n’est pas lue', () => {
    expect(seguroPourEcran({ id: 's1', categorie: 'vehicule', assureur: 'X' })).toBeNull()
    expect(seguroPourEcran({ id: 's1', categorie: 'bateau', assureur: 'X', echeance: '2027-01-01' })).toBeNull()
    expect(seguroPourEcran({ id: 1, categorie: 'societe', assureur: 'X', echeance: '2027-01-01' })).toBeNull()
    const s = seguroPourEcran({ id: 's1', categorie: 'societe', viatura_id: VIATURA, assureur: 'X', echeance: '2027-01-01', periodicite: 'bizarre', prime: 'abc' })
    expect(s).toMatchObject({ viaturaId: null, periodicite: 'annuelle', prime: null, typeAssurance: 'autre' })
  })
})
