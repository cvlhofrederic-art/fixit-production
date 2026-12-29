import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  MARCHES_A_SUIVRE_RELEVE_A_VERIFIER,
  analyserReleve,
  analyseValablePour,
  type EntreeAnalyseReleve,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { lireReleve } from '@/lib/administrateur-judiciaire/domain/import/lecture-releve'
import type { ReleveCompte } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import { origineDuMouvement, releveImporte, type ReleveImporte } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'

/**
 * Analyse d'un relevé structuré (CFONB 120, camt.053) quand des relevés ont déjà été importés sur le compte (décision du
 * 26/11/2026 du référent métier, PR 799, point 10 B) : un relevé gardé à un import précédent est reconnu, ses mouvements
 * ne sont pas repris, les autres relevés du fichier restent importables, et l'analyse le dit par un message par relevé.
 * Les relevés à garder à l'import (relevesAImporter) accompagnent les lignes retenues. Le CSV, sans identifiant de
 * relevé, garde son dédoublonnage et l'avertissement des mouvements semblables. Fichiers fictifs.
 * Retours de la relecture du 27/11/2026 : un relevé gardé sur une autre fiche de compte de la copropriété est reconnu
 * aussi (deux fiches peuvent porter le même IBAN : le compte en banque est le même, et la trésorerie du syndicat
 * compterait deux fois ses mouvements) ; un relevé de même identifiant mais de contenu différent n'est pas dit « déjà
 * importé » (relevesAVerifier, état « a_verifier ») ; la limite des lignes sans relevé gardé dit si elles sont du compte
 * choisi, non rattachées à un compte, ou les deux.
 * Réponses du référent métier du 28/11/2026 : point #858 · 2 A, un relevé non repris dit sa marche à suivre, et un relevé
 * sans identifiant (CFONB 120) de même compte et de même période qu'un relevé gardé, mais de soldes différents, est
 * traité de même ; point #858 · 6 A, la limite des lignes sans relevé gardé n'est dite que si une de ces lignes est
 * datée dans la période d'un relevé analysé.
 * Retours de la relecture du 28/11/2026 : un relevé de même période ou de même identifiant qu'un relevé placé plus haut
 * dans le même fichier, mais d'un autre contenu, est « à vérifier » comme face à un relevé gardé (et non « déjà dans le
 * fichier ») ; la marche à suivre du motif « période » ne parle plus du CFONB 120 (le relevé analysé peut être un
 * camt.053) et ne fait plus demander un relevé « sur une autre période » (une période qui chevauche la première serait
 * acceptée, et ses mouvements sans référence repris une seconde fois).
 * Réponses du référent métier du 01/12/2026 : q858-07 B, seule la période des relevés nouveaux, ceux qui seront
 * importés, fait dire cette limite ; q858-08 C, les lignes des autres fiches du même IBAN, actives ou clôturées,
 * sont lues comme celles d'une seule fiche (doublons d'un CSV, limite).
 * Décision du 02/12/2026 : q858b-04 B, la limite n'est pas dite quand aucune ligne ne sera écrite.
 */

const dossier = join(__dirname, 'fixtures', 'releves')
const CFONB = readFileSync(join(dossier, 'releve-nominal.cfonb120.txt'), 'latin1').replaceAll('\r\n', '\n')
const CAMT = readFileSync(join(dossier, 'releve-nominal.camt053.xml'), 'utf8')
/** Relevés 1 et 3 du fichier CFONB : ceux du seul compte 12345 00010 00012345678. */
const CFONB_UN_COMPTE = CFONB.split('\n')
  .filter((ligne) => !ligne.includes('00087654321'))
  .join('\n')
const CAMT_UN_RELEVE = CAMT.slice(0, CAMT.lastIndexOf('<Stmt>')) + CAMT.slice(CAMT.lastIndexOf('</Stmt>') + '</Stmt>'.length)
const IBAN_FIXTURE = 'FR7612345000100001234567849'

const entree = (texte: string, surcharge: Partial<EntreeAnalyseReleve> = {}): EntreeAnalyseReleve => ({
  texte,
  compte: { id: 'B1', iban: IBAN_FIXTURE },
  lignesBanque: [],
  personnes: [],
  ...surcharge,
})

/** Relevé gardé d'un relevé lu, importé en entier sur le compte B1 le 20/11/2026. */
const garde = (releve: ReleveCompte, id: string, banqueId = 'B1'): ReleveImporte =>
  releveImporte({ releve, repris: releve.mouvements }, { id, coproprieteId: 'C2', banqueId, dateImport: '2026-11-20' })

/** Lignes de banque écrites par l'import d'un relevé gardé : chacune avec l'origine de son mouvement. */
const lignesDe = (releve: ReleveCompte, releveId: string, compte = '512-B1'): EntreeAnalyseReleve['lignesBanque'] =>
  releve.mouvements.map((mouvement) => {
    const [annee, mois, jour] = mouvement.date.split('-').map(Number)
    return {
      compte,
      date: new Date(annee, mois - 1, jour),
      libelle: mouvement.libelle,
      montant: Math.abs(mouvement.montant),
      sens: mouvement.montant >= 0 ? 'debit' : 'credit',
      releve: origineDuMouvement(releveId, mouvement),
    }
  })

