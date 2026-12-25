import { describe, expect, it } from 'vitest'
import {
  annulerAvantAppel,
  marquerAppeleeSansEcriture,
  mettreEnAttente,
  suivreEcheances,
  type EcheanceAppelSuivie,
} from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import { repartir, type CleRepartition, type EcheanceAppel } from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import {
  MESSAGE_CLE_VERROUILLEE,
  anomaliesClesDeLAppel,
  cleVerrouillee,
  codeSuivant,
  corrigerCle,
  ecartBaseDeclaree,
  ecartsQuotePartEtCleGenerale,
  lotsAbsentsDeLaCleGenerale,
  phraseEcartsApresImport,
  validerNouvelleCle,
  type SaisieCle,
} from '@/lib/administrateur-judiciaire/domain/saisie-cles'
import type { LotLu } from '@/lib/administrateur-judiciaire/domain/saisie-lots'

/**
 * Clés de répartition saisies à l'écran « Lots & copropriétaires » (décision du 18/12/2026) : une clé se corrige
 * librement tant qu'aucun appel écrit ne l'utilise ; ensuite ses lots, leurs tantièmes et leur ordre sont figés (les
 * postes des appels écrits se relisent sur la clé enregistrée). Données fictives.
 */

const lot = (id: string, numero: string, numerateur: number, coproprieteId = 'C1'): LotLu => ({
  id,
  coproprieteId,
  numero,
  tantiemes: { numerateur, denominateur: 1000 },
})
const LOTS = [lot('L1', '1', 450), lot('L2', '2', 350), lot('L3', '3', 200)]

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

const echeance = (surcharge: Partial<EcheanceAppel> = {}): EcheanceAppel => ({
  id: 'A-20270101-001-1',
  coproprieteId: 'C1',
  cleId: 'K1',
  exigibilite: '2027-01-01',
  libelle: 'Provisions T1 2027',
  montantCentimes: 100_000,
  nature: 'budget',
  ...surcharge,
})
const prevue = (surcharge: Partial<EcheanceAppel> = {}): EcheanceAppelSuivie => suivreEcheances([echeance(surcharge)])[0]

const SAISIE: SaisieCle = {
  code: '002',
  libelle: 'Ascenseur',
  baseDeclaree: null,
  lots: [
    { lotId: 'L3', tantiemes: 60 },
    { lotId: 'L1', tantiemes: 40 },
  ],
}
const CTX = { id: 'K2', coproprieteId: 'C1', codesPris: ['001'], lotsDuSyndicat: LOTS }

describe('cleVerrouillee : un appel écrit utilise la clé', () => {
  it('« Prévu » : non', () => {
    expect(cleVerrouillee(CLE, [prevue()])).toBe(false)
  })

  it('« En attente » : non', () => {
    expect(cleVerrouillee(CLE, [mettreEnAttente(prevue(), 'Budget à confirmer')])).toBe(false)
  })

  it('« Annulé » avant tout appel (aucune écriture) : non', () => {
    const annulee = annulerAvantAppel(prevue())
    expect(annulee.statut).toBe('Annulé')
    expect(annulee.traitementId).toBeNull()
    expect(cleVerrouillee(CLE, [annulee])).toBe(false)
  })

  it('« Appelé » à 0 €, sans écriture : non (aucun poste, aucun compte touché)', () => {
    const [appelee] = marquerAppeleeSansEcriture([prevue({ montantCentimes: 0 })], {
      ids: ['A-20270101-001-1'],
      le: '2027-01-01',
      emploisFondsAutorises: new Set(['A-20270101-001-1']),
    })
    expect(appelee.statut).toBe('Appelé')
    expect(appelee.traitementId).toBeNull()
    expect(cleVerrouillee(CLE, [appelee])).toBe(false)
  })

  it('« Appelé » avec son écriture : oui', () => {
    expect(cleVerrouillee(CLE, [{ ...prevue(), statut: 'Appelé', traitementId: 'appel-1' }])).toBe(true)
  })

  it('« Annulé » par l’écriture contraire d’un appel écrit : oui', () => {
    expect(cleVerrouillee(CLE, [{ ...prevue(), statut: 'Annulé', traitementId: 'appel-1', annulationTraitementId: 'annulation-1' }])).toBe(true)
  })

  it('appel écrit sur une autre clé, ou dans un autre syndicat : non', () => {
    const ecrite = { ...prevue(), statut: 'Appelé' as const, traitementId: 'appel-1' }
    expect(cleVerrouillee(CLE, [{ ...ecrite, cleId: 'K9' }])).toBe(false)
    expect(cleVerrouillee(CLE, [{ ...ecrite, coproprieteId: 'C2' }])).toBe(false)
  })
})

