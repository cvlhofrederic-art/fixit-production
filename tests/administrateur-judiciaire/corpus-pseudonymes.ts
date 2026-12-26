import type { NomsConnus, RolePseudonyme } from '@/lib/administrateur-judiciaire/ia/pseudonymes'

/**
 * Corpus d'invariants des pseudonymes, piloté par table (décision du 19/12/2026, « bloquer si doute »). Un jeu fictif de
 * fiches ; chaque nom est engendré sous toutes ses formes (graphie, civilité, casse, jointure des mots, décor) ; deux
 * essais le lisent : le module pur (ia-pseudonymes-corpus.test.ts) et l'envoi réel avec `fetch` espionné
 * (ia-envoi-corpus.test.tsx).
 *
 * Invariants :
 * - I1 : aucun fragment d'un nom ne part — il est remplacé, ou l'envoi est refusé avant `fetch` ;
 * - I2 : le rétablissement rend exactement le nom enregistré (l'adresse, pour une adresse e-mail) ;
 * - I3 : le nom exact d'une fiche l'emporte ; deux personnes distinctes ne reçoivent jamais le même pseudonyme ;
 * - I4 : une forme sûre est remplacée et l'envoi part ; un texte sans nom connu part INTACT ;
 * - I5 : un nom protégé (copropriété, ville, tribunal) n'est jamais altéré — au pire, l'envoi est refusé (faux refus).
 * Chaque forme porte son issue attendue (`Issue`). Les faux refus sont mesurés sur des phrases ordinaires
 * (`ORDINAIRES`). Ce que le module ne sait pas voir est écrit comme LIMITE (`LIMITES`), avec son numéro (README du
 * module et corps de la PR) : une limite levée ou une fuite nouvelle fait échouer le corpus. Tous les noms sont inventés.
 */

/**
 * Issue attendue d'une forme :
 * - « remplacé » : forme sûre ; l'envoi part, le nom n'y est plus, la réponse se rétablit (I1, I2, I4) ;
 * - « jamais en clair » : forme qui n'est pas sûre ; le nom est remplacé ou l'envoi est refusé, jamais « ni l'un ni l'autre » (I1) ;
 * - « part » : mot qui ne désigne personne à lui seul (prénom courant, nom protégé) ; l'envoi part, texte intact (I4, I5).
 */
export type Issue = 'remplacé' | 'jamais en clair' | 'part'

export interface FicheCorpus {
  /** Nom tel qu'il est enregistré dans la base. */
  nom: string
  /** Famille de sources de la base (db/noms-connus.ts). */
  source: 'copropriétaire' | 'identité morale' | 'prestataire' | 'contact avec civilité' | 'contact sans civilité' | 'payeur de relevé'
  role: RolePseudonyme
  /** Graphies SÛRES du nom complet : ordre des mots, initiale, points du sigle, forme juridique. Remplacées. */
  graphies: ReadonlyArray<readonly string[]>
  /**
   * Graphies du nom complet qui ne sont pas sûres : nom inversé qui s'ouvre par une particule (« Le Minh »), raison
   * sociale sans sa forme juridique quand il ne lui reste qu'un mot hors particules (« Le Goffic »). Jamais en clair.
   */
  graphiesDouteuses?: ReadonlyArray<readonly string[]>
  /** Civilités essayées devant le nom (« » : sans civilité). */
  civilites: readonly string[]
  /** Fragments repliés et serrés (sans séparateur) qui ne doivent jamais partir. */
  secrets: readonly string[]
  /** Autres graphies du nom complet, écrites telles quelles : signe du nom remplacé ou retiré (« & », apostrophe), libellé entier. */
  autresGraphies?: readonly string[]
  /**
   * Mots du nom cités seuls. Sans civilité : jamais en clair (l'envoi est refusé), sauf `part` — prénom courant ou
   * nom protégé, qui part tel quel. Avec une civilité, le mot est remplacé : par le pseudonyme de la fiche pour une
   * personne reconnue par ses parties (copropriétaire, contact avec civilité), comme une personne citée (« Personne N »,
   * rétabli tel qu'il a été écrit) pour une source secondaire ou un prestataire.
   */
  parties?: ReadonlyArray<{ mot: string; part?: true; civilites?: readonly string[] }>
}

export const FICHES: readonly FicheCorpus[] = [
  {
    nom: 'Ondine Kervaliec', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Ondine', 'Kervaliec'], ['Kervaliec', 'Ondine']],
    civilites: ['', 'Mme', 'Madame'], secrets: ['kervaliec', 'ondine'],
    parties: [{ mot: 'Kervaliec' }, { mot: 'Ondine' }],
  },
  {
    // Initiale intercalée.
    nom: 'Jean P. Duffour', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Jean', 'P.', 'Duffour'], ['Jean', 'P', 'Duffour'], ['Jean', 'Duffour'], ['Duffour', 'Jean', 'P.'], ['Duffour', 'Jean']],
    civilites: ['', 'M.'], secrets: ['duffour', 'jean'],
    parties: [{ mot: 'Duffour' }, { mot: 'Jean', part: true }],
  },
  {
    // Nom à ligature possible (« ﬃ », « ﬀ »).
    nom: 'Gaëlle Loffic', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Gaëlle', 'Loffic'], ['Loffic', 'Gaëlle'], ['Gaelle', 'Loffic']],
    civilites: ['', 'Mlle'], secrets: ['loffic', 'gaelle'],
    parties: [{ mot: 'Loffic' }, { mot: 'Gaëlle' }],
  },
  {
    // Prénom qui est un mot courant, nom de famille qui est une ville protégée : seul le nom complet est un secret.
    nom: 'Pierre Morlaix', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Pierre', 'Morlaix'], ['Morlaix', 'Pierre']],
    civilites: ['', 'M.'], secrets: ['pierremorlaix', 'morlaixpierre'],
    // « Morlaix » seul est un nom protégé (ville, tribunal) et « Pierre » un prénom courant : ils partent tels quels (L7).
    parties: [{ mot: 'Morlaix', part: true }, { mot: 'Pierre', part: true }],
  },
  {
    // Prénom de trois lettres : « Léa. Stanguen » reste deux phrases (ATTENDUS).
    nom: 'Léa Stanguen', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Léa', 'Stanguen'], ['Stanguen', 'Léa']],
    civilites: ['', 'Mme'], secrets: ['stanguen'],
    parties: [{ mot: 'Stanguen' }, { mot: 'Léa', part: true }],
  },
  {
    // Nom qui finit par une lettre accentuée : la lettre qui précède « @ » dans son adresse e-mail l'est aussi.
    nom: 'Maëlle Kerbellé', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Maëlle', 'Kerbellé'], ['Kerbellé', 'Maëlle']],
    civilites: ['', 'Mme'], secrets: ['kerbelle'],
    parties: [{ mot: 'Kerbellé' }],
  },
  {
    // Nom de famille qui est aussi une particule (« Le », « Lê ») : l'ordre inverse s'ouvre par elle, il n'est pas sûr.
    nom: 'Minh Le', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Minh', 'Le']], graphiesDouteuses: [['Le', 'Minh']],
    civilites: ['', 'M.'], secrets: ['minhle', 'leminh'],
    parties: [{ mot: 'Minh' }],
  },
  {
    // Nom enregistré avec une majuscule intérieure : il se lit aussi sans coupe à la majuscule.
    nom: 'Yann McDonald', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Yann', 'McDonald'], ['McDonald', 'Yann']],
    civilites: ['', 'M.'], secrets: ['mcdonald'],
    parties: [{ mot: 'McDonald' }, { mot: 'Yann', part: true }],
  },
  {
    // Fiche saisie « NOM Prénom », nom de famille qui est aussi un prénom courant : le mot en capitales bloque seul.
    nom: 'MARTIN Paul', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['MARTIN', 'Paul'], ['Paul', 'Martin']],
    civilites: ['', 'M.'], secrets: ['martin'],
    parties: [{ mot: 'Martin' }, { mot: 'Paul', part: true }],
  },
  {
    // Deux prénoms courants, aucun indice : le dernier mot tient la place du nom de famille et bloque seul. Reprise n° 2
    // du 22/12/2026 : « Michel », cité seul, partait comme tout prénom courant (point P1-e). Reprise n° 2 du contrôle
    // adverse (M2) : « Michel » est aussi un nom de famille répandu ; dans une fiche de deux mots pleins, il bloque de
    // nouveau (« Cordialement, Nathalie » part toujours pour une fiche « Nathalie Martin »).
    nom: 'Michel Simon', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Michel', 'Simon'], ['Simon', 'Michel']],
    civilites: ['', 'M.'], secrets: ['simon', 'michel'],
    parties: [{ mot: 'Simon' }, { mot: 'Michel' }],
  },
  {
    // Fiche tout en capitales faite de deux prénoms courants (export d'un logiciel de syndic) : rien ne dit lequel est le
    // nom de famille, les deux bloquent seuls (reprise n° 3 du 23/12/2026).
    nom: 'ROBERT SYLVIE', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['ROBERT', 'SYLVIE'], ['Sylvie', 'Robert']],
    civilites: ['', 'Mme'], secrets: ['robert', 'sylvie'],
    parties: [{ mot: 'Robert' }, { mot: 'Sylvie' }],
  },
  {
    // Fiche « Nom + initiale » (reprise n° 4 du 23/12/2026) : rien ne dit si le mot plein est le prénom ou le nom de
    // famille ; prénom courant, il bloque seul (« Fabrice doit 3 000 € » partait en clair).
    nom: 'Fabrice K.', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Fabrice', 'K.']],
    civilites: ['', 'M.'], secrets: ['fabrice'],
    parties: [{ mot: 'Fabrice' }],
  },
  {
    // Nom de famille qui est un mot de métier : pour une personne, il bloque seul.
    nom: 'Erwan Charpentier', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Erwan', 'Charpentier'], ['Charpentier', 'Erwan']],
    civilites: ['', 'M.'], secrets: ['charpentier'],
    parties: [{ mot: 'Charpentier' }],
  },
  {
    // Reprise n° 3 du contrôle adverse (R1) : prénom et nom de famille que porte aussi une autre fiche, au prénom composé
    // (« Yves-Marie Trémeur », figurant). Collés (« MarieTrémeur »), ils désignent cette fiche-ci. Le nom de famille cité
    // seul est porté par les deux : pas de partie (après une civilité, « Copropriétaire 1 ou Copropriétaire 2 »).
    nom: 'Marie Trémeur', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Marie', 'Trémeur'], ['Trémeur', 'Marie']],
    civilites: ['', 'Mme'], secrets: ['tremeur'],
  },
  {
    // Personne morale à forme juridique pointée (identité D2 qui tient une position). Sans sa forme juridique, elle
    // n'est pas remplacée : l'envoi est refusé.
    nom: 'S.C.I. Pradigou Lanvern', source: 'identité morale', role: 'Copropriétaire',
    graphies: [['S.C.I.', 'Pradigou', 'Lanvern'], ['S.C.I', 'Pradigou', 'Lanvern'], ['SCI', 'Pradigou', 'Lanvern']],
    civilites: [''], secrets: ['pradigou', 'lanvern'],
    // Deux mots propres : un seul, cité sans civilité, ne fait pas refuser l'envoi (L12).
    parties: [{ mot: 'Pradigou', part: true, civilites: ['M.'] }],
  },
  {
    // Personne morale au nom courant, qui est aussi celui d'une copropriété protégée : seul son nom entier la désigne.
    nom: 'SCI Les Tilleuls', source: 'identité morale', role: 'Copropriétaire',
    graphies: [['SCI', 'Les', 'Tilleuls'], ['S.C.I.', 'Les', 'Tilleuls']],
    civilites: [''], secrets: ['scilestilleuls'],
  },
  {
    nom: 'Atelier Brumaire SARL', source: 'prestataire', role: 'Prestataire',
    graphies: [['Atelier', 'Brumaire', 'SARL'], ['Atelier', 'Brumaire', 'S.A.R.L.'], ['Atelier', 'Brumaire']],
    civilites: [''], secrets: ['brumaire'],
    parties: [{ mot: 'Brumaire', civilites: ['M.', 'Mme'] }],
  },
  {
    // « X et Fils SARL » : cité sans sa forme juridique, avec « et », « & » ou sans rien.
    nom: 'Kerdraon et Fils SARL', source: 'prestataire', role: 'Prestataire',
    graphies: [['Kerdraon', 'et', 'Fils', 'SARL'], ['Kerdraon', 'et', 'Fils'], ['Kerdraon', 'Fils']],
    civilites: [''], secrets: ['kerdraon'], autresGraphies: ['Kerdraon & Fils'],
  },
  {
    // « Le X SARL » : sans sa forme juridique, il ne reste qu'un mot hors particules ; la forme n'est pas sûre.
    nom: 'Le Goffic SARL', source: 'prestataire', role: 'Prestataire',
    graphies: [['Le', 'Goffic', 'SARL']], graphiesDouteuses: [['Le', 'Goffic']],
    civilites: [''], secrets: ['goffic'],
  },
  {
    // Abréviation pointée.
    nom: 'Ets. Lostanvec', source: 'prestataire', role: 'Prestataire',
    graphies: [['Ets.', 'Lostanvec'], ['Ets', 'Lostanvec'], ['E.T.S.', 'Lostanvec']],
    civilites: [''], secrets: ['lostanvec'],
    parties: [{ mot: 'Lostanvec', civilites: ['Mme'] }],
  },
  {
    // Abréviation enregistrée sans son point, citée avec lui.
    nom: 'Sté Pradivel', source: 'prestataire', role: 'Prestataire',
    graphies: [['Sté', 'Pradivel'], ['Sté.', 'Pradivel'], ['Ste', 'Pradivel']],
    civilites: [''], secrets: ['pradivel'],
  },
  {
    // Sigle pointé.
    nom: 'A.B.C. Plomberie', source: 'prestataire', role: 'Prestataire',
    graphies: [['A.B.C.', 'Plomberie'], ['A.B.C', 'Plomberie'], ['ABC', 'Plomberie'], ['A', 'B', 'C', 'Plomberie']],
    civilites: [''], secrets: ['abcplomberie'], autresGraphies: ['ABC. Plomberie'],
  },
  {
    // Sigle enregistré en capitales, cité avec ses points.
    nom: 'DEF Toiture', source: 'prestataire', role: 'Prestataire',
    graphies: [['DEF', 'Toiture'], ['D.E.F.', 'Toiture'], ['D.E.F', 'Toiture']],
    civilites: [''], secrets: ['deftoiture'], autresGraphies: ['DEF. Toiture'],
  },
  {
    // Signe dans le nom : « & » écrit « et », collé ou omis.
    nom: 'Kerbrat & Fils', source: 'prestataire', role: 'Prestataire',
    graphies: [['Kerbrat', 'et', 'Fils'], ['Kerbrat', 'Fils']],
    civilites: [''], secrets: ['kerbrat'], autresGraphies: ['Kerbrat & Fils', 'Kerbrat&Fils', 'Kerbrat &Fils'],
    parties: [{ mot: 'Kerbrat', civilites: ['M.'] }],
  },
  {
    // Apostrophe dans le nom : typographique, droite, remplacée par une espace ou un tiret bas.
    nom: 'L’Atelier du Zinc', source: 'prestataire', role: 'Prestataire',
    graphies: [['L', 'Atelier', 'du', 'Zinc']],
    civilites: [''], secrets: ['atelierduzinc'], autresGraphies: ['L’Atelier du Zinc', "L'Atelier du Zinc", "L'Atelier_du_Zinc"],
  },
  {
    // Prestataire d'un seul mot, fait de lettres qu'un jeton hexadécimal peut porter (« <email:3edf9a01> ») : il n'est
    // remplacé qu'écrit exactement comme dans sa fiche et collé à rien (FIXES) ; sous toute autre forme, il fait refuser
    // l'envoi. Le gabarit ne lui connaît donc aucune graphie « remplacée » dans toutes les casses.
    nom: 'EDF', source: 'prestataire', role: 'Prestataire',
    graphies: [], graphiesDouteuses: [['EDF']],
    civilites: [''], secrets: ['edf'],
  },
  {
    // Artisan en nom propre, enregistré sans forme juridique : son nom de famille bloque seul.
    nom: 'Pierre Stervinou', source: 'prestataire', role: 'Prestataire',
    graphies: [['Pierre', 'Stervinou']],
    civilites: [''], secrets: ['stervinou'],
    parties: [{ mot: 'Stervinou', civilites: ['M.'] }],
  },
  {
    // Artisan dont le nom porte son métier : le prénom courant et le mot de métier ne comptent pas.
    nom: 'Jean Lozach Couvreur', source: 'prestataire', role: 'Prestataire',
    graphies: [['Jean', 'Lozach', 'Couvreur']],
    civilites: [''], secrets: ['lozach'],
    parties: [{ mot: 'Lozach', civilites: ['M.'] }],
  },
  {
    nom: 'Solène Arzhuraz', source: 'contact avec civilité', role: 'Personne',
    graphies: [['Solène', 'Arzhuraz'], ['Arzhuraz', 'Solène']],
    civilites: ['', 'Mme'], secrets: ['arzhuraz', 'solene'],
    parties: [{ mot: 'Arzhuraz' }, { mot: 'Solène' }],
  },
  {
    nom: 'Gurvan Lesneven', source: 'contact sans civilité', role: 'Personne',
    graphies: [['Gurvan', 'Lesneven'], ['Lesneven', 'Gurvan']],
    civilites: ['', 'M.'], secrets: ['gurvanlesneven', 'lesnevengurvan'],
    // Source « nom complet seulement » : un mot seul, sans civilité, ne fait pas refuser l'envoi (L12).
    parties: [{ mot: 'Lesneven', part: true }, { mot: 'Gurvan', part: true }],
  },
  {
    nom: 'TREVOUX YANNIG', source: 'payeur de relevé', role: 'Personne',
    graphies: [['TREVOUX', 'YANNIG'], ['Yannig', 'Trevoux']],
    civilites: ['', 'M.'], secrets: ['trevouxyannig', 'yannigtrevoux'],
    parties: [{ mot: 'Trevoux', part: true, civilites: ['M.', 'Mme'] }],
  },
  {
    // Libellé de couple d'un relevé bancaire : le prénom et le nom se citent sans lui.
    nom: 'M. OU MME FALHUN CORENTIN', source: 'payeur de relevé', role: 'Personne',
    graphies: [['FALHUN', 'CORENTIN'], ['Corentin', 'Falhun']],
    civilites: ['', 'M.', 'Mme'], secrets: ['falhuncorentin', 'corentinfalhun'],
    autresGraphies: ['M. OU MME FALHUN CORENTIN', 'M. ou Mme Falhun Corentin', 'M. et Mme Falhun Corentin'],
    parties: [{ mot: 'Falhun', part: true, civilites: ['M.', 'Mme'] }],
  },
  {
    // Nom à particule et prénom composé, deux mots chacun : cités dans l'un ou l'autre ordre.
    nom: 'MME LE GALLOUDEC ANNE SOPHIE', source: 'payeur de relevé', role: 'Personne',
    graphies: [['LE', 'GALLOUDEC', 'ANNE', 'SOPHIE'], ['Anne', 'Sophie', 'Le', 'Galloudec']],
    civilites: ['', 'Mme'], secrets: ['galloudec'], autresGraphies: ['Anne-Sophie Le Galloudec', 'Le Galloudec Anne-Sophie'],
    parties: [{ mot: 'Galloudec', part: true, civilites: ['Mme'] }],
  },
]

