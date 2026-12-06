import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import { analyserReleve, avecSoldeOuverture } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { avertissementCompteRecree, type EntreeCompteRecree } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/compte-recree'
import { comptesLisibles, type EcritureSolde } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import type { Banque } from '@/lib/administrateur-judiciaire/db/schema'
import { soldeCompteBancaireCentimes } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import { arretesConnus } from '@/lib/administrateur-judiciaire/db/use-arretes'
import type { ArreteRapprochement, StatutArrete } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'
import {
  lireSaisieSoldeOuverture,
  verifierChangementSoldeOuverture,
  type SoldeOuverture,
} from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'

/**
 * Compte clôturé puis recréé avec le même IBAN (q858b-01, #858 · b1, choix A, décision du 02/12/2026) : le calcul des
 * soldes ne change pas ; un avertissement dit de saisir le solde d'ouverture de la fiche recréée. Fonctions pures,
 * données fictives.
 * Relecture du 02/12/2026 : l'avertissement n'est dit que si son conseil serait accepté tel quel (arrêtés de la fiche
 * recréée, date au plus tard d'aujourd'hui, IBAN d'aucune autre fiche active).
 * Décision du 03/12/2026, point #934 · c2 A : un solde d'ouverture daté avant le dernier jour connu du compte clôturé est
 * signalé lui aussi, aux mêmes conditions, avec ce qu'il faut corriger.
 */

const IBAN = 'FR7612345000100001234567849'
const IBAN_AUTRE = 'FR7630006000011234567890189'

const banque = (id: string, surcharge: Partial<Banque> = {}): Banque => ({
  id,
  createdAt: '2026-05-01T08:00:00.000Z',
  updatedAt: '2026-05-01T08:00:00.000Z',
  createdBy: null,
  updatedBy: null,
  coproprieteId: 'C2',
  nature: 'courant',
  libelle: 'Compte principal',
  iban: IBAN,
  actif: false,
  ...surcharge,
})

const ecriture = (banqueId: string, jour: string, montant: number): EcritureSolde => {
  const [annee, mois, date] = jour.split('-').map(Number)
  return { compte: `512-${banqueId}`, date: new Date(annee, mois - 1, date), montant: Math.abs(montant), sens: montant >= 0 ? 'debit' : 'credit' }
}

/** Exemple de la page de validation : + 1 000,00 le 05/05 et − 300,00 le 12/05 sur la fiche clôturée. */
const LIGNES_CLOTURE = [ecriture('B1', '2026-05-12', -300), ecriture('B1', '2026-05-05', 1000)]

const AUJOURDHUI = '2026-06-04'

const arrete = (dateArrete: string, statut: StatutArrete): ArreteRapprochement => ({
  id: `A-${dateArrete}`,
  banqueId: 'B2',
  dateArrete,
  soldeBanqueCentimes: 0,
  soldeComptaCentimes: 0,
  statut,
  elements: [],
})

/** Sans autre précision : nouvelle fiche, sans arrêté ni solde d'ouverture, au 04/06/2026. */
const avertir = (
  banques: readonly Banque[],
  ecritures: readonly EcritureSolde[] = LIGNES_CLOTURE,
  iban: string | null = IBAN,
  suite: Partial<EntreeCompteRecree> = {},
) =>
  avertissementCompteRecree({
    compteId: null,
    iban,
    comptes: comptesLisibles(banques, ecritures),
    ecritures,
    arretes: [],
    aujourdhui: AUJOURDHUI,
    ouvertureAu: null,
    ...suite,
  })

/**
 * Nom entre guillemets, chacun recollé au mot par une espace insécable (U+00A0) : il ne reste pas seul en bout de ligne
 * (décision du 03/12/2026, point #934 · c4 A).
 */
const g = (texte: string) => `«\u00A0${texte}\u00A0»`
const TITRE = `Un compte clôturé a le même IBAN : ${g('Compte principal')}.`
const CONSEIL =
  'L’argent resté sur lui ne compte pas ici. Saisir le solde d’ouverture de ce compte : le solde du relevé de la banque à la fin du 12/05/2026 (dernier jour connu du compte clôturé).'

