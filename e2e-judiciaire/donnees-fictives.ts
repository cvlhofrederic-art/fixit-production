/**
 * Données fictives et valeurs attendues des parcours E2E du second lot (comptes-bancaires.spec.ts, rapprochement.spec.ts,
 * ordonnances.spec.ts). Ni Playwright ni code de l'application ici : Vitest confronte ces valeurs au code de l'application
 * en local, avant leur première exécution sur le build de production en CI (tests/securite/e2e-judiciaire-donnees.test.ts).
 * - Relevés : fichiers de test du dépôt (tests/administrateur-judiciaire/fixtures/releves/), réduits au compte des relevés
 *   de test. L'autre compte qu'ils portent est retiré par un repère qui n'a pas la forme d'un IBAN : seuls les IBAN
 *   d'exemple autorisés s'écrivent dans ce dossier (dépôt public, garde-fou e2e-judiciaire-garde-fous.test.ts).
 * - Montants attendus : calculés à la main depuis ces fichiers, puis vérifiés par Vitest.
 * - Ordonnances : textes fictifs que la lecture de Fixy lit en entier (aucun champ « à compléter »).
 */

/** Jour figé des parcours en données réelles (DATE_REELLE de fixtures.ts), AAAA-MM-JJ. */
export const JOUR_REEL_ISO = '2026-12-01'
/** Jour figé des parcours en démonstration (DATE_DEMONSTRATION de fixtures.ts), AAAA-MM-JJ. */
export const JOUR_DEMONSTRATION_ISO = '2026-06-04'

/**
 * Missions de la base de démonstration lues par ordonnances.spec.ts au jour figé de la démonstration : l'une expirée,
 * requête en prorogation déposée avant son terme ; l'autre à moins de 90 jours de son échéance.
 */
export const MISSIONS_DEMONSTRATION = {
  expiree: { nom: 'Copropriété Les Tilleuls', rg: '24/04521', echeance: '05/05/2026', requeteDeposeeLe: '20/04/2026' },
  proche: { nom: 'Le Clos des Vignes', echeance: '22/07/2026', joursRestants: 48 },
} as const

/** Compte bancaire créé à l'écran, à l'IBAN des relevés de test (déjà publié dans le dépôt). */
export const LIBELLE_COMPTE = 'Compte principal'
export const IBAN_RELEVES = 'FR76 1234 5000 1000 0123 4567 849'

/**
 * Solde d'ouverture saisi à la main d'un compte sans relevé : montant du champ, date du champ (ISO) et affichée ; solde du
 * compte une fois le relevé CFONB 120 de test importé (ses lignes sont toutes datées après ce jour).
 */
export const SOLDE_SAISI = { montant: '500,00', auIso: '2026-09-01', au: '01/09/2026', plusReleveCfonb: '-877,06' } as const

/** Numéro (RIB) de l'autre compte du fichier CFONB 120 de test. */
const NUMERO_AUTRE_COMPTE_CFONB = '00087654321'
/** Identifiant (Stmt/Id) du relevé de l'autre compte du fichier camt.053 de test. */
const RELEVE_AUTRE_COMPTE_CAMT = 'RELEVE-2026-10-05-B'

/** Fichier CFONB 120 de test sans les enregistrements de l'autre compte (comme tresorerie.spec.ts). */
export const cfonbDuSeulCompte = (texte: string): string =>
  texte
    .replaceAll('\r\n', '\n')
    .split('\n')
    .filter((ligne) => !ligne.includes(NUMERO_AUTRE_COMPTE_CFONB))
    .join('\n')

/** Fichier camt.053 de test sans le relevé (Stmt) de l'autre compte. */
export function camtDuSeulCompte(texte: string): string {
  const repere = texte.indexOf(`<Id>${RELEVE_AUTRE_COMPTE_CAMT}</Id>`)
  const debut = texte.lastIndexOf('<Stmt>', repere)
  const fin = texte.indexOf('</Stmt>', repere)
  if (repere < 0 || debut < 0 || fin < 0) throw new Error('Relevé de l’autre compte introuvable dans le fichier camt.053 de test.')
  return texte.slice(0, debut) + texte.slice(fin + '</Stmt>'.length)
}

/**
 * Relevé CFONB 120 de test, réduit au compte des relevés de test : 2 relevés (30/09 au 05/10/2026, 4 mouvements ; 05/10
 * au 06/10/2026, 1 mouvement de −600,00).
 */
export const RELEVE_CFONB = {
  format: 'CFONB 120',
  releves: 2,
  lignes: 5,
  /** Ancien solde du premier relevé : solde d'ouverture proposé par « Modifier » (affiché, puis texte du champ). */
  ouverture: { montant: '1 250,00', saisie: '1250,00', auIso: '2026-09-30', au: '30/09/2026' },
  /** Somme des 5 lignes : solde du compte sans solde d'ouverture. */
  sommeDesLignes: '-1 377,06',
  /**
   * Nouveau solde du dernier relevé : solde banque proposé par « Nouvel arrêté » (texte du champ, trait d'union ASCII),
   * égal au solde du compte une fois le solde d'ouverture repris.
   */
  cloture: { saisie: '-127,06', le: '06/10/2026' },
  /** Période du second relevé, dans le nom de son bouton « Annuler ce relevé ». */
  secondReleve: 'du 05/10/2026 au 06/10/2026',
  /** Somme des lignes du premier relevé : solde du compte une fois le second relevé annulé. */
  sommeSansLeSecondReleve: '-777,06',
} as const