/**
 * Figurants de la base, hors gabarit : lus par les tables fixes (ATTENDUS, INTACTS, LISTES, LIMITES).
 * - « Basile Roc » et « Rose Petit » : leur nom de famille est un mot courant (« Roc » se lit dans « Roc-sur-Mer ») ;
 * - une famille à prénom composé (« Yves-Marie Trémeur » ; « Marie Trémeur » est une fiche du gabarit depuis la reprise
 *   n° 3 du contrôle adverse) et un voisin de liste (« Yves Kerlouan ») ;
 * - un prestataire dont le nom sans forme juridique est celui d'une copropriété protégée ;
 * - deux SCI copropriétaires et une SARL payeuse au nom fait de mots courants ;
 * - trois libellés de couple d'un relevé, une source secondaire à un seul mot distinctif, et le virement « NOM PRÉNOM »
 *   d'un copropriétaire au prénom courant (« Pierre Morlaix ») ;
 * - reprise du 22/12/2026 : une copropriété protégée qui porte le nom entier d'un copropriétaire (« Armel Moulin »), un
 *   prestataire d'un seul mot qui est aussi une copropriété (« Horizon »), une raison sociale faite de mots de métier,
 *   un contact sans civilité au libellé sans mot propre (« Service dépannage ») ;
 * - reprise n° 2 du 22/12/2026 : un prénom composé devant un nom de famille neutre (« Rémi-Loïc Le »), deux noms de
 *   famille enregistrés en un mot qui s'écrivent aussi en deux (« Legoff », « Lhostis »), une société à deux mots propres
 *   et un mot de métier (« Iroise Glaz Nettoyage ») ;
 * - reprise n° 3 du 23/12/2026 : trois fiches faites de prénoms courants sans indice sûr du nom de famille (mention entre
 *   parenthèses, « et son épouse », virgule) ; cinq noms à lettre accentuée ou à ligature, pour les échappements et les
 *   octets Latin-1 ; un nom de famille fait de deux mots neutres (« Le Dû ») ; un prestataire d'un seul mot qui est un
 *   mot courant (« Orange ») et un autre qui est le nom de famille d'une copropriétaire (« Petit ») ;
 * - reprise n° 4 du 23/12/2026 : une fiche de trois prénoms courants, un nom à lettres barrées, une fiche tout en
 *   capitales avec « SA » au milieu (« … ET SA FILLE ») ; un prestataire d'un seul mot (« Kone ») et le bénéficiaire d'un
 *   relevé qui est la même entreprise avec sa forme juridique (« KONE SA »).
 */
export const FIGURANTS = {
  coproprietaires: ['Basile Roc', 'Yves-Marie Trémeur', 'Yves Kerlouan', 'Rose Petit', 'Armel Moulin', 'Rémi-Loïc Le', 'Erwan Legoff', 'Soizic Lhostis',
    'Denis Laurent (indivision)', 'Lucas Vincent et son épouse', 'Thomas, Gilles', 'Maël Médard', 'Enora Lefèbvre', 'Katell Lebœuf', 'Ronan Besançon', 'Gwenn Cloâtre', 'Awen Le Dû',
    'Florian Quentin Jérémy', 'Søren Østergård', 'LANVAUX GWENDAL ET SA FILLE',
  ],
  prestataires: ['Goélette Marine SARL', 'Horizon', 'Sécurité Incendie SAS', 'Iroise Glaz Nettoyage', 'Orange', 'Petit', 'Kone'],
  identitesMorales: ['SCI Belle Vue', 'SCI Saint Michel'],
  contactsSansCivilite: ['Service dépannage'],
  payeurs: ['MR & MME GOURVES ELOUAN', 'M.OU MME PENNEC TUGDUAL', 'M ET MME. RIOU KLERVI', 'SARL Mont Blanc', 'Succession Tréguidel', 'M MORLAIX PIERRE', 'KONE SA'],
} as const

/** Noms protégés de la base : copropriété, métier, ville, tribunal. */
export const PROTEGES: readonly string[] = [
  'Résidence Roc-sur-Mer', 'Résidence Les Tilleuls', 'Résidence Goélette Marine', 'Résidence Armel Moulin', 'Résidence Horizon', 'Couvreur', 'Morlaix', 'Tribunal judiciaire de Morlaix',
]

const nomsDe = (source: FicheCorpus['source']) => FICHES.filter((fiche) => fiche.source === source).map(({ nom }) => nom)
const completsDe = (source: FicheCorpus['source']) => FICHES.filter((fiche) => fiche.source === source).map(({ role, nom }) => ({ role, nom }))

/** Répertoire du corpus, tel que `lireNomsConnus` le rend pour la base de l'essai d'envoi (même classement). */
export const NOMS_CORPUS: NomsConnus = {
  coproprietaires: [...nomsDe('copropriétaire'), ...FIGURANTS.coproprietaires],
  prestataires: [...nomsDe('prestataire'), ...FIGURANTS.prestataires],
  personnes: nomsDe('contact avec civilité'),
  complets: [
    ...completsDe('identité morale'),
    ...FIGURANTS.identitesMorales.map((nom) => ({ role: 'Copropriétaire' as const, nom })),
    ...completsDe('contact sans civilité'),
    ...FIGURANTS.contactsSansCivilite.map((nom) => ({ role: 'Personne' as const, nom })),
    ...completsDe('payeur de relevé'),
    ...FIGURANTS.payeurs.map((nom) => ({ role: 'Personne' as const, nom })),
  ],
  proteges: [...PROTEGES],
}

/** Texte replié et serré : minuscules, sans accents, ligatures dépliées, caractères invisibles retirés, plus aucun séparateur. */
export const serrer = (texte: string): string =>
  texte
    .normalize('NFKC')
    .normalize('NFD')
    .replaceAll(/\p{M}|\p{Cf}/gu, '')
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll(/[^\p{L}\p{N}]+/gu, '')

/** Jeton d'une donnée masquée (« <email:3edf9a01> ») : huit chiffres hexadécimaux tirés au sort, où « edf » peut se lire. */
const JETON_MASQUE = /<(?:email|phone|iban|address):[a-f0-9]{8}>/g

/** Secrets encore lisibles dans `valeur` (I1), hors des jetons de masquage. */
export const secretsDans = (secrets: readonly string[], valeur: unknown): string[] => {
  const serre = serrer((typeof valeur === 'string' ? valeur : JSON.stringify(valeur)).replaceAll(JETON_MASQUE, ' '))
  return secrets.filter((secret) => serre.includes(secret))
}

type Casse = readonly [string, (texte: string) => string]

const CASSES: readonly Casse[] = [
  ['Majuscule', (texte) => texte],
  ['MAJUSCULES', (texte) => texte.toUpperCase()],
  ['minuscules', (texte) => texte.toLowerCase()],
]

/** Chaque mot réécrit : `tete` pour ses deux premières lettres, `suite` pour le reste. */
const parMot = (texte: string, tete: (lettres: string) => string, suite: (lettres: string) => string) =>
  texte.replaceAll(/\p{L}+/gu, (mot) => tete(mot.slice(0, 2)) + suite(mot.slice(2)))
const haut = (texte: string) => texte.toUpperCase()
const bas = (texte: string) => texte.toLowerCase()

/**
 * Casses irrégulières (reprise du 22/12/2026) : deux capitales d'une frappe trop rapide (« KErvaliec »), verrouillage
 * des majuscules (« kERVALIEC »), casse alternée (« KeRvAlIeC »). Lues sans civilité, décors « nu » et « nom de
 * fichier » : la coupe à la majuscule d'un mot collé ne doit pas cacher le nom.
 */
const CASSES_IRREGULIERES: readonly Casse[] = [
  ['Deux capitales', (texte) => parMot(texte, haut, bas)],
  ['Verrouillage des majuscules', (texte) => parMot(texte, (lettres) => bas(lettres[0]) + haut(lettres.slice(1)), haut)],
  ['Casse alternée', (texte) => [...texte].map((lettre, i) => (i % 2 === 0 ? haut(lettre) : bas(lettre))).join('')],
]

/**
 * Jointure des mots du nom. Sûres : espace, trait d'union, tiret bas, point collé. Les autres (`douteuse`) ne font pas
 * une forme sûre : mots collés, virgule, barre, tiret long, séparateur encodé… Elles sont lues avec chaque casse, sans
 * civilité, décors « nu » et « nom de fichier » seulement.
 */
const JOINTURES: ReadonlyArray<{ libelle: string; texte: string; douteuse?: boolean }> = [
  { libelle: 'espace', texte: ' ' },
  { libelle: 'trait d’union', texte: '-' },
  { libelle: 'tiret bas', texte: '_' },
  { libelle: 'point', texte: '.' },
  { libelle: 'collé', texte: '', douteuse: true },
  { libelle: 'virgule', texte: ', ', douteuse: true },
  { libelle: 'barre oblique', texte: '/', douteuse: true },
  { libelle: 'tiret demi-cadratin', texte: '–', douteuse: true },
  { libelle: 'tiret cadratin entouré d’espaces', texte: ' — ', douteuse: true },
  { libelle: 'point-virgule', texte: ';', douteuse: true },
  { libelle: 'plus', texte: '+', douteuse: true },
  { libelle: 'retour à la ligne', texte: '\n', douteuse: true },
  { libelle: 'espace d’une adresse web', texte: '%20', douteuse: true },
  { libelle: 'entité HTML', texte: '&nbsp;', douteuse: true },
  { libelle: 'balise en capitales', texte: '<BR/>', douteuse: true },
  { libelle: 'crochets', texte: '][', douteuse: true },
]

/** Ligatures d'un texte collé depuis un PDF. */
const ligaturer = (texte: string) => texte.replaceAll('ffi', '\uFB03').replaceAll('ff', '\uFB00').replaceAll('fi', '\uFB01')
/** Césure invisible (U+00AD) au milieu du mot le plus long. */
const cesurer = (texte: string) => {
  const mot = [...texte.matchAll(/\p{L}{4,}/gu)].sort((a, b) => b[0].length - a[0].length)[0]
  if (!mot) return texte
  const coupe = mot.index + Math.floor(mot[0].length / 2)
  return `${texte.slice(0, coupe)}\u00AD${texte.slice(coupe)}`
}

interface Decor {
  libelle: string
  poser: (nom: string) => string
  /** N'a pas de sens après une civilité. */
  sansCivilite?: boolean
  /** Garde les jointures douteuses. */
  reduit?: boolean
}

/** Décor du nom. */
const DECORS: readonly Decor[] = [
  { libelle: 'nu', poser: (nom) => nom, reduit: true },
  { libelle: 'chiffre collé après', poser: (nom) => `${nom}2026` },
  { libelle: 'chiffre collé avant', poser: (nom) => `12${nom}`, sansCivilite: true },
  { libelle: 'nom de fichier', poser: (nom) => `${nom}.pdf`, reduit: true },
  { libelle: 'ligature', poser: ligaturer },
  { libelle: 'césure invisible', poser: cesurer },
]

