// tests/lib/btp-seguros-textes.test.ts — textes partagés du module Seguros (05/12/2026) : ce qui est assuré, en clair,
// les lignes de l'alerte du Painel BTP et la ligne d'une assurance dans l'e-mail de rappel, en portugais et en français.

import { describe, expect, it } from 'vitest'
import type { SeguroEcran, ViaturaSeguro } from '@/lib/btp/seguros-regles'
import { alertesAccueilSeguros, ligneRappelSeguro, nomDuSeguro } from '@/lib/btp/seguros-textes'

const CARRINHA = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d03'
const VIATURAS: ViaturaSeguro[] = [{ id: CARRINHA, nom: 'Carrinha Renault', reference: 'AA-00-BB', retiree: false }]
const HOJE = '2026-12-05'

const seguro = (autres: Partial<SeguroEcran> = {}): SeguroEcran => ({
  id: 's1', categorie: 'vehicule', viaturaId: CARRINHA, objet: null, typeAssurance: 'tiers', assureur: 'Fidelidade',
  numeroPolice: null, dateDebut: null, echeance: '2027-06-01', prime: null, periodicite: 'annuelle', intermediaire: null,
  notes: null, renouveleLe: null, ...autres,
})

describe('nomDuSeguro', () => {
  it('viatura do inventário: nome e matrícula; sem matrícula, só o nome', () => {
    expect(nomDuSeguro(seguro(), VIATURAS, true)).toBe('Carrinha Renault (AA-00-BB)')
    expect(nomDuSeguro(seguro(), [{ ...VIATURAS[0], reference: null }], true)).toBe('Carrinha Renault')
  })

  it('viatura fora do inventário: o que foi escrito; sem nada, « Viatura » / « Véhicule »', () => {
    expect(nomDuSeguro(seguro({ viaturaId: null, objet: 'Kangoo EE-22-FF' }), VIATURAS, true)).toBe('Kangoo EE-22-FF')
    expect(nomDuSeguro(seguro({ viaturaId: 'outra' }), VIATURAS, true)).toBe('Viatura')
    expect(nomDuSeguro(seguro({ viaturaId: 'outra' }), VIATURAS, false)).toBe('Véhicule')
  })

  it('empresa: o tipo de seguro, e o objeto se existir', () => {
    const empresa = seguro({ categorie: 'societe', viaturaId: null, typeAssurance: 'accidents_travail' })
    expect(nomDuSeguro(empresa, VIATURAS, true)).toBe('Acidentes de trabalho')
    expect(nomDuSeguro(empresa, VIATURAS, false)).toBe('Accidents du travail')
    expect(nomDuSeguro({ ...empresa, typeAssurance: 'multirisque', objet: 'Armazém de Gaia' }, VIATURAS, true))
      .toBe('Multirriscos (instalações) — Armazém de Gaia')
  })
})

describe('alertesAccueilSeguros (Painel)', () => {
  const contexte = (seguros: SeguroEcran[]) => ({ seguros, viaturas: VIATURAS, aujourdhui: HOJE })

  it('nada a dizer quando tudo está em dia', () => {
    expect(alertesAccueilSeguros(contexte([]), true)).toEqual([])
    expect(alertesAccueilSeguros(contexte([seguro({ echeance: '2027-01-05' })]), true)).toEqual([]) // 31 dias
  })

  it('um vencido (vermelho) e um a renovar (laranja), com nome, seguradora e prazo', () => {
    const alertas = alertesAccueilSeguros(contexte([
      seguro({ id: 'a', echeance: '2027-01-04', assureur: 'Allianz' }), // 30 dias : a renovar
      seguro({ id: 'v', echeance: '2026-12-02' }), // há 3 dias : vencido
    ]), true)
    expect(alertas).toEqual([
      { niveau: 'err', texte: 'Seguro vencido: Carrinha Renault (AA-00-BB), Fidelidade — venceu há 3 dias' },
      { niveau: 'warn', texte: 'Seguro a renovar: Carrinha Renault (AA-00-BB), Allianz — daqui a 30 dias' },
    ])
  })

  it('vários: uma linha por estado, com o mais antigo vencido e o próximo a renovar', () => {
    const alertas = alertesAccueilSeguros(contexte([
      seguro({ id: 'v1', echeance: '2026-12-04' }),
      seguro({ id: 'v2', echeance: '2026-11-01', viaturaId: null, objet: 'Kangoo EE-22-FF' }),
      seguro({ id: 'r1', echeance: '2026-12-20' }),
      seguro({ id: 'r2', echeance: '2026-12-05', categorie: 'societe', viaturaId: null, typeAssurance: 'accidents_travail' }),
      seguro({ id: 'r3', echeance: '2026-12-31' }),
    ]), true)
    expect(alertas).toEqual([
      { niveau: 'err', texte: '2 seguros vencidos, entre eles Kangoo EE-22-FF — venceu há 34 dias' },
      { niveau: 'warn', texte: '3 seguros a renovar nos próximos 30 dias; o próximo: Acidentes de trabalho — vence hoje' },
    ])
  })

  it('em francês', () => {
    const alertas = alertesAccueilSeguros(contexte([
      seguro({ id: 'v', echeance: '2026-12-04' }),
      seguro({ id: 'r', echeance: '2026-12-06' }),
      seguro({ id: 'r2', echeance: '2026-12-12' }),
    ]), false)
    expect(alertas).toEqual([
      { niveau: 'err', texte: 'Assurance expirée : Carrinha Renault (AA-00-BB), Fidelidade — expirée hier' },
      { niveau: 'warn', texte: '2 assurances à renouveler dans les 30 jours ; la prochaine : Carrinha Renault (AA-00-BB) — expire demain' },
    ])
  })
})

describe('ligneRappelSeguro (e-mail)', () => {
  it('viatura: nome, tipo, seguradora e apólice, data e prazo', () => {
    expect(ligneRappelSeguro(seguro({ echeance: '2027-01-04', numeroPolice: 'AU-123', typeAssurance: 'tous_risques' }), VIATURAS, HOJE, true))
      .toBe('Carrinha Renault (AA-00-BB) — Danos próprios (todos os riscos) — Fidelidade, apólice AU-123: renovação a 04/01/2027 (daqui a 30 dias)')
  })

  it('empresa, sem apólice, no dia', () => {
    const empresa = seguro({ categorie: 'societe', viaturaId: null, typeAssurance: 'accidents_travail', assureur: 'Allianz', echeance: HOJE })
    expect(ligneRappelSeguro(empresa, VIATURAS, HOJE, true)).toBe('Acidentes de trabalho — Allianz: renovação a 05/12/2026 (vence hoje)')
    expect(ligneRappelSeguro(empresa, VIATURAS, HOJE, false))
      .toBe('Accidents du travail — Allianz : échéance le 05/12/2026 (expire aujourd’hui)')
  })

  it('em francês, com a apólice', () => {
    expect(ligneRappelSeguro(seguro({ echeance: '2026-12-12', numeroPolice: 'P-9' }), VIATURAS, HOJE, false))
      .toBe('Carrinha Renault (AA-00-BB) — Responsabilité civile (au tiers) — Fidelidade, police P-9 : échéance le 12/12/2026 (dans 7 jours)')
  })
})