describe('relevé déjà importé sur le compte lors d’un import précédent', () => {
  it('tout le fichier déjà importé : aucun mouvement retenu, un message par relevé, rien à garder', () => {
    const releves = lireReleve(CFONB_UN_COMPTE).releves,
      gardes = releves.map((releve, rang) => garde(releve, `R${rang + 1}`))
    const analyse = analyserReleve(
      entree(CFONB_UN_COMPTE, { relevesImportes: gardes, lignesBanque: releves.flatMap((releve, rang) => lignesDe(releve, `R${rang + 1}`)) }),
    )
    expect(analyse.retenues).toEqual([])
    expect(analyse.doublons).toEqual([])
    expect(analyse.relevesAImporter).toEqual([])
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['importe_avant', 'importe_avant'])
    expect(analyse.relevesDejaImportes).toEqual([
      'Relevé 1 (RIB 12345 00010 00012345678 clé 49, du 30/09/2026 au 05/10/2026) : déjà importé sur ce compte le 20/11/2026, ses 4 mouvements ne sont pas repris.',
      'Relevé 2 (RIB 12345 00010 00012345678 clé 49, du 05/10/2026 au 06/10/2026) : déjà importé sur ce compte le 20/11/2026, son mouvement n’est pas repris.',
    ])
    // Dit une seule fois : ni dans les avertissements, ni comme ressemblance de lignes, ni comme limite.
    expect(analyse.avertissements).toEqual([])
    expect(analyse.limiteEmpreintes).toBeNull()
    // Rien ne bloque le fichier : il n'y a simplement plus rien à importer.
    expect(analyse.blocage).toBeNull()
  })

  it('un relevé déjà importé, un relevé nouveau : seul le nouveau est retenu, et lui seul est à garder', () => {
    const [premier] = lireReleve(CFONB_UN_COMPTE).releves
    const analyse = analyserReleve(entree(CFONB_UN_COMPTE, { relevesImportes: [garde(premier, 'R1')], lignesBanque: lignesDe(premier, 'R1') }))
    expect(analyse.releves.map((releve) => [releve.rang, releve.etat])).toEqual([
      [1, 'importe_avant'],
      [2, 'nouveau'],
    ])
    expect(analyse.retenues.map((ligne) => ligne.montant)).toEqual([-600])
    expect(analyse.relevesDejaImportes).toHaveLength(1)
    expect(analyse.relevesAImporter).toHaveLength(1)
    expect(analyse.relevesAImporter[0].releve.rang).toBe(2)
    expect(analyse.relevesAImporter[0].repris).toEqual(analyse.retenues)
  })

  it('le même relevé relu dans l’autre format (camt.053 après CFONB 120) : reconnu', () => {
    const [premier] = lireReleve(CFONB_UN_COMPTE).releves
    const analyse = analyserReleve(entree(CAMT_UN_RELEVE, { relevesImportes: [garde(premier, 'R1')], lignesBanque: lignesDe(premier, 'R1') }))
    expect(analyse.retenues).toEqual([])
    expect(analyse.relevesDejaImportes).toEqual([
      'Relevé 1 (IBAN FR7612345000100001234567849, du 30/09/2026 au 05/10/2026) : déjà importé sur ce compte le 20/11/2026, ses 4 mouvements ne sont pas repris.',
    ])
  })

  it('même identifiant qu’un relevé gardé, mais contenu différent : non repris, à vérifier, jamais dit « déjà importé »', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    const analyse = analyserReleve(entree(CAMT_UN_RELEVE, { relevesImportes: [{ ...garde(premier, 'R1'), soldeClotureMineur: 1 }] }))
    expect(analyse.retenues).toEqual([])
    expect(analyse.relevesAImporter).toEqual([])
    // Ce n'est pas le même relevé : ni l'état « importé avant », ni un message parmi les relevés déjà importés.
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['a_verifier'])
    expect(analyse.relevesDejaImportes).toEqual([])
    expect(analyse.relevesAVerifier).toEqual([
      'Relevé 1 (IBAN FR7612345000100001234567849, du 30/09/2026 au 05/10/2026) : même identifiant « RELEVE-2026-10-05-A » qu’un relevé importé sur ce compte le 20/11/2026, mais période, soldes ou totaux différents ; relevé non repris, à vérifier.',
    ])
    // Dit une seule fois : pas répété dans les avertissements.
    expect(analyse.avertissements).toEqual([])
    // Réponse du 28/11/2026, point #858 · 2 A : l'écran dit quoi faire.
    expect(analyse.motifsAVerifier).toEqual(['identifiant'])
  })

  it('fichier sans relevé à vérifier : la liste des relevés à vérifier est vide, aucune marche à suivre', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    for (const analyse of [
      analyserReleve(entree(CAMT_UN_RELEVE)),
      analyserReleve(entree(CAMT_UN_RELEVE, { relevesImportes: [garde(premier, 'R1')] })),
      analyserReleve(entree('Date;Libellé;Montant\n05/10/2026;VIR SEPA;350,00')),
    ]) {
      expect(analyse.relevesAVerifier).toEqual([])
      expect(analyse.motifsAVerifier).toEqual([])
    }
  })

  it('marche à suivre de chaque motif (réponse du 28/11/2026, point #858 · 2 A) : nouvel identifiant ; même période : comparer et demander à la banque', () => {
    expect(MARCHES_A_SUIVRE_RELEVE_A_VERIFIER).toEqual({
      identifiant: 'Marche à suivre : demander à la banque un relevé sous un nouvel identifiant.',
      periode: 'Marche à suivre : comparer les deux relevés et demander à la banque lequel est juste ; le relevé non repris ne remplace pas l’autre.',
    })
    // Retours de la relecture du 28/11/2026 : le relevé analysé peut être un camt.053 (relevé gardé d'un CFONB 120), et un
    // relevé « sur une autre période » qui chevaucherait la première serait repris avec ses mouvements sans référence.
    expect(MARCHES_A_SUIVRE_RELEVE_A_VERIFIER.periode).not.toMatch(/CFONB|autre période/)
  })

  it('camt.053 analysé, relevé gardé sans identifiant (lu d’un CFONB 120), même période et autre solde : motif « période »', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    const analyse = analyserReleve(
      entree(CAMT_UN_RELEVE, { relevesImportes: [{ ...garde(premier, 'R1'), identifiant: null, numeroSequence: null, soldeClotureMineur: 1 }] }),
    )
    expect(analyse.format).toBe('camt053')
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['a_verifier'])
    expect(analyse.motifsAVerifier).toEqual(['periode'])
    expect(analyse.aVerifierDansLeFichier).toBe(0)
  })

  it('CFONB 120, même compte et même période qu’un relevé gardé, nouveau solde différent : non repris, à vérifier, jamais dit « déjà importé »', () => {
    const [premier] = lireReleve(CFONB_UN_COMPTE).releves
    const analyse = analyserReleve(entree(CFONB_UN_COMPTE, { relevesImportes: [{ ...garde(premier, 'R1'), soldeClotureMineur: premier.soldeClotureMineur + 100 }] }))
    // Le relevé suivant du fichier (du 05/10 au 06/10/2026) reste importable.
    expect(analyse.releves.map((releve) => [releve.rang, releve.etat])).toEqual([
      [1, 'a_verifier'],
      [2, 'nouveau'],
    ])
    expect(analyse.retenues.map((ligne) => ligne.montant)).toEqual([-600])
    expect(analyse.relevesAImporter.map((aGarder) => aGarder.releve.rang)).toEqual([2])
    expect(analyse.relevesDejaImportes).toEqual([])
    expect(analyse.relevesAVerifier).toEqual([
      'Relevé 1 (RIB 12345 00010 00012345678 clé 49, du 30/09/2026 au 05/10/2026) : même période qu’un relevé importé sur ce compte le 20/11/2026, mais soldes ou totaux différents ; relevé non repris, à vérifier.',
    ])
    expect(analyse.motifsAVerifier).toEqual(['periode'])
    // Dit une seule fois : pas répété dans les avertissements.
    expect(analyse.avertissements).toEqual([])
    expect(analyse.blocage).toBeNull()
  })

  it('CFONB 120, ancien solde différent sur la même période, relevé gardé sur une autre fiche : à vérifier, la fiche est dite', () => {
    const [premier] = lireReleve(CFONB_UN_COMPTE).releves
    const analyse = analyserReleve(
      entree(CFONB_UN_COMPTE, {
        comptes: [{ id: 'B2', libelle: 'Ancien compte · …7849', cloture: true }],
        relevesImportes: [{ ...garde(premier, 'R1', 'B2'), soldeOuvertureMineur: premier.soldeOuvertureMineur + 100 }],
      }),
    )
    expect(analyse.relevesAVerifier).toEqual([
      'Relevé 1 (RIB 12345 00010 00012345678 clé 49, du 30/09/2026 au 05/10/2026) : même période qu’un relevé importé le 20/11/2026 sur un autre compte de la copropriété (« Ancien compte · …7849 », clôturé), mais soldes ou totaux différents ; relevé non repris, à vérifier.',
    ])
  })

  it('CFONB 120, même compte, autre période qu’un relevé gardé : relevé nouveau, repris', () => {
    const [premier] = lireReleve(CFONB_UN_COMPTE).releves
    const analyse = analyserReleve(entree(CFONB_UN_COMPTE, { relevesImportes: [{ ...garde(premier, 'R1'), dateOuverture: '2026-09-29', soldeClotureMineur: 1 }] }))
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['nouveau', 'nouveau'])
    expect(analyse.relevesAVerifier).toEqual([])
    expect(analyse.retenues).toHaveLength(5)
  })

  it('fichier d’un relevé de même identifiant et d’un relevé de même période : les deux motifs, dans l’ordre « identifiant », « période »', () => {
    // Second relevé du fichier camt.053 ramené sur le même compte (« RELEVE-2026-10-05-B », sans mouvement).
    const deuxReleves = CAMT.replace('FR7612345000100008765432121', 'FR7612345000100001234567849'),
      [premier, second] = lireReleve(deuxReleves).releves
    const analyse = analyserReleve(
      entree(deuxReleves, {
        relevesImportes: [
          // Gardé sans identifiant (comme lu d'un CFONB 120), même période, autre solde.
          { ...garde(premier, 'R1'), identifiant: null, numeroSequence: null, soldeClotureMineur: 1 },
          { ...garde(second, 'R2'), soldeClotureMineur: 1 },
        ],
      }),
    )
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['a_verifier', 'a_verifier'])
    expect(analyse.relevesAVerifier.map((message) => message.includes('même période'))).toEqual([true, false])
    expect(analyse.relevesAVerifier.map((message) => message.includes('même identifiant « RELEVE-2026-10-05-B »'))).toEqual([false, true])
    expect(analyse.motifsAVerifier).toEqual(['identifiant', 'periode'])
  })

  it('relevé gardé d’un autre compte en banque (autre IBAN) : il n’est pas un relevé déjà importé', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves,
      ailleurs: ReleveCompte = { ...premier, compte: { ...premier.compte, iban: 'FR7630006000011234567890189' } }
    const analyse = analyserReleve(entree(CAMT_UN_RELEVE, { relevesImportes: [garde(ailleurs, 'R1', 'B2')], lignesBanque: lignesDe(ailleurs, 'R1', '512-B2') }))
    expect(analyse.retenues).toHaveLength(4)
    expect(analyse.relevesDejaImportes).toEqual([])
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['nouveau'])
  })

  it('même relevé deux fois dans le fichier, jamais importé : « déjà dans le fichier », comme avant, dit dans les avertissements', () => {
    const lignes = CFONB_UN_COMPTE.split('\n'),
      releve1 = lignes.slice(0, lignes.findIndex((ligne) => ligne.startsWith('07')) + 1)
    const analyse = analyserReleve(entree([...releve1, ...releve1].join('\n')))
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['nouveau', 'deja_importe'])
    expect(analyse.relevesDejaImportes).toEqual([])
    expect(analyse.relevesAVerifier).toEqual([])
    expect(analyse.aVerifierDansLeFichier).toBe(0)
    expect(analyse.avertissements.some((texte) => texte.includes('déjà importé : 4 mouvements non repris'))).toBe(true)
    expect(analyse.relevesAImporter.map((aGarder) => [aGarder.releve.rang, aGarder.repris.length])).toEqual([[1, 4]])
  })
})