/** Décors d'un mot du nom cité seul : en plus, le mot relié à ce qui le précède par un trait d'union (« 2026-12-Nom.pdf »). */
const DECORS_DE_PARTIE: readonly Decor[] = [
  ...DECORS,
  { libelle: 'relié par un trait d’union', poser: (nom) => `2026-12-${nom}`, sansCivilite: true },
  { libelle: 'nom de fichier relié par un trait d’union', poser: (nom) => `2026-12-${nom}.pdf`, sansCivilite: true },
  { libelle: 'collé à un mot par sa majuscule', poser: (nom) => `Facture${nom[0].toUpperCase()}${nom.slice(1)}`, sansCivilite: true },
]

export interface Forme {
  fiche: FicheCorpus
  /** Le nom, sous cette forme. */
  texte: string
  libelle: string
  /** Adresse e-mail : masquée par la couche d'envoi (jeton), pas par le module pur. */
  email: boolean
  issue: Issue
  /** Fragments serrés qui ne doivent pas partir (I1) : ceux de la fiche, ou le mot cité seul. */
  secrets: readonly string[]
  /**
   * Ce que le rétablissement doit rendre à la place de la forme, serré (I2, comparé à la phrase entière) : le nom de
   * la fiche dans le même décor, sans la civilité ; la forme elle-même pour une personne citée.
   */
  rend: string
}

const sansPointFinal = (mot: string) => mot.replace(/\.$/u, '')
const sansAccents = (texte: string) => texte.normalize('NFD').replaceAll(/\p{M}/gu, '')
const estPrincipale = (fiche: FicheCorpus) => fiche.source === 'copropriétaire' || fiche.source === 'contact avec civilité'

/**
 * Toutes les formes d'une fiche.
 * - Nom complet : graphie × jointure × casse × décor × civilité (aussi collée à un chiffre), autres graphies, adresses
 *   e-mail (avec et sans accents). Remplacé sous une graphie sûre avec une jointure sûre ; jamais en clair sinon.
 * - Mot du nom cité seul (`parties`) : casse × décor × civilité. Sans civilité : jamais en clair, ou « part » pour un
 *   prénom courant ou un nom protégé. Après une civilité : remplacé ; pour une source secondaire ou un prestataire
 *   (personne citée, étape 3), seulement si la civilité et le nom portent leur majuscule.
 */
export function formesDe(fiche: FicheCorpus): Forme[] {
  const formes = new Map<string, Forme>()
  const ajouter = (texte: string, libelle: string, issue: Issue, options: Partial<Forme> = {}) => {
    if (formes.has(texte)) return
    formes.set(texte, { fiche, texte, libelle, email: false, issue, secrets: fiche.secrets, rend: serrer(fiche.nom), ...options })
  }
  const graphies = [
    ...fiche.graphies.map((mots) => ({ graphie: mots, sure: true })),
    ...(fiche.graphiesDouteuses ?? []).map((mots) => ({ graphie: mots, sure: false })),
  ]
  for (const { graphie, sure } of graphies) {
    for (const jointure of JOINTURES) {
      if (jointure.douteuse && graphie.length < 2) continue
      const joint = (jointure.texte === ' ' ? graphie : graphie.map(sansPointFinal)).join(jointure.texte)
      const issue: Issue = sure && !jointure.douteuse ? 'remplacé' : 'jamais en clair'
      for (const [nomCasse, casse] of CASSES) {
        for (const decor of DECORS.filter(({ reduit }) => reduit || !jointure.douteuse)) {
          const nom = decor.poser(casse(joint))
          for (const civilite of jointure.douteuse ? [''] : fiche.civilites) {
            if (civilite && decor.sansCivilite) continue
            const libelle = `« ${graphie.join(' ')} », ${nomCasse}, ${jointure.libelle}, ${decor.libelle}${civilite ? `, après « ${civilite} »` : ''}`
            const rend = serrer(decor.poser(fiche.nom))
            ajouter(civilite ? `${casse(civilite)} ${nom}` : nom, libelle, issue, { rend })
            if (civilite && decor.libelle === 'nu') ajouter(`12${casse(civilite)} ${nom}`, `${libelle}, chiffre collé avant la civilité`, issue, { rend: `12${rend}` })
          }
        }
      }
      for (const [nomCasse, casse] of CASSES_IRREGULIERES) {
        for (const decor of DECORS.filter(({ reduit }) => reduit)) ajouter(decor.poser(casse(joint)), `« ${graphie.join(' ')} », ${nomCasse}, ${jointure.libelle}, ${decor.libelle}`, issue, { rend: serrer(decor.poser(fiche.nom)) })
      }
      // Adresse e-mail : mots reliés par « . », « - », « _ » ou collés ; sans accents, puis avec. Masquée avec l'adresse.
      if (['.', '-', '_', ''].includes(jointure.texte)) {
        const sansPoints = graphie.map((mot) => mot.replaceAll('.', ''))
        const locale = sansPoints.map(sansAccents).join(jointure.texte)
        ajouter(`${locale.toLowerCase()}@exemple.fr`, `« ${graphie.join(' ')} », adresse e-mail, ${jointure.libelle}`, 'remplacé', { email: true })
        ajouter(`${locale}@Exemple.fr`, `« ${graphie.join(' ')} », adresse e-mail à majuscules, ${jointure.libelle}`, 'remplacé', { email: true })
        ajouter(`${sansPoints.join(jointure.texte).toLowerCase()}@exemple.fr`, `« ${graphie.join(' ')} », adresse e-mail à lettres accentuées, ${jointure.libelle}`, 'remplacé', { email: true })
      }
    }
  }
  for (const graphie of fiche.autresGraphies ?? []) {
    for (const [nomCasse, casse] of CASSES) {
      for (const decor of DECORS.filter(({ reduit }) => reduit)) ajouter(decor.poser(casse(graphie)), `autre graphie « ${graphie} », ${nomCasse}, ${decor.libelle}`, 'remplacé', { rend: serrer(decor.poser(fiche.nom)) })
    }
  }
  for (const { mot, part, civilites = fiche.civilites } of fiche.parties ?? []) {
    const secrets = [serrer(mot)]
    for (const [nomCasse, casse] of part ? [] : CASSES_IRREGULIERES) {
      for (const decor of DECORS_DE_PARTIE.filter(({ reduit }) => reduit)) ajouter(decor.poser(casse(mot)), `mot « ${mot} » cité seul, ${nomCasse}, ${decor.libelle}`, 'jamais en clair', { secrets })
    }
    for (const [nomCasse, casse] of CASSES) {
      for (const decor of DECORS_DE_PARTIE) {
        const nom = decor.poser(casse(mot))
        const libelle = `mot « ${mot} » cité seul, ${nomCasse}, ${decor.libelle}`
        // Un mot qui « part » n'est suivi que nu : collé à un chiffre ou à un autre mot, il n'est plus du texte ordinaire.
        if (!part) ajouter(nom, libelle, 'jamais en clair', { secrets })
        else if (decor.libelle === 'nu') ajouter(nom, libelle, 'part', { secrets: [] })
        if (decor.sansCivilite) continue
        for (const civilite of civilites.filter(Boolean)) {
          // Personne reconnue par ses parties : civilité lue quelle que soit la casse. Sinon, personne citée (étape 3) :
          // la civilité et le nom s'écrivent avec leur majuscule.
          const issue: Issue = estPrincipale(fiche) || nomCasse !== 'minuscules' ? 'remplacé' : 'jamais en clair'
          const texte = `${casse(civilite)} ${nom}`
          const rend = estPrincipale(fiche) ? serrer(decor.poser(fiche.nom)) : serrer(texte)
          // Après une civilité, même un prénom courant ou un nom protégé désigne la personne : il ne doit pas partir.
          ajouter(texte, `${libelle}, après « ${civilite} »`, issue, { secrets, rend })
          if (decor.libelle === 'nu') ajouter(`12${texte}`, `${libelle}, après « ${civilite} » collée à un chiffre`, issue, { secrets, rend: `12${rend}` })
        }
      }
    }
  }
  return [...formes.values()]
}

/** Place du nom dans la phrase. Aucun mot porteur n'est un nom du corpus. */
export const PLACES: ReadonlyArray<readonly [string, (nom: string) => string]> = [
  ['début', (nom) => `${nom} doit 120 € au syndicat.`],
  ['milieu', (nom) => `Relance vers ${nom} envoyée hier.`],
  ['fin', (nom) => `Il faut rappeler ${nom}`],
]

export const AU_MILIEU = PLACES[1][1]

/**
 * Formes fixées, hors gabarit. `envoye` : texte envoyé attendu, mot pour mot (un envoi par texte) ; null : l'envoi est
 * REFUSÉ avant `fetch`. `retabli` : texte rendu par le rétablissement, s'il n'est pas le texte d'origine.
 */
