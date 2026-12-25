import { describe, expect, it } from 'vitest'
import { suivreEcheances, type EcheanceAppelSuivie } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import {
  controlerDroitsLot,
  creerCompteCoproprietaire,
  creerIdentite,
  creerPosition,
  positionsEnPlace,
  type CompteCoproprietaire,
  type Identite,
  type Position,
} from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { planifierRattachement, refusDateAVenir, type EntreeRattachement } from '@/lib/administrateur-judiciaire/domain/rattachement-lot'
import { avisDAppel, type CleRepartition } from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import type { LotLu } from '@/lib/administrateur-judiciaire/domain/saisie-lots'

/**
 * Rattachement minimal d'un lot sans copropriétaire à une personne déjà enregistrée (décision du 18/12/2026) : une
 * position « Copropriétaire » 1/1 en place, sur le compte que la personne tient déjà seule dans le syndicat, sinon sur un
 * compte créé avec la série suivante. Sans lui, un lot saisi à l'écran bloque l'appel de toute clé qui le contient.
 * Indivision, démembrement et vente : hors de cette saisie. Données fictives.
 */

const lot = (id: string, numero: string, numerateur: number): LotLu => ({ id, coproprieteId: 'C1', numero, tantiemes: { numerateur, denominateur: 1000 } })
const L1 = lot('L1', '1', 450)
const L3 = lot('L3', '3', 200)

const personne = (n: string): Identite => creerIdentite({ id: `i${n}`, nature: 'physique', civilite: '', nom: `Personne ${n}`, prenom: null, telecoms: [] })
const compte = (n: string): CompteCoproprietaire => creerCompteCoproprietaire({ id: `c${n}`, coproprieteId: 'C1', serie: n, libelle: `Personne ${n}` })
const position = (n: string, lotId: string, surcharge: Partial<Position> = {}): Position =>
  creerPosition({
    id: `p${n}-${lotId}`,
    identiteId: `i${n}`,
    lotId,
    compteId: `c${n}`,
    qualite: 'Copropriétaire',
    part: { numerateur: 1, denominateur: 1 },
    statut: 'En place',
    dateEntree: '2020-01-01',
    dateSortie: null,
    ...surcharge,
  })

const CLE: CleRepartition = {
  id: 'K1',
  coproprieteId: 'C1',
  code: '001',
  libelle: 'Charges communes générales',
  lots: [
    { lotId: 'L1', tantiemes: 450 },
    { lotId: 'L2', tantiemes: 350 },
    { lotId: 'L3', tantiemes: 200 },
  ],
  totalTantiemes: 1000,
}

const echeance = (exigibilite: string, traitementId: string | null): EcheanceAppelSuivie => ({
  ...suivreEcheances([{ id: `A-${exigibilite}`, coproprieteId: 'C1', cleId: 'K1', exigibilite, libelle: 'Provisions', montantCentimes: 100_000, nature: 'budget' }])[0],
  ...(traitementId ? { statut: 'Appelé' as const, traitementId } : {}),
})

/** Lots 1 et 2 tenus par les personnes 1 et 2 ; le lot 3 est à rattacher à la personne 3, sans compte. */
const entree = (surcharge: Partial<EntreeRattachement> = {}): EntreeRattachement => ({
  lot: L3,
  identite: personne('3'),
  dateEntree: '2026-12-01',
  // Jour de la saisie : après les exigibilités des essais (une date d'entrée postérieure au jour est refusée).
  aujourdhui: '2027-06-30',
  positions: [position('1', 'L1'), position('2', 'L2')],
  comptes: [compte('1'), compte('2')],
  seriesPrises: new Set(['00001', '00002']),
  cles: [CLE],
  echeances: [],
  fichesNonReprises: 0,
  ids: { compte: 'c-nouveau', position: 'p-nouvelle' },
  ...surcharge,
})