describe('avertissement du compte recréé (avertissementCompteRecree)', () => {
  it('compte clôturé du même IBAN qui porte des lignes : dit de saisir le solde d’ouverture, à la fin du dernier jour connu', () => {
    expect(avertir([banque('B1')])).toEqual({ titre: TITRE, conseil: CONSEIL })
  })

  it('guillemets du nom recollés par des espaces insécables, texte inchangé à part cela (décision du 03/12/2026, point #934 · c4 A)', () => {
    const titre = avertir([banque('B1')])?.titre ?? ''
    expect(titre).toBe('Un compte clôturé a le même IBAN : «\u00A0Compte principal\u00A0».')
    expect(titre.replaceAll('\u00A0', ' ')).toBe('Un compte clôturé a le même IBAN : « Compte principal ».')
  })

  it('même IBAN écrit autrement (espaces, minuscules), d’un côté ou de l’autre : reconnu', () => {
    expect(avertir([banque('B1')], LIGNES_CLOTURE, 'fr76 1234 5000 1000 0123 4567 849')?.titre).toBe(TITRE)
    expect(avertir([banque('B1', { iban: 'FR76 1234 5000 1000 0123 4567 849' })])?.titre).toBe(TITRE)
  })

  it('aucun IBAN, IBAN en cours de saisie ou autre IBAN : aucun avertissement', () => {
    expect(avertir([banque('B1')], LIGNES_CLOTURE, null)).toBeNull()
    expect(avertir([banque('B1')], LIGNES_CLOTURE, '  ')).toBeNull()
    expect(avertir([banque('B1')], LIGNES_CLOTURE, 'FR7612345')).toBeNull()
    expect(avertir([banque('B1', { iban: IBAN_AUTRE })])).toBeNull()
    // Deux fiches sans IBAN ne sont pas le même compte.
    expect(avertir([banque('B1', { iban: null })], LIGNES_CLOTURE, null)).toBeNull()
  })

  it('fiche active du même IBAN (fiche en double) : ce n’est pas un compte recréé, aucun avertissement', () => {
    expect(avertir([banque('B1', { actif: true })])).toBeNull()
  })

  it('compte clôturé sans ligne ni solde d’ouverture : aucun argent connu sur lui, aucun avertissement', () => {
    expect(avertir([banque('B1')], [])).toBeNull()
    expect(avertir([banque('B1')], [ecriture('B9', '2026-05-12', 10)])).toBeNull()
  })

  it('compte clôturé au solde d’ouverture saisi : sa date compte, la plus tardive des deux est dite', () => {
    const ouverture = (au: string) => banque('B1', { soldeOuvertureCentimes: 50_000, soldeOuvertureAu: au })
    expect(avertir([ouverture('2026-04-30')], [])?.conseil).toContain('à la fin du 30/04/2026')
    expect(avertir([ouverture('2026-04-30')])?.conseil).toContain('à la fin du 12/05/2026')
    expect(avertir([ouverture('2026-05-31')])?.conseil).toContain('à la fin du 31/05/2026')
  })

  it('plusieurs comptes clôturés du même IBAN : ceux qui ont servi sont nommés, au pluriel ; la date la plus tardive est dite', () => {
    const autre = banque('B2', { libelle: '', nature: 'repris_ancien_gestionnaire' })
    const vide = banque('B3', { libelle: 'Jamais servi' })
    expect(avertir([banque('B1'), autre, vide], [...LIGNES_CLOTURE, ecriture('B2', '2026-03-31', 80)])).toEqual({
      titre: `Des comptes clôturés ont le même IBAN : ${g('Compte principal')}, ${g("Compte repris de l'ancien syndic ou administrateur")}.`,
      conseil:
        'L’argent resté sur eux ne compte pas ici. Saisir le solde d’ouverture de ce compte : le solde du relevé de la banque à la fin du 12/05/2026 (dernier jour connu des comptes clôturés).',
    })
  })

  it('exemple de la page de validation : le solde du relevé saisi à la date dite donne le solde de la banque, sans changer le calcul', () => {
    const recree = [ecriture('B2', '2026-05-20', 500)]
    // Sans solde d'ouverture : 500,00 (la banque dit 1 200,00). Avec 700,00 à la fin du 12/05 : 1 200,00.
    expect(soldeCompteBancaireCentimes(recree, 'B2', null, '2026-05-31')).toBe(50_000)
    expect(soldeCompteBancaireCentimes(recree, 'B2', { centimes: 70_000, au: '2026-05-12' }, '2026-05-31')).toBe(120_000)
  })
})