export const FIXES: ReadonlyArray<{ quoi: string; texte: string; envoye: string | null; retabli?: string }> = [
  { quoi: 'jeton d’une adresse masquée qui porte les lettres d’un prestataire : il n’est pas lu', texte: 'Écrire à <email:3edf9a01> avant jeudi', envoye: 'Écrire à <email:3edf9a01> avant jeudi' },
  { quoi: 'prestataire d’un seul mot écrit comme dans sa fiche : remplacé (reprise n° 2 du 22/12/2026)', texte: 'Écrire à <email:3edf9a01> ; EDF relance', envoye: 'Écrire à <email:3edf9a01> ; Prestataire 1 relance' },
  { quoi: 'prestataire d’un seul mot sous une autre casse : pas remplacé, l’envoi est refusé', texte: 'edf relance, Edf aussi', envoye: null },
  { quoi: 'copropriété protégée qui porte le nom entier d’un copropriétaire : intacte (I5)', texte: 'AG de la Résidence Armel Moulin le 12', envoye: 'AG de la Résidence Armel Moulin le 12' },
  { quoi: 'le copropriétaire et la copropriété qui porte son nom, dans la même phrase', texte: 'Armel Moulin habite la Résidence Armel Moulin', envoye: 'Copropriétaire 1 habite la Résidence Armel Moulin' },
  { quoi: 'copropriété protégée au nom d’un prestataire d’un seul mot, et ce mot en nom commun : intacts (I5)', texte: 'AG de la Résidence Horizon ; vue jusqu’à l’horizon.', envoye: 'AG de la Résidence Horizon ; vue jusqu’à l’horizon.' },
  { quoi: 'raison sociale faite de mots de métier, citée sans sa forme juridique : du texte ordinaire, intact', texte: 'Contrôle annuel de la sécurité incendie', envoye: 'Contrôle annuel de la sécurité incendie' },
  { quoi: 'raison sociale faite de mots de métier, avec sa forme juridique', texte: 'Sécurité Incendie SAS passe jeudi', envoye: 'Prestataire 1 passe jeudi' },
  { quoi: 'contact sans civilité au libellé sans mot propre : du texte ordinaire, intact', texte: 'Appeler le Service dépannage', envoye: 'Appeler le Service dépannage' },
  { quoi: 'lettre de bâtiment, fonction après une civilité : pas une personne, intact', texte: 'Bâtiment M Escalier B ; M. Le Président ouvre la séance', envoye: 'Bâtiment M Escalier B ; M. Le Président ouvre la séance' },
  { quoi: 'civilité devant un nom de famille qui est un mot courant', texte: 'Mme Moulin a payé.', envoye: 'Copropriétaire 1 a payé.', retabli: 'Armel Moulin a payé.' },
  { quoi: 'payeur « NOM PRÉNOM » d’un copropriétaire : rattaché à sa fiche, son prénom courant ne bloque pas', texte: 'Virement M MORLAIX PIERRE ; une pierre est tombée', envoye: 'Virement Copropriétaire 1 ; une pierre est tombée', retabli: 'Virement Pierre Morlaix ; une pierre est tombée' },
  { quoi: 'casse irrégulière d’un nom de famille seul', texte: 'KErvaliec a payé, kERVALIEC aussi', envoye: null },
  { quoi: 'nom à majuscule intérieure, tel qu’il est enregistré', texte: 'Relance McDonald', envoye: null },
  { quoi: 'nom de famille qui est un prénom courant, fiche « NOM Prénom »', texte: 'Martin a payé 300 euros', envoye: null },
  { quoi: 'nom de famille qui est un mot de métier', texte: 'le charpentier est passé', envoye: null },
  { quoi: 'artisan en nom propre cité par son nom de famille', texte: 'Stervinou a envoyé son devis ; Lozach aussi', envoye: null },
  { quoi: 'faux encodage devant un nom, balise ou entité de césure dans un nom', texte: 'tantièmes 25%Loffic ; Ker<b>valiec</b> ; Kerva&shy;liec', envoye: null },
  { quoi: 'texte de courriel brut (« quoted-printable »)', texte: 'Relance Tr=C3=A9guidel envoy=C3=A9e', envoye: null },
  { quoi: 'initiale collée au nom, pluriel', texte: 'okervaliec a payé ; les Stanguens aussi', envoye: null },
  { quoi: 'civilité collée à un chiffre devant un nom absent de la base', texte: 'Pièce 20261203Mme Velasque jointe', envoye: 'Pièce 20261203 Personne 1 jointe' },
  { quoi: 'civilité collée au nom par son point', texte: 'Voir M.Velasque puis M.Lesneven', envoye: 'Voir Personne 1 puis Personne 2' },
  { quoi: 'personne morale au nom d’une copropriété : son nom entier seulement, le nom protégé part', texte: 'SCI Les Tilleuls doit 300 € ; élaguer les tilleuls', envoye: 'Copropriétaire 1 doit 300 € ; élaguer les tilleuls' },
  { quoi: 'libellé de couple relié par « & » : prénom et nom cités sans lui', texte: 'Gourves Elouan a payé', envoye: 'Personne 1 a payé', retabli: 'MR & MME GOURVES ELOUAN a payé' },
  { quoi: 'libellé de couple, civilité à point collée à « OU »', texte: 'Tugdual Pennec a payé', envoye: 'Personne 1 a payé', retabli: 'M.OU MME PENNEC TUGDUAL a payé' },
  { quoi: 'libellé de couple, « MME. » avec un point', texte: 'Virement RIOU KLERVI', envoye: 'Virement Personne 1', retabli: 'Virement M ET MME. RIOU KLERVI' },
  { quoi: 'libellé de couple cité en entier', texte: 'VIR MR & MME GOURVES ELOUAN', envoye: 'VIR Personne 1' },
  { quoi: 'source secondaire à un seul mot distinctif, après une civilité', texte: 'M. Tréguidel a payé', envoye: 'Personne 1 a payé', retabli: 'Succession Tréguidel a payé' },
  { quoi: 'prestataire dont le nom sans forme juridique est celui d’une copropriété : avec sa forme seulement', texte: 'Goélette Marine SARL a livré à la Résidence Goélette Marine', envoye: 'Prestataire 1 a livré à la Résidence Goélette Marine' },
  { quoi: 'mot courant qui est aussi un prénom de la base : intact', texte: 'Pierre tombée du mur ; mur de 3 m pierre apparente', envoye: 'Pierre tombée du mur ; mur de 3 m pierre apparente' },
  { quoi: 'prénom court, point, espace, nom : le nom de famille resté seul fait refuser', texte: 'Rendez-vous avec Léa. Stanguen viendra aussi.', envoye: null },
  { quoi: 'prénom et nom de deux propositions séparées par une virgule', texte: 'Rendez-vous avec Léa, Stanguen viendra aussi', envoye: null },
  { quoi: 'prénom et nom d’une même fiche reliés par « & »', texte: 'Léa & Stanguen ont signé', envoye: null },
  { quoi: 'SCI au nom fait de mots courants, citée sans sa forme juridique', texte: 'SCI Belle Vue doit 300 € ; belle vue sur la mer', envoye: null },
  { quoi: 'source secondaire à un seul mot distinctif, sans civilité', texte: 'Tréguidel a payé', envoye: null },
  { quoi: 'deux mots d’un nom de trois, en minuscules', texte: 'yves-marie doit 10 €', envoye: null },
  { quoi: 'deux prénoms d’un même nom reliés par « & »', texte: 'Yves & Marie sont passés', envoye: null },
  { quoi: 'caractère de contrôle ou exposant entre les deux mots', texte: 'VIR TREVOUX\u0001YANNIG ; ondine\u00B2kervaliec', envoye: null },
  { quoi: 'signe d’une autre écriture, entité ou balise entre les deux mots', texte: 'ondine\u0700kervaliec ; TREVOUX&nbsp;YANNIG ; Atelier<br>Brumaire', envoye: null },
  { quoi: 'nom seul en minuscules', texte: 'kervaliec doit combien ?', envoye: null },
  { quoi: 'nom collé à un mot par sa majuscule', texte: 'Pièce FactureKervaliec jointe', envoye: null },
  { quoi: 'nom d’un seul mot relié par un trait d’union', texte: 'Pièce 2026-12-Kervaliec jointe', envoye: null },
  { quoi: 'prestataire d’un seul mot relié par un trait d’union', texte: 'Pièce 2026-12-EDF jointe', envoye: null },
  { quoi: 'deux mots du nom séparés par une fin de phrase', texte: 'vu ondine. kervaliec ensuite', envoye: null },
  { quoi: 'prestataire cité par un seul mot de sa raison sociale', texte: 'Voir Lostanvec demain, puis Brumaire', envoye: null },
  { quoi: 'abréviation enregistrée sans point, citée épelée', texte: 'Devis S.T.E. Pradivel reçu', envoye: null },
  { quoi: 'prestataire sans sa forme juridique, un seul mot hors particules', texte: 'Le Goffic a livré', envoye: null },
  { quoi: 'retour à la ligne ou tabulation écrits en clair entre les deux mots', texte: String.raw`vu ondine\nkervaliec puis ondine\tkervaliec`, envoye: null },
  { quoi: 'lettre d’une autre écriture, marque combinante ou chiffre entre les deux mots', texte: 'vu ondine\u4E2Dkervaliec, ondine\u20DDkervaliec, ondine5kervaliec', envoye: null },
  { quoi: 'personne morale qui n’est pas un prestataire, citée sans sa forme juridique', texte: 'Pradigou Lanvern a payé', envoye: null },
  { quoi: 'contact sans civilité ou payeur d’un relevé cité par deux mots de son nom, dans l’autre ordre et en minuscules', texte: 'lesneven gurvan rappelle ; virement yannig, trevoux', envoye: null },
  { quoi: 'nom coupé par un trait d’union en fin de ligne', texte: 'Relance de Ker-\nvaliec envoyée', envoye: null },
  { quoi: 'nom de famille qui est une particule, dans l’ordre inverse', texte: 'Le Minh a payé', envoye: null },
  // Reprise n° 2 du 22/12/2026.
  { quoi: 'nom de famille neutre d’un prénom composé, avec un seul des deux prénoms', texte: 'Rémi Le a payé', envoye: null },
  { quoi: 'le même, dans l’autre ordre', texte: 'Le, Loïc', envoye: null },
  { quoi: 'mot propre et mot de métier d’une société à plusieurs mots propres', texte: 'Glaz Nettoyage a écrit', envoye: null },
  { quoi: 'nom de famille enregistré en un mot, écrit avec sa particule détachée', texte: 'Le Goff a payé', envoye: null },
  { quoi: 'le même, avec un trait d’union, en minuscules', texte: 'le-goff doit combien', envoye: null },
  { quoi: 'le même, dans un libellé de relevé tout en capitales', texte: 'VIR SEPA LE GOFF ERWAN', envoye: null },
  { quoi: 'nom de famille enregistré en un mot, écrit avec une apostrophe', texte: 'L’Hostis a payé', envoye: null },
  { quoi: 'nom coupé par une barre, une espace insécable ou un retour à la ligne', texte: 'Ker/valiec ; Ker\u00A0valiec ; Kerva\nliec', envoye: null },
  { quoi: 'nom épelé lettre à lettre (espaces, puis traits d’union)', texte: 'K e r v a l i e c doit 120 €', envoye: null },
  { quoi: 'le même, avec des traits d’union', texte: 'K-e-r-v-a-l-i-e-c doit 120 €', envoye: null },
  { quoi: 'octet Latin-1 d’un courriel brut ou d’une adresse web', texte: 'Tr=E9guidel doit 300 euros', envoye: null },
  { quoi: 'le même, dans une adresse web', texte: 'Tr%E9guidel doit 300 euros', envoye: null },
  { quoi: 'texte de courriel brut en minuscules', texte: 'Tr=c3=a9guidel doit', envoye: null },
  { quoi: 'texte mal décodé', texte: 'TrÃ©guidel doit', envoye: null },
  { quoi: 'accent posé à côté de sa lettre (PDF)', texte: 'Tre´guidel doit ; Tr´eguidel aussi', envoye: null },
  { quoi: 'entité sans point-virgule, échappement « \\x », commentaire HTML dans le nom', texte: String.raw`&#75ervaliec ; \x4Bervaliec ; Ker<!-- -->valiec`, envoye: null },
  { quoi: 'nom entre chevrons (balise gardée)', texte: 'Relance <Kervaliec> envoyée', envoye: null },
  { quoi: 'encodage à trois niveaux', texte: 'Relance %25254Bervaliec envoyée', envoye: null },
  { quoi: 'initiale collée au nom', texte: 'okervaliec a payé', envoye: null },
  { quoi: 'nom au pluriel', texte: 'les Kervaliecs ont payé', envoye: null },
  // Reprise n° 3 du 23/12/2026.
  { quoi: 'fiche suivie d’une mention entre parenthèses : le nom de famille, prénom courant, bloque seul', texte: 'Laurent doit 3 000 €', envoye: null },
  { quoi: 'fiche suivie de « et son épouse »', texte: 'Vincent conteste la résolution 4', envoye: null },
  { quoi: 'fiche « Nom, Prénom »', texte: 'Relance à faire : THOMAS doit 3 000 €', envoye: null },
  { quoi: 'échappement « \\u » de quatre chiffres suivi d’une lettre de a à f', texte: String.raw`Relance \u004bervaliec envoyée`, envoye: null },
  { quoi: 'le même, sur une lettre accentuée', texte: String.raw`M\u00e9dard doit 3 000 €`, envoye: null },
  { quoi: 'le même, dans un texte JSON collé', texte: String.raw`{"debiteur":"Lef\u00e8bvre","solde":1200}`, envoye: null },
  { quoi: 'octet Latin-1 d’une autre lettre que « é », courriel brut', texte: 'Besan=E7on doit 300 euros', envoye: null },
  { quoi: 'le même, dans une adresse web', texte: 'Clo%E2tre doit 300 euros', envoye: null },
  { quoi: 'ligature écrite en deux lettres', texte: 'Leboeuf a payé', envoye: null },
  { quoi: 'entité numérique à zéros de tête, balise écrite en entités', texte: '&#0000000075;ervaliec ; Ker&lt;b&gt;valiec&lt;/b&gt;', envoye: null },
  { quoi: 'prénom coupé en fin de ligne devant un nom de famille neutre (règle des deux mots)', texte: 'Ré-\nmi Le a payé', envoye: null },
  { quoi: 'le même, coupé par une balise', texte: 'Ré<b>mi</b> Le a payé', envoye: null },
  { quoi: 'nom de famille fait de deux mots neutres, écrit avec ses majuscules', texte: 'Relance : Le Dû conteste sa quote-part', envoye: null },
  { quoi: 'prestataire d’un seul mot qui est aussi le nom de famille d’une copropriétaire : pas remplacé, refus', texte: 'Petit a payé ses charges du 2e trimestre', envoye: null },
  { quoi: 'prestataire d’un seul mot, écrit comme dans sa fiche au milieu d’une phrase', texte: 'Le contrat Orange est à renégocier', envoye: 'Le contrat Prestataire 1 est à renégocier' },
  // Tour 6 (décision du 23/12/2026) : ancienne limite L15 fermée. En tête de phrase, le mot d'un prestataire d'un seul mot
  // peut être un mot ordinaire avec sa majuscule : pas une forme sûre, rien n'est réécrit, l'envoi est refusé.
  { quoi: 'prestataire d’un seul mot écrit comme dans sa fiche en tête de phrase : pas une forme sûre, refus (tour 6)', texte: 'Orange vif pour la porte du hall', envoye: null },
  // Reprise n° 4 du 23/12/2026. Une règle par texte : une règle retirée fait échouer le sien.
  // Reprise n° 5 du 23/12/2026 : attente remise à celle d'avant la reprise n° 4 (refus). Le payeur « KONE SA » porte le mot
  // du prestataire : doute. Le lever ferait réécrire un mot ordinaire (« Total HT » avec un payeur « TOTAL SA »).
  { quoi: 'prestataire d’un seul mot payé par virement sous sa raison sociale (« KONE SA ») : le mot est aussi celui d’un payeur, doute, refus', texte: 'Le contrat Kone arrive à échéance ; KONE SA a été payé.', envoye: null },
  { quoi: 'civilité devant un nom écrit avec une entité : la personne citée ne cache pas le début du nom', texte: 'Relance de Mme Tr&eacute;guidel reçue', envoye: null },
  { quoi: 'civilité devant un nom écrit avec un échappement', texte: String.raw`M. M\u00e9dard doit 3 000 €`, envoye: null },
  { quoi: 'civilité devant un nom coupé par une balise', texte: 'Mme Ker<b>valiec</b> a écrit', envoye: null },
  { quoi: 'civilité devant un nom coupé en fin de ligne', texte: 'Relance de Mme Tré-\nguidel reçue', envoye: null },
  { quoi: 'civilité devant un nom en deux morceaux, le second en minuscules', texte: 'Mme Ker valiec a écrit', envoye: null },
  { quoi: 'fiche de plus de deux mots pleins, tous prénoms courants', texte: 'Quentin doit 3 000 €', envoye: null },
  { quoi: 'fiche tout en capitales avec « SA » au milieu : pas une société', texte: 'Lanvaux doit 3 000 €', envoye: null },
  { quoi: 'retour à la ligne écrit en clair dans le nom, en minuscules : pas une simple espace', texte: String.raw`relance kerva\nliec envoyée`, envoye: null },
  { quoi: 'espace insécable dans le nom, en minuscules', texte: 'relance kerva\u00A0liec envoyée', envoye: null },
  { quoi: 'accent posé à côté de sa lettre dans un prénom gardé par la règle des deux mots', texte: 'Re´mi Le a payé', envoye: null },
  { quoi: 'échappement à accolades', texte: String.raw`Relance \u{4B}ervaliec envoyée`, envoye: null },
  { quoi: 'entité numérique à zéros de tête, seule', texte: 'Relance &#0000000075;ervaliec envoyée', envoye: null },
  { quoi: 'balise écrite en entités, seule', texte: 'Relance Ker&lt;b&gt;valiec&lt;/b&gt; envoyée', envoye: null },
  { quoi: '« &shy » sans point-virgule', texte: 'Relance Ker&shyvaliec envoyée', envoye: null },
  { quoi: 'entité encodée deux fois', texte: 'Tr&amp;amp;#233;guidel doit 300 euros', envoye: null },
  { quoi: 'lettres barrées écrites sans leur barre', texte: 'Ostergard a payé', envoye: null },
]

/**
 * LIMITES ATTENDUES : texte envoyé tel quel (ou sous la forme écrite ici), sans refus. Chaque numéro renvoie au tableau
 * « Limites connues » de docs/administrateur-judiciaire/README.md et au corps de la PR. Les numéros de pseudonyme sont
 * ceux d'un envoi qui ne porte que ce texte.
 */
export const LIMITES: ReadonlyArray<{ limite: string; quoi: string; texte: string; envoye: string }> = [
  { limite: 'L1', quoi: 'nom collé en minuscules à un mot étranger au nom', texte: 'Pièce facturekervaliec jointe', envoye: 'Pièce facturekervaliec jointe' },
  { limite: 'L1', quoi: 'nom écrit avec une lettre en trop', texte: 'Relance Kervaliecc', envoye: 'Relance Kervaliecc' },
  { limite: 'L1', quoi: 'nom de famille enregistré en un mot, écrit en deux mots en minuscules séparés par une espace (reprise n° 3)', texte: 'le goff doit combien', envoye: 'le goff doit combien' },
  { limite: 'L1', quoi: 'nom épelé, lettres séparées par des virgules (reprise n° 3)', texte: 'K, e, r, v, a, l, i, e, c doit 120 €', envoye: 'K, e, r, v, a, l, i, e, c doit 120 €' },
  { limite: 'L1', quoi: 'nom écrit en morceaux, la majuscule juste après un deux-points (comme un début de phrase)', texte: 'Débiteur : Kerva liec', envoye: 'Débiteur : Kerva liec' },
  { limite: 'L7', quoi: 'nom de famille fait de deux mots neutres, en minuscules', texte: 'le dû conteste', envoye: 'le dû conteste' },
  { limite: 'L7', quoi: 'initiale et nom de famille qui est une particule', texte: 'R. Le a payé', envoye: 'R. Le a payé' },
  { limite: 'L1', quoi: 'nom écrit avec une lettre d’un autre alphabet (« К » cyrillique)', texte: 'Relance \u041Aervaliec', envoye: 'Relance \u041Aervaliec' },
  { limite: 'L2', quoi: 'entrepreneur absent de la base, sans civilité, dans un devis', texte: 'Devis Couverture Velasque Frères — 1 200 €', envoye: 'Devis Couverture Velasque Frères — 1 200 €' },
  { limite: 'L4', quoi: 'nom absent de la base, sans civilité', texte: 'Appeler Ystarion Velasque demain', envoye: 'Appeler Ystarion Velasque demain' },
  { limite: 'L6', quoi: 'nom effacé de la base : reconnu seulement avec sa civilité', texte: 'Erwann Penhoadic a vendu ; M. Penhoadic a vendu', envoye: 'Erwann Penhoadic a vendu ; Personne 1 a vendu' },
  { limite: 'L7', quoi: 'nom de famille qui est aussi un nom protégé (ville), cité seul', texte: 'Morlaix a écrit hier', envoye: 'Morlaix a écrit hier' },
  { limite: 'L7', quoi: 'prénom courant d’une personne de la base, cité seul', texte: 'Jean a rappelé hier', envoye: 'Jean a rappelé hier' },
  { limite: 'L7', quoi: 'nom d’un prestataire d’un seul mot qui est aussi une copropriété citée sans « Résidence »', texte: 'Horizon a livré hier', envoye: 'Horizon a livré hier' },
  { limite: 'L12', quoi: 'nom de famille qui est une particule, cité seul avec sa civilité : un autre pseudonyme que la fiche', texte: 'Mme Le est venue', envoye: 'Personne 1 est venue' },
  { limite: 'L15', quoi: 'FAUX REMPLACEMENT : deux mots courants qui se suivent et forment le nom complet d’une fiche (« Rose Petit »)', texte: 'Mosaïque rose petit format', envoye: 'Mosaïque Copropriétaire 1 format' },
  { limite: 'L15', quoi: 'FAUX REMPLACEMENT : les mêmes dans l’autre ordre, à un accent près', texte: 'Le petit rosé du buffet', envoye: 'Le Copropriétaire 1 du buffet' },
  { limite: 'L15', quoi: 'FAUX REMPLACEMENT : une rue qui porte le nom complet d’une fiche (rétablie telle quelle dans la réponse)', texte: 'Livraison au 3 rue Armel Moulin', envoye: 'Livraison au 3 rue Copropriétaire 1' },
]

