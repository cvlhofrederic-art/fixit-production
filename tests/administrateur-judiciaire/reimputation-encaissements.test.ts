import { describe, expect, it } from 'vitest'
import { imputerEncaissements, type Encaissement, type PosteDette } from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'
import { lignesEcrites, type ImputationEcrite } from '@/lib/administrateur-judiciaire/domain/postes-comptes'
import {
  mentionReimputation,
  mouvementsReclassement,
  ordreDesEncaissements,
  postesSansSuffixe,
  RefusDeReimputation,
  rejouerSuffixe,
  traitementReclassement,
  verifierRejeuABlanc,
  type EncaissementARejouer,
} from '@/lib/administrateur-judiciaire/domain/reimputation-encaissements'

/**
 * Réimputation dans l'ordre des dates d'un compte (décision du 24/11/2026, question 6, option 3), fonctions pures de
 * domain/reimputation-encaissements.ts : ordre des encaissements d'un compte, garde du rejeu à blanc, vrai rejeu après
 * le paiement en retard, désignation du débiteur (décision du 30/11/2026, question 5 : la part qui ne trouve plus le poste
 * désigné reste « à imputer »), lignes du reclassement interne au compte 450 (aucune ligne de banque), mention de la pièce.
 * Données fictives : compte c1 (série 00001), provisions T4 2026 (270,00 €, exigibles le 01/10/2026), provisions T1 2027
 * (450,01 €) et fonds de travaux T1 2027 (22,50 €), exigibles le 01/01/2027.
 */

const poste = (id: string, typeAppel: PosteDette['typeAppel'], exigibilite: string, montantCentimes: number, planCompte = '45000'): PosteDette => ({
  id: `${id}:L1`,
  compteId: 'c1',
  appelId: id,
  typeAppel,
  libelle: `Appel ${id}`,
  exigibilite,
  montantCentimes,
  regleCentimes: 0,
  contentieux: false,
  planCompte,
})
const POSTES = [poste('T4', 'Budget', '2026-10-01', 27_000), poste('T1', 'Budget', '2027-01-01', 45_001), poste('FT', 'Fonds travaux', '2027-01-01', 2_250)]
const encaisse = (id: string, date: string, montantCentimes: number, surcharge: Partial<Encaissement> = {}): Encaissement => ({ id, compteId: 'c1', date, montantCentimes, ...surcharge })

/** Écrit des encaissements dans l'ordre reçu, comme à la saisie : chacun avec son imputation gardée, et les postes après. */
function ecrire(encaissements: readonly (Encaissement & { imputerSurAVenir?: boolean })[], postes: PosteDette[] = POSTES) {
  let courants = postes
  const ecrits = encaissements.map(({ imputerSurAVenir = false, ...encaissement }): EncaissementARejouer => {
    const { resultats, postes: apres } = imputerEncaissements([encaissement], courants, { imputerSurAVenir })
    courants = apres
    const [resultat] = resultats
    return {
      encaissement,
      courante: {
        lignes: lignesEcrites(resultat.lignes, resultat.postes),
        resteAImputerCentimes: resultat.resteAImputerCentimes,
        designationsIgnorees: resultat.designationsIgnorees,
        designationPartielleRefusee: resultat.designationPartielleRefusee,
        imputerSurAVenir,
      },
    }
  })
  return { ecrits, postes: courants }
}

/** Le paiement en retard inséré avant le suffixe : garde du rejeu à blanc, imputation du paiement à sa date, vrai rejeu. */
function inserer(enRetard: Encaissement, suffixe: EncaissementARejouer[], postes: PosteDette[]) {
  const sans = postesSansSuffixe(suffixe, postes)
  verifierRejeuABlanc(suffixe, sans)
  const { resultats, postes: apresLeRetard } = imputerEncaissements([enRetard], sans)
  return { enRetard: resultats[0], ...rejouerSuffixe(suffixe, apresLeRetard) }
}

const parPoste = (imputation: ImputationEcrite) => imputation.lignes.map((l) => [l.posteId, l.montantCentimes])
const COMPTES_450 = { compteId: 'c1', compteCoproprietaire: 'ACAC.45000.00001.0', compteDuPlan: (plan: string) => `ACAC.${plan}.00001.0` }
const origine = (appelId: string, typeAppel: 'Budget' | 'Fonds travaux') => ({ origine: { type: 'appel', appelId, typeAppel } })
const LIENS = { liens: { compteCoproprietaireId: 'c1' } }

