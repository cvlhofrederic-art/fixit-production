/** Calculs de l'écran Rapports du design final : chantier d'un rapport, ordre, recherche, mise en forme des listes. Données fictives. */
import { describe, expect, it } from 'vitest'
import { chantierDesRapports, chercher, enPhrase, lignesDesRapports, sansPuces, statutConnu } from '@/components/dashboard/final/rapports/lignes'
import type { Obra } from '@/components/dashboard/final/commun/useObras'
import type { RapportIntervention } from '@/lib/rapports-intervention'
import type { SavedDocument } from '@/lib/types'

const rapport = (champs: Partial<RapportIntervention>) => ({ id: 'r1', ...champs }) as RapportIntervention
const documents = (...liste: object[]) => liste as unknown as SavedDocument[]
const OBRAS = [{ id: 'o1', titre: 'Telhado' }, { id: 'o2', titre: 'Pintura' }] as unknown as Obra[]

describe('chantier d’un rapport', () => {
  const chantierDe = chantierDesRapports(documents(
    { id: 'd1', docNumber: 'ORC-1', chantierId: 'o1' }, { id: 'd2', docNumber: 'FAT-2', chantierId: 'o2' },
    { id: 'd3', docNumber: 'ORC-3', chantierId: 'supprimé' }, { id: 'd4', docNumber: 'ORC-4' },
  ), OBRAS)

  it.each([
    ['le numéro choisi', { refDevisFact: 'ORC-1' }, 'o1'],
    ['le devis lié', { linkedDevisId: 'd1' }, 'o1'],
    ['la facture liée, quand le devis ne dit rien', { linkedDevisId: 'd4', linkedFactureId: 'd2' }, 'o2'],
    ['un document sans chantier', { refDevisFact: 'ORC-4' }, undefined],
    ['un chantier qui n’existe plus', { refDevisFact: 'ORC-3' }, undefined],
    ['un numéro inconnu', { refDevisFact: 'ABSENT', clientName: 'Telhado' }, undefined],
    ['aucun document', {}, undefined],
  ])('%s', (_cas, champs, attendu) => {
    expect(chantierDe(rapport(champs))?.id).toBe(attendu)
  })

  it('deux copies d’un même document : celle qui dit son chantier, quel que soit leur ordre', () => {
    const copies = [{ id: 'd1', docNumber: 'ORC-1' }, { id: 'd1', docNumber: 'ORC-1', chantierId: 'o2' }]
    for (const liste of [copies, [...copies].reverse()]) {
      expect(chantierDesRapports(documents(...liste), OBRAS)(rapport({ refDevisFact: 'ORC-1' }))?.id).toBe('o2')
    }
  })
})

describe('lignes du tableau', () => {
  const lignes = lignesDesRapports([
    rapport({ id: 'sans date', rapportNumber: 'RAP-2026-009' }),
    rapport({ id: 'a', rapportNumber: 'RAP-2026-001', interventionDate: '2026-11-02', motif: 'Pose', refDevisFact: 'ORC-1' }),
    rapport({ id: 'b', rapportNumber: 'RAP-2026-002', interventionDate: '2026-11-02', status: 'termine', sentStatus: 'envoye' }),
    rapport({ id: 'date fausse', rapportNumber: 'RAP-2026-003', interventionDate: '2026-02-31' }),
  ], chantierDesRapports(documents({ id: 'd1', docNumber: 'ORC-1', chantierId: 'o1' }), OBRAS), new Map([['o1', 'CH-001']]), true)

  it('la plus récente d’abord, puis le dernier numéro ; sans date lisible, à la fin', () => {
    expect(lignes.map(({ id }) => id)).toEqual(['b', 'a', 'sans date', 'date fausse'])
    expect(lignes[3].jour).toBeUndefined()
  })

  it('l’icône vient du titre du chantier connu, sinon du motif', () => {
    expect(lignes.map(({ objet, numero }) => [objet, numero])).toEqual([['', undefined], ['Telhado', 'CH-001'], ['', undefined], ['', undefined]])
    expect(lignes[0]).toMatchObject({ termine: true, envoye: true, statut: 'Concluído', ton: 'ok' })
  })

  it('recherche : tout le texte vide, sinon un morceau, sans accent ni majuscule', () => {
    expect(chercher(lignes, '')).toHaveLength(4)
    expect(chercher(lignes, 'PÔSE').map(({ id }) => id)).toEqual(['a'])
    expect(chercher(lignes, 'ch-001').map(({ id }) => id)).toEqual(['a'])
  })
})

it('puces tapées en tête de ligne : retirées, sans toucher à un nombre négatif, à un mot composé ni à l’ordre', () => {
  expect(sansPuces(['- Um', '  • Dois', '–Três', '*  Quatro', '-5 °C', 'Sous-face', '- - Double', '-', '', '3 - Fim'])).toEqual([
    'Um', 'Dois', 'Três', 'Quatro', '-5 °C', 'Sous-face', '- Double', '', '', '3 - Fim',
  ])
  expect(sansPuces(undefined)).toEqual([])
})

it('petits textes : un mot absent ne laisse pas de trou ; un statut inconnu n’est pas nommé', () => {
  expect(enPhrase('Rapport', undefined, false, 'supprimé')).toBe('Rapport supprimé')
  expect(statutConnu('brouillon')).toBeUndefined()
})
