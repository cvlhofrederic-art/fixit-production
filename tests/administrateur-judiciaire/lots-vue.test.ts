import { describe, expect, it } from 'vitest'
import {
  alertesLots,
  indicateursLots,
  lignesCles,
  lignesLots,
  type DonneesLots,
} from '@/components/administrateur-judiciaire/modules/patrimoine/lots/lots-vue'
import { suivreEcheances, type EcheanceAppelSuivie } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import { creerCompteCoproprietaire, creerIdentite, creerPosition, type Position } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import type { CleAvecBase } from '@/lib/administrateur-judiciaire/domain/saisie-cles'
import type { LotLu } from '@/lib/administrateur-judiciaire/domain/saisie-lots'

/**
 * Vue de l'écran « Lots & copropriétaires » en données réelles (lots-vue.ts, fonctions pures) : lignes des lots,
 * indicateurs, alertes des contrôles du syndicat, lignes des clés. Données fictives : lots 1 à 3 à 450/350/200 sur 1 000.
 */

const JOUR = '2026-12-18'
const lot = (id: string, numero: string, numerateur: number, surcharge: Partial<LotLu> = {}): LotLu => ({
  id,
  coproprieteId: 'C1',
  numero,
  tantiemes: { numerateur, denominateur: 1000 },
  ...surcharge,
})
const identite = (n: string) => creerIdentite({ id: `i${n}`, nature: 'physique', civilite: '', nom: `Personne ${n}`, prenom: null, telecoms: [] })
const compte = (n: string) => creerCompteCoproprietaire({ id: `c${n}`, coproprieteId: 'C1', serie: n, libelle: `Personne ${n}` })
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

