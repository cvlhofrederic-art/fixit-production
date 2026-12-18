import { describe, expect, it } from 'vitest'
import {
  MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE,
  MODES_TENUE_COMPTES,
  NATURES_COMPTE_BANCAIRE,
  autreFicheActiveDuMemeIban,
  controlerComptesMandat,
  creerReglagesComptesCabinet,
  estCompteDuFondsTravaux,
  informationsComptesMandat,
  resoudreModeComptes,
  validerIban,
  verifierIbanSansAutreFicheActive,
  verifierMarquesFondsTravaux,
  type CompteBancaireMandat,
  type FicheCompteIban,
} from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décision D-BANQUE (27/10/2026) — la tenue des comptes bancaires est un CHOIX DU CABINET,
 * modifiable MANDAT PAR MANDAT, pour s'adapter au régime des administrateurs judiciaires.
 * - Quatre modes : compte séparé au nom du syndicat, Caisse des dépôts, les deux, compte centralisateur du cabinet.
 * - Le réglage du cabinet donne le mode par défaut ; un mandat peut le remplacer.
 * - Invariant de droit, quel que soit le mode : le fonds de travaux reste sur un compte DISTINCT (L. 1965 art. 18, II,
 *   al. 4).
 * - Les comptes repris de l'ancien gestionnaire restent identifiables jusqu'à leur solde.
 */

// IBAN de test publiés (exemples ECBS / banques) : clés valides, aucun compte réel.
const IBAN_A = 'FR76 3000 6000 0112 3456 7890 189'
const IBAN_B = 'FR14 2004 1010 0505 0001 3M02 606'

const compte = (surcharge: Partial<CompteBancaireMandat>): CompteBancaireMandat => ({
  nature: 'courant',
  iban: IBAN_A,
  actif: true,
  soldeCentimes: 0,
  ...surcharge,
})

describe('D-BANQUE — référentiels', () => {
  it('propose les quatre modes de tenue, chacun avec un libellé et au moins une nature requise', () => {
    expect(Object.keys(MODES_TENUE_COMPTES)).toEqual([
      'compte_separe_syndicat',
      'caisse_depots',
      'banque_et_caisse_depots',
      'centralisateur_cabinet',
    ])
    for (const mode of Object.values(MODES_TENUE_COMPTES)) {
      expect(mode.libelle).toBeTruthy()
      expect(mode.naturesRequises.length).toBeGreaterThan(0)
    }
  })

  it('distingue les natures de compte observées dans Gestéam, fonds de travaux à part', () => {
    expect(Object.keys(NATURES_COMPTE_BANCAIRE)).toEqual([
      'courant',
      'fonds_travaux',
      'avance_travaux',
      'placement',
      'caisse_depots',
      'sous_compte_centralisateur',
      'repris_ancien_gestionnaire',
    ])
    for (const mode of Object.values(MODES_TENUE_COMPTES)) expect(mode.naturesRequises).not.toContain('fonds_travaux')
  })
})

describe('D-BANQUE — choix du cabinet, remplaçable par mandat', () => {
  it('le cabinet sans réglage tient un compte séparé au nom du syndicat', () => {
    expect(creerReglagesComptesCabinet({})).toEqual({ modeParDefaut: 'compte_separe_syndicat' })
  })

  it('refuse un mode inconnu', () => {
    expect(() => creerReglagesComptesCabinet({ modeParDefaut: 'livret' as never })).toThrow(/mode de tenue inconnu/i)
  })

  it('applique le mode du cabinet quand le mandat ne choisit rien', () => {
    const cabinet = creerReglagesComptesCabinet({ modeParDefaut: 'caisse_depots' })
    expect(resoudreModeComptes(cabinet, null)).toEqual({ mode: 'caisse_depots', origine: 'cabinet' })
    expect(resoudreModeComptes(cabinet, undefined)).toEqual({ mode: 'caisse_depots', origine: 'cabinet' })
  })

  it('le choix du mandat remplace celui du cabinet', () => {
    const cabinet = creerReglagesComptesCabinet({ modeParDefaut: 'caisse_depots' })
    expect(resoudreModeComptes(cabinet, 'banque_et_caisse_depots')).toEqual({
      mode: 'banque_et_caisse_depots',
      origine: 'mandat',
    })
  })

  it('refuse un mode de mandat inconnu', () => {
    expect(() => resoudreModeComptes(creerReglagesComptesCabinet({}), 'livret' as never)).toThrow(/mode de tenue inconnu/i)
  })
})

