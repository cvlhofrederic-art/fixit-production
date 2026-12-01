import './fuseau-paris'
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { enTeteDuModule } from './en-tete-module'
import {
  evaluerFicheSinistre,
  valeursDepuisFiche,
  valeursNouvelleDeclaration,
  type ValeursFicheSinistre,
} from '@/components/administrateur-judiciaire/modules/technique/sinistres/formulaire-sinistre'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { enregistrerSinistre } from '@/lib/administrateur-judiciaire/db/sinistres'
import { jourSemaine } from '@/lib/administrateur-judiciaire/domain/dates'
import { controlerDelaiDeclaration } from '@/lib/administrateur-judiciaire/domain/declaration-sinistre'
import { controlerFicheSinistre, ficheDepuisEnregistrement } from '@/lib/administrateur-judiciaire/domain/fiche-sinistre'
import {
  creerSinistre,
  DELAIS_ASSURANCE_SINISTRE,
  erreursSaisieSinistre,
  reperesDelaisSinistre,
  type SaisieSinistre,
} from '@/lib/administrateur-judiciaire/domain/sinistres'
import { depuisSinistres } from '@/lib/administrateur-judiciaire/domain/suivi-a-faire'

/**
 * Date de publication au Journal officiel de l'arrêté de catastrophe naturelle, champ facultatif de la fiche sinistre
 * (décision du 30/11/2026, partie C, F54 ; écran : #759, point 9).
 * - Remplie : repère « publication + 30 jours » dans la déclaration (controlerDelaiDeclaration) et dans le suivi « à
 *   faire » (depuisSinistres), à la place des cinq jours ouvrés.
 * - Vide : l'élément « à déclarer » reste daté de la connaissance + cinq jours ouvrés, libellé « catastrophe naturelle :
 *   déclarer dès la connaissance (D. 125-6) ; date de l'arrêté à saisir » ; la synthèse garde « Pas de repère ».
 * Textes relus sur Légifrance le 01/12/2026 : C. assur. art. L. 125-2, al. 4 (en vigueur depuis le 28/05/2026, loi
 * n° 2026-403, art. 33) et art. D. 125-6 (en vigueur depuis le 01/01/2023, décret n° 2022-1737) : « dès qu'il en a
 * connaissance » et au plus tard trente jours après la publication de l'arrêté ; art. L. 125-1 (en vigueur depuis le
 * 01/01/2024) : arrêté interministériel publié au Journal officiel. Données fictives.
 */

const CATNAT = 'Catastrophes naturelles'
const A_SAISIR = "catastrophe naturelle : déclarer dès la connaissance (D. 125-6) ; date de l'arrêté à saisir"
const CONTRAT_PLUS_LONG =
  'délai du contrat plus long (60 jours ouvrés depuis la connaissance, soit le 22/01/2027) : le contrat peut accorder plus, à vérifier sur la police'

const saisie = (surcharge: Partial<SaisieSinistre> = {}): SaisieSinistre => ({
  coproprieteId: 'copro-1',
  type: CATNAT,
  phase: null,
  dateSurvenance: '2026-10-27',
  dateConnaissance: null,
  dateDeclaration: null,
  dateExpertise: null,
  dateRapport: null,
  dateReglement: null,
  dateCloture: null,
  partiesCommunesLesees: true,
  partiesCommunesResponsables: false,
  origine: 'Inondation par débordement',
  lieu: 'Sous-sol',
  dommages: 'Caves inondées',
  assurance: { compagnie: null, courtier: null, contrat: null, numeroSinistre: null },
  indemniteImmediateCentimes: 0,
  indemniteImmediateReglee: false,
  indemniteDiffereeCentimes: 0,
  indemniteDiffereeReglee: false,
  causesSupprimees: false,
  reparationsFaites: false,
  ...surcharge,
})