describe('avertissement dit seulement si son conseil peut être suivi tel quel (relecture du 02/12/2026)', () => {
  const CLOTURE = banque('B1')
  const RECREEE = banque('B2', { actif: true, libelle: 'Compte recréé' })
  const surFiche = (arretes: readonly ArreteRapprochement[] | null, ecritures = LIGNES_CLOTURE) =>
    avertir([CLOTURE, RECREEE], ecritures, IBAN, { compteId: 'B2', arretes })

  it('arrêté clôturé de la fiche recréée, du dernier jour connu ou d’après : le solde est juste, aucun avertissement', () => {
    // Exemple de la relecture : + 1 000,00 puis − 1 000,00 sur l'ancienne fiche, arrêtés clôturés fin avril et fin mai.
    const soldee = [ecriture('B1', '2026-03-05', 1000), ecriture('B1', '2026-03-12', -1000), ecriture('B2', '2026-04-10', 450)]
    expect(surFiche([], soldee)?.conseil).toContain('à la fin du 12/03/2026')
    expect(surFiche([arrete('2026-04-30', 'Clôturé'), arrete('2026-05-31', 'Clôturé')], soldee)).toBeNull()
    expect(surFiche([arrete('2026-03-12', 'Clôturé')], soldee)).toBeNull()
  })

  it('arrêté clôturé daté avant le dernier jour connu : le solde d’ouverture conseillé serait refusé, aucun avertissement', () => {
    expect(surFiche([arrete('2026-04-30', 'Clôturé')])).toBeNull()
    expect(surFiche([arrete('2026-04-30', 'Clôturé'), arrete('2026-05-31', 'En cours')])).toBeNull()
  })

  it('arrêté en cours : dit s’il est daté du dernier jour connu ou d’après, pas s’il est daté d’avant (conseil refusé)', () => {
    expect(surFiche([arrete('2026-05-31', 'En cours')])).toEqual({ titre: TITRE, conseil: CONSEIL })
    expect(surFiche([arrete('2026-05-12', 'En cours')])).toEqual({ titre: TITRE, conseil: CONSEIL })
    expect(surFiche([arrete('2026-05-11', 'En cours')])).toBeNull()
  })

  it('arrêtés pas encore lus, non lus ou illisibles : le conseil n’est pas sûr, aucun avertissement', () => {
    expect(surFiche(null)).toBeNull()
    const lus = { chargement: false, erreur: null, arretes: [arrete('2026-05-31', 'En cours')], illisibles: 0 }
    expect(arretesConnus(lus)).toEqual(lus.arretes)
    expect(arretesConnus({ ...lus, chargement: true })).toBeNull()
    expect(arretesConnus({ ...lus, erreur: 'Base locale fermée.' })).toBeNull()
    // Arrêté illisible : l'enregistrement du solde d'ouverture est refusé tant qu'il reste.
    expect(arretesConnus({ ...lus, illisibles: 1 })).toBeNull()
  })

  it('jour après aujourd’hui (ligne, ou solde d’ouverture écrit hors de l’écran) : jamais conseillé', () => {
    const future = ecriture('B1', '2026-10-05', 80)
    expect(avertir([CLOTURE], [...LIGNES_CLOTURE, future])?.conseil).toBe(CONSEIL)
    expect(avertir([CLOTURE], [future])).toBeNull()
    expect(avertir([CLOTURE], [ecriture('B1', AUJOURDHUI, 80)])?.conseil).toContain('à la fin du 04/06/2026')
    const ouverture = banque('B1', { soldeOuvertureCentimes: 50_000, soldeOuvertureAu: '2026-06-05' })
    expect(avertir([ouverture])?.conseil).toBe(CONSEIL)
    expect(avertir([ouverture], [])).toBeNull()
  })

  it('jour d’une année improbable (faute de frappe) : jamais conseillé', () => {
    const ouverture = (au: string) => banque('B1', { soldeOuvertureCentimes: 50_000, soldeOuvertureAu: au })
    expect(avertir([ouverture('0026-05-01')], [])).toBeNull()
    expect(avertir([ouverture('0026-05-01')])?.conseil).toBe(CONSEIL)
  })

  it('plusieurs comptes clôturés, l’un daté seulement après aujourd’hui : il n’est pas nommé', () => {
    const futur = banque('B3', { libelle: 'Compte futur' })
    expect(avertir([CLOTURE, futur], [...LIGNES_CLOTURE, ecriture('B3', '2026-10-05', 80)])).toEqual({ titre: TITRE, conseil: CONSEIL })
  })

  it('IBAN que porte une autre fiche active : la fiche serait refusée pour son IBAN, aucun avertissement', () => {
    const autre = banque('B3', { actif: true, libelle: 'Autre compte' })
    // Nouvelle fiche, puis fiche qui change d'IBAN.
    expect(avertir([CLOTURE, RECREEE])).toBeNull()
    expect(avertir([CLOTURE, RECREEE, { ...autre, iban: IBAN_AUTRE }], LIGNES_CLOTURE, IBAN, { compteId: 'B3' })).toBeNull()
    // Fiches en double d'avant ce refus, IBAN inchangé : l'enregistrement est admis, l'avertissement reste.
    expect(avertir([CLOTURE, RECREEE, autre], LIGNES_CLOTURE, IBAN, { compteId: 'B2' })?.titre).toBe(TITRE)
  })

  it('pour chaque suite d’arrêtés, l’avertissement est dit si, et seulement si, le solde conseillé est admis par l’enregistrement', () => {
    const jours = ['2026-04-30', '2026-05-11', '2026-05-12', '2026-05-13', '2026-05-31']
    const suites: ArreteRapprochement[][] = [[]]
    for (const jour of jours) {
      suites.push([arrete(jour, 'En cours')], [arrete(jour, 'Clôturé')])
      for (const suivant of jours.filter((autre) => autre > jour))
        suites.push([arrete(jour, 'Clôturé'), arrete(suivant, 'Clôturé')], [arrete(jour, 'Clôturé'), arrete(suivant, 'En cours')])
    }
    const admis = (arretes: readonly ArreteRapprochement[]): boolean => {
      const apres = lireSaisieSoldeOuverture({ montant: '700', au: '2026-05-12' }, AUJOURDHUI)
      try {
        verifierChangementSoldeOuverture({ avant: null, apres, compteActif: true, arretes })
        return true
      } catch (erreur) {
        expect(String(erreur)).toContain('Solde d’ouverture')
        return false
      }
    }
    expect(suites).toHaveLength(31)
    for (const suite of suites) expect([suite, surFiche(suite) !== null]).toEqual([suite, admis(suite)])
    // Aucun arrêté, ou un arrêté en cours daté du 12, du 13 ou du 31 mai.
    expect(suites.filter((suite) => surFiche(suite) !== null)).toHaveLength(4)
  })
})