describe('validerNouvelleCle', () => {
  it('clé spéciale sur deux lots sur trois, rangée par numéro de lot', () => {
    expect(validerNouvelleCle(SAISIE, CTX)).toEqual({
      id: 'K2',
      coproprieteId: 'C1',
      code: '002',
      libelle: 'Ascenseur',
      baseDeclaree: null,
      lots: [
        { lotId: 'L1', tantiemes: 40 },
        { lotId: 'L3', tantiemes: 60 },
      ],
      totalTantiemes: 100,
    })
  })

  it('garde la base déclarée, sans la comparer', () => {
    expect(validerNouvelleCle({ ...SAISIE, baseDeclaree: 1000 }, CTX).baseDeclaree).toBe(1000)
  })

  it('refuse un code déjà pris', () => {
    expect(() => validerNouvelleCle({ ...SAISIE, code: '001' }, CTX)).toThrow('La clé «\u00A0001\u00A0» existe déjà dans ce syndicat.')
  })

  it.each(['12', '0012', 'A01', ''])('refuse un code mal formé (« %s »)', (code) => {
    expect(() => validerNouvelleCle({ ...SAISIE, code }, CTX)).toThrow('trois chiffres attendus')
  })

  it('refuse un libellé vide', () => {
    expect(() => validerNouvelleCle({ ...SAISIE, libelle: '  ' }, CTX)).toThrow('Libellé de la clé attendu.')
  })

  it('refuse une clé sans lot', () => {
    expect(() => validerNouvelleCle({ ...SAISIE, lots: [] }, CTX)).toThrow('au moins un lot')
  })

  it('refuse le lot d’un autre syndicat', () => {
    const ctx = { ...CTX, lotsDuSyndicat: [...LOTS, lot('L9', '9', 100, 'C2')] }
    expect(() => validerNouvelleCle({ ...SAISIE, lots: [{ lotId: 'L9', tantiemes: 10 }] }, ctx)).toThrow('n’appartient pas à ce syndicat')
    expect(() => validerNouvelleCle({ ...SAISIE, lots: [{ lotId: 'inconnu', tantiemes: 10 }] }, CTX)).toThrow('n’appartient pas à ce syndicat')
  })

  it('refuse un lot cité deux fois', () => {
    const lots = [
      { lotId: 'L1', tantiemes: 40 },
      { lotId: 'L1', tantiemes: 60 },
    ]
    expect(() => validerNouvelleCle({ ...SAISIE, lots }, CTX)).toThrow('le lot 1 est cité deux fois')
  })

  it.each([0, -3, 1.5, Number.NaN])('refuse un tantième invalide (%s)', (tantiemes) => {
    expect(() => validerNouvelleCle({ ...SAISIE, lots: [{ lotId: 'L1', tantiemes }] }, CTX)).toThrow('tantièmes invalides pour le lot 1')
  })

  it.each([0, -1, 2.5])('refuse une base déclarée invalide (%s)', (baseDeclaree) => {
    expect(() => validerNouvelleCle({ ...SAISIE, baseDeclaree }, CTX)).toThrow('Base déclarée invalide')
  })
})

describe('corrigerCle, clé libre', () => {
  const ctx = { verrouillee: false, lotsDuSyndicat: LOTS }
  const saisieDe = (surcharge: Partial<SaisieCle>): SaisieCle => ({ code: '001', libelle: CLE.libelle, baseDeclaree: null, lots: CLE.lots, ...surcharge })

  it('corrige un tantième et recalcule le total', () => {
    const lots = [
      { lotId: 'L1', tantiemes: 440 },
      { lotId: 'L2', tantiemes: 360 },
      { lotId: 'L3', tantiemes: 200 },
    ]
    expect(corrigerCle(CLE, saisieDe({ lots }), ctx)).toMatchObject({ id: 'K1', lots, totalTantiemes: 1000 })
  })

  it('garde l’ordre d’origine des lots, quel que soit l’ordre de la saisie', () => {
    const corrigee = corrigerCle(CLE, saisieDe({ lots: [...CLE.lots].reverse() }), ctx)
    expect(corrigee.lots.map((l) => l.lotId)).toEqual(['L1', 'L2', 'L3'])
  })

  it('range un lot ajouté à la fin, même si son numéro est plus petit', () => {
    const avant: CleRepartition = { ...CLE, lots: CLE.lots.slice(1), totalTantiemes: 550 }
    const corrigee = corrigerCle(avant, saisieDe({ lots: [{ lotId: 'L1', tantiemes: 450 }, ...avant.lots] }), ctx)
    expect(corrigee.lots.map((l) => l.lotId)).toEqual(['L2', 'L3', 'L1'])
    expect(corrigee.totalTantiemes).toBe(1000)
  })

  it('retire un lot', () => {
    const corrigee = corrigerCle(CLE, saisieDe({ lots: CLE.lots.slice(0, 2) }), ctx)
    expect(corrigee.lots.map((l) => l.lotId)).toEqual(['L1', 'L2'])
    expect(corrigee.totalTantiemes).toBe(800)
  })

  it('refuse de changer le code', () => {
    expect(() => corrigerCle(CLE, saisieDe({ code: '003' }), ctx)).toThrow('Le code d’une clé ne se modifie pas')
  })
})