const fiche = (surcharge: Partial<SaisieSinistre> = {}) => creerSinistre(saisie(surcharge))
const identifie = (surcharge: Partial<SaisieSinistre> = {}) => ({ id: 'sin-1', fiche: fiche(surcharge) })
const AUJOURDHUI = '2026-11-20'

describe('F54 — champ facultatif de la fiche : date de publication de l’arrêté', () => {
  it('absent de la saisie : null sur la fiche, les saisies antérieures restent valides', () => {
    expect(erreursSaisieSinistre(saisie())).toEqual([])
    expect(fiche().datePublicationArreteCatNat).toBeNull()
    expect(fiche({ type: 'Dégât des eaux' }).datePublicationArreteCatNat).toBeNull()
  })

  it('saisi : gardé tel quel ; mal formé : refusé', () => {
    expect(fiche({ datePublicationArreteCatNat: '2026-11-02' }).datePublicationArreteCatNat).toBe('2026-11-02')
    expect(fiche({ datePublicationArreteCatNat: null }).datePublicationArreteCatNat).toBeNull()
    expect(() => fiche({ datePublicationArreteCatNat: '02/11/2026' })).toThrow(/datePublicationArreteCatNat/)
    expect(erreursSaisieSinistre(saisie({ datePublicationArreteCatNat: '2026-02-30' }))).toHaveLength(1)
  })

  it('le délai de trente jours est un paramètre du domaine, avec les autres délais du code des assurances', () => {
    expect(DELAIS_ASSURANCE_SINISTRE.declarationCatastropheNaturelleJours).toBe(30)
  })
})