/** Textes de la page de validation, exemple de la décision du 03/12/2026 (point #934 · c2 A), guillemets recollés (c4 A). */
const TITRE_TOT = `Solde d’ouverture daté avant le dernier jour connu du compte clôturé ${g('Compte principal')} (12/05/2026).`
const CONSEIL_TOT =
  'Les lignes du compte clôturé datées après le 05/05/2026 ne comptent pas ici. Remplacer ce solde par celui du relevé de la banque à la fin du 12/05/2026.'

describe('solde d’ouverture daté avant le dernier jour connu du compte clôturé (décision du 03/12/2026, point #934 · c2 A)', () => {
  const CLOTURE = banque('B1')
  const RECREEE = banque('B2', { actif: true, libelle: 'Compte recréé' })
  /** Fiche recréée (B2) dont le solde d'ouverture, enregistré ou saisi, est daté de `ouvertureAu`. */
  const tropTot = (
    ouvertureAu: string | null,
    arretes: readonly ArreteRapprochement[] | null = [],
    banques: readonly Banque[] = [CLOTURE, RECREEE],
    ecritures: readonly EcritureSolde[] = LIGNES_CLOTURE,
  ) => avertir(banques, ecritures, IBAN, { compteId: 'B2', arretes, ouvertureAu })

  it('exemple de la page : solde d’ouverture au 05/05, dernier jour connu le 12/05 ; le texte dit quoi corriger', () => {
    expect(tropTot('2026-05-05')).toEqual({ titre: TITRE_TOT, conseil: CONSEIL_TOT })
  })

  it('la date du solde d’ouverture et le dernier jour connu sont ceux du cas', () => {
    expect(tropTot('2026-05-11')?.conseil).toBe(
      'Les lignes du compte clôturé datées après le 11/05/2026 ne comptent pas ici. Remplacer ce solde par celui du relevé de la banque à la fin du 12/05/2026.',
    )
    expect(tropTot('2026-01-31')?.titre).toBe(TITRE_TOT)
    const ouvertureCloture = banque('B1', { soldeOuvertureCentimes: 50_000, soldeOuvertureAu: '2026-05-31' })
    expect(tropTot('2026-05-20', [], [ouvertureCloture, RECREEE])?.titre).toBe(
      `Solde d’ouverture daté avant le dernier jour connu du compte clôturé ${g('Compte principal')} (31/05/2026).`,
    )
  })

  it('aucune ligne d’un compte clôturé datée après le solde d’ouverture (dernier jour connu venu de son seul solde d’ouverture) : pas de phrase sur des lignes, seulement quoi faire', () => {
    const ouvertureCloture = banque('B1', { soldeOuvertureCentimes: 50_000, soldeOuvertureAu: '2026-05-31' })
    const TITRE_31 = `Solde d’ouverture daté avant le dernier jour connu du compte clôturé ${g('Compte principal')} (31/05/2026).`
    const SEUL_CONSEIL = 'Remplacer ce solde par celui du relevé de la banque à la fin du 31/05/2026.'
    // Compte clôturé sans aucune ligne : seul son solde d'ouverture, au 31/05, est connu.
    expect(tropTot('2026-05-20', [], [ouvertureCloture, RECREEE], [])).toEqual({ titre: TITRE_31, conseil: SEUL_CONSEIL })
    // Lignes du 05/05 et du 12/05, aucune après le 20/05.
    expect(tropTot('2026-05-20', [], [ouvertureCloture, RECREEE])).toEqual({ titre: TITRE_31, conseil: SEUL_CONSEIL })
    // Ligne du 12/05 datée après le 05/05 : la phrase reste.
    expect(tropTot('2026-05-05', [], [ouvertureCloture, RECREEE])?.conseil).toBe(
      'Les lignes du compte clôturé datées après le 05/05/2026 ne comptent pas ici. Remplacer ce solde par celui du relevé de la banque à la fin du 31/05/2026.',
    )
    // Ligne datée seulement après aujourd'hui : pas lue, comme pour le dernier jour connu.
    expect(tropTot('2026-05-20', [], [ouvertureCloture, RECREEE], [ecriture('B1', '2026-10-05', 80)])?.conseil).toBe(SEUL_CONSEIL)
  })

  it('plusieurs comptes clôturés : la phrase sur les lignes reste si l’un d’eux a une ligne datée après le solde d’ouverture', () => {
    const ouvertureAncien = banque('B3', { libelle: 'Ancien compte', soldeOuvertureCentimes: 10_000, soldeOuvertureAu: '2026-05-31' })
    const titre = `Solde d’ouverture daté avant le dernier jour connu des comptes clôturés ${g('Compte principal')}, ${g('Ancien compte')} (31/05/2026).`
    expect(tropTot('2026-05-11', [], [CLOTURE, ouvertureAncien, RECREEE])).toEqual({
      titre,
      conseil:
        'Les lignes des comptes clôturés datées après le 11/05/2026 ne comptent pas ici. Remplacer ce solde par celui du relevé de la banque à la fin du 31/05/2026.',
    })
    expect(tropTot('2026-05-20', [], [CLOTURE, ouvertureAncien, RECREEE])).toEqual({
      titre,
      conseil: 'Remplacer ce solde par celui du relevé de la banque à la fin du 31/05/2026.',
    })
  })

  it('daté du dernier jour connu ou d’après : rien à dire', () => {
    expect(tropTot('2026-05-12')).toBeNull()
    expect(tropTot('2026-05-20')).toBeNull()
    expect(tropTot(AUJOURDHUI)).toBeNull()
  })

  it('sans solde d’ouverture : l’avertissement d’origine, inchangé', () => {
    expect(tropTot(null)).toEqual({ titre: TITRE, conseil: CONSEIL })
  })

  it('plusieurs comptes clôturés : nommés, au pluriel ; le dernier jour connu de tous', () => {
    const ancien = banque('B3', { libelle: 'Ancien compte' })
    expect(tropTot('2026-03-31', [], [CLOTURE, ancien, RECREEE], [...LIGNES_CLOTURE, ecriture('B3', '2026-03-31', 80)])).toEqual({
      titre: `Solde d’ouverture daté avant le dernier jour connu des comptes clôturés ${g('Compte principal')}, ${g('Ancien compte')} (12/05/2026).`,
      conseil:
        'Les lignes des comptes clôturés datées après le 31/03/2026 ne comptent pas ici. Remplacer ce solde par celui du relevé de la banque à la fin du 12/05/2026.',
    })
  })

  it('date illisible ou d’une année improbable : rien (l’enregistrement la refuse de lui-même)', () => {
    expect(tropTot('fin mai')).toBeNull()
    expect(tropTot('2026-02-30')).toBeNull()
    expect(tropTot('0026-05-05')).toBeNull()
  })

  it('mêmes conditions que l’autre avertissement : arrêtés non lus, IBAN refusé, compte clôturé qui n’a pas servi', () => {
    expect(tropTot('2026-05-05', null)).toBeNull()
    // Nouvelle fiche avec l'IBAN de la fiche recréée, encore active : refusée pour son IBAN.
    expect(avertir([CLOTURE, RECREEE], LIGNES_CLOTURE, IBAN, { ouvertureAu: '2026-05-05' })).toBeNull()
    expect(tropTot('2026-05-05', [], [CLOTURE, RECREEE], [])).toBeNull()
    // Nouvelle fiche, seul le compte clôturé porte l'IBAN : dit.
    expect(avertir([CLOTURE], LIGNES_CLOTURE, IBAN, { ouvertureAu: '2026-05-05' })).toEqual({ titre: TITRE_TOT, conseil: CONSEIL_TOT })
  })

  it('pour chaque suite d’arrêtés, dit si, et seulement si, le solde conseillé remplacerait sans refus celui du 05/05', () => {
    const jours = ['2026-05-04', '2026-05-05', '2026-05-11', '2026-05-12', '2026-05-13', '2026-05-31']
    const suites: ArreteRapprochement[][] = [[]]
    for (const jour of jours) {
      suites.push([arrete(jour, 'En cours')], [arrete(jour, 'Clôturé')])
      for (const suivant of jours.filter((autre) => autre > jour))
        suites.push([arrete(jour, 'Clôturé'), arrete(suivant, 'Clôturé')], [arrete(jour, 'Clôturé'), arrete(suivant, 'En cours')])
    }
    const admis = (arretes: readonly ArreteRapprochement[]): boolean => {
      const avant = lireSaisieSoldeOuverture({ montant: '1000', au: '2026-05-05' }, AUJOURDHUI)
      const apres = lireSaisieSoldeOuverture({ montant: '700', au: '2026-05-12' }, AUJOURDHUI)
      try {
        verifierChangementSoldeOuverture({ avant, apres, compteActif: true, arretes })
        return true
      } catch (erreur) {
        expect(String(erreur)).toContain('Solde d’ouverture')
        return false
      }
    }
    expect(suites).toHaveLength(43)
    for (const suite of suites) expect([suite, tropTot('2026-05-05', suite) !== null]).toEqual([suite, admis(suite)])
    // Aucun arrêté, ou un arrêté en cours daté du 12, du 13 ou du 31 mai.
    expect(suites.filter((suite) => tropTot('2026-05-05', suite) !== null)).toHaveLength(4)
  })
})