describe('ordre des encaissements d’un compte : date, numéro de la pièce d’origine, rang dans le lot, identifiant', () => {
  it('le numéro de la pièce départage deux lots du même jour, le rang deux encaissements d’un lot ; jamais l’horodatage', () => {
    const ordre = ordreDesEncaissements(new Map([['p3', 3], ['p4', 4]]))
    const e = (id: string, date: string, traitementId: string, rang: number) => ({ id, date, traitementId, rang })
    const tries = [e('a', '2027-01-15', 'p4', 0), e('z', '2027-01-15', 'p3', 1), e('y', '2027-01-15', 'p3', 0), e('m', '2026-12-20', 'p4', 1), e('b', '2027-01-15', 'p-absente', 0)].sort(ordre)
    // Une pièce absente du journal passe après les pièces numérotées de son jour.
    expect(tries.map((x) => x.id)).toEqual(['m', 'y', 'z', 'a', 'b'])
  })
})

describe('rejeu : le paiement en retard prend sa place, les encaissements postérieurs sont réimputés à leur date', () => {
  it('chèque remis le 20/12 inséré avant un virement du 15/01 : le chèque sert le T4, seul échu ; le virement solde le T4 puis sert les postes du 01/01 au prorata', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 27_000)])
    expect(parPoste(ecrits[0].courante)).toEqual([['T4:L1', 27_000]])
    const { enRetard, rejeux, postes: apres } = inserer(encaisse('enc-cheque', '2026-12-20', 20_000), ecrits, postes)
    expect(enRetard.lignes).toEqual([{ posteId: 'T4:L1', montantCentimes: 20_000 }])
    expect(rejeux).toHaveLength(1)
    expect(rejeux[0]).toMatchObject({ encaissementId: 'enc-janvier', change: true, avant: ecrits[0].courante })
    expect(parPoste(rejeux[0].apres)).toEqual([
      ['T4:L1', 7_000],
      ['T1:L1', 19_048],
      ['FT:L1', 952],
    ])
    expect(rejeux[0].apres).toMatchObject({ resteAImputerCentimes: 0, designationsIgnorees: [], designationPartielleRefusee: false, imputerSurAVenir: false })
    expect(apres.map((p) => p.regleCentimes)).toEqual([27_000, 19_048, 952])
  })

  it('imputation inchangée par le paiement en retard : rejeu sans changement, aucune ligne de reclassement', () => {
    // Le virement désigne le T1, paiement partiel accepté : le chèque antérieur sert le T4, le virement garde le T1.
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 10_000, { postesDesignes: ['T1:L1'], designationPartielleAcceptee: true })])
    const { rejeux } = inserer(encaisse('enc-cheque', '2026-12-20', 10_000), ecrits, postes)
    expect(rejeux[0].change).toBe(false)
    expect(parPoste(rejeux[0].apres)).toEqual([['T1:L1', 10_000]])
    expect(mouvementsReclassement({ ...COMPTES_450, avant: rejeux[0].avant, apres: rejeux[0].apres })).toEqual([])
  })

  it('demande d’imputation sur les appels à venir reprise telle quelle au rejeu ; le fonds de travaux non échu n’est jamais servi', () => {
    // Le 22/12/2026, 300,00 € avec la demande du débiteur : T4 soldé, 30,00 € sur le budget à venir.
    const { ecrits, postes } = ecrire([{ ...encaisse('enc-22', '2026-12-22', 30_000), imputerSurAVenir: true }])
    expect(parPoste(ecrits[0].courante)).toEqual([
      ['T4:L1', 27_000],
      ['T1:L1', 3_000],
    ])
    const { rejeux } = inserer(encaisse('enc-cheque', '2026-12-20', 7_000), ecrits, postes)
    expect(parPoste(rejeux[0].apres)).toEqual([
      ['T4:L1', 20_000],
      ['T1:L1', 10_000],
    ])
    expect(rejeux[0].apres.imputerSurAVenir).toBe(true)
  })

  it('plusieurs encaissements postérieurs : rejoués un à un, chacun à sa date, sur les soldes laissés par le précédent', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-a', '2027-01-10', 20_000), encaisse('enc-b', '2027-01-15', 10_000)])
    expect(ecrits.map((e) => parPoste(e.courante))).toEqual([[['T4:L1', 20_000]], [['T4:L1', 7_000], ['T1:L1', 2_857], ['FT:L1', 143]]])
    const { rejeux, postes: apres } = inserer(encaisse('enc-cheque', '2026-12-20', 27_000), ecrits, postes)
    expect(rejeux.map((r) => [r.encaissementId, r.change])).toEqual([
      ['enc-a', true],
      ['enc-b', true],
    ])
    expect(parPoste(rejeux[0].apres)).toEqual([
      ['T1:L1', 19_048],
      ['FT:L1', 952],
    ])
    expect(apres.reduce((s, p) => s + p.regleCentimes, 0)).toBe(57_000)
  })
})