describe('relevé à vérifier face à un relevé placé plus haut dans le même fichier (retour de la relecture du 28/11/2026)', () => {
  const lignes = CFONB_UN_COMPTE.split('\n'),
    releve1 = lignes.slice(0, lignes.findIndex((ligne) => ligne.startsWith('07')) + 1),
    // Même compte et même période que le relevé 1 (du 30/09 au 05/10/2026), sans mouvement : nouveau solde 1 250,00 au lieu de 472,94.
    memePeriodeAutreSolde = [releve1[0], releve1[0].replace(/^01/, '07').replace('300926', '051026')],
    DEUX_FOIS_LA_PERIODE = [...releve1, ...memePeriodeAutreSolde].join('\n'),
    // Second relevé du fichier camt.053 ramené sur le même compte et sous l'identifiant du premier : autre contenu.
    CAMT_MEME_IDENTIFIANT = CAMT.replace('FR7612345000100008765432121', 'FR7612345000100001234567849').replace('RELEVE-2026-10-05-B', 'RELEVE-2026-10-05-A')

  it('CFONB 120, deux relevés de même période et de soldes différents : le second est « à vérifier », avec son message et la marche à suivre', () => {
    const analyse = analyserReleve(entree(DEUX_FOIS_LA_PERIODE))
    // Jamais « déjà dans le fichier » : ce n'est pas le même relevé.
    expect(analyse.releves.map((releve) => [releve.rang, releve.etat])).toEqual([
      [1, 'nouveau'],
      [2, 'a_verifier'],
    ])
    expect(analyse.relevesAVerifier).toEqual([
      'Relevé 2 (RIB 12345 00010 00012345678 clé 49, du 30/09/2026 au 05/10/2026) : même période qu’un relevé placé plus haut dans ce fichier, mais soldes ou totaux différents ; relevé non repris, à vérifier.',
    ])
    expect(analyse.motifsAVerifier).toEqual(['periode'])
    expect(analyse.aVerifierDansLeFichier).toBe(1)
    // Dit une seule fois, et sans « déjà importé » : l'autre relevé n'est pas importé, il est plus haut dans le fichier.
    expect(analyse.avertissements.filter((texte) => texte.includes('même période'))).toEqual([])
    expect(analyse.relevesDejaImportes).toEqual([])
    // Le premier relevé reste importable, lui seul est à garder.
    expect(analyse.retenues).toHaveLength(4)
    expect(analyse.relevesAImporter.map((aGarder) => aGarder.releve.rang)).toEqual([1])
    expect(analyse.blocage).toBeNull()
  })

  it('camt.053, deux relevés de même identifiant et de contenu différent : le second est « à vérifier » de même', () => {
    const analyse = analyserReleve(entree(CAMT_MEME_IDENTIFIANT))
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['nouveau', 'a_verifier'])
    expect(analyse.relevesAVerifier).toHaveLength(1)
    expect(analyse.relevesAVerifier[0]).toMatch(
      /^Relevé 2 \(IBAN FR7612345000100001234567849, du .+\) : même identifiant « RELEVE-2026-10-05-A » qu’un relevé placé plus haut dans ce fichier, mais période, soldes ou totaux différents ; relevé non repris, à vérifier\.$/,
    )
    expect(analyse.motifsAVerifier).toEqual(['identifiant'])
    expect(analyse.aVerifierDansLeFichier).toBe(1)
    expect(analyse.avertissements.filter((texte) => texte.includes('même identifiant'))).toEqual([])
  })

  it('un relevé à vérifier face à un relevé gardé, un autre face à un relevé du fichier : les deux sont dits, un seul vient du fichier', () => {
    const [premier] = lireReleve(CFONB_UN_COMPTE).releves
    // Relevé gardé de la période du 05/10 au 06/10/2026 (relevé 2 du fichier d'origine), avec un autre nouveau solde.
    const [, suivant] = lireReleve(CFONB_UN_COMPTE).releves
    const analyse = analyserReleve(
      entree([...releve1, ...memePeriodeAutreSolde, ...lignes.slice(releve1.length)].join('\n'), {
        relevesImportes: [{ ...garde(suivant, 'R9'), soldeClotureMineur: suivant.soldeClotureMineur + 100 }],
      }),
    )
    expect(premier.rang).toBe(1)
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['nouveau', 'a_verifier', 'a_verifier'])
    expect(analyse.relevesAVerifier.map((message) => message.includes('placé plus haut dans ce fichier'))).toEqual([true, false])
    expect(analyse.relevesAVerifier[1]).toContain('même période qu’un relevé importé sur ce compte le 20/11/2026')
    expect(analyse.motifsAVerifier).toEqual(['periode'])
    expect(analyse.aVerifierDansLeFichier).toBe(1)
  })
})