/**
 * Décision J37 (03/11/2026) : dans la pratique du cabinet, le compte de l'administrateur provisoire est un compte
 * à la Caisse des dépôts, pas un compte centralisateur du cabinet ; le fonds de travaux reste sur un compte distinct.
 * D-BANQUE n'est pas remise en cause : la pratique est consignée, aucun mode n'est imposé.
 */
describe('J37 — compte de l’administrateur provisoire : la pratique du cabinet, sans rien imposer', () => {
  it('la pratique consignée est le compte à la Caisse des dépôts, un des modes du réglage', () => {
    expect(MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE).toBe('caisse_depots')
    expect(Object.keys(MODES_TENUE_COMPTES)).toContain(MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE)
    expect(MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE).not.toBe('centralisateur_cabinet')
  })

  it('D-BANQUE inchangée : le réglage par défaut du cabinet et le choix du mandat restent libres', () => {
    expect(creerReglagesComptesCabinet({})).toEqual({ modeParDefaut: 'compte_separe_syndicat' })
    const cabinet = creerReglagesComptesCabinet({ modeParDefaut: MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE })
    expect(resoudreModeComptes(cabinet, null)).toEqual({ mode: 'caisse_depots', origine: 'cabinet' })
    expect(resoudreModeComptes(cabinet, 'centralisateur_cabinet')).toEqual({ mode: 'centralisateur_cabinet', origine: 'mandat' })
  })

  it('à la Caisse des dépôts, sans IBAN, le fonds de travaux exige toujours son propre compte', () => {
    const cdc = compte({ nature: 'caisse_depots', iban: null })
    const sansFonds = controlerComptesMandat({ mode: 'caisse_depots', fondsTravaux: true, comptes: [cdc] })
    expect(sansFonds.map((a) => a.code)).toEqual(['fonds_travaux_manquant'])
    const avecFonds = controlerComptesMandat({
      mode: 'caisse_depots',
      fondsTravaux: true,
      comptes: [cdc, compte({ nature: 'fonds_travaux', iban: null })],
    })
    expect(avecFonds).toEqual([])
  })

  it('en-tête : J37 ; J67, R94 cite C. com. R. 814-41 (« matière civile » à confirmer) ; seule l’articulation avec l’art. 18, II, al. 3 reste ouverte (R95)', () => {
    const { texte: entete } = enTeteDuModule('comptes-bancaires')
    const decisions = entete.slice(entete.indexOf('Décisions du 03/11/2026'), entete.indexOf('🔴'))
    expect(decisions).toMatch(/J37/)
    expect(decisions).toMatch(/compte à la Caisse des dépôts, pas un compte centralisateur du cabinet/)
    expect(decisions).toMatch(/D-BANQUE/)
    expect(decisions).toContain('art. 18, II, al. 4')
    const j67 = entete.slice(entete.indexOf('Décisions du 17/11/2026'), entete.indexOf('🔴'))
    expect(j67).toMatch(/J67, R94 : .*C\. com\. R\. 814-41 \(lu sur Légifrance le 17\/11\/2026/)
    expect(j67).toMatch(/« en matière civile » est déduit, à confirmer/)
    // R. 811-28-2 parle du stage de la spécialité commerciale, pas de la nature de la mission.
    expect(j67).toMatch(/C\. com\. R\. 811-28-2 range ces actes dans le stage de la spécialité commerciale \(note du point 72\)/)
    expect(j67).toMatch(/n'est pas présenté comme imposé par la loi de 1965/)
    expect(j67).toMatch(/J67, R95 : .*informationsComptesMandat/)
    expect(entete).not.toMatch(/livre VIII, non lu/)
    const nonEtabli = entete.slice(entete.indexOf('🔴'))
    expect(nonEtabli).not.toMatch(/textes qui fondent le dépôt/)
    expect(nonEtabli).toMatch(
      /articulation entre le compte au nom de l'administrateur \(C\. com\. R\. 814-41\) et le compte séparé au nom du syndicat \(L\. 1965 art\. 18, II, al\. 3\)/,
    )
  })

  it('en-tête : le compte séparé du fonds de travaux est fondé sur L. 1965 art. 18, II, al. 4, pas sur l’art. 14-2-1', () => {
    const { texte: entete } = enTeteDuModule('comptes-bancaires')
    expect(entete).toMatch(/le fonds de travaux est déposé sur un compte séparé \(L\. 1965 art\. 18, II, al\. 4/)
    expect(entete).not.toMatch(/compte séparé \(L\. 1965 art\. 14-2-1\)/)
  })
})

describe('D-BANQUE — IBAN', () => {
  it('accepte un IBAN valide, avec ou sans espaces, en minuscules', () => {
    expect(validerIban(IBAN_A)).toBe(true)
    expect(validerIban(IBAN_B.replace(/ /g, '').toLowerCase())).toBe(true)
  })

  it('refuse une clé fausse, un format court ou vide', () => {
    expect(validerIban('FR76 3000 6000 0112 3456 7890 188')).toBe(false)
    expect(validerIban('FR76')).toBe(false)
    expect(validerIban('')).toBe(false)
  })
})

describe('seconde fiche active du même IBAN : refusée (réponse du référent métier du 28/11/2026, p858-07 A)', () => {
  const principal: FicheCompteIban = { id: 'B1', iban: 'FR7630006000011234567890189', actif: true, libelle: 'Compte principal', nature: 'courant' }
  const REFUS =
    'IBAN déjà enregistré sur un autre compte actif de la copropriété (« Compte principal ») : un IBAN désigne un seul compte. ' +
    'Modifier ce compte, ou le clôturer avant de créer une nouvelle fiche.'

  it('création : même IBAN qu’une fiche active, quels que soient les espaces et la casse : refusée, la fiche est nommée', () => {
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [principal])).toThrow(REFUS)
    expect(() => verifierIbanSansAutreFicheActive('fr7630006000011234567890189', [principal])).toThrow(REFUS)
    expect(() => verifierIbanSansAutreFicheActive(' fr76 3000 6000 0112 3456 7890 189 ', [{ ...principal, iban: 'FR76 3000 6000 0112 3456 7890 189' }])).toThrow(REFUS)
    // Fiche sans marque d'état : active (comme partout dans le domaine).
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [{ ...principal, actif: undefined }])).toThrow(REFUS)
  })

  it('fiche clôturée puis recréée : acceptée', () => {
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [{ ...principal, actif: false }])).not.toThrow()
    // Une fiche clôturée et une fiche active du même IBAN : la fiche active fait refuser.
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [{ ...principal, actif: false }, { ...principal, id: 'B2', libelle: 'Compte recréé' }])).toThrow(
      /« Compte recréé »/,
    )
  })

  it('autre IBAN, fiche sans IBAN, saisie sans IBAN : rien à refuser', () => {
    expect(() => verifierIbanSansAutreFicheActive(IBAN_B, [principal])).not.toThrow()
    expect(() => verifierIbanSansAutreFicheActive(null, [principal, { id: 'B2', iban: null, actif: true }])).not.toThrow()
    expect(() => verifierIbanSansAutreFicheActive('  ', [{ id: 'B2', iban: null, actif: true }, { id: 'B3', iban: '', actif: true }])).not.toThrow()
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [])).not.toThrow()
  })

  it('modification : la fiche elle-même ne compte pas ; son IBAN changé pour celui d’une autre fiche active : refusé', () => {
    const second: FicheCompteIban = { id: 'B2', iban: 'FR1420041010050500013M02606', actif: true, libelle: 'Compte travaux', nature: 'avance_travaux' }
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [principal, second], 'B1')).not.toThrow()
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [principal, second], 'B2')).toThrow(/^IBAN déjà enregistré sur un autre compte actif de la copropriété \(« Compte principal »\)/)
    expect(() => verifierIbanSansAutreFicheActive(IBAN_B, [principal, second], 'B2')).not.toThrow()
  })

  it('fin du message selon le geste (retour de la relecture du 28/11/2026) : à la création, modifier ou clôturer l’autre fiche ; à la modification, rien ne parle de créer une fiche', () => {
    const second: FicheCompteIban = { id: 'B2', iban: 'FR1420041010050500013M02606', actif: true, libelle: 'Compte travaux', nature: 'avance_travaux' }
    const message = (appel: () => void): string | null => {
      try {
        appel()
      } catch (erreur) {
        return erreur instanceof Error ? erreur.message : String(erreur)
      }
      return null
    }
    expect(message(() => verifierIbanSansAutreFicheActive(IBAN_A, [principal, second]))).toBe(REFUS)
    // « Modifier » du compte travaux, IBAN changé pour celui du compte principal : on ne crée rien, et « ce compte » serait ambigu.
    expect(message(() => verifierIbanSansAutreFicheActive(IBAN_A, [principal, second], 'B2'))).toBe(
      'IBAN déjà enregistré sur un autre compte actif de la copropriété (« Compte principal ») : un IBAN désigne un seul compte. ' +
        'Saisir un autre IBAN pour le compte modifié, ou clôturer d’abord « Compte principal ».',
    )
    // Autre fiche sans nom à citer.
    expect(message(() => verifierIbanSansAutreFicheActive(IBAN_A, [{ id: 'B1', iban: IBAN_A }, second], 'B2'))).toBe(
      'IBAN déjà enregistré sur un autre compte actif de la copropriété : un IBAN désigne un seul compte. ' +
        'Saisir un autre IBAN pour le compte modifié, ou clôturer d’abord l’autre compte.',
    )
    // Fiche modifiée absente de la liste reçue : c'est toujours une modification.
    expect(message(() => verifierIbanSansAutreFicheActive(IBAN_A, [principal], 'B9'))).toContain('Saisir un autre IBAN pour le compte modifié')
  })

  it('modification d’une fiche clôturée : jamais refusée (elle n’est pas active)', () => {
    const cloturee: FicheCompteIban = { id: 'B2', iban: 'FR1420041010050500013M02606', actif: false }
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [principal, cloturee], 'B2')).not.toThrow()
  })

  it('deux fiches actives du même IBAN déjà en base (écrites avant cette règle) : chacune reste modifiable tant que son IBAN ne change pas', () => {
    const double: FicheCompteIban = { ...principal, id: 'B2', libelle: 'Compte en double' }
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [principal, double], 'B2')).not.toThrow()
    expect(() => verifierIbanSansAutreFicheActive('fr76 3000 6000 0112 3456 7890 189', [principal, double], 'B1')).not.toThrow()
  })

  it('autreFicheActiveDuMemeIban : la fiche qui ferait refuser l’IBAN, ou aucune', () => {
    const double: FicheCompteIban = { ...principal, id: 'B2', libelle: 'Compte en double' }
    expect(autreFicheActiveDuMemeIban('fr76 3000 6000 0112 3456 7890 189', [principal])).toBe(principal)
    expect(autreFicheActiveDuMemeIban(IBAN_A, [principal], 'B9')).toBe(principal)
    expect(autreFicheActiveDuMemeIban(IBAN_A, [{ ...principal, actif: false }])).toBeUndefined()
    expect(autreFicheActiveDuMemeIban(IBAN_B, [principal])).toBeUndefined()
    expect(autreFicheActiveDuMemeIban(null, [{ id: 'B3', iban: null, actif: true }])).toBeUndefined()
    // IBAN inchangé : fiches en double d'avant la règle, chacune reste modifiable.
    expect(autreFicheActiveDuMemeIban(IBAN_A, [principal, double], 'B2')).toBeUndefined()
  })

  it('nom de la fiche citée : son libellé, à défaut le libellé de sa nature, à défaut rien', () => {
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [{ ...principal, libelle: ' ' }])).toThrow(
      'IBAN déjà enregistré sur un autre compte actif de la copropriété (« Compte courant au nom du syndicat ») : un IBAN désigne un seul compte.',
    )
    expect(() => verifierIbanSansAutreFicheActive(IBAN_A, [{ id: 'B1', iban: IBAN_A }])).toThrow(
      'IBAN déjà enregistré sur un autre compte actif de la copropriété : un IBAN désigne un seul compte.',
    )
  })
})

