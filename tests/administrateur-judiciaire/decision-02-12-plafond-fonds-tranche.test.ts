import { describe, expect, it } from 'vitest'
import {
  contenuAvisAppel,
  creerReglagePlafondEmploiFonds,
  plafondEmploiFondsRetenu,
  type ContenuAvisAppel,
  type EmploiFondsEcheance,
} from '@/lib/administrateur-judiciaire/domain/avis-appel'
import { avisDAppel, creerCleRepartition } from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import {
  creerOperationTravaux,
  echeancesTravaux,
  emploisFondsTravauxDesTranches,
  saisirPlafondEmploiFondsTranche,
  type SaisieOperationTravaux,
} from '@/lib/administrateur-judiciaire/domain/travaux-operations'
import { enTeteDuModule } from './en-tete-module'
import { cle, comptes, options, positions } from './fixtures-avis-appel-bois'

/**
 * Décision du 02/12/2026, point #928 · 4, réponse A du référent métier : « Réglage du cabinet en euros ; plafond de
 * l'acte saisi sur l'opération de travaux ; total de la tranche contrôlé au même moment. »
 * - le réglage du cabinet est un montant en euros, par tranche ;
 * - le plafond fixé par l'acte (résolution, ordonnance ou décision de l'administrateur provisoire) se saisit sur
 *   l'opération de travaux, tranche par tranche ;
 * - le contrôle de l'avis porte sur le total de la tranche, toutes ses échéances, toutes clés confondues : avec un
 *   réglage de 80,00 €, une tranche répartie sur deux clés (80,00 € chacune) ne passe plus sans alerte.
 * Données fictives : syndicat « Parc Bois Fictif », lots 1 et 2 (400 et 600 millièmes), clé 002 sur le seul lot 2.
 */

/** Espaces insécables (fine ou non) des montants et de la typographie ramenées à l'espace simple. */
const lisible = (texte: string | null | undefined): string => (texte ?? '').replaceAll(/[  ]/g, ' ')
/**
 * Anomalies du plafond : l'opération donne encore la décision qui affecte le fonds en texte (référence de la résolution),
 * signalée sur chaque échéance par emploi_fonds_forme_incomplete (J30), hors du sujet de ces tests.
 */
const duPlafond = (contenu: ContenuAvisAppel) => contenu.anomalies.filter((a) => a.code !== 'emploi_fonds_forme_incomplete')
const codesDe = (contenu: ContenuAvisAppel) => duPlafond(contenu).map((a) => a.code)
const messagesDe = (contenu: ContenuAvisAppel) => duPlafond(contenu).map((a) => lisible(a.message))

const cle2 = creerCleRepartition({ id: 'cle-002', coproprieteId: 'copro-bois', code: '002', libelle: 'Bâtiment B (fictif)', lots: [{ lotId: 'lot-2', tantiemes: 600 }] })

/** Opération sur deux clés : 160,00 € du fonds par clé, deux tranches de 50 % (80,00 € du fonds par clé et par tranche). */
const saisie = (surcharge: Partial<SaisieOperationTravaux> = {}): SaisieOperationTravaux => ({
  numero: '00042',
  coproprieteId: 'copro-bois',
  libelle: 'Ravalement',
  cleId: 'cle-001',
  cles: [
    { cleId: 'cle-001', budgetTtcCentimes: 60_000, financementFondsTravauxCentimes: 16_000 },
    { cleId: 'cle-002', budgetTtcCentimes: 40_000, financementFondsTravauxCentimes: 16_000 },
  ],
  decision: { date: '2026-03-12', resolution: 'Résolution 8' },
  budgetTtcCentimes: 100_000,
  financementFondsTravauxCentimes: 32_000,
  affectationFonds: { objet: 'travaux_hors_ppt' },
  tranches: [
    { date: '2027-01-01', tauxPct: 50 },
    { date: '2027-04-01', tauxPct: 50 },
  ],
  ...surcharge,
})