describe('relevé déjà importé sur une autre fiche de compte de la copropriété (même compte en banque)', () => {
  // Fiches B2 et B3 : même IBAN que B1 (fiche clôturée puis recréée, ou saisie en double).
  const comptes: EntreeAnalyseReleve['comptes'] = [
    { id: 'B1', libelle: 'Compte principal · …7849', cloture: false },
    { id: 'B2', libelle: 'Ancien compte · …7849', cloture: true },
    { id: 'B3', libelle: 'Compte en double · …7849', cloture: false },
  ]

  it('même relevé gardé sur une autre fiche : reconnu, aucun mouvement repris, et la fiche est dite', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    const analyse = analyserReleve(
      entree(CAMT_UN_RELEVE, { comptes, relevesImportes: [garde(premier, 'R1', 'B3')], lignesBanque: lignesDe(premier, 'R1', '512-B3') }),
    )
    expect(analyse.retenues).toEqual([])
    expect(analyse.relevesAImporter).toEqual([])
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['importe_avant'])
    expect(analyse.relevesDejaImportes).toEqual([
      'Relevé 1 (IBAN FR7612345000100001234567849, du 30/09/2026 au 05/10/2026) : déjà importé le 20/11/2026 sur un autre compte de la copropriété (« Compte en double · …7849 »), ses 4 mouvements ne sont pas repris.',
    ])
    expect(analyse.avertissements).toEqual([])
  })

  it('fiche clôturée : dite clôturée ; fiche que l’écran ne connaît pas : « un autre compte de la copropriété », sans nom', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    expect(analyserReleve(entree(CAMT_UN_RELEVE, { comptes, relevesImportes: [garde(premier, 'R1', 'B2')] })).relevesDejaImportes).toEqual([
      'Relevé 1 (IBAN FR7612345000100001234567849, du 30/09/2026 au 05/10/2026) : déjà importé le 20/11/2026 sur un autre compte de la copropriété (« Ancien compte · …7849 », clôturé), ses 4 mouvements ne sont pas repris.',
    ])
    expect(analyserReleve(entree(CAMT_UN_RELEVE, { relevesImportes: [garde(premier, 'R1', 'B9')] })).relevesDejaImportes).toEqual([
      'Relevé 1 (IBAN FR7612345000100001234567849, du 30/09/2026 au 05/10/2026) : déjà importé le 20/11/2026 sur un autre compte de la copropriété, ses 4 mouvements ne sont pas repris.',
    ])
  })

  it('même identifiant, contenu différent, sur une autre fiche : à vérifier, la fiche est dite', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    const analyse = analyserReleve(entree(CAMT_UN_RELEVE, { comptes, relevesImportes: [{ ...garde(premier, 'R1', 'B2'), soldeClotureMineur: 1 }] }))
    expect(analyse.retenues).toEqual([])
    expect(analyse.relevesDejaImportes).toEqual([])
    expect(analyse.relevesAVerifier).toEqual([
      'Relevé 1 (IBAN FR7612345000100001234567849, du 30/09/2026 au 05/10/2026) : même identifiant « RELEVE-2026-10-05-A » qu’un relevé importé le 20/11/2026 sur un autre compte de la copropriété (« Ancien compte · …7849 », clôturé), mais période, soldes ou totaux différents ; relevé non repris, à vérifier.',
    ])
  })

  it('mouvement d’un relevé nouveau déjà écrit sur une autre fiche (même référence de la banque) : écarté, pas compté deux fois', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves,
      ancien: ReleveCompte = {
        ...premier,
        identifiant: 'RELEVE-2026-10-01-A',
        dateCloture: '2026-10-01',
        soldeClotureMineur: premier.soldeOuvertureMineur + premier.mouvements[0].montantMineur,
        totalCreditsMineur: premier.mouvements[0].montantMineur,
        totalDebitsMineur: 0,
        mouvements: [premier.mouvements[0]],
      }
    const analyse = analyserReleve(
      entree(CAMT_UN_RELEVE, { comptes, relevesImportes: [garde(ancien, 'R0', 'B2')], lignesBanque: lignesDe(ancien, 'R0', '512-B2') }),
    )
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['nouveau'])
    expect(analyse.doublons.map((ligne) => ligne.montant)).toEqual([350])
    expect(analyse.retenues.map((ligne) => ligne.montant)).toEqual([-1234.56, 120, -12.5])
    expect(analyse.relevesAImporter[0].repris).toEqual(analyse.retenues)
  })
})

describe('mouvement déjà importé d’un autre relevé, reconnu par la référence de la banque gardée sur la ligne', () => {
  it('relevé nouveau dont un mouvement est déjà sur le compte : mouvement écarté, relevé gardé avec ses seuls mouvements repris', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves,
      // Autre relevé (identifiant, période et soldes différents) : il ne porte que le premier mouvement du fichier.
      ancien: ReleveCompte = {
        ...premier,
        identifiant: 'RELEVE-2026-10-01-A',
        dateCloture: '2026-10-01',
        soldeClotureMineur: premier.soldeOuvertureMineur + premier.mouvements[0].montantMineur,
        totalCreditsMineur: premier.mouvements[0].montantMineur,
        totalDebitsMineur: 0,
        mouvements: [premier.mouvements[0]],
      }
    const analyse = analyserReleve(entree(CAMT_UN_RELEVE, { relevesImportes: [garde(ancien, 'R0')], lignesBanque: lignesDe(ancien, 'R0') }))
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['nouveau'])
    expect(analyse.doublons.map((ligne) => ligne.montant)).toEqual([350])
    expect(analyse.retenues.map((ligne) => ligne.montant)).toEqual([-1234.56, 120, -12.5])
    expect(analyse.relevesAImporter).toHaveLength(1)
    expect(analyse.relevesAImporter[0].repris).toEqual(analyse.retenues)
    expect(analyse.avertissements.some((texte) => texte.includes('relevé repris en partie, à vérifier'))).toBe(true)
  })
})