describe('corrigerCle, clé verrouillée', () => {
  const ctx = { verrouillee: true, lotsDuSyndicat: LOTS }
  const saisieDe = (surcharge: Partial<SaisieCle>): SaisieCle => ({ code: '001', libelle: CLE.libelle, baseDeclaree: null, lots: CLE.lots, ...surcharge })

  it('refuse un tantième corrigé', () => {
    const lots = CLE.lots.map((l) => (l.lotId === 'L1' ? { ...l, tantiemes: 451 } : l))
    expect(() => corrigerCle(CLE, saisieDe({ lots }), ctx)).toThrow(MESSAGE_CLE_VERROUILLEE)
  })

  it('refuse un lot ajouté', () => {
    const avant: CleRepartition = { ...CLE, lots: CLE.lots.slice(0, 2), totalTantiemes: 800 }
    expect(() => corrigerCle(avant, saisieDe({ lots: CLE.lots }), ctx)).toThrow(MESSAGE_CLE_VERROUILLEE)
  })

  it('refuse un lot retiré', () => {
    expect(() => corrigerCle(CLE, saisieDe({ lots: CLE.lots.slice(0, 2) }), ctx)).toThrow(MESSAGE_CLE_VERROUILLEE)
  })

  it('refuse un autre ordre des lots', () => {
    expect(() => corrigerCle(CLE, saisieDe({ lots: [...CLE.lots].reverse() }), ctx)).toThrow(MESSAGE_CLE_VERROUILLEE)
  })

  it('accepte le libellé et la base déclarée, sans toucher aux lots', () => {
    const corrigee = corrigerCle(CLE, saisieDe({ libelle: ' Charges générales ', baseDeclaree: 1000 }), ctx)
    expect(corrigee).toEqual({ ...CLE, libelle: 'Charges générales', baseDeclaree: 1000 })
  })

  it('le message du verrou renvoie à une nouvelle clé et finit par la réserve', () => {
    expect(MESSAGE_CLE_VERROUILLEE).toContain('créer une nouvelle clé')
    expect(MESSAGE_CLE_VERROUILLEE.endsWith('Ce n’est pas un avis juridique.')).toBe(true)
  })
})

describe('égalité des restes : l’ordre des lots décide du centime', () => {
  const egale: CleRepartition = {
    ...CLE,
    lots: [
      { lotId: 'L2', tantiemes: 1 },
      { lotId: 'L1', tantiemes: 1 },
      { lotId: 'L3', tantiemes: 1 },
    ],
    totalTantiemes: 3,
  }
  const centimes = (cle: CleRepartition) => Object.fromEntries(repartir(100, cle).map((p) => [p.lotId, p.centimes]))

  it('1,00 € sur trois lots à 1/1/1 : le centime va au premier lot de la clé', () => {
    expect(centimes(egale)).toEqual({ L2: 34, L1: 33, L3: 33 })
  })

  it('après une correction permise, le centime reste au même lot', () => {
    const saisie: SaisieCle = { code: '001', libelle: 'Autre libellé', baseDeclaree: 3, lots: [...egale.lots].sort((a, b) => a.lotId.localeCompare(b.lotId)) }
    expect(centimes(corrigerCle(egale, saisie, { verrouillee: false, lotsDuSyndicat: LOTS }))).toEqual({ L2: 34, L1: 33, L3: 33 })
  })

  it('réordonner une clé verrouillée est refusé', () => {
    const saisie: SaisieCle = { code: '001', libelle: egale.libelle, baseDeclaree: null, lots: [...egale.lots].sort((a, b) => a.lotId.localeCompare(b.lotId)) }
    expect(() => corrigerCle(egale, saisie, { verrouillee: true, lotsDuSyndicat: LOTS })).toThrow(MESSAGE_CLE_VERROUILLEE)
  })
})

