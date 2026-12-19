/**
 * Pseudonymes des personnes avant l'envoi au modèle d'IA (décisions du 20/11/2026 et du 18/12/2026). Le remplacement
 * se fait DANS LE NAVIGATEUR (ia/envoi-ia.ts), avec tous les noms de la base locale (db/noms-connus.ts) : le serveur
 * ne voit plus les noms et n'importe pas ce module (il contrôle le format, ia/format-pseudonymes.ts). Dans le
 * contexte, l'historique, la question et les textes des outils, les noms des copropriétaires, des prestataires, des
 * autres personnes de la base et des personnes citées avec leur civilité sont remplacés par des pseudonymes qui ne
 * peuvent pas passer pour des noms : « Copropriétaire 1 », « Prestataire 2 », « Personne 3 ». `retablir` remet les
 * vrais noms dans la réponse affichée : l'écran ne change pas. Un numéro déjà écrit dans les données (« le
 * copropriétaire 2 du lot 9 ») n'est attribué à personne : la réponse qui le reprend ne reçoit pas un nom au hasard.
 *
 * Le répertoire (`creerRepertoireNoms`) ne numérote personne : il se construit une fois par état de la base. Les
 * numéros sont attribués par appel, à la première apparition dans le texte envoyé (contexte, historique, puis le
 * reste). La table de correspondance n'existe que dans la fermeture de `retablir`, le temps de l'appel : rien ne
 * l'exporte, `JSON.stringify` ne la voit pas, elle ne va ni dans le stockage du navigateur, ni au journal, ni dans
 * une trace.
 *
 * Reconnaissance, dans cet ordre (un passage remplacé n'est plus relu) :
 * 0. texte qui est, en entier, un nom des listes (champ `nom` d'un débiteur…) : son pseudonyme, quelle que soit sa graphie ;
 * 1. nom complet, civilité facultative, quelle que soit la casse, avec ou sans accents. Un nom est une suite de mots :
 *    sa ponctuation n'en fait pas partie (« ABC. Plomberie », « L'Atelier », « Kerbrat & Fils » ou « Kerbrat et Fils »).
 *    Variantes (`variantesCompletes`) : mots du nom d'une personne dans un autre ordre (toutes les rotations : « X Y
 *    Jean Pierre » comme « Jean Pierre X Y », même si le nom s'ouvre alors par une particule, « Le Minh »), nom sans
 *    ses initiales, sigle collé « ABC » ou épelé « A.B.C. », abréviation pointée d'un prestataire (« Ets. »), et, pour
 *    un PRESTATAIRE seulement, nom sans sa forme juridique (« Atelier X » pour « Atelier X SARL », « X et Fils ») ;
 *    s'il ne lui reste alors qu'un mot hors particules (« Le X » pour « Le X SARL »), la variante se lit en « mots
 *    propres » : ce mot doit porter sa majuscule (« le portail du parc » n'est pas « Du Parc SARL »). Une personne
 *    morale qui n'est pas un prestataire n'est lue qu'avec sa forme juridique (« belle vue » n'est pas « SCI Belle Vue »).
 *    Entre les mots, n'importe quelle suite de signes, sauf une fin de phrase (« . », « ! », « ? », « … » suivi d'une
 *    espace) : `SIGNES` (liste écrite en clair : espaces, caractères de contrôle, ponctuation, tirets, barres,
 *    symboles) ; le texte est lu sur une copie (`lisible`) où tout autre signe (symbole rare, ponctuation d'une autre
 *    écriture) et tout séparateur encodé (« %20 », « &nbsp; », « <br> ») valent une puce, de même longueur. Le nom
 *    exact d'une fiche l'emporte toujours sur la variante d'une autre (« Jean Duffour » n'est pas « Jean P. Duffour »
 *    s'il a sa fiche) ; une rotation qui s'ouvre par le nom exact d'une autre fiche est écartée (« Pierre Duffour
 *    Jean » n'est pas « Jean-Pierre Duffour » quand « Pierre Duffour » a sa fiche : dans une liste, il avalerait le
 *    prénom suivant) ; la variante qui se lit dans un nom protégé est écartée. Une source secondaire au nom d'une
 *    personne déjà connue, dans un autre ordre (« Jean Duffour », puis « M DUFFOUR JEAN », payeur d'un relevé),
 *    rejoint sa fiche : un seul pseudonyme, et ses propres rotations sont reconnues.
 *    Prestataires (sociétés, mais aussi entrepreneurs individuels, que rien ne distingue dans la base) : nom complet
 *    seulement, pour ne pas remplacer un mot courant de leur raison sociale ;
 * 2. partie du nom d'une personne : plusieurs mots du nom côte à côte, quelle que soit la casse, reliés par une espace,
 *    un trait d'union, un tiret bas ou un point collé (jamais par « & », « / », « + », une virgule ou un retour à la
 *    ligne : « Jean & Pierre » sont deux personnes, pas « Jean-Pierre X ») ; un seul mot (nom de
 *    famille, prénom, nom composé), précédé d'une civilité ou écrit avec une majuscule initiale (un mot seul en
 *    minuscules est un nom commun : « un roc », « couvreur »). Une partie portée par deux ou trois personnes devient
 *    « Copropriétaire 1 ou Copropriétaire 2 » ; par quatre ou plus (nom de famille répandu), un seul « Personne N »
 *    rétabli tel qu'il a été écrit. Un mot qui figure aussi dans un nom protégé (copropriété, métier, ville,
 *    tribunal, assureur) n'est remplacé seul qu'avec sa civilité ; le mot composé d'un nom protégé écrit sans ses
 *    traits d'union (« Roc sur Mer ») est mis à l'abri avant cette étape. Les sources secondaires (payeur d'un relevé, libellé
 *    de compte, partie d'un sinistre, personne morale, contact d'entreprise sans civilité…) ne sont reconnues que par
 *    leur nom complet (étape 1) ; si ce nom n'a qu'un mot distinctif (« KERVALIEC », « Succession X »), ce mot se lit
 *    comme une partie, sans quoi il ne serait jamais reconnu, sauf si une personne déjà connue le porte (il est alors
 *    déjà remplacé, par le pseudonyme de cette personne) ;
 * 3. civilité suivie d'un nom absent des listes (« Mme X » dans une note ou dans la question), sur la même ligne, avec
 *    ses particules (« M. de la X », « Mme Van der X », « M. dos X ») : « Personne N » ; « MM. X et Y » : « MM. Personne 1
 *    et Personne 2 ».
 * Civilité (étapes 2 et 3) : jamais collée à une lettre ; collée à un chiffre, elle se lit (« 20261203Mme X », « 2026M.X »),
 * sauf une civilité d'une ou deux lettres sans point, qui est alors une unité (« 2m pierre », « 150M ROC », « 2me »).
 * Deux civilités d'un couple (« M. OU MME X », « M. et Mme X », « M./Mme X », « MR & MME X », « M.OU MME X », « M ET
 * MME. X ») précèdent un seul nom.
 * Un jeton de masquage déjà posé (« <email:3edf9a01> ») est mis à l'abri : ni la lecture ni le contrôle final n'y lisent
 * un nom (« EDF »).
 * Avant la lecture comme avant le contrôle final, le texte est normalisé (`normaliser`) : caractères de format retirés
 * (césure invisible d'un PDF), ligatures dépliées (« ﬀ » → « ff »). Les noms du répertoire le sont de même (`replier`).
 * Jamais à l'intérieur d'un autre mot : rien n'est reconnu collé à une lettre. Collé à un chiffre, un nom est reconnu
 * (« Duffour2026 » → « Copropriétaire 1 2026 » : une espace sépare le pseudonyme du chiffre). Un mot seul n'est pas
 * reconnu relié par un trait d'union (« Roc-sur-Mer ») ; un nom de plusieurs mots l'est (« Facture-Jean-Duffour.pdf »),
 * dans le remplacement comme dans le contrôle final. Le contrôle final (`contientNomComplet`) cherche les noms
 * complets dans les valeurs et dans les clés d'objet ; une clé n'est jamais réécrite : celle que le remplacement
 * changerait (nom complet, partie de nom, civilité suivie d'un nom) bloque l'envoi. Le corpus d'invariants
 * (tests/administrateur-judiciaire/corpus-pseudonymes.ts) engendre chaque nom sous les formes de sa table, entières et
 * partielles, et fige les limites.
 * Une élision devant un nom remplacé reprend sa forme pleine (« le lot d'Ondine » → « le lot de Copropriétaire 1 ») ;
 * le rétablissement la refait selon l'initiale du vrai nom.
 */

export type RolePseudonyme = 'Copropriétaire' | 'Prestataire' | 'Personne'
type Role = RolePseudonyme

interface Champ {
  /** Chemin de la liste dans le contexte construit par `construireContexteAgent`. */
  liste: readonly string[]
  champ: string
}

/**
 * Champs du contexte qui portent un nom. Tout nouveau champ de nom du contexte (contexte-agent.ts) se déclare ici ET
 * dans ia/format-pseudonymes.ts (contrôle du serveur) : un test compare les deux listes.
 */
export const CHAMPS_NOMS: ReadonlyArray<Champ & { role: Exclude<Role, 'Personne'> }> = [
  { liste: ['coproprietairesDebiteurs'], champ: 'nom', role: 'Copropriétaire' },
  { liste: ['dossiersImpayes'], champ: 'debiteur', role: 'Copropriétaire' },
  { liste: ['prestataires'], champ: 'nom', role: 'Prestataire' },
  { liste: ['contrats'], champ: 'prestataire', role: 'Prestataire' },
  { liste: ['ecransDemonstration', 'ordresDeService'], champ: 'presta', role: 'Prestataire' },
]

/** Champs qui ne désignent pas des personnes : leurs mots ne sont pas remplacés seuls (copropriété au nom d'une rue…). */
const CHAMPS_PROTEGES: readonly Champ[] = [
  { liste: ['coproprietes'], champ: 'nom' },
  { liste: ['prestataires'], champ: 'metier' },
  { liste: ['prestataires'], champ: 'ville' },
]

/** Civilités (forme repliée) → forme commune : « M. X » et « Monsieur X » sont la même personne citée. */
const CIVILITES: ReadonlyMap<string, string> = new Map([
  ['m', 'm'], ['m.', 'm'], ['mm.', 'm'], ['mr', 'm'], ['mr.', 'm'], ['monsieur', 'm'],
  ['mme', 'mme'], ['mme.', 'mme'], ['mmes', 'mme'], ['mmes.', 'mme'], ['madame', 'mme'], ['mlle', 'mlle'], ['mlle.', 'mlle'], ['mademoiselle', 'mlle'],
  ['me', 'me'], ['maitre', 'me'], ['dr', 'dr'], ['dr.', 'dr'], ['docteur', 'dr'],
  ['melle', 'mlle'], ['mle', 'mlle'], ['vve', 'vve'], ['veuve', 'vve'],
])

/** Formes juridiques : un prestataire se cite aussi sans elle (« Atelier X » pour « Atelier X SARL »). */
const FORMES_JURIDIQUES: ReadonlySet<string> = new Set([
  'sci', 'sarl', 'sas', 'sasu', 'sa', 'eurl', 'snc', 'ei', 'eirl', 'scp', 'sel', 'selarl',
])

/** Particules, articles et conjonctions d'un nom : « du Parc », « Le Goffic », « Da Silveira », « Kerdraon et Fils ». */
const PARTICULES: ReadonlySet<string> = new Set([
  'de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'van', 'von', 'der', 'den', 'da', 'di', 'do', 'dos', 'das', 'del', 'e', 'y', 'et',
])

/** Mots qui ne désignent personne à eux seuls : particules, formes juridiques, civilités, « née », « & Fils ». */
const MOTS_NEUTRES: ReadonlySet<string> = new Set([
  ...PARTICULES,
  'epouse', 'epoux', 'ep', 'nee', 'indivision', 'consorts', 'cts', 'succession', 'heritiers', 'famille', 'societe', 'ste', 'cie',
  'fils', 'freres', 'associes',
  ...FORMES_JURIDIQUES,
  ...CIVILITES.keys(),
])