/** Avis de la première tranche (ses échéances choisies), et son contenu avec les emplois du fonds de ces échéances. */
function contenuPremiereTranche(
  operation = creerOperationTravaux(saisie()),
  surcharge: { ids?: string[]; plafondParTrancheCentimes?: number } = {},
): ContenuAvisAppel {
  const ids = surcharge.ids ?? ['00042-T1-C1', '00042-T1-C2']
  const echeances = echeancesTravaux(operation).filter((e) => ids.includes(e.id))
  const avis = avisDAppel({ echeances, cles: [cle, cle2], positions, comptes })
  const emploisFonds = emploisFondsTravauxDesTranches(operation).filter((e) => ids.includes(e.echeanceId))
  const reglage = surcharge.plafondParTrancheCentimes === undefined ? null : { plafondParTrancheCentimes: surcharge.plafondParTrancheCentimes }
  return contenuAvisAppel(avis, options({ cles: [cle, cle2], emploisFonds, reglagePlafondEmploiFonds: reglage }))
}

const FIN_DEPASSEMENT = "l'avis porte la part entière, avec laquelle le montant appelé a été calculé ; corriger la part du fonds de l'opération ou le plafond."

describe('#928 · 4 A — le total de la tranche, toutes clés confondues, est comparé au plafond', () => {
  it('réglage du cabinet de 80,00 € : une tranche de deux clés à 80,00 € chacune (160,00 €) ne passe plus sans alerte', () => {
    const contenu = contenuPremiereTranche(undefined, { plafondParTrancheCentimes: 8_000 })
    // Une alerte par tranche, et non par échéance ; le dépassement du réglage reste un avertissement.
    expect(duPlafond(contenu).map((a) => [a.code, a.gravite])).toEqual([
      ['plafond_emploi_reglage_cabinet', 'avertissement'],
      ['emploi_superieur_au_plafond', 'avertissement'],
    ])
    expect(messagesDe(contenu)).toEqual([
      "Ravalement — appel n° 1 (50 %) : plafond d'emploi du fonds de travaux pris sur le réglage du cabinet (80,00 €), faute de plafond lu sur la résolution d'affectation : l'y lire et le saisir.",
      `Ravalement — appel n° 1 (50 %) : la part du fonds de travaux retenue pour cette tranche (160,00 €, toutes clés confondues) dépasse le plafond du réglage du cabinet (80,00 €) : ${FIN_DEPASSEMENT}`,
    ])
    // L'information reste la part entière, ventilée sur la clé de chaque échéance.
    expect(contenu.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([3_200, 12_800])
  })

  it('réglage du cabinet au moins égal au total de la tranche : la seule alerte du réglage, une fois pour la tranche', () => {
    expect(codesDe(contenuPremiereTranche(undefined, { plafondParTrancheCentimes: 16_000 }))).toEqual(['plafond_emploi_reglage_cabinet'])
  })

  it('plafond de l’acte saisi sur la tranche de l’opération : retenu d’abord, comparé au total de la tranche, bloquant au-delà', () => {
    const operation = saisirPlafondEmploiFondsTranche(creerOperationTravaux(saisie()), 1, 12_000)
    const contenu = contenuPremiereTranche(operation, { plafondParTrancheCentimes: 50_000 })
    expect(duPlafond(contenu).map((a) => [a.code, a.gravite])).toEqual([['emploi_superieur_au_plafond', 'bloquant']])
    expect(messagesDe(contenu)).toEqual([
      `Ravalement — appel n° 1 (50 %) : la part du fonds de travaux retenue pour cette tranche (160,00 €, toutes clés confondues) dépasse le plafond de la résolution d'affectation (120,00 €) : ${FIN_DEPASSEMENT}`,
    ])
    // Plafond de l'acte égal au total : aucune alerte, le réglage du cabinet est ignoré.
    expect(codesDe(contenuPremiereTranche(saisirPlafondEmploiFondsTranche(creerOperationTravaux(saisie()), 1, 16_000), { plafondParTrancheCentimes: 8_000 }))).toEqual([])
  })

  it('une seule échéance de la tranche dans l’avis : le contrôle porte quand même sur toute la tranche', () => {
    const contenu = contenuPremiereTranche(undefined, { ids: ['00042-T1-C2'], plafondParTrancheCentimes: 8_000 })
    expect(codesDe(contenu)).toEqual(['plafond_emploi_reglage_cabinet', 'emploi_superieur_au_plafond'])
    expect(messagesDe(contenu)[1]).toContain('retenue pour cette tranche (160,00 €, toutes clés confondues) dépasse le plafond du réglage du cabinet (80,00 €)')
  })

  it('opération à une seule clé : la tranche est une échéance, le message est celui d’avant', () => {
    const uneCle = creerOperationTravaux(saisie({ cles: undefined, budgetTtcCentimes: 100_000, financementFondsTravauxCentimes: 16_000 }))
    const emplois = emploisFondsTravauxDesTranches(uneCle)
    expect(emplois[0]).toMatchObject({ echeanceId: '00042-T1', plafondCentimes: 8_000, plafondResolutionCentimes: null, tranche: { id: '00042-T1', echeanceIds: ['00042-T1'], partFondsCentimes: 8_000 } })
    const avis = avisDAppel({ echeances: echeancesTravaux(uneCle).slice(0, 1), cles: [cle], positions, comptes })
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: emplois.slice(0, 1), reglagePlafondEmploiFonds: { plafondParTrancheCentimes: 5_000 } }))
    expect(messagesDe(contenu)[1]).toBe(
      `Ravalement — appel n° 1 (50 %) : la part du fonds de travaux retenue pour cette échéance (80,00 €) dépasse le plafond du réglage du cabinet (50,00 €) : ${FIN_DEPASSEMENT}`,
    )
  })

  it('plafond retenu : comparé au total de la tranche, l’échéance seule faute de tranche (comme avant)', () => {
    const [premier] = emploisFondsTravauxDesTranches(creerOperationTravaux(saisie()))
    expect(plafondEmploiFondsRetenu(premier, { plafondParTrancheCentimes: 8_000 })).toEqual({ plafondCentimes: 8_000, source: 'reglage_cabinet', depassementCentimes: 8_000 })
    const { tranche: _tranche, ...sansTranche } = premier
    expect(plafondEmploiFondsRetenu(sansTranche, { plafondParTrancheCentimes: 8_000 })).toEqual({ plafondCentimes: 8_000, source: 'reglage_cabinet', depassementCentimes: 0 })
  })

  it('refuse une tranche mal décrite : part de la tranche plus petite que celle de l’échéance, échéance absente, deux descriptions', () => {
    const [premier, second] = emploisFondsTravauxDesTranches(creerOperationTravaux(saisie())).slice(0, 2)
    const tranche = premier.tranche as NonNullable<EmploiFondsEcheance['tranche']>
    expect(() => plafondEmploiFondsRetenu({ ...premier, tranche: { ...tranche, partFondsCentimes: 7_999 } })).toThrow(
      /tranche « 00042-T1 » : part du fonds de la tranche invalide \(7999\)/,
    )
    expect(() => plafondEmploiFondsRetenu({ ...premier, tranche: { ...tranche, echeanceIds: ['00042-T1-C2'] } })).toThrow(/n'est pas une échéance de la tranche « 00042-T1 »/)
    const avis = avisDAppel({ echeances: echeancesTravaux(creerOperationTravaux(saisie())).slice(0, 2), cles: [cle, cle2], positions, comptes })
    const desaccord = [premier, { ...second, plafondResolutionCentimes: 12_000 }]
    expect(() => contenuAvisAppel(avis, options({ cles: [cle, cle2], emploisFonds: desaccord }))).toThrow(
      /tranche « 00042-T1 » décrite autrement sur ses échéances « 00042-T1-C1 » et « 00042-T1-C2 »/,
    )
  })
})