describe('D-BANQUE — contrôle des comptes d\'un mandat', () => {
  it('aucune anomalie quand les comptes requis par le mode et le fonds de travaux sont ouverts', () => {
    const anomalies = controlerComptesMandat({
      mode: 'banque_et_caisse_depots',
      fondsTravaux: true,
      comptes: [
        compte({ nature: 'courant' }),
        compte({ nature: 'caisse_depots', iban: null }),
        compte({ nature: 'fonds_travaux', iban: IBAN_B }),
      ],
    })
    expect(anomalies).toEqual([])
  })

  it('signale la nature requise par le mode et absente (un compte inactif ne compte pas)', () => {
    const anomalies = controlerComptesMandat({
      mode: 'caisse_depots',
      fondsTravaux: false,
      comptes: [compte({ nature: 'courant' }), compte({ nature: 'caisse_depots', actif: false })],
    })
    expect(anomalies.map((a) => a.code)).toEqual(['nature_manquante'])
    expect(anomalies[0].message).toMatch(/Caisse des dépôts/)
  })

  it('exige un compte de fonds de travaux distinct quand la copropriété en est dotée, fondement cité', () => {
    const anomalies = controlerComptesMandat({ mode: 'compte_separe_syndicat', fondsTravaux: true, comptes: [compte({})] })
    expect(anomalies).toHaveLength(1)
    expect(anomalies[0]).toMatchObject({ code: 'fonds_travaux_manquant', gravite: 'bloquant', fondement: 'L. 1965 art. 18, II, al. 4' })
  })

  it('refuse un fonds de travaux sur le même IBAN qu\'un autre compte du mandat', () => {
    const anomalies = controlerComptesMandat({
      mode: 'compte_separe_syndicat',
      fondsTravaux: true,
      comptes: [compte({ nature: 'courant' }), compte({ nature: 'fonds_travaux', iban: IBAN_A.replace(/ /g, '') })],
    })
    expect(anomalies.map((a) => a.code)).toEqual(['fonds_travaux_confondu'])
    expect(anomalies[0].fondement).toBe('L. 1965 art. 18, II, al. 4')
  })

  it('signale un IBAN invalide sans bloquer les autres contrôles', () => {
    const anomalies = controlerComptesMandat({
      mode: 'compte_separe_syndicat',
      fondsTravaux: false,
      comptes: [compte({ iban: 'FR76 3000 6000 0112 3456 7890 188' })],
    })
    expect(anomalies.map((a) => a.code)).toEqual(['iban_invalide'])
  })

  it('rappelle de solder un compte repris de l\'ancien gestionnaire — alerte de gestion, sans texte cité', () => {
    const anomalies = controlerComptesMandat({
      mode: 'compte_separe_syndicat',
      fondsTravaux: false,
      comptes: [compte({}), compte({ nature: 'repris_ancien_gestionnaire', iban: IBAN_B, soldeCentimes: 152_000 })],
    })
    expect(anomalies).toHaveLength(1)
    expect(anomalies[0]).toMatchObject({ code: 'compte_repris_a_solder', gravite: 'alerte' })
    expect(anomalies[0].fondement).toBeNull()
  })

  it('un compte repris soldé mais encore ouvert : rappel « clôturer » seul, sans texte cité (décision du 02/12/2026, #912 point 8)', () => {
    const anomalies = controlerComptesMandat({
      mode: 'compte_separe_syndicat',
      fondsTravaux: false,
      comptes: [compte({}), compte({ nature: 'repris_ancien_gestionnaire', iban: IBAN_B, soldeCentimes: 0 })],
    })
    expect(anomalies).toHaveLength(1)
    expect(anomalies[0]).toMatchObject({ code: 'compte_repris_a_cloturer', gravite: 'alerte', fondement: null })
  })

  it('un compte repris au solde inconnu (null), ou clôturé, ne déclenche rien', () => {
    for (const surcharge of [{ soldeCentimes: null }, { soldeCentimes: 152_000, actif: false }])
      expect(
        controlerComptesMandat({
          mode: 'compte_separe_syndicat',
          fondsTravaux: false,
          comptes: [compte({}), compte({ nature: 'repris_ancien_gestionnaire', iban: IBAN_B, ...surcharge })],
        }),
      ).toEqual([])
  })

  it('le mode centralisateur demande un sous-compte du cabinet, sans IBAN propre', () => {
    expect(
      controlerComptesMandat({
        mode: 'centralisateur_cabinet',
        fondsTravaux: false,
        comptes: [compte({ nature: 'sous_compte_centralisateur', iban: null })],
      }),
    ).toEqual([])
  })
})