describe('planifierRattachement', () => {
  it('crée un compte avec la série suivante et une position « Copropriétaire » 1/1 en place', () => {
    const plan = planifierRattachement(entree())
    expect(plan.compte).toEqual({ id: 'c-nouveau', coproprieteId: 'C1', serie: '00003', libelle: 'Personne 3' })
    expect(plan.position).toEqual({
      id: 'p-nouvelle',
      identiteId: 'i3',
      lotId: 'L3',
      compteId: 'c-nouveau',
      qualite: 'Copropriétaire',
      part: { numerateur: 1, denominateur: 1 },
      statut: 'En place',
      dateEntree: '2026-12-01',
      dateSortie: null,
    })
  })

  it('ne redonne jamais une série que le journal garde (compte supprimé depuis)', () => {
    const plan = planifierRattachement(entree({ seriesPrises: new Set(['00001', '00002', '00007']) }))
    expect(plan.compte?.serie).toBe('00008')
  })

  it('reprend le compte de la personne déjà seule titulaire d’un autre lot du syndicat (une dette = un compte)', () => {
    const plan = planifierRattachement(entree({ identite: personne('1') }))
    expect(plan.compte).toBeNull()
    expect(plan.position.compteId).toBe('c1')
    expect(plan.position.identiteId).toBe('i1')
  })

  it('crée un compte si la personne partage son autre lot (indivision) ou n’y est plus', () => {
    const indivision = [position('1', 'L1', { qualite: 'Indivisaire', part: { numerateur: 1, denominateur: 2 } }), position('2', 'L1', { qualite: 'Indivisaire', part: { numerateur: 1, denominateur: 2 }, compteId: 'c1' })]
    expect(planifierRattachement(entree({ identite: personne('1'), positions: indivision })).compte?.serie).toBe('00003')
    const sortie = [position('1', 'L1', { dateSortie: '2024-06-30', statut: 'Sorti' }), position('2', 'L2')]
    expect(planifierRattachement(entree({ identite: personne('1'), positions: sortie })).compte?.serie).toBe('00003')
  })

  it('après le rattachement : droits du lot complets, et l’appel n’a plus de lot sans compte', () => {
    const base = entree()
    const avant = avisDAppel({ echeances: [echeance('2027-01-01', null)], cles: [CLE], positions: [...base.positions], comptes: [...base.comptes] })
    expect(avant.anomalies).toEqual([{ code: 'lot_sans_compte', echeanceId: 'A-2027-01-01', lotId: 'L3' }])
    const plan = planifierRattachement(base)
    const positions = [...base.positions, plan.position]
    const comptes = [...base.comptes, plan.compte as CompteCoproprietaire]
    expect(controlerDroitsLot(positionsEnPlace(positions, 'L3', '2027-01-01'))).toEqual([])
    expect(avisDAppel({ echeances: [echeance('2027-01-01', null)], cles: [CLE], positions, comptes }).anomalies).toEqual([])
  })

  describe('refus : rien n’est planifié', () => {
    it('date d’entrée absente ou invalide', () => {
      expect(() => planifierRattachement(entree({ dateEntree: '' }))).toThrow('Date d’entrée attendue.')
      expect(() => planifierRattachement(entree({ dateEntree: '2026-02-30' }))).toThrow('Date d’entrée attendue.')
    })

    it('date d’entrée postérieure au jour de la saisie : refusée (le lot resterait « sans copropriétaire » sans pouvoir être rattaché)', () => {
      const message = 'Date d’entrée postérieure à ce jour (19/12/2026)\u00A0: un copropriétaire à venir ne se rattache pas encore ici. Vérifier la date saisie.'
      expect(() => planifierRattachement(entree({ aujourdhui: '2026-12-19', dateEntree: '2062-12-19' }))).toThrow(message)
      expect(() => planifierRattachement(entree({ aujourdhui: '2026-12-19', dateEntree: '2026-12-20' }))).toThrow(message)
      // Même texte pour la fenêtre, qui le dit dès la saisie (décision du 22/12/2026) ; rien pour ce jour, avant, ou sans date.
      expect(refusDateAVenir('2026-12-20', '2026-12-19')).toBe(message)
      expect(['2026-12-19', '2026-12-18', ''].map((date) => refusDateAVenir(date, '2026-12-19'))).toEqual([null, null, null])
      // Le jour même est accepté : la position est en place ce jour.
      const plan = planifierRattachement(entree({ aujourdhui: '2026-12-19', dateEntree: '2026-12-19' }))
      expect(positionsEnPlace([plan.position], 'L3', '2026-12-19')).toHaveLength(1)
    })

    it('le lot a déjà un copropriétaire en place', () => {
      expect(() => planifierRattachement(entree({ lot: L1 }))).toThrow('Ce lot a déjà un copropriétaire en place')
    })

    it('le lot a un copropriétaire sorti après la date d’entrée demandée', () => {
      const positions = [position('1', 'L3', { dateSortie: '2026-12-15', statut: 'Sorti' })]
      expect(() => planifierRattachement(entree({ positions }))).toThrow('Ce lot a déjà un copropriétaire en place')
      expect(planifierRattachement(entree({ positions, dateEntree: '2026-12-15' })).position.dateEntree).toBe('2026-12-15')
    })

    it('une ancienne fiche du lot n’est pas encore reprise', () => {
      expect(() => planifierRattachement(entree({ fichesNonReprises: 1 }))).toThrow('reprendre les fiches d’abord')
    })

    it('date d’entrée antérieure ou égale à l’exigibilité d’un appel déjà écrit sur une clé qui contient le lot', () => {
      const echeances = [echeance('2027-01-01', 'appel-1')]
      expect(() => planifierRattachement(entree({ echeances, dateEntree: '2027-01-01' }))).toThrow('exigible le 01/01/2027')
      expect(() => planifierRattachement(entree({ echeances, dateEntree: '2026-12-01' }))).toThrow('exigible le 01/01/2027')
      expect(planifierRattachement(entree({ echeances, dateEntree: '2027-01-02' })).position.dateEntree).toBe('2027-01-02')
    })

    it('un appel seulement prévu, ou écrit sur une clé sans le lot, ne refuse rien', () => {
      expect(planifierRattachement(entree({ echeances: [echeance('2027-01-01', null)] })).compte?.serie).toBe('00003')
      const sansLot3: CleRepartition = { ...CLE, lots: CLE.lots.slice(0, 2), totalTantiemes: 800 }
      expect(planifierRattachement(entree({ cles: [sansLot3], echeances: [echeance('2027-01-01', 'appel-1')] })).compte?.serie).toBe('00003')
    })

    it('série illisible dans le syndicat', () => {
      expect(() => planifierRattachement(entree({ seriesPrises: 'illisible' }))).toThrow('Série illisible sur un compte copropriétaire du syndicat')
    })

    it('plus de série libre', () => {
      const toutes = new Set(Array.from({ length: 99_999 }, (_, i) => String(i + 1).padStart(5, '0')))
      expect(() => planifierRattachement(entree({ seriesPrises: toutes }))).toThrow('Plus de numéro de série libre')
    })

    it('série illisible ou épuisée : sans effet quand un compte existant est repris', () => {
      expect(planifierRattachement(entree({ identite: personne('1'), seriesPrises: 'illisible' })).compte).toBeNull()
    })
  })
})
