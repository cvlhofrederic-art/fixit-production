import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  alertesAResilier,
  caseExploitantEauAProposer,
  elementsSuiviAResilier,
  fusionnerSuiviAResilier,
  type ContratAResilier,
} from '@/lib/administrateur-judiciaire/domain/contrats-a-resilier'
import type { FacturationContrat } from '@/lib/administrateur-judiciaire/domain/contrats-facturation'
import {
  depuisContrats,
  reglageParDefaut,
  sansDateDeResiliation,
  selectionnerAFaire,
  type ReglageSuivi,
} from '@/lib/administrateur-judiciaire/domain/suivi-a-faire'
import { enTeteDuModule } from './en-tete-module'

/**
 * Marque « À résilier » d'un contrat (point 34 du bilan 2 ; Gestéam, tranche 33 : case « À résilier », Préavis, Limite,
 * Tacite, bouton Résilier + date). Droit relu sur Légifrance le 29/10/2026 : C. consom. art. L. 215-1 (information écrite
 * du prestataire trois mois au plus tôt et un mois au plus tard avant la date limite ; à défaut, résiliation gratuite à
 * tout moment à compter de la reconduction), L. 215-3 (non-professionnels), L. 215-5 (assurances exclues) ; C. assur.
 * art. L. 113-12 (résiliation annuelle, au moins deux mois avant l'échéance), L. 113-15 (reconduction tacite d'un an au
 * plus) ; C. civ. art. 1211, 1212, 1214, 1215.
 */

const facturation = (surcharge: Partial<FacturationContrat> = {}): FacturationContrat => ({
  dateEffet: '2024-01-01',
  dureeMois: 12,
  tacite: true,
  preavisMois: 3,
  prixOrigineTtcCentimes: null,
  prixDernierTtcCentimes: null,
  montantAlerteCentimes: null,
  indice: null,
  periodiciteFacturesMois: null,
  derniereFacture: null,
  retardFactureJours: null,
  codification: null,
  ...surcharge,
})

const contrat = (surcharge: Partial<ContratAResilier> = {}): ContratAResilier => ({
  id: 'ctr-1',
  mandatId: 'm-1',
  libelle: 'Maintenance ascenseur',
  statut: 'En cours',
  type: 'Maintenance',
  aResilier: true,
  resiliationNotifieeLe: null,
  // Information du prestataire reçue pour la dernière reconduction (limite du 2025-10-01).
  informationsRecues: ['2025-08-15'],
  facturation: facturation(),
  ...surcharge,
})

const INFORME_2025_2026 = ['2025-08-15', '2026-08-01']

describe('contrats retenus', () => {
  it('seulement les contrats marqués, en cours, hors contrat de travail', () => {
    expect(alertesAResilier([contrat({ aResilier: false }), contrat({ aResilier: undefined })], '2026-09-05')).toEqual([])
    expect(alertesAResilier([contrat({ statut: 'Résilié' }), contrat({ statut: 'Plus géré' })], '2026-09-05')).toEqual([])
    expect(alertesAResilier([contrat({ type: 'Contrat de travail' })], '2026-09-05')).toEqual([])
    expect(alertesAResilier([contrat({ statut: undefined })], '2026-09-05')).toHaveLength(1)
  })

  it('refuse une date invalide', () => {
    expect(() => alertesAResilier([contrat()], '05/09/2026')).toThrow(/AAAA-MM-JJ/)
    expect(() => alertesAResilier([contrat({ resiliationNotifieeLe: '2026-13-01' })], '2026-09-05')).toThrow(/AAAA-MM-JJ/)
    expect(() => alertesAResilier([contrat({ informationsRecues: ['x'] })], '2026-09-05')).toThrow(/AAAA-MM-JJ/)
  })
})