/**
 * I3, listes : chaque nom d'une liste garde son pseudonyme, quel que soit le signe qui le sépare du suivant. Le nom
 * inversé d'un prénom composé (« Marie Trémeur Yves » pour « Yves-Marie Trémeur ») n'avale pas la fiche « Marie
 * Trémeur » et le prénom de la personne suivante.
 */
export const LISTES: ReadonlyArray<{ quoi: string; texte: string; noms: readonly string[] }> = [
  { quoi: 'liste à virgules', texte: 'Présents : Marie Trémeur, Yves Kerlouan', noms: ['Marie Trémeur', 'Yves Kerlouan'] },
  { quoi: 'liste à la ligne', texte: 'Présents :\nMarie Trémeur\nYves Kerlouan', noms: ['Marie Trémeur', 'Yves Kerlouan'] },
  { quoi: 'liste à barres obliques', texte: 'Marie Trémeur / Yves Kerlouan / Basile Roc', noms: ['Marie Trémeur', 'Yves Kerlouan', 'Basile Roc'] },
  { quoi: 'liste sans signe', texte: 'Marie Trémeur Yves Kerlouan', noms: ['Marie Trémeur', 'Yves Kerlouan'] },
  { quoi: 'liste à trois, prénom composé compris', texte: 'Marie Trémeur, Yves Kerlouan et Yves-Marie Trémeur', noms: ['Marie Trémeur', 'Yves Kerlouan', 'Yves-Marie Trémeur'] },
  { quoi: 'prénom composé dans l’ordre d’un relevé', texte: 'TREMEUR YVES MARIE, puis Marie Trémeur', noms: ['Yves-Marie Trémeur', 'Marie Trémeur'] },
]

/**
 * Noms absents de la base, apportés par l'envoi lui-même : nom affiché par l'écran (expéditeur d'un courriel), champ de
 * nom du contexte, et champ de nom réduit à un mot en minuscules (seule l'étape 0, « le champ entier », le remplace).
 */
export const HORS_BASE = {
  ecran: { nom: 'Nolwenn Ploumarec', message: 'Courriel de Nolwenn Ploumarec : rappeler Mme Ploumarec, puis PLOUMAREC NOLWENN', secrets: ['ploumarec'] },
  contexte: { nom: 'Riwal Kermabon', message: 'M. Kermabon doit combien ? Et riwal kermabon ?', secrets: ['kermabon'] },
  champEntier: { nom: 'guivinec', message: 'Et ensuite ?', secrets: ['guivinec'] },
} as const

/**
 * Phrases ordinaires (procès-verbal, courriel, devis) qui ne citent personne de la base, dont beaucoup portent un
 * homonyme d'un nom connu (ville, rue, mot courant). `refus` : null, la phrase part INTACTE (I4, I5) ; sinon, les mots
 * qui font refuser l'envoi — un FAUX REFUS, mesuré ici et rapporté au référent métier. Jamais altérée.
 */
export const ORDINAIRES: ReadonlyArray<{ genre: 'PV' | 'courriel' | 'devis'; texte: string; refus: readonly string[] | null }> = [
  { genre: 'PV', texte: 'Le président ouvre la séance à 18 h 30 et constate que le quorum est atteint.', refus: null },
  { genre: 'PV', texte: 'Résolution n° 4 : ravalement de la façade nord, budget de 48 000 € TTC.', refus: null },
  { genre: 'PV', texte: 'L’assemblée approuve les comptes de l’exercice clos le 31/12/2025.', refus: null },
  { genre: 'PV', texte: 'Résidence Roc-sur-Mer : la toiture fuit', refus: null },
  { genre: 'PV', texte: 'Résidence Roc sur Mer : fuite', refus: null },
  { genre: 'PV', texte: 'Où en est la Résidence Les Tilleuls ?', refus: null },
  { genre: 'PV', texte: 'Ravalement de la Résidence Les Tilleuls voté', refus: null },
  { genre: 'PV', texte: 'Ravalement de la Résidence Goélette Marine voté', refus: null },
  { genre: 'PV', texte: 'Audience au tribunal judiciaire de Morlaix', refus: null },
  { genre: 'PV', texte: 'Réparer la roue du moulin ; élaguer les tilleuls', refus: ['Moulin'] },
  { genre: 'PV', texte: 'Élagage des tilleuls de la cour voté à la majorité de l’article 24.', refus: null },
  { genre: 'PV', texte: 'Travaux de toiture : remplacement du zinc des chéneaux.', refus: ['du Zinc', 'Zinc'] },
  { genre: 'PV', texte: 'Une pierre est tombée du mur ; un roc aussi.', refus: ['Roc'] },
  { genre: 'PV', texte: 'Le petit local du rez-de-chaussée est affecté aux vélos.', refus: ['Petit'] },
  { genre: 'PV', texte: 'En vue de la prochaine assemblée, le conseil syndical se réunit le 12.', refus: null },
  { genre: 'PV', texte: 'Le règlement interdit de masquer la belle vue sur la mer par des stores.', refus: ['Belle Vue'] },
  { genre: 'PV', texte: 'Pose d’un rosier et d’une rose trémière dans le massif de l’entrée.', refus: null },
  { genre: 'PV', texte: 'Désignation du scrutateur et du secrétaire de séance.', refus: null },
  { genre: 'PV', texte: 'Fonds travaux : cotisation portée à 5 % du budget prévisionnel.', refus: null },
  { genre: 'PV', texte: 'Mur de 2m pierre apparente, 150m roc.', refus: ['Roc'] },
  { genre: 'courriel', texte: 'Bonjour, la porte du garage ne ferme plus depuis mardi.', refus: null },
  { genre: 'courriel', texte: 'Livraison à Roc-sur-Mer jeudi', refus: null },
  { genre: 'courriel', texte: 'Le couvreur passe à Morlaix lundi', refus: null },
  { genre: 'courriel', texte: 'Couvreur à prévenir avant le 12', refus: null },
  { genre: 'courriel', texte: 'Assureur M.A.I.F. prévenu', refus: null },
  { genre: 'courriel', texte: 'Appartement avec belle vue sur la mer', refus: ['Belle Vue'] },
  // Reprise n° 2 du contrôle adverse (M2) : « Michel » de la fiche « Michel Simon » bloque de nouveau (déjà refusée).
  { genre: 'courriel', texte: 'Rendez-vous rue Saint-Michel, puis place Saint Michel', refus: ['Saint Michel', 'Michel'] },
  { genre: 'courriel', texte: 'Vue sur le Mont-Blanc depuis le lot 12', refus: ['Mont Blanc'] },
  { genre: 'courriel', texte: 'Merci de me rappeler au sujet de la fuite dans la cave.', refus: null },
  { genre: 'courriel', texte: 'Le mur blanc de l’escalier est à repeindre.', refus: null },
  { genre: 'courriel', texte: 'Un petit dégât des eaux est apparu au plafond du palier.', refus: ['Petit'] },
  { genre: 'courriel', texte: 'Je vous écris de Saint-Brieuc, où je réside l’hiver.', refus: null },
  { genre: 'courriel', texte: 'La marine nationale occupe l’immeuble voisin.', refus: null },
  // Reprise n° 3 du contrôle adverse (R5) : « Marie » est aussi un nom de famille répandu ; la fiche « Marie Trémeur » le
  // fait bloquer seul, comme « Martin » ou « Thomas » (M2). Coût mesuré : ces deux phrases posent la question.
  { genre: 'courriel', texte: 'Le jean et la marie-louise du cadre sont restés dans le hall.', refus: ['Marie'] },
  { genre: 'courriel', texte: 'Pouvez-vous m’envoyer le dernier appel de fonds ?', refus: null },
  { genre: 'courriel', texte: 'Le syndic précédent n’a pas transmis les archives.', refus: null },
  { genre: 'courriel', texte: 'Rendez-vous au pied du mont, près de la goélette amarrée au port.', refus: null },
  { genre: 'courriel', texte: 'L’interphone du bâtiment B est en panne depuis lundi.', refus: null },
  { genre: 'courriel', texte: 'Yves Rocher livre le colis à la loge.', refus: null },
  { genre: 'courriel', texte: 'La fête de la Sainte-Anne et de la Sainte-Sophie aura lieu dans la cour.', refus: null },
  { genre: 'devis', texte: 'Devis de plomberie : remplacement de la colonne d’eaux usées, 3 400 € HT.', refus: null },
  { genre: 'devis', texte: 'DEVIS ROC SUR MER', refus: null },
  { genre: 'devis', texte: 'Couverture en zinc à joint debout, 85 m².', refus: ['Zinc'] },
  { genre: 'devis', texte: 'Fourniture et pose de pierre de taille, finition brumaire.', refus: ['Brumaire'] },
  { genre: 'devis', texte: 'Peinture blanc cassé sur les murs de la cage d’escalier.', refus: null },
  { genre: 'devis', texte: 'Atelier de menuiserie : reprise de la porte d’entrée, 1 250 € HT.', refus: null },
  { genre: 'devis', texte: 'Toiture : dépose des ardoises, pose d’un écran sous toiture.', refus: null },
  { genre: 'devis', texte: 'Remplacement du petit bois des fenêtres du 2e étage.', refus: ['Petit'] },
  { genre: 'devis', texte: 'Échafaudage côté belle façade, vue dégagée exigée par le voisin.', refus: null },
  { genre: 'devis', texte: 'Travaux à Morlaix, déplacement compris.', refus: null },
  { genre: 'devis', texte: 'Entreprise générale du bâtiment, garantie décennale en cours.', refus: null },
  { genre: 'devis', texte: 'Curage du réseau, passage caméra, rapport sous 8 jours.', refus: null },
  { genre: 'devis', texte: 'Marbre rose du hall : ponçage et cristallisation.', refus: null },
  { genre: 'devis', texte: 'Acompte de 30 % à la commande, solde à la réception.', refus: null },
  { genre: 'devis', texte: 'Fourniture d’un roc décoratif pour le jardin, 240 € HT.', refus: ['Roc'] },
  { genre: 'devis', texte: 'Étanchéité de la terrasse du mont-de-piété voisin, hors lot.', refus: null },
  { genre: 'devis', texte: 'Mise en sécurité électrique des parties communes, 2 100 € HT.', refus: null },
  { genre: 'devis', texte: 'Remplacement de la goélette décorative du hall (maquette), 90 €.', refus: null },
  { genre: 'devis', texte: 'Nettoyage des chéneaux et des descentes d’eaux pluviales.', refus: null },
  { genre: 'devis', texte: 'Validité du devis : 3 mois. TVA à 10 %.', refus: null },
  // Reprise du 22/12/2026 : phrases que le remplacement abîmait.
  { genre: 'PV', texte: 'AG de la Résidence Horizon ; vue jusqu’à l’horizon.', refus: null },
  { genre: 'PV', texte: 'M. Le Président ouvre la séance ; Mme La Présidente la lève.', refus: null },
  { genre: 'PV', texte: 'Bâtiment M Escalier B : interphone en panne.', refus: null },
  { genre: 'PV', texte: 'Assemblée de la Résidence Armel Moulin convoquée le 12.', refus: null },
  { genre: 'courriel', texte: 'Appeler le service dépannage avant midi.', refus: null },
  { genre: 'courriel', texte: 'Le charpentier passera jeudi pour la toiture.', refus: ['Charpentier'] },
  { genre: 'devis', texte: 'Contrôle annuel de la sécurité incendie des parties communes.', refus: null },
  { genre: 'devis', texte: 'Répartition : 25%Bâtiment A, 75%Bâtiment B.', refus: null },
  // Reprise n° 2 du 22/12/2026 : fonctions citées après une civilité et un article (elles devenaient « Personne N »).
  { genre: 'PV', texte: 'Monsieur Le Liquidateur a répondu ; Madame La Gestionnaire du syndic aussi.', refus: null },
  { genre: 'PV', texte: 'M. Le Conseil Syndical se réunit ; Monsieur L’Huissier passe jeudi.', refus: null },
  { genre: 'PV', texte: 'Madame La Comptable, Monsieur Le Vice-Président et Monsieur Le Responsable Technique sont présents.', refus: null },
  { genre: 'PV', texte: 'Madame La Rapporteure donne lecture du rapport.', refus: null },
  // Signatures et salutations par un prénom, voies au nom d'un saint, marque d'un ascensoriste.
  { genre: 'courriel', texte: 'Cordialement, Marie', refus: ['Marie'] },
  { genre: 'courriel', texte: 'Bonne journée, Yves', refus: null },
  { genre: 'courriel', texte: 'Si mon voisin est d’accord, je signerai le devis.', refus: null },
  { genre: 'devis', texte: 'Traitement du bois de la charpente, 2 couches.', refus: null },
  // Reprise n° 3 du 23/12/2026 : signature et salutation par un prénom qui bloque (fiche sans indice sûr), vocabulaire de
  // recouvrement, couleur qui est aussi une marque, lettres de bâtiments.
  { genre: 'courriel', texte: 'Cordialement, Sylvie', refus: ['SYLVIE'] },
  { genre: 'courriel', texte: 'Bonjour Laurent, merci pour votre retour.', refus: ['Laurent'] },
  { genre: 'PV', texte: 'Il reste à réclamer le dû aux copropriétaires débiteurs.', refus: null },
  { genre: 'devis', texte: 'Peinture orange vif pour la porte du local vélos.', refus: ['Orange'] },
  { genre: 'PV', texte: 'Ravalement des bâtiments A, B, C voté à l’unanimité.', refus: null },
]

/** I3 : deux fiches dont l'une a pour variante le nom exact de l'autre ; chacune garde son pseudonyme, dans les deux ordres. */
export const HOMONYMES: ReadonlyArray<{ role: 'coproprietaires' | 'prestataires'; noms: readonly [string, string] }> = [
  { role: 'coproprietaires', noms: ['Jean P. Duffour', 'Jean Duffour'] },
  { role: 'coproprietaires', noms: ['Jean P. Duffour', 'Duffour Jean'] },
  // Deux fiches de la même table aux noms inversés : deux personnes (seule une source secondaire se rattache, MEMES_PERSONNES).
  { role: 'coproprietaires', noms: ['Gwenhael Stervinou', 'Stervinou Gwenhael'] },
  { role: 'prestataires', noms: ['Atelier Brumaire SARL', 'Atelier Brumaire'] },
  { role: 'prestataires', noms: ['A.B.C. Plomberie', 'ABC Plomberie'] },
  { role: 'prestataires', noms: ['Ets. Lostanvec', 'Ets Lostanvec'] },
]