const CLE: CleAvecBase = {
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
const ecrite = (cleId: string): EcheanceAppelSuivie => ({
  ...suivreEcheances([{ id: `A-${cleId}`, coproprieteId: 'C1', cleId, exigibilite: '2027-01-01', libelle: 'Provisions', montantCentimes: 100_000, nature: 'budget' }])[0],
  statut: 'Appelé',
  traitementId: 'appel-1',
})

const donnees = (surcharge: Partial<DonneesLots> = {}): DonneesLots => ({
  lots: [lot('L1', '1', 450), lot('L2', '2', 350), lot('L3', '3', 200)],
  positions: [position('1', 'L1'), position('2', 'L2'), position('3', 'L3')],
  identites: [identite('1'), identite('2'), identite('3')],
  comptes: [compte('1'), compte('2'), compte('3')],
  cles: [],
  echeances: [],
  fichesAReprendre: 0,
  ...surcharge,
})

describe('lignesLots', () => {
  it('trie par numéro (« 2 » avant « 10 ») et rend nature, usage, quote-part, titulaire et compte', () => {
    const lignes = lignesLots(
      donnees({
        lots: [lot('L10', '10', 200), lot('L2', '2', 350, { type: 'Cave', usageEtatDescriptif: 'habitation' }), lot('L1', '1', 450)],
        positions: [position('1', 'L1'), position('2', 'L2'), position('3', 'L10')],
      }),
      JOUR,
    )
    expect(lignes.map((l) => l.numero)).toEqual(['1', '2', '10'])
    expect(lignes[1]).toMatchObject({ lotId: 'L2', nature: 'Cave', usage: 'Habitation', quotePart: '350/1 000', cle001: null, sansCoproprietaire: false })
    expect(lignes[1].titulaires).toEqual(['Personne 2 — Copropriétaire 1/1 · compte 00002'])
    expect(lignes[1].etats).toEqual([{ kind: 'sage', texte: 'Droits complets' }])
    expect(lignes[0]).toMatchObject({ nature: '', usage: '' })
  })

  it('lot sans copropriétaire en place', () => {
    const [, , l3] = lignesLots(donnees({ positions: [position('1', 'L1'), position('2', 'L2')] }), JOUR)
    expect(l3.sansCoproprietaire).toBe(true)
    expect(l3.titulaires).toEqual([])
    expect(l3.etats).toEqual([{ kind: 'rust', texte: 'Sans copropriétaire' }])
  })

  it('lot dont le copropriétaire est sorti : sans copropriétaire', () => {
    const [l1] = lignesLots(donnees({ positions: [position('1', 'L1', { dateSortie: '2026-06-30', statut: 'Sorti' })] }), JOUR)
    expect(l1.sansCoproprietaire).toBe(true)
  })

  it('lot en indivision : les deux indivisaires ; parts incomplètes : anomalie des droits reprise telle quelle', () => {
    const moitie = { qualite: 'Indivisaire' as const, part: { numerateur: 1, denominateur: 2 } }
    const [complet] = lignesLots(donnees({ positions: [position('1', 'L1', moitie), position('2', 'L1', { ...moitie, compteId: 'c1' })] }), JOUR)
    expect(complet.titulaires).toEqual(['Personne 1 — Indivisaire 1/2 · compte 00001', 'Personne 2 — Indivisaire 1/2 · compte 00001'])
    expect(complet.etats).toEqual([{ kind: 'sage', texte: 'Droits complets' }])
    expect(complet.sansCoproprietaire).toBe(false)
    const [incomplet] = lignesLots(donnees({ positions: [position('1', 'L1', moitie)] }), JOUR)
    expect(incomplet.etats).toEqual([{ kind: 'rust', texte: 'Parts de pleine propriété : 1/2 au lieu de 1' }])
  })

  it('lot démembré incomplet : anomalie des droits', () => {
    const [l1] = lignesLots(donnees({ positions: [position('1', 'L1', { qualite: 'Usufruitier' })] }), JOUR)
    expect(l1.etats[0]).toEqual({ kind: 'rust', texte: 'Démembrement incomplet : nue-propriété et usufruit attendus tous deux' })
    expect(l1.sansCoproprietaire).toBe(false)
  })

  it('clé 001 : tantièmes du lot dans la clé, écart et lot absent de la clé', () => {
    const lots = [lot('L1', '1', 440), lot('L2', '2', 350), lot('L3', '3', 200), lot('L4', '4', 10)]
    const lignes = lignesLots(donnees({ lots, cles: [CLE], positions: [position('1', 'L1'), position('2', 'L2'), position('3', 'L3'), position('3', 'L4')] }), JOUR)
    expect(lignes.map((l) => l.cle001)).toEqual(['450', '350', '200', 'Absent de la clé'])
    expect(lignes[0].etats).toEqual([{ kind: 'amber', texte: 'Écart avec la clé 001' }])
    expect(lignes[1].etats).toEqual([{ kind: 'sage', texte: 'Droits complets' }])
    expect(lignes[3].etats).toEqual([{ kind: 'amber', texte: 'Écart avec la clé 001' }])
  })

  it('lot sans quote-part valide', () => {
    const [l1] = lignesLots(donnees({ lots: [lot('L1', '1', 0)] }), JOUR)
    expect(l1.quotePart).toBe('À saisir')
    expect(l1.etats).toContainEqual({ kind: 'amber', texte: 'Quote-part à saisir' })
  })

  it('numéro en double (après normalisation) : pastille sur chaque ligne concernée, après « Sans copropriétaire »', () => {
    const lots = [lot('L1', '1', 450), lot('L2', 'A2', 350), lot('L3', '3', 100), lot('L4', ' a2 ', 100)]
    const lignes = lignesLots(donnees({ lots }), JOUR)
    const etatsDe = (id: string) => lignes.find((l) => l.lotId === id)?.etats
    expect(etatsDe('L1')).toEqual([{ kind: 'sage', texte: 'Droits complets' }])
    expect(etatsDe('L2')).toEqual([{ kind: 'amber', texte: 'Numéro en double' }])
    expect(etatsDe('L4')).toEqual([
      { kind: 'rust', texte: 'Sans copropriétaire' },
      { kind: 'amber', texte: 'Numéro en double' },
    ])
  })

  it('syndicat sans lot : aucune ligne', () => {
    expect(lignesLots(donnees({ lots: [], positions: [] }), JOUR)).toEqual([])
  })
})

describe('indicateursLots', () => {
  it('lots enregistrés et saisis, total des quotes-parts, lots sans copropriétaire, clés', () => {
    const d = donnees({ positions: [position('1', 'L1')], cles: [CLE, { ...CLE, id: 'K2', code: '002' }], echeances: [ecrite('K1')] })
    expect(indicateursLots(d, 12, JOUR)).toEqual({ lots: 3, lotsSaisisSurLaFiche: 12, quotesParts: '1 000/1 000', quotesPartsEnEcart: false, sansCoproprietaire: 2, cles: 2, clesVerrouillees: 1 })
  })

  it('bases différentes : pas de total ; aucun lot : tiret', () => {
    const lots = [lot('L1', '1', 450), lot('L2', '2', 3500, { tantiemes: { numerateur: 3500, denominateur: 10_000 } })]
    expect(indicateursLots(donnees({ lots }), 2, JOUR).quotesParts).toBe('Bases différentes')
    expect(indicateursLots(donnees({ lots: [], positions: [] }), 0, JOUR)).toMatchObject({ lots: 0, quotesParts: '—', quotesPartsEnEcart: false, sansCoproprietaire: 0 })
  })

  it('quotes-parts en écart : total différent de la base ou bases différentes ; pas pour le seul lot sans quote-part', () => {
    const enEcart = (lots: LotLu[]) => {
      const { quotesParts, quotesPartsEnEcart } = indicateursLots(donnees({ lots }), lots.length, JOUR)
      return [quotesParts, quotesPartsEnEcart]
    }
    const surDixMille = lot('L3', '3', 0, { tantiemes: { numerateur: 2000, denominateur: 10_000 } })
    expect(enEcart([lot('L1', '1', 450), lot('L2', '2', 350)])).toEqual(['800/1\u00A0000', true])
    expect(enEcart([lot('L1', '1', 650), lot('L2', '2', 400)])).toEqual(['1\u00A0050/1\u00A0000', true])
    expect(enEcart([lot('L1', '1', 450), lot('L2', '2', 350), surDixMille])).toEqual(['Bases différentes', true])
    // Un lot sans quote-part : le total des autres fait la base, l'indicateur ne change pas (décision du 22/12/2026).
    expect(enEcart([lot('L1', '1', 600), lot('L2', '2', 400), lot('L3', '3', 0)])).toEqual(['1\u00A0000/1\u00A0000', false])
  })
})

describe('alertesLots', () => {
  const titres = (d: DonneesLots, nbLots = 3) => alertesLots(d, nbLots, JOUR).map((a) => a.titre)

  it('syndicat sain : aucune alerte', () => {
    expect(alertesLots(donnees({ cles: [CLE] }), 3, JOUR)).toEqual([])
  })

  it('syndicat sans lot : aucune alerte (l’état vide le dit)', () => {
    expect(alertesLots(donnees({ lots: [], positions: [] }), 3, JOUR)).toEqual([])
  })

  it('lot sans quote-part', () => {
    expect(titres(donnees({ lots: [lot('L1', '1', 0), lot('L2', '2', 1000)] }), 2)).toContain('Lot sans quote-part des parties communes\u00A0: lot 1.')
  })

  const sur = (base: number, id: string, numero: string): LotLu => lot(id, numero, 0, { tantiemes: { numerateur: 100, denominateur: base } })

  it('bases différentes : les lots de la base la moins représentée sont nommés', () => {
    const lots = [sur(1000, 'L1', '1'), sur(1000, 'L2', '2'), sur(10_000, 'L5', '5'), sur(1000, 'L4', '4')]
    expect(titres(donnees({ lots }), 4)).toContain('Quotes-parts des parties communes sur des bases différentes (1\u00A0000, 10\u00A0000)\u00A0: lot 5 sur 10\u00A0000.')
    const deuxLots = [...lots, sur(1000, 'L6', '6'), sur(10_000, 'L10', '10')]
    expect(titres(donnees({ lots: deuxLots }), 6)).toContain(
      'Quotes-parts des parties communes sur des bases différentes (1\u00A0000, 10\u00A0000)\u00A0: lot 5, lot 10 sur 10\u00A0000.',
    )
  })

  it('bases à égalité : les lots de chacune sont nommés, le logiciel ne dit pas laquelle est fausse', () => {
    expect(titres(donnees({ lots: [sur(1000, 'L1', '1'), sur(10_000, 'L2', '2')] }), 2)).toContain(
      'Quotes-parts des parties communes sur des bases différentes (1\u00A0000, 10\u00A0000)\u00A0: lot 1 sur 1\u00A0000\u00A0; lot 2 sur 10\u00A0000.',
    )
    const lots = [sur(1000, 'L1', '1'), sur(1000, 'L2', '2'), sur(10_000, 'L3', '3'), sur(500, 'L4', '4')]
    expect(titres(donnees({ lots }), 4)).toContain(
      'Quotes-parts des parties communes sur des bases différentes (1\u00A0000, 10\u00A0000, 500)\u00A0: lot 3 sur 10\u00A0000\u00A0; lot 4 sur 500.',
    )
  })

  it('bases différentes : un lot sans quote-part n’est pas compté dans une base', () => {
    const lots = [sur(1000, 'L1', '1'), sur(1000, 'L2', '2'), sur(10_000, 'L3', '3'), sur(10_000, 'L4', '4'), sur(10_000, 'L5', '5'), lot('L6', '6', 0)]
    expect(titres(donnees({ lots }), 6)).toContain(
      'Quotes-parts des parties communes sur des bases différentes (1\u00A0000, 10\u00A0000)\u00A0: lot 1, lot 2 sur 1\u00A0000.',
    )
  })

  it('somme différente de la base', () => {
    expect(titres(donnees({ lots: [lot('L1', '1', 450), lot('L2', '2', 350)] }), 2)).toContain(
      'Les quotes-parts des parties communes totalisent 800/1 000\u00A0: lot manquant ou quote-part à corriger.',
    )
  })

  it('numéros en double : chaque numéro une fois, avec son nombre de lignes', () => {
    const lots = [lot('L1', '1', 300), lot('L2', '2', 300), lot('L3', '2', 200)]
    expect(titres(donnees({ lots }))).toContain('Numéros de lot en double\u00A0: lot 2 (2 lignes).')
    // Écritures différentes d'un même numéro : celle de la première ligne.
    const ecrits = [lot('L1', 'A1', 500), lot('L2', 'a1', 300), lot('L3', '3', 100), lot('L4', '3', 50), lot('L5', ' 3 ', 50)]
    expect(titres(donnees({ lots: ecrits }), 5)).toContain('Numéros de lot en double\u00A0: lot 3 (3 lignes), lot a1 (2 lignes).')
  })

  it('nombre de lots : la phrase de l’alerte du mandataire ad hoc, suivie de la réserve', () => {
    const [alerte] = alertesLots(donnees(), 5, JOUR)
    expect(alerte.titre).toBe('Nombre de lots à vérifier')
    expect(alerte.detail).toBe(
      'Nombre de lots saisi\u00A0: 5\u00A0; liste des lots du syndicat\u00A0: 3. Tous les lots comptent, caves et parkings compris (L. 1965 art. 1, I, et art. 29-1 A, al. 1\u00A0; J67, R32)\u00A0: vérifier le nombre saisi. Ce n’est pas un avis juridique.',
    )
  })

  it('écart avec la clé 001 : valeur différente, lot absent de la clé, lot de la clé absent de la liste', () => {
    const lots = [lot('L1', '1', 440), lot('L2', '2', 350), lot('L4', '4', 210)]
    const d = donnees({ lots, cles: [CLE], positions: [position('1', 'L1'), position('2', 'L2'), position('3', 'L4')] })
    const alerte = alertesLots(d, 3, JOUR).find((a) => a.cle === 'ecart_cle_generale')
    expect(alerte?.titre).toBe('3 écarts entre la quote-part des parties communes et la clé 001')
    expect(alerte?.detail).toBe(
      'Lot 1\u00A0: 440 sur le lot, 450 dans la clé. Lot 4\u00A0: absent de la clé. Un lot de la clé (200 tantièmes) n’est plus dans la liste. La clé 001 n’est pas modifiée\u00A0: les deux valeurs ont chacune leur source.',
    )
  })

  it('clé dont le total diffère de la base déclarée : alerte en haut de l’écran, une par clé, avant les lots sans copropriétaire', () => {
    const speciale: CleAvecBase = { ...CLE, id: 'K2', code: '002', libelle: 'Ascenseur', lots: CLE.lots.slice(0, 2), totalTantiemes: 800, baseDeclaree: 1000 }
    const alertes = alertesLots(donnees({ cles: [speciale, { ...CLE, baseDeclaree: 1000 }], positions: [position('1', 'L1')] }), 3, JOUR)
    expect(alertes.map((a) => a.cle)).toEqual(['base_declaree_002', 'sans_coproprietaire'])
    expect(alertes[0]).toEqual({
      cle: 'base_declaree_002',
      kind: 'warn',
      titre: 'Clé 002\u00A0: ses lots totalisent 800 tantièmes, pour une base déclarée de 1\u00A0000.',
      detail: 'Un appel sur cette clé est refusé tant que l’écart n’est pas levé\u00A0: corriger la clé ou sa base déclarée.',
    })
  })

  it('lot sans copropriétaire : il bloquera l’appel ; fiches à reprendre signalées', () => {
    const d = donnees({ positions: [position('1', 'L1')] })
    const alerte = alertesLots(d, 3, JOUR).find((a) => a.cle === 'sans_coproprietaire')
    expect(alerte?.titre).toBe('2 lots sans copropriétaire en place\u00A0: lot 2, lot 3.')
    expect(alerte?.detail).toBe('Ils bloqueront l’appel des clés qui les contiennent.')
    const avecFiches = alertesLots({ ...d, fichesAReprendre: 2 }, 3, JOUR).find((a) => a.cle === 'sans_coproprietaire')
    expect(avecFiches?.detail).toBe('Ils bloqueront l’appel des clés qui les contiennent. Des fiches restent à reprendre\u00A0: la reprise peut leur donner un copropriétaire.')
    const unSeul = alertesLots(donnees({ positions: [position('1', 'L1'), position('2', 'L2')] }), 3, JOUR).find((a) => a.cle === 'sans_coproprietaire')
    expect(unSeul).toMatchObject({ titre: '1 lot sans copropriétaire en place\u00A0: lot 3.', detail: 'Il bloquera l’appel des clés qui le contiennent.' })
  })
})

describe('lignesCles', () => {
  it('par code : lots, total, base déclarée, verrou, écart avec la base', () => {
    const speciale: CleAvecBase = { ...CLE, id: 'K2', code: '002', libelle: 'Ascenseur', lots: CLE.lots.slice(0, 2), totalTantiemes: 800, baseDeclaree: 1000 }
    const lignes = lignesCles(donnees({ cles: [speciale, CLE], echeances: [ecrite('K1')] }))
    expect(lignes.map((l) => l.code)).toEqual(['001', '002'])
    expect(lignes[0]).toMatchObject({ id: 'K1', libelle: 'Charges communes générales', nombreLots: 3, total: 1000, baseDeclaree: null, verrouillee: true })
    expect(lignes[0].etats).toEqual([{ kind: 'navy', texte: 'Verrouillée par un appel écrit' }])
    expect(lignes[1]).toMatchObject({ nombreLots: 2, total: 800, baseDeclaree: 1000, verrouillee: false })
    expect(lignes[1].etats).toEqual([{ kind: 'amber', texte: 'Écart avec la base déclarée' }])
    expect(lignes[1].lots).toEqual([
      { lotId: 'L1', numero: '1', tantiemes: 450 },
      { lotId: 'L2', numero: '2', tantiemes: 350 },
    ])
  })

  it('clé libre sans écart : aucun état', () => {
    expect(lignesCles(donnees({ cles: [CLE] }))[0].etats).toEqual([])
  })
})