describe('lignes sans relevé gardé : importées d’un CSV ou avant que les relevés soient gardés', () => {
  // Ligne du 02/10/2026 : dans la période du relevé analysé (du 30/09/2026 au 05/10/2026).
  const ancienne = { compte: '512-B1', date: new Date(2026, 9, 2), libelle: 'VIR ANCIEN', montant: 10, sens: 'debit' } as const
  const datee = (annee: number, mois: number, jour: number) => ({ ...ancienne, date: new Date(annee, mois - 1, jour) })

  it('compte qui porte de telles lignes : la limite est dite (un relevé qui les contient n’est pas reconnu)', () => {
    expect(analyserReleve(entree(CAMT_UN_RELEVE, { lignesBanque: [ancienne] })).limiteEmpreintes).toBe('compte')
    // Ligne d'un autre compte bancaire : sans effet sur ce compte.
    expect(analyserReleve(entree(CAMT_UN_RELEVE, { lignesBanque: [{ ...ancienne, compte: '512-B2' }] })).limiteEmpreintes).toBeNull()
  })

  it('lignes non rattachées à un compte (« 512 » seul) : la limite le dit, sans les attribuer au compte choisi', () => {
    const nonRattachee = { ...ancienne, compte: '512' }
    // Compte neuf, sans aucune ligne : seules d'anciennes lignes non rattachées de la copropriété existent.
    expect(analyserReleve(entree(CAMT_UN_RELEVE, { lignesBanque: [nonRattachee] })).limiteEmpreintes).toBe('non_rattachees')
    expect(analyserReleve(entree(CAMT_UN_RELEVE, { lignesBanque: [ancienne, nonRattachee] })).limiteEmpreintes).toBe('compte_et_non_rattachees')
  })

  describe('réponse du référent métier du 28/11/2026, point #858 · 6 A : seulement si la période du relevé analysé recouvre la date de ces lignes', () => {
    const limite = (texte: string, lignesBanque: EntreeAnalyseReleve['lignesBanque']) => analyserReleve(entree(texte, { lignesBanque })).limiteEmpreintes

    it('lignes datées hors de la période du relevé (avant ou après) : la limite n’est pas dite', () => {
      expect(limite(CAMT_UN_RELEVE, [datee(2026, 9, 15)])).toBeNull()
      expect(limite(CAMT_UN_RELEVE, [datee(2026, 9, 29), datee(2026, 10, 6), datee(2026, 5, 10)])).toBeNull()
    })

    it('bornes comprises : ligne datée du premier ou du dernier jour de la période', () => {
      expect(limite(CAMT_UN_RELEVE, [datee(2026, 9, 30)])).toBe('compte')
      expect(limite(CAMT_UN_RELEVE, [datee(2026, 10, 5)])).toBe('compte')
    })

    it('une seule ligne dans la période suffit, parmi des lignes hors période', () => {
      expect(limite(CAMT_UN_RELEVE, [datee(2026, 5, 10), datee(2026, 10, 1), datee(2026, 11, 2)])).toBe('compte')
    })

    it('la variante dite ne compte que les lignes de la période : du compte, non rattachées, ou les deux', () => {
      const horsPeriode = datee(2026, 5, 10),
        nonRattachee = { ...ancienne, compte: '512' }
      expect(limite(CAMT_UN_RELEVE, [horsPeriode, nonRattachee])).toBe('non_rattachees')
      expect(limite(CAMT_UN_RELEVE, [ancienne, { ...horsPeriode, compte: '512' }])).toBe('compte')
      expect(limite(CAMT_UN_RELEVE, [horsPeriode, { ...horsPeriode, compte: '512' }])).toBeNull()
    })

    it('fichier de plusieurs relevés : la période de chacun compte', () => {
      // Relevés du 30/09 au 05/10/2026 et du 05/10 au 06/10/2026.
      expect(limite(CFONB_UN_COMPTE, [datee(2026, 10, 6)])).toBe('compte')
      expect(limite(CFONB_UN_COMPTE, [datee(2026, 10, 7)])).toBeNull()
    })

    it('ligne venue d’un relevé gardé, dans la période : elle a son relevé, la limite n’est pas dite pour elle', () => {
      const [premier] = lireReleve(CAMT_UN_RELEVE).releves,
        ancien: ReleveCompte = { ...premier, identifiant: 'RELEVE-2026-10-01-A', dateCloture: '2026-10-01', mouvements: [premier.mouvements[0]] }
      const analyse = analyserReleve(entree(CAMT_UN_RELEVE, { relevesImportes: [garde(ancien, 'R0')], lignesBanque: lignesDe(ancien, 'R0') }))
      expect(analyse.limiteEmpreintes).toBeNull()
    })
  })

  it('l’avertissement des mouvements semblables reste, pour un relevé structuré comme avant', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    const analyse = analyserReleve(
      entree(CAMT_UN_RELEVE, { lignesBanque: [{ compte: '512-B1', date: new Date(2026, 9, 1), libelle: premier.mouvements[0].libelle, montant: 350, sens: 'debit' }] }),
    )
    expect(analyse.retenues).toHaveLength(4)
    expect(analyse.avertissements).toContain(
      '1 mouvement de même date, même montant et même libellé qu’une ligne déjà enregistrée sur ce compte : relevé peut-être déjà importé, à vérifier.',
    )
    expect(analyse.limiteEmpreintes).toBe('compte')
  })

  it('CSV : aucun relevé à garder, dédoublonnage par date, montant et libellé inchangé, aucune limite dite', () => {
    const csv = 'Date;Libellé;Montant\n02/10/2026;VIR ANCIEN;10,00\n05/10/2026;VIR SEPA;350,00'
    const analyse = analyserReleve(entree(csv, { lignesBanque: [ancienne], relevesImportes: [garde(lireReleve(CAMT_UN_RELEVE).releves[0], 'R1')] }))
    expect(analyse.format).toBe('csv')
    expect(analyse.doublons.map((ligne) => ligne.libelle)).toEqual(['VIR ANCIEN'])
    expect(analyse.retenues.map((ligne) => ligne.libelle)).toEqual(['VIR SEPA'])
    expect(analyse.relevesAImporter).toEqual([])
    expect(analyse.relevesDejaImportes).toEqual([])
    expect(analyse.limiteEmpreintes).toBeNull()
  })

  it('sans compte choisi : analyse possible, rien n’est comparé aux relevés gardés', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    const analyse = analyserReleve(entree(CAMT_UN_RELEVE, { compte: null, relevesImportes: [garde(premier, 'R1')] }))
    expect(analyse.retenues).toHaveLength(4)
    expect(analyse.relevesDejaImportes).toEqual([])
    expect(analyse.limiteEmpreintes).toBeNull()
  })
})