describe('F54 — repères de délais (reperesDelaisSinistre)', () => {
  it('date remplie : publication + 30 jours calendaires, à la place des cinq jours ouvrés, sans « à confirmer »', () => {
    const reperes = reperesDelaisSinistre(fiche({ datePublicationArreteCatNat: '2026-11-02' }))
    expect(reperes).toMatchObject({
      publicationArrete: '2026-11-02',
      declarationAuPlusTard: '2026-12-02',
      declarationAConfirmer: null,
      desLaConnaissance: false,
      delaiDuContrat: false,
      volPossible: false,
      declarationTardive: false,
      justificationDeclaration:
        "Publication de l'arrêté du 02/11/2026 + 30 jours calendaires, comptés du lendemain, sans report (C. assur. art. L. 125-2 et D. 125-6) : repère au 02/12/2026.",
      // La prescription ne change pas : deux ans depuis la survenance.
      prescription: '2028-10-27',
      prescriptionAConfirmer: null,
    })
    expect(reperes?.fondements).toEqual(['C. assur. art. L. 125-2', 'C. assur. art. D. 125-6', 'C. assur. art. L. 114-1'])
  })

  it('date remplie : le 30e jour n’est pas reporté (J67, R55), même un samedi', () => {
    const reperes = reperesDelaisSinistre(fiche({ datePublicationArreteCatNat: '2026-11-05' }))
    expect(reperes?.declarationAuPlusTard).toBe('2026-12-05')
    expect(jourSemaine('2026-12-05')).toBe(6)
  })

  it('date remplie : le délai du contrat ne déplace pas le repère ; une déclaration postérieure est tardive', () => {
    const avecContrat = reperesDelaisSinistre(fiche({ datePublicationArreteCatNat: '2026-11-02' }), { delaiContratJoursOuvres: 60 })
    expect(avecContrat).toMatchObject({ declarationAuPlusTard: '2026-12-02', delaiDuContrat: false })
    expect(reperesDelaisSinistre(fiche({ datePublicationArreteCatNat: '2026-11-02', dateDeclaration: '2026-12-03' }))?.declarationTardive).toBe(true)
    expect(reperesDelaisSinistre(fiche({ datePublicationArreteCatNat: '2026-11-02', dateDeclaration: '2026-12-02' }))?.declarationTardive).toBe(false)
  })

  // Relecture du 01/12/2026 : « nonobstant toute stipulation contraire » (L. 125-2, al. 4) protège l'assuré ; qu'une
  // clause plus favorable reste valable n'est pas vérifié. Le repère du texte est gardé (le plus tôt), jamais en silence.
  it('date remplie, délai du contrat qui mène plus loin que publication + 30 jours : repère gardé, « à confirmer »', () => {
    // Connaissance du mardi 27/10/2026 + 60 jours ouvrés (11/11, 25/12 et 01/01 fériés) : vendredi 22/01/2027.
    const avecContrat = reperesDelaisSinistre(fiche({ datePublicationArreteCatNat: '2026-11-02' }), { delaiContratJoursOuvres: 60 })
    expect(avecContrat).toMatchObject({
      publicationArrete: '2026-11-02',
      declarationAuPlusTard: '2026-12-02',
      delaiDuContrat: false,
      declarationAConfirmer: CONTRAT_PLUS_LONG,
      prescriptionAConfirmer: null,
    })
    // Même justification du repère : la raison s'ajoute, elle ne remplace rien.
    expect(avecContrat?.justificationDeclaration).toBe(
      reperesDelaisSinistre(fiche({ datePublicationArreteCatNat: '2026-11-02' }))?.justificationDeclaration,
    )
  })

  it('date remplie, délai du contrat qui ne dépasse pas publication + 30 jours, ou non saisi : aucune raison « à confirmer »', () => {
    const publie = fiche({ datePublicationArreteCatNat: '2026-11-02' })
    // 25 jours ouvrés depuis le 27/10/2026 : mercredi 02/12/2026, le jour même du repère ; 26 : le lendemain.
    for (const delaiContratJoursOuvres of [undefined, 0, 5, 25])
      expect(reperesDelaisSinistre(publie, { delaiContratJoursOuvres })).toMatchObject({ declarationAuPlusTard: '2026-12-02', declarationAConfirmer: null })
    expect(reperesDelaisSinistre(publie, { delaiContratJoursOuvres: 26 })?.declarationAConfirmer).toBe(
      'délai du contrat plus long (26 jours ouvrés depuis la connaissance, soit le 03/12/2026) : le contrat peut accorder plus, à vérifier sur la police',
    )
  })

  it('date remplie : pas de délai en jours ouvrés (repère en jours calendaires) ; date vide ou à corriger : cinq jours ouvrés', () => {
    const publie = fiche({ datePublicationArreteCatNat: '2026-11-02' })
    expect(reperesDelaisSinistre(publie)?.delaiDeclarationJoursOuvres).toBeNull()
    expect(reperesDelaisSinistre(publie, { delaiContratJoursOuvres: 60 })?.delaiDeclarationJoursOuvres).toBeNull()
    expect(reperesDelaisSinistre(fiche())?.delaiDeclarationJoursOuvres).toBe(5)
    expect(reperesDelaisSinistre(fiche({ datePublicationArreteCatNat: '9999-12-15' }))?.delaiDeclarationJoursOuvres).toBe(5)
  })

  it('date vide : connaissance + cinq jours ouvrés, « à confirmer », libellé de la décision', () => {
    const reperes = reperesDelaisSinistre(fiche())
    expect(reperes).toMatchObject({
      publicationArrete: null,
      declarationAuPlusTard: '2026-11-03',
      declarationAConfirmer: A_SAISIR,
      prescriptionAConfirmer: null,
    })
    expect(reperes?.justificationDeclaration).toMatch(/^Connaissance du 27\/10\/2026 \+ 5 jours ouvrés/)
  })

  it('date d’une année improbable (faute de frappe) : jamais de calcul, repli sur la connaissance, date à corriger', () => {
    for (const datePublicationArreteCatNat of ['9999-12-15', '0202-11-02']) {
      const reperes = reperesDelaisSinistre(fiche({ datePublicationArreteCatNat }))
      expect(reperes).toMatchObject({
        publicationArrete: null,
        declarationAuPlusTard: '2026-11-03',
        declarationAConfirmer: "catastrophe naturelle : déclarer dès la connaissance (D. 125-6) ; date de l'arrêté à corriger (année improbable)",
      })
    }
  })

  it('autre type : une date d’arrêté portée par la ligne est sans effet', () => {
    const autre = reperesDelaisSinistre(fiche({ type: 'Dégât des eaux', datePublicationArreteCatNat: '2026-11-02' }))
    expect(autre).toMatchObject({ publicationArrete: null, declarationAuPlusTard: '2026-11-03', declarationAConfirmer: null })
    expect(autre?.fondements).toEqual(['C. assur. art. L. 113-2', 'C. assur. art. L. 114-1'])
  })
})