describe('reconduction tacite', () => {
  it('avant la limite : à faire 30 jours avant (réglable), limite = terme − préavis', () => {
    expect(alertesAResilier([contrat()], '2026-09-05')).toMatchObject([
      { contratId: 'ctr-1', etat: 'avant_limite', aAgirLe: '2026-09-01', dateLimite: '2026-10-01', terme: '2027-01-01', aConfirmer: false },
    ])
    expect(alertesAResilier([contrat()], '2026-09-05', { anticipationJours: 60 })[0].aAgirLe).toBe('2026-08-02')
  })

  it('limite dépassée et information reçue : prochaine limite, à préparer 30 jours avant', () => {
    expect(alertesAResilier([contrat({ informationsRecues: INFORME_2025_2026 })], '2026-10-15')).toMatchObject([
      { etat: 'limite_depassee', dateLimite: '2026-10-01', terme: '2027-01-01', prochaineLimite: '2027-10-01', aAgirLe: '2027-09-01', aConfirmer: false },
    ])
  })

  it('limite dépassée sans information conforme : résiliation gratuite dès la reconduction (L. 215-1, à confirmer)', () => {
    const [alerte] = alertesAResilier([contrat()], '2026-10-15')
    expect(alerte).toMatchObject({ etat: 'limite_depassee', aAgirLe: '2027-01-01', prochaineLimite: '2027-10-01', aConfirmer: true, fondement: 'C. consom. art. L. 215-1, L. 215-3' })
    expect(alerte.message).toMatch(/résiliation gratuite possible à tout moment dès la reconduction du 01\/01\/2027/)
  })

  it('reconduit sans information conforme : résiliable à tout moment (à confirmer pour un syndicat)', () => {
    // Aucune information, ou information hors de la fenêtre (moins d'un mois, ou plus de trois mois, avant la limite du 2025-10-01).
    for (const informationsRecues of [[], ['2025-09-15'], ['2025-06-01']])
      expect(alertesAResilier([contrat({ informationsRecues })], '2026-09-05')).toMatchObject([
        { etat: 'resiliable_a_tout_moment', aAgirLe: '2026-09-05', aConfirmer: true, fondement: 'C. consom. art. L. 215-1, L. 215-3' },
      ])
  })

  it('information non renseignée : aucune faculté supposée, le message le signale', () => {
    const [alerte] = alertesAResilier([contrat({ informationsRecues: null })], '2026-09-05')
    expect(alerte).toMatchObject({ etat: 'avant_limite' })
    expect(alerte.message).toMatch(/information du prestataire non renseignée/i)
  })

  it('première période pas encore reconduite : pas de faculté', () => {
    expect(alertesAResilier([contrat({ informationsRecues: [], facturation: facturation({ dateEffet: '2026-03-01' }) })], '2026-09-05')).toMatchObject([
      { etat: 'avant_limite', dateLimite: '2026-12-01', terme: '2027-03-01' },
    ])
  })

  it('préavis au moins égal à la période : la prochaine limite atteignable, jamais une limite déjà passée', () => {
    const mensuel = contrat({ informationsRecues: null, facturation: facturation({ dateEffet: '2026-01-01', dureeMois: 1, preavisMois: 2 }) })
    expect(alertesAResilier([mensuel], '2026-09-05')).toMatchObject([{ etat: 'avant_limite', dateLimite: '2026-10-01', terme: '2026-12-01', aAgirLe: '2026-09-01' }])
  })
})