describe('réponse du référent métier du 01/12/2026, q858-07 B : seule la période des relevés qui seront importés (relevés nouveaux) compte', () => {
  // Ligne du 02/10/2026, sans relevé gardé : dans la période du premier relevé des deux fichiers (du 30/09/2026 au 05/10/2026).
  const ancienne = { compte: '512-B1', date: new Date(2026, 9, 2), libelle: 'VIR ANCIEN', montant: 10, sens: 'debit' } as const

  it('relevé déjà importé, seul dans le fichier : la limite n’est pas dite, même pour une ligne datée dans sa période', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    const analyse = analyserReleve(entree(CAMT_UN_RELEVE, { relevesImportes: [garde(premier, 'R1')], lignesBanque: [...lignesDe(premier, 'R1'), ancienne] }))
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['importe_avant'])
    expect(analyse.limiteEmpreintes).toBeNull()
  })

  it('un relevé déjà importé, un relevé nouveau : seule la période du relevé nouveau compte', () => {
    // Relevé 1 du 30/09 au 05/10/2026, déjà importé ; relevé 2 du 05/10 au 06/10/2026, nouveau.
    const [premier] = lireReleve(CFONB_UN_COMPTE).releves,
      limite = (jour: number) =>
        analyserReleve(
          entree(CFONB_UN_COMPTE, {
            relevesImportes: [garde(premier, 'R1')],
            lignesBanque: [...lignesDe(premier, 'R1'), { ...ancienne, date: new Date(2026, 9, jour) }],
          }),
        ).limiteEmpreintes
    expect(limite(2)).toBeNull()
    expect(limite(4)).toBeNull()
    // Bornes du relevé nouveau comprises.
    expect(limite(5)).toBe('compte')
    expect(limite(6)).toBe('compte')
    expect(limite(7)).toBeNull()
  })

  it('relevé non repris, à vérifier : il ne sera pas importé, sa période ne compte pas', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    const analyse = analyserReleve(
      entree(CAMT_UN_RELEVE, { relevesImportes: [{ ...garde(premier, 'R1'), soldeClotureMineur: 1 }], lignesBanque: [ancienne] }),
    )
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['a_verifier'])
    expect(analyse.limiteEmpreintes).toBeNull()
  })

  it('même relevé répété dans le fichier : sa période compte s’il sera importé (premier exemplaire nouveau), pas s’il est déjà importé', () => {
    const lignes = CFONB_UN_COMPTE.split('\n'),
      releve1 = lignes.slice(0, lignes.findIndex((ligne) => ligne.startsWith('07')) + 1),
      deuxFois = [...releve1, ...releve1].join('\n'),
      [premier] = lireReleve(deuxFois).releves
    const nouveau = analyserReleve(entree(deuxFois, { lignesBanque: [ancienne] }))
    expect(nouveau.releves.map((releve) => releve.etat)).toEqual(['nouveau', 'deja_importe'])
    expect(nouveau.limiteEmpreintes).toBe('compte')
    const dejaImporte = analyserReleve(entree(deuxFois, { relevesImportes: [garde(premier, 'R1')], lignesBanque: [...lignesDe(premier, 'R1'), ancienne] }))
    expect(dejaImporte.releves).toHaveLength(2)
    expect(dejaImporte.releves.map((releve) => releve.etat)).not.toContain('nouveau')
    expect(dejaImporte.limiteEmpreintes).toBeNull()
  })

  it('relevé nouveau dont un mouvement est déjà venu d’un autre relevé : il sera importé, sa période compte', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves,
      ancien: ReleveCompte = {
        ...premier,
        identifiant: 'RELEVE-2026-10-01-A',
        dateCloture: '2026-10-01',
        soldeClotureMineur: premier.soldeOuvertureMineur + premier.mouvements[0].montantMineur,
        totalCreditsMineur: premier.mouvements[0].montantMineur,
        totalDebitsMineur: 0,
        mouvements: [premier.mouvements[0]],
      }
    const analyse = analyserReleve(
      entree(CAMT_UN_RELEVE, { relevesImportes: [garde(ancien, 'R0')], lignesBanque: [...lignesDe(ancien, 'R0'), { ...ancienne, date: new Date(2026, 9, 4) }] }),
    )
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['nouveau'])
    expect(analyse.limiteEmpreintes).toBe('compte')
  })

  it('ligne à la date illisible : dite si un relevé nouveau sera importé, jamais si rien ne sera importé', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves,
      illisible = { ...ancienne, date: new Date(Number.NaN) }
    expect(analyserReleve(entree(CAMT_UN_RELEVE, { lignesBanque: [illisible] })).limiteEmpreintes).toBe('compte')
    const analyse = analyserReleve(entree(CAMT_UN_RELEVE, { relevesImportes: [garde(premier, 'R1')], lignesBanque: [...lignesDe(premier, 'R1'), illisible] }))
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['importe_avant'])
    expect(analyse.limiteEmpreintes).toBeNull()
  })
})