describe('F54 — contrôle du délai de déclaration (controlerDelaiDeclaration)', () => {
  it('lit la date de la fiche : repère « publication + 30 jours »', () => {
    const resultat = controlerDelaiDeclaration(identifie({ datePublicationArreteCatNat: '2026-11-02' }), [], { aujourdhui: AUJOURDHUI })
    expect(resultat).toMatchObject({
      etat: 'a_declarer',
      declarationAuPlusTard: '2026-12-02',
      delai: { jours: 30, unite: 'jours' },
      fondements: ['C. assur. art. L. 125-2', 'C. assur. art. D. 125-6'],
      message: 'Sinistre à déclarer, repère indicatif au 02/12/2026.',
    })
  })

  it('le délai du contrat ne change ni le repère ni son délai : trente jours calendaires, jamais « jours ouvrés »', () => {
    const sinistre = identifie({ datePublicationArreteCatNat: '2026-11-02' })
    for (const delaiContratJoursOuvres of [undefined, 10, 60])
      expect(controlerDelaiDeclaration(sinistre, [], { aujourdhui: AUJOURDHUI, delaiContratJoursOuvres })).toMatchObject({
        declarationAuPlusTard: '2026-12-02',
        delai: { jours: 30, unite: 'jours' },
      })
  })

  it('même repère que reperesDelaisSinistre : la synthèse peut afficher sa justification', () => {
    for (const datePublicationArreteCatNat of ['2026-11-02', '2026-11-05']) {
      const sinistre = identifie({ datePublicationArreteCatNat })
      expect(controlerDelaiDeclaration(sinistre, [], { aujourdhui: AUJOURDHUI }).declarationAuPlusTard).toBe(
        reperesDelaisSinistre(sinistre.fiche)?.declarationAuPlusTard,
      )
    }
  })

  it('l’option de l’appelant prime sur la fiche ; sans l’une ni l’autre : pas de repère', () => {
    const sinistre = identifie({ datePublicationArreteCatNat: '2026-11-02' })
    expect(controlerDelaiDeclaration(sinistre, [], { aujourdhui: AUJOURDHUI, datePublicationArrete: '2026-11-10' }).declarationAuPlusTard).toBe('2026-12-10')
    expect(controlerDelaiDeclaration(sinistre, [], { aujourdhui: AUJOURDHUI, datePublicationArrete: null }).declarationAuPlusTard).toBe('2026-12-02')
    expect(controlerDelaiDeclaration(identifie(), [], { aujourdhui: AUJOURDHUI })).toMatchObject({
      etat: 'sans_repere',
      declarationAuPlusTard: null,
      message:
        "Catastrophe naturelle : le délai de trente jours court de la publication de l'arrêté interministériel, date non renseignée. Pas de repère.",
    })
  })

  it('déclaration faite avant la publication de l’arrêté : dans le repère', () => {
    const resultat = controlerDelaiDeclaration(identifie({ dateDeclaration: '2026-10-29', datePublicationArreteCatNat: '2026-11-02' }), [], {
      aujourdhui: AUJOURDHUI,
    })
    expect(resultat).toMatchObject({ etat: 'dans_le_delai', retardJours: 0 })
  })

  it('date de la fiche d’une année improbable : « sans repère », la date est à corriger, rien ne lève', () => {
    const resultat = controlerDelaiDeclaration(identifie({ datePublicationArreteCatNat: '9999-12-15' }), [], { aujourdhui: AUJOURDHUI })
    expect(resultat).toMatchObject({ etat: 'sans_repere', declarationAuPlusTard: null })
    expect(resultat.message).toBe(
      "Publication de l'arrêté datée du 15/12/9999 : année improbable (faute de frappe ?). Pas de repère : corriger la date.",
    )
  })

  it('autre type : la date d’arrêté de la fiche est sans effet', () => {
    const resultat = controlerDelaiDeclaration(identifie({ type: 'Dégât des eaux', datePublicationArreteCatNat: '2026-11-02' }), [], {
      aujourdhui: AUJOURDHUI,
    })
    expect(resultat).toMatchObject({ declarationAuPlusTard: '2026-11-03', delai: { jours: 5, unite: 'jours_ouvres' } })
  })
})