describe('analyse d’un relevé : avertissements qui suivent le solde d’ouverture du compte, recalculés à l’affichage (avecSoldeOuverture)', () => {
  const CSV = ['Date;Libellé;Montant', '05/05/2026;VIR CHARGES;1000,00', '12/05/2026;PRLV EAU;-300,00', '20/05/2026;VIR MAI;500,00'].join('\n')
  const analyse = analyserReleve({
    texte: CSV,
    compte: { id: 'B2', iban: IBAN },
    lignesBanque: LIGNES_CLOTURE.map((ligne) => ({ ...ligne, libelle: ligne.sens === 'debit' ? 'VIR CHARGES' : 'PRLV EAU' })),
    personnes: [],
    comptes: [
      { id: 'B1', libelle: 'Compte principal', cloture: true, iban: IBAN },
      { id: 'B2', libelle: 'Compte recréé', cloture: false, iban: IBAN },
    ],
  })
  const recree = { titre: TITRE, conseil: CONSEIL }
  const RECREE = `${TITRE} ${CONSEIL} Le faire avec ${g('Modifier')}, dans ${g('Comptes bancaires du mandat')}.`

  it('calcul inchangé (q858-08 C) : les deux lignes déjà sur la fiche clôturée restent écartées', () => {
    expect(analyse.doublons).toHaveLength(2)
    expect(analyse.retenues.map((ligne) => ligne.libelle)).toEqual(['VIR MAI'])
    expect(analyse.avertissements).toEqual([])
  })

  it('compte sans solde d’ouverture, compte clôturé du même IBAN : l’avertissement s’ajoute aux autres', () => {
    expect(avecSoldeOuverture(analyse, null, recree).avertissements).toEqual([RECREE])
    const avecAutre = { ...analyse, avertissements: ['Autre avertissement.'] }
    expect(avecSoldeOuverture(avecAutre, null, recree).avertissements).toEqual(['Autre avertissement.', RECREE])
    // L'analyse reçue n'est pas modifiée : le calcul repart d'elle à chaque affichage.
    expect(analyse.avertissements).toEqual([])
  })

  /** Avertissements affichés pour ce solde d'ouverture de la fiche recréée (B2), l'avertissement du compte recréé calculé comme à l'écran. */
  const affiches = (ouverture: SoldeOuverture | null, analyseAffichee = analyse) =>
    avecSoldeOuverture(
      analyseAffichee,
      ouverture,
      avertir([banque('B1'), banque('B2', { actif: true, libelle: 'Compte recréé' })], LIGNES_CLOTURE, IBAN, {
        compteId: 'B2',
        ouvertureAu: ouverture?.au ?? null,
      }),
    ).avertissements
  const FIN = `Le faire avec ${g('Modifier')}, dans ${g('Comptes bancaires du mandat')}.`

  it('solde d’ouverture saisi au dernier jour connu ou après : l’avertissement du compte recréé disparaît, celui des lignes déjà comprises le remplace s’il y en a', () => {
    expect(affiches(null)).toEqual([RECREE])
    expect(affiches({ centimes: 70_000, au: '2026-05-12' })).toEqual([])
    expect(affiches({ centimes: 120_000, au: '2026-05-20' })).toEqual([
      '1 ligne datée au plus tard du 20/05/2026, date du solde d’ouverture du compte : tenue pour déjà comprise dans ce solde, elle n’entrera pas dans le solde du compte.',
    ])
  })

  it('solde d’ouverture daté avant le dernier jour connu (décision du 03/12/2026, point #934 · c2 A) : dit, avec la même fin, après les lignes déjà comprises', () => {
    expect(affiches({ centimes: 100_000, au: '2026-05-05' })).toEqual([`${TITRE_TOT} ${CONSEIL_TOT} ${FIN}`])
    // Une ligne retenue datée du 03/05 : déjà comprise dans ce solde ; les deux avertissements, dans cet ordre.
    const avecLigneAvant = analyserReleve({
      texte: `${CSV}\n03/05/2026;VIR AVANCE;10,00`,
      compte: { id: 'B2', iban: IBAN },
      lignesBanque: LIGNES_CLOTURE.map((ligne) => ({ ...ligne, libelle: ligne.sens === 'debit' ? 'VIR CHARGES' : 'PRLV EAU' })),
      personnes: [],
      comptes: [
        { id: 'B1', libelle: 'Compte principal', cloture: true, iban: IBAN },
        { id: 'B2', libelle: 'Compte recréé', cloture: false, iban: IBAN },
      ],
    })
    expect(affiches({ centimes: 100_000, au: '2026-05-05' }, avecLigneAvant)).toEqual([
      '1 ligne datée au plus tard du 05/05/2026, date du solde d’ouverture du compte : tenue pour déjà comprise dans ce solde, elle n’entrera pas dans le solde du compte.',
      `${TITRE_TOT} ${CONSEIL_TOT} ${FIN}`,
    ])
  })

  it('solde d’ouverture déplacé ou retiré après l’analyse : l’avertissement des lignes déjà comprises suit', () => {
    const au = (jour: string) => avecSoldeOuverture(analyse, { centimes: 1, au: jour }, null).avertissements
    expect(au('2026-05-19')).toEqual([])
    expect(au('2026-05-20')).toHaveLength(1)
    expect(avecSoldeOuverture(analyse, null, null)).toBe(analyse)
  })
})