describe('garde du rejeu à blanc : une imputation écrite qui ne se rejoue pas à l’identique refuse la réimputation', () => {
  it('encaissement imputé sur un état que les postes d’aujourd’hui ne redonnent pas : refus qui le nomme et dit pourquoi', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 27_000)])
    // L'imputation gardée dit 100,00 € sur le T1 : le rejeu seul, sur les postes d'aujourd'hui, donne le T4.
    const fausse: EncaissementARejouer = { ...ecrits[0], courante: { ...ecrits[0].courante, lignes: [{ posteId: 'T4:L1', montantCentimes: 17_000, appelId: 'T4', typeAppel: 'Budget', planCompte: '45000' }, { posteId: 'T1:L1', montantCentimes: 10_000, appelId: 'T1', typeAppel: 'Budget', planCompte: '45000' }] } }
    const avec = postes.map((p) => ({ ...p, regleCentimes: { 'T4:L1': 17_000, 'T1:L1': 10_000 }[p.id] ?? 0 }))
    expect(() => verifierRejeuABlanc([fausse], postesSansSuffixe([fausse], avec))).toThrow(
      /Encaissement enc-janvier du 15\/01\/2027 : son imputation écrite ne se rejoue pas à l'identique.*poste « T4:L1 » : 170,00\s€ écrits, 270,00\s€ au rejeu.*Réimputation refusée, rien n'est écrit/,
    )
  })

  it('reliquat ou signalements différents : refus', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 27_000)])
    const sans = postesSansSuffixe(ecrits, postes)
    expect(() => verifierRejeuABlanc([{ ...ecrits[0], courante: { ...ecrits[0].courante, designationPartielleRefusee: true } }], sans)).toThrow(/désignation partielle refusée/)
    expect(() => verifierRejeuABlanc([{ ...ecrits[0], courante: { ...ecrits[0].courante, designationsIgnorees: ['T1:L1'] } }], sans)).toThrow(/désignations ignorées/)
  })

  it('poste désigné disparu (appel annulé) : l’erreur du rejeu est rendue comme un refus expliqué, avec sa cause', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 2_250, { postesDesignes: ['FT:L1'] })])
    const sansLeFonds = postesSansSuffixe(ecrits, postes).filter((p) => p.id !== 'FT:L1')
    expect(() => verifierRejeuABlanc(ecrits, sansLeFonds)).toThrow(/Encaissement enc-janvier du 15\/01\/2027 : son imputation écrite ne se rejoue pas.*Poste désigné inconnu \(id=FT:L1\).*Réimputation refusée/)
  })

  it('les refus de la garde sont des refus attendus (RefusDeReimputation) ; une erreur de programmation pendant le rejeu est relancée telle quelle, jamais rendue comme un refus', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 2_250, { postesDesignes: ['FT:L1'] })])
    const sans = postesSansSuffixe(ecrits, postes)
    expect(() => verifierRejeuABlanc(ecrits, sans.filter((p) => p.id !== 'FT:L1'))).toThrow(RefusDeReimputation)
    expect(() => verifierRejeuABlanc([{ ...ecrits[0], courante: { ...ecrits[0].courante, designationsIgnorees: ['T1:L1'] } }], sans)).toThrow(RefusDeReimputation)
    // Imputation gardée sans ses lignes (donnée corrompue) : la lecture de la somme désignée lève une TypeError.
    const corrompue = { ...ecrits[0], courante: { ...ecrits[0].courante, lignes: undefined } } as unknown as EncaissementARejouer
    expect(() => verifierRejeuABlanc([corrompue], sans)).toThrow(TypeError)
    expect(() => verifierRejeuABlanc([corrompue], sans)).not.toThrow(/ne se rejoue pas à l'identique/)
  })

  it('désignation qui n’avait pas joué et dont l’effet changerait : refus attendu (RefusDeReimputation)', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 10_000, { postesDesignes: ['T4:L1'] })])
    expect(() => inserer(encaisse('enc-cheque', '2026-12-20', 20_000), ecrits, postes)).toThrow(RefusDeReimputation)
  })
})