describe('ecartBaseDeclaree', () => {
  it('sans base déclarée, ou base égale au total : aucun écart', () => {
    expect(ecartBaseDeclaree(CLE)).toBeNull()
    expect(ecartBaseDeclaree({ ...CLE, baseDeclaree: null })).toBeNull()
    expect(ecartBaseDeclaree({ ...CLE, baseDeclaree: 1000 })).toBeNull()
  })

  it('base différente du total des lots', () => {
    expect(ecartBaseDeclaree({ ...CLE, baseDeclaree: 10_000 })).toEqual({ total: 1000, base: 10_000 })
  })
})

describe('ecartsQuotePartEtCleGenerale', () => {
  it('pas de clé 001 : rien', () => {
    expect(ecartsQuotePartEtCleGenerale(LOTS, null)).toEqual([])
  })

  it('quotes-parts égales aux tantièmes de la clé : rien', () => {
    expect(ecartsQuotePartEtCleGenerale(LOTS, CLE)).toEqual([])
  })

  it('quote-part différente, lot absent de la clé, lot de la clé absent de la liste', () => {
    const lots = [lot('L1', '1', 440), lot('L2', '2', 350), lot('L4', '4', 210)]
    expect(ecartsQuotePartEtCleGenerale(lots, CLE)).toEqual([
      { lotId: 'L1', numero: '1', quotePart: 440, dansLaCle: 450 },
      { lotId: 'L4', numero: '4', quotePart: 210, dansLaCle: null },
      { lotId: 'L3', numero: null, quotePart: null, dansLaCle: 200 },
    ])
  })
})

/**
 * Relecture du 19/12/2026 : une clé saisie à la main peut omettre un lot, ou totaliser moins que sa base déclarée.
 * L'appel répartit le montant entier sur les lots de la clé : la part manquante irait aux autres lots, sur leurs comptes.
 */
describe('clé 001 saisie à la main : lots du syndicat absents', () => {
  it('la part du lot omis irait aux autres lots (ce que le contrôle empêche)', () => {
    const partielle = validerNouvelleCle({ code: '001', libelle: 'Charges communes générales', baseDeclaree: 1000, lots: CLE.lots.slice(0, 2) }, { ...CTX, id: 'K1', codesPris: [] })
    expect(partielle.totalTantiemes).toBe(800)
    expect(repartir(100_000, partielle).map((p) => p.centimes)).toEqual([56_250, 43_750])
  })

  it('lots du syndicat absents de la clé 001, par numéro ; autre clé : aucun', () => {
    const partielle = { ...CLE, lots: [CLE.lots[1]] }
    expect(lotsAbsentsDeLaCleGenerale(partielle, LOTS).map((l) => l.numero)).toEqual(['1', '3'])
    expect(lotsAbsentsDeLaCleGenerale(CLE, LOTS)).toEqual([])
    expect(lotsAbsentsDeLaCleGenerale({ ...partielle, code: '002' }, LOTS)).toEqual([])
  })
})