/** Civilité, sans tenir compte de la casse (étapes 1 et 2). */
const CIVILITE = String.raw`(?:mm?\.|mmes?\.?|mlle\.?|melle|mle|monsieur|madame|mademoiselle|ma[iî]tre|me|mr\.?|dr\.?|docteur|vve|veuve|m)`
/** Civilités au pluriel (forme repliée). */
const PLURIEL: ReadonlySet<string> = new Set(['mm.', 'mmes', 'mmes.'])
/**
 * Civilité telle qu'on l'écrit (étape 3 : sensible à la casse, pour ne pas lire « me » ou « m » dans une phrase) ;
 * « M » sans point seulement devant une espace (« M Dupont »). Une civilité d'une ou deux lettres sans point n'est pas
 * lue collée à un chiffre (« 2M », « 12Me » : une unité, un rang).
 */
const CIVILITE_ECRITE = String.raw`(?:MM?\.|Mr\.|Dr\.|Mmes?\.?|MMES?\.?|Mlle\.?|MLLE\.?|Melle|MELLE|Mle|MLE|Monsieur|MONSIEUR|Madame|MADAME|Mademoiselle|MADEMOISELLE|Ma[iî]tre|MA[IÎ]TRE|Docteur|Vve|VVE|Veuve|VEUVE|(?<!\p{N})(?:Me|Mr|Dr|M(?=[^\S\r\n])))`
/** Civilité d'une liste de personnes (« MM. X et Y »). */
const CIVILITE_PLURIEL = String.raw`(?:MM\.|Mmes|MMES)`
/**
 * Civilités en tête d'un nom de la base (forme repliée), seules ou reliées par « ou », « et », « / », « & », « + » : le
 * libellé de couple d'un relevé bancaire (« M. OU MME X Y », « MR & MME X Y », « M.OU MME X Y », « M ET MME. X Y ») se
 * cite sans elles. Une civilité à point peut être collée à la suite (« M.OU », « MME.X ») ; « M.A.I.F. » reste un sigle.
 */
const CIVILITE_DE_TETE = new RegExp(
  String.raw`^(?:(?:${[...CIVILITES.keys()].map((c) => c.replaceAll('.', String.raw`\.`)).join('|')})(?:\s*[/&+]\s*|\s+(?:ou|et)\s+|(?<=\.)(?:ou|et)\s+|(?<=\.)(?=\p{L}{2})|\s+))+`,
  'u',
)
/** Pas de lettre, de chiffre ni de trait d'union collé au nom. */
const AVANT = String.raw`(?<![\p{L}\p{N}\-\u2010\u2011])`
const APRES = String.raw`(?![\p{L}\p{N}\-\u2010\u2011])`
/**
 * Signes écrits en clair, qui peuvent relier deux mots d'un nom complet : espaces de toute sorte, caractères de
 * contrôle, ponctuation et symboles du clavier (sauf « . », « ! », « ? », traités à part), exposants et fractions,
 * ponctuation typographique (guillemets, tirets longs, apostrophes, puces), monnaies, flèches, signes mathématiques,
 * formes, pictogrammes, ponctuation pleine largeur. Liste écrite en clair : une classe « ni lettre ni chiffre » (\P{L}),
 * ou la même classe engendrée en étendues, rendait chaque expression quatre à cinq fois plus lente (mesures du
 * 19/12/2026, base de 1 000 noms). Tout AUTRE signe est ramené à l'un de ceux-ci avant la lecture (`lisible`).
 */
const SIGNES = String.raw`\s\x00-\x20"-\-\/:->@\[-\x60{-\u00A9\u00AB-\u00B4\u00B6-\u00B9\u00BB-\u00BF\u00D7\u00F7\u02BC\u2010-\u2025\u2027\u2030-\u205E\u20A0-\u20BF\u2190-\u22FF\u2500-\u27BF\u3000-\u303F\uFE10-\uFE6F\uFF01-\uFF0F\uFF1A-\uFF20\uFFFD\u{1F000}-\u{1FAFF}`
/**
 * Signe rare : tout caractère qui n'est ni une lettre, ni un chiffre décimal, ni une marque combinante (elle tient à
 * la lettre qui la précède), ni un signe de la liste, ni « . », « ! », « ? », « … », ni un caractère de jeton. Ponctuation
 * et symboles des autres écritures, nombres cerclés, notation musicale, caractères non attribués…
 */
const SIGNE_RARE = new RegExp(String.raw`[^\p{L}\p{Nd}\p{M}.!?\u2026\uE000-\uE003${SIGNES}]`, 'gu')
/** Puce : signe de la liste, qui n'est ni une espace ni une fin de phrase. */
const SIGNE_COMMUN = '\u2022'
/**
 * Séparateur encodé, lu comme le signe qu'il représente : octet d'une adresse web qui n'est ni une lettre ni un chiffre
 * (« %20 », « %2C », « %5F »), entité HTML d'un signe (« &nbsp; », « &amp; », « &#160; »), balise courante sans attribut
 * (« <br> », « </p> »). Une entité ou une balise quelconque n'est pas lue ainsi : « <Kervaliec> » reste un nom.
 */
const SIGNE_ENCODE = /%(?:[0-2][0-9A-Fa-f]|3[A-Fa-f]|40|5[B-Fb-f]|60|7[B-Fb-f])|&(?:nbsp|amp|lt|gt|quot|apos|ensp|emsp|thinsp|ndash|mdash|laquo|raquo|middot|bull);|&#(\d{1,7}|[xX][0-9A-Fa-f]{1,6});|<\/?(?:br|p|div|span|li|ul|ol|td|tr|th|b|i|u|em|strong)\s*\/?>/g
const LETTRE_OU_CHIFFRE = /[\p{L}\p{N}\p{M}]/u

/** Vrai si l'entité numérique (« 160 », « xA0 ») désigne une lettre ou un chiffre : elle n'est alors pas un séparateur. */
function entiteDeLettre(numero: string): boolean {
  const code = /^[xX]/.test(numero) ? Number.parseInt(numero.slice(1), 16) : Number(numero)
  return code > 0x10ffff || LETTRE_OU_CHIFFRE.test(String.fromCodePoint(code))
}

/**
 * Copie de lecture d'un texte, de même longueur : chaque signe rare et chaque caractère d'un séparateur encodé y
 * devient une puce. La lecture des clés se fait sur cette copie ; ce qui est repris du texte (nom tel qu'il est écrit,
 * passage remplacé) l'est dans le texte d'origine, aux mêmes positions. La classe des séparateurs est ainsi fermée —
 * tout ce qui n'est ni lettre, ni chiffre, ni marque combinante relie deux mots d'un nom complet — sans alourdir
 * l'expression de chaque clé.
 */
function lisible(texte: string): string {
  const puces = (passage: string) => SIGNE_COMMUN.repeat(passage.length)
  const sansRares = texte.replaceAll(SIGNE_RARE, puces)
  if (!/[%&<]/.test(sansRares)) return sansRares
  return sansRares.replaceAll(SIGNE_ENCODE, (passage: string, numero: string | undefined) => (numero !== undefined && entiteDeLettre(numero) ? passage : puces(passage)))
}
/**
 * Entre deux mots d'un nom complet : toute suite de signes (`SIGNES` ; les autres signes et les séparateurs encodés
 * y sont ramenés par `lisible`). Seule exception : une fin de phrase, « . », « ! », « ? » ou « … » suivi d'une espace
 * (« … à Kervaliec. Ondine rappelle »), ne relie pas deux mots. Les caractères des jetons provisoires ne sont pas des
 * signes.
 */
const SEPARATEUR = String.raw`(?:[${SIGNES}]|[.!?\u2026](?!\s))+`
/** Après une lettre ou un chiffre seul (initiale, lettre d'un sigle épelé) : le point d'abréviation aussi (« Jean P. Duffour », « A. B. C. Plomberie »). */
const SEPARATEUR_APRES_INITIALE = String.raw`[${SIGNES}.!?\u2026]+`
/**
 * Entre deux mots d'une PARTIE de nom (« Jean-Pierre » de « Jean-Pierre Duffour ») : espace de la même ligne, trait
 * d'union, tiret bas, point collé au mot suivant. Ni « & », « / », « + », ni virgule, ni retour à la ligne : « Jean &
 * Pierre », « Jean, Pierre » ou deux prénoms sur deux lignes sont deux personnes, pas le prénom composé d'une troisième.
 */
const SEPARATEUR_DANS_UNE_PARTIE = String.raw`(?:[^\S\r\n]|[\-_\u2010\u2011]|\.(?!\s))+`
const SEPARATEUR_DANS_UNE_PARTIE_APRES_INITIALE = String.raw`(?:[^\S\r\n]|[\-_.\u2010\u2011])+`
/** Entre deux parties d'un même nom remplacées une à une : espace, trait d'union, tiret bas, point collé au mot suivant. */
const SEPARATEUR_DE_PARTIES = String.raw`(?:[\s\-_\u2010\u2011]|\.(?!\s))+`
const APOSTROPHE = String.raw`['\u2019\u02BC]`
const MOT_NOM = String.raw`\p{Lu}[\p{L}'\u2019\-]*`
/** Espaces d'une même ligne : le mot qui ouvre la ligne suivante (« Client : … ») n'appartient pas au nom. */
const ESPACE_LIGNE = String.raw`[^\S\r\n]+`
/**
 * Particules en tête d'un nom cité, en minuscules : « de », « de la », « de l’ », « d’ », « du », « des », « van der »,
 * « da », « dos »… Jamais « le » ou « la » seuls : « M. le Président », « Mme la juge » ne sont pas des noms.
 */
const PARTICULE_TETE = String.raw`(?:(?:de|du|des|van|von|da|das|do|dos|di|del|della|ten|ter)${ESPACE_LIGNE}(?:(?:la|der|den)${ESPACE_LIGNE}|l${APOSTROPHE})?|d${APOSTROPHE})`
/** Particules entre deux mots d'un nom cité, qui ne sont pas des mots français (« Van der X ») : « de » n'en est pas. */
const PARTICULE_INTERNE = String.raw`(?:(?:van|von|der|den|da|das|do|dos|di|del|della|ten|ter)${ESPACE_LIGNE})*`
/** Nom cité après une civilité : un à trois mots à majuscule, avec leurs particules, sur la même ligne. */
const NOM_CITE = String.raw`${PARTICULE_TETE}?${MOT_NOM}(?:${ESPACE_LIGNE}${PARTICULE_INTERNE}${MOT_NOM}){0,2}`
/**
 * Étape 3 : civilité suivie d'un nom (« M. le Président » n'en est pas un). Un chiffre ne colle pas à la civilité
 * (« 20261203Mme X »). Une civilité à point peut être collée au nom (« M.Dupont »), s'il commence par une majuscule
 * suivie d'une lettre (« M.A.I.F. » est un sigle). « OU » et « ET » ne sont pas un nom (« M. OU MME X » d'un relevé).
 */
const PERSONNE_CITEE = new RegExp(String.raw`(?<!\p{L})(${CIVILITE_ECRITE})(?:${ESPACE_LIGNE}|(?<=\.)(?=\p{Lu}\p{L}))(?!(?:OU|ET)(?!\p{L}))(${NOM_CITE})`, 'gu')
/** Liaison entre les noms d'une liste (« MM. X, Y et Z »). */
const LIAISON_NOMS = String.raw`(?:[^\S\r\n]*,[^\S\r\n]*|${ESPACE_LIGNE}et${ESPACE_LIGNE})`
const LIAISON = new RegExp(`(${LIAISON_NOMS})`, 'u')
/** Nom d'une liste : nom cité, ou jeton d'un nom des listes déjà remplacé par les étapes 1 et 2. */
const ELEMENT_LISTE = String.raw`(?:${NOM_CITE}|\uE000\d+\uE001)`
const JETON_SEUL = /^\uE000\d+\uE001$/u
/** Étape 3, avant la précédente : civilité au pluriel suivie de plusieurs noms, remplacés un à un. */
const PERSONNES_CITEES = new RegExp(
  String.raw`(?<!\p{L})(${CIVILITE_PLURIEL})(${ESPACE_LIGNE})(${ELEMENT_LISTE}(?:${LIAISON_NOMS}${ELEMENT_LISTE})+)`,
  'gu',
)