describe('Décision du 30/11/2026 (question 5) — désignation du débiteur (C. civ. art. 1342-10, al. 1) devenue sans objet : reliquat « à imputer »', () => {
  it('poste désigné entamé par le paiement en retard : la part qui ne le trouve plus reste « à imputer », jamais portée sur une autre dette', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 27_000, { postesDesignes: ['T4:L1'] })])
    const { rejeux } = inserer(encaisse('enc-cheque', '2026-12-20', 10_000), ecrits, postes)
    // Le chèque prend 100,00 € du T4 : le virement n'y trouve plus que 170,00 € ; 100,00 € restent au crédit du compte,
    // alors que les postes du 01/01/2027, échus le 15/01, restent dus.
    expect(rejeux[0]).toMatchObject({ change: true, apres: { resteAImputerCentimes: 10_000, designationsIgnorees: [], designationPartielleRefusee: false, designation: { affecteCentimes: 27_000, sansObjetCentimes: 10_000 } } })
    expect(parPoste(rejeux[0].apres)).toEqual([['T4:L1', 17_000]])
    // Reclassement : débit du 450 avec l'appel désigné, crédit du 45000 sans origine.
    expect(mouvementsReclassement({ ...COMPTES_450, avant: rejeux[0].avant, apres: rejeux[0].apres })).toEqual([
      { compte: 'ACAC.45000.00001.0', sens: 'debit', montantCentimes: 10_000, ...origine('T4', 'Budget'), ...LIENS },
      { compte: 'ACAC.45000.00001.0', sens: 'credit', montantCentimes: 10_000, ...LIENS },
    ])
  })

  it('poste désigné soldé par le paiement en retard : tout le paiement reste « à imputer », la désignation est signalée ignorée', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 27_000, { postesDesignes: ['T4:L1'] })])
    const { rejeux } = inserer(encaisse('enc-cheque', '2026-12-20', 27_000), ecrits, postes)
    expect(rejeux[0].apres).toMatchObject({ lignes: [], resteAImputerCentimes: 27_000, designationsIgnorees: ['T4:L1'], designationPartielleRefusee: false, designation: { affecteCentimes: 27_000, sansObjetCentimes: 27_000 } })
  })

  it('paiement plus grand que le poste désigné : la part désignée garde son poste, le reste suit la règle légale', () => {
    // 500,00 € : 22,50 € sur le fonds de travaux désigné, puis la règle légale : T4 (270,00 €) et T1 (207,50 €).
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 50_000, { postesDesignes: ['FT:L1'] })])
    expect(parPoste(ecrits[0].courante)).toEqual([
      ['FT:L1', 2_250],
      ['T4:L1', 27_000],
      ['T1:L1', 20_750],
    ])
    const { rejeux } = inserer(encaisse('enc-cheque', '2026-12-20', 27_000), ecrits, postes)
    // Le chèque solde le T4 : la part légale passe au T1 (450,01 €), 27,49 € restent « à imputer » ; rien n'est sans objet.
    expect(parPoste(rejeux[0].apres)).toEqual([
      ['FT:L1', 2_250],
      ['T1:L1', 45_001],
    ])
    expect(rejeux[0].apres).toMatchObject({ resteAImputerCentimes: 2_749, designation: { affecteCentimes: 2_250, sansObjetCentimes: 0 } })
  })

  it('l’imputation rejouée se rejoue à l’identique ; un second paiement en retard augmente la part sans objet ; sans le premier, la désignation retrouve son poste', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 27_000, { postesDesignes: ['T4:L1'] })])
    const cheque = encaisse('enc-cheque', '2026-12-20', 10_000)
    const premier = inserer(cheque, ecrits, postes)
    const [chequeEcrit] = ecrire([cheque]).ecrits
    const janvier: EncaissementARejouer = { encaissement: ecrits[0].encaissement, courante: premier.rejeux[0].apres }
    // Garde du rejeu à blanc : l'état rejoué (170,00 € sur le T4, 100,00 € sans objet) se retrouve tel quel.
    expect(() => verifierRejeuABlanc([chequeEcrit, janvier], postesSansSuffixe([chequeEcrit, janvier], premier.postes))).not.toThrow()
    // Un chèque de 50,00 € remis le 10/12 : le chèque du 20/12 garde le T4, le virement n'y trouve plus que 120,00 €.
    const second = inserer(encaisse('enc-decembre', '2026-12-10', 5_000), [chequeEcrit, janvier], premier.postes)
    expect(second.rejeux.map((r) => r.change)).toEqual([false, true])
    expect(second.rejeux[1].apres).toMatchObject({ lignes: [{ posteId: 'T4:L1', montantCentimes: 12_000 }], resteAImputerCentimes: 15_000, designation: { affecteCentimes: 27_000, sansObjetCentimes: 15_000 } })
    // Rejoué sans le chèque du 20/12 (rejet de la banque) : les 270,00 € désignés retrouvent le T4, plus rien n'est sans objet.
    const sansLeCheque = rejouerSuffixe([janvier], postesSansSuffixe([chequeEcrit, janvier], premier.postes))
    expect(sansLeCheque.rejeux[0].apres).toMatchObject({ lignes: [{ posteId: 'T4:L1', montantCentimes: 27_000 }], resteAImputerCentimes: 0, designation: { affecteCentimes: 27_000, sansObjetCentimes: 0 } })
  })

  it('désignation refusée avant et après (paiement partiel non accepté) : pas de refus, la part imputée par la règle légale bouge', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 10_000, { postesDesignes: ['T1:L1'] })])
    expect(ecrits[0].courante).toMatchObject({ lignes: [{ posteId: 'T4:L1', montantCentimes: 10_000 }], designationPartielleRefusee: true })
    const { rejeux } = inserer(encaisse('enc-cheque', '2026-12-20', 27_000), ecrits, postes)
    expect(rejeux[0]).toMatchObject({ change: true, apres: { designationPartielleRefusee: true } })
    expect(parPoste(rejeux[0].apres)).toEqual([
      ['T1:L1', 9_524],
      ['FT:L1', 476],
    ])
  })

  it('cas hors de la décision — désignation qui n’avait pas joué (paiement partiel non accepté) et qui jouerait après le paiement en retard : refus', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 10_000, { postesDesignes: ['T4:L1'] })])
    expect(ecrits[0].courante).toMatchObject({ designationPartielleRefusee: true })
    // Le chèque de 200,00 € ne laisse que 70,00 € sur le T4 : les 100,00 € du virement le solderaient, la désignation jouerait.
    expect(() => inserer(encaisse('enc-cheque', '2026-12-20', 20_000), ecrits, postes)).toThrow(
      /Encaissement enc-janvier du 15\/01\/2027 : le débiteur a désigné le poste « T4:L1 » en payant \(C\. civ\. art\. 1342-10, al\. 1\), sa désignation n'avait pas joué.*désignation partielle refusée : oui avant, non après.*Réimputation refusée, rien n'est écrit : la décision du 30\/11\/2026 \(question 5\) ne couvre que la désignation qui a joué/,
    )
  })
})