describe('F54 — suivi « à faire » (depuisSinistres)', () => {
  const aDeclarer = (surcharge: Partial<SaisieSinistre> = {}) =>
    depuisSinistres([{ id: 'S', mandatId: 'M1', libelle: 'Sinistre', fiche: fiche(surcharge) }]).find((element) => element.nature === 'a_declarer')

  it('date remplie : élément daté de publication + 30 jours, sans marque « à confirmer »', () => {
    expect(aDeclarer({ datePublicationArreteCatNat: '2026-11-02' })).toMatchObject({
      date: '2026-12-02',
      aConfirmer: false,
      libelle:
        "Sinistre — à déclarer au plus tard le 02/12/2026 (30 jours après la publication de l'arrêté du 02/11/2026 ; C. assur. art. L. 125-2 et D. 125-6)",
    })
  })

  it('date remplie, délai du contrat plus long : même date, marque « à confirmer », « le contrat peut accorder plus »', () => {
    const [element] = depuisSinistres([
      { id: 'S', mandatId: 'M1', libelle: 'Sinistre', fiche: fiche({ datePublicationArreteCatNat: '2026-11-02' }), delaiContratJoursOuvres: 60 },
    ])
    expect(element).toMatchObject({
      nature: 'a_declarer',
      date: '2026-12-02',
      aConfirmer: true,
      libelle:
        "Sinistre — à déclarer au plus tard le 02/12/2026 (30 jours après la publication de l'arrêté du 02/11/2026 ; C. assur. art. L. 125-2 et D. 125-6)" +
        ` — à confirmer, ${CONTRAT_PLUS_LONG}`,
    })
  })

  it('date remplie, délai du contrat plus court : libellé et date inchangés, sans marque', () => {
    const [element] = depuisSinistres([
      { id: 'S', mandatId: 'M1', libelle: 'Sinistre', fiche: fiche({ datePublicationArreteCatNat: '2026-11-02' }), delaiContratJoursOuvres: 10 },
    ])
    expect(element).toEqual(aDeclarer({ datePublicationArreteCatNat: '2026-11-02' }))
    expect(element).toMatchObject({ date: '2026-12-02', aConfirmer: false })
  })

  it('date vide : connaissance + cinq jours ouvrés, « à confirmer », libellé « date de l’arrêté à saisir »', () => {
    expect(aDeclarer()).toMatchObject({
      date: '2026-11-03',
      aConfirmer: true,
      libelle: `Sinistre — repère de déclaration du 03/11/2026 à confirmer, ${A_SAISIR}`,
    })
  })

  it('date remplie, phase saisie qui suit la déclaration : « à vérifier » gardé', () => {
    expect(aDeclarer({ datePublicationArreteCatNat: '2026-11-02', phase: 'Relances' })?.libelle).toMatch(
      /C\. assur\. art\. L\. 125-2 et D\. 125-6\) — déclaration non datée \(phase « Relances »\) : à vérifier$/,
    )
  })

  it('déclaré : plus d’élément « à déclarer » ; la prescription reste, sans marque', () => {
    const elements = depuisSinistres([
      { id: 'S', mandatId: 'M1', libelle: 'Sinistre', fiche: fiche({ dateDeclaration: '2026-11-10', datePublicationArreteCatNat: '2026-11-02' }) },
    ])
    expect(elements.map((element) => element.nature)).toEqual(['prescription'])
    expect(elements[0]).toMatchObject({ date: '2028-10-27', aConfirmer: false })
  })
})