/** Jeton provisoire (caractères d'usage privé) : un passage remplacé n'est plus relu par les étapes suivantes. */
const DEBUT_JETON = '\uE000'
const FIN_JETON = '\uE001'
const JETON = /\uE000(\d+)\uE001/g
/**
 * Jeton d'une donnée déjà masquée (« <email:3edf9a01> », lib/ai/sanitize-context.ts) : mis à l'abri le temps de la
 * lecture, sans quoi ses chiffres hexadécimaux se liraient comme des mots (« edf » d'un prestataire).
 */
const JETON_MASQUE = /<(?:email|phone|iban|address):[a-f0-9]{8}>/g
const DEBUT_ABRI = '\uE002'
const FIN_ABRI = '\uE003'
const ABRI = /\uE002(\d+)\uE003/g
const RESERVES = /[\uE000-\uE003]/g
/**
 * Jeton collé à un chiffre (« Duffour2026 », « Mme Dupont2 », « S.A.R.L.2026 ») : une espace les sépare, sans quoi le
 * chiffre se lirait dans le numéro du pseudonyme, ou comme sa décimale.
 */
const CHIFFRE_AVANT_JETON = /(?<=\p{N})\uE000/gu
const CHIFFRE_APRES_JETON = /\uE001(?=[.,]?\p{N})/gu
/** Parties d'un même nom remplacées une à une (« Prénom Nom-composé ») : un seul pseudonyme. */
const JETONS_REPETES = new RegExp(String.raw`(\uE000(\d+)\uE001)(?:${SEPARATEUR_DE_PARTIES}\uE000\2\uE001)+`, 'gu')

/** Élision devant un jeton (« d'Ondine », « qu'Éloïse ») : forme pleine devant le pseudonyme. */
const ELISION_DEVANT_JETON = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(d|qu|jusqu|lorsqu|puisqu|quoiqu)${APOSTROPHE}(?=${JETON.source})`,
  'giu',
)

/**
 * Pseudonymes dans la réponse du modèle : casse, « n° », « numéro », « # » et liste au pluriel tolérés. Un déterminant
 * (« le copropriétaire 4 ») est capturé pour garder le rôle en nom commun devant le vrai nom ; « de » ou « que »
 * (élidés ou non), pour refaire l'élision selon l'initiale du vrai nom.
 */
const ROLE = String.raw`(copropri[ée]taire|prestataire|personne)`
const NUMERO = String.raw`\s+(?:(?:n[°º]|num[ée]ro|#)\s*)?`
const LISTE_NUMEROS = String.raw`\d{1,4}(?:(?:\s*,\s*|\s+(?:et|ou)\s+)\d{1,4})`
const DETERMINANT = String.raw`(le|la|les|du|des|au|aux|un|une|ce|cet|cette|ces|chaque|ledit|ladite|dudit|audit)\s+`
const ELIDABLE = String.raw`(d|qu|jusqu|lorsqu|puisqu|quoiqu)(?:e\s+|${APOSTROPHE}\s*)`
/** Unités qui font d'un nombre une quantité (« relancer le copropriétaire 8 jours après », « 1 fois par an », « 4 % »). */
const UNITE = String.raw`(?:fois|jours?|semaines?|mois|ans?|ann[ée]es?|heures?|minutes?|euros?|€|%)`
/** Fin d'un numéro de pseudonyme : ni chiffre, ni lettre collée (« 2e »), ni décimale (« 1,5 »), ni unité. */
const FIN_NUMERO = String.raw`(?![\p{L}\p{N}]|[.,]\d|\s*${UNITE}(?!\p{L}))`
/** Civilité écrite par le modèle devant le pseudonyme (« Madame Personne 1 ») : capturée pour ne pas la doubler. */
const PSEUDONYME = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${DETERMINANT}|${ELIDABLE}|(${CIVILITE})\s+)?${ROLE}${NUMERO}(\d{1,4})${FIN_NUMERO}`,
  'giu',
)
/** Liste entière ou rien : pas de retour en arrière vers une liste plus courte (« 1, 2 et 3 semaines »). */
const PSEUDONYMES_PLURIEL = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${DETERMINANT})?${ROLE}s\s+(${LISTE_NUMEROS}+)(?!\s?\d|\s*,\s*\d|\s+(?:et|ou)\s+\d)${FIN_NUMERO}`,
  'giu',
)
/** Pseudonymes déjà écrits dans les données (singulier ou liste) : leurs numéros ne sont pas attribués. */
const PSEUDONYMES_PRESENTS = new RegExp(String.raw`(?<![\p{L}\p{N}])${ROLE}s?${NUMERO}(${LISTE_NUMEROS}*)`, 'giu')

/** Clé repliée d'un rôle → rôle, et rôle écrit en nom commun après un déterminant. */
const ROLES: ReadonlyMap<string, { role: Role; nomCommun: string }> = new Map([
  ['coproprietaire', { role: 'Copropriétaire', nomCommun: 'copropriétaire' }],
  ['prestataire', { role: 'Prestataire', nomCommun: 'prestataire' }],
  ['personne', { role: 'Personne', nomCommun: 'personne' }],
])

/**
 * Lettre de base → lettre et toutes ses formes à signe diacritique (minuscules) des blocs latins d'Unicode : celles du
 * français (« é », « ç »), mais aussi « ř », « š », « ț », « ő »… Sans elles, un nom tchèque, roumain ou turc ne serait
 * pas reconnu dans un texte alors que sa clé repliée (sans signe) est connue.
 */
const VARIANTES: Readonly<Record<string, string>> = (() => {
  const variantes: Record<string, string> = {}
  const blocs: ReadonlyArray<readonly [number, number]> = [[0x00df, 0x024f], [0x1e00, 0x1eff]]
  for (const [debut, fin] of blocs) {
    for (let code = debut; code <= fin; code++) {
      const lettre = String.fromCodePoint(code)
      const base = lettre.normalize('NFD').replaceAll(/\p{M}/gu, '')
      if (lettre !== lettre.toLowerCase() || lettre.toUpperCase().length !== 1 || !/^[a-z]$/.test(base)) continue
      variantes[base] = (variantes[base] ?? base) + lettre
    }
  }
  return variantes
})()

const PROFONDEUR_MAX = 50

/** Mots d'une partie de nom reconnue seule : couvre un nom de cinq mots (« Marie Claire de La Tour »). */
const MOTS_MAX_PARTIE = 4

/** Nombre de personnes à partir duquel une partie de nom commune (nom de famille répandu) n'est plus « A ou B ou C… ». */
const SEUIL_NOM_REPANDU = 4

/**
 * Casse d'un morceau d'expression : « insensible » (expression compilée avec le drapeau i), « majuscule » (première
 * lettre d'un nom propre), « indifférente » (lettres suivantes d'un nom propre, expression sans le drapeau i).
 */
type Casse = 'insensible' | 'majuscule' | 'indifferente'

/** Nom du répertoire : son rôle et sa graphie d'origine, sans numéro (le numéro est attribué par appel). */
interface Fiche {
  role: Role
  nom: string
}

/** État d'un appel : vit dans la fermeture de `pseudonymiserAvecRepertoire`, jamais exporté ni gardé d'un appel à l'autre. */
interface Etat {
  compteurs: Record<Role, number>
  /** Numéros déjà écrits dans les données (« le copropriétaire 2 ») : jamais attribués. */
  reserves: Record<Role, Set<number>>
  /** Pseudonyme (clé repliée, « coproprietaire 1 ») → vrai nom. */
  noms: Map<string, string>
  /**
   * Jetons provisoires. Chacun rend son texte (un pseudonyme, ou plusieurs reliés par « ou ») au moment où il est écrit
   * dans le texte final : c'est là que les numéros sont attribués, dans l'ordre de lecture.
   */
  jetons: Array<() => string>
  /** Personnes citées avec leur civilité : clé → jeton. */
  citees: Map<string, string>
  /** Nom du répertoire (indice de sa fiche) → son jeton. */
  jetonsDesFiches: Map<number, string>
  /** Nom du répertoire (indice de sa fiche) → pseudonyme, numéroté à sa première apparition dans le texte envoyé. */
  pseudonymes: Map<number, string>
  /** Partie de nom portée par deux ou trois personnes → jeton « A ou B ». */
  partagees: Map<string, string>
}

/**
 * Lecture propre à une clé. « partie » : plusieurs mots d'un nom, qui n'en sont pas le nom complet ; ils ne se relient
 * que par ce qui tient dans un même nom (`SEPARATEUR_DANS_UNE_PARTIE`). « mots propres » : raison sociale d'un
 * prestataire sans sa forme juridique, quand il ne lui reste qu'un mot hors particules (« Le Goffic », « Da Silveira »,
 * « du Parc ») ; ce mot s'écrit avec sa majuscule, comme un nom d'un seul mot (« le portail du parc » reste intact).
 */
type Mode = 'partie' | 'mots propres'

/** Façon de lire les clés d'une famille : civilité facultative ou exigée devant la clé (casse indifférente), ou clé écrite comme un nom propre. */
type Lecture = 'civilité facultative' | 'civilité exigée' | 'nom propre'

/**
 * Clés d'une étape. Le texte est lu mot à mot : à chaque mot qui ouvre une clé, les clés qui commencent par lui sont
 * essayées, chacune par sa petite expression « collante » (drapeau y). Une expression unique pour tous les noms coûtait
 * jusqu'à une minute de calcul sur un gros contexte ; une expression par texte, plusieurs secondes sur une base de
 * mille noms. Les expressions sont compilées à la première lecture et gardées avec le répertoire.
 */
interface Famille {
  lecture: Lecture
  /** Premier mot d'une clé → clés qui commencent par lui, les plus longues d'abord. */
  parPremierMot: ReadonlyMap<string, readonly string[]>
  /** Clés qui ne commencent ni par une lettre ni par un chiffre (rares) : lues par une expression sur tout le texte. */
  autres: readonly string[]
  /** Clés lues autrement que le reste de la famille (cf. `Mode`). */
  modes: ReadonlyMap<string, Mode>
  expressions: Map<string, RegExp>
}

/** Nom imposé au répertoire le temps d'un appel : champ de nom du contexte ou nom de l'écran, absent de la base. */
interface NomImpose {
  role: Role
  nom: string
}

/**
 * Noms connus de la base locale (db/noms-connus.ts), par rôle. `complets` : sources secondaires (payeur d'un relevé,
 * libellé de compte, partie d'un sinistre…) reconnues par leur nom complet seulement ; par leur seul mot distinctif
 * quand elles n'en ont qu'un.
 * `proteges` : noms qui ne désignent pas des personnes (copropriétés, métiers, villes, tribunaux, assureurs) ; leurs
 * mots ne sont pas remplacés seuls, et un nom de la base identique à l'un d'eux ne reçoit pas de pseudonyme.
 */
export interface NomsConnus {
  coproprietaires: readonly string[]
  prestataires: readonly string[]
  personnes: readonly string[]
  complets: ReadonlyArray<{ role: Role; nom: string }>
  proteges: readonly string[]
}

/**
 * Répertoire de reconnaissance, construit une fois par état de la base (`creerRepertoireNoms`) : il ne numérote
 * personne. Gardé en mémoire dans le navigateur ; jamais sérialisé, jamais envoyé.
 */
export interface RepertoireNoms {
  /** Noms d'origine : le répertoire se reconstruit avec eux quand un appel apporte un nom de plus. */
  source: NomsConnus
  imposes: readonly NomImpose[]
  fiches: readonly Fiche[]
  /** Étape 0 : clé d'un nom tel qu'il est écrit dans son champ → fiche. */
  valeurs: ReadonlyMap<string, number>
  /** Étape 1 : noms complets et parties de plusieurs mots, civilité facultative, casse indifférente. */
  complets: Famille
  /** Contrôle final : noms complets seulement. */
  nomsComplets: Famille
  ficheDuNom: ReadonlyMap<string, number>
  /** Étape 2 : parties d'un seul mot précédées d'une civilité (casse indifférente). */
  partiesAvecCivilite: Famille
  /** Étape 2 : parties d'un seul mot écrites comme un nom propre (majuscule initiale exigée par l'expression). */
  partiesNomPropre: Famille
  /** Partie d'un nom → fiches des personnes qui la portent. */
  porteurs: ReadonlyMap<string, readonly number[]>
  /** Texte replié des noms protégés, chaque mot entre espaces. */
  protege: string
  /** Clés des noms protégés. */
  protegees: ReadonlySet<string>
  /**
   * Mots composés des noms protégés (« roc sur mer » de « Résidence Roc-sur-Mer ») dont un mot est aussi le nom d'une
   * personne : écrits sans leurs traits d'union, ils sont mis à l'abri avant l'étape 2. Expression compilée à la
   * première lecture (null : aucun mot composé).
   */
  composesProteges: { cles: readonly string[]; expression?: RegExp | null }
}