describe('Choix fait en codant, à soumettre — poste désigné redevenu PLUS dû qu’à la saisie (rejet d’un encaissement antérieur)', () => {
  it('la somme désignée reste celle de la saisie : le poste désigné reste dû, le reste du paiement suit la règle légale ; le paiement partiel (C. civ. art. 1342-4) n’est pas recontrôlé', () => {
    // T3 (200,00 €, exigible le 01/07/2026) est plus ancien que T4 (100,00 €, exigible le 01/10/2026).
    const postes = [poste('T3', 'Budget', '2026-07-01', 20_000), poste('T4', 'Budget', '2026-10-01', 10_000)]
    // enc-1 : 40,00 € sur le T4 désigné, paiement partiel accepté. enc-2 : 150,00 €, le débiteur désigne le T4 ; il en
    // solde les 60,00 € restants, et les 90,00 € qu'il n'a pas affectés vont au T3, dette la plus ancienne.
    const { ecrits, postes: apres } = ecrire(
      [
        encaisse('enc-1', '2026-11-15', 4_000, { postesDesignes: ['T4:L1'], designationPartielleAcceptee: true }),
        encaisse('enc-2', '2026-12-15', 15_000, { postesDesignes: ['T4:L1'] }),
      ],
      postes,
    )
    const [premier, second] = ecrits
    expect(parPoste(second.courante)).toEqual([
      ['T4:L1', 6_000],
      ['T3:L1', 9_000],
    ])
    expect(second.courante.designationPartielleRefusee).toBe(false)
    // enc-1 est rejeté par la banque : enc-2 se rejoue sans lui, le T4 désigné est de nouveau dû de 100,00 €.
    const sansSuffixe = postesSansSuffixe([second], apres)
    expect(() => verifierRejeuABlanc([second], sansSuffixe)).not.toThrow()
    const { rejeux, postes: rejoues } = rejouerSuffixe([second], postesSansSuffixe([premier], sansSuffixe))
    // La somme désignée reste 60,00 €, celle de la saisie : le T4 garde 40,00 € dus alors que le débiteur l'avait désigné
    // et que son paiement de 150,00 € le couvrait ; les 90,00 € restent sur le T3. L'imputation ne change pas.
    expect(rejeux[0].change).toBe(false)
    expect(parPoste(rejeux[0].apres)).toEqual([
      ['T4:L1', 6_000],
      ['T3:L1', 9_000],
    ])
    expect(rejeux[0].apres).toMatchObject({ resteAImputerCentimes: 0, designationsIgnorees: [], designation: { affecteCentimes: 6_000, sansObjetCentimes: 0 } })
    expect(rejoues.map((p) => [p.id, p.montantCentimes - p.regleCentimes])).toEqual([
      ['T3:L1', 11_000],
      ['T4:L1', 4_000],
    ])
    // Art. 1342-4 : ces 60,00 € ne soldent plus le T4, et le paiement partiel n'avait pas été accepté pour enc-2 ; le rejeu
    // ne le recontrôle pas et ne le signale pas.
    expect(rejeux[0].apres.designationPartielleRefusee).toBe(false)
  })
})