/** I3, à l'inverse : une même personne enregistrée dans les deux ordres par deux sources ; un seul pseudonyme. */
export const MEMES_PERSONNES: ReadonlyArray<{ coproprietaire: string; secondaire: string }> = [
  { coproprietaire: 'Yann Kerdoncuff', secondaire: 'M KERDONCUFF YANN' },
  { coproprietaire: 'Yann Kerdoncuff', secondaire: 'KERDONCUFF Yann' },
  { coproprietaire: 'Yann Erwan Kerdoncuff', secondaire: 'KERDONCUFF YANN ERWAN' },
]

/** Pseudonymes écrits dans un texte envoyé. */
export const pseudonymesDans = (texte: string): string[] => texte.match(/(?:Copropriétaire|Prestataire|Personne) \d+/gu) ?? []

/**
 * Base « réaliste » (reprise du 22/12/2026) : les quarante noms de famille les plus portés en France, chacun avec un
 * prénom courant, et trois prestataires. Les noms de famille qui sont aussi des mots courants (« Petit », « Blanc »,
 * « Roux », « Fontaine », « Bonnet ») y font refuser des phrases ordinaires : le taux mesuré sur `PHRASES_REALISTES`
 * est rapporté au référent métier (README, point P1-g). Aucune de ces personnes n'existe : noms et prénoms sont tirés
 * de listes de fréquence, appariés dans l'ordre.
 */
const FAMILLES_REPANDUES =
  'Martin Bernard Thomas Petit Robert Richard Durand Dubois Moreau Laurent Simon Michel Lefebvre Leroy Roux David Bertrand Morel Fournier Girard Bonnet Dupont Lambert Fontaine Rousseau Vincent Muller Lefevre Faure André Mercier Blanc Guérin Boyer Garnier Chevalier François Legrand Gauthier Garcia'.split(' ')
const PRENOMS_REPANDUS = 'Nathalie Sylvie Isabelle Catherine Christine Philippe Alain Patrick Christophe Pascal'.split(' ')

export const NOMS_REALISTES: NomsConnus = {
  coproprietaires: FAMILLES_REPANDUES.map((famille, i) => `${PRENOMS_REPANDUS[i % PRENOMS_REPANDUS.length]} ${famille}`),
  prestataires: ['Otis SAS', 'Atlantic Plomberie SARL', 'Net Hall Propreté'],
  personnes: [],
  complets: [],
  proteges: ['Résidence Les Tilleuls', 'Nantes', 'Tribunal judiciaire de Nantes'],
}

/** Phrases ordinaires (procès-verbal, courriel, devis) lues avec la base réaliste : aucune ne cite une personne. */
export const PHRASES_REALISTES: readonly string[] = [
  'Le président de séance constate que le quorum est atteint.',
  'L’assemblée générale approuve les comptes de l’exercice 2025.',
  'Résolution n° 7 : travaux de remplacement du petit portillon côté rue.',
  'Le conseil syndical propose de repeindre la cage d’escalier en blanc cassé.',
  'Les copropriétaires demandent la pose d’une fontaine à eau dans le hall.',
  'Vote du budget prévisionnel : 62 000 € adopté à la majorité de l’article 24.',
  'Mandat donné au syndic pour consulter trois entreprises.',
  'Désignation du scrutateur et du secrétaire de séance.',
  'Le petit local poubelles sera réaménagé.',
  'Contrat d’entretien de l’ascenseur renouvelé pour trois ans.',
  'Les travaux de ravalement débuteront en avril.',
  'Fixation du montant de la cotisation au fonds travaux à 5 %.',
  'Bonjour, une fuite d’eau est apparue au plafond de ma salle de bains.',
  'Pouvez-vous m’adresser le dernier appel de fonds ?',
  'Le portail ne ferme plus depuis lundi, merci d’intervenir.',
  'Un petit dégât des eaux chez le voisin du dessous.',
  'Je vous confirme ma présence à l’assemblée du 12 juin.',
  'Le chat roux du 3e étage abîme les plantations.',
  'La lumière du hall reste allumée toute la nuit.',
  'Je souhaite contester la répartition des charges de chauffage.',
  'Merci de me transmettre le règlement de copropriété.',
  'Le colis a été déposé à la loge.',
  'Nous serons absents du 1er au 15 août.',
  'Le digicode ne fonctionne plus.',
  'Peinture acrylique blanc mat, deux couches, 1 250 € HT.',
  'Remplacement de la colonne d’eaux usées, 3 400 € HT.',
  'Fourniture et pose d’un petit bloc porte, 480 € HT.',
  'Nettoyage des parties communes deux fois par semaine.',
  'Pose de carrelage blanc 30 x 30, 42 m².',
  'Dépose et repose des gouttières en zinc.',
  'Remplacement de la serrure de la porte d’entrée.',
  'Acompte de 30 % à la commande.',
  'Validité du devis : 3 mois.',
  'Fourniture d’un bonnet de cheminée en inox.',
  'Main-d’œuvre : 2 compagnons, 3 jours.',
  'Garantie décennale en cours de validité.',
  // Reprise n° 2 du 22/12/2026 : signatures et salutations par un prénom, voies au nom d'un saint ou d'une personne,
  // marque d'un ascensoriste, article ou mot-outil suivi d'un mot courant (« du bois », « le grand », « si mon »).
  'Cordialement, Nathalie',
  'Bonne journée, Sylvie',
  'Bien à vous, Philippe',
  'Bonjour Catherine, merci pour votre retour.',
  'Isabelle, du conseil syndical, vous rappellera demain.',
  'Livraison rue Saint-Martin, puis boulevard Saint-Michel.',
  'Rendez-vous place Saint-Laurent à 9 h.',
  'Le cabinet est situé rue Claude Bernard.',
  'Contrat Otis à renégocier avant la fin de l’année.',
  'Si mon voisin est d’accord, je signerai le devis.',
  'Traitement du bois de la charpente, 2 couches.',
  'Le grand hall sera repeint en mai.',
  'Réfection du pont de la terrasse.',
  'La porte du garage a été forcée dimanche.',
  // Reprise n° 3 du 23/12/2026 : signatures et salutations par un prénom qui est aussi un nom de famille de la base (onze
  // des quarante noms les plus portés sont des prénoms courants), et le grand livre de la comptabilité.
  'Cordialement, Michel',
  'Bonjour Thomas, merci pour votre retour.',
  'Bien à vous, François',
  'Vincent passera demain relever les compteurs.',
  'Bonne journée, David',
  'Cordialement, Laurent',
  'Peux-tu vérifier le grand livre de l’exercice 2025 ?',
  'Le grand livre est à jour.',
]

/**
 * Base « article + mot courant » (reprise n° 3 du 23/12/2026) : onze noms de famille répandus qui se lisent aussi comme
 * un article suivi d'un mot courant (« Laporte », « Lemaire », « Delacour »…), trois de la base réaliste (« Legrand »,
 * « Dubois », « Dupont ») et un prestataire à sigle. Elle sert à mesurer la règle du nom écrit en morceaux, l'ancienne
 * (tout recoller) et la nouvelle (majuscule hors début de phrase, ou séparateur qui n'est pas une espace) : point P1-j.
 * Aucune de ces personnes n'existe.
 */
export const NOMS_ARTICLES: NomsConnus = {
  coproprietaires: [
    'Sylvie Laporte', 'Alain Lemaire', 'Christine Lacour', 'Pascal Larue', 'Patrick Lebon', 'Philippe Legros', 'Isabelle Laplace', 'Catherine Lasalle', 'Christophe Delacour',
    'Nathalie Lebas', 'Alain Leblanc', 'Sylvie Legrand', 'Pascal Dubois', 'Patrick Dupont',
  ],
  prestataires: ['A.B.C. Plomberie'],
  personnes: [],
  complets: [],
  proteges: [],
}

/** Phrases ordinaires (procès-verbal, courriel, devis, comptabilité) lues avec la base « article + mot courant ». */
export const PHRASES_ARTICLES: readonly string[] = [
  'La porte du local vélos ne ferme plus depuis mardi.',
  'Remplacement de la serrure de la porte du garage.',
  'Le maire de la commune a pris un arrêté de péril.',
  'La cour intérieure est encombrée de vélos.',
  'Les poubelles sont sorties dans la rue le lundi.',
  'Merci de joindre le bon de commande signé.',
  'Fissures dans le gros œuvre du bâtiment B.',
  'Un véhicule stationne sur la place réservée aux pompiers.',
  'La salle de bains du 2e étage est inondée.',
  'Peinture de la cage d’escalier : le blanc a jauni.',
  'Le bas de la façade est taché par l’humidité.',
  'Accès par le portillon de la cour, côté jardin.',
  'Peux-tu vérifier le grand livre de l’exercice 2025 ?',
  'Traitement du bois de la charpente, 2 couches.',
  'Réfection du pont de la terrasse.',
  'Le gros des travaux sera terminé en juin.',
  'Ravalement des bâtiments A, B, C voté à l’unanimité.',
  'Lots a, b, c : appel de fonds du 2e trimestre.',
  // Deux tournures qui restent refusées avec la nouvelle règle : lettres en capitales séparées par des espaces, titre tout en capitales.
  'Escaliers A B C D : peinture des contremarches.',
  'DEVIS — REMPLACEMENT DE LA PORTE DU GARAGE',
]

/**
 * Mesures de la reprise n° 4 du 23/12/2026 (point P1-m) : ce que les trois premières ne voyaient pas.
 *
 * Tournures judiciaires lues avec la base « article + mot courant » : « le Maire », « la Cour » s'écrivent avec une
 * majuscule, qui est l'indice d'un nom écrit en morceaux (« Lemaire », « Lacour »).
 */
export const TOURNURES_JUDICIAIRES: readonly string[] = [
  'Monsieur le Maire a pris un arrêté de péril.',
  'La Cour d’appel de Rennes a confirmé le jugement.',
  'Un pourvoi est formé devant la Cour de cassation.',
  'Le Tribunal a désigné un administrateur provisoire.',
  'Ordonnance du Président du tribunal judiciaire du 3 mars.',
  'Le Maire et le Préfet ont été informés de la situation.',
]

/** Devis collé tel qu'il est écrit, une ligne par poste. */
export const DEVIS_COLLE = [
  'Devis n° 2026-114 — remplacement de la porte du local vélos',
  'Dépose de l’ancienne porte et évacuation en déchetterie',
  'Fourniture et pose d’un bloc-porte métallique, serrure trois points',
  'Reprise du seuil et du bas de la cloison, traitement du bois de l’huisserie',
  'Peinture des tableaux : le blanc d’origine, deux couches',
  'Nettoyage de la cour et de la rue après travaux',
  'Total HT : 2 480 € — TVA 10 % — acompte de 30 % à la commande',
].join('\n')

/**
 * Paragraphes d'un courriel et d'un procès-verbal. Collés depuis un PDF ou un courriel, ils arrivent coupés en lignes :
 * un retour à la ligne entre un article et le mot qui le suit (« de la⏎porte ») est un indice de nom écrit en morceaux.
 */
export const PARAGRAPHES_COLLES: readonly string[] = [
  'Bonjour, je vous signale que la porte du garage ne ferme plus depuis mardi et que le bas de la façade côté cour est taché par l’humidité. Le gros des travaux de la rue doit commencer en juin ; pouvez-vous demander au maire de la commune si la place réservée aux pompiers sera maintenue ? Le bon de commande signé est joint. Merci de vérifier aussi le grand livre de l’exercice, car le pont de la terrasse et la salle commune n’y figurent pas.',
  'Résolution n° 6 : l’assemblée décide le remplacement de la porte du hall et la réfection de la salle de réunion. Le maire a pris un arrêté de péril sur le mur de la cour ; le syndic saisira le tribunal si le gros œuvre n’est pas repris. Le bon état de la place de stationnement et du bas de la rampe sera vérifié. Traitement du bois de la charpente voté à la majorité de l’article 24.',
]

/** Largeurs de ligne essayées (colonnes). */
export const LARGEURS_DE_LIGNE: readonly number[] = [50, 60, 70, 80, 90]

/** Texte coupé en lignes d'au plus `largeur` caractères, aux espaces, comme un PDF ou un courriel en texte brut. */
export function couperEnLignes(texte: string, largeur: number): string {
  const lignes: string[] = []
  let ligne = ''
  for (const mot of texte.split(' ')) {
    if (ligne && ligne.length + 1 + mot.length > largeur) {
      lignes.push(ligne)
      ligne = mot
    } else ligne = ligne ? `${ligne} ${mot}` : mot
  }
  return [...lignes, ligne].join('\n')
}

/**
 * Formats de fiche d'un copropriétaire, pour mesurer ce que coûte une signature ou une salutation par le prénom
 * (« Cordialement, Nathalie ») selon la façon dont la fiche est saisie. Dix fiches par format : un prénom courant et un
 * nom de famille répandu qui n'est pas un prénom ; le format à trois mots ajoute le prénom suivant de la liste.
 */
export const FORMATS_DE_FICHE: ReadonlyArray<readonly [string, (prenom: string, nom: string, second: string) => string]> = [
  ['Prénom Nom', (prenom, nom) => `${prenom} ${nom}`],
  ['M. et Mme Prénom Nom', (prenom, nom) => `M. et Mme ${prenom} ${nom}`],
  ['Succession Prénom Nom', (prenom, nom) => `Succession ${prenom} ${nom}`],
  ['M. et Mme NOM Prénom', (prenom, nom) => `M. et Mme ${nom.toUpperCase()} ${prenom}`],
  ['NOM PRÉNOM', (prenom, nom) => `${nom} ${prenom}`.toUpperCase()],
  ['Prénom Nom (indivision)', (prenom, nom) => `${prenom} ${nom} (indivision)`],
  ['Indivision Prénom Nom', (prenom, nom) => `Indivision ${prenom} ${nom}`],
  ['Prénom Prénom Nom', (prenom, nom, second) => `${prenom} ${second} ${nom}`],
  ['Prénom Nom et son épouse', (prenom, nom) => `${prenom} ${nom} et son épouse`],
]
const FAMILLES_SANS_PRENOM = 'Durand Dubois Moreau Lefebvre Leroy Roux Morel Fournier Girard Bonnet'.split(' ')

/** Base de dix fiches saisies dans un format, et les dix signatures par le prénom de ces fiches. */
export function baseAuFormat(format: (prenom: string, nom: string, second: string) => string): { noms: NomsConnus; signatures: string[] } {
  const fiches = PRENOMS_REPANDUS.map((prenom, i) => format(prenom, FAMILLES_SANS_PRENOM[i], PRENOMS_REPANDUS[(i + 1) % PRENOMS_REPANDUS.length]))
  return { noms: { coproprietaires: fiches, prestataires: [], personnes: [], complets: [], proteges: [] }, signatures: PRENOMS_REPANDUS.map((prenom, i) => (i % 2 ? `Bonjour ${prenom},` : `Cordialement, ${prenom}`)) }
}

/** Repère posé à la place du nom pour bâtir la phrase attendue au rétablissement (I2) : aucune phrase du corpus ne le porte. */
const REPERE = 'zqzqz'