describe('anomaliesClesDeLAppel : ce qui bloque l’écriture d’un appel', () => {
  const appel = (cles: readonly (CleRepartition & { baseDeclaree?: number | null })[], echeances: EcheanceAppelSuivie[] = [prevue()]) =>
    anomaliesClesDeLAppel({ aAppeler: echeances.filter((e) => e.traitementId === null || e.traitementId === undefined), cles, lots: LOTS, echeances })

  it('clé complète, sans base déclarée ou base égale au total : rien', () => {
    expect(appel([CLE])).toEqual([])
    expect(appel([{ ...CLE, baseDeclaree: 1000 }])).toEqual([])
  })

  it('clé 001 libre sans tous les lots du syndicat : refus, lots nommés', () => {
    const sansLot3 = { ...CLE, lots: CLE.lots.slice(0, 2), totalTantiemes: 800 }
    expect(appel([sansLot3])).toEqual(['Clé 001\u00A0: lot 3 absent de la clé\u00A0; sa part serait appelée aux autres lots. L’ajouter à la clé dans «\u00A0Lots & copropriétaires\u00A0».'])
    const seulLot2 = { ...CLE, lots: [CLE.lots[1]], totalTantiemes: 350 }
    expect(appel([seulLot2])).toEqual(['Clé 001\u00A0: lot 1, lot 3 absents de la clé\u00A0; leur part serait appelée aux autres lots. Les ajouter à la clé dans «\u00A0Lots & copropriétaires\u00A0».'])
  })

  it('total différent de la base déclarée : refus, pour toute clé', () => {
    const speciale = { ...CLE, id: 'K2', code: '002', lots: CLE.lots.slice(0, 2), totalTantiemes: 800, baseDeclaree: 1000 }
    expect(appel([speciale], [prevue({ cleId: 'K2' })])).toEqual([
      'Clé 002\u00A0: ses lots totalisent 800 tantièmes pour une base déclarée de 1\u00A0000\u00A0; l’appel serait réparti sur 800. Corriger la clé ou sa base déclarée dans «\u00A0Lots & copropriétaires\u00A0».',
    ])
  })

  it('les deux écarts sur la clé 001 : deux phrases ; une clé qui n’est pas appelée n’est pas contrôlée', () => {
    const partielle = { ...CLE, lots: CLE.lots.slice(0, 2), totalTantiemes: 800, baseDeclaree: 1000 }
    expect(appel([partielle])).toHaveLength(2)
    expect(appel([partielle, { ...CLE, id: 'K2', code: '002' }], [prevue({ cleId: 'K2' })])).toEqual([])
  })

  it('une clé citée par deux échéances n’est signalée qu’une fois', () => {
    const partielle = { ...CLE, lots: CLE.lots.slice(0, 2), totalTantiemes: 800 }
    expect(appel([partielle], [prevue(), prevue({ id: 'A-20270401-001-1', exigibilite: '2027-04-01' })])).toHaveLength(1)
  })

  it('clé 001 déjà verrouillée par un appel écrit : un lot créé depuis ne bloque pas (la clé ne se corrige plus) ; l’écart de base bloque toujours (la base reste corrigible)', () => {
    const sansLot3 = { ...CLE, lots: CLE.lots.slice(0, 2), totalTantiemes: 800 }
    const ecrite: EcheanceAppelSuivie = { ...prevue({ id: 'A-20261001-001-1', exigibilite: '2026-10-01' }), statut: 'Appelé', traitementId: 'appel-1' }
    expect(appel([sansLot3], [ecrite, prevue()])).toEqual([])
    expect(appel([{ ...sansLot3, baseDeclaree: 1000 }], [ecrite, prevue()])).toHaveLength(1)
  })
})

describe('phraseEcartsApresImport : les trois cas sont nommés à part', () => {
  const FIN = ' À voir dans «\u00A0Lots & copropriétaires\u00A0».'
  const different = { lotId: 'L1', numero: '1', quotePart: 440, dansLaCle: 450 }
  const absentDeLaCle = { lotId: 'L4', numero: '4', quotePart: 10, dansLaCle: null }
  const horsListe = { lotId: 'L3', numero: null, quotePart: null, dansLaCle: 200 }

  it('quote-part différente seule, au singulier et au pluriel', () => {
    expect(phraseEcartsApresImport([different])).toBe(`Clé 001, non modifiée par l’import\u00A0: 1 lot dont la quote-part diffère de la clé.${FIN}`)
    expect(phraseEcartsApresImport([different, { ...different, lotId: 'L2' }])).toBe(`Clé 001, non modifiée par l’import\u00A0: 2 lots dont la quote-part diffère de la clé.${FIN}`)
  })

  it('un lot absent de la clé n’est pas annoncé comme une différence de quote-part', () => {
    expect(phraseEcartsApresImport([different, absentDeLaCle])).toBe(
      `Clé 001, non modifiée par l’import\u00A0: 1 lot dont la quote-part diffère de la clé\u00A0; 1 lot absent de la clé (il n’est pas appelé sur cette clé).${FIN}`,
    )
    expect(phraseEcartsApresImport([absentDeLaCle, { ...absentDeLaCle, lotId: 'L5' }])).toBe(
      `Clé 001, non modifiée par l’import\u00A0: 2 lots absents de la clé (ils ne sont pas appelés sur cette clé).${FIN}`,
    )
  })

  it('lot de la clé absent de la liste des lots', () => {
    expect(phraseEcartsApresImport([horsListe])).toBe(`Clé 001, non modifiée par l’import\u00A0: 1 lot de la clé absent de la liste des lots.${FIN}`)
  })
})

describe('codeSuivant', () => {
  it('propose 001 tant qu’elle n’existe pas', () => {
    expect(codeSuivant([])).toBe('001')
    expect(codeSuivant(['002', '010'])).toBe('001')
  })

  it('sinon le code à la suite du plus grand', () => {
    expect(codeSuivant(['001'])).toBe('002')
    expect(codeSuivant(['001', '010', '003'])).toBe('011')
  })

  it('après 999 : le premier code libre ; aucun : vide', () => {
    expect(codeSuivant(['001', '999'])).toBe('002')
    expect(codeSuivant(Array.from({ length: 999 }, (_, i) => String(i + 1).padStart(3, '0')))).toBe('')
  })
})
