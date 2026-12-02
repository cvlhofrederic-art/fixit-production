import { describe, expect, it } from 'vitest'
import * as moduleDispense from '@/lib/administrateur-judiciaire/domain/dispense-partie-double'
import { FONDEMENT_DISPENSE_PARTIE_DOUBLE, MENTION_DISPENSE_PARTIE_DOUBLE } from '@/lib/administrateur-judiciaire/domain/dispense-partie-double'
import * as moduleEtats from '@/lib/administrateur-judiciaire/domain/etats-comptables'
import { balance, figerEdition, grandLivre, journalDesTraitements, verrouDesEditions } from '@/lib/administrateur-judiciaire/domain/etats-comptables'
import {
  STATUTS_EXERCICE,
  changerStatutExercice,
  cloturerExercice,
  creerExercice,
  estExerciceCloture,
  type Exercice,
  type StatutExercice,
} from '@/lib/administrateur-judiciaire/domain/exercices-budgets'
import { creerTraitement, type Traitement } from '@/lib/administrateur-judiciaire/domain/traitements'
import * as moduleVerrou from '@/lib/administrateur-judiciaire/domain/verrou-saisie'
import {
  ORIGINES_VERROU,
  borneApplicable,
  borneArreteDesComptes,
  bornesDesExercicesClotures,
  type BorneVerrou,
  type VerrouSaisie,
} from '@/lib/administrateur-judiciaire/domain/verrou-saisie'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décisions du 30/11/2026 (page des questions produit, sections C.14 et C.17) : F113 (pas de mode sans partie double),
 * F128 (verrou de saisie posé par une édition définitive, gardé tel quel), F129 (action « Clôturer l'exercice ») et F130
 * (verrou par journal : rien à brancher). Domaine sans écran, données fictives.
 */

const BANQUE = 'TILL.51200.00000.0'
const COPRO = 'TILL.45000.00012.0'
const CHARGE = 'TILL.61500.00000.0'
const FOURNISSEUR = 'TILL.40100.PLOMB.0'

const encaissement = (id: string, date: string, verrou: VerrouSaisie = []): Traitement =>
  creerTraitement(
    {
      id,
      famille: 'Encaissement',
      date,
      mouvements: [
        { compte: BANQUE, sens: 'debit', montantCentimes: 10_000 },
        { compte: COPRO, sens: 'credit', montantCentimes: 10_000 },
      ],
    },
    { verrou },
  )

const facture = (id: string, date: string, verrou: VerrouSaisie = []): Traitement =>
  creerTraitement(
    {
      id,
      famille: 'Saisie de factures',
      date,
      mouvements: [
        { compte: CHARGE, sens: 'debit', montantCentimes: 5_000 },
        { compte: FOURNISSEUR, sens: 'credit', montantCentimes: 5_000 },
      ],
    },
    { verrou },
  )

const exercice = (statut: StatutExercice, surcharge: Partial<Exercice> = {}): Exercice =>
  creerExercice({
    coproprieteId: 'copro-tilleuls',
    nom: '2025',
    ouverture: '2025-01-01',
    cloture: '2025-12-31',
    statut,
    statutIrc: 'Non déclaré',
    agId: null,
    resolutions: { budget: null, complement: null, honoraires: null, travaux: null },
    ...surcharge,
  })

const TRACE = { par: 'comptable-1', le: '2026-02-10', heure: '09:30' }

describe('décision du 30/11/2026 (questions produit, F113) — pas de mode sans partie double', () => {
  it('la mention des petites copropriétés de l’art. 41-8 est fixe : « dispense possible (art. 41-10), non utilisée »', () => {
    expect(MENTION_DISPENSE_PARTIE_DOUBLE).toBe('dispense possible (art. 41-10), non utilisée')
    expect(FONDEMENT_DISPENSE_PARTIE_DOUBLE).toBe('L. 1965 art. 41-8 et 41-10')
    // Rien d'autre : aucun mode simplifié, aucune fonction qui dispenserait de la partie double.
    expect(Object.keys(moduleDispense).sort((a, b) => a.localeCompare(b))).toEqual(['FONDEMENT_DISPENSE_PARTIE_DOUBLE', 'MENTION_DISPENSE_PARTIE_DOUBLE'])
  })

  it('garde : VitFix tient toujours la partie double : une écriture déséquilibrée ou à une seule ligne est refusée', () => {
    const desequilibree = {
      id: 't-1',
      famille: 'Encaissement' as const,
      date: '2026-03-02',
      mouvements: [
        { compte: BANQUE, sens: 'debit' as const, montantCentimes: 10_000 },
        { compte: COPRO, sens: 'credit' as const, montantCentimes: 9_000 },
      ],
    }
    expect(() => creerTraitement(desequilibree)).toThrow()
    expect(() => creerTraitement({ ...desequilibree, mouvements: [desequilibree.mouvements[0]] })).toThrow(/au moins un débit et un crédit/)
  })

  it('en-tête d’encaissements-pieces.ts : la marque « non traitées » est devenue la décision', () => {
    const { texte, item } = enTeteDuModule('encaissements-pieces')
    expect(item('- Décision du 30/11/2026 (questions produit, F113)')).toMatch(
      /pas de mode sans partie double.*tient toujours la partie double.*art\. 41-8.*« dispense possible \(art\. 41-10\), non utilisée ».*dispense-partie-double\.ts/,
    )
    expect(texte).not.toMatch(/petites copropriétés sans partie double \(L\. 1965 art\. 41-10\) : non traitées/)
  })

  it('en-tête de dispense-partie-double.ts : les deux articles relus, leur date de lecture, et ce qui reste à faire', () => {
    const { texte } = enTeteDuModule('dispense-partie-double')
    expect(texte).toMatch(/Lu sur Légifrance le 02\/12\/2026/)
    expect(texte).toMatch(/art\. 41-8 : .*au plus cinq lots à usage de logements, de bureaux ou de commerces.*inférieur à 15 000 €/)
    expect(texte).toMatch(/art\. 41-10 : .*n'est pas tenu à une comptabilité en partie double/)
    expect(texte).toMatch(/Décision du 30\/11\/2026 \(questions produit, F113\)/)
    expect(texte).toMatch(/Aucun écran ne l'affiche aujourd'hui/)
  })
})

describe('décision du 30/11/2026 (questions produit, F128) — verrou posé par une édition définitive, gardé tel quel', () => {
  const journal = (): Traitement[] => [encaissement('t-1', '2026-01-15'), facture('t-2', '2026-02-10'), encaissement('t-3', '2026-04-02')]
  const marques = (traitements: Traitement[]) => traitements.flatMap((t) => t.mouvements.map((m) => m.editionId ?? null))

  it('garde : une édition provisoire (un état calculé sans le figer) ne marque rien et ne verrouille rien', () => {
    const traitements = journal()
    balance(traitements, { au: '2026-03-31' })
    grandLivre(traitements, { du: '2026-01-01', au: '2026-03-31' })
    journalDesTraitements(traitements, { du: '2026-01-01', au: '2026-03-31' })
    expect(marques(traitements)).toEqual([null, null, null, null, null, null])
    expect(verrouDesEditions([])).toEqual([])
    expect(encaissement('t-4', '2026-01-20', verrouDesEditions([])).date).toBe('2026-01-20')
  })

  it('garde : seule l’édition figée par un geste explicite verrouille, et seulement ses comptes et ses familles', () => {
    const { edition, traitements } = figerEdition(
      journal(),
      { id: 'ed-1', etat: 'Grand livre', du: '2026-01-01', au: '2026-03-31', compteDu: 'TILL.45000.00000.0', compteAu: 'TILL.51299.ZZZZZ.Z', familles: ['Encaissement'], editeeLe: '2026-04-05' },
      [],
    )
    expect(edition.nbMouvementsMarques).toBe(2)
    expect(marques(traitements)).toEqual(['ed-1', 'ed-1', null, null, null, null])
    const verrou = verrouDesEditions([edition])
    expect(verrou).toEqual([
      { jusquAu: '2026-03-31', origine: 'edition', reference: 'ed-1', compteDu: 'TILL.45000.00000.0', compteAu: 'TILL.51299.ZZZZZ.Z', familles: ['Encaissement'] },
    ])
    // Dans la période, sur les comptes et la famille de l'édition : refusé ; hors de ses comptes ou de sa famille : admis.
    expect(() => encaissement('t-5', '2026-03-31', verrou)).toThrow(/verrouillée jusqu'au 2026-03-31 inclus par l'édition « ed-1 »/)
    expect(facture('t-6', '2026-03-31', verrou).date).toBe('2026-03-31')
    expect(encaissement('t-7', '2026-04-01', verrou).date).toBe('2026-04-01')
  })

  it('garde : rien ne lève le verrou : aucune fonction ne défige une édition ni ne rouvre une période', () => {
    const noms = [...Object.keys(moduleVerrou), ...Object.keys(moduleEtats)]
    expect(noms.filter((nom) => /d[ée]fig|d[ée]verrou|lever|rouvr|reouvr|annulerEdition|supprimerEdition/i.test(nom))).toEqual([])
    expect(() => figerEdition(journal(), { id: 'ed-1', etat: 'Balance', du: '2026-01-01', au: '2026-03-31', editeeLe: '2026-04-05' }, [{ id: 'ed-1', etat: 'Balance', du: '2026-01-01', au: '2026-03-31', editeeLe: '2026-04-05', nbMouvementsMarques: 0 }])).toThrow(
      /déjà figée/,
    )
  })

  it('en-tête de verrou-saisie.ts : les deux questions sont devenues la décision ; « règle de gestion, sans texte propre »', () => {
    const { texte } = enTeteDuModule('verrou-saisie')
    expect(texte).toMatch(
      /Décision du 30\/11\/2026 \(questions produit, F128\) : le verrou d'édition est gardé tel qu'il est : il ne naît que d'une édition définitive, figée par un geste explicite.*ne vise que les comptes et les familles d'écritures de cette édition ; rien ne le lève\. Règle de gestion, sans texte propre/,
    )
    expect(texte).toMatch(/Décision du 30\/11\/2026 \(questions produit, F128\) : seule une édition définitive fige ; une édition provisoire.*ne verrouille rien/)
    expect(texte).not.toMatch(/Quelle édition Gestéam pose « Inclus dans une édition » : définitive seulement, ou aussi provisoire \?/)
  })

  it('en-tête d’etats-comptables.ts : « quelle édition marque » est devenue la décision ; le sens des deux cases reste non établi', () => {
    const { texte } = enTeteDuModule('etats-comptables')
    expect(texte).toMatch(
      /Décision du 30\/11\/2026 \(questions produit, F128\) : seule une édition définitive, figée par figerEdition, marque les mouvements et verrouille ; une édition provisoire ne marque rien, quoi que fasse Gestéam \(verrou-saisie\.ts\)\. 🔴 Non établi : sens de « Éditable » et de « Ne pas éditer »/,
    )
    expect(texte).not.toMatch(/quelle édition Gestéam marque/)
  })
})

describe('décision du 30/11/2026 (questions produit, F129) — action « Clôturer l’exercice », tracée, possible seulement à « Réparti »', () => {
  it('exercice non réparti : clôture refusée, quel que soit son statut', () => {
    for (const statut of STATUTS_EXERCICE.filter((s) => s !== 'Réparti'))
      expect(() => cloturerExercice(exercice(statut), TRACE), statut).toThrow(
        new RegExp(`Clôture refusée : l'exercice « 2025 » est « ${statut.replace('.', String.raw`\.`)} » ; l'action « Clôturer l'exercice » n'est possible que pour un exercice « Réparti »`),
      )
  })

  it('exercice « Réparti » : la clôture est tracée (qui, quand) ; l’exercice reçu n’est pas modifié', () => {
    const reparti = exercice('Réparti')
    const clos = cloturerExercice(reparti, { par: ' comptable-1 ', le: '2026-02-10', heure: '09:30' })
    expect(clos).toEqual({ ...reparti, clotureTracee: { par: 'comptable-1', le: '2026-02-10', heure: '09:30' } })
    expect(reparti).not.toHaveProperty('clotureTracee')
    expect([estExerciceCloture(reparti), estExerciceCloture(clos)]).toEqual([false, true])
  })

  it('refuse une trace incomplète, une clôture datée avant la fin de l’exercice, et une seconde clôture', () => {
    const reparti = exercice('Réparti')
    expect(() => cloturerExercice(reparti, { ...TRACE, par: ' ' })).toThrow(/Clôture de l'exercice « 2025 » : auteur attendu/)
    expect(() => cloturerExercice(reparti, { ...TRACE, le: '10/02/2026' })).toThrow(/date invalide \(10\/02\/2026\)/)
    expect(() => cloturerExercice(reparti, { ...TRACE, heure: '9h30' })).toThrow(/heure invalide \(9h30\)/)
    expect(() => cloturerExercice(reparti, { ...TRACE, le: '2025-12-30' })).toThrow(/ne se clôture pas avant sa date de clôture \(31\/12\/2025\)/)
    expect(cloturerExercice(reparti, { ...TRACE, le: '2025-12-31' }).clotureTracee?.le).toBe('2025-12-31')
    const clos = cloturerExercice(reparti, TRACE)
    expect(() => cloturerExercice(clos, { ...TRACE, le: '2026-03-01' })).toThrow(/Exercice « 2025 » déjà clôturé le 10\/02\/2026 par comptable-1 : un exercice clos ne se rouvre pas/)
  })

  it('ni le passage à « Réparti », ni l’approbation par l’assemblée ne clôturent : sans la trace, aucune borne', () => {
    const enCours = exercice('Répart. en cours')
    const reparti = changerStatutExercice(enCours, 'Réparti')
    expect(reparti).not.toHaveProperty('clotureTracee')
    expect(() => borneArreteDesComptes(reparti)).toThrow(
      /Exercice « 2025 » non clôturé : la borne de l'arrêté des comptes ne se compose qu'après l'action « Clôturer l'exercice »/,
    )
    // Budget voté par l'assemblée (statut « Voté », assemblée et résolution) : l'approbation ne pose pas la borne.
    const vote = exercice('Voté', { agId: 'ag-2025', resolutions: { budget: 'R5', complement: null, honoraires: null, travaux: null } })
    expect(() => borneArreteDesComptes(vote)).toThrow(/non clôturé/)
    expect(bornesDesExercicesClotures([reparti, vote])).toEqual([])
  })

  it('clôture tracée : saisie refusée jusqu’à la date de clôture de l’exercice, incluse, et admise le lendemain', () => {
    const clos = cloturerExercice(exercice('Réparti'), TRACE)
    const borne = borneArreteDesComptes(clos)
    expect(borne).toEqual({ jusquAu: '2025-12-31', origine: 'arrete', reference: '2025' })
    expect(() => encaissement('t-1', '2025-12-31', [borne])).toThrow(/verrouillée jusqu'au 2025-12-31 inclus par l'arrêté des comptes de l'exercice « 2025 »/)
    expect(() => encaissement('t-2', '2025-06-15', [borne])).toThrow(/arrêté des comptes de l'exercice « 2025 »/)
    expect(encaissement('t-3', '2026-01-01', [borne]).date).toBe('2026-01-01')
  })

  it('bornes des exercices d’un syndicat : une par exercice clôturé, aucune pour les autres', () => {
    const clos2024 = cloturerExercice(exercice('Réparti', { nom: '2024', ouverture: '2024-01-01', cloture: '2024-12-31' }), { ...TRACE, le: '2025-02-01' })
    const reparti2025 = exercice('Réparti')
    const ouvert2026 = exercice('Voté', { nom: '2026', ouverture: '2026-01-01', cloture: '2026-12-31', agId: 'ag-1', resolutions: { budget: 'R5', complement: null, honoraires: null, travaux: null } })
    expect(bornesDesExercicesClotures([clos2024, reparti2025, ouvert2026])).toEqual([{ jusquAu: '2024-12-31', origine: 'arrete', reference: '2024' }])
  })

  it('une trace de clôture ne se pose que par l’action : refusée sur un exercice qui n’est pas « Réparti », ou mal formée', () => {
    expect(() => exercice('Voté', { clotureTracee: TRACE })).toThrow(/trace de clôture sur un exercice « Voté »/)
    expect(() => borneArreteDesComptes({ nom: '2025', cloture: '2025-12-31', statut: 'Voté', clotureTracee: TRACE })).toThrow(/non clôturé/)
    expect(() => borneArreteDesComptes({ nom: '2025', cloture: '2025-12-31', statut: 'Réparti', clotureTracee: { ...TRACE, par: ' ' } })).toThrow(/non clôturé/)
    expect(exercice('Réparti', { clotureTracee: TRACE }).clotureTracee).toEqual(TRACE)
  })

  it('en-tête de verrou-saisie.ts : la question de l’acte qui pose la borne est devenue la décision', () => {
    const { texte } = enTeteDuModule('verrou-saisie')
    expect(texte).toMatch(
      /Décision du 30\/11\/2026 \(questions produit, F129\) : la borne de l'arrêté est posée par une action explicite « Clôturer l'exercice », tracée \(qui, quand\), possible seulement quand l'exercice est « Réparti ».*jusqu'à la date de clôture de l'exercice, incluse.*Ni le passage automatique à « Réparti », ni l'approbation des comptes par l'AG.*administrateur provisoire approuve lui-même les comptes/,
    )
    expect(texte).not.toMatch(/Quel acte pose la borne de l'arrêté/)
    expect(texte).not.toMatch(/borneArreteDesComptes ne se prononce pas/)
    expect(enTeteDuModule('exercices-budgets').texte).toMatch(/Décision du 30\/11\/2026 \(questions produit, F129\).*cloturerExercice/)
  })
})

describe('décision du 30/11/2026 (questions produit, F130) — verrou par journal : rien à brancher aujourd’hui', () => {
  it('garde : aucune origine de verrou « journal » ; une borne de cette origine est refusée', () => {
    expect(ORIGINES_VERROU).toEqual(['edition', 'arrete', 'plan'])
    const borne = { jusquAu: '2026-03-31', origine: 'journal', reference: 'BA' } as unknown as BorneVerrou
    expect(() => borneApplicable([borne], { date: '2026-03-01', famille: 'Encaissement', comptes: [BANQUE] })).toThrow(/origine inconnue « journal »/)
  })

  it('en-tête de verrou-saisie.ts : la marque est devenue la décision ; la spécification T24 reste écrite', () => {
    const { texte } = enTeteDuModule('verrou-saisie')
    expect(texte).toMatch(
      /Décision du 30\/11\/2026 \(questions produit, F130\) : verrou du JOURNAL.*rien à brancher tant que les journaux ne portent pas leur date limite.*origine de verrou « journal », qui refuse les dates antérieures à la date limite \(la date limite elle-même reste permise\), seulement si le contrôle est activé et pour les seules écritures de ce journal ; le refus cite le journal et sa date limite \(spécification T24/,
    )
    expect(texte).toMatch(/T24 \(texte VitFix, pas la cartographie\) : un journal dont controlerDateLimite est vrai refuse toute date comptable antérieure à dateLimiteSaisie/)
  })

  it('les lignes des décisions du 30/11/2026 de verrou-saisie.ts ne renvoient plus la question à une personne', () => {
    const { item } = enTeteDuModule('verrou-saisie')
    for (const debut of ['- Décision du 30/11/2026 (questions produit, F128) : le verrou', '- Décision du 30/11/2026 (questions produit, F129)', '- Décision du 30/11/2026 (questions produit, F128) : seule', '- Décision du 30/11/2026 (questions produit, F130)'])
      expect(item(debut), debut).not.toMatch(/à trancher par|question pour|D-BANQUE\)/)
  })
})