type Reconnaissance = RepertoireNoms

export interface OptionsPseudonymes {
  /** Contexte de l'envoi (forme de `construireContexteAgent`) : ses champs de nom s'ajoutent au répertoire. */
  contexte?: Record<string, unknown>
  /** Noms affichés par l'écran hors de la base (expéditeur d'un courriel) : reconnus comme des personnes. */
  nomsEcran?: readonly string[]
}

export interface Pseudonymisation<T> {
  /** Données à envoyer au modèle : noms remplacés par les pseudonymes. */
  donnees: T
  /** Texte du modèle → vrais noms rétablis ; un pseudonyme absent de la table reste tel quel. */
  retablir: (texte: string) => string
}

/** Lettre de compatibilité hors des blocs latins courants (ligatures « ﬀ », « ﬁ », « ﬂ », lettres pleine chasse…), et « ſ ». */
const LETTRE_DE_COMPATIBILITE = /[\u017F]|(?![\u0020-\u024F\u1E00-\u1EFF])[\p{Lu}\p{Ll}]/gu
/** Caractères de format, invisibles : césure conditionnelle (U+00AD), espace sans chasse (U+200B), marques de sens… */
const CARACTERES_DE_FORMAT = /\p{Cf}/gu

/**
 * Texte tel qu'il est lu ET envoyé : un texte collé depuis un PDF coupe un nom par une ligature ou une césure
 * invisible. Les caractères de format sont retirés et les lettres de compatibilité dépliées (« ﬀ » → « ff ») ; le reste
 * (exposants, espaces insécables, « … ») ne change pas. Même fonction pour le remplacement, pour le contrôle final et,
 * par `replier`, pour les noms du répertoire (base, contexte, écran) : un nom enregistré avec une ligature ou une
 * césure a la même clé que le texte lu.
 */
const normaliser = (texte: string): string =>
  texte
    .replaceAll(CARACTERES_DE_FORMAT, '')
    .replaceAll(LETTRE_DE_COMPATIBILITE, (lettre) => lettre.normalize('NFKC'))
    .normalize('NFC')

/**
 * Texte normalisé (`normaliser`), puis minuscules, sans accents, « œ » et « æ » développés, apostrophes et espaces
 * unifiées (traits d'union gardés).
 */
function replier(texte: string): string {
  return normaliser(texte)
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll(/œ/g, 'oe')
    .replaceAll(/æ/g, 'ae')
    .replaceAll(/[\u2019\u02BC]/g, "'")
    .replaceAll(/\s+/g, ' ')
    .trim()
}

/** Clé de comparaison d'un nom : forme repliée, trait d'union et tiret bas lus comme une espace. */
const cle = (texte: string): string => replier(texte).replaceAll(/[-_\u2010\u2011]+/g, ' ').replaceAll(/ {2,}/g, ' ').trim()

const echapper = (caractere: string) => caractere.replaceAll(/[.*+?^${}()|[\]\\/]/g, String.raw`\$&`)

/** Lettre seule plutôt qu'une classe d'un seul caractère : des expressions deux fois plus courtes à compiler. */
const seuleOuClasse = (lettres: string) => (lettres.length === 1 ? lettres : `[${lettres}]`)

function classeLettre(lettre: string, casse: Casse): string {
  const minuscules = VARIANTES[lettre] ?? lettre
  const majuscules = minuscules.toUpperCase()
  if (casse === 'majuscule') return seuleOuClasse(majuscules)
  // Les deux casses sont écrites dans la classe : le drapeau « i » avec « u » rend la première lecture d'une expression
  // très lente (plusieurs millisecondes chacune, des secondes sur une base de mille noms).
  return majuscules === minuscules ? seuleOuClasse(minuscules) : `[${minuscules}${majuscules}]`
}

function classe(caractere: string, casse: Casse): string {
  if (caractere === "'") return APOSTROPHE
  return /\p{L}/u.test(caractere) ? classeLettre(caractere, casse) : echapper(caractere)
}

/** « oe » ou « œ » (et « ae » ou « æ ») : la base garde l'une ou l'autre graphie. */
function ligature(morceau: string, casse: Casse): string {
  const lie = morceau === 'oe' ? 'œ' : 'æ'
  const suite: Casse = casse === 'majuscule' ? 'indifferente' : casse
  const formeLiee = classeLettre(lie, casse)
  return `(?:${classe(morceau[0], casse)}${classe(morceau[1], suite)}|${formeLiee})`
}

/** Lettres d'un mot de clé : chaque lettre avec ses accents, « oe » ou « œ ». `propre` : majuscule initiale exigée. */
function motifDuMot(mot: string, propre: boolean): string {
  return mot.replaceAll(/oe|ae|[\s\S]/gu, (morceau: string, position: number) => {
    const casse: Casse = propre ? (position === 0 ? 'majuscule' : 'indifferente') : 'insensible'
    return morceau.length === 2 ? ligature(morceau, casse) : classe(morceau, casse)
  })
}

/**
 * Expression d'une clé : ses mots (`motifDuMot`), reliés par le séparateur de son mode. Majuscule initiale exigée :
 * au premier mot d'une clé lue en nom propre ; à chaque mot hors particules d'une clé « mots propres ».
 */
function motif(cleNom: string, nomPropre: boolean, mode?: Mode): string {
  const [separateur, apresInitiale] = mode === 'partie' ? [SEPARATEUR_DANS_UNE_PARTIE, SEPARATEUR_DANS_UNE_PARTIE_APRES_INITIALE] : [SEPARATEUR, SEPARATEUR_APRES_INITIALE]
  const mots = cleNom.split(' ')
  return mots
    .map((mot, i) => {
      const propre = mode === 'mots propres' ? !PARTICULES.has(mot) : nomPropre && i === 0
      const liaison = i === 0 ? '' : mots[i - 1].length === 1 ? apresInitiale : separateur
      return liaison + motifDuMot(mot, propre)
    })
    .join('')
}

const alternative = (f: Famille, nomPropre: boolean) => f.autres.map((c) => motif(c, nomPropre, f.modes.get(c))).join('|')
const plusLonguesDabord = (cles: Iterable<string>) => [...cles].sort((a, b) => b.length - a.length)

/**
 * Mots repliés d'un texte ou d'une clé, coupés à tout ce qui n'est ni lettre ni chiffre. Une clé ne peut être reconnue
 * qu'à un mot du texte égal à son premier mot : l'expression ne relie les mots que par des espaces, traits d'union ou
 * apostrophes, et n'admet que les accents, la casse et les ligatures que `cle` replie.
 */
const motsDe = (texte: string): string[] => cle(texte).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** Mot d'un texte : suite de lettres, ou suite de chiffres (« Duffour2026 » : deux mots, le nom se lit au premier). */
const MOT = /\p{L}+|\p{N}+/gu
/** Suite de lettres et de chiffres à partir d'une position (« A2B » d'un nom enregistré avec un chiffre). */
const LETTRES_ET_CHIFFRES = /[\p{L}\p{N}]+/uy

function famille(cles: Iterable<string>, lecture: Lecture, modes: ReadonlyMap<string, Mode> = new Map()): Famille {
  const parPremierMot = new Map<string, string[]>()
  const autres: string[] = []
  for (const cleNom of new Set(cles)) {
    const [premierMot] = motsDe(cleNom)
    if (!premierMot) continue
    if (!cleNom.startsWith(premierMot)) autres.push(cleNom)
    else parPremierMot.set(premierMot, [...(parPremierMot.get(premierMot) ?? []), cleNom])
  }
  for (const [premierMot, liste] of parPremierMot) parPremierMot.set(premierMot, plusLonguesDabord(liste))
  return { lecture, parPremierMot, autres: plusLonguesDabord(autres), modes, expressions: new Map() }
}

/**
 * Expression « collante » (drapeau y) d'une clé, sans borne ni civilité : les bornes se vérifient à la main (cf.
 * `lireCle`), un regard en arrière ou en avant sur \p{L} coûtant près de trois millisecondes à la première lecture de
 * chaque expression.
 */
function expressionDeLaCle(f: Famille, cleNom: string): RegExp {
  const connue = f.expressions.get(cleNom)
  if (connue) return connue
  const expression = new RegExp(motif(cleNom, f.lecture === 'nom propre', f.modes.get(cleNom)), 'yu')
  f.expressions.set(cleNom, expression)
  return expression
}

/** Clés qui commencent par un signe : une expression sur tout le texte, civilité comprise, comme avant le 18/12/2026. */
function expressionDesAutres(f: Famille): RegExp | undefined {
  if (f.autres.length === 0) return undefined
  const connue = f.expressions.get('')
  if (connue) return connue
  const nomPropre = f.lecture === 'nom propre'
  const civilite = nomPropre ? '' : String.raw`(?:(${CIVILITE})\s+)${f.lecture === 'civilité exigée' ? '' : '?'}`
  const expression = new RegExp(`${AVANT}${civilite}(${alternative(f, nomPropre)})${APRES}`, nomPropre ? 'gu' : 'giu')
  f.expressions.set('', expression)
  return expression
}

const CIVILITE_SEULE = new RegExp(`^${CIVILITE}$`, 'iu')
/** Un chiffre ne colle pas à un nom (« Duffour2026 ») ; une lettre, si ; un trait d'union, à un mot seul (« Roc-sur-Mer »). */
const COLLE_AVANT = /[\p{L}\-\u2010\u2011]/u
/** Pour une clé de plusieurs mots : le trait d'union ne colle pas (« Facture-Jean-Duffour.pdf » porte le nom entier). */
const COLLE_PLUSIEURS_MOTS = /\p{L}/u
const CHIFFRE = /\p{N}/u
const LETTRES_ET_CHIFFRES_SEULS = /[\p{L}\p{N}]/u
/** « mademoiselle » : la plus longue civilité. */
const LONGUEUR_MAX_CIVILITE = 12

/**
 * Civilité écrite juste avant `position` (séparée par des espaces), à partir de `plancher` : même lecture que
 * l'expression « civilité, espaces, nom », sans relire le texte.
 */
function civiliteAvant(texte: string, position: number, plancher: number): { debut: number; civilite: string } | null {
  let fin = position
  while (fin > plancher && /\s/u.test(texte[fin - 1])) fin--
  if (fin === position) return null
  const derniere = civiliteFinissantA(texte, fin, plancher)
  if (!derniere) return null
  // « M. ou Mme X », « M. ET MME X », « M./Mme X » : les deux civilités précèdent le nom.
  const liaison = LIAISON_DE_CIVILITES.exec(texte.slice(Math.max(plancher, derniere.debut - LONGUEUR_MAX_LIAISON), derniere.debut))
  const premiere = liaison ? civiliteFinissantA(texte, derniere.debut - liaison[0].length, plancher) : null
  return premiere ? { debut: premiere.debut, civilite: derniere.civilite } : derniere
}

/** Entre deux civilités d'un couple : « ou », « et » (collés à une civilité à point : « M.OU MME »), « / », « & », « + ». */
const LIAISON_DE_CIVILITES = /(?:\s+(?:ou|et)\s+|(?<=\.)(?:ou|et)\s+|\s*[/&+]\s*)$/iu
const LONGUEUR_MAX_LIAISON = 6