/** Phrase entière, serrée, que le rétablissement doit rendre pour cette forme posée par `phrase` (I2 : égalité, pas inclusion). */
export const retabliAttendu = (phrase: (nom: string) => string, forme: Forme): string => serrer(phrase(REPERE)).replace(REPERE, forme.rend)

/**
 * Reprise n° 5 du 23/12/2026 : fiches de personne qui ne montrent pas sûrement leur nom de famille, que la reprise n° 4
 * lisait comme sûres. Une civilité ou une initiale collée au nom sans point ni espace (« M.MARTIN PAUL ») n'est pas une
 * initiale ; une mention ou un mot voisin écrit en capitales (« LOT 12 », « (USUFRUITIER) », « née KERVALIEC ») ne dit
 * pas quel mot est le nom de famille. Chaque fiche est essayée seule dans sa base : le mot cité seul (`mot`, un prénom
 * courant qui peut être le nom de famille, ou depuis le tour 6 le mot d'un lot porté comme nom) fait refuser l'envoi, à
 * chaque place et en clé d'objet.
 */
export const FICHES_SANS_INDICE: ReadonlyArray<{ fiche: string; mot: string; quoi: string }> = [
  { fiche: 'M.MARTIN PAUL', mot: 'Martin', quoi: 'civilité collée au nom, tout en capitales' },
  { fiche: 'M.MARTIN Paul', mot: 'Martin', quoi: 'civilité collée au nom en capitales, prénom en minuscules' },
  { fiche: 'A.MARTIN PAUL', mot: 'Martin', quoi: 'initiale collée au nom, tout en capitales' },
  { fiche: 'J.P.MARTIN Paul', mot: 'Martin', quoi: 'deux initiales collées au nom' },
  { fiche: 'M.BERNARD THOMAS', mot: 'Bernard', quoi: 'civilité collée au nom, deux prénoms courants' },
  { fiche: 'Paul Martin - LOT 12', mot: 'Martin', quoi: 'mention de lot en capitales après un tiret' },
  { fiche: 'Martin Paul (LOT 12)', mot: 'Martin', quoi: 'mention de lot en capitales entre parenthèses' },
  { fiche: 'Paul Martin (USUFRUITIER)', mot: 'Martin', quoi: 'qualité en capitales entre parenthèses' },
  { fiche: 'Paul Martin BAT A', mot: 'Martin', quoi: 'bâtiment en capitales après le nom' },
  { fiche: 'Nathalie Martin née KERVALIEC', mot: 'Martin', quoi: 'nom de naissance en capitales' },
  { fiche: 'Paul MARTIN et Marie Thomas', mot: 'Thomas', quoi: 'deux personnes, la première avec son nom en capitales' },
  { fiche: 'M. MARTIN née Thomas', mot: 'Thomas', quoi: 'nom de naissance en minuscules après un nom en capitales' },
  // Tour 6 (décision du 23/12/2026) : initiales collées au nom en casse mêlée ou séparées par une espace (le sigle que la
  // lecture fabrique avec les lettres seules, « JP », n'est pas un mot écrit), mot de deux lettres en capitales à côté
  // d'un prénom courant, nom suivi d'une mention ou d'une fonction, initiale en fin de fiche, mot d'un lot porté comme nom.
  { fiche: 'J.P.Martin', mot: 'Martin', quoi: 'initiales collées au nom, casse mêlée' },
  { fiche: 'J.-P.Martin', mot: 'Martin', quoi: 'initiales reliées collées au nom, casse mêlée' },
  { fiche: 'A.B.Thomas', mot: 'Thomas', quoi: 'initiales collées à un prénom courant' },
  { fiche: 'M. P.Martin', mot: 'Martin', quoi: 'civilité, puis initiale collée au nom' },
  { fiche: 'J. P. Martin', mot: 'Martin', quoi: 'initiales séparées par une espace' },
  { fiche: 'JP Martin', mot: 'Martin', quoi: 'deux lettres en capitales devant un prénom courant' },
  { fiche: 'Martin JP', mot: 'Martin', quoi: 'deux lettres en capitales après un prénom courant' },
  { fiche: 'Mme Martin BAT A', mot: 'Martin', quoi: 'nom seul suivi du bâtiment' },
  { fiche: 'M. Martin SYNDIC', mot: 'Martin', quoi: 'nom seul suivi d’une fonction' },
  { fiche: 'Martin USUFRUITIER', mot: 'Martin', quoi: 'nom seul suivi d’une qualité' },
  { fiche: 'Thomas LOCATAIRE', mot: 'Thomas', quoi: 'nom seul suivi d’une fonction' },
  { fiche: 'MARTIN Paul P.', mot: 'Martin', quoi: 'nom en capitales, initiale en fin de fiche' },
  { fiche: 'MARTIN Paul P.', mot: 'Paul', quoi: 'initiale en fin de fiche, jugée avant la règle des capitales' },
  { fiche: 'Jean Paul Lot 3', mot: 'Lot', quoi: 'mot d’un lot porté comme nom de famille' },
  { fiche: 'Yann Kervaliec et Marie Lot A.', mot: 'Lot', quoi: 'mot d’un lot porté comme nom de famille, deux personnes' },
  // Contrôle adverse du 23/12/2026 : la liste des mentions était close. Une mesure de protection, une qualité d'une
  // succession ou d'une indivision, un local, le pluriel d'une mention de la liste ou une mention composée était lu comme
  // le nom de famille, et le prénom courant qui tient sa place partait (« Martin doit 300 € »).
  { fiche: 'Martin CURATELLE', mot: 'Martin', quoi: 'mesure de protection après le nom' },
  { fiche: 'Martin TUTEUR', mot: 'Martin', quoi: 'qualité de protection après le nom' },
  { fiche: 'Martin MINEUR', mot: 'Martin', quoi: 'statut après le nom' },
  { fiche: 'Martin HERITIER', mot: 'Martin', quoi: 'qualité d’une succession après le nom' },
  { fiche: 'Thomas héritière', mot: 'Thomas', quoi: 'qualité d’une succession en minuscules' },
  { fiche: 'Thomas Ayant droit', mot: 'Thomas', quoi: 'qualité de deux mots' },
  { fiche: 'Martin INDIVISAIRE', mot: 'Martin', quoi: 'qualité d’une indivision après le nom' },
  { fiche: 'Martin USUFRUITIERS', mot: 'Martin', quoi: 'pluriel d’une qualité de la liste' },
  { fiche: 'Martin LOCATAIRES', mot: 'Martin', quoi: 'pluriel d’une fonction de la liste' },
  { fiche: 'Martin DECEDES', mot: 'Martin', quoi: 'pluriel d’une mention de la liste' },
  { fiche: 'Martin Nu-propriétaire', mot: 'Martin', quoi: 'mention composée, casse mêlée' },
  { fiche: 'Martin Co-indivisaire', mot: 'Martin', quoi: 'mention composée dont le premier mot n’est pas une mention' },
  { fiche: 'Martin PARKING', mot: 'Martin', quoi: 'local après le nom' },
  { fiche: 'Martin CAVE', mot: 'Martin', quoi: 'local après le nom' },
  { fiche: 'Martin Garage', mot: 'Martin', quoi: 'local après le nom, avec sa majuscule' },
  // Reprise du contrôle adverse du 23/12/2026 (M-B) : 38 mentions sur 117 laissaient encore partir le prénom courant
  // qui tient la place du nom de famille. Mentions ajoutées à la liste, et règle générale : à côté d'un prénom courant,
  // un mot de métier ou un sigle de trois ou quatre lettres en capitales n'est pas un nom de famille sûr.
  { fiche: 'Mme Martin NPAI', mot: 'Martin', quoi: 'pli revenu (« n’habite pas à l’adresse indiquée ») après le nom' },
  { fiche: 'M. Martin DCD', mot: 'Martin', quoi: 'abréviation de « décédé » après le nom' },
  { fiche: 'Martin PND', mot: 'Martin', quoi: 'pli non distribué après le nom' },
  { fiche: 'Bernard NPAI', mot: 'Bernard', quoi: 'pli revenu après un prénom courant qui est aussi un nom de famille' },
  { fiche: 'Thomas DCD', mot: 'Thomas', quoi: 'abréviation de « décédé » après un prénom courant' },
  { fiche: 'Martin indivis', mot: 'Martin', quoi: 'qualité d’une indivision en minuscules' },
  { fiche: 'Martin hoirie', mot: 'Martin', quoi: 'succession non partagée' },
  { fiche: 'Martin Feu', mot: 'Martin', quoi: 'mention d’une personne décédée' },
  { fiche: 'Martin VENDU', mot: 'Martin', quoi: 'lot vendu' },
  { fiche: 'Martin ancien', mot: 'Martin', quoi: 'ancien propriétaire' },
  { fiche: 'Martin IMPAYÉS', mot: 'Martin', quoi: 'dossier d’impayés' },
  { fiche: 'Martin divorcée', mot: 'Martin', quoi: 'situation de famille' },
  { fiche: 'Martin associé', mot: 'Martin', quoi: 'qualité d’associé' },
  { fiche: 'Martin aîné', mot: 'Martin', quoi: 'rang dans la famille' },
  { fiche: 'Martin JUNIOR', mot: 'Martin', quoi: 'rang dans la famille, en capitales' },
  { fiche: 'Martin COPRO', mot: 'Martin', quoi: 'abréviation de copropriétaire' },
  { fiche: 'Martin RUE', mot: 'Martin', quoi: 'local côté rue' },
  { fiche: 'Martin Jardin', mot: 'Martin', quoi: 'mot de métier (un local) après un prénom courant' },
  { fiche: 'Martin XKZ', mot: 'Martin', quoi: 'sigle inconnu de trois lettres en capitales' },
  // Mentions d'occupation écrites en L7 comme partant encore (mesure du 23/12/2026), reprises après M-B.
  { fiche: 'Martin RESIDENT', mot: 'Martin', quoi: 'occupant résident' },
  { fiche: 'Martin EXPLOITANT', mot: 'Martin', quoi: 'exploitant d’un local commercial' },
  { fiche: 'Martin preneur', mot: 'Martin', quoi: 'preneur d’un bail' },
  // Reprise n° 2 du contrôle adverse (M2) : une mention hors de la liste close laissait partir le prénom (121 à 151 des
  // 214 mentions essayées). Règle à la place d'une liste : dans une fiche de deux mots pleins, un prénom courant qui est
  // aussi un nom de famille répandu bloque seul, quel que soit l'autre mot.
  { fiche: 'Martin DÉCÈS', mot: 'Martin', quoi: 'mention hors de la liste : décès' },
  { fiche: 'M. Martin DÉCÈS', mot: 'Martin', quoi: 'civilité, puis mention hors de la liste' },
  { fiche: 'Martin Décès', mot: 'Martin', quoi: 'mention hors de la liste, avec sa majuscule' },
  { fiche: 'Martin LIQUIDATION', mot: 'Martin', quoi: 'mention hors de la liste : liquidation' },
  { fiche: 'Martin Succ', mot: 'Martin', quoi: 'abréviation de « succession » hors de la liste' },
  { fiche: 'Martin EHPAD', mot: 'Martin', quoi: 'sigle de cinq lettres hors de la liste' },
  { fiche: 'Martin Durandal', mot: 'Martin', quoi: 'mot inconnu après le prénom (ancienne limite L7)' },
  { fiche: 'Thomas Kerbrat', mot: 'Thomas', quoi: 'nom de famille breton après un prénom qui est aussi un nom de famille répandu' },
  { fiche: 'Kerbrat Bernard', mot: 'Bernard', quoi: 'prénom qui est aussi un nom de famille répandu, en fin de fiche' },
  // Reprise n° 3 du contrôle adverse (R5) : la règle ne valait que pour quinze prénoms ; « Denis », « Marie », « Roger »,
  // aussi répandus comme noms de famille, partaient en clair avec une mention hors de la liste.
  { fiche: 'Denis DÉCÈS', mot: 'Denis', quoi: 'mention hors de la liste après un prénom qui est aussi un nom de famille répandu' },
  { fiche: 'Marie LIQUIDATION', mot: 'Marie', quoi: 'mention hors de la liste après un prénom qui est aussi un nom de famille répandu' },
  { fiche: 'Roger Succ', mot: 'Roger', quoi: 'abréviation hors de la liste après un prénom qui est aussi un nom de famille répandu' },
]

/**
 * Mot d'un lot écrit dans une fiche (« LOT 12 », « BAT A », « APPT 3 »). Tour 6 (décision du 23/12/2026) : l'exception
 * de la reprise n° 5 est retirée — elle laissait partir « Lot », « Bat », « Etage » portés comme nom (« Jean Paul Lot
 * 3 ») ; le mot d'un lot bloque seul comme tout mot propre de la fiche, le texte qui le cite est signalé et jamais
 * altéré. `refus` : null si le texte part intact, sinon les mots en cause.
 */
export const MENTIONS_DE_LOT: ReadonlyArray<{ fiche: string; texte: string; refus: readonly string[] | null }> = [
  { fiche: 'Paul Bernard - LOT 12', texte: 'Relancer le lot 4 avant jeudi.', refus: ['LOT'] },
  { fiche: 'Paul Bernard - LOT 12', texte: 'Charges du LOT 7 : 1 200 €.', refus: ['LOT'] },
  { fiche: 'Paul Martin BAT A', texte: 'Accès au bat A par la cour.', refus: ['BAT'] },
  { fiche: 'Paul Martin APPT 3', texte: 'L’appt 3 est vide.', refus: ['APPT'] },
  { fiche: 'Erwan Kerbrat (Bât. B, lot n° 4)', texte: 'Le bât. C est en travaux.', refus: ['Bât'] },
  // Le mot écrit aussi comme un nom, ou dans une fiche qui n'a pas deux autres mots pleins : déjà refusé avant le tour 6.
  { fiche: 'Paul Lot', texte: 'Lot a payé ses charges.', refus: ['Lot'] },
  { fiche: 'Paul Lot - lot 12', texte: 'Lot a payé ses charges.', refus: ['Lot'] },
  { fiche: 'Paul Lot 12', texte: 'Lot a payé ses charges.', refus: ['Lot'] },
  { fiche: 'Paul Bernard - LOT 12', texte: 'Bernard a payé ses charges.', refus: ['Bernard'] },
]

/**
 * Reprise n° 5 : prestataire d'un seul mot et payeur d'un relevé qui porte le même mot (même entreprise avec sa forme
 * juridique, ou personne). Le mot est aussi celui d'un nom de la base qui n'est pas ce prestataire : doute, il n'est pas
 * remplacé et l'envoi est refusé — jamais « Prestataire 1 HT ». La reprise n° 4 le remplaçait quand le payeur n'avait
 * qu'un mot hors forme juridique et métier : un mot ordinaire (« Total », « Orange ») était réécrit.
 */