describe('résiliation déjà envoyée', () => {
  it('à temps : fin au terme, statut à mettre à jour', () => {
    expect(alertesAResilier([contrat({ resiliationNotifieeLe: '2026-09-20' })], '2026-10-15')).toMatchObject([
      { etat: 'resiliation_envoyee', terme: '2027-01-01', aAgirLe: '2027-01-01', dateLimite: '2026-10-01', aConfirmer: false },
    ])
  })

  it('après la limite, information reçue : effet au premier terme dont la limite n’était pas passée', () => {
    expect(alertesAResilier([contrat({ resiliationNotifieeLe: '2026-10-10', informationsRecues: INFORME_2025_2026 })], '2026-10-15')).toMatchObject([
      { etat: 'resiliation_tardive', terme: '2028-01-01', aAgirLe: '2026-10-15', aConfirmer: false },
    ])
  })

  it('après la limite, sans information pour cette limite : à renouveler dès la reconduction (L. 215-1, à confirmer)', () => {
    const [alerte] = alertesAResilier([contrat({ resiliationNotifieeLe: '2026-10-10' })], '2026-10-15')
    expect(alerte).toMatchObject({ etat: 'resiliation_tardive', aAgirLe: '2027-01-01', terme: '2028-01-01', aConfirmer: true, fondement: 'C. consom. art. L. 215-1, L. 215-3' })
  })

  it('après la limite, faculté de L. 215-1 déjà ouverte : valable dès réception si elle s’applique (à confirmer)', () => {
    expect(alertesAResilier([contrat({ resiliationNotifieeLe: '2026-10-10', informationsRecues: [] })], '2026-10-15')).toMatchObject([
      { etat: 'resiliation_par_faculte', aConfirmer: true, terme: '2028-01-01' },
    ])
  })

  it('avant la limite mais contrat déjà reconduit sans information : la faculté de L. 215-1 prime (à confirmer)', () => {
    const reconduit = contrat({ informationsRecues: [], resiliationNotifieeLe: '2026-03-01', facturation: facturation({ dateEffet: '2025-01-01' }) })
    expect(alertesAResilier([reconduit], '2026-03-05')).toMatchObject([{ etat: 'resiliation_par_faculte', aConfirmer: true, fondement: 'C. consom. art. L. 215-1, L. 215-3' }])
  })

  it('contrat poursuivi après son terme, sans reconduction tacite : effet au terme du préavis (C. civ. art. 1211)', () => {
    const poursuivi = contrat({ resiliationNotifieeLe: '2026-09-01', facturation: facturation({ tacite: false, dateEffet: '2024-01-01' }) })
    expect(alertesAResilier([poursuivi], '2026-10-15')).toMatchObject([
      { etat: 'resiliation_envoyee', terme: '2026-12-01', aAgirLe: '2026-12-01', aConfirmer: true, fondement: 'C. civ. art. 1211' },
    ])
    const sansPreavis = contrat({ resiliationNotifieeLe: '2026-09-01', facturation: facturation({ tacite: false, dateEffet: '2024-01-01', preavisMois: 0 }) })
    const [delai] = alertesAResilier([sansPreavis], '2026-10-15')
    expect(delai).toMatchObject({ etat: 'resiliation_envoyee', terme: null, aAgirLe: '2026-10-15' })
    expect(delai.message).toMatch(/délai raisonnable, à apprécier/)
  })

  it('contrat sans reconduction tacite résilié avant son terme : fin au terme, jamais avant (C. civ. art. 1212)', () => {
    for (const [envoi, preavisMois] of [['2026-03-01', 1], ['2026-05-15', 3]] as const) {
      const cdd = contrat({ resiliationNotifieeLe: envoi, facturation: facturation({ tacite: false, dateEffet: '2025-06-01', preavisMois }) })
      expect(alertesAResilier([cdd], '2026-07-05')).toMatchObject([{ etat: 'resiliation_envoyee', terme: '2026-06-01', aAgirLe: '2026-07-05', aConfirmer: false, fondement: 'C. civ. art. 1212' }])
    }
  })
})

describe('type du contrat', () => {
  it('type absent : règles des prestations de services appliquées sous réserve', () => {
    const [alerte] = alertesAResilier([contrat({ type: undefined, informationsRecues: [] })], '2026-09-05')
    expect(alerte).toMatchObject({ etat: 'resiliable_a_tout_moment', aConfirmer: true })
    expect(alerte.message).toMatch(/Type du contrat à renseigner/)
  })
})

