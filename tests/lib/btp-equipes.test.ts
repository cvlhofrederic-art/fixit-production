// tests/lib/btp-equipes.test.ts — règles des équipes d'une société BTP (lib/btp/equipes.ts, statut-gerant.ts) que le design
// final demande en plus de l'écran actuel, et statut du gérant. Les calculs de la fiche et ceux des listes sont essayés à
// travers l'écran : tests/components/equipes-ecran.test.tsx.

import { describe, expect, it } from 'vitest'
import {
  chiffrerMembre, contratPermis, contratsPossibles, coutMoyenConnu, coutMoyenReel, estDansLEquipe, membresCites, societeEmployeur,
  type EquipeBTP, type Membre, type TypeCompte,
} from '@/lib/btp/equipes'
import { equipesDuMembre } from '@/lib/btp/pointage-regles'
import { partDuCapitalDemandee, statutDuGerant } from '@/lib/btp/statut-gerant'

const LDA = societeEmployeur({ country: 'PT', company_type: 'lda' })
const SARL = societeEmployeur({ country: 'FR', company_type: 'sarl' })
const membre = (id: string, autres: Partial<Membre> = {}): Membre => ({
  id, prenom: 'Ana', nom: 'Costa', telephone: '', email: '', typeCompte: 'ouvrier', rolePerso: '', equipeId: '', coutHoraire: 25, chargesPct: 45,
  charges_salariales_pct: 11, charges_patronales_pct: 24, type_contrat: 'cdi', heures_hebdo: 40, panier_repas_jour: 0, indemnite_trajet_jour: 0,
  prime_mensuelle: 0, actif: true, createdAt: '', ...autres,
})

describe('coût moyen réel', () => {
  const chiffres = [1068, 1300, undefined].map((net, i) => chiffrerMembre(membre(`m-${i}`, { salaire_net_mensuel: net }), LDA))

  it('écran actuel : une personne sans salaire compte pour 0 ; design final : elle est mise à part et dite', () => {
    expect(chiffres.map(m => [m.coutReelH, m.payroll === null])).toEqual([[8.72, false], [10.62, false], [0, true]])
    expect(coutMoyenReel(chiffres)).toBe(6.45)
    expect(coutMoyenConnu(chiffres)).toEqual({ moyenne: 9.67, connus: 2 })
  })

  it('aucun coût connu, ou personne : pas de moyenne', () => {
    expect(coutMoyenConnu([chiffres[2]])).toEqual({ moyenne: null, connus: 0 })
    expect([coutMoyenConnu([]).moyenne, coutMoyenReel([])]).toEqual([null, 0])
  })
})

describe('appartenance à une équipe', () => {
  const equipe = (id: string, membreIds: string[] | null): EquipeBTP => ({ id, nom: id, metier: '', chantierId: '', membreIds: membreIds as string[], createdAt: '' })
  const equipes = [equipe('e-1', ['m-1', 'm-2']), equipe('e-2', []), equipe('e-3', null)]
  const membres = [membre('m-1'), membre('m-2', { equipeId: 'e-2' }), membre('m-3', { equipeId: 'e-3' }), membre('m-4', { equipeId: 'partie' }), membre('m-5')]

  it('citée par l’équipe ou choisie dans la fiche : la même réponse que le pointage', () => {
    const parEquipe = equipes.map(e => membres.filter(m => estDansLEquipe(m, e)).map(m => m.id))
    expect(parEquipe).toEqual([['m-1', 'm-2'], ['m-2'], ['m-3']])
    const lignes = equipes.map(e => ({ id: e.id, equipe_membres_btp: (e.membreIds ?? []).map(membre_id => ({ membre_id })) }))
    for (const m of membres) {
      const duPointage = equipesDuMembre({ id: m.id, equipe_id: m.equipeId || null } as never, lignes as never)
      expect(equipes.filter(e => estDansLEquipe(m, e)).map(e => e.id)).toEqual([...duPointage].sort((a, b) => a.localeCompare(b)))
    }
  })

  it('l’écran actuel ne lit que la liste de l’équipe', () => {
    expect(equipes.map(e => membresCites(e, membres).map(m => m.id))).toEqual([['m-1', 'm-2'], [], []])
  })
})

describe('contrats', () => {
  it('le stage n’est possible qu’au secrétariat ; un contrat impossible devient le premier du métier', () => {
    const types: TypeCompte[] = ['ouvrier', 'chef_chantier', 'conducteur_travaux', 'secretaire', 'gerant']
    expect(types.filter(t => contratsPossibles(t).includes('stage'))).toEqual(['secretaire'])
    expect(types.map(t => contratPermis(t, 'stage'))).toEqual(['cdi', 'cdi', 'cdi', 'stage', 'independant'])
    expect(contratPermis('metier-inconnu' as TypeCompte, 'cdi')).toBe('independant')
  })
})

describe('statut du gérant', () => {
  const statut = (pays: 'FR' | 'PT', forme: string, part = 100) => {
    const societe = societeEmployeur({ country: pays, company_type: forme })
    const { statut: s, fiche_de_paie, alerte } = statutDuGerant(societe, part)
    return [s, fiche_de_paie, alerte !== null, partDuCapitalDemandee(societe)]
  }

  it.each([
    ['PT', 'lda', 100, ['moe_pt', true, false, false]],
    ['PT', 'eni', 100, ['independant_pt', false, false, false]],
    ['FR', 'sas', 10, ['assimile_salarie', true, false, false]],
    ['FR', 'sarl', 51, ['tns', false, true, true]],
    ['FR', 'eurl', 50, ['tns', false, true, true]],
    ['FR', 'sarl', 49, ['assimile_salarie', true, false, true]],
  ] as const)('%s, %s, %i %% du capital', (pays, forme, part, attendu) => {
    expect(statut(pays, forme, part)).toEqual(attendu)
  })

  it('seuils exacts : majoritaire au-dessus de 50 %, égalitaire à 50 %', () => {
    expect([50.5, 50, 49.5].map(part => statutDuGerant(SARL, part).label_fr)).toEqual([
      'Gérant majoritaire — TNS (SSI)', 'Gérant égalitaire — TNS (SSI)', 'Gérant minoritaire — Assimilé salarié',
    ])
  })
})