describe('J67, R95 — compte à la Caisse des dépôts : une information, sans blocage', () => {
  it('compte actif à la Caisse des dépôts : une information ; aucune anomalie de plus', () => {
    const comptes = [compte({ nature: 'caisse_depots', iban: null }), compte({ nature: 'fonds_travaux', iban: null })]
    expect(controlerComptesMandat({ mode: 'caisse_depots', fondsTravaux: true, comptes })).toEqual([])
    const [information, ...autres] = informationsComptesMandat(comptes)
    expect(autres).toEqual([])
    expect(information).toMatchObject({ code: 'caisse_depots_articulation_non_etablie', fondement: 'C. com. R. 814-41 ; L. 1965 art. 18, II, al. 3' })
    expect(information.message).toMatch(/compte au nom de l'administrateur \(C\. com\. R\. 814-41\)/)
    expect(information.message).toMatch(/compte séparé au nom du syndicat \(L\. 1965 art\. 18, II, al\. 3\) : articulation non établie/)
    expect(information.message).not.toMatch(/bloqu|interdit|refus/i)
  })

  it('sans compte actif à la Caisse des dépôts : aucune information', () => {
    expect(informationsComptesMandat([compte({}), compte({ nature: 'caisse_depots', iban: null, actif: false })])).toEqual([])
  })
})

describe('J71 — comptes qui tiennent le fonds de travaux (virement-interne.ts, fonds-detenus.ts)', () => {
  it('compte séparé du fonds, compte repris qui le tenait, compte de placement réservé au fonds', () => {
    expect(estCompteDuFondsTravaux({ nature: 'fonds_travaux' })).toBe(true)
    expect(estCompteDuFondsTravaux({ nature: 'repris_ancien_gestionnaire', tenaitFondsTravaux: true })).toBe(true)
    expect(estCompteDuFondsTravaux({ nature: 'placement', reserveAuFondsTravaux: true })).toBe(true)
    for (const nature of ['placement', 'repris_ancien_gestionnaire', 'courant', 'caisse_depots'] as const)
      expect(estCompteDuFondsTravaux({ nature })).toBe(false)
  })

  it('chaque marque est réservée à sa nature', () => {
    expect(() => verifierMarquesFondsTravaux({ nature: 'courant', tenaitFondsTravaux: true }, 'Compte b-1')).toThrow(
      /Compte b-1 : seul un compte repris de l'ancien gestionnaire porte la mention « tenait le fonds de travaux »/,
    )
    expect(() => verifierMarquesFondsTravaux({ nature: 'fonds_travaux', reserveAuFondsTravaux: true }, 'Compte b-1')).toThrow(
      /Compte b-1 : seul un compte de placement porte la mention « réservé au fonds de travaux » \(J71\)/,
    )
    expect(() => verifierMarquesFondsTravaux({ nature: 'placement', reserveAuFondsTravaux: true }, 'Compte b-1')).not.toThrow()
  })
})

describe('J71 — le contrôle « fonds de travaux à ouvrir » reconnaît le compte qui tient le fonds', () => {
  const codes = (comptes: CompteBancaireMandat[]): string[] =>
    controlerComptesMandat({ mode: 'compte_separe_syndicat', fondsTravaux: true, comptes }).map((a) => a.code)
  const courant = compte({})
  const placement = (surcharge: Partial<CompteBancaireMandat> = {}): CompteBancaireMandat => compte({ nature: 'placement', iban: IBAN_B, ...surcharge })

  it('placement réservé au fonds, actif : il tient le fonds, aucun compte à ouvrir', () => {
    expect(codes([courant, placement({ reserveAuFondsTravaux: true })])).toEqual([])
  })

  it('placement sans la marque : le compte du fonds reste à ouvrir', () => {
    expect(codes([courant, placement()])).toEqual(['fonds_travaux_manquant'])
    expect(codes([courant, placement({ reserveAuFondsTravaux: false })])).toEqual(['fonds_travaux_manquant'])
  })

  it('placement réservé au fonds mais clôturé : il ne le tient plus, le compte du fonds est à ouvrir', () => {
    expect(codes([courant, placement({ reserveAuFondsTravaux: true, actif: false })])).toEqual(['fonds_travaux_manquant'])
  })

  // Provisoire, à faire trancher par le référent métier : le compte repris tient le fonds tant qu'il est actif (J71).
  // Solde non connu (null) : le rappel « compte repris à solder » (#912) n'est pas lancé, seul le contrôle du fonds parle.
  it('compte repris qui tenait le fonds, actif : il tient le fonds (J71), aucun compte à ouvrir tant qu’il n’est pas clôturé', () => {
    const repris = compte({ nature: 'repris_ancien_gestionnaire', iban: IBAN_B, tenaitFondsTravaux: true, soldeCentimes: null })
    expect(codes([courant, repris])).toEqual([])
    expect(codes([courant, { ...repris, actif: false }])).toEqual(['fonds_travaux_manquant'])
    expect(codes([courant, { ...repris, tenaitFondsTravaux: false }])).toEqual(['fonds_travaux_manquant'])
  })

  it('compte repris qui tenait le fonds, au solde connu : son rappel propre (#912), toujours aucun compte à ouvrir', () => {
    const repris = compte({ nature: 'repris_ancien_gestionnaire', iban: IBAN_B, tenaitFondsTravaux: true, soldeCentimes: 0 })
    expect(codes([courant, repris])).toEqual(['compte_repris_a_cloturer'])
    expect(codes([courant, { ...repris, soldeCentimes: 12_000 }])).toEqual(['compte_repris_a_solder'])
  })

  it('une marque portée par un compte d’une autre nature ne compte pas', () => {
    expect(codes([compte({ reserveAuFondsTravaux: true, tenaitFondsTravaux: true })])).toEqual(['fonds_travaux_manquant'])
  })

  it('contrôle « même IBAN » inchangé : il ne porte que sur le compte séparé du fonds (nature « fonds_travaux »)', () => {
    expect(codes([courant, placement({ iban: IBAN_A, reserveAuFondsTravaux: true })])).toEqual([])
    expect(codes([courant, compte({ nature: 'fonds_travaux', iban: IBAN_A })])).toEqual(['fonds_travaux_confondu'])
  })

  it('copropriété non dotée d’un fonds : rien n’est exigé, marques ou non', () => {
    expect(controlerComptesMandat({ mode: 'compte_separe_syndicat', fondsTravaux: false, comptes: [courant, placement()] })).toEqual([])
  })
})