describe('pièce de reclassement : interne au compte 450, sans mouvement de banque', () => {
  it('débit de l’origine perdue, crédits des origines gagnées, équilibré, le compte copropriétaire en lien ; aucune ligne 512', () => {
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 27_000)])
    const { rejeux } = inserer(encaisse('enc-cheque', '2026-12-20', 20_000), ecrits, postes)
    const lignes = mouvementsReclassement({ ...COMPTES_450, avant: rejeux[0].avant, apres: rejeux[0].apres })
    expect(lignes).toEqual([
      { compte: 'ACAC.45000.00001.0', sens: 'debit', montantCentimes: 20_000, ...origine('T4', 'Budget'), ...LIENS },
      { compte: 'ACAC.45000.00001.0', sens: 'credit', montantCentimes: 19_048, ...origine('T1', 'Budget'), ...LIENS },
      { compte: 'ACAC.45000.00001.0', sens: 'credit', montantCentimes: 952, ...origine('FT', 'Fonds travaux'), ...LIENS },
    ])
    expect(lignes.some((l) => l.compte.includes('.512'))).toBe(false)
    const traitement = traitementReclassement(lignes, { id: 'reclassement-1', date: '2027-02-15' })
    expect(traitement).toMatchObject({ id: 'reclassement-1', famille: 'Correction de mouvements', date: '2027-02-15' })
    expect(traitement.annule).toBeUndefined()
    expect(traitement.mouvements).toHaveLength(3)
  })

  it('reliquat : un paiement antérieur ne peut qu’augmenter le reliquat d’un encaissement postérieur : débit avec l’origine, crédit du 45000 sans origine', () => {
    // Virement de 300,00 € le 20/12 : T4 soldé, 30,00 € « à imputer » ; puis un chèque de 100,00 € remis le 10/12.
    const { ecrits, postes } = ecrire([encaisse('enc-virement', '2026-12-20', 30_000)])
    expect(ecrits[0].courante).toMatchObject({ lignes: [{ posteId: 'T4:L1', montantCentimes: 27_000 }], resteAImputerCentimes: 3_000 })
    const { rejeux } = inserer(encaisse('enc-cheque', '2026-12-10', 10_000), ecrits, postes)
    expect(rejeux[0].apres).toMatchObject({ lignes: [{ posteId: 'T4:L1', montantCentimes: 17_000 }], resteAImputerCentimes: 13_000 })
    expect(mouvementsReclassement({ ...COMPTES_450, avant: rejeux[0].avant, apres: rejeux[0].apres })).toEqual([
      { compte: 'ACAC.45000.00001.0', sens: 'debit', montantCentimes: 10_000, ...origine('T4', 'Budget'), ...LIENS },
      { compte: 'ACAC.45000.00001.0', sens: 'credit', montantCentimes: 10_000, ...LIENS },
    ])
  })

  it('sous-comptes du 450 : le débit reste au compte que l’appel perdu a débité, le crédit va au 450-1 de l’appel gagné', () => {
    const avecSousComptes = [POSTES[0], { ...POSTES[1], planCompte: '45010' }, POSTES[2]]
    const { ecrits, postes } = ecrire([encaisse('enc-janvier', '2027-01-15', 27_000)], avecSousComptes)
    const { rejeux } = inserer(encaisse('enc-cheque', '2026-12-20', 20_000), ecrits, postes)
    expect(mouvementsReclassement({ ...COMPTES_450, avant: rejeux[0].avant, apres: rejeux[0].apres }).map((l) => [l.sens, l.compte, l.montantCentimes])).toEqual([
      ['debit', 'ACAC.45000.00001.0', 20_000],
      ['credit', 'ACAC.45010.00001.0', 19_048],
      ['credit', 'ACAC.45000.00001.0', 952],
    ])
  })

  it('deux lots d’un même appel sur le même compte 450 : une seule ligne par compte et par appel d’origine', () => {
    const ligne = (posteId: string, montantCentimes: number, appelId = 'T4') => ({ posteId, montantCentimes, appelId, typeAppel: 'Budget' as const, planCompte: '45000' })
    const base = { resteAImputerCentimes: 0, designationsIgnorees: [], designationPartielleRefusee: false, imputerSurAVenir: false }
    const avant: ImputationEcrite = { ...base, lignes: [ligne('T4:L1', 6_000), ligne('T4:L2', 4_000)] }
    const apres: ImputationEcrite = { ...base, lignes: [ligne('T4:L1', 3_000), ligne('T4:L2', 2_000), ligne('T1:L1', 3_000, 'T1'), ligne('T1:L2', 2_000, 'T1')] }
    expect(mouvementsReclassement({ ...COMPTES_450, avant, apres }).map((l) => [l.sens, l.montantCentimes, l.origine?.type === 'appel' ? l.origine.appelId : null])).toEqual([
      ['debit', 5_000, 'T4'],
      ['credit', 5_000, 'T1'],
    ])
  })

  it('mention de la pièce justificative : fondement, compte, paiement en retard avec sa pièce et son jour de saisie, encaissement réimputé', () => {
    const reimpute = { id: 'enc-janvier', date: '2027-01-15', numeroPiece: 3 }
    const enRetard = { type: 'encaissement-en-retard' as const, ids: ['enc-cheque'], date: '2026-12-20', numeroPiece: 4 }
    expect(mentionReimputation({ serie: '00001', cause: enRetard, saisiLe: '2027-02-15', reimpute })).toBe(
      'Réimputation dans l\'ordre des dates (C. civ. art. 1342-10 ; arrêté du 14/03/2005, art. 9) du compte 00001 : encaissement enc-cheque du 20/12/2026 (pièce n° 4) saisi le 15/02/2027 ; encaissement réimputé enc-janvier du 15/01/2027 (pièce n° 3).',
    )
    expect(mentionReimputation({ serie: '00001', cause: { ...enRetard, ids: ['enc-a', 'enc-b'] }, saisiLe: '2027-02-15', reimpute })).toMatch(
      /encaissements enc-a, enc-b du 20\/12\/2026 \(pièce n° 4\) saisis le 15\/02\/2027 ;/,
    )
    // Pièce d'origine de l'encaissement réimputé absente du journal : la mention le dit, sans numéro.
    expect(mentionReimputation({ serie: '00001', cause: enRetard, saisiLe: '2027-02-15', reimpute: { ...reimpute, numeroPiece: null } })).toMatch(
      /encaissement réimputé enc-janvier du 15\/01\/2027 \(pièce introuvable\)\.$/,
    )
  })

  it('mention, décisions du 30/11/2026 : rejet de la banque, erreur de saisie, désignation sans objet, reclassement défait, mise à jour sans pièce', () => {
    const reimpute = { id: 'enc-janvier', date: '2027-01-15', numeroPiece: 3 }
    const debut = 'Réimputation dans l\'ordre des dates (C. civ. art. 1342-10 ; arrêté du 14/03/2005, art. 9) du compte 00001 : '
    // Questions 9 et 10 : le chèque rejeté, sa pièce d'annulation, le reclassement qu'il avait causé et qui est défait.
    expect(mentionReimputation({ serie: '00001', cause: { type: 'rejet-de-la-banque', ids: ['enc-cheque'], date: '2026-12-20', numeroPiece: 4, numeroAnnulation: 6 }, saisiLe: '2027-02-20', reimpute, defaits: [5] })).toBe(
      `${debut}encaissement enc-cheque du 20/12/2026 (pièce n° 4) rejeté par la banque (pièce d'annulation n° 6), réimputation du 20/02/2027 ; encaissement réimputé enc-janvier du 15/01/2027 (pièce n° 3). Reclassement n° 5, causé par l'encaissement annulé, défait.`,
    )
    // Question 8 : les encaissements de la pièce annulée pour erreur de saisie.
    expect(mentionReimputation({ serie: '00001', cause: { type: 'erreur-de-saisie', ids: ['enc-1', 'enc-2'], date: '2027-01-10', numeroPiece: 3, numeroAnnulation: 5 }, saisiLe: '2027-02-15', reimpute })).toBe(
      `${debut}encaissements enc-1, enc-2 du 10/01/2027 (pièce n° 3) annulés pour erreur de saisie (pièce d'annulation n° 5), réimputation du 15/02/2027 ; encaissement réimputé enc-janvier du 15/01/2027 (pièce n° 3).`,
    )
    // Question 5 : la part d'une désignation devenue sans objet ; question 18 : aucune pièce de reclassement.
    const enRetard = { type: 'encaissement-en-retard' as const, ids: ['enc-cheque'], date: '2026-12-20', numeroPiece: 4 }
    expect(mentionReimputation({ serie: '00001', cause: enRetard, saisiLe: '2027-02-15', reimpute, sansObjetCentimes: 10_000 })).toMatch(
      /\(pièce n° 3\)\. Désignation du débiteur devenue sans objet \(C\. civ\. art\. 1342-10, al\. 1\) : 100,00\s€ laissés « à imputer » au crédit du compte\.$/,
    )
    expect(mentionReimputation({ serie: '00001', cause: enRetard, saisiLe: '2027-02-15', reimpute, sansPiece: true })).toMatch(
      /\(pièce n° 3\)\. Imputation mise à jour sans pièce de reclassement : seule la répartition entre les lots d'un même appel change, aucune ligne n'est à écrire au compte 450\.$/,
    )
    // Questions 10 et 18 : le chèque rejeté n'avait causé qu'une mise à jour sans pièce ; elle est nommée par son jour.
    const rejet = { type: 'rejet-de-la-banque' as const, ids: ['enc-cheque'], date: '2026-12-20', numeroPiece: 4, numeroAnnulation: 6 }
    expect(mentionReimputation({ serie: '00001', cause: rejet, saisiLe: '2027-02-20', reimpute, misesAJourDefaites: ['2027-02-15'], sansPiece: true })).toMatch(
      /\(pièce n° 3\)\. Mise à jour sans pièce du 15\/02\/2027, causée par l'encaissement annulé, défaite\. Imputation mise à jour sans pièce de reclassement : /,
    )
    expect(mentionReimputation({ serie: '00001', cause: rejet, saisiLe: '2027-02-20', reimpute, defaits: [5], misesAJourDefaites: ['2027-02-15', '2027-02-17'] })).toMatch(
      /Reclassement n° 5, causé par l'encaissement annulé, défait\. Mises à jour sans pièce du 15\/02\/2027, du 17\/02\/2027, causées par l'encaissement annulé, défaites\.$/,
    )
  })

  it('gardes de la pièce : une ligne de banque (512) ou un identifiant vide sont refusés', () => {
    const ligne450 = { compte: 'ACAC.45000.00001.0', montantCentimes: 1_000, ...LIENS }
    const debit = { ...ligne450, sens: 'debit' as const, origine: { type: 'appel' as const, appelId: 'T4', typeAppel: 'Budget' as const } }
    expect(() => traitementReclassement([debit, { compte: 'ACAC.51200.00000.0', sens: 'credit', montantCentimes: 1_000 }], { id: 'reclassement-1', date: '2027-02-15' })).toThrow(
      /aucune ligne de banque \(512\) ; le reclassement est interne au compte 450/,
    )
    expect(() => traitementReclassement([debit, { ...ligne450, sens: 'credit' }], { id: '  ', date: '2027-02-15' })).toThrow(/Pièce de reclassement sans identifiant/)
  })
})