/** Civilité qui finit exactement à `fin`, à partir de `plancher`. */
function civiliteFinissantA(texte: string, fin: number, plancher: number): { debut: number; civilite: string } | null {
  for (let debut = Math.max(plancher, fin - LONGUEUR_MAX_CIVILITE); debut < fin; debut++) {
    if (debut > 0 && COLLE_AVANT.test(texte[debut - 1])) continue
    const civilite = texte.slice(debut, fin)
    if (!CIVILITE_SEULE.test(civilite)) continue
    // « 2m pierre », « 2me petit étage » : une ou deux lettres sans point collées à un chiffre sont une unité ou un rang.
    if (debut > 0 && CHIFFRE.test(texte[debut - 1]) && civilite.length <= 2 && !civilite.includes('.')) continue
    return { debut, civilite }
  }
  return null
}

const estMinuscule = (lettre: string) => lettre !== lettre.toUpperCase()

/**
 * Le caractère à cette position colle au nom qui finit juste avant : lettre ou, pour un mot seul, trait d'union (le nom
 * fait partie d'un mot plus long) ; chiffre, si le nom finit lui-même par un chiffre (« Plomberie 2000 » dans « 20001 »).
 */
function colle(texte: string, position: number, colleur: RegExp): boolean {
  const code = texte.codePointAt(position)
  if (code === undefined) return false
  const suivant = String.fromCodePoint(code)
  return colleur.test(suivant) || (CHIFFRE.test(suivant) && CHIFFRE.test(texte[position - 1]))
}

/**
 * Clé de la famille écrite à cette position (qui ouvre le mot `mot`), telle qu'elle est écrite ; null sinon. Les clés
 * de ce premier mot sont essayées de la plus longue à la plus courte ; une clé n'est retenue que si rien ne colle
 * avant ni après elle (un trait d'union ne colle qu'à une clé d'un seul mot). Clé d'un seul mot égale au mot lu : pas d'expression, le mot replié est déjà la clé ; un nom propre ne
 * commence pas par une minuscule.
 */
function lireCle(f: Famille, texte: string, position: number, mot: string): { cle: string; ecrit: string } | null {
  if (position > 0 && COLLE_PLUSIEURS_MOTS.test(texte[position - 1])) return null
  const premierMot = cle(mot)
  let cles = f.parPremierMot.get(premierMot)
  // Mot suivi d'un chiffre ou d'une lettre (« A2B », « Kerv1z ») : aussi les clés dont le premier mot est la suite entière.
  if (position + mot.length < texte.length && LETTRES_ET_CHIFFRES_SEULS.test(texte[position + mot.length])) {
    LETTRES_ET_CHIFFRES.lastIndex = position
    const suite = f.parPremierMot.get(cle(LETTRES_ET_CHIFFRES.exec(texte)?.[0] ?? ''))
    if (suite) cles = cles ? plusLonguesDabord([...cles, ...suite]) : suite
  }
  if (!cles) return null
  for (const cleNom of cles) {
    const colleur = cleNom.includes(' ') ? COLLE_PLUSIEURS_MOTS : COLLE_AVANT
    if (position > 0 && colleur.test(texte[position - 1])) continue
    let ecrit: string | null
    if (cleNom === premierMot) {
      ecrit = f.lecture === 'nom propre' && estMinuscule(mot[0]) ? null : mot
    } else {
      const expression = expressionDeLaCle(f, cleNom)
      expression.lastIndex = position
      ecrit = expression.exec(texte)?.[0] ?? null
    }
    if (ecrit !== null && !colle(texte, position + ecrit.length, colleur)) return { cle: cleNom, ecrit }
  }
  return null
}

/** Passage reconnu : le tout, la civilité (si elle précède le nom), le nom tel qu'il est écrit et la clé reconnue. */
interface Passage {
  brut: string
  civilite: string | undefined
  nom: string
  /** Clé du répertoire lue à cet endroit ; absente pour une clé qui commence par un signe (`cle(nom)` la donne). */
  cle?: string
}

const cleDuPassage = (passage: Passage) => passage.cle ?? cle(passage.nom)

/**
 * Remplace, de gauche à droite et sans chevauchement, chaque clé de la famille reconnue dans le texte. Un mot à
 * l'intérieur d'un jeton provisoire ou d'un abri (son numéro) n'est jamais lu.
 */
function remplacerFamille(f: Famille, texte: string, remplacer: (passage: Passage) => string): string {
  const autres = expressionDesAutres(f)
  const depart = autres
    ? texte.replaceAll(autres, (brut: string, ...groupes: Array<string | undefined>) =>
        remplacer(f.lecture === 'nom propre' ? { brut, civilite: undefined, nom: groupes[0] ?? brut } : { brut, civilite: groupes[0], nom: groupes[1] ?? brut }),
      )
    : texte
  if (f.parPremierMot.size === 0) return depart
  let sortie = ''
  let curseur = 0
  const lecture = lisible(depart)
  for (const mot of lecture.matchAll(MOT)) {
    const position = mot.index
    if (position < curseur || depart[position - 1] === DEBUT_JETON || depart[position - 1] === DEBUT_ABRI) continue
    const lue = lireCle(f, lecture, position, mot[0])
    if (lue === null) continue
    const precedee = f.lecture === 'nom propre' ? null : civiliteAvant(lecture, position, curseur)
    if (f.lecture === 'civilité exigée' && !precedee) continue
    const debut = precedee?.debut ?? position
    const fin = position + lue.ecrit.length
    sortie += depart.slice(curseur, debut) + remplacer({ brut: depart.slice(debut, fin), civilite: precedee?.civilite, nom: depart.slice(position, fin), cle: lue.cle })
    curseur = fin
  }
  return curseur === 0 ? depart : sortie + depart.slice(curseur)
}

const estObjet = (valeur: unknown): valeur is Record<string, unknown> =>
  typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)

function valeurs(contexte: Record<string, unknown>, { liste, champ }: Champ): string[] {
  const noeud = liste.reduce<unknown>((courant, etape) => (estObjet(courant) ? courant[etape] : undefined), contexte)
  if (!Array.isArray(noeud)) return []
  return noeud.flatMap((element) => (estObjet(element) && typeof element[champ] === 'string' ? [element[champ] as string] : []))
}

const distinctif = (mot: string) => /\p{L}{2}/u.test(mot) && !MOTS_NEUTRES.has(mot)