export const PRESTATAIRES_PAYES: ReadonlyArray<{ prestataire: string; payeur: string; texte: string }> = [
  { prestataire: 'Total', payeur: 'TOTAL SA', texte: 'Total HT : 3 330,00 €' },
  { prestataire: 'Total', payeur: 'TOTAL ENERGIES', texte: 'Total HT : 3 330,00 €' },
  { prestataire: 'Total', payeur: 'TOTAL', texte: 'Total HT : 3 330,00 €' },
  { prestataire: 'Total', payeur: 'TOTAL SA', texte: 'Total des charges : 1 200 €' },
  { prestataire: 'Total', payeur: 'TOTAL ENERGIES', texte: 'Total des charges : 1 200 €' },
  { prestataire: 'Total', payeur: 'TOTAL', texte: 'Total des charges : 1 200 €' },
  { prestataire: 'Orange', payeur: 'ORANGE SA', texte: 'Orange vif pour la porte du hall.' },
  { prestataire: 'Orange', payeur: 'ORANGE', texte: 'Orange vif pour la porte du hall.' },
  { prestataire: 'Petit', payeur: 'PETIT J', texte: 'Petit a payé ses charges.' },
  { prestataire: 'Durand', payeur: 'DURAND', texte: 'Durand a payé ses charges.' },
  { prestataire: 'Kone', payeur: 'KONE SA', texte: 'Le contrat Kone arrive à échéance.' },
]

/**
 * Tour 6 (décision du 23/12/2026) : prestataire d'un seul mot, seul dans la base, écrit comme dans sa fiche là où un mot
 * ordinaire prend aussi sa majuscule — en tête de phrase ou de ligne, après « : » ou un tiret, dans une suite d'au moins
 * deux mots en capitales. Ce n'est pas une forme sûre : le texte n'est jamais réécrit, le mot est signalé (`envoye`
 * null ; ferme l'écart à I4 « Total HT » réécrit en « Prestataire 1 HT »). Témoin : écrit au milieu d'une phrase, le
 * prestataire reste remplacé (`envoye` : le texte envoyé).
 */
export const PRESTATAIRES_MOT_ORDINAIRE: ReadonlyArray<{ prestataire: string; texte: string; envoye: string | null }> = [
  { prestataire: 'Total', texte: 'Total HT : 3 330,00 €', envoye: null },
  { prestataire: 'Total', texte: 'TOTAL TTC 3 663,00 €', envoye: null },
  { prestataire: 'Total', texte: 'Total des charges : 1 200 €', envoye: null },
  { prestataire: 'Total', texte: 'Total HT : 3 330,00 € — TVA 10 % : 333,00 € — Total TTC : 3 663,00 €', envoye: null },
  { prestataire: 'TOTAL', texte: 'Total HT : 3 330,00 €', envoye: null },
  { prestataire: 'TOTAL', texte: 'TOTAL TTC 3 663,00 €', envoye: null },
  { prestataire: 'TOTAL', texte: 'Montant : TOTAL', envoye: null },
  { prestataire: 'Orange', texte: 'Orange vif pour la porte du hall.', envoye: null },
  { prestataire: 'Orange', texte: 'Peinture du hall.\nOrange vif pour la porte.', envoye: null },
  { prestataire: 'Kone', texte: 'Appeler Kone demain', envoye: 'Appeler Prestataire 1 demain' },
]

/**
 * Reprise n° 5 (point P1-g, L14) : `lireNomsConnus` lit TOUTE la base du cabinet, sans filtre par copropriété —
 * copropriétaires, payeurs, contacts et équipe de toutes les copropriétés font un seul répertoire. Base « cabinet » : les
 * deux cents noms de famille les plus portés en France, chacun avec un prénom courant, en fiches « Prénom Nom » ; dix
 * prestataires et trois personnes de l'équipe. Aucune de ces personnes n'existe : noms et prénoms sont tirés de listes de
 * fréquence, appariés dans l'ordre (« ~ » relie les deux mots d'un nom).
 */
const FAMILLES_CABINET = `Martin Bernard Thomas Petit Robert Richard Durand Dubois Moreau Laurent Simon Michel Lefebvre Leroy Roux David Bertrand Morel Fournier Girard
Bonnet Dupont Lambert Fontaine Rousseau Vincent Muller Lefèvre Faure André Mercier Blanc Guérin Boyer Garnier Chevalier François Legrand Gauthier Garcia
Perrin Robin Clément Morin Nicolas Henry Roussel Mathieu Gautier Masson Marchand Duval Denis Dumont Marie Lemaire Noël Meyer Dufour Meunier Brun Blanchard
Giraud Joly Rivière Lucas Brunet Gaillard Barbier Arnaud Martinez Gérard Roche Renard Schmitt Roy Leroux Colin Vidal Caron Picard Roger Fabre Aubert Lemoine
Renaud Dumas Lacroix Olivier Philippe Bourgeois Pierre Benoît Rey Leclerc Payet Rolland Leclercq Guillaume Lecomte Lopez Jean Dupuy Guillot Hubert Berger
Carpentier Sanchez Dupuis Moulin Louis Deschamps Huet Vasseur Perez Boucher Fleury Royer Klein Jacquet Adam Paris Poirier Marty Aubry Guyot Carré Charles
Renault Charpentier Ménard Maillard Baron Bertin Bailly Hervé Schneider Fernandez Le~Gall Collet Léger Bouvier Julien Prévost Millet Perrot Daniel Le~Roux
Cousin Germain Breton Besson Langlois Rémy Le~Goff Pelletier Lévêque Perrier Leblanc Barré Lebrun Marchal Weber Mallet Hamon Boulanger Jacob Monnier Michaud
Rodriguez Guichard Gillet Étienne Grondin Poulain Tessier Chevallier Collin Chauvin Da~Silva Bouchet Gay Lemaître Bénard Maréchal Humbert Reynaud Antoine
Hoarau Perret Barthélemy Cordier Pichon Lejeune Gilbert Lamy Delaunay Pasquier Carlier Laporte`.split(/\s+/).map((famille) => famille.replace('~', ' '))
const PRENOMS_CABINET_F = 'Nathalie Isabelle Sylvie Catherine Martine Christine Françoise Valérie Sandrine Stéphanie Véronique Sophie Céline Chantal Patricia Anne Brigitte Julie Monique Aurélie Nicole Laurence Annie Émilie Dominique Virginie Corinne Élodie Christiane Caroline'.split(' ')
const PRENOMS_CABINET_H = 'Jean Philippe Michel Alain Patrick Nicolas Christophe Pierre Christian Éric Jacques Laurent Stéphane David Pascal Daniel Sébastien Julien Thierry Olivier Bernard Thomas Alexandre Gérard Didier Dominique Vincent François Bruno Guillaume'.split(' ')

export const NOMS_CABINET: NomsConnus = {
  coproprietaires: FAMILLES_CABINET.map((famille, i) => `${(i % 2 ? PRENOMS_CABINET_F : PRENOMS_CABINET_H)[i % PRENOMS_CABINET_F.length]} ${famille}`),
  prestataires: ['Otis SAS', 'Kone', 'EDF', 'Veolia', 'Atlantic Plomberie SARL', 'Net Hall Propreté', 'Dalkia', 'Ista', 'Proxiserve', 'Serrurerie Express 92'],
  personnes: ['Claire Moreau', 'Marc Delorme', 'Julien Perrot'],
  complets: [],
  proteges: ['Résidence Les Tilleuls', 'Résidence du Parc', 'Nantes', 'Tribunal judiciaire de Nantes'],
}

/** Textes courants d'un administrateur provisoire (procès-verbal, courriel, devis) : aucun ne cite une personne. */
export const PHRASES_CABINET: readonly string[] = [
  'Procès-verbal de l’assemblée générale du 12 mars 2026. Les copropriétaires présents ou représentés totalisent 6 240 tantièmes sur 10 000.', 'L’assemblée décide de faire réaliser les travaux de ravalement de la façade sur rue, pour un budget de 84 000 € TTC.',
  'Le conseil syndical est autorisé à choisir l’entreprise dans la limite de ce budget.', 'La porte du hall sera remplacée par une porte vitrée avec contrôle d’accès.',
  'Le grand portail côté cour reste à la charge du bâtiment B.', 'Résolution adoptée à la majorité de l’article 25.',
  'Monsieur le Maire a été informé de l’arrêté de péril.', 'Le président de séance clôt la séance à 20 h 45.',
  'Le bon de commande sera signé par l’administrateur provisoire.', 'La salle de réunion a été mise à disposition par la mairie.',
  'Les petits travaux d’entretien courant seront confiés au gardien.', 'Le blanc des menuiseries sera conservé.',
  'Le tribunal judiciaire de Nantes a désigné l’administrateur provisoire par ordonnance du 2 février 2026.', 'La Cour d’appel de Rennes a confirmé l’ordonnance.',
  'Les copropriétaires débiteurs seront relancés par lettre recommandée avec accusé de réception.', 'Le fonds de travaux est fixé à 5 % du budget prévisionnel.',
  'Questions diverses : stationnement des vélos dans la cour, bruit des pompes à chaleur.', 'Le budget prévisionnel 2027 est adopté à l’unanimité des voix exprimées.',
  'La toiture terrasse du bâtiment A présente des infiltrations au droit des relevés d’étanchéité.', 'Le gros œuvre n’est pas concerné par ces désordres.',
  'La place de parking n° 14 est attribuée au lot 32.', 'Le local poubelles sera repeint en blanc.',
  'Bonjour,\nSuite à notre échange téléphonique, je vous adresse le devis de remplacement de la porte du garage.\nCordialement', 'Monsieur,\nVotre compte présente un solde débiteur de 1 230,50 €. Je vous remercie de bien vouloir régulariser.\nVeuillez agréer, Monsieur, mes salutations distinguées.',
  'Merci pour votre retour. Je reste à votre disposition pour tout complément. Bonne journée.', 'La fuite provient du petit local technique au sous-sol.',
  'Le plombier passera mardi matin entre 8 h et 10 h.', 'Pouvez-vous me transmettre l’attestation d’assurance de votre locataire ?',
  'Je vous informe que la coupure d’eau est prévue le 14 janvier de 9 h à 12 h.', 'Le chauffage collectif sera remis en route le 15 octobre.',
  'Les charges du deuxième trimestre sont appelées pour le 1er avril.', 'Je vous prie de trouver ci-joint la convocation à l’assemblée générale.',
  'Le Maire de Nantes a répondu à notre courrier.', 'Bonjour,\nLa porte du parking reste bloquée en position ouverte.\nMerci d’intervenir rapidement.',
  'Objet : Relance – charges impayées du lot 12', 'Le gardien signale une odeur de gaz dans la cage d’escalier B.',
  'Nous avons bien reçu le jugement du tribunal de commerce.', 'Le blanc de la façade est noirci par la pollution.',
  'Je suis absent du 23 au 27 décembre ; en cas d’urgence, appelez le standard.', 'Pouvez-vous vérifier le grand livre de l’exercice 2025 ?',
  'Le bon de livraison n’a pas été signé.', 'La cour est inondée après les orages de la nuit.',
  'Merci de faire le nécessaire auprès de l’assureur de l’immeuble.', 'Devis n° D-2026-0412 — Remplacement de la porte d’entrée de l’immeuble',
  'Fourniture et pose d’une porte en acier laqué blanc, serrure 3 points : 2 350,00 € HT', 'Main-d’œuvre : 2 techniciens, 1 journée : 980,00 € HT',
  'Total HT : 3 330,00 € — TVA 10 % : 333,00 € — Total TTC : 3 663,00 €', 'Conditions : acompte de 30 % à la commande, solde à la réception des travaux.',
  'Validité du devis : 3 mois.', 'Reprise des enduits en pied de façade, côté cour.',
  'Le grand escalier sera protégé pendant la durée des travaux.', 'Remplacement du groupe de ventilation (VMC) en toiture terrasse.',
  'Nettoyage du chantier et évacuation des gravats.', 'Fourniture d’un petit ballon d’eau chaude de 50 litres.',
  'Peinture des portes palières, finition satinée blanc cassé.', 'Option : remplacement de la porte du local poubelles.',
  'Déplacement et mise en sécurité : 120,00 € HT.', 'Recherche de fuite par caméra thermique.',
  'Remise en état de la cour : dépose des pavés descellés et repose sur lit de sable.', 'Garantie décennale : contrat n° 1234567.',
]

/** Phrases de devis et de procès-verbal qui portent un mot courant qui est aussi un nom de famille répandu. */
export const MOTS_COURANTS_CABINET: readonly string[] = [
  'Pose de carrelage : 15 mètres carrés à 45 € le m².', 'Un léger affaissement du plancher est constaté au 2e étage.',
  'Boucher les fissures avec un mortier de réparation.', 'Enduit de finition brun clair, deux couches.',
  'Le marchand de biens a acquis le lot 14.', 'Le tribunal judiciaire de Paris est saisi.',
  'Accès au parking barré pendant les travaux.', 'Le berger allemand du 3e aboie la nuit.',
  'Le compteur divisionnaire est posé sous la fontaine de la cour.', 'Fourniture de joints et de bonnets de cheminée.',
  'Mise en place d’un léger échafaudage côté jardin.', 'Le cousin de l’occupant a signé la décharge.',
  'Le syndic précédent était installé à Paris.', 'Les poutres seront traitées contre les insectes ; le charpentier passera lundi.',
  'Le mur est en roche calcaire.', 'Les volets roulants de couleur brun foncé.',
  'Réfection de l’enduit au mortier bâtard.', 'Un carré de pelouse sera réservé aux enfants.',
  'Le ravalement est prévu au printemps.', 'Le boulanger du rez-de-chaussée demande une extension.',
]

/** Signatures et salutations par un prénom, sans nom de famille. */
export const SIGNATURES_CABINET: readonly string[] = [
  'Cordialement,\nMichel', 'Bien à vous,\nNathalie', 'Bonne soirée,\nSimon', 'Bonjour Thomas,', 'Bonjour Martin, merci pour le document.',
  'Bonjour Bernard,', 'Cordialement,\nJulie', 'Merci Pierre, à demain.', 'Cordialement,\nCatherine', 'Bonjour Anne,',
  'Bien cordialement,\nOdile', 'Cordialement,\nJean-Luc', 'À bientôt,\nHenri',
]

/**
 * Reprise n° 5 (point P1-a) : prénoms usuels absents de la liste des 185 prénoms courants. Cité seul, un tel prénom est
 * un mot propre : il bloque dès qu'une fiche le porte, même la fiche « Prénom Nom » de la personne qui écrit.
 */
export const PRENOMS_HORS_LISTE: readonly string[] = `Florence Delphine Christelle Vanessa Magali Marine Bernadette Danielle Évelyne Jocelyne Mireille Josiane Gisèle Liliane Nadine Annick
Joëlle Sabrina Régis Benoît Arnaud Sylvain Ludovic Grégory Cyril Fabien Damien Mickaël Jonathan Joël Gilbert Luc Patrice Odile Hubert Yannick Gaël Erwan Karim
Nadia Fatima Mehdi Amandine Morgane Anaïs Justine Adrien Aurélien Bastien Florent Jérémie Mathias Alexis Baptiste Claudine Ginette Huguette Solange Yvette
Ghislaine Viviane Murielle Agathe`.split(/\s+/)

/** Lignes de devis qui portent « total » (point P1-h). */
export const LIGNES_TOTAL: readonly string[] = [
  'Total HT : 3 330,00 € — TVA 10 % : 333,00 € — Total TTC : 3 663,00 €', 'TOTAL TTC 3 663,00 €', 'Montant total des travaux : 12 000 €', 'Total des charges : 1 200 €',
  'Le total est de 1 200 €.', 'Sous-total : 450 €',
]