describe('F54 — contrôles de la fiche (controlerFicheSinistre)', () => {
  const anomalies = (surcharge: Partial<SaisieSinistre>) =>
    controlerFicheSinistre(fiche(surcharge), { aujourdhui: AUJOURDHUI }).filter((anomalie) => anomalie.champ === 'datePublicationArreteCatNat')

  it('date plausible ou vide : aucune anomalie', () => {
    expect(anomalies({ datePublicationArreteCatNat: '2026-11-02' })).toEqual([])
    expect(anomalies({})).toEqual([])
  })

  it('année improbable (faute de frappe) : bloquant, comme les autres dates de la fiche', () => {
    expect(anomalies({ datePublicationArreteCatNat: '9999-12-15' })).toEqual([
      {
        champ: 'datePublicationArreteCatNat',
        niveau: 'bloquant',
        message: "Publication de l'arrêté datée du 15/12/9999 : année improbable (faute de frappe ?).",
      },
    ])
  })

  it('publication datée après aujourd’hui : alerte, enregistrement possible', () => {
    const [anomalie] = anomalies({ datePublicationArreteCatNat: '2026-11-25' })
    expect(anomalie).toMatchObject({ niveau: 'alerte' })
    expect(anomalie.message).toMatch(/^Publication de l'arrêté datée du 25\/11\/2026/)
  })
})

describe('F54 — relecture d’une ligne de la base (ficheDepuisEnregistrement)', () => {
  const ligne = { coproprieteId: 'C1', type: CATNAT, dateSurvenance: '2026-10-27' } as const

  it('ligne antérieure au champ : null ; ligne qui le porte : relu', () => {
    expect(ficheDepuisEnregistrement(ligne)?.datePublicationArreteCatNat).toBeNull()
    expect(ficheDepuisEnregistrement({ ...ligne, datePublicationArreteCatNat: '2026-11-02' })?.datePublicationArreteCatNat).toBe('2026-11-02')
  })

  it('champ d’un type inattendu ou mal formé : ligne illisible, jamais d’exception', () => {
    expect(ficheDepuisEnregistrement({ ...ligne, datePublicationArreteCatNat: 20261102 as never })).toBeNull()
    expect(ficheDepuisEnregistrement({ ...ligne, datePublicationArreteCatNat: '02/11/2026' })).toBeNull()
  })
})

describe('F54 — formulaire de la fiche (valeurs et saisie)', () => {
  const declaration = (surcharge: Partial<ValeursFicheSinistre> = {}): ValeursFicheSinistre => ({
    ...valeursNouvelleDeclaration({ coproprieteId: 'C1', mandatId: '', numero: 'RT.00010', aujourdhui: AUJOURDHUI }),
    type: CATNAT,
    dateSurvenance: '2026-10-27',
    ...surcharge,
  })

  it('nouvelle déclaration : champ vide ; fiche existante : sa date', () => {
    expect(declaration().datePublicationArreteCatNat).toBe('')
    expect(valeursDepuisFiche(fiche({ datePublicationArreteCatNat: '2026-11-02' })).datePublicationArreteCatNat).toBe('2026-11-02')
    expect(valeursDepuisFiche(fiche()).datePublicationArreteCatNat).toBe('')
  })

  it('catastrophe naturelle : la date saisie part dans la saisie ; vide : null', () => {
    const evaluation = evaluerFicheSinistre(declaration({ datePublicationArreteCatNat: '2026-11-02' }), { aujourdhui: AUJOURDHUI })
    expect(evaluation.saisie?.datePublicationArreteCatNat).toBe('2026-11-02')
    expect(evaluation.fiche?.datePublicationArreteCatNat).toBe('2026-11-02')
    expect(evaluerFicheSinistre(declaration(), { aujourdhui: AUJOURDHUI }).saisie?.datePublicationArreteCatNat).toBeNull()
  })

  it('autre type : le champ, masqué, n’est pas enregistré', () => {
    const evaluation = evaluerFicheSinistre(declaration({ type: 'Dégât des eaux', datePublicationArreteCatNat: '2026-11-02' }), {
      aujourdhui: AUJOURDHUI,
    })
    expect(evaluation.saisie).not.toBeNull()
    expect(evaluation.saisie?.datePublicationArreteCatNat).toBeNull()
  })

  it('année improbable : l’enregistrement est refusé, l’erreur est rattachée au champ', () => {
    const evaluation = evaluerFicheSinistre(declaration({ datePublicationArreteCatNat: '9999-12-15' }), { aujourdhui: AUJOURDHUI })
    expect(evaluation.saisie).toBeNull()
    expect(evaluation.erreursChamps.datePublicationArreteCatNat).toMatch(/année improbable/)
    // La fiche reste lue : la synthèse s'affiche, sans repère.
    expect(evaluation.fiche).not.toBeNull()
  })
})

describe('F54 — enregistrement dans la table « sinistres », sans changement de schéma', () => {
  beforeEach(async () => {
    await viderBaseLocale()
    useDonneesStore.setState({ sinistres: [] })
  })

  it('la date est écrite dans la ligne, relue telle quelle, puis effacée par une modification', async () => {
    const cree = await enregistrerSinistre(saisie({ coproprieteId: 'C1', datePublicationArreteCatNat: '2026-11-02' }), { aujourdhui: AUJOURDHUI })
    const [ligne] = await ajDb.sinistres.toArray()
    expect(ligne).toMatchObject({ id: cree.id, type: CATNAT, datePublicationArreteCatNat: '2026-11-02' })
    expect(ficheDepuisEnregistrement(ligne as never)?.datePublicationArreteCatNat).toBe('2026-11-02')
    await enregistrerSinistre(saisie({ coproprieteId: 'C1', datePublicationArreteCatNat: null }), { id: cree.id, aujourdhui: AUJOURDHUI })
    expect((await ajDb.sinistres.get(cree.id))?.datePublicationArreteCatNat).toBeNull()
  })

  it('le champ n’est pas indexé : aucune nouvelle version de la base locale', () => {
    expect(ajDb.sinistres.schema.indexes.map((index) => index.name)).toEqual(['coproprieteId'])
  })
})

describe('F54 — en-têtes des modules : question fermée, décision citée', () => {
  it('declaration-sinistre.ts : la question de la date de l’arrêté n’est plus ouverte', () => {
    const { texte } = enTeteDuModule('declaration-sinistre')
    const questions = texte.slice(texte.indexOf('🔴 Questions'))
    expect(questions).not.toMatch(/la date de publication de l'arrêté doit-elle devenir un champ de la fiche sinistre/)
    expect(questions).toMatch(/Phase saisie sans date de déclaration/)
    expect(texte).toContain('Décision du 30/11/2026 (partie C, F54 ; écran : #759, point 9)')
    expect(texte).toMatch(/datePublicationArreteCatNat/)
  })

  it('sinistres.ts : la règle propre de la catastrophe naturelle est citée avec ses textes', () => {
    const { texte } = enTeteDuModule('sinistres')
    expect(texte).toContain('Décision du 30/11/2026 (partie C, F54 ; écran : #759, point 9)')
    const decision = texte.slice(texte.indexOf('Décision du 30/11/2026 (partie C, F54 ;'))
    expect(decision).toContain('L. 125-2')
    expect(decision).toContain('D. 125-6')
    expect(decision).toMatch(/relus sur Légifrance le 01\/12\/2026/)
  })
})