describe('décision du 02/12/2026, q858b-04 B : la limite n’est pas dite quand aucune ligne ne sera écrite', () => {
  // Ligne du 05/10/2026, sans relevé gardé : dans la période de chaque relevé ci-dessous.
  const ancienne = { compte: '512-B1', date: new Date(2026, 9, 5), libelle: 'VIR ANCIEN', montant: 10, sens: 'debit' } as const
  const lignes = CFONB_UN_COMPTE.split('\n'),
    releve1 = lignes.slice(0, lignes.findIndex((ligne) => ligne.startsWith('07')) + 1),
    // Relevé suivant du même compte, du 05/10 au 06/10/2026, sans aucun mouvement.
    sansMouvement = [lignes[releve1.length], lignes[releve1.length].replace(/^01/, '07').replace('051026', '061026')]

  it('relevé nouveau sans mouvement, seul dans le fichier : à garder, mais aucune ligne ; la limite n’est pas dite', () => {
    const analyse = analyserReleve(entree(sansMouvement.join('\n'), { lignesBanque: [ancienne] }))
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['nouveau'])
    expect(analyse.retenues).toEqual([])
    expect(analyse.relevesAImporter).toHaveLength(1)
    expect(analyse.limiteEmpreintes).toBeNull()
  })

  it('relevé nouveau dont toutes les lignes sont déjà écartées : la limite n’est pas dite', () => {
    // Référence de la banque donnée aux deux mouvements qui n'en ont pas : chacun est reconnu.
    const avecReference = (texte: string, montant: string, reference: string) =>
      texte.replace(`<Amt Ccy="EUR">${montant}</Amt>`, `<Amt Ccy="EUR">${montant}</Amt><AcctSvcrRef>${reference}</AcctSvcrRef>`)
    const texte = avecReference(avecReference(CAMT_UN_RELEVE, '120', 'REF-BQ-000003'), '12.5', 'REF-BQ-000004'),
      [premier] = lireReleve(texte).releves,
      // Autre relevé gardé (identifiant et période différents) qui porte les mêmes mouvements : le relevé analysé est nouveau.
      ancien: ReleveCompte = { ...premier, identifiant: 'RELEVE-2026-10-04-A', dateCloture: '2026-10-04' }
    const analyse = analyserReleve(entree(texte, { relevesImportes: [garde(ancien, 'R0')], lignesBanque: [...lignesDe(ancien, 'R0'), ancienne] }))
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['nouveau'])
    expect(analyse.doublons).toHaveLength(4)
    expect(analyse.retenues).toEqual([])
    expect(analyse.limiteEmpreintes).toBeNull()
  })

  it('ligne non rattachée à un compte, ou à la date illisible : sans effet de même quand aucune ligne ne sera écrite', () => {
    const texte = sansMouvement.join('\n')
    expect(analyserReleve(entree(texte, { lignesBanque: [{ ...ancienne, compte: '512' }] })).limiteEmpreintes).toBeNull()
    expect(analyserReleve(entree(texte, { lignesBanque: [{ ...ancienne, date: new Date(Number.NaN) }] })).limiteEmpreintes).toBeNull()
  })

  it('une ligne au moins sera écrite : la limite reste dite, même si un autre relevé du fichier n’en a aucune', () => {
    const analyse = analyserReleve(entree([...releve1, ...sansMouvement].join('\n'), { lignesBanque: [ancienne] }))
    expect(analyse.releves.map((releve) => [releve.etat, releve.mouvements])).toEqual([
      ['nouveau', 4],
      ['nouveau', 0],
    ])
    expect(analyse.retenues).toHaveLength(4)
    expect(analyse.limiteEmpreintes).toBe('compte')
  })
})