describe('#928 · 4 A — réglage du cabinet en euros, par tranche', () => {
  it('un montant en centimes entiers, positif ou nul', () => {
    expect(creerReglagePlafondEmploiFonds(8_000)).toEqual({ plafondParTrancheCentimes: 8_000 })
    expect(creerReglagePlafondEmploiFonds(0)).toEqual({ plafondParTrancheCentimes: 0 })
    for (const invalide of [-1, 10.5, Number.NaN])
      expect(() => creerReglagePlafondEmploiFonds(invalide)).toThrow(/réglage du cabinet invalide.*centimes entiers positifs ou nuls attendus/)
  })
})

describe('#928 · 4 A — plafond de l’acte saisi sur l’opération de travaux, tranche par tranche', () => {
  it('à la création : sur la tranche, repris par l’emploi du fonds de chaque échéance de la tranche', () => {
    const operation = creerOperationTravaux(
      saisie({
        tranches: [
          { date: '2027-01-01', tauxPct: 50, plafondEmploiFondsCentimes: 16_000 },
          { date: '2027-04-01', tauxPct: 50 },
        ],
      }),
    )
    expect(emploisFondsTravauxDesTranches(operation).map((e) => [e.echeanceId, e.plafondCentimes, e.plafondResolutionCentimes, e.tranche])).toEqual([
      ['00042-T1-C1', 8_000, 16_000, { id: '00042-T1', echeanceIds: ['00042-T1-C1', '00042-T1-C2'], partFondsCentimes: 16_000 }],
      ['00042-T1-C2', 8_000, 16_000, { id: '00042-T1', echeanceIds: ['00042-T1-C1', '00042-T1-C2'], partFondsCentimes: 16_000 }],
      ['00042-T2-C1', 8_000, null, { id: '00042-T2', echeanceIds: ['00042-T2-C1', '00042-T2-C2'], partFondsCentimes: 16_000 }],
      ['00042-T2-C2', 8_000, null, { id: '00042-T2', echeanceIds: ['00042-T2-C1', '00042-T2-C2'], partFondsCentimes: 16_000 }],
    ])
  })

  it('une échéance sans part du fonds n’entre pas dans la tranche', () => {
    const operation = creerOperationTravaux(
      saisie({
        cles: [
          { cleId: 'cle-001', budgetTtcCentimes: 60_000, financementFondsTravauxCentimes: 32_000 },
          { cleId: 'cle-002', budgetTtcCentimes: 40_000, financementFondsTravauxCentimes: 0 },
        ],
      }),
    )
    expect(emploisFondsTravauxDesTranches(operation).map((e) => e.tranche)).toEqual([
      { id: '00042-T1', echeanceIds: ['00042-T1-C1'], partFondsCentimes: 16_000 },
      { id: '00042-T2', echeanceIds: ['00042-T2-C1'], partFondsCentimes: 16_000 },
    ])
  })

  it('après la création : saisi, remplacé ou retiré sur une tranche ; l’opération d’origine n’est pas modifiée', () => {
    const operation = creerOperationTravaux(saisie())
    const saisi = saisirPlafondEmploiFondsTranche(operation, 2, 12_000)
    expect(saisi.tranches.map((t) => t.plafondEmploiFondsCentimes ?? null)).toEqual([null, 12_000])
    expect(operation.tranches.map((t) => t.plafondEmploiFondsCentimes ?? null)).toEqual([null, null])
    expect(emploisFondsTravauxDesTranches(saisi).map((e) => e.plafondResolutionCentimes)).toEqual([null, null, 12_000, 12_000])
    expect(saisirPlafondEmploiFondsTranche(saisi, 2, null).tranches.map((t) => t.plafondEmploiFondsCentimes ?? null)).toEqual([null, null])
  })

  it('refuse une tranche inconnue et un plafond qui n’est pas en centimes entiers, positifs ou nuls', () => {
    const operation = creerOperationTravaux(saisie())
    expect(() => saisirPlafondEmploiFondsTranche(operation, 3, 1_000)).toThrow(/Opération 00042 : tranche n° 3 inconnue \(1 à 2\)/)
    expect(() => saisirPlafondEmploiFondsTranche(operation, 0, 1_000)).toThrow(/tranche n° 0 inconnue/)
    for (const invalide of [-1, 10.5])
      expect(() => saisirPlafondEmploiFondsTranche(operation, 1, invalide)).toThrow(/plafond d'emploi du fonds de travaux invalide .*centimes entiers positifs ou nuls attendus/)
    const tranches = [{ date: '2027-01-01', tauxPct: 50, plafondEmploiFondsCentimes: -1 }, { date: '2027-04-01', tauxPct: 50 }]
    expect(() => creerOperationTravaux(saisie({ tranches }))).toThrow(/plafond d'emploi du fonds de travaux invalide \(-1\)/)
  })
})

describe('#928 · 4 A — en-têtes', () => {
  it('avis-appel : le contrôle par tranche et le réglage en euros sont décidés, la limite d’avant n’est plus écrite', () => {
    const { texte, item } = enTeteDuModule('avis-appel')
    const decision = item('- Décision du 30/11/2026 (questions produit, F115)')
    expect(decision).not.toMatch(/total n'est pas comparé au plafond de la tranche/)
    expect(decision).not.toMatch(/forme du réglage \(un montant par échéance\) reste à confirmer/)
    expect(texte).toMatch(/Décision du 02\/12\/2026, #928 · 4 A : « Réglage du cabinet en euros.*total de la tranche, toutes ses échéances, toutes clés confondues/)
  })

  it('travaux-operations : le plafond de l’acte se saisit sur la tranche de l’opération', () => {
    expect(enTeteDuModule('travaux-operations').texte).toMatch(/Décision du 02\/12\/2026, #928 · 4 A.*saisirPlafondEmploiFondsTranche/)
  })
})