/** Nom de la base : forme exacte sans civilité de tête, et ses mots (ponctuation retirée). */
function analyserNom(nom: string): { exact: string; mots: string[] } {
  const exact = cle(nom).replace(CIVILITE_DE_TETE, '')
  const mots = exact.split(/[^\p{L}\p{N}'.]+/u).filter((mot) => /[\p{L}\p{N}]/u.test(mot))
  return { exact: mots.length ? exact : '', mots }
}

/**
 * Parties reconnues seules : suites de mots qui commencent et finissent par un mot distinctif, mot après « d' ». Une
 * partie a au plus `MOTS_MAX_PARTIE` mots : leur nombre reste proportionnel à celui des mots du nom (une indivision de
 * soixante mots en donnait des milliers, et une minute de calcul).
 */
function partiesDuNom(mots: readonly string[]): string[] {
  const longueurMax = Math.min(MOTS_MAX_PARTIE, Math.max(1, mots.length - 1))
  const parties: string[] = []
  for (let debut = 0; debut < mots.length; debut++) {
    for (let fin = debut + 1; fin <= Math.min(mots.length, debut + longueurMax); fin++) {
      if (distinctif(mots[debut]) && distinctif(mots[fin - 1])) parties.push(mots.slice(debut, fin).join(' '))
    }
  }
  const apresElision = mots.flatMap((mot) => /^[dl]'(.+)$/.exec(mot)?.[1] ?? []).filter(distinctif)
  return [...parties, ...apresElision]
}

/** Initiale d'un nom (« P. », « P ») : souvent omise quand le nom est cité. */
const INITIALE = /^\p{L}\.?$/u

/** Au-delà, seules les deux rotations d'un mot sont engendrées (indivision d'une dizaine de noms). */
const MOTS_MAX_ROTATIONS = 6

/**
 * Rotations d'un nom : le même nom, coupé ailleurs entre le prénom et le nom. « Nom Prénom » pour « Prénom Nom »,
 * « Prénom Nom » pour « NOM PRÉNOM » d'un relevé, et les coupes intermédiaires d'un nom de quatre mots ou plus (« LE
 * GALLOUDEC JEAN PIERRE » pour « Jean-Pierre Le Galloudec »). Une rotation peut s'ouvrir par une particule ou par un mot
 * neutre : « Le Minh » pour « Minh Le », « Sá Ana » pour « Ana Sá » (tour 3 du 19/12/2026 ; coût mesuré, base de 1 000 noms).
 */
function rotations(mots: readonly string[]): string[][] {
  if (mots.length < 2) return []
  const coupes = mots.length <= MOTS_MAX_ROTATIONS ? mots.map((_, i) => i).slice(1) : [1, mots.length - 1]
  return coupes.map((coupe) => [...mots.slice(coupe), ...mots.slice(0, coupe)])
}

/** Sigle écrit en capitales dans la base (« ABC », « SCI ») : cité aussi avec des points (« A.B.C. »). */
const SIGLE_EN_CAPITALES = /^\p{Lu}{2,4}$/u

/** Mots d'un nom écrits comme des sigles en capitales (forme repliée). */
const siglesDe = (nom: string): Set<string> =>
  new Set(normaliser(nom).split(/[^\p{L}\p{N}'.]+/u).filter((mot) => SIGLE_EN_CAPITALES.test(mot)).map(cle))

/**
 * Morceau d'un nom complet (forme repliée) : un mot avec ses points (« a.b.c. », « ets. », « 2.0 », « p. »), ou « & ».
 * Tout autre signe du nom (apostrophe, parenthèse, barre) sépare deux morceaux et n'est pas gardé : entre deux mots,
 * le texte peut porter n'importe quel signe (`SEPARATEUR`).
 */
const MORCEAU = /[\p{L}\p{N}]+(?:\.[\p{L}\p{N}]+)*\.?|&/gu

/**
 * Graphie d'un nom complet. « exacte » : celle de la fiche, un sigle à points épelé (« a b c »), le point final d'une
 * abréviation gardé (« ets. ») ; « collée » : sans aucun point, sigle collé (« abc », « ets ») ; « épelée » : sigle en
 * capitales ou abréviation pointée, lettre à lettre (« d e f », « e t s ») ; « abrégée » : point ajouté à un mot court
 * qui n'est pas le dernier (« ets. », « abc. »).
 */
type Graphie = 'exacte' | 'collée' | 'épelée' | 'abrégée'

/** Mot court, hors du dernier (« Ets », « Sté », « Cie », sigle collé) : souvent cité avec un point d'abréviation. */
const MOT_COURT = /^\p{L}{2,3}$/u

/** Mots d'un morceau dans une graphie. Deux lettres ou chiffres seuls de suite se lisent avec ou sans point entre eux. */
function ecrire(morceau: string, graphie: Graphie, sigles: ReadonlySet<string>, dernier: boolean): string[] {
  const parties = morceau.split('.').filter(Boolean)
  const colle = parties.join('')
  const abrege = graphie === 'abrégée' && !dernier && MOT_COURT.test(colle) ? `${colle}.` : colle
  if (parties.length > 1) {
    // Sigle à points (« a.b.c. ») ; sinon le point sépare (« 2.0 », « st.jean »).
    if (!parties.every((partie) => partie.length === 1)) return parties
    // Graphie exacte : le point final du sigle en fait partie (« S.A.R.L. demain » : le point ne finit pas la phrase).
    if (graphie === 'exacte' && morceau.endsWith('.')) return [...parties.slice(0, -1), `${parties.at(-1)}.`]
    return graphie === 'épelée' || graphie === 'exacte' ? parties : [abrege]
  }
  const pointe = morceau.endsWith('.') && colle.length >= 2
  if (graphie === 'exacte') return [pointe ? `${colle}.` : colle]
  if (graphie === 'épelée' && (sigles.has(colle) || (pointe && colle.length <= 4))) return [...colle]
  return [abrege]
}

const GRAPHIES: readonly Graphie[] = ['exacte', 'collée', 'épelée', 'abrégée']

/** Forme juridique, pointée ou non (« sarl », « s.a.r.l. », « sci. »). */
const estFormeJuridique = (morceau: string) => FORMES_JURIDIQUES.has(morceau.replaceAll('.', ''))

/** Jeu de morceaux d'un nom complet ; `propres` : lu en « mots propres » (cf. `Mode`). */
interface Jeu {
  morceaux: readonly string[]
  propres: boolean
}

/** Mots d'un jeu qui ne sont pas des particules : ceux qui désignent l'entreprise (« Goffic », « Kerdraon », « Fils »). */
const horsParticules = (morceaux: readonly string[]) => morceaux.map((morceau) => morceau.replaceAll('.', '')).filter((mot) => /\p{L}{2}/u.test(mot) && !PARTICULES.has(mot))

/**
 * Jeux de morceaux d'un nom : le nom entier (« & » omis), « & » écrit « et », « et » omis (« Kerbrat & Fils »,
 * « Kerbrat et Fils », « Kerbrat Fils »). Pour un PRESTATAIRE seulement, chacun sans sa forme juridique, s'il lui reste
 * deux mots : c'est ainsi qu'on cite une entreprise (« Atelier Brumaire », « Kerdraon et Fils », « Penvern Frères »,
 * « Société Trégonnec »). S'il ne reste qu'un mot hors particules (« Le Goffic », « Da Silveira », « du Parc »), le jeu
 * se lit en « mots propres ». Une personne morale qui n'est pas un prestataire (SCI copropriétaire, payeur d'un relevé)
 * n'est jamais lue sans sa forme juridique : ses mots sont souvent des mots courants (« SCI Belle Vue », « SCI Saint
 * Michel » ; limite L12). « Sá » n'est pas une forme juridique à retirer du nom d'une personne.
 */
function jeuxDeMorceaux(morceaux: readonly string[], role: Role): Jeu[] {
  const jeux: string[][] = [morceaux.filter((morceau) => morceau !== '&')]
  if (morceaux.includes('&')) jeux.push(morceaux.map((morceau) => (morceau === '&' ? 'et' : morceau)))
  const sansEt = morceaux.filter((morceau, i) => morceau !== '&' && !(morceau === 'et' && i > 0 && i < morceaux.length - 1))
  if (sansEt.length < jeux[0].length && sansEt.length >= 2) jeux.push(sansEt)
  const entiers: Jeu[] = jeux.map((jeu) => ({ morceaux: jeu, propres: false }))
  if (role !== 'Prestataire') return entiers
  const sansForme: Jeu[] = []
  for (const jeu of jeux) {
    const reste = jeu.filter((morceau) => !estFormeJuridique(morceau))
    const designants = horsParticules(reste).length
    if (reste.length < jeu.length && reste.length >= 2 && designants >= 1) sansForme.push({ morceaux: reste, propres: designants === 1 })
  }
  return [...entiers, ...sansForme]
}

/**
 * Variante d'un nom complet. Rang : 0, nom exact ; 1, nom exact dans un autre ordre ; 2, autres variantes (cf.
 * `construire`). `tournee` : rotation du nom ; `propres` : lue en « mots propres » (cf. `Mode`).
 */
interface Variante {
  rang: 0 | 1 | 2
  cle: string
  tournee: boolean
  propres: boolean
}

/**
 * Variantes d'un nom complet, chacune une suite de mots (lettres et chiffres) : entre deux mots, le texte peut porter
 * n'importe quel signe. Nom exact, puis ses rotations (« Nom Prénom » : deux fiches principales aux noms inversés gardent
 * chacune le leur), puis ses autres graphies (points, sigles, « & »), sans sa forme juridique (prestataire), sans ses
 * initiales. Le point ajouté à un mot court (« Ets. ») est réservé aux prestataires : pour une personne, « Léa. Duffour
 * viendra » reste une fin de phrase. Un prestataire se reconnaît même à un seul mot, et ne s'inverse pas.
 */
function variantesCompletes(exact: string, mots: readonly string[], role: Role, sigles: ReadonlySet<string>): Variante[] {
  if (role !== 'Prestataire' && mots.length < 2) return []
  const personne = role !== 'Prestataire'
  const variantes: Variante[] = []
  const jeux = jeuxDeMorceaux(exact.match(MORCEAU) ?? [], role)
  // Sans les initiales (« Jean Duffour » pour « Jean P. Duffour »), s'il reste deux mots.
  const sansInitiale = jeux[0].morceaux.filter((morceau) => !INITIALE.test(morceau))
  if (personne && sansInitiale.length >= 2 && sansInitiale.length < jeux[0].morceaux.length) jeux.push({ morceaux: sansInitiale, propres: false })
  for (const [i, { morceaux, propres }] of jeux.entries()) {
    for (const [o, ordre] of (personne ? [morceaux, ...rotations(morceaux)] : [morceaux]).entries()) {
      for (const graphie of GRAPHIES) {
        if (graphie === 'abrégée' && personne) continue
        const ecrits = ordre.flatMap((morceau, j) => ecrire(morceau, graphie, sigles, j === ordre.length - 1))
        if (ecrits.length === 0) continue
        const exacte = i === 0 && graphie === 'exacte'
        variantes.push({ rang: exacte ? (o === 0 ? 0 : 1) : 2, cle: ecrits.join(' '), tournee: o > 0, propres })
      }
    }
  }
  return variantes
}

function nouveauJeton(etat: Etat, texte: () => string): string {
  etat.jetons.push(texte)
  return `${DEBUT_JETON}${etat.jetons.length - 1}${FIN_JETON}`
}

/** Prochain pseudonyme libre du rôle, lié au vrai nom dans la table de l'appel. */
function numeroter(etat: Etat, role: Role, nom: string): string {
  do {
    etat.compteurs[role] += 1
  } while (etat.reserves[role].has(etat.compteurs[role]))
  const pseudonyme = `${role} ${etat.compteurs[role]}`
  etat.noms.set(cle(pseudonyme), nom)
  return pseudonyme
}

/** Pseudonyme d'un nom du répertoire : numéroté à sa première apparition (petits numéros, sans rapport avec la base). */
function pseudonymeDe(reco: Reconnaissance, etat: Etat, fiche: number): string {
  const connu = etat.pseudonymes.get(fiche)
  if (connu) return connu
  const { role, nom } = reco.fiches[fiche]
  const pseudonyme = numeroter(etat, role, nom)
  etat.pseudonymes.set(fiche, pseudonyme)
  return pseudonyme
}

function jetonDe(reco: Reconnaissance, etat: Etat, fiche: number): string {
  const connu = etat.jetonsDesFiches.get(fiche)
  if (connu) return connu
  const jeton = nouveauJeton(etat, () => pseudonymeDe(reco, etat, fiche))
  etat.jetonsDesFiches.set(fiche, jeton)
  return jeton
}

/** Personne citée hors des listes (ou graphie que les étapes 1 et 2 n'ont pas su rattacher) : « Personne N ». */
function personneCitee(etat: Etat, texte: string, civilite?: string, nom?: string): string {
  const cleCitee = civilite && nom ? `${CIVILITES.get(replier(civilite)) ?? replier(civilite)} ${cle(nom)}` : cle(texte)
  const existant = etat.citees.get(cleCitee)
  if (existant) return existant
  let pseudonyme: string | undefined
  const jeton = nouveauJeton(etat, () => (pseudonyme ??= numeroter(etat, 'Personne', texte)))
  etat.citees.set(cleCitee, jeton)
  return jeton
}

function ajouter<V>(table: Map<string, V[]>, cleTable: string, valeur: V): void {
  const liste = table.get(cleTable) ?? []
  if (!liste.includes(valeur)) liste.push(valeur)
  table.set(cleTable, liste)
}

/** Répertoire en construction. */
interface Chantier {
  fiches: Fiche[]
  /** Clé du nom → fiche : deux fiches au même nom (deux lots) sont une seule personne pour le modèle. */
  parCle: Map<string, number>
  /** Variantes complètes des noms, dans l'ordre d'enregistrement : rangées dans `complets` à la fin (cf. `construire`). */
  variantes: Array<Variante & { fiche: number }>
  /** Partie du nom → personnes qui la portent. */
  parties: Map<string, number[]>
  /** Clé du nom tel qu'il est écrit dans son champ → fiche (le champ entier est remplacé, quelle que soit sa graphie). */
  valeurs: Map<string, number>
}

type Portee = 'parties' | 'complet' | 'impose'

/**
 * `complet` : source secondaire, reconnue par son nom complet, jamais par un mot seul. `impose` : champ de nom du
 * contexte ou nom de l'écran ; même réduit à une civilité ou à une forme juridique (« Mme », « SCI »), le champ entier
 * est remplacé (étape 0), sans que ce mot soit reconnu ailleurs.
 */
function enregistrerNom(chantier: Chantier, nom: string, role: Role, portee: Portee): void {
  const { exact, mots } = analyserNom(nom)
  if (!exact && !(portee === 'impose' && /\p{L}/u.test(nom))) return
  const cleNom = exact ? mots.join(' ') : cle(nom)
  // Source secondaire au nom d'une personne déjà connue, dans l'autre ordre (« Jean Duffour » d'une identité, puis
  // « M DUFFOUR JEAN » d'un relevé) : la même personne. Deux fiches principales aux noms inversés restent deux personnes.
  const dejaInverse = role === 'Prestataire' || portee !== 'complet' ? undefined : rotations(mots).map((rotation) => chantier.parCle.get(rotation.join(' '))).find((f) => f !== undefined && chantier.fiches[f].role !== 'Prestataire')
  const memeNom = chantier.parCle.get(cleNom)
  const connue = memeNom ?? dejaInverse
  const fiche = connue ?? chantier.fiches.push({ role, nom: nom.trim() }) - 1
  if (!chantier.valeurs.has(cle(nom))) chantier.valeurs.set(cle(nom), fiche)
  if (connue !== undefined) {
    // Rattachée par son nom dans l'autre ordre : ses propres graphies (« LE MINH » d'un relevé pour « Minh Lê ») restent
    // des clés de la fiche principale, sans jamais prendre le nom exact d'une autre fiche (rang 1 au plus).
    if (memeNom === undefined) {
      chantier.parCle.set(cleNom, fiche)
      for (const variante of variantesCompletes(exact, mots, role, siglesDe(nom))) chantier.variantes.push({ ...variante, rang: variante.rang === 0 ? 1 : variante.rang, fiche })
    }
    return
  }
  chantier.parCle.set(cleNom, fiche)
  if (!exact) return
  for (const variante of variantesCompletes(exact, mots, role, siglesDe(nom))) chantier.variantes.push({ ...variante, fiche })
  if (role === 'Prestataire') return
  if (portee === 'complet') {
    // Un seul mot distinctif (« KERVALIEC » d'une SCI, « Succession X », payeur d'un relevé) : sans cela, ce nom ne
    // serait jamais reconnu dans un texte. Il se lit comme une partie : après une civilité ou écrit en nom propre.
    // Si une personne déjà connue porte ce mot (« MME KERVALIEC » d'un relevé, copropriétaire « Ondine Kervaliec »), il
    // est déjà remplacé : l'ajouter donnerait deux pseudonymes à une même personne (« A ou B »).
    const distinctifs = mots.filter(distinctif)
    if (distinctifs.length === 1 && !chantier.parties.has(distinctifs[0])) ajouter(chantier.parties, distinctifs[0], fiche)
    return
  }
  for (const partie of partiesDuNom(mots)) ajouter(chantier.parties, partie, fiche)
}

const clesProtegees = (valeursProtegees: readonly string[]) => new Set(valeursProtegees.map(cle))

/** Texte replié d'un nom protégé ou d'un mot composé : traits d'union gardés (un seul signe), apostrophes lues comme des espaces. */
const texteDeCompose = (texte: string) => replier(texte).replaceAll(/[\u2010\u2011]/g, '-').replaceAll("'", ' ')

/** Mot composé d'un texte replié (`texteDeCompose`) : mots reliés par des traits d'union. */
const MOT_COMPOSE = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+/gu

/**
 * Vrai si ce mot composé (« Roc-sur-Mer », « Saint-Jean ») s'écrit tel quel dans un nom protégé du répertoire
 * (copropriété, ville…) : la couche d'envoi ne décolle pas ses traits d'union dans le nom d'un fichier.
 */
export function estComposeProtege(repertoire: RepertoireNoms, compose: string): boolean {
  return repertoire.protege.includes(` ${texteDeCompose(compose)} `)
}

/**
 * Noms imposés d'abord (champs de nom du contexte, noms de l'écran : toujours remplacés), puis noms de la base, sauf
 * ceux qui sont aussi un nom protégé (copropriété saisie comme identité : elle garde son nom).
 */
function construire(source: NomsConnus, imposes: readonly NomImpose[]): RepertoireNoms {
  const chantier: Chantier = { fiches: [], parCle: new Map(), variantes: [], parties: new Map(), valeurs: new Map() }
  const protegees = clesProtegees(source.proteges)
  const libre = (nom: string) => !protegees.has(cle(nom))
  for (const { role, nom } of imposes) enregistrerNom(chantier, nom, role, 'impose')
  for (const nom of source.coproprietaires.filter(libre)) enregistrerNom(chantier, nom, 'Copropriétaire', 'parties')
  for (const nom of source.prestataires.filter(libre)) enregistrerNom(chantier, nom, 'Prestataire', 'parties')
  for (const nom of source.personnes.filter(libre)) enregistrerNom(chantier, nom, 'Personne', 'parties')
  for (const { role, nom } of source.complets) if (libre(nom)) enregistrerNom(chantier, nom, role, 'complet')
  // Une variante (nom sans initiale, sans forme juridique, sans points) ne prend jamais la clé du nom exact d'une autre
  // fiche, quel que soit l'ordre d'enregistrement : noms exacts d'abord, puis noms exacts dans un autre ordre, puis les
  // autres variantes. Une variante qui se lit dans un nom protégé (« Roc Marine » d'un prestataire, « Résidence Roc
  // Marine ») est écartée. Une rotation qui s'ouvre par le nom exact d'une autre fiche (« Pierre Duffour Jean », rotation
  // de « Jean-Pierre Duffour », devant la fiche « Pierre Duffour ») l'est aussi : dans une liste, elle avalerait cette
  // personne et le premier mot de la suivante.
  const texteProtege = ` ${source.proteges.map(cle).join(' | ')} `
  const exacts = new Map<string, number>()
  for (const variante of chantier.variantes) if (variante.rang === 0 && !exacts.has(variante.cle)) exacts.set(variante.cle, variante.fiche)
  const avaleUnNomExact = (variante: Variante & { fiche: number }) => {
    const mots = variante.cle.split(' ')
    return mots.slice(1).some((_, i) => {
      const autre = exacts.get(mots.slice(0, i + 1).join(' '))
      return autre !== undefined && autre !== variante.fiche
    })
  }
  const complets = new Map<string, number>()
  const modes = new Map<string, Mode>()
  for (const rang of [0, 1, 2]) {
    for (const variante of chantier.variantes) {
      if (variante.rang !== rang || complets.has(variante.cle)) continue
      if (rang !== 0 && texteProtege.includes(` ${variante.cle} `)) continue
      if (variante.tournee && avaleUnNomExact(variante)) continue
      complets.set(variante.cle, variante.fiche)
      if (variante.propres) modes.set(variante.cle, 'mots propres')
    }
  }
  const { parties } = chantier
  // Plusieurs mots d'un nom côte à côte ne sont pas des mots courants : reconnus quelle que soit la casse, comme le nom
  // complet. Un mot seul (« roc », « petit ») doit être écrit comme un nom propre ou suivre une civilité.
  const plusieursMots = [...parties.keys()].filter((partie) => partie.includes(' ') && !complets.has(partie))
  for (const partie of plusieursMots) modes.set(partie, 'partie')
  const motsSeuls = [...parties.keys()].filter((partie) => !partie.includes(' '))
  const composes = new Set<string>()
  for (const nom of source.proteges) {
    for (const compose of texteDeCompose(nom).match(MOT_COMPOSE) ?? []) {
      if (compose.split('-').some((mot) => parties.has(mot))) composes.add(compose.replaceAll('-', ' '))
    }
  }
  return {
    source,
    imposes,
    fiches: chantier.fiches,
    valeurs: chantier.valeurs,
    complets: famille([...complets.keys(), ...plusieursMots], 'civilité facultative', modes),
    nomsComplets: famille(complets.keys(), 'civilité facultative', modes),
    ficheDuNom: complets,
    partiesAvecCivilite: famille(motsSeuls, 'civilité exigée'),
    partiesNomPropre: famille(motsSeuls, 'nom propre'),
    porteurs: parties,
    protege: ` ${source.proteges.map(texteDeCompose).join(' | ')} `,
    protegees,
    composesProteges: { cles: plusLonguesDabord(composes) },
  }
}

/** Répertoire des noms de la base, à construire une fois par état de la base : aucun numéro, aucune expression compilée d'avance. */
export function creerRepertoireNoms(noms: NomsConnus): RepertoireNoms {
  return construire(noms, [])
}

/**
 * Répertoire de l'appel : celui de la base, ou une copie augmentée quand le contexte ou l'écran apportent un nom ou un
 * mot protégé que la base ne connaît pas (ordres de service de démonstration, expéditeur d'un courriel). La copie ne
 * vit que le temps de l'appel.
 */
function repertoireDeLAppel(repertoire: RepertoireNoms, { contexte = {}, nomsEcran = [] }: OptionsPseudonymes): RepertoireNoms {
  const duContexte: NomImpose[] = CHAMPS_NOMS.flatMap((source) => valeurs(contexte, source).map((nom) => ({ role: source.role, nom })))
  const deLEcran: NomImpose[] = nomsEcran.map((nom) => ({ role: 'Personne', nom }))
  const nouveaux = [...duContexte, ...deLEcran].filter(({ nom }) => /\p{L}/u.test(nom) && !repertoire.valeurs.has(cle(nom)))
  // Même filtre que la lecture de la base (deux lettres au moins) : une ville vide ou « — » ne fait pas reconstruire
  // le répertoire à chaque question.
  const proteges = CHAMPS_PROTEGES.flatMap((champ) => valeurs(contexte, champ)).filter(
    (valeur) => /\p{L}{2}/u.test(valeur) && !repertoire.protegees.has(cle(valeur)),
  )
  if (nouveaux.length === 0 && proteges.length === 0) return repertoire
  return construire(
    { ...repertoire.source, proteges: [...repertoire.source.proteges, ...proteges] },
    [...repertoire.imposes, ...nouveaux],
  )
}

/**
 * Civilité au pluriel (« MM. », « Mmes ») gardée devant le jeton : l'étape 3 lit alors toute la liste (« MM. X et Y »),
 * dont les autres noms ne suivent aucune civilité.
 */
const avecPluriel = (civilite: string | undefined, jeton: string) =>
  civilite && PLURIEL.has(replier(civilite)) ? `${civilite} ${jeton}` : jeton

/**
 * Jeton d'une partie de nom. Une personne : son pseudonyme. Deux ou trois : « A ou B », le modèle voit les candidats et
 * peut demander laquelle. `SEUIL_NOM_REPANDU` ou plus : un seul « Personne N », rétabli tel qu'il a été écrit.
 */
function jetonDeLaPartie(reco: Reconnaissance, etat: Etat, partie: string, { brut, civilite, nom }: Passage): string {
  const porteurs = reco.porteurs.get(partie) ?? []
  if (porteurs.length === 0) return personneCitee(etat, brut)
  if (porteurs.length >= SEUIL_NOM_REPANDU) {
    return civilite && PLURIEL.has(replier(civilite)) ? `${civilite} ${personneCitee(etat, nom)}` : personneCitee(etat, brut)
  }
  if (porteurs.length === 1) return avecPluriel(civilite, jetonDe(reco, etat, porteurs[0]))
  const partage =
    etat.partagees.get(partie) ?? nouveauJeton(etat, () => porteurs.map((fiche) => pseudonymeDe(reco, etat, fiche)).join(' ou '))
  etat.partagees.set(partie, partage)
  return avecPluriel(civilite, partage)
}

/** Étape 1 : noms complets (prioritaires sur une partie identique du nom d'une autre personne), parties de plusieurs mots. */
function remplacerNomsComplets(texte: string, reco: Reconnaissance, etat: Etat): string {
  return remplacerFamille(reco.complets, texte, (passage) => {
    const cleNom = cleDuPassage(passage)
    const fiche = reco.ficheDuNom.get(cleNom)
    if (fiche !== undefined) return avecPluriel(passage.civilite, jetonDe(reco, etat, fiche))
    return jetonDeLaPartie(reco, etat, cleNom, passage)
  })
}

/** Étape 2 : mot seul d'un nom précédé d'une civilité, puis écrit comme un nom propre hors des mots protégés. */
function remplacerParties(texte: string, reco: Reconnaissance, etat: Etat): string {
  const etape1 = remplacerFamille(reco.partiesAvecCivilite, texte, (passage) => jetonDeLaPartie(reco, etat, cleDuPassage(passage), passage))
  return remplacerFamille(reco.partiesNomPropre, etape1, (passage) =>
    reco.protege.includes(` ${cleDuPassage(passage)} `) ? passage.brut : jetonDeLaPartie(reco, etat, cleDuPassage(passage), passage),
  )
}

/** Étape 3 : personnes citées avec leur civilité, absentes des listes. */
const remplacerPersonnesCitees = (texte: string, etat: Etat): string =>
  texte.replaceAll(PERSONNE_CITEE, (brut: string, civilite: string, nom: string) => personneCitee(etat, brut, civilite, nom))

/**
 * Étape 3 : « MM. X et Y » → « MM. Personne 1 et Personne 2 ». La civilité reste en clair ; chaque nom, rétabli seul,
 * est la même personne que « M. X » ailleurs.
 */
const remplacerListesCitees = (texte: string, etat: Etat): string =>
  texte.replaceAll(PERSONNES_CITEES, (_brut: string, civilite: string, espace: string, liste: string) => {
    const morceaux = liste
      .split(LIAISON)
      .map((morceau, i) => (i % 2 === 1 || JETON_SEUL.test(morceau) ? morceau : personneCitee(etat, morceau, civilite, morceau)))
    return `${civilite}${espace}${morceaux.join('')}`
  })

/**
 * Mots composés des noms protégés écrits sans leurs traits d'union (« Résidence Roc sur Mer », « Saint Martin »,
 * « Roc_sur_Mer ») : expression unique, compilée à la première lecture.
 */
function expressionDesComposes(reco: Reconnaissance): RegExp | null {
  const { composesProteges } = reco
  if (composesProteges.expression !== undefined) return composesProteges.expression
  const motifs = composesProteges.cles.map((compose) => compose.split(' ').map((mot) => motifDuMot(mot, false)).join(String.raw`[\s\-_\u2010\u2011]+`))
  composesProteges.expression = motifs.length === 0 ? null : new RegExp(`${AVANT}(?:${motifs.join('|')})${APRES}`, 'gu')
  return composesProteges.expression
}

/**
 * Étapes 1 à 3. Entre l'étape 1 (noms complets) et l'étape 2 (mot seul d'un nom), les mots composés des noms protégés
 * sont mis à l'abri : « Roc » de « Résidence Roc sur Mer » n'est pas le nom d'une personne.
 */
function remplacerEtapes(texte: string, reco: Reconnaissance, etat: Etat, abriter: (passage: string) => string): string {
  const etape1 = remplacerNomsComplets(texte, reco, etat)
  const composes = expressionDesComposes(reco)
  const etapes12 = remplacerParties(composes ? etape1.replaceAll(composes, abriter) : etape1, reco, etat)
  return remplacerPersonnesCitees(remplacerListesCitees(etapes12, etat), etat)
}

/** Texte normalisé, caractères réservés retirés, jetons d'une donnée déjà masquée mis à l'abri de la lecture. */
const abriter = (texte: string, abri: (jeton: string) => string): string =>
  normaliser(texte).replaceAll(RESERVES, '').replaceAll(JETON_MASQUE, abri)

/** Remplacement d'un texte : étape 0 (texte entier) ou étapes 1 à 3, puis élisions et jetons provisoires → pseudonymes. */
function remplaceur(reco: Reconnaissance, etat: Etat): (texte: string) => string {
  return (texte) => {
    const abris: string[] = []
    const mettreALAbri = (passage: string) => `${DEBUT_ABRI}${abris.push(passage) - 1}${FIN_ABRI}`
    const sansReserves = abriter(texte, mettreALAbri)
    const fiche = reco.valeurs.get(cle(sansReserves))
    const avecJetons = fiche === undefined ? remplacerEtapes(sansReserves, reco, etat, mettreALAbri) : jetonDe(reco, etat, fiche)
    return avecJetons
      .replaceAll(JETONS_REPETES, '$1')
      .replaceAll(CHIFFRE_AVANT_JETON, ` ${DEBUT_JETON}`)
      .replaceAll(CHIFFRE_APRES_JETON, `${FIN_JETON} `)
      .replaceAll(ELISION_DEVANT_JETON, '$1e ')
      .replaceAll(JETON, (_jeton, index: string) => etat.jetons[Number(index)]?.() ?? '')
      .replaceAll(ABRI, (_abri, index: string) => abris[Number(index)] ?? '')
  }
}

/** Chaînes d'une valeur JSON, jusqu'à la profondeur maximale. */
function* chaines(valeur: unknown, profondeur = 0): Generator<string> {
  if (typeof valeur === 'string') yield valeur
  else if (typeof valeur === 'object' && valeur !== null && profondeur < PROFONDEUR_MAX) {
    for (const element of Object.values(valeur)) yield* chaines(element, profondeur + 1)
  }
}

/** Numéros des pseudonymes déjà écrits dans les données, par rôle : ils ne seront attribués à personne. */
function numerosReserves(valeurs: readonly unknown[]): Record<Role, Set<number>> {
  const reserves: Record<Role, Set<number>> = { Copropriétaire: new Set(), Prestataire: new Set(), Personne: new Set() }
  for (const texte of valeurs.flatMap((valeur) => [...chaines(valeur)])) {
    for (const [, role, liste] of normaliser(texte).matchAll(PSEUDONYMES_PRESENTS)) {
      const cible = ROLES.get(cle(role))?.role
      if (!cible) continue
      for (const numero of liste.match(/\d+/g) ?? []) reserves[cible].add(Number(numero))
    }
  }
  return reserves
}

/** Chaque chaîne d'une valeur JSON transformée ; au-delà de la profondeur maximale, rien ne part (null). */
function transformer(valeur: unknown, f: (texte: string) => string, profondeur = 0): unknown {
  if (typeof valeur === 'string') return f(valeur)
  if (valeur === null || typeof valeur !== 'object') return valeur
  if (profondeur >= PROFONDEUR_MAX) return null
  if (Array.isArray(valeur)) return valeur.map((element) => transformer(element, f, profondeur + 1))
  return Object.fromEntries(Object.entries(valeur).map(([cleObjet, element]) => [cleObjet, transformer(element, f, profondeur + 1)]))
}

type Noms = ReadonlyMap<string, string>

const nomDe = (noms: Noms, role: string, numero: string) => noms.get(`${cle(role)} ${Number(numero)}`)

/** « personne » en minuscules est un nom commun (« 15 € par personne 1 fois par an »), pas un pseudonyme. */
const nomCommunEcrit = (role: string) => role.startsWith('p') && cle(role) === 'personne'

/** Après « de » ou « que » : élision devant une voyelle (« d’Éloïse »), forme pleine sinon (« de M. Roc »). */
const apresElidable = (base: string, nom: string) => (/^[aeiouy]/.test(replier(nom)) ? `${base}’${nom}` : `${base}e ${nom}`)

/** Après un déterminant, le rôle reste un nom commun : « le copropriétaire Ondine Kervaliec ». */
const apresDeterminant = (determinant: string, role: string, nom: string, pluriel = '') =>
  `${determinant} ${ROLES.get(cle(role))?.nomCommun ?? role}${pluriel} ${nom}`

/** Civilité du modèle devant un vrai nom : gardée si le nom n'en a pas, sinon celle du nom seule (« Mme X », pas « Madame Mme X »). */
const apresCivilite = (civilite: string, nom: string) => (CIVILITE_DE_TETE.test(cle(nom)) ? nom : `${civilite} ${nom}`)

interface Prefixe {
  determinant?: string
  elidable?: string
  civilite?: string
}

function retablirUn(noms: Noms, brut: string, prefixe: Prefixe, role: string, numero: string) {
  const nom = nomCommunEcrit(role) ? undefined : nomDe(noms, role, numero)
  if (!nom) return brut
  if (prefixe.determinant) return apresDeterminant(prefixe.determinant, role, nom)
  if (prefixe.civilite) return apresCivilite(prefixe.civilite, nom)
  return prefixe.elidable ? apresElidable(prefixe.elidable, nom) : nom
}

/** Liste au pluriel (« Copropriétaires 1 et 3 ») : rétablie seulement si chaque numéro est connu. */
function retablirListe(noms: Noms, brut: string, determinant: string | undefined, role: string, liste: string) {
  const numeros = liste.match(/\d+/g) ?? []
  if (nomCommunEcrit(role) || !numeros.every((numero) => nomDe(noms, role, numero))) return brut
  const retablie = liste.replaceAll(/\d+/g, (numero) => nomDe(noms, role, numero) ?? numero)
  return determinant ? apresDeterminant(determinant, role, retablie, 's') : retablie
}

function retablirNoms(texte: string, noms: Noms): string {
  return texte
    .replaceAll(PSEUDONYMES_PLURIEL, (brut: string, determinant: string | undefined, role: string, liste: string) =>
      retablirListe(noms, brut, determinant, role, liste),
    )
    .replaceAll(
      PSEUDONYME,
      (
        brut: string,
        determinant: string | undefined,
        elidable: string | undefined,
        civilite: string | undefined,
        role: string,
        numero: string,
      ) => retablirUn(noms, brut, { determinant, elidable, civilite }, role, numero),
    )
}

/**
 * Ordre de lecture d'un envoi : le contexte, l'historique, puis le reste (la question). Les numéros suivent cet ordre,
 * quel que soit l'ordre des clés de l'objet envoyé.
 */
const ORDRE_DE_LECTURE: readonly string[] = ['contexte', 'historique']

function transformerEnvoi(donnees: unknown, f: (texte: string) => string): unknown {
  if (!estObjet(donnees)) return transformer(donnees, f)
  const cles = Object.keys(donnees)
  const ordre = [...ORDRE_DE_LECTURE.filter((c) => cles.includes(c)), ...cles.filter((c) => !ORDRE_DE_LECTURE.includes(c))]
  const lus = new Map<string, unknown>()
  for (const c of ordre) lus.set(c, transformer(donnees[c], f, 1))
  return Object.fromEntries(cles.map((c) => [c, lus.get(c)]))
}

/** Erreur sans détail : le message du moteur recopie l'expression, donc les noms épelés lettre à lettre. */
const erreurSansDetail = (err: unknown) =>
  new Error(`Pseudonymisation des noms impossible (${err instanceof Error ? err.name : typeof err})`)

/**
 * Remplace, dans `donnees` (contexte, historique, question, texte d'un outil…), les noms du répertoire, les champs de
 * nom du contexte, les noms de l'écran et les personnes citées avec leur civilité. Fonction pure, faite pour le
 * navigateur (décision du 18/12/2026) : la table de correspondance ne vit que dans la fermeture `retablir`. Les numéros
 * sont attribués à la première apparition ; deux appels avec le même répertoire ne partagent rien.
 *
 * Une erreur (expression trop grande pour le moteur, sur un nom démesuré) est remplacée par une erreur sans détail :
 * elle peut atteindre le journal ou Sentry. L'appelant n'envoie alors rien.
 */
export function pseudonymiserAvecRepertoire<T>(donnees: T, repertoire: RepertoireNoms, options: OptionsPseudonymes = {}): Pseudonymisation<T> {
  try {
    return pseudonymiser(donnees, repertoireDeLAppel(repertoire, options), options.contexte ?? {})
  } catch (err) {
    throw erreurSansDetail(err)
  }
}

/** Répertoire d'un appel (celui de la base, complété par le contexte et l'écran), pour `contientNomComplet`. */
export function completerRepertoire(repertoire: RepertoireNoms, options: OptionsPseudonymes): RepertoireNoms {
  return repertoireDeLAppel(repertoire, options)
}

const REPERTOIRE_VIDE: NomsConnus = { coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] }

/**
 * Façade d'avant le 18/12/2026, gardée pour les essais du module : le répertoire est tiré du seul `contexte` (forme de
 * `construireContexteAgent`). Plus aucun appel serveur : les pseudonymes se posent dans le navigateur (ia/envoi-ia.ts).
 */
export function pseudonymiserNoms<T>(donnees: T, contexte: Record<string, unknown>): Pseudonymisation<T> {
  return pseudonymiserAvecRepertoire(donnees, creerRepertoireNoms(REPERTOIRE_VIDE), { contexte })
}

const etatNeuf = (reserves: Etat['reserves']): Etat => ({
  compteurs: { Copropriétaire: 0, Prestataire: 0, Personne: 0 },
  reserves,
  noms: new Map(),
  jetons: [],
  citees: new Map(),
  jetonsDesFiches: new Map(),
  pseudonymes: new Map(),
  partagees: new Map(),
})

function pseudonymiser<T>(donnees: T, reco: Reconnaissance, contexte: Record<string, unknown>): Pseudonymisation<T> {
  const etat = etatNeuf(numerosReserves([donnees, contexte]))
  const donneesPseudonymisees = transformerEnvoi(donnees, remplaceur(reco, etat)) as T
  const { noms } = etat
  return { donnees: donneesPseudonymisees, retablir: (texte) => retablirNoms(texte, noms) }
}

/** Chaînes et clés d'une valeur JSON, jusqu'à la profondeur maximale. */
function* chainesEtCles(valeur: unknown, profondeur = 0): Generator<{ texte: string; estCle: boolean }> {
  if (typeof valeur === 'string') yield { texte: valeur, estCle: false }
  else if (typeof valeur === 'object' && valeur !== null && profondeur < PROFONDEUR_MAX) {
    for (const [cleObjet, element] of Object.entries(valeur)) {
      if (!Array.isArray(valeur)) yield { texte: cleObjet, estCle: true }
      yield* chainesEtCles(element, profondeur + 1)
    }
  }
}

const AUCUNE_RESERVE: Etat['reserves'] = { Copropriétaire: new Set(), Prestataire: new Set(), Personne: new Set() }

/** Vrai si le remplacement changerait ce texte : un nom complet, une partie de nom ou une personne citée s'y lit. */
const seraitRemplace = (repertoire: RepertoireNoms, texte: string): boolean =>
  remplaceur(repertoire, etatNeuf(AUCUNE_RESERVE))(texte) !== abriter(texte, (jeton) => jeton)

/**
 * Contrôle final avant l'envoi : vrai si un nom complet du répertoire (nom entier, dans les deux ordres, sans ses
 * initiales, avec ou sans ses points, avec ou sans sa forme juridique) figure encore dans une chaîne ou une clé de
 * `valeur`, quelle que soit la casse, avec ou sans accents, ses mots séparés par n'importe quels signes (hors fin de
 * phrase), même bordé d'un trait d'union ou collé à un chiffre. Une clé d'objet n'est jamais remplacée : le contrôle y
 * voit aussi tout ce que le remplacement aurait remplacé dans une valeur (partie de nom, personne citée avec sa
 * civilité). Il ne voit pas un nom collé à une lettre, ni un nom d'un seul mot relié par un trait d'union, ni
 * l'intérieur du jeton d'une donnée déjà masquée. Ne rend jamais le nom trouvé ; une erreur du moteur est remplacée par
 * une erreur sans détail.
 */
export function contientNomComplet(repertoire: RepertoireNoms, valeur: unknown): boolean {
  try {
    for (const { texte, estCle } of chainesEtCles(valeur)) {
      let trouve = false
      remplacerFamille(repertoire.nomsComplets, abriter(texte, () => DEBUT_ABRI + FIN_ABRI), (passage) => {
        trouve = true
        return passage.brut
      })
      if (trouve || (estCle && seraitRemplace(repertoire, texte))) return true
    }
    return false
  } catch (err) {
    throw erreurSansDetail(err)
  }
}