/** Relevé camt.053 de test, réduit au compte des relevés de test : 1 relevé (30/09 au 05/10/2026), 4 mouvements. */
export const RELEVE_CAMT = {
  format: 'camt.053 (ISO 20022)',
  releves: 1,
  lignes: 4,
  ouverture: { montant: '1 250,00', saisie: '1250,00', auIso: '2026-09-30', au: '30/09/2026' },
  /** Solde du compte une fois le solde d'ouverture repris : nouveau solde du relevé. */
  soldeApresReprise: '472,94',
} as const

/** Motif d'annulation choisi dans la liste « Motif ». */
export const MOTIF_ANNULATION = 'Importé sur la mauvaise fiche de compte'

/**
 * Montant affiché par l'écran (« 1 250,00 € », « -127,06 € ») : espaces des milliers et avant « € » quelconques (\s couvre
 * U+00A0 et U+202F), signe moins en trait d'union ou en U+2212. `montant` : « -1 234,56 », espace ordinaire. Sans signe,
 * ni signe ni chiffre juste avant : « 11 250,00 € » ne vaut pas « 1 250,00 € », ni « -127,06 € » « 127,06 € ».
 */
export function regexMontant(montant: string): RegExp {
  const signe = montant.startsWith('-') ? '[-−]' : String.raw`(?<![-−\d]|\d\s)`
  const chiffres = montant.replace(/^-/, '').replaceAll(' ', String.raw`\s?`)
  return new RegExp(String.raw`${signe}${chiffres}\s?€`)
}

/**
 * Solde d'un compte dans sa cellule « Solde » du tableau « Comptes bancaires du mandat », lu en tête de cellule : la
 * ligne grise « dont ouverture … » le suit dans la même cellule. Jamais dans le texte de la ligne, où le dernier groupe
 * de l'IBAN touche le solde (« …4567 849472,94 € ») : un solde sans signe n'y serait pas trouvé, ou le serait dans
 * « dont ouverture … » à la place du solde.
 */
export const regexSoldeCompte = (montant: string): RegExp => new RegExp(`^${regexMontant(montant).source}`)

/**
 * Titre du bandeau du solde d'ouverture proposé par « Modifier » (solde-ouverture-propose.ts), en entier : espace
 * insécable avant le deux-points, que Playwright ne ramène pas à une espace ordinaire quand il lit une regex.
 */
export const regexTitreSoldeOuverturePropose = ({ montant, au }: { montant: string; au: string }): RegExp =>
  new RegExp(String.raw`^Solde d’ouverture proposé\s?: ${regexMontant(montant).source} au ${au}$`)

/** Fondement lu dans les ordonnances fictives. */
export const FONDEMENT_ORDONNANCES = 'Syndic judiciaire (art. 46)'

export interface OrdonnanceFictive {
  /** Nom de la copropriété lu par Fixy. */
  nom: string
  /** Numéro RG lu. */
  rg: string
  /** Date de l'ordonnance, ISO puis JJ/MM/AAAA. */
  dateIso: string
  dateFr: string
  /** Échéance de la mission (date de l'ordonnance plus 12 mois), JJ/MM/AAAA. */
  echeance: string
  texte: string
}

/**
 * Texte d'une ordonnance fictive, écrit pour la lecture de Fixy (domain/fixy/lecture-ordonnance.ts) : tribunal suivi d'un
 * point, date en lettres juste après « Ordonnance rendue le », numéro RG, article 46, « copropriété » en minuscule devant
 * le nom, adresse avec numéro et code postal, durée.
 */
const texteOrdonnance = (nom: string, rg: string, renduLe: string): string =>
  `Tribunal judiciaire de Paris. Ordonnance rendue le ${renduLe}, RG ${rg}. Vu l’article 46 du décret de 1967, ` +
  `désigne un syndic judiciaire de la copropriété ${nom}, sise 2 rue de l’Exemple, 75000 Paris, comprenant 3 lots, ` +
  'pour une durée de 12 mois.'

/** Mission expirée au jour figé (échéance du 03/11/2026). */
export const ORDONNANCE_EXPIREE: OrdonnanceFictive = {
  nom: 'Résidence des Platanes',
  rg: '25/00002',
  dateIso: '2025-11-03',
  dateFr: '03/11/2025',
  echeance: '03/11/2026',
  texte: texteOrdonnance('Résidence des Platanes', '25/00002', '3 novembre 2025'),
}

/** Mission dont l'échéance (02/02/2027) tombe dans les 90 jours du jour figé : « Convoquer l'AG ». */
export const ORDONNANCE_ECHEANCE_PROCHE: OrdonnanceFictive & { joursRestants: number } = {
  nom: 'Résidence des Tamaris',
  rg: '26/00003',
  dateIso: '2026-02-02',
  dateFr: '02/02/2026',
  echeance: '02/02/2027',
  joursRestants: 63,
  texte: texteOrdonnance('Résidence des Tamaris', '26/00003', '2 février 2026'),
}

/** Dates de dépôt au greffe de la requête en prorogation de la mission expirée : avant son terme, puis après. */
export const REQUETE_AVANT_TERME = '01/11/2026'
export const REQUETE_APRES_TERME = '20/11/2026'