describe('autres régimes', () => {
  it('assurance : au moins deux mois avant l’échéance, préavis plus court de la police signalé, pas de faculté de L. 215-1', () => {
    const [alerte] = alertesAResilier([contrat({ type: 'Assurance', informationsRecues: [], facturation: facturation({ preavisMois: 1 }) })], '2026-09-05')
    expect(alerte).toMatchObject({ etat: 'avant_limite', dateLimite: '2026-11-01', aAgirLe: '2026-10-02', aConfirmer: true, fondement: 'C. assur. art. L. 113-12, L. 113-15' })
    expect(alerte.message).toMatch(/calcul prudent à deux mois/)
  })

  it('assurance de trois ans : échéances annuelles puis reconduction d’un an au plus, à confirmer selon la police', () => {
    const [alerte] = alertesAResilier([contrat({ type: 'Assurance', facturation: facturation({ dateEffet: '2023-01-01', dureeMois: 36, preavisMois: 2 }) })], '2026-10-29')
    expect(alerte).toMatchObject({ etat: 'avant_limite', dateLimite: '2026-11-01', terme: '2027-01-01', aAgirLe: '2026-10-02', aConfirmer: true })
    expect(alerte.message).toMatch(/échéances annuelles/)
  })

  it('assurance de dix-huit mois : échéance annuelle, terme de la police, puis reconductions d’un an', () => {
    const police = (surcharge: Partial<ContratAResilier> = {}) =>
      contrat({ type: 'Assurance', facturation: facturation({ dateEffet: '2025-07-01', dureeMois: 18, preavisMois: 2 }), ...surcharge })
    expect(alertesAResilier([police()], '2026-04-15')).toMatchObject([{ dateLimite: '2026-05-01', terme: '2026-07-01' }])
    expect(alertesAResilier([police()], '2026-10-29')).toMatchObject([{ etat: 'avant_limite', dateLimite: '2026-11-01', terme: '2027-01-01' }])
    expect(alertesAResilier([police()], '2027-03-01')).toMatchObject([{ dateLimite: '2027-11-01', terme: '2028-01-01' }])
    expect(alertesAResilier([police({ resiliationNotifieeLe: '2026-10-15' })], '2026-10-20')).toMatchObject([{ etat: 'resiliation_envoyee', terme: '2027-01-01' }])
  })

  it('assurance : la limite légale (deux mois) juge le retard ; un préavis plus long de la police avance seulement le rappel', () => {
    const police = (surcharge: Partial<ContratAResilier> = {}) =>
      contrat({ type: 'Assurance', facturation: facturation({ dateEffet: '2026-01-01', preavisMois: 3 }), ...surcharge })
    const [alerte] = alertesAResilier([police()], '2026-10-15')
    expect(alerte).toMatchObject({ etat: 'avant_limite', dateLimite: '2026-11-01', aAgirLe: '2026-09-01', aConfirmer: true })
    expect(alerte.message).toMatch(/la loi permet de dénoncer jusqu'à deux mois avant l'échéance/)
    expect(alertesAResilier([police({ resiliationNotifieeLe: '2026-10-20' })], '2026-10-25')).toMatchObject([{ etat: 'resiliation_envoyee', terme: '2027-01-01' }])
  })

  it('assurance sans reconduction tacite : échéances annuelles jusqu’au terme de la police, puis reconduction d’un an au plus', () => {
    const longue = contrat({ type: 'Assurance', facturation: facturation({ tacite: false, dateEffet: '2025-01-01', dureeMois: 36, preavisMois: 2 }) })
    expect(alertesAResilier([longue], '2026-10-29')).toMatchObject([{ etat: 'avant_limite', dateLimite: '2026-11-01', terme: '2027-01-01' }])
    const echue = contrat({ type: 'Assurance', facturation: facturation({ tacite: false, dateEffet: '2024-01-01', preavisMois: 2 }) })
    expect(alertesAResilier([echue], '2026-09-05')).toMatchObject([{ etat: 'terme_depasse', fondement: 'C. assur. art. L. 113-15', aConfirmer: true }])
    // Le terme de la police n'est pas une échéance à dénoncer : la police non tacite prend fin d'elle-même.
    const annuelle = contrat({ type: 'Assurance', facturation: facturation({ tacite: false, dateEffet: '2026-01-01', preavisMois: 2 }) })
    expect(alertesAResilier([annuelle], '2026-09-05')).toMatchObject([{ etat: 'fin_au_terme', terme: '2027-01-01' }])
    expect(alertesAResilier([longue], '2027-10-15')).toMatchObject([{ etat: 'fin_au_terme', terme: '2028-01-01' }])
    expect(alertesAResilier([longue], '2026-11-15')).toMatchObject([{ etat: 'fin_au_terme', terme: '2028-01-01' }])
  })

  it('assurance semestrielle : échéance hors anniversaire au préavis de la police (L. 113-12 al. 1), échéance annuelle à deux mois', () => {
    const semestrielle = (surcharge: Partial<ContratAResilier> = {}) =>
      contrat({ type: 'Assurance', facturation: facturation({ dateEffet: '2026-05-01', dureeMois: 6, preavisMois: 3 }), ...surcharge })
    expect(alertesAResilier([semestrielle()], '2026-08-15')).toMatchObject([{ etat: 'limite_depassee', dateLimite: '2026-08-01', terme: '2026-11-01', prochaineLimite: '2027-03-01' }])
    expect(alertesAResilier([semestrielle({ resiliationNotifieeLe: '2026-08-20' })], '2026-08-25')).toMatchObject([{ etat: 'resiliation_tardive', terme: '2027-05-01' }])
  })

  it('fourniture de consommables : pas de faculté de L. 215-1 (vente, non prestation de services)', () => {
    const [alerte] = alertesAResilier([contrat({ type: 'Fourniture de consommable', informationsRecues: [] })], '2026-09-05')
    expect(alerte).toMatchObject({ etat: 'avant_limite', aConfirmer: false })
    expect(alerte.message).not.toMatch(/L\. 215-1/)
  })

  it('dommages-ouvrage : pas d’échéance annuelle à attendre (à confirmer)', () => {
    expect(alertesAResilier([contrat({ type: 'Dommages Ouvrages' })], '2026-09-05')).toMatchObject([{ etat: 'non_resiliable', aConfirmer: true }])
  })

  it('J67, R57 et J75 : dommages-ouvrage : jamais de date de résiliation proposée ; « vérifier la police avec le responsable du dossier », sans prénom', () => {
    for (const facturationSaisie of [facturation(), undefined]) {
      const [alerte] = alertesAResilier([contrat({ type: 'Dommages Ouvrages', facturation: facturationSaisie })], '2026-09-05')
      expect(alerte).toMatchObject({ etat: 'non_resiliable', aConfirmer: true, aAgirLe: '2026-09-05', dateLimite: null, terme: null, prochaineLimite: null })
      expect(alerte.message).toBe(
        "Assurance dommages-ouvrage : garantie jusqu'à dix ans après la réception (clauses types) ; la police fixe la durée et la résiliation (L. 113-12) ; résilier priverait le syndicat de cette garantie : vérifier la police avec le responsable du dossier.",
      )
      expect(alerte.message).not.toMatch(/[Rr]éférent métier|Frédéric/)
      expect(alerte.fondement).toBe('C. assur. annexe II à l’art. A. 243-1 (point de départ et durée de la garantie) ; C. assur. art. L. 113-12')
    }
    const { texte } = enTeteDuModule('contrats-a-resilier')
    expect(texte).not.toMatch(/🔴 Non établi : résiliation de l'assurance dommages-ouvrage/)
    expect(texte).toMatch(/J67, R57 \(décision du 17\/11\/2026/)
    expect(texte).not.toMatch(/🔴 Non établi : contrat d'eau ou d'assainissement/)
    expect(texte).toMatch(/Décision du 30\/11\/2026 \(questions produit, F60\) : une case « prestataire = exploitant d'un service d'eau potable ou d'assainissement »/)
    // Aucune consigne de changer le type de la police ; les points 1 et 3 de R57 restent à préciser.
    expect(texte).not.toMatch(/type « Assurance »/)
    expect(texte).toMatch(/R57, point 3/)
  })

  it('J75, relecture : aucun prénom dans le code du domaine hors commentaires (messages affichés), statut-assemblee.ts compris depuis #741', () => {
    const dossier = join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain')
    const sansCommentaires = (source: string): string =>
      source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/\s\/\/\s.*$/gm, '')
    const avecPrenom = readdirSync(dossier, { recursive: true })
      .map(String)
      .filter((fichier) => fichier.endsWith('.ts') && /[Rr]éférent métier|Frédéric/.test(sansCommentaires(readFileSync(join(dossier, fichier), 'utf8'))))
    expect(avecPrenom).toEqual([])
  })

  it('J67, R57 : une seule règle pour les deux modules : le suivi « à faire » ne propose pas de limite de résiliation pour une dommages-ouvrage', () => {
    const police = { id: 'ctr-do', mandatId: 'm-1', libelle: 'Police', facturation: facturation({ preavisMois: 2 }) }
    expect(depuisContrats([{ ...police, type: 'Assurance' }], '2026-09-05')).toMatchObject([{ nature: 'limite_resiliation', date: '2026-11-01' }])
    expect(depuisContrats([{ ...police, type: 'Dommages Ouvrages' }], '2026-09-05')).toEqual([])
    expect(sansDateDeResiliation({ type: 'Dommages Ouvrages' })).toBe(true)
    expect(sansDateDeResiliation({ type: 'Assurance' })).toBe(false)
    expect(sansDateDeResiliation({})).toBe(false)
  })

  it('sans reconduction tacite : fin au terme (C. civ. art. 1212) ; terme dépassé : reconduction possible en durée indéterminée', () => {
    expect(alertesAResilier([contrat({ facturation: facturation({ tacite: false, dateEffet: '2026-01-01' }) })], '2026-09-05')).toMatchObject([
      { etat: 'fin_au_terme', terme: '2027-01-01', aAgirLe: '2027-01-01', fondement: 'C. civ. art. 1212' },
    ])
    const [echu] = alertesAResilier([contrat({ facturation: facturation({ tacite: false, dateEffet: '2024-01-01' }) })], '2026-09-05')
    expect(echu).toMatchObject({ etat: 'terme_depasse', terme: '2025-01-01', aAgirLe: '2026-09-05', aConfirmer: true, fondement: 'C. civ. art. 1211, 1214, 1215' })
    expect(alertesAResilier([contrat({ facturation: undefined })], '2026-09-05')).toMatchObject([{ etat: 'dates_a_completer', aAgirLe: '2026-09-05' }])
  })
})

describe('décision du 30/11/2026 (questions produit, F60) — exploitant d’un service d’eau potable ou d’assainissement : plus d’alerte de L. 215-1', () => {
  const eau = (surcharge: Partial<ContratAResilier> = {}): ContratAResilier =>
    contrat({ libelle: "Fourniture d'eau potable", type: 'Autres abonnements', exploitantEauAssainissement: true, ...surcharge })
  const L215 = /L\. 215-1|résiliation gratuite|information conforme|non renseignée/i

  it('case non cochée (absente, nulle ou « non ») : les alertes de L. 215-1 restent « à confirmer », comme aujourd’hui', () => {
    for (const exploitantEauAssainissement of [undefined, null, false])
      expect(alertesAResilier([eau({ exploitantEauAssainissement, informationsRecues: [] })], '2026-09-05')).toMatchObject([
        { etat: 'resiliable_a_tout_moment', aAgirLe: '2026-09-05', aConfirmer: true, fondement: 'C. consom. art. L. 215-1, L. 215-3' },
      ])
  })

  it('case cochée, contrat reconduit sans information du prestataire : plus de faculté de L. 215-1, la limite du contrat seule', () => {
    const [alerte] = alertesAResilier([eau({ informationsRecues: [] })], '2026-09-05')
    expect(alerte).toMatchObject({ etat: 'avant_limite', aAgirLe: '2026-09-01', dateLimite: '2026-10-01', terme: '2027-01-01', aConfirmer: false, fondement: null })
    expect(alerte.message).toBe(
      "Dénoncer au plus tard le 01/10/2026 (préavis de 3 mois avant le terme du 01/01/2027). Prestataire exploitant d'un service d'eau potable ou d'assainissement : information sur la reconduction non due (C. consom. L. 215-2).",
    )
    expect(alerte.message.replace(/\(C\. consom\. L\. 215-2\)/, '')).not.toMatch(L215)
  })

  it('case cochée, limite dépassée : reconduction au terme, sans résiliation « gratuite » ni « à confirmer »', () => {
    // Information reçue pour la reconduction passée, aucune pour la limite du 01/10/2026 : sans la case, la faculté s'ouvrirait au terme.
    const [alerte] = alertesAResilier([eau({ informationsRecues: ['2025-08-15'] })], '2026-10-15')
    expect(alerte).toMatchObject({ etat: 'limite_depassee', dateLimite: '2026-10-01', terme: '2027-01-01', prochaineLimite: '2027-10-01', aAgirLe: '2027-09-01', aConfirmer: false, fondement: null })
    expect(alerte.message).not.toMatch(/résiliation gratuite/)
    // Sans la case : la faculté de L. 215-1, à confirmer.
    expect(alertesAResilier([eau({ exploitantEauAssainissement: false, informationsRecues: ['2025-08-15'] })], '2026-10-15')).toMatchObject([
      { etat: 'limite_depassee', aAgirLe: '2027-01-01', aConfirmer: true, fondement: 'C. consom. art. L. 215-1, L. 215-3' },
    ])
  })

  it('case cochée, information non renseignée : le message ne la réclame plus', () => {
    const [alerte] = alertesAResilier([eau({ informationsRecues: null })], '2026-09-05')
    expect(alerte).toMatchObject({ etat: 'avant_limite', aConfirmer: false })
    expect(alerte.message).not.toMatch(/information du prestataire non renseignée/i)
    expect(alertesAResilier([eau({ exploitantEauAssainissement: false, informationsRecues: null })], '2026-09-05')[0].message).toMatch(
      /information du prestataire non renseignée/i,
    )
  })

  it('case cochée, résiliation déjà envoyée : ni « par faculté », ni renouvellement « dès la reconduction »', () => {
    // Contrat déjà reconduit sans information, résiliation envoyée avant la limite : effet au terme, comme un contrat ordinaire.
    expect(alertesAResilier([eau({ informationsRecues: [], resiliationNotifieeLe: '2026-09-20' })], '2026-10-15')).toMatchObject([
      { etat: 'resiliation_envoyee', terme: '2027-01-01', aConfirmer: false, fondement: null },
    ])
    expect(alertesAResilier([eau({ exploitantEauAssainissement: false, informationsRecues: [], resiliationNotifieeLe: '2026-09-20' })], '2026-10-15')).toMatchObject([
      { etat: 'resiliation_par_faculte', aConfirmer: true, fondement: 'C. consom. art. L. 215-1, L. 215-3' },
    ])
    // Après la limite : effet au terme suivant, sans la faculté.
    const [tardive] = alertesAResilier([eau({ informationsRecues: ['2025-08-15'], resiliationNotifieeLe: '2026-10-10' })], '2026-10-15')
    expect(tardive).toMatchObject({ etat: 'resiliation_tardive', terme: '2028-01-01', aAgirLe: '2026-10-15', aConfirmer: false, fondement: null })
    expect(tardive.message).not.toMatch(/résiliation gratuite/)
  })

  it('la case ne vaut que pour L. 215-1 : une assurance garde ses règles, un type absent sa réserve', () => {
    const assurance = { type: 'Assurance' as const, facturation: facturation({ preavisMois: 2 }) }
    expect(alertesAResilier([eau(assurance)], '2026-09-05')).toEqual(alertesAResilier([eau({ ...assurance, exploitantEauAssainissement: false })], '2026-09-05'))
    const [sansType] = alertesAResilier([eau({ type: undefined, informationsRecues: [] })], '2026-09-05')
    expect(sansType).toMatchObject({ etat: 'avant_limite', aConfirmer: true })
    expect(sansType.message).toMatch(/Type du contrat à renseigner/)
  })

  it('case qui n’est pas oui ou non : refusée', () => {
    expect(() => alertesAResilier([eau({ exploitantEauAssainissement: 'oui' as unknown as boolean })], '2026-09-05')).toThrow(
      /case « prestataire = exploitant d'un service d'eau potable ou d'assainissement » : oui ou non attendu/,
    )
  })

  it('option : la case est proposée quand le libellé contient « eau » ou « assainissement », jamais cochée d’office', () => {
    for (const libelle of ["Fourniture d'eau potable", 'Abonnement EAU froide', 'Service des eaux', 'Assainissement collectif', 'Contrat ASSAINISSEMENT'])
      expect(caseExploitantEauAProposer({ libelle })).toBe(true)
    // Le mot entier seulement : ni « bureau », ni « réseau », ni « tableau », ni « niveau ».
    for (const libelle of ['Maintenance ascenseur', 'Nettoyage des bureaux', 'Réseau de chaleur', 'Tableau électrique', 'Mise à niveau'])
      expect(caseExploitantEauAProposer({ libelle })).toBe(false)
    // Case déjà répondue, oui ou non : plus de proposition.
    expect(caseExploitantEauAProposer({ libelle: "Fourniture d'eau potable", exploitantEauAssainissement: true })).toBe(false)
    expect(caseExploitantEauAProposer({ libelle: "Fourniture d'eau potable", exploitantEauAssainissement: false })).toBe(false)
    expect(caseExploitantEauAProposer({ libelle: "Fourniture d'eau potable", exploitantEauAssainissement: null })).toBe(true)
    // Proposer n'est pas cocher : le contrat proposé garde ses alertes de L. 215-1.
    const propose = eau({ exploitantEauAssainissement: undefined, informationsRecues: [] })
    expect(caseExploitantEauAProposer(propose)).toBe(true)
    expect(alertesAResilier([propose], '2026-09-05')).toMatchObject([{ etat: 'resiliable_a_tout_moment', aConfirmer: true }])
  })

  it('en-tête : textes relus le 02/12/2026, L. 215-1-1 toujours applicable à ces contrats', () => {
    const { texte } = enTeteDuModule('contrats-a-resilier')
    expect(texte).toMatch(/C\. consom\. art\. L\. 215-1 à L\. 215-3 relus sur Légifrance le 02\/12\/2026 \(bandeau « En vigueur au 02\/12\/2026 »/)
    expect(texte).toMatch(/« ne sont pas applicables aux exploitants des services d'eau potable et d'assainissement »/)
    expect(texte).toMatch(/L\. 215-1-1 \(résiliation par voie électronique\) vaut toujours pour ces contrats/)
    expect(texte).toMatch(/non cochée par défaut/)
  })
})

describe('suivi « à faire »', () => {
  const affectations = [{ mandatId: 'm-1', cabinetId: null, responsableId: 'collab-1', comptableId: null, assistantId: null }]
  const reglage = reglageParDefaut('collab-1')
  const generique = 'contrats:ctr-1:limite_resiliation'
  const id = 'contrats:ctr-1:a_resilier'
  // Le même contrat, tel qu'une source qui ignore la case « À résilier » le passerait à depuisContrats.
  const sansMarque = (c: ContratAResilier) => ({ ...c, aResilier: undefined })

  it('nature « à résilier » propre ; un contrat marqué n’a plus de limite générique', () => {
    const contrats = [contrat()]
    const aujourdhui = '2026-09-05'
    const elements = elementsSuiviAResilier(alertesAResilier(contrats, aujourdhui))
    expect(elements).toMatchObject([{ id, famille: 'contrats', nature: 'a_resilier', date: '2026-09-01', mandatId: 'm-1', objetId: 'ctr-1' }])
    expect(elements[0].libelle).toBe('À résilier — Maintenance ascenseur : Dénoncer au plus tard le 01/10/2026 (préavis de 3 mois avant le terme du 01/01/2027).')
    expect(depuisContrats(contrats, aujourdhui).map((e) => e.id)).not.toContain(generique)
    expect(depuisContrats(contrats.map(sansMarque), aujourdhui).map((e) => e.id)).toContain(generique)
    expect(selectionnerAFaire([...elements, ...depuisContrats(contrats, aujourdhui)], reglage, affectations, aujourdhui)).toMatchObject([{ id, date: '2026-09-01' }])
  })

  it('la nature se règle à part : un collaborateur peut ne suivre que les contrats à résilier', () => {
    const contrats = [contrat(), contrat({ id: 'ctr-2', aResilier: false, libelle: 'Nettoyage' })]
    const aujourdhui = '2026-10-15'
    const seulementAResilier: ReglageSuivi = {
      ...reglage,
      familles: { ...reglage.familles, contrats: { actif: true, perimetre: 'portefeuille', horizon: { unite: 'mois', nombre: 3 }, natures: ['a_resilier'] } },
    }
    const elements = [...elementsSuiviAResilier(alertesAResilier(contrats, aujourdhui)), ...depuisContrats(contrats, aujourdhui)]
    expect(selectionnerAFaire(elements, seulementAResilier, affectations, aujourdhui).map((e) => e.id)).toEqual([id])
  })

  it('un réglage qui ne suit que la limite générique suit aussi les contrats à résilier, avec l’horizon de cette nature', () => {
    const contrats = [contrat(), contrat({ id: 'ctr-2', aResilier: false, libelle: 'Nettoyage' })]
    const aujourdhui = '2026-10-15'
    const limiteSeule: ReglageSuivi = {
      ...reglage,
      familles: {
        ...reglage.familles,
        contrats: { actif: true, perimetre: 'portefeuille', horizon: { unite: 'maintenant' }, natures: ['limite_resiliation'], horizonsParNature: { limite_resiliation: { unite: 'mois', nombre: 3 } } },
      },
    }
    const elements = [...elementsSuiviAResilier(alertesAResilier(contrats, aujourdhui)), ...depuisContrats(contrats, aujourdhui)]
    // ctr-1 : « à résilier » le 2027-01-01, dans l'horizon de trois mois ; ctr-2 : limite générique le 2026-10-01, échue.
    expect(selectionnerAFaire(elements, limiteSeule, affectations, aujourdhui).map((e) => e.id).sort()).toEqual([id, 'contrats:ctr-2:limite_resiliation'])
  })

  it('contrat de travail marqué : hors du module « à résilier », il garde sa limite générique', () => {
    const travail = contrat({ type: 'Contrat de travail' })
    expect(alertesAResilier([travail], '2026-09-05')).toEqual([])
    expect(depuisContrats([travail], '2026-09-05').map((e) => e.id)).toContain(generique)
  })

  it('fusion : la limite générique d’un contrat passé sans la marque disparaît, même échue et hors horizon', () => {
    const contrats = [contrat()]
    const aujourdhui = '2026-10-15'
    const generiques = depuisContrats(contrats.map(sansMarque), aujourdhui)
    expect(selectionnerAFaire(generiques, reglage, affectations, aujourdhui)).toMatchObject([{ id: generique, date: '2026-10-01' }])
    const fusion = fusionnerSuiviAResilier(alertesAResilier(contrats, aujourdhui), generiques)
    expect(fusion.map((e) => e.id)).toEqual([id])
    expect(fusion[0].libelle).toMatch(/^À résilier — /)
    expect(selectionnerAFaire(fusion, reglage, affectations, aujourdhui)).toEqual([])
  })

  it('résiliation envoyée à temps : l’élément « à résilier » rappelle la mise à jour du statut au terme', () => {
    const contrats = [contrat({ resiliationNotifieeLe: '2026-09-20' })]
    const fusion = fusionnerSuiviAResilier(alertesAResilier(contrats, '2026-09-25'), depuisContrats(contrats.map(sansMarque), '2026-09-25'))
    expect(fusion.filter((e) => e.objetId === 'ctr-1' && e.famille === 'contrats')).toMatchObject([{ id, date: '2027-01-01' }])
    expect(fusion.find((e) => e.id === id)?.libelle).toContain('mettre son statut à jour')
  })
})