describe('réponse du référent métier du 01/12/2026, q858-08 C : les lignes des autres fiches du même IBAN, actives ou clôturées, sont lues comme celles d’une seule fiche', () => {
  const IBAN_AUTRE = 'FR7630006000011234567890189'
  // B2 (clôturée) et B3 (active, fiche en double) : même IBAN que B1, saisi avec des espaces ou en minuscules. B4 : autre
  // IBAN. B5 et B6 : sans IBAN.
  const comptes: NonNullable<EntreeAnalyseReleve['comptes']> = [
    { id: 'B1', libelle: 'Compte principal · …7849', cloture: false, iban: IBAN_FIXTURE },
    { id: 'B2', libelle: 'Ancien compte · …7849', cloture: true, iban: 'FR76 1234 5000 1000 0123 4567 849' },
    { id: 'B3', libelle: 'Compte en double · …7849', cloture: false, iban: IBAN_FIXTURE.toLowerCase() },
    { id: 'B4', libelle: 'Autre compte · …0189', cloture: false, iban: IBAN_AUTRE },
    { id: 'B5', libelle: 'Compte sans IBAN', cloture: false, iban: null },
    { id: 'B6', libelle: 'Autre compte sans IBAN', cloture: true, iban: null },
  ]
  // Ligne du 02/10/2026, sans relevé gardé : dans la période du relevé analysé (du 30/09/2026 au 05/10/2026). Fiche « » : ligne
  // non rattachée à un compte (« 512 » seul).
  const ligneSur = (fiche: string) =>
    ({ compte: fiche === '' ? '512' : `512-${fiche}`, date: new Date(2026, 9, 2), libelle: 'VIR ANCIEN', montant: 10, sens: 'debit' }) as const
  const CSV = 'Date;Libellé;Montant\n02/10/2026;VIR ANCIEN;10,00\n05/10/2026;VIR SEPA;350,00'

  describe('CSV : une ligne déjà enregistrée sur l’une de ces fiches n’est pas reprise', () => {
    const lecture = (fiche: string, surcharge: Partial<EntreeAnalyseReleve> = {}) => {
      const analyse = analyserReleve(entree(CSV, { comptes, lignesBanque: [ligneSur(fiche)], ...surcharge }))
      return { doublons: analyse.doublons.map((ligne) => ligne.libelle), retenues: analyse.retenues.map((ligne) => ligne.libelle) }
    }
    const ecartee = { doublons: ['VIR ANCIEN'], retenues: ['VIR SEPA'] }
    const reprise = { doublons: [], retenues: ['VIR ANCIEN', 'VIR SEPA'] }

    it('ligne enregistrée sur une fiche clôturée du même IBAN : écartée comme doublon', () => {
      expect(lecture('B2')).toEqual(ecartee)
    })

    it('ligne enregistrée sur une autre fiche active du même IBAN (fiche en double) : écartée comme doublon', () => {
      expect(lecture('B3')).toEqual(ecartee)
    })

    it('ligne du compte choisi, ou non rattachée à un compte : écartée, comme avant', () => {
      expect(lecture('B1')).toEqual(ecartee)
      expect(lecture('')).toEqual(ecartee)
    })

    it('ligne d’une fiche d’un autre IBAN, sans IBAN, ou que l’écran ne connaît pas : reprise, comme avant', () => {
      expect(lecture('B4')).toEqual(reprise)
      expect(lecture('B5')).toEqual(reprise)
      expect(lecture('B9')).toEqual(reprise)
      // Fiches de la copropriété non reçues : seule la fiche choisie est lue, comme avant.
      expect(lecture('B2', { comptes: undefined })).toEqual(reprise)
    })

    it('compte choisi sans IBAN : aucune autre fiche n’est le même compte, pas même une autre fiche sans IBAN', () => {
      const sansIban = { compte: { id: 'B5', iban: null } }
      expect(lecture('B6', sansIban)).toEqual(reprise)
      expect(lecture('B1', sansIban)).toEqual(reprise)
      expect(lecture('B5', sansIban)).toEqual(ecartee)
    })
  })

  describe('relevé structuré : le bandeau « Lignes enregistrées sans relevé gardé » lit aussi ces fiches', () => {
    const limite = (fiches: readonly string[], surcharge: Partial<EntreeAnalyseReleve> = {}) =>
      analyserReleve(entree(CAMT_UN_RELEVE, { comptes, lignesBanque: fiches.map(ligneSur), ...surcharge })).limiteEmpreintes

    it('ligne sans relevé gardé sur une fiche clôturée ou sur une autre fiche active du même IBAN : dite comme une ligne de ce compte', () => {
      expect(limite(['B2'])).toBe('compte')
      expect(limite(['B3'])).toBe('compte')
    })

    it('avec une ligne non rattachée à un compte : les deux sont dites', () => {
      expect(limite(['B2', ''])).toBe('compte_et_non_rattachees')
    })

    it('fiche d’un autre IBAN, sans IBAN, ou que l’écran ne connaît pas : sans effet, comme avant', () => {
      expect(limite(['B4', 'B5', 'B9'])).toBeNull()
      expect(limite(['B2'], { comptes: undefined })).toBeNull()
    })

    it('la date de ces lignes compte de même : hors de la période du relevé nouveau, la limite n’est pas dite', () => {
      const horsPeriode = { ...ligneSur('B2'), date: new Date(2026, 4, 10) }
      expect(analyserReleve(entree(CAMT_UN_RELEVE, { comptes, lignesBanque: [horsPeriode] })).limiteEmpreintes).toBeNull()
    })

    it('mouvement de même date, montant et libellé qu’une ligne d’une autre fiche du même IBAN : gardé, avec l’avertissement', () => {
      const [premier] = lireReleve(CAMT_UN_RELEVE).releves,
        semblable = { compte: '512-B2', date: new Date(2026, 9, 1), libelle: premier.mouvements[0].libelle, montant: 350, sens: 'debit' } as const
      const analyse = analyserReleve(entree(CAMT_UN_RELEVE, { comptes, lignesBanque: [semblable] }))
      expect(analyse.retenues).toHaveLength(4)
      expect(analyse.avertissements).toEqual([
        '1 mouvement de même date, même montant et même libellé qu’une ligne déjà enregistrée sur ce compte : relevé peut-être déjà importé, à vérifier.',
      ])
      expect(analyse.limiteEmpreintes).toBe('compte')
      // Fiche d'un autre IBAN : ni avertissement, ni limite.
      const ailleurs = analyserReleve(entree(CAMT_UN_RELEVE, { comptes, lignesBanque: [{ ...semblable, compte: '512-B4' }] }))
      expect(ailleurs.avertissements).toEqual([])
      expect(ailleurs.limiteEmpreintes).toBeNull()
    })
  })

  describe('les fiches du même IBAN changent après l’analyse : elle ne vaut plus (retour de la relecture du 02/12/2026)', () => {
    const choisi = { id: 'B1', iban: IBAN_FIXTURE },
      analyse = analyserReleve(entree(CSV, { comptes, lignesBanque: [ligneSur('B3')] })),
      avecIban = (id: string, iban: string | null) => comptes.map((fiche) => (fiche.id === id ? { ...fiche, iban } : fiche))

    it('mêmes fiches, dans un autre ordre, ou relues avec un autre libellé ou une clôture : l’analyse vaut toujours', () => {
      const renommees = comptes.map((fiche) => ({ ...fiche, libelle: 'Autre nom', cloture: true }))
      expect(analyseValablePour(analyse, choisi, comptes)).toBe(true)
      expect(analyseValablePour(analyse, choisi, [...comptes].reverse())).toBe(true)
      expect(analyseValablePour(analyse, choisi, renommees)).toBe(true)
    })

    it('IBAN d’une autre fiche du même IBAN changé ou effacé : la ligne écartée à cause d’elle ne l’est plus, l’analyse ne vaut plus', () => {
      expect(analyse.doublons.map((ligne) => ligne.libelle)).toEqual(['VIR ANCIEN'])
      expect(analyseValablePour(analyse, choisi, avecIban('B3', IBAN_AUTRE))).toBe(false)
      expect(analyseValablePour(analyse, choisi, avecIban('B3', null))).toBe(false)
    })

    it('une fiche de plus porte le même IBAN, ou l’une remplace l’autre : l’analyse ne vaut plus', () => {
      const deplacee = avecIban('B4', IBAN_FIXTURE),
        remplacee = deplacee.map((fiche) => (fiche.id === 'B3' ? { ...fiche, iban: IBAN_AUTRE } : fiche))
      expect(analyseValablePour(analyse, choisi, deplacee)).toBe(false)
      expect(analyseValablePour(analyse, choisi, remplacee)).toBe(false)
    })

    it('fiche d’un autre IBAN ou sans IBAN modifiée, même IBAN écrit autrement : l’analyse vaut toujours', () => {
      expect(analyseValablePour(analyse, choisi, avecIban('B4', 'FR1420041010050500013M02606'))).toBe(true)
      expect(analyseValablePour(analyse, choisi, avecIban('B5', IBAN_AUTRE))).toBe(true)
      expect(analyseValablePour(analyse, choisi, avecIban('B3', 'FR76 1234 5000 1000 0123 4567 849'))).toBe(true)
    })

    it('compte choisi changé, ou son IBAN : l’analyse ne vaut plus, comme avant ; sans compte choisi, les fiches ne comptent pas', () => {
      expect(analyseValablePour(analyse, { id: 'B3', iban: IBAN_FIXTURE }, comptes)).toBe(false)
      expect(analyseValablePour(analyse, { id: 'B1', iban: IBAN_AUTRE }, comptes)).toBe(false)
      expect(analyseValablePour(analyse, null, comptes)).toBe(false)
      const sansCompte = analyserReleve(entree(CSV, { compte: null, comptes }))
      expect(analyseValablePour(sansCompte, null, avecIban('B3', IBAN_AUTRE))).toBe(true)
    })
  })

  it('relevés déjà gardés : un relevé gardé sur une autre fiche du même IBAN reste reconnu, ses lignes ne font dire aucune limite', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves
    const analyse = analyserReleve(
      entree(CAMT_UN_RELEVE, { comptes, relevesImportes: [garde(premier, 'R1', 'B2')], lignesBanque: lignesDe(premier, 'R1', '512-B2') }),
    )
    expect(analyse.releves.map((releve) => releve.etat)).toEqual(['importe_avant'])
    expect(analyse.relevesDejaImportes).toEqual([
      'Relevé 1 (IBAN FR7612345000100001234567849, du 30/09/2026 au 05/10/2026) : déjà importé le 20/11/2026 sur un autre compte de la copropriété (« Ancien compte · …7849 », clôturé), ses 4 mouvements ne sont pas repris.',
    ])
    expect(analyse.avertissements).toEqual([])
    expect(analyse.limiteEmpreintes).toBeNull()
  })

  it('CSV : la ligne écrite sur une autre fiche du même IBAN par l’import d’un relevé gardé est un doublon de même', () => {
    const [premier] = lireReleve(CAMT_UN_RELEVE).releves,
      mouvement = premier.mouvements[0],
      [annee, mois, jour] = mouvement.date.split('-'),
      csv = `Date;Libellé;Montant\n${jour}/${mois}/${annee};${mouvement.libelle};350,00\n05/10/2026;VIR NOUVEAU;12,00`
    const analyse = analyserReleve(entree(csv, { comptes, relevesImportes: [garde(premier, 'R1', 'B2')], lignesBanque: lignesDe(premier, 'R1', '512-B2') }))
    expect(analyse.format).toBe('csv')
    expect(analyse.doublons.map((ligne) => ligne.montant)).toEqual([350])
    expect(analyse.retenues.map((ligne) => ligne.libelle)).toEqual(['VIR NOUVEAU'])
  })
})
