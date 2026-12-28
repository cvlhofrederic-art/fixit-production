/**
 * Contrôle final de l'envoi à l'IA (décision du 19/12/2026, « bloquer si doute »). Le remplacement (ia/pseudonymes.ts)
 * ne pose un pseudonyme que sur les formes sûres d'un nom ; ce contrôle relit ensuite ce qui partirait (chaque chaîne
 * et chaque clé d'objet de la valeur qu'on lui donne) et signale ce qui ressemble encore à un nom connu. Il ne réécrit
 * rien : la couche d'envoi (ia/envoi-ia.ts) refuse l'envoi avant tout appel réseau. Les champs que la couche d'envoi ne
 * lui donne pas sont listés dans son en-tête et dans le README du module.
 *
 * Lecture volontairement indépendante du remplacement (aucune expression partagée ; seules les listes de mots le sont).
 * Chaque texte est lu plusieurs fois (`textesLus`) : brut, et décodé jusqu'à ce qu'il ne change plus (octets d'une
 * adresse web ou d'un texte de courriel « quoted-printable », en UTF-8 ou à défaut en Latin-1, hexadécimal en toute
 * casse ; entités HTML, avec ou sans point-virgule, avec ou sans zéros de tête, chevrons compris ; échappements écrits
 * en clair, « \u » suivi de quatre chiffres exactement ou d'accolades ; texte UTF-8 mal décodé, « TrÃ©… » ; accent posé
 * à côté de sa lettre par un PDF) ; balises et commentaires HTML remplacés par une espace, retirés sans
 * espace (« Ker<b>valiec</b> »), ou gardés (« <Kervaliec> ») ; avec et sans les points
 * collés entre deux lettres ; avec et sans la césure d'une fin de ligne. Chaque lecture est réduite à une suite de mots
 * repliés (minuscules, sans accents, ligatures et lettres barrées dépliées, caractères invisibles retirés), une fois coupée à la majuscule
 * d'un mot collé (« FactureKervaliec ») et une fois sans coupe (« KErvaliec », « McDonald »). Tout ce qui n'est pas une
 * lettre sépare deux mots. Sur chaque suite :
 * - « mot » : un mot d'un nom connu qui bloque seul (cf. ci-dessous) ; aussi au pluriel (« les Kervaliecs ») ; avec la
 *   particule que le nom écrit devant lui, en un passage, avec les indices de « collé » (« Le Goff » de « Yann Le Goff ») ;
 * - « suite » : deux mots voisins d'un même nom, dans n'importe quel ordre, même si aucun ne bloque seul : deux mots
 *   pleins ; un mot plein et, pour une personne, le mot neutre qui peut être son nom de famille (« Pierre Le » de
 *   « Jean-Pierre Le ») ; un mot plein et, pour une société, un de ses mots de métier (« Hall Propreté ») ; le nom
 *   entier d'une fiche, mot à mot, sauf dans un nom protégé cité tel qu'il est enregistré ; pour une personne dont le
 *   nom de famille n'est fait que de mots neutres, ces mots à la suite quand le second porte une majuscule (« Le Dû »,
 *   pas « le dû ») ;
 * - « collé » : un mot fait de plusieurs mots d'un même nom collés (« ondinekervaliec », « leminh »), ou de l'initiale
 *   d'un mot du nom collée à un autre de ses mots (« okervaliec ») ; à l'inverse, un mot qui bloque seul écrit en deux
 *   à quatre morceaux voisins (« Le Goff » pour « Legoff », « L'Hostis », « Lozac'h », « De La Fontaine », « Ker-valiec »,
 *   « Kerva⏎liec ») ou épelé (« K-e-r-v… ») — sauf si tous les morceaux sont des mots-outils (« si mon »). Des morceaux
 *   ne bloquent que si un indice les distingue d'un texte ordinaire : une majuscule ailleurs qu'en début de phrase, ou un
 *   séparateur qui n'est pas une simple espace (trait d'union, apostrophe, barre, retour à la ligne, espace insécable) ;
 *   des lettres seules, s'il y en a quatre au moins ou le même indice, et jamais séparées par des virgules. Sans indice
 *   (« la porte » pour « Laporte », « du bois » pour « Dubois »), le passage est signalé pour la mesure, sans bloquer ;
 * - « prénom » : un prénom courant d'un nom connu, seul. Signalé pour la mesure, il NE bloque PAS (point à valider).
 *
 * Mots qui bloquent seuls, par nom (`construire`) :
 * - fiche d'une PERSONNE (copropriétaire, contact avec civilité, nom de l'écran ou du contexte ; aussi un prestataire
 *   enregistré sans forme juridique ni mot de métier, « Yann Trevoux ») : tout mot propre, y compris un mot de métier
 *   (« Charpentier », « Jardin », « France ») et le mot d'un lot (« LOT 12 », tour 6) ; un prénom courant s'il peut être
 *   le nom de famille — écrit en capitales à côté d'un mot qui ne l'est pas (« MARTIN Paul ») ; ou dernier mot plein
 *   d'une fiche « Prénom Nom » nue (« Roy Martin », « Nathalie Martin », « Michel Simon » : « Nathalie » et « Michel »
 *   restent des prénoms) ; ou, quand rien de sûr ne désigne le nom de famille (fiche tout en capitales, virgule,
 *   parenthèse, chiffre, mention ou mot après le nom, plus de deux mots pleins, sigle de deux lettres en capitales
 *   « JP Martin », initiale ou particule en fin de fiche), TOUS les prénoms courants de la fiche (`prenomsNomsDeFamille`) ;
 * - fiche d'une SOCIÉTÉ (forme juridique, ou prestataire dont le nom porte un mot de métier) : son mot propre quand elle
 *   n'en a qu'un, prénoms courants et mots de métier non comptés (« Brumaire » d'« Atelier Brumaire SARL », « Lozach » de
 *   « Jean Lozach Couvreur ») ; si elle n'a aucun mot propre, son dernier prénom (« Martin » de « Paul Martin SARL ») ;
 * - source « nom complet seulement » (payeur d'un relevé, libellé de compte, contact sans civilité) : son seul mot non
 *   neutre s'il suit une forme juridique ou une mention de tête (« Succession Tréguidel ») ; sinon aucun. Une telle
 *   source ne change jamais le statut d'un mot d'une fiche (« M LEROY PIERRE » ne fait pas bloquer « pierre »).
 * Une forme juridique de deux lettres (« sa », « ei ») ne fait une société qu'en capitales, ou en tête ou en fin de nom.
 * Ne bloquent jamais seuls : les mots neutres (particules, articles, formes juridiques, civilités, mots-outils), les
 * prénoms courants non désignés, les mots de métier d'une société. Est signalé pour la mesure sans bloquer
 * (`secondaire`) : un mot propre d'une société qui en a plusieurs (« Hall » de « Net Hall Propreté ») ou d'une source
 * « nom complet seulement » ; il en faut deux voisins, ou une civilité ou une forme juridique juste avant.
 * Un nom protégé cité en entier (copropriété avec ou sans « Résidence », son mot composé, ville, tribunal) n'est pas lu.
 *
 * Ce que ce contrôle ne voit pas (limites écrites dans docs/administrateur-judiciaire/README.md) : un nom collé en
 * minuscules à un mot étranger au nom (« facturekervaliec »), un nom écrit avec une lettre en trop, en moins ou d'un
 * autre alphabet, un nom écrit en morceaux en minuscules séparés par une espace (« le goff », « kerva liec ») ou épelé
 * avec des virgules, une initiale devant un nom de famille neutre (« J.-P. Le »), un nom de famille fait de mots neutres
 * écrit en minuscules (« le dû »), un nom absent de la base, et la pièce jointe elle-même. Les noms de champ écrits par
 * le code (`clesDuCode`) ne sont pas lus comme des textes. Une valeur plus profonde que `PROFONDEUR_MAX` n'est pas
 * lue : le contrôle lève une erreur, l'envoi est refusé.
 */
import { MOTS_DE_METIER, MOTS_OUTILS, PRENOMS_COURANTS } from '@/lib/administrateur-judiciaire/ia/mots-courants'
import { FORMES_JURIDIQUES, MOTS_DE_FONCTION, MOTS_NEUTRES, type RepertoireNoms } from '@/lib/administrateur-judiciaire/ia/pseudonymes'

export interface MotEnCause {
  /** Mot tel qu'il est enregistré dans la base (« Kervaliec »), ou les deux mots d'une suite (« Anne Le »). */
  mot: string
  regle: 'mot' | 'suite' | 'collé' | 'prénom'
  /**
   * Règle « suite » seulement : deux mots neutres d'un nom de famille, cités seuls (« Le Dû », « De La »). « Mot ordinaire »
   * est accepté aussi, comme pour « Le Goff » : ce sont aussi les mots d'une note de la fiche (« UN DES » de « l'un des
   * héritiers »), que « C'est un nom » seul faisait récrire (relecture du 26/12/2026).
   */
  deuxReponses?: true
  /**
   * Signalé pour la mesure, il NE bloque PAS (points à valider). Règle « mot » : ce mot n'est porté que par des sociétés
   * à plusieurs mots propres ou par des sources « nom complet seulement ». Règle « collé » : nom écrit en morceaux que
   * rien ne distingue d'un texte ordinaire (minuscules, séparés par une espace : « la porte » pour « Laporte »).
   */
  secondaire?: true
  /** Règle « collé » seulement : le passage tel qu'il est écrit (« Le Goff », « ondinekervaliec »), pour l'écran. */
  lu?: string
  /**
   * Règle « collé » seulement, mots de plusieurs noms collés (reprise n° 3 du contrôle adverse, R1) : les noms, tels
   * qu'ils sont enregistrés, entre lesquels rien ne choisit (« MARIEKERVELLA » : « Marie-Anne Kervella », « Anne-Marie
   * Kervella ») ; `mot` les cite alors reliés par « ou ». Absent si un seul nom est retenu (`mot`).
   * Règle « suite » (reprise n° 4 du contrôle adverse) : présent quand la suite, étendue aux mots voisins, ne porte plus
   * que certains des noms de ses deux premiers mots (« Martin, Anne-Sophie » : « Anne-Sophie Martin », pas « Anne
   * Martin ») : ces noms, que `mot` ne désigne pas. Vide si l'extension a passé autre chose qu'une espace ou un trait
   * d'union (« Duffour, Jean, Paul » : « Jean Duffour » et un autre « Paul », ou « Jean-Paul Duffour ») : aucun nom ne
   * peut être choisi, « C'est un nom » fait refuser l'envoi. Règle « mot », nom à particule (« Le Goff ») : ses fiches.
   */
  noms?: readonly string[]
  /**
   * Passage signalé tel qu'il est écrit dans le texte lu, casse et accents compris (« petit », « PETIT », « la porte »,
   * « KERVALIEC, Ondine ») : c'est la graphie que la personne tranche (décision du 23/12/2026). Texte lu : caractères
   * invisibles retirés, espace insécable lue comme un retour à la ligne, forme NFKC ; pour un texte encodé, sa lecture décodée.
   */
  ecrit: string
  /** Le passage et au plus quatre mots de part et d'autre, tels qu'ils sont écrits, espaces repliées : pour l'écran seulement. */
  extrait: string
}

/** Vrai si ce signalement refuse l'envoi : tout, sauf un prénom courant ou un mot « secondaire », cités seuls. */
export const bloque = ({ regle, secondaire }: MotEnCause): boolean => regle !== 'prénom' && !secondaire

/** Mot générique en tête du nom d'une copropriété : elle se cite aussi sans lui (« aux Tilleuls »). */
const TETES_DE_COPROPRIETE: ReadonlySet<string> = new Set(['residence', 'immeuble', 'copropriete', 'sdc', 'syndicat', 'domaine', 'villa'])

/** Mots qui font d'un nom sans forme juridique celui d'une société (« Riou Frères », « Sté Pradivel »). */
const MARQUES_DE_SOCIETE: ReadonlySet<string> = new Set(['societe', 'ste', 'cie', 'fils', 'freres', 'associes'])

const PROFONDEUR_MAX = 50
/** Jeton d'une donnée déjà masquée (« <email:3edf9a01> ») : ses chiffres hexadécimaux ne sont pas des mots. */
const JETON_MASQUE = /<(?:email|phone|iban|address):[a-f0-9]{8}>/g
/** Le même jeton, chevrons écrits en entités (texte passé par une page web) : pas lu non plus. */
const JETON_EN_ENTITES = /&lt;(?:email|phone|iban|address):[a-f0-9]{8}&gt;/g
/**
 * Balise, ou commentaire HTML (« Ker<!-- -->valiec ») ; aussi une instruction « <?…?> », les bornes d'une section
 * « <![CDATA[…]]> » (son texte reste lu) et une balise fermante écrite avec des espaces (« < /b> »).
 */
const BALISE = /<!--[^>]{0,500}>|<\/?[a-zA-Z][^<>]{0,200}>|<\?[^<>]{0,200}\?>|<!\[CDATA\[|\]\]>|<\s+\/\s*[a-zA-Z][^<>]{0,200}>/g
/** Balises cachées l'une dans l'autre au plus, pour que la lecture d'un texte fabriqué reste courte. */
const BALISES_IMBRIQUEES_MAX = 5

const pointDeCode = (code: number): string => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ')

const UTF8 = new TextDecoder('utf-8', { fatal: true })

/**
 * Caractères Windows-1252 des octets 0x80 à 0x9F (« € », « ‰ », « ’ », « ™ »…), écrits ici : selon le moteur, le
 * décodeur « windows-1252 » les rend ou non. Les autres octets valent le caractère de même numéro (Latin-1).
 */
const WINDOWS_1252: ReadonlyMap<number, string> = new Map([
  [0x80, '\u20AC'], [0x82, '\u201A'], [0x83, '\u0192'], [0x84, '\u201E'], [0x85, '\u2026'], [0x86, '\u2020'], [0x87, '\u2021'], [0x88, '\u02C6'], [0x89, '\u2030'],
  [0x8a, '\u0160'], [0x8b, '\u2039'], [0x8c, '\u0152'], [0x8e, '\u017D'], [0x91, '\u2018'], [0x92, '\u2019'], [0x93, '\u201C'], [0x94, '\u201D'], [0x95, '\u2022'],
  [0x96, '\u2013'], [0x97, '\u2014'], [0x98, '\u02DC'], [0x99, '\u2122'], [0x9a, '\u0161'], [0x9b, '\u203A'], [0x9c, '\u0153'], [0x9e, '\u017E'], [0x9f, '\u0178'],
])
const OCTET_WINDOWS_1252: ReadonlyMap<string, number> = new Map([...WINDOWS_1252].map(([octet, caractere]) => [caractere, octet] as const))

/** Octets lus en UTF-8 ; s'ils n'en sont pas, en Windows-1252 (Latin-1), codage courant d'un courriel français (« =E9 »). */
function lireOctets(valeurs: Uint8Array): string {
  try {
    return UTF8.decode(valeurs)
  } catch {
    // Pas de l'UTF-8 : un octet, un caractère.
    return Array.from(valeurs, (octet) => WINDOWS_1252.get(octet) ?? String.fromCodePoint(octet)).join('')
  }
}

/** Suite d'octets écrits « %C3%A8 », « =C3=A8 » ou « =E8 ». */
const octets = (suite: string, signe: string): string => lireOctets(Uint8Array.from(suite.split(signe).slice(1), (hexa) => Number.parseInt(hexa, 16)))

/** Texte UTF-8 relu par erreur en Latin-1 (« TrÃ©guidel », « Ã‰venou », « lâ€™immeuble ») : un octet de tête, un ou deux octets de suite. */
const MAL_DECODE = new RegExp(String.raw`[\u00C2-\u00EF][\u0080-\u00BF${[...WINDOWS_1252.values()].join('')}]{1,2}`, 'g')

/** Texte mal décodé rétabli (« Ã© » → « é ») ; une suite qui n'est pas de l'UTF-8 reste telle quelle. */
function redecoder(suite: string): string {
  const valeurs = Uint8Array.from(suite, (caractere) => OCTET_WINDOWS_1252.get(caractere) ?? (caractere.codePointAt(0) ?? 0) & 0xff)
  try {
    return UTF8.decode(valeurs)
  } catch {
    // Ce n'était pas un texte mal décodé.
    return suite
  }
}

/**
 * Un passage de décodage : octets d'une adresse web, texte de courriel brut (« =C3=A9 », retour souple « =⏎ »),
 * entités HTML et échappements écrits en clair, lus comme le caractère qu'ils représentent. Une entité de césure ou de
 * liaison invisible (« &shy; ») disparaît sans laisser d'espace.
 */
function decoder(texte: string): string {
  return texte
    // « \u{4B} » : un à six chiffres entre accolades ; « \u004B » : quatre chiffres exactement (la lettre de « a » à « f »
    // qui suit est une lettre du nom : « \u004bervaliec », « M\u00e9dard »).
    .replaceAll(/\\u\{([0-9a-fA-F]{1,6})\}/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    .replaceAll(/\\u([0-9a-fA-F]{4})/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    .replaceAll(/\\U([0-9a-fA-F]{8})/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    .replaceAll(/\\x([0-9a-fA-F]{2})/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    // Octets écrits en octal (« M\303\251dard », « \113ervaliec ») : trois chiffres chacun.
    .replaceAll(/(?:\\[0-3][0-7]{2})+/g, (suite) => lireOctets(Uint8Array.from(suite.split('\\').slice(1), (octal) => Number.parseInt(octal, 8))))
    .replaceAll(/%u([0-9a-fA-F]{4})/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    // Un retour à la ligne écrit en clair reste un retour à la ligne : il n'est pas une simple espace entre deux morceaux.
    .replaceAll(/\\[nr]/g, '\n')
    .replaceAll(/\\t/g, '\t')
    .replaceAll(/=\r?\n/g, '')
    .replaceAll(/(?:=[0-9A-Fa-f]{2})+/g, (suite) => octets(suite, '='))
    .replaceAll(/(?:%[0-9a-fA-F]{2})+/g, (suite) => octets(suite, '%'))
    .replaceAll(MAL_DECODE, redecoder)
    // « &amp;amp;#233; » : tous les niveaux d'un coup, sans quoi le « &amp; » restant serait lu comme une entité inconnue.
    .replaceAll(/&(?:amp;)+/gi, '&')
    .replaceAll(/&#0*(\d{1,7});?/g, (_brut, decimal: string) => pointDeCode(Number(decimal)))
    .replaceAll(/&#[xX]0*([0-9a-fA-F]{1,6});?/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    .replaceAll(/&shy;?|&(?:zwnj|zwj|lrm|rlm);/gi, '')
    // Chevrons écrits en entités : la balise qu'ils forment est lue comme une balise (« Ker&lt;b&gt;valiec »).
    .replaceAll(/&lt;?/gi, '<')
    .replaceAll(/&gt;?/gi, '>')
    .replaceAll(/&([a-zA-Z])(?:acute|grave|circ|uml|cedil|tilde|ring|slash|caron|strok|ogon);?/g, '$1')
    .replaceAll(ACCENT_A_COTE, '')
    .replaceAll(/&(oe|ae|sz)lig;/gi, (_brut, lettres: string) => (lettres.toLowerCase() === 'sz' ? 'ss' : lettres))
    .replaceAll(/&eth;/gi, 'd')
    .replaceAll(/&thorn;/gi, 'th')
    .replaceAll(/&[a-zA-Z][a-zA-Z0-9]{1,30};/g, ' ')
}

/** Accent posé à côté de sa lettre par un PDF (« Tre´guidel », « Tr´eguidel ») : retiré entre deux lettres. */
const ACCENT_A_COTE = /(?<=\p{L})[\u00B4\u0060\u00A8\u005E\u02C6\u02DC\u00B8](?=\p{L})/gu

/** Passages de décodage au plus : « %252520 » est un encodage de trois niveaux ; au-delà, le texte brut reste lu. */
const DECODAGES_MAX = 5

function decoderAFond(texte: string): string {
  let courant = texte
  for (let passage = 0; passage < DECODAGES_MAX; passage++) {
    const suivant = decoder(courant)
    if (suivant === courant) break
    courant = suivant
  }
  return courant
}

/**
 * Lettres barrées et petites capitales, que la décomposition ne replie pas non plus (« Ǥalloudec », « ɢᴀʟʟᴏᴜᴅᴇᴄ ») : lues
 * comme leur lettre de base (reprise n° 3 du contrôle adverse, R3).
 */
const LETTRES_DE_BASE: ReadonlyMap<string, string> = new Map(
  Object.entries({ a: 'ᴀ', b: 'ʙƀ', c: 'ᴄȼꞓ', d: 'ᴅ', e: 'ᴇɇ', f: 'ꜰ', g: 'ɢǥ', h: 'ʜħ', i: 'ɪɨ', j: 'ᴊɉ', k: 'ᴋꝁ', l: 'ʟƚ', m: 'ᴍ', n: 'ɴ', o: 'ᴏɵ', p: 'ᴘᵽꝑ', q: 'ꞯꝗ', r: 'ʀɍ', s: 'ꜱ', t: 'ᴛŧ', u: 'ᴜʉ', v: 'ᴠ', w: 'ᴡ', y: 'ʏɏ', z: 'ᴢƶ' }).flatMap(
    ([base, lettres]) => [...lettres].map((lettre) => [lettre, base] as const),
  ),
)
const LETTRE_SANS_DECOMPOSITION = new RegExp(`[${[...LETTRES_DE_BASE.keys()].join('')}]`, 'gu')

/** Mot replié : minuscules, sans accents, ligatures dépliées, lettres que la décomposition ne replie pas (« ł », « ø », « đ », « ð », « þ », `LETTRES_DE_BASE`). */
const replier = (mot: string): string =>
  mot
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll('æ', 'ae')
    .replaceAll('ß', 'ss')
    .replaceAll('ı', 'i')
    .replaceAll('ł', 'l')
    .replaceAll('ø', 'o')
    .replaceAll('đ', 'd')
    .replaceAll('ð', 'd')
    .replaceAll('þ', 'th')
    .replaceAll(LETTRE_SANS_DECOMPOSITION, (lettre) => LETTRES_DE_BASE.get(lettre) ?? lettre)

/** Mot écrit : suite de lettres latines (avec leurs marques), ou suite de lettres d'une autre écriture. */
const MOT_ECRIT = /(?:\p{Script=Latin}\p{M}*)+|(?:[^\P{L}\p{Script=Latin}]\p{M}*)+/gu
/** Frontière d'un mot collé : minuscule puis majuscule (« FactureKervaliec »), sigle puis mot (« PDFKervaliec »). */
const MAJUSCULE_INTERIEURE = /(\p{Ll}\p{M}*)(?=\p{Lu})|(\p{Lu}\p{M}*)(?=\p{Lu}\p{M}*\p{Ll})/gu
/** Au-delà, les morceaux d'un mot collé ne sont plus recollés entre eux (coût quadratique). */
const MORCEAUX_MAX = 8

/** Traits d'un mot dans sa lecture : écrit avec une majuscule ; séparé du mot qui le précède par de simples espaces ; par une virgule. */
const MAJUSCULE = 1
const APRES_ESPACE = 2
const APRES_VIRGULE = 4

/** Suite de mots d'une lecture, avec ce qu'il faut pour juger un nom écrit en morceaux et citer le passage lu. */
interface Suite {
  /** Mots repliés. */
  mots: string[]
  /** Traits de chaque mot (MAJUSCULE, APRES_ESPACE, APRES_VIRGULE). Le premier mot d'un texte ne suit aucune espace. */
  traits: number[]
  /** Texte lu, et place de chaque mot dans ce texte. */
  source: string
  debuts: number[]
  fins: number[]
  /** Empreinte des traits : deux lectures aux mêmes mots et aux mêmes traits ne sont lues qu'une fois. */
  empreinte: number
}

const suiteVide = (source: string): Suite => ({ mots: [], traits: [], source, debuts: [], fins: [], empreinte: 0 })

function ajouterMot(suite: Suite, mot: string, trait: number, debut: number, fin: number): void {
  suite.mots.push(mot)
  suite.traits.push(trait)
  suite.debuts.push(debut)
  suite.fins.push(fin)
  suite.empreinte = (Math.imul(suite.empreinte, 31) + trait + 1) | 0
}

interface Decoupe {
  /** Mots coupés à la majuscule d'un mot collé (« FactureKervaliec » → « facture », « kervaliec »). */
  coupes: Suite
  /** Mots sans coupe (« KErvaliec » → « kervaliec », « McDonald » → « mcdonald ») ; la même suite si aucun mot n'est coupé. */
  entiers: Suite
  /** Morceaux voisins d'un mot collé, recollés (« FactureMcDonald » → « mcdonald ») : lus un à un. */
  recolles: Suite[]
}

interface MotReplie {
  entier: string
  morceaux: string[]
  /** Début et fin de chaque morceau dans le mot écrit, à la suite. */
  places: number[]
  majuscule: boolean
}

/** Mot écrit → sa forme repliée et ses morceaux : un même mot revient sans cesse d'une lecture à l'autre, il n'est replié qu'une fois par contrôle. */
type MotsReplies = Map<string, MotReplie>

function replierMot(ecrit: string, replies: MotsReplies): MotReplie {
  const connu = replies.get(ecrit)
  if (connu) return connu
  const entier = replier(ecrit)
  const neuf: MotReplie = { entier, morceaux: [], places: [], majuscule: /^\p{Lu}/u.test(ecrit) }
  let place = 0
  for (const morceau of entier ? ecrit.replaceAll(MAJUSCULE_INTERIEURE, '$1$2 ').split(' ') : []) {
    const replie = replier(morceau)
    if (replie) {
      neuf.morceaux.push(replie)
      neuf.places.push(place, place + morceau.length)
    }
    place += morceau.length
  }
  replies.set(ecrit, neuf)
  return neuf
}

/** Séparateur fait de simples espaces (ou tabulations) : ni signe, ni retour à la ligne, ni espace insécable. */
const ESPACES = /^[ \t]+$/
/** Espaces insécables : la normalisation en ferait de simples espaces ; elles sont lues comme un retour à la ligne. */
const INSECABLES = /[\u00A0\u2007\u202F]/g

function decouper(texte: string, replies: MotsReplies = new Map()): Decoupe {
  const source = texte.replaceAll(/\p{Cf}/gu, '').replaceAll(INSECABLES, '\n').normalize('NFKC')
  const entiers = suiteVide(source)
  // Tant qu'aucun mot n'est coupé, les deux suites n'en font qu'une.
  let coupes = entiers
  const recolles: Suite[] = []
  let finDuPrecedent = 0
  let curseur = 0
  for (const ecrit of source.match(MOT_ECRIT) ?? []) {
    // Entre deux mots, il n'y a aucune lettre : la première occurrence après le mot précédent est la bonne.
    const debut = source.indexOf(ecrit, curseur)
    curseur = debut + ecrit.length
    const { entier, morceaux, places, majuscule } = replierMot(ecrit, replies)
    if (!entier) continue
    const fin = curseur
    let trait = majuscule ? MAJUSCULE : 0
    if (entiers.mots.length > 0) {
      // Cas courant, sans rien allouer : une seule espace entre deux mots.
      if (debut - finDuPrecedent === 1 && source.charCodeAt(finDuPrecedent) === 32) trait |= APRES_ESPACE
      else {
        const avant = source.slice(finDuPrecedent, debut)
        if (ESPACES.test(avant)) trait |= APRES_ESPACE
        else if (avant.includes(',')) trait |= APRES_VIRGULE
      }
    }
    finDuPrecedent = fin
    if (morceaux.length > 1 && coupes === entiers) {
      coupes = { mots: [...entiers.mots], traits: [...entiers.traits], source, debuts: [...entiers.debuts], fins: [...entiers.fins], empreinte: entiers.empreinte }
    }
    ajouterMot(entiers, entier, trait, debut, fin)
    if (coupes === entiers) continue
    // Un morceau coupé à sa majuscule est collé au précédent : majuscule, et aucune espace avant lui.
    for (const [i, morceau] of morceaux.entries()) ajouterMot(coupes, morceau, i === 0 ? trait : MAJUSCULE, debut + places[2 * i], debut + places[2 * i + 1])
    if (morceaux.length < 3 || morceaux.length > MORCEAUX_MAX) continue
    for (let premier = 0; premier < morceaux.length - 1; premier++) {
      for (let dernier = premier + 2; dernier <= morceaux.length; dernier++) {
        if (dernier - premier === morceaux.length) continue
        const recolle = suiteVide(source)
        ajouterMot(recolle, morceaux.slice(premier, dernier).join(''), 0, debut, fin)
        recolles.push(recolle)
      }
    }
  }
  return { coupes, entiers, recolles }
}

/** Mots repliés d'un texte, sans coupe à la majuscule. */
export const motsDe = (texte: string): string[] => decouper(texte).entiers.mots

/** Point entre deux lettres (« S.C.I », « jean.duffour »), hors extension d'un fichier : retiré dans une lecture de plus, où un sigle pointé se lit collé. */
const POINT_ENTRE_LETTRES = /(?<=\p{L})\.(?=\p{L})(?!(?:pdf|png|jpe?g|webp)(?!\p{L}))/giu
/** Mot coupé en fin de ligne (« Ker-⏎valiec », « KER-⏎VALIEC ») : recollé dans une lecture de plus. */
const CESURE = /(\p{L})[-\u2010\u2011]\r?\n\s*(?=\p{L})/gu

/** Balises retirées jusqu'à ce qu'il n'en reste plus : un retrait en laisse parfois paraître une autre (« Ker<<b>b>valiec »). */
function sansBalises(texte: string, remplacement: string): string {
  let lu = texte
  for (let passage = 0; passage < BALISES_IMBRIQUEES_MAX; passage++) {
    const avant = lu
    lu = lu.replaceAll(BALISE, remplacement)
    if (lu === avant) break
  }
  return lu
}

/**
 * Textes à lire pour un texte donné, sans doublon : brut et décodé à fond ; pour chacun, balises remplacées par une
 * espace, retirées sans espace, et gardées ; pour chacun de ceux-là, avec et sans points collés, avec et sans césure.
 */
export function textesLus(texte: string): Set<string> {
  const brut = texte.replaceAll(JETON_MASQUE, ' ').replaceAll(JETON_EN_ENTITES, ' ')
  const lus = new Set<string>()
  // Un jeton écrit en entités (« &lt;email:…&gt; ») reparaît au décodage : il n'est pas lu non plus.
  for (const base of new Set([brut, decoderAFond(brut).replaceAll(JETON_MASQUE, ' ')])) {
    const formes = base.includes('<') ? [sansBalises(base, ' '), sansBalises(base, ''), base] : [base]
    for (const forme of formes) lus.add(forme).add(forme.replaceAll(POINT_ENTRE_LETTRES, ''))
  }
  for (const lu of [...lus]) lus.add(lu.replaceAll(CESURE, '$1'))
  return lus
}

/**
 * Suites de mots d'un texte : chaque lecture, coupée à la majuscule puis sans coupe (si elle diffère) ; chaque morceau
 * recollé d'un mot collé forme une suite d'un seul mot.
 */
function lectures(texte: string, replies: MotsReplies = new Map()): Suite[] {
  const suites: Suite[] = []
  // Plusieurs lectures donnent souvent la même suite de mots, avec les mêmes traits : elle n'est lue qu'une fois.
  const vues = new Set<string>()
  const ajouter = (suite: Suite) => {
    const cle = `${suite.mots.join(' ')}#${suite.empreinte}`
    if (vues.has(cle)) return
    vues.add(cle)
    suites.push(suite)
  }
  for (const lu of textesLus(texte)) {
    const { coupes, entiers, recolles } = decouper(lu, replies)
    ajouter(coupes)
    if (entiers !== coupes) ajouter(entiers)
    for (const recolle of recolles) ajouter(recolle)
  }
  return suites
}

interface MotConnu {
  /** Graphie enregistrée (« Kervaliec »). */
  affiche: string
  /** Noms qui portent ce mot. */
  noms: Set<number>
  /** Bloque seul, pour un nom au moins. */
  seul: boolean
  /** Mot propre d'un nom au moins : signalé (`secondaire`) quand il ne bloque pas seul ; bloque après une civilité. */
  propre: boolean
  /** Prénom courant d'un nom au moins : signalé pour la mesure. */
  prenom: boolean
}

interface Protege {
  mots: string[]
  /** Nom protégé tel qu'il est enregistré (« Résidence Jean Moulin ») ; faux pour ses formes dérivées (« Jean Moulin »). */
  enregistre: boolean
}

interface Index {
  mots: Map<string, MotConnu>
  /** « mot voisin » → graphie des deux mots : suites de deux mots d'un même nom qui bloquent. */
  suites: Map<string, string>
  /**
   * « mot voisin » → graphie : deux mots neutres qui se suivent dans le nom de famille d'une personne (« Le Dû », « Le
   * Bien »). Ils ne bloquent que si le second est écrit avec une majuscule (« le dû », « le bien » sont du texte ordinaire).
   * Seuls, une suite à deux réponses (`MotEnCause.deuxReponses`).
   */
  suitesNeutres: Map<string, string>
  /** Mots distincts de chaque nom, initiales comprises, pour lire un mot collé ; `plein` : ni neutre ni lettre seule. */
  motsDuNom: Array<Array<{ mot: string; plein: boolean }>>
  /**
   * Nom écrit « particule(s) et mot propre » (« LE GOFF », « Van den Berg »), en un mot replié (« legoff ») : sa graphie
   * enregistrée, les noms qui le portent, et `seul` si son mot propre bloque seul dans l'un d'eux. Écrit en morceaux dans
   * un texte, il est alors signalé en un passage (R3).
   */
  composes: Map<string, { affiche: string; noms: Set<number>; seul: boolean }>
  /**
   * Mots neutres de chaque nom qui peuvent y tenir la place du nom de famille, repliés, écrits d'un seul mot (« lê »,
   * « ledu », « sas ») ; vrai si c'est sûr, faux s'ils peuvent y être une particule ou un titre (`neutresDeFamille`).
   */
  neutres: Array<ReadonlyMap<string, boolean>>
  /** Chaque nom tel qu'il est enregistré : graphie à citer d'un mot collé fait de ses mots (`colle`). */
  nomsEnregistres: string[]
  /** Mots distincts de chaque nom tels qu'il les écrit, sans le sigle ni le « et » que `motsDuNom` ajoute (`exactement`). */
  ecritsDuNom: string[][]
  /** Mentions de chaque nom qui n'y tiennent pas la place du nom de famille (`mentionsHorsDuNom`). */
  mentionsHorsNom: Array<ReadonlySet<string>>
  /**
   * Mots de métier d'un nom qui n'est pas celui d'une société (source « nom complet seulement » : « MME NOTAIRE ANNE
   * SOPHIE ») : pas des mots pleins, mais des mots du nom à ne plus lire après « C'est un nom » (`motsDesSuites`).
   */
  metiersDuNom: string[][]
  /** Premier mot d'un nom → ce nom en entier, mot à mot (deux mots au moins). */
  entiers: Map<string, Array<{ mots: string[]; affiche: string }>>
  /** Premier mot d'un nom protégé → suites de mots protégées qui commencent par lui, les plus longues d'abord. */
  proteges: Map<string, Protege[]>
}

interface MotEcrit {
  mot: string
  affiche: string
}

/** Mots d'un nom et leur graphie ; les lettres seules qui se suivent forment aussi un sigle (« A.B.C. » → « abc »). */
function motsDuNom(nom: string): MotEcrit[] {
  const ecrits = nom.normalize('NFKC').match(/\p{L}+/gu) ?? []
  const mots: MotEcrit[] = []
  let sigle = ''
  const fermerSigle = () => {
    if (sigle.length >= 2) mots.push({ mot: sigle.toLowerCase(), affiche: sigle })
    sigle = ''
  }
  for (const ecrit of ecrits) {
    const [mot] = motsDe(ecrit)
    if (!mot) continue
    if (mot.length === 1) {
      sigle += ecrit
      mots.push({ mot, affiche: ecrit })
      continue
    }
    fermerSigle()
    mots.push({ mot, affiche: ecrit })
  }
  fermerSigle()
  // « Kerbrat & Fils » se cite « Kerbrat et Fils » : « et » est alors un mot du nom (lecture d'un mot collé).
  if (nom.includes('&')) mots.push({ mot: 'et', affiche: 'et' })
  return mots
}

function ajouterProtege(proteges: Map<string, Protege[]>, mots: string[], enregistre: boolean): void {
  if (mots.length === 0) return
  const liste = proteges.get(mots[0]) ?? []
  const connue = liste.find((autre) => autre.mots.join(' ') === mots.join(' '))
  if (connue) connue.enregistre ||= enregistre
  else liste.push({ mots, enregistre })
  proteges.set(mots[0], liste.sort((a, b) => b.mots.length - a.mots.length))
}

type Poids = 'neutre' | 'métier' | 'prénom' | 'propre'

function poidsDe(mot: string): Poids {
  if (mot.length < 2 || MOTS_NEUTRES.has(mot) || MOTS_OUTILS.has(mot)) return 'neutre'
  if (MOTS_DE_METIER.has(mot)) return 'métier'
  return PRENOMS_COURANTS.has(mot) ? 'prénom' : 'propre'
}

const enCapitales = (ecrit: string) => ecrit.length >= 2 && ecrit === ecrit.toUpperCase() && ecrit !== ecrit.toLowerCase()

/** Civilités en tête d'une fiche de personne (repliées, sans point) : elles ne disent rien de l'ordre du nom. */
const CIVILITES_LUES: ReadonlySet<string> = new Set('m mm mr monsieur mme mmes madame mlle melle mle mademoiselle me maitre dr docteur vve veuve'.split(' '))

/** Particules et articles d'un nom de famille (« de Kerlan », « Le Goffic », « Da Silva ») : ni une mention, ni une conjonction. */
const PARTICULES_LUES: ReadonlySet<string> = new Set('de du des d la le les l van von der den da di do dos das del'.split(' '))

/** Signe qui n'a pas sa place dans un nom écrit « Prénom Nom » : virgule, parenthèse, chiffre, barre, « & »… */
const HORS_NOM = /[^\p{L}\p{M}\s.'’\-\u2010\u2011]/u

/**
 * Initiales pointées, seules ou reliées (« P. », « J.-P. », « J.P. », « J.P ») : un point après chaque lettre, sauf la
 * dernière. Une civilité ou une initiale collée au nom (« M.MARTIN », « J.P.MARTIN ») n'en est pas une (reprise n° 5).
 */
const INITIALES = /^\p{L}\.(?:[-\u2010\u2011]?\p{L}\.)*(?:[-\u2010\u2011]?\p{L})?$/u

/** Mots neutres qui sont aussi des noms de famille répandus (« Le », « Lê », « La », « Do », « Da », « Du », « Di »). */
const NOMS_DE_FAMILLE_NEUTRES: ReadonlySet<string> = new Set('le la do da du di'.split(' '))

/**
 * Unités d'une fiche (ce que des espaces séparent) sans sa tête : civilités, reliées ou non (« M. et Mme », « M./Mme »,
 * « Mme & M. », « MR ET MME »), et « Succession (de) ». « Indivision » et « Consorts » restent : plusieurs familles
 * peuvent s'y trouver, la fiche garde son doute.
 */
function sansTeteDeFiche(nom: string): string[] {
  const unites = nom.trim().split(/\s+|(?<=[&+/])|(?=[&+/])/u).filter(Boolean)
  let debut = 0
  let civilite = false
  let succession = false
  for (; debut < unites.length - 1; debut++) {
    const mots = motsDe(unites[debut])
    const seul = mots.length === 1 ? mots[0] : ''
    if (mots.length > 0 && mots.every((mot) => CIVILITES_LUES.has(mot))) civilite = true
    else if (debut === 0 && seul === 'succession') succession = true
    else if (!(succession && !civilite && seul === 'de') && !(civilite && (/^[&+/]$/.test(unites[debut]) || seul === 'et' || seul === 'ou'))) break
  }
  return unites.slice(debut)
}

/**
 * Prénoms courants d'une fiche de personne qui bloquent seuls, parce qu'ils peuvent être son nom de famille.
 * - Capitales : le prénom écrit en capitales à côté d'un mot qui ne l'est pas (« MARTIN Paul »), jugé seulement quand
 *   rien d'autre ne fait douter (reprise n° 5 du 23/12/2026 : avant, une mention en capitales levait le doute).
 * - Fiche « Prénom Nom » nue : deux mots pleins au plus, le dernier en fin de nom ; devant, une civilité ; entre eux, une
 *   initiale ou une particule ; un prénom composé relié par un trait d'union compte pour un mot (« Jean-Pierre Martin »).
 *   Le dernier mot plein tient la place du nom de famille (« Nathalie Martin », « Michel Simon » : « Nathalie » et
 *   « Michel » restent des prénoms, « Cordialement, Nathalie » part). Si la fiche finit par un mot neutre qui est un nom
 *   de famille répandu (« Anne Le », « Paul Do »), c'est lui le nom de famille : aucun prénom ne bloque seul.
 * - Reprise n° 4 du 23/12/2026 : les civilités de tête d'un couple (« M. et Mme », « M./Mme », « Mme & M. ») et
 *   « Succession (de) » sont retirées avant de juger (« M. et Mme Nathalie Martin » se lit « Nathalie Martin ») ; une
 *   fiche qui finit par une initiale ou une autre particule (« MARTIN P. », « Thomas de ») ne montre pas son nom de
 *   famille : son prénom courant bloque (« Martin doit 3 000 € » partait en clair).
 * - Tour 6 (décision du 23/12/2026) : ne comptent que les mots écrits tels quels dans la fiche, pas le sigle que
 *   `motsDuNom` fabrique avec des lettres seules (« JP » de « J.P.Martin », « MP » de « M. P.Martin ») ; une mention ou
 *   une fonction (`MENTIONS_DE_FICHE` : « BAT », « SYNDIC », « USUFRUITIER ») n'est jamais le nom de famille ; un mot de
 *   deux lettres en capitales à côté d'un prénom courant (« JP Martin », « Martin JP ») n'est pas un nom de famille sûr ;
 *   l'initiale ou la particule en fin de fiche (« MARTIN Paul P. ») est jugée avant la règle des capitales.
 * - Reprise n° 2 du contrôle adverse (M2) : dans une fiche de deux mots pleins, un prénom courant qui est aussi un nom
 *   de famille répandu (`PRENOMS_NOMS_DE_FAMILLE` : « Martin », « Thomas », « Michel ») bloque toujours, quel que soit
 *   l'autre mot (« Martin DÉCÈS », « Martin Durandal », « Michel Simon ») ; « Nathalie » de « Nathalie Martin » part.
 * - Sinon, rien de sûr ne désigne le nom de famille — fiche tout en capitales (« MARTIN NATHALIE »), virgule, parenthèse
 *   ou chiffre, mention ou mot après le nom (« et son épouse », « (indivision) », « - lot 12 »), plus de deux mots pleins
 *   (« Martin Paul et Marie ») : TOUS les prénoms courants de la fiche bloquent (« bloquer si doute », reprise n° 3 du
 *   23/12/2026 : « Martin » partait en clair).
 */
function prenomsNomsDeFamille(nom: string, prenoms: readonly MotEcrit[], propres: readonly MotEcrit[], poids: (mot: string) => Poids): Set<string> {
  const tous = new Set(prenoms.map(({ mot }) => mot))
  if (tous.size === 0) return tous
  const corps = sansTeteDeFiche(nom)
  if (HORS_NOM.test(corps.join(' '))) return tous
  // Unités du nom : ce que des espaces séparent (« Jean-Pierre », « L'Hostis » et « P. » en sont une chacun). Des
  // initiales pointées (« J.-P. ») comptent pour leur première lettre : elles ne disent rien de l'ordre du nom.
  const unites = corps.map((unite) => (INITIALES.test(unite) ? [unite[0].toLowerCase()] : motsDe(unite)))
  // Une unité qui porte une mention en est une tout entière (« Nu-propriétaire », « Co-indivisaire »).
  const enMention = new Set(unites.filter((unite) => unite.some((mot) => MENTIONS_DE_FICHE.has(mot))).flat())
  const estPlein = (mot: string) => !enMention.has(mot) && (poids(mot) === 'prénom' || poids(mot) === 'propre')
  const ecrits = new Set(unites.flat().filter(estPlein))
  const pleins = [...prenoms, ...propres].filter(({ mot }) => ecrits.has(mot))
  const capitales = pleins.filter(({ affiche }) => enCapitales(affiche))
  const pleines = unites.filter((unite) => unite.some(estPlein))
  const accessoire = (unite: readonly string[]) => unite.length > 0 && unite.every((mot) => mot.length === 1 || PARTICULES_LUES.has(mot))
  if (unites.some((unite) => !unite.some(estPlein) && !accessoire(unite))) return tous
  if (pleines.length > 2) return tous
  if (pleins.some(({ mot, affiche }) => mot.length === 2 && enCapitales(affiche))) return tous
  // Reprise du contrôle adverse du 23/12/2026 (M-B) : deux mots pleins, un prénom courant et un mot qui n'est ni un
  // prénom ni un nom de famille sûr — mot de métier (« Martin Jardin »), sigle de trois ou quatre lettres en capitales
  // dans une fiche qui ne l'est pas toute (« Martin XKZ ») : les deux bloquent.
  const pasUnNomSur = ({ mot, affiche }: MotEcrit) => MOTS_DE_METIER.has(mot) || (mot.length <= 4 && enCapitales(affiche) && nom !== nom.toUpperCase())
  if (pleins.length === 2 && pleins.some(({ mot }) => poids(mot) === 'prénom') && pleins.some((plein) => poids(plein.mot) === 'propre' && pasUnNomSur(plein))) return tous
  // Reprise n° 2 du contrôle adverse (M2) : une règle à la place de la liste des mentions, qui restait close (« Martin
  // DÉCÈS », « Martin LIQUIDATION », « Martin Succ », « Martin EHPAD » laissaient partir « Martin ») : dans une fiche de
  // deux mots pleins, un prénom courant qui est aussi un nom de famille répandu bloque seul, quel que soit l'autre mot.
  const repandus = pleines.length === 2 ? prenoms.filter(({ mot }) => ecrits.has(mot) && PRENOMS_NOMS_DE_FAMILLE.has(mot)).map(({ mot }) => mot) : []
  const avecRepandus = (choisis: Iterable<string>) => new Set([...choisis, ...repandus])
  const derniere = unites.at(-1) ?? []
  // Nom de famille neutre en fin de fiche (« Anne Le », « Jean-Pierre Le ») : la règle des deux mots le garde.
  const neutreEnFin = pleines.length <= 2 && derniere.length === 1 && NOMS_DE_FAMILLE_NEUTRES.has(derniere[0])
  if (!neutreEnFin && !derniere.some(estPlein)) return tous
  // Reprise n° 5 du 23/12/2026 : les capitales ne sont un indice sûr qu'ici, une fois le doute écarté (« Paul Martin -
  // LOT 12 », « Paul MARTIN et Marie Thomas » : la majuscule d'une mention ou d'un mot voisin ne dit rien du nom).
  if (capitales.length > 0 && capitales.length < pleins.length) return avecRepandus(prenoms.filter(({ affiche }) => enCapitales(affiche)).map(({ mot }) => mot))
  if (pleines.length >= 2 && capitales.length === pleins.length) return tous
  if (neutreEnFin) return avecRepandus([])
  return avecRepandus(derniere.filter((mot) => tous.has(mot)))
}

/**
 * Prénoms courants (`PRENOMS_COURANTS`) qui sont aussi parmi les deux cents noms de famille les plus répandus en France
 * (rang dans la liste de la base « cabinet » du corpus de tests), repliés. Reprise n° 2 du contrôle adverse (M2) :
 * quinze, de « Martin » (1er) à « Mathieu » (48e). Reprise n° 3 (R5) : de « Denis » (53e) à « Guillaume » (99e), puis de
 * « Louis » (111e) à « Antoine » (188e). « Henri » : le nom de famille répandu s'écrit « Henry » (46e), qui n'est pas un
 * prénom de la liste et bloque seul comme tout mot propre ; « Henri » reste, porté aussi comme nom de famille. Ni
 * « Pierre », ni « Jean », ni « Clément », ni « Olivier » : ce sont aussi des mots ordinaires (« une pierre », « un
 * jean », « un hiver clément », « un olivier »).
 */
const PRENOMS_NOMS_DE_FAMILLE: ReadonlySet<string> = new Set(
  `martin bernard thomas robert richard laurent simon michel david vincent andre francois nicolas henri mathieu denis marie lucas gerard roger
  philippe guillaume louis charles adam herve julien daniel remy antoine`.split(/\s+/),
)

/** Mots d'un lot que le cabinet écrit dans une fiche (« LOT 12 », « Bât. A », « APPT 3 »), repliés. */
const MOTS_DE_LOT: ReadonlySet<string> = new Set('lot lots bat bt batiment appt apt appart appartement esc escalier etage'.split(' '))

/**
 * Mentions d'une fiche hors des mots d'un lot et des fonctions, repliées : mesures de protection, qualités d'une
 * succession, d'une indivision ou d'une famille, locaux (contrôle adverse du 23/12/2026 : la liste close laissait partir
 * « Martin » de « Martin CURATELLE », « Martin HERITIER », « Martin PARKING ») ; reprise du contrôle adverse (M-B) : plis
 * revenus, décès, ventes, impayés, situation et rang dans la famille, côté d'un local (« Martin NPAI », « Martin DCD »,
 * « Martin indivis », « Martin aîné », « Martin RUE ») ; mentions d'occupation écrites en L7 comme partant encore
 * (« Martin RESIDENT », « Martin EXPLOITANT », « Martin PRENEUR »).
 */
const AUTRES_MENTIONS = `usufruitier usufruitiere usufruit decede decedee defunt defunte veuf tutelle curatelle sauvegarde tuteur tutrice curateur
  curatrice protege protegee mineur mineure majeur majeure heritier heritiere legataire donataire ayant droit indivisaire coindivisaire beneficiaire
  colocataire conjoint conjointe enfant fille pere mere frere soeur parking cave garage box commerce local locaux boutique magasin cellier grenier comble
  terrasse studio duplex bureau entrepot remise emplacement place logement maison pavillon chambre niveau porte aile bloc entree cage rdc
  npai pnd dcd indivis hoirie feu vendu vendue ancien ancienne nouveau nouvelle impaye contentieux divorce divorcee separe separee associe associee
  aine ainee cadet cadette junior senior bis ter absent absente parti partie represente representee copro acheteur acheteuse membre villa procedure
  reserve gauche droite face fond cour rue resident residente exploitant exploitante preneur preneuse`.split(/\s+/)

/** Un mot et son pluriel (« usufruitiers », « bureaux ») : une fiche écrit aussi la mention d'un couple ou d'une indivision. */
const auPluriel = (mot: string): string[] => [mot, /[sxz]$/.test(mot) ? mot : `${mot}${/eau$/.test(mot) ? 'x' : 's'}`]

/**
 * Mentions et fonctions qu'une fiche de personne écrit à côté du nom (« Mme Martin BAT A », « M. Martin SYNDIC »,
 * « Martin USUFRUITIER »), repliées, au singulier et au pluriel : jamais le nom de famille (tour 6, décision du
 * 23/12/2026). Elles restent des mots de la fiche : un mot propre bloque seul (l'exception du mot d'un lot de la reprise
 * n° 5 est retirée : elle laissait partir « Lot » porté comme nom, « Jean Paul Lot 3 »). Seule une mention de cette liste
 * protège : un autre mot écrit après le prénom courant est lu comme le nom de famille (limite L7).
 */
const MENTIONS_DE_FICHE: ReadonlySet<string> = new Set([...MOTS_DE_LOT, ...MOTS_DE_FONCTION.flatMap(motsDe), ...AUTRES_MENTIONS].flatMap(auPluriel))

/**
 * Mentions d'une fiche, repliées, au singulier et au pluriel : mots d'un lot, fonctions et qualités, liens de famille,
 * locaux, états d'un dossier (reprise n° 3 du contrôle adverse, R4). Écrites à la place d'une mention dans une fiche de
 * personne (`mentionsHorsDuNom`), elles ne comptent pas parmi les mots d'un nom tranché « C'est un nom »
 * (`motsDesSuites`) : depuis M1 a, « Mot ordinaire » sur « lot » de « MARTIN, Paul a appelé pour le lot 12 » (fiche
 * « Paul Martin - LOT 12 ») faisait refuser l'envoi, et seul « C'est un nom » le laissait partir, la mention récrite
 * (« le Copropriétaire 1 12 »). Reprise n° 4 du contrôle adverse : beaucoup sont aussi des noms de famille (« Lot »,
 * « Mineur », « Majeur », « Fond », « Junior », « Bailleur », « Gauche »…) ; la liste seule ne décide donc rien. Les
 * mentions qui sont des noms de famille répandus (« Grenier », « Bureau », « Maison », « Place », « Cadet », « Juge »,
 * « Maire », « Gardien », « Frère », « Héritier », « Villa »…) n'y sont pas : elles comptent toujours (M1 a).
 */
const MENTIONS_SANS_NOM: ReadonlySet<string> = new Set(
  [
    ...MOTS_DE_LOT,
    ...`syndic locataire colocataire usufruitier usufruitiere usufruit nu nue proprietaire coproprietaire gerant gerante president presidente directeur
    directrice secretaire tresorier tresoriere notaire administrateur administratrice mandataire commissaire batonnier procureur concierge liquidateur
    liquidatrice gestionnaire comptable responsable rapporteur rapporteure rapporteuse magistrat magistrate mediateur mediatrice conciliateur conciliatrice
    architecte assureur debiteur debitrice creancier creanciere acquereur vendeur vendeuse bailleur bailleresse occupant occupante representant
    representante delegue deleguee adjoint adjointe assistant assistante employe employee expert experte vice fille fils epouse epoux veuve veuf pere mere
    soeur enfant conjoint conjointe heritiere legataire donataire ayant droit indivisaire coindivisaire beneficiaire decede decedee defunt defunte feu
    tutelle curatelle sauvegarde tuteur tutrice curateur curatrice protege protegee mineur mineure majeur majeure parking garage box commerce local
    locaux boutique magasin comble studio duplex entrepot remise emplacement logement niveau aile entree rdc npai pnd dcd indivis hoirie vendu vendue
    ancien ancienne nouvelle impaye contentieux divorce divorcee separe separee associe associee aine ainee cadette junior senior bis ter absent absente
    parti partie represente representee copro acheteur acheteuse membre procedure reserve gauche droite face fond resident residente exploitant
    exploitante preneur preneuse`.split(/\s+/),
  ].flatMap(auPluriel),
)

/** Mentions et conjonctions d'une fiche (« et son épouse », « née », « & Fils ») : jamais un mot d'un nom de famille. */
const MENTIONS_LUES: ReadonlySet<string> = new Set('et ou epouse epoux ep nee cts heritiers famille cie fils freres associes'.split(' '))

/** Mots qui ouvrent une mention après le nom : « par son fils », « sous tutelle », « chez sa fille », « (il est parti) ». */
const OUVREURS_DE_MENTION: ReadonlySet<string> = new Set(
  'par pour sous sur dans en avec sans contre chez dit dite ne il elle ils elles est sont tout tous toute toutes plus moins pas mais aux rez'.split(' '),
)
/** Ce qui sépare deux personnes, ou une personne et sa mention : virgule, barre, parenthèse, chiffre, tiret isolé. */
const SEPARATEURS_DE_FICHE = /[^\p{L}\p{M}\s.'’\-\u2010\u2011]+|\s[-\u2010\u2011]|[-\u2010\u2011]\s/u
/** « de la 2e tranche » : une mention, que le chiffre couperait après « de la ». */
const DE_LA_CHIFFREE = /(?<!\p{L})de la\s+(?=\p{N})/giu
/** Trait devant une majuscule (« Le Dû-Kerbrat », « Le Dû-Saint-Martin ») ; « SOUS-SOL » et « -de-la-Ruelle » restent entiers. */
const TRAIT_DE_NOM_DOUBLE = /(?<![-\u2010\u2011]\p{Ll}[\p{L}\p{M}]*|(?<!\p{L})[Ss](?:ous|OUS))[-\u2010\u2011]+(?=\p{Lu})/gu

/** Rangs des mots qui ne sont pas du nom dans un morceau de fiche : civilité, « et », « gérant », « de la société », « par »… */
function lireMentions(mots: readonly MotEcrit[], poids: (mot: string) => Poids): (rang: number) => boolean {
  const lu = (rang: number) => mots[rang]?.mot ?? ''
  const listee = (rang: number) => [TITRES_LUS, MENTIONS_LUES, MENTIONS_DE_FICHE].some((liste) => liste.has(lu(rang)))
  /** Mot qui n'est ni d'un nom fait de petits mots, ni un prénom : « de la société », « de La Tour », pas « De La » seul. */
  const horsDuNom = (rang: number) => rang < mots.length && (listee(rang) || OUVREURS_DE_MENTION.has(lu(rang)) || !['neutre', 'prénom'].includes(poids(lu(rang))))
  /** « de la société », « de son fils » : « de » et son article, derrière une mention ou devant un tel mot. */
  const deMention = (rang: number) =>
    lu(rang) === 'de' && (ARTICLES.has(lu(rang + 1)) || POSSESSIFS.has(lu(rang + 1))) && (MENTIONS_DE_FICHE.has(lu(rang - 1)) || horsDuNom(rang + 2))
  /** « Van Est », « Le Sur » : derrière une seule particule, le mot peut finir le nom ; pas « Le Van sous tutelle ». */
  const finitUnNom = (rang: number) =>
    PARTICULES_LUES.has(lu(rang - 1)) &&
    (lu(rang - 2) === 'de' || !PARTICULES_LUES.has(lu(rang - 2))) &&
    (rang + 1 === mots.length || listee(rang + 1) || OUVREURS_DE_MENTION.has(lu(rang + 1)) || poids(lu(rang + 1)) === 'prénom')
  return (rang) => listee(rang) || deMention(rang) || (OUVREURS_DE_MENTION.has(lu(rang)) && !finitUnNom(rang))
}

/**
 * Noms de famille d'une fiche de personne faits de mots neutres seulement, lus entre deux séparateurs : chaque suite de
 * mots neutres qui finit le morceau, ou que suit une mention ou une civilité (« Paul Le Dû », « Awen Le Dû, son fils »,
 * « M. Le Dû et Mme Le Bien »), ou que suit un prénom, en tête du morceau ou après une mention (« LE DU Paul »,
 * « Succession de LE DU Paul »). Pas les mots des mentions reconnues : rien d'« Indivision de la famille Kerbrat » ni de
 * « gérant de la société » (relecture du 26/12/2026 : « DE LA TOITURE » était récrit). Ni les particules d'un mot propre
 * (« De La Fontaine Jean »). Une suite d'un seul mot ne compte pas (l'appelant).
 */
function nomsDeFamilleFaitsDeNeutres(nom: string, poids: (mot: string) => Poids): MotEcrit[][] {
  const noms: MotEcrit[][] = []
  const ecrit = nom.normalize('NFKC').replace(DE_LA_CHIFFREE, ', ')
  for (const morceau of new Set([ecrit, ecrit.replace(TRAIT_DE_NOM_DOUBLE, ', ')].flatMap((lecture) => lecture.split(SEPARATEURS_DE_FICHE)))) {
    const mots = motsDuNom(morceau).filter(({ mot }) => mot.length >= 2 || TITRES_LUS.has(mot))
    const mention = lireMentions(mots, poids)
    let debut = 0
    for (let fin = 0; fin <= mots.length; fin++) {
      const duNom = fin < mots.length && !mention(fin) ? poids(mots[fin].mot) : undefined
      if (duNom === 'neutre') continue
      if (!duNom || (duNom === 'prénom' && (debut === 0 || mention(debut - 1)))) noms.push(mots.slice(debut, fin))
      debut = fin + 1
    }
  }
  return noms
}

/**
 * Forme juridique de deux lettres (« sa », « ei ») : lue seulement en capitales, ou en tête ou en fin de nom (« et sa
 * fille » n'est pas une SA). Dans une fiche tout en capitales, les capitales ne disent rien : en tête ou en fin de nom
 * seulement (« KERVALIEC YANN ET SA FILLE », reprise n° 4 du 23/12/2026).
 */
const formeJuridiqueDans =
  (nom: string) =>
  ({ mot, affiche }: MotEcrit, rang: number, mots: readonly MotEcrit[]): boolean =>
    FORMES_JURIDIQUES.has(mot) && (mot.length > 2 || (enCapitales(affiche) && nom !== nom.toUpperCase()) || rang === 0 || rang === mots.length - 1)

/**
 * Mot neutre qui peut être le nom de famille d'une personne (« Jean-Pierre Le », « LE Jean-Pierre ») : le dernier mot
 * du nom, ou le premier s'il n'est pas la particule d'un mot propre (« De Kerlan Pierre »). Jamais une particule au
 * milieu du nom (« Pierre de Kerlan » : « une pierre de taille » reste du texte ordinaire).
 */
function nomsDeFamilleNeutres(ecrits: readonly MotEcrit[], poids: (mot: string) => Poids): MotEcrit[] {
  const mots = ecrits.filter(({ mot }) => mot.length >= 2 && !TITRES_LUS.has(mot))
  const neutre = (ecrit: MotEcrit | undefined): ecrit is MotEcrit => ecrit !== undefined && poids(ecrit.mot) === 'neutre'
  const candidats: MotEcrit[] = []
  const [premier, second] = mots
  const dernier = mots.at(-1)
  if (mots.length >= 2 && neutre(dernier)) candidats.push(dernier)
  if (mots.length >= 2 && neutre(premier) && second && poids(second.mot) !== 'propre') candidats.push(premier)
  return candidats
}

/**
 * Reprise n° 4 du contrôle adverse : mentions de `MENTIONS_SANS_NOM` qui ne tiennent pas la place du nom de famille
 * dans la fiche d'une personne. Décision du 25/12/2026, « dans le doute, refuser » : une mention n'est écartée que dans
 * le cas simple et sûr, à chacune de ses occurrences ; il faut les deux :
 * - devant elle, deux mots pleins et pas un de plus, sans trait d'union entre eux (un prénom simple, un nom de famille) ;
 *   l'un peut être le nom de famille : un mot propre, ou un prénom qui est aussi un nom de famille répandu
 *   (`PRENOMS_NOMS_DE_FAMILLE`) ;
 * - la fiche l'écrit comme une mention, et pas comme un nom (`ecriteCommeMention`) : aucune liste de prénoms n'est
 *   complète, « Gwendal Yann Lot » (deux prénoms) se lit sinon comme « Erwan Legoff Lot ».
 * « LOT » de « Paul Martin - LOT 12 », « usufruitier » de « Erwan Legoff usufruitier », « FILLE » de « LANVAUX GWENDAL
 * ET SA FILLE » ; pas « Majeur » de « Jean-Louis Majeur », ni « Mineur » de « Jean-Martin Mineur », ni « Lot » de
 * « Gwendal Yann Lot ». Dans tous les autres cas, elle compte comme un mot du nom : écrite aussi dans le texte, « Mot
 * ordinaire » fait refuser l'envoi (« Jean-Louis Martin - LOT 12 », « Paul Legoff LOT 12 »), sauf tout en minuscules
 * (relecture du 25/12/2026). Jamais pour une source
 * « nom complet seulement » (payeur d'un relevé : « MME LOT ANNE SOPHIE ») ni pour une société : l'appelant ne la
 * demande pas.
 */
function mentionsHorsDuNom(nom: string, poids: (mot: string) => Poids): Set<string> {
  const ecrit = nom.normalize('NFKC')
  const mots = motsDeFiche(ecrit)
  const horsNom = new Set<string>()
  const dansLeNom = new Set<string>()
  const avant: MotDeFiche[] = []
  for (const [rang, lu] of mots.entries()) {
    if (poids(lu.mot) !== 'propre' && poids(lu.mot) !== 'prénom') continue
    if (!MENTIONS_SANS_NOM.has(lu.mot)) {
      avant.push(lu)
      continue
    }
    const propre = avant.some(({ mot }) => poids(mot) === 'propre')
    const prenomEtNom = avant.length === 2 && avant[0].mot !== avant[1].mot && !/[-\u2010\u2011]/u.test(ecrit.slice(avant[0].fin, avant[1].debut))
    if (prenomEtNom && (propre || avant.some(({ mot }) => PRENOMS_NOMS_DE_FAMILLE.has(mot))) && ecriteCommeMention(ecrit, lu, mots[rang - 1]?.mot, avant, propre)) horsNom.add(lu.mot)
    else dansLeNom.add(lu.mot)
  }
  for (const mot of dansLeNom) horsNom.delete(mot)
  return horsNom
}

/** Mot replié d'une fiche, et sa place dans la fiche. */
interface MotDeFiche {
  mot: string
  debut: number
  fin: number
}

/** Mots d'une fiche (forme NFKC), à leur place. */
const motsDeFiche = (ecrit: string): MotDeFiche[] =>
  [...ecrit.matchAll(/\p{L}+/gu)].flatMap(({ 0: affiche, index: debut }) => motsDe(affiche).slice(0, 1).map((mot) => ({ mot, debut, fin: debut + affiche.length })))

/** Mot d'une fiche, ce qui le suit, et ce qu'il y fait. `lie` : du même nom que le mot suivant. */
interface MotJuge {
  mot: string
  affiche: string
  apres: string
  lie: boolean
  role: 'propre' | 'prénom' | 'neutre' | 'conjonction' | 'titre' | 'mention' | 'autre'
}

/** Ce qui sépare deux mots d'un même nom : une espace, un trait d'union, une apostrophe, le point d'une initiale. */
const MOTS_LIES = /^(?:\.?\s+|\.?[-\u2010\u2011'’]|\.)$/u
const TRAIT = /^[-\u2010\u2011]$/u
const accentue = (ecrit: string): boolean => /\p{M}/u.test(ecrit.normalize('NFD'))
/** Mot écrit tout en minuscules. */
const enCorps = (ecrit: string): boolean => ecrit === ecrit.toLowerCase()
const POSSESSIFS: ReadonlySet<string> = new Set(['son', 'sa', 'ses', 'leur', 'leurs'])
const motPlein = (lu: MotJuge | undefined): boolean => lu?.role === 'propre' || lu?.role === 'prénom'
/** Mots pleins d'une fiche ; un prénom composé (« Jean-Pierre ») compte pour un. */
const nombreDePleins = (lus: readonly MotJuge[]): number => lus.filter((lu, i) => motPlein(lu) && !(motPlein(lus[i - 1]) && TRAIT.test(lus[i - 1].apres))).length

/** Rôle de chaque mot d'une fiche, sans sa civilité de tête (`neutresDeFamille`). */
function motsJuges(ecrit: string, poids: (mot: string) => Poids): MotJuge[] {
  const lus: MotJuge[] = []
  const mots = motsDeFiche(ecrit)
  const roleDe = (mot: string, affiche: string, lie: boolean): MotJuge['role'] => {
    const precedent = lus.at(-1)
    // « Fils » est une mention après « et », « & », « son » ; « ou » écrit entre deux mots, la conjonction : sinon, des noms de famille.
    if (mot === 'fils') return precedent && (precedent.role === 'conjonction' || /[&+]/.test(precedent.apres) || POSSESSIFS.has(precedent.mot)) ? 'mention' : 'neutre'
    if (mot === 'et' || mot === 'ou') return mot === 'et' || (precedent && lie && /^(?:ou|OU)$/.test(affiche)) ? 'conjonction' : 'neutre'
    if (TITRES_LUS.has(mot) && !(FORMES_JURIDIQUES.has(mot) && mot.length === 2)) return 'titre'
    // « chez », « dit » : ils suivent un nom entier (« Minh Le chez sa fille »).
    if (MENTIONS_SANS_NOM.has(mot) || MENTIONS_LUES.has(mot) || ['chez', 'dit', 'dite'].includes(mot)) return 'mention'
    const pese = poids(mot)
    return pese === 'métier' ? 'autre' : pese
  }
  for (const [i, { mot, debut, fin }] of mots.entries()) {
    const affiche = ecrit.slice(debut, fin)
    const apres = ecrit.slice(fin, mots.at(i + 1)?.debut)
    const lie = i + 1 < mots.length && MOTS_LIES.test(apres)
    lus.push({ mot, affiche, apres, lie, role: roleDe(mot, affiche, lie) })
  }
  return lus
}

/** Suite de mots neutres liés d'une fiche : vrai, nom de famille ; faux, douteux ; undefined, particule ou mot d'une mention (`neutresDeFamille`). */
function suiteDeFamille(lus: readonly MotJuge[], debut: number, fin: number, civilite: boolean): boolean | undefined {
  const suite = lus.slice(debut, fin + 1)
  if (suite.some(({ affiche }) => accentue(affiche))) return true
  const precedent = debut > 0 ? lus[debut - 1] : undefined
  const suivant = lus[fin].lie ? lus[fin + 1] : undefined
  const pleinsAvant = nombreDePleins(lus.slice(0, debut))
  const nomComplet = pleinsAvant > 1 || (pleinsAvant === 1 && civilite)
  const apresEt = precedent !== undefined && (precedent.role === 'conjonction' || /[&+]/.test(precedent.apres))
  if (nomComplet && ((precedent && !precedent.lie && !apresEt && suivant) || /^\s*\d/.test(lus[fin].apres))) return undefined
  if (suivant?.role === 'mention' || suivant?.role === 'titre') return apresEt ? undefined : pleinsAvant === 1 && suite.some(({ affiche }) => enCorps(affiche.slice(1)))
  if (!motPlein(suivant)) return true
  if (!suite.every(({ mot }) => PARTICULES_LUES.has(mot))) return pleinsAvant === 0
  // « Le » de « Yann Le Goff », pas de « Minh Le-Kerbrat ».
  return precedent?.lie && motPlein(precedent) && !TRAIT.test(lus[fin].apres) ? undefined : false
}

/**
 * Décision du 25/12/2026 : mots neutres d'une fiche qui peuvent tenir la place du nom de famille, quelle que soit leur
 * place (« LÊ Minh », « Paul Lê et sa fille », « Marie Le Dû », « Paul Son - LOT 12 », « Paul Sas »), et ces mots
 * écrits d'un seul (« LEDU »). Chacun est lu dans un envoi dont la fiche est désignée (`neutresDesFiches`). Vrai, sûr ;
 * faux, douteux : il peut aussi être une particule (« LE GOFF YANN », comme « LE THI ANNE »), l'article d'un nom de
 * plusieurs mots (« Le Dû »), un titre ou une forme juridique (« KONE SA »), ou un mot d'une raison sociale
 * (`prestataire` sans civilité : « Un Toit Pour Tous »). Absent : une particule après un prénom (« Yann Le Goff »), et les
 * mots d'une mention libre détachée d'un nom complet (R5 : « MARTIN PAUL - EN VENTE », « M. MARTIN (EN VENTE) »,
 * « MARTIN PAUL AU 3E ») ou écrite après « et » (« ET SA FILLE »). Un mot écrit en minuscules dans une fiche qui porte
 * des majuscules n'est pas un nom. D'une société : ses titres, et « Sa », « EI » ou « Fils » si rien d'autre ne la dit
 * société (« Paul Sa »).
 */
function neutresDeFamille(nom: string, poids: (mot: string) => Poids, societeLue: boolean, prestataire: boolean): Map<string, boolean> {
  const trouves = new Map(titresDeFamille(nom, poids).map((mot) => [mot, false]))
  const unites = sansTeteDeFiche(nom.normalize('NFKC'))
  const ecrit = unites.join(' ')
  const lus = motsJuges(ecrit, poids)
  // « LE Paul CHEZ SA FILLE » n'est pas une SA.
  const societe = societeLue && !lus.some(({ mot, lie }, i) => mot === 'sa' && i > 0 && lie && lus[i + 1].role === 'mention')
  // Un mot de métier (« Kerbrat Plomberie ») dit la société, pas celui d'une mention (« par son avocat »).
  const deMetier = (mot: string, i: number) => poidsDe(mot) === 'métier' && !(i > 0 && POSSESSIFS.has(lus[i - 1].mot))
  const duneSociete = ({ mot }: MotJuge, i: number) => (FORMES_JURIDIQUES.has(mot) && mot.length > 2) || deMetier(mot, i) || (MARQUES_DE_SOCIETE.has(mot) && mot !== 'fils')
  if (societe && lus.some((juge, i) => duneSociete(juge, i))) return trouves
  // « M. OU Minh » : la tête de fiche a pris « OU » pour celui de « M. ou Mme ».
  const tete = motsDe(nom.normalize('NFKC').split(unites[0])[0])
  if (tete.at(-1) === 'ou') trouves.set('ou', false)
  const raisonSociale = prestataire && tete.length === 0
  const candidat = ({ mot, affiche }: MotJuge) => mot.length >= 2 && (enCorps(ecrit) || !enCorps(affiche)) && (!societe || FORMES_JURIDIQUES.has(mot) || mot === 'fils')
  for (let debut = 0; debut < lus.length; debut++) {
    if (lus[debut].role !== 'neutre') continue
    let fin = debut
    while (lus[fin].lie && lus[fin + 1].role === 'neutre') fin++
    const suite = lus.slice(debut, fin + 1)
    const sur = suiteDeFamille(lus, debut, fin, tete.length > 0)
    const accent = suite.some(({ affiche }) => accentue(affiche))
    for (const [i, lu] of suite.entries()) {
      if (sur === undefined || !candidat(lu)) continue
      const certain = sur && (accent || !raisonSociale) && !(i + 1 < suite.length && ARTICLES.has(lu.mot)) && !(FORMES_JURIDIQUES.has(lu.mot) && enCapitales(lu.affiche) && !accentue(lu.affiche))
      // Le mot, et avec ceux qui le précèdent, écrits d'un seul mot (« Dû », « LEDU » pour « Le Dû »).
      for (let de = i; de >= 0; de--) {
        const forme = suite.slice(de, i + 1).map(({ mot }) => mot).join('')
        trouves.set(forme, trouves.get(forme) === true || certain)
      }
    }
    debut = fin
  }
  // « Lê » avec son accent n'est jamais l'article, même quand la fiche l'écrit « LE » devant un mot propre (« LE THI ANNE »).
  if (lus.some(({ mot }) => mot === 'le')) trouves.set('lê', true)
  return trouves
}

/** Titres, formes juridiques et mentions du poids « neutre », repliés, sauf les sigles et les abréviations (« SCI », « Mme », « Cts »). */
const TITRES_OU_NOMS: ReadonlySet<string> = new Set(
  'me monsieur madame mademoiselle maitre docteur veuve indivision succession consorts societe sas sel epouse epoux ne nee heritiers famille cie freres associes'.split(' '),
)
/** Mots qui ne sont lus comme un nom qu'avec une majuscule : « la société », « où » et « né » portent un accent sans être un nom. */
const MAJUSCULE_EXIGEE: ReadonlySet<string> = new Set([...TITRES_OU_NOMS, 'ou'])

/**
 * Titres, formes juridiques et mentions d'une fiche qui peuvent aussi être son nom de famille (« Paul Sas », « MAÎTRE
 * Paul », « Paul Frères et son épouse », « Paul Monsieur ») : rien ne les distingue de « SAS Kerbrat », ils ne comptent
 * que si la fiche est tranchée « C'est un nom », et ne sont lus qu'avec une majuscule (« la société » part). Pas « M. »,
 * « Monsieur » ou « Madame » en tête. De même « OU » dans une fiche tout en capitales (« MINH OU SOUS TUTELLE ») : la
 * conjonction, ou le nom de famille « Ou ».
 */
function titresDeFamille(nom: string, poids: (mot: string) => Poids): string[] {
  const ecrit = nom.normalize('NFKC')
  const mots = motsDeFiche(ecrit)
  const sansTete = new Set(sansTeteDeFiche(nom).flatMap(motsDe))
  const retenus = mots.filter(({ mot, debut, fin }, i) => {
    if (mot === 'ou') return ecrit === ecrit.toUpperCase() && i > 0 && ['propre', 'prénom'].includes(poids(mots[i - 1].mot))
    if (['monsieur', 'madame', 'mademoiselle'].includes(mot)) return sansTete.has(mot)
    return TITRES_OU_NOMS.has(mot) && (mot !== 'ne' || accentue(ecrit.slice(debut, fin)))
  })
  return [...new Set(retenus.map(({ mot }) => mot))]
}

/**
 * Vrai si la fiche écrit ce mot comme une mention, et pas comme un nom de famille.
 * - Mot d'un lot : suivi de son numéro ou de sa lettre (« BAT A », « lot 12 ») ; « LOT », qui est aussi un nom de
 *   famille, écrit en capitales, seulement s'il est détaché du nom par un signe (« Paul Martin - LOT 12 »).
 * - Autre mention : après « son », « sa » ou « ses » (« ET SA FILLE ») ; ou en minuscules après deux mots qui portent une
 *   majuscule, dont un mot propre (« Erwan Legoff usufruitier », « Yann Kerbrat, gérant » ; pas « Jean Louis majeur »), ou
 *   entre parenthèses (« Paul Martin (locataire) »).
 */
function ecriteCommeMention(nom: string, { mot, debut, fin }: MotDeFiche, precedent: string | undefined, avant: readonly MotDeFiche[], propre: boolean): boolean {
  const minuscule = /^\p{Ll}/u.test(nom.slice(debut)) && avant.every((plein) => /^\p{Lu}/u.test(nom.slice(plein.debut)))
  if (!MOTS_DE_LOT.has(mot)) return ['son', 'sa', 'ses'].includes(precedent ?? '') || (minuscule && (propre || /\(\s*$/.test(nom.slice(0, debut))))
  const numerote = /^\.?\s*(?:n[°o]\s*)?(?:\d+\p{L}?|\p{L})(?![\p{L}\p{N}])/iu.test(nom.slice(fin))
  return numerote && (minuscule || !/^lots?$/.test(mot) || /(?:\s[-–—:/]|[,;(])\s*$/u.test(nom.slice(0, debut)))
}

function construire(repertoire: RepertoireNoms): Index {
  const { source, imposes } = repertoire
  // Fiches (copropriétaires, prestataires, identités) et noms de l'écran d'abord ; puis les sources « nom complet
  // seulement » (payeur d'un relevé, libellé de compte, contact sans civilité), dont un mot ne bloque jamais seul.
  const fiches = [...source.coproprietaires, ...source.prestataires, ...source.personnes, ...imposes.map(({ nom }) => nom)]
  const noms = [...fiches, ...source.complets.map(({ nom }) => nom)]
  const prestataires = new Set([...source.prestataires, ...imposes.filter(({ role }) => role === 'Prestataire').map(({ nom }) => nom)])
  const personnes = new Set([...source.coproprietaires, ...source.personnes, ...imposes.filter(({ role }) => role !== 'Prestataire').map(({ nom }) => nom)])
  const index: Index = { mots: new Map(), suites: new Map(), suitesNeutres: new Map(), composes: new Map(), motsDuNom: [], neutres: [], nomsEnregistres: [], ecritsDuNom: [], mentionsHorsNom: [], metiersDuNom: [], entiers: new Map(), proteges: new Map() }
  for (const [rang, nom] of noms.entries()) {
    const ecrits = motsDuNom(nom)
    const mots = ecrits.filter(({ mot }, i) => ecrits.findIndex((autre) => autre.mot === mot) === i)
    const fiche = rang < fiches.length
    const societeSelon = (metier: (mot: string) => boolean) => mots.some(formeJuridiqueDans(nom)) || (prestataires.has(nom) && mots.some(({ mot }) => metier(mot) || MARQUES_DE_SOCIETE.has(mot)))
    const societe = societeSelon((mot) => MOTS_DE_METIER.has(mot))
    const personne = fiche && !societe
    // Pour une personne, un mot de métier est un nom de famille comme un autre (« Charpentier », « Jardin », « France »).
    const poids = (mot: string): Poids => (personne && poidsDe(mot) === 'métier' ? 'propre' : poidsDe(mot))
    const propres = mots.filter(({ mot }) => poids(mot) === 'propre')
    const prenoms = mots.filter(({ mot }) => poids(mot) === 'prénom')
    const pleins = [...propres, ...prenoms]
    const numero = index.motsDuNom.push(mots.map(({ mot }) => ({ mot, plein: pleins.some((plein) => plein.mot === mot) }))) - 1
    index.nomsEnregistres[numero] = nom.trim()
    const ecritsDuNom = [...new Set((nom.normalize('NFKC').match(/\p{L}+/gu) ?? []).flatMap((ecrit) => motsDe(ecrit).slice(0, 1)))]
    index.ecritsDuNom[numero] = ecritsDuNom
    // Sans mot neutre (« Prénom Nom », la plupart des fiches), rien à chercher. « Est » et « Plus » seuls ne font pas une société (R6).
    const porteUnNeutre = ecritsDuNom.some((mot) => poids(mot) === 'neutre')
    index.neutres[numero] = porteUnNeutre ? neutresDeFamille(nom, poids, societeSelon((mot) => poidsDe(mot) === 'métier'), prestataires.has(nom) && !personnes.has(nom)) : new Map()
    index.mentionsHorsNom[numero] = personne ? mentionsHorsDuNom(nom, poids) : new Set()
    index.metiersDuNom[numero] = societe ? [] : mots.filter(({ mot }) => poids(mot) === 'métier').map(({ mot }) => mot)
    const entier = lectures(nom)[0].mots
    if (entier.length >= 2 && pleins.length > 0) index.entiers.set(entier[0], [...(index.entiers.get(entier[0]) ?? []), { mots: entier, affiche: nom.trim() }])
    // Mots qui bloquent seuls pour ce nom (cf. en-tête).
    let seuls: Set<string>
    if (personne) {
      seuls = new Set([...propres.map(({ mot }) => mot), ...prenomsNomsDeFamille(nom, prenoms, propres, poids)])
    } else if (fiche) {
      const designes = propres.length > 0 ? propres : prenoms.slice(-1)
      seuls = new Set(designes.length === 1 ? [designes[0].mot] : [])
    } else {
      // Source « nom complet seulement » : son seul mot non neutre, s'il suit une forme juridique ou une mention de tête
      // (« Succession Tréguidel », « SCI Les Tilleuls ») ; un libellé nu (« TOTAL », « Accueil ») ne bloque pas seul.
      seuls = new Set(pleins.length === 1 && mots.some(({ mot }) => TITRES_LUS.has(mot)) ? [pleins[0].mot] : [])
    }
    for (const { mot, affiche } of mots) {
      const connu = index.mots.get(mot) ?? { affiche, noms: new Set<number>(), seul: false, propre: false, prenom: false }
      connu.noms.add(numero)
      connu.seul ||= seuls.has(mot)
      connu.propre ||= poids(mot) === 'propre'
      connu.prenom ||= poids(mot) === 'prénom'
      index.mots.set(mot, connu)
    }
    // « Le Goff », « Da Silva », « Van den Berg » : le mot propre d'une fiche, avec la ou les particules qui le précèdent.
    const ecrit = nom.normalize('NFKC')
    const places = motsDeFiche(ecrit)
    for (const [fin, { mot }] of places.entries()) {
      if (poids(mot) !== 'propre' || !(fiche || seuls.has(mot))) continue
      for (let debut = fin - 1; debut >= 0 && PARTICULES_LUES.has(places[debut].mot) && MOTS_LIES.test(ecrit.slice(places[debut].fin, places[debut + 1].debut)); debut--) {
        const forme = places.slice(debut, fin + 1).map((place) => place.mot).join('')
        const compose = index.composes.get(forme) ?? { affiche: ecrit.slice(places[debut].debut, places[fin].fin), noms: new Set<number>(), seul: false }
        compose.noms.add(numero)
        compose.seul ||= seuls.has(mot)
        index.composes.set(forme, compose)
      }
    }
    // Suites : deux mots pleins du nom ; si le nom n'en a qu'un, ce mot et chacun de ses autres mots (« Anne Le »).
    // S'il en a plusieurs : pour une personne, chacun avec le mot neutre qui peut être son nom de famille (« Pierre Le »
    // de « Jean-Pierre Le ») ; pour une société ou un libellé, chacun avec ses mots de métier (« Hall Propreté »).
    // « et » n'est pas du nom (« M. et Mme Durand », « Kerbrat & Fils ») : « Prévenir Durand et le conseil » n'en cite pas
    // deux mots. Ni « ou » entre deux civilités (« M. ou Mme Durand ») ; « Ou » de « M. Ou Pascal », ou écrit deux fois, si.
    const tous = motsDe(nom)
    const conjonction = tous.some((mot, i) => mot === 'ou' && TITRES_LUS.has(tous[i - 1]) && TITRES_LUS.has(tous[i + 1])) && tous.filter((mot) => mot === 'ou').length === 1
    const duNom = ({ mot }: MotEcrit) => mot !== 'et' && !(mot === 'ou' && conjonction)
    let voisins: MotEcrit[]
    if (pleins.length === 1) voisins = mots.filter((ecrit) => ecrit.mot.length >= 2 && duNom(ecrit))
    else if (personne) voisins = [...pleins, ...nomsDeFamilleNeutres(ecrits.filter(duNom), poids)]
    else voisins = [...pleins, ...mots.filter(({ mot }) => poids(mot) === 'métier')]
    for (const a of pleins) {
      for (const b of voisins) {
        if (a.mot === b.mot) continue
        index.suites.set(`${a.mot} ${b.mot}`, `${a.affiche} ${b.affiche}`)
        index.suites.set(`${b.mot} ${a.mot}`, `${b.affiche} ${a.affiche}`)
      }
    }
    if (!personne) continue
    for (const neutres of nomsDeFamilleFaitsDeNeutres(nom, poids)) {
      for (let i = 1; i < neutres.length; i++) index.suitesNeutres.set(`${neutres[i - 1].mot} ${neutres[i].mot}`, `${neutres[i - 1].affiche} ${neutres[i].affiche}`)
    }
  }
  for (const protege of source.proteges) {
    const suite = lectures(protege)[0].mots
    ajouterProtege(index.proteges, suite, true)
    // Sans sa tête (« Résidence ») ni son article : « le budget des Jardins d'Ondine », « aux Tilleuls ».
    let reste = suite
    while (reste.length > 1 && (TETES_DE_COPROPRIETE.has(reste[0]) || ARTICLES.has(reste[0]))) {
      reste = reste.slice(1)
      ajouterProtege(index.proteges, reste, false)
    }
    for (const compose of protege.match(/\p{L}+(?:[-\u2010\u2011]\p{L}+)+/gu) ?? []) ajouterProtege(index.proteges, motsDe(compose), false)
  }
  return index
}

/** Articles en tête du nom d'une copropriété : elle se cite sans eux (« des Tilleuls », « du Méridien »). */
const ARTICLES: ReadonlySet<string> = new Set(['le', 'la', 'les', 'l'])

/** Civilités, formes juridiques et mentions de tête telles que le contrôle les lit (repliées, sans point). */
const TITRES_LUS: ReadonlySet<string> = new Set([
  ...'m mm mr monsieur mme mmes madame mlle melle mle mademoiselle me maitre dr docteur vve veuve indivision succession consorts societe ste'.split(' '),
  ...FORMES_JURIDIQUES,
])

/**
 * Index par noms du répertoire (`source`, neuve dès qu'un appel ajoute un nom) : gardé d'une préparation à l'autre d'un
 * même envoi, quelles que soient les graphies tranchées ; oublié avec elle. Jamais sérialisé.
 */
const INDEX = new WeakMap<RepertoireNoms['source'], Index>()

function indexDe(repertoire: RepertoireNoms): Index {
  const connu = INDEX.get(repertoire.source)
  if (connu) return connu
  const neuf = construire(repertoire)
  INDEX.set(repertoire.source, neuf)
  return neuf
}

/** Abri de chaque mot : 0, aucun ; 1, dans une forme dérivée d'un nom protégé ; 2, dans un nom protégé tel qu'il est enregistré. */
function abrites(mots: readonly string[], { proteges }: Index): number[] {
  const abri = mots.map(() => 0)
  for (let i = 0; i < mots.length; i++) {
    const suite = proteges.get(mots[i])?.find((candidate) => candidate.mots.every((mot, j) => mots[i + j] === mot))
    if (!suite) continue
    abri.fill(suite.enregistre ? 2 : 1, i, i + suite.mots.length)
    i += suite.mots.length - 1
  }
  return abri
}

/**
 * Vrai si `mot` est fait, bout à bout, de mots de ce nom (initiales comprises), dont un au moins est plein.
 * Programmation dynamique : coût linéaire, même sur « aaaa…a ».
 */
function faitDeMots(mot: string, motsNom: ReadonlyArray<{ mot: string; plein: boolean }>): boolean {
  // Par position : bit 1, atteinte sans mot plein ; bit 2, atteinte avec un mot plein.
  const atteint = new Uint8Array(mot.length + 1)
  atteint[0] = 1
  for (let i = 0; i < mot.length; i++) {
    if (atteint[i] === 0) continue
    for (const candidat of motsNom) {
      if (!mot.startsWith(candidat.mot, i)) continue
      const fin = i + candidat.mot.length
      if (candidat.plein || (atteint[i] & 2) !== 0) atteint[fin] |= 2
      else atteint[fin] |= 1
    }
  }
  return (atteint[mot.length] & 2) !== 0
}

/** Longueur minimale d'un mot lu derrière une initiale collée (« okervaliec ») : « broc » n'est pas « B. Roc ». */
const LONGUEUR_MIN_APRES_INITIALE = 5

/** Au-delà, un mot collé n'est pas dit fait exactement des mots d'un nom (`exactement`) : coût borné. */
const ECRITS_MAX_EXACT = 8
const LONGUEUR_MAX_EXACT = 120

/**
 * Vrai si `mot` est fait, bout à bout, de mots de ce nom dont chacun de ses mots écrits (`ecrits`) est l'un des morceaux
 * (« marietremeur », « tremeurmarie » pour « Marie Trémeur », pas pour « Yves-Marie Trémeur ») ; le sigle que
 * `motsDuNom` fabrique vaut pour ses lettres (« jpmartin » pour « J.P. Martin »), le « et » d'un « & » pour rien.
 */
function exactement(mot: string, motsNom: ReadonlyArray<{ mot: string }>, ecrits: readonly string[]): boolean {
  if (ecrits.length > ECRITS_MAX_EXACT || mot.length > LONGUEUR_MAX_EXACT) return false
  const rang = (piece: string) => ecrits.indexOf(piece)
  const couvre = motsNom.map(({ mot: piece }) => {
    if (rang(piece) >= 0) return 1 << rang(piece)
    const lettres = [...piece].map(rang)
    return piece.length >= 2 && lettres.every((r) => r >= 0) ? lettres.reduce((masque, r) => masque | (1 << r), 0) : 0
  })
  const tous = (1 << ecrits.length) - 1
  const vus = new Uint8Array((mot.length + 1) << ecrits.length)
  const chercher = (i: number, masque: number): boolean => {
    if (i === mot.length) return masque === tous
    const etat = (i << ecrits.length) | masque
    if (vus[etat]) return false
    vus[etat] = 1
    return motsNom.some(({ mot: piece }, k) => mot.startsWith(piece, i) && chercher(i + piece.length, masque | couvre[k]))
  }
  return chercher(0, 0)
}

/**
 * Mot inconnu fait de mots d'un même nom collés, ou de l'initiale d'un mot du nom collée à un autre ; rend la graphie à
 * citer. Reprise n° 2 du contrôle adverse (M3) : pour des mots collés, le nom entier qu'ils font, tel qu'il est
 * enregistré (« PIERRESTERVINOU » → « Pierre Stervinou ») ; la tête seule (« Pierre ») faisait poser le pseudonyme d'une
 * autre fiche de ce prénom (« Pierre Morlaix ») quand la personne tranchait « C'est un nom ». Reprise n° 3 (R1) : parmi
 * tous les noms dont les mots font le mot collé, celui qui en est fait exactement (« MARIETREMEUR » : « Marie Trémeur »,
 * pas « Yves-Marie Trémeur », enregistrée avant elle) ; s'il n'y en a aucun ou plusieurs, aucun choix : tous ces noms
 * (`noms`), dont le remplacement pose les pseudonymes reliés par « ou » (C2).
 */
function colle(mot: string, index: Index): { affiche: string; noms?: readonly string[]; numeros: readonly number[] } | null {
  const essayes = new Set<number>()
  const candidats: number[] = []
  for (let coupe = 1; coupe <= mot.length - 1; coupe++) {
    const tete = index.mots.get(mot.slice(0, coupe))
    if (!tete) continue
    for (const numero of tete.noms) {
      if (essayes.has(numero)) continue
      essayes.add(numero)
      if (faitDeMots(mot, index.motsDuNom[numero])) candidats.push(numero)
    }
  }
  if (candidats.length > 0) {
    const exacts = candidats.filter((numero) => exactement(mot, index.motsDuNom[numero], index.ecritsDuNom[numero]))
    const numeros = exacts.length > 0 ? exacts : candidats
    const noms = [...new Set(numeros.map((numero) => index.nomsEnregistres[numero]))]
    return noms.length === 1 ? { affiche: noms[0], numeros } : { affiche: noms.join(' ou '), noms, numeros }
  }
  const suite = mot.slice(1)
  const reste = suite.length >= LONGUEUR_MIN_APRES_INITIALE ? index.mots.get(suite) : undefined
  if (reste && (reste.seul || reste.propre)) {
    const initiale = [...reste.noms].some((numero) => index.motsDuNom[numero].some((autre) => autre.mot !== suite && autre.mot.startsWith(mot[0])))
    if (initiale) return { affiche: reste.affiche, numeros: [...reste.noms] }
  }
  return null
}

/** Morceaux voisins recollés au plus pour y lire un nom écrit en morceaux (« De La Fontaine ») ; lettres seules : un nom épelé. */
const MORCEAUX_ECRITS_MAX = 4
const LETTRES_EPELEES_MAX = 30
/** À partir de ce nombre de lettres seules à la suite, c'est une épellation, même en minuscules séparées par des espaces. */
const LETTRES_EPELEES_SURES = 4

/**
 * Nom de famille enregistré en un mot et écrit en morceaux à partir de `debut` (« Le Goff », « L'Hostis », « Lozac'h »,
 * « Mc Donald », « Ker-⏎valiec », « K-e-r-v… ») : les morceaux recollés égalent un mot que `trouver` reconnaît (pour le
 * contrôle, un mot qui bloque seul ; pour `motsLisibles`, un mot d'un nom tranché). Des morceaux qui
 * sont tous des mots-outils (« si mon ») ne sont pas un nom ; un morceau à l'abri d'un nom protégé arrête la lecture.
 *
 * `admis` : le passage bloque. Il faut qu'un indice le distingue d'un texte ordinaire (reprise n° 3 du 23/12/2026 : « la
 * porte », « le maire », « le grand livre », « du bois » étaient refusés) : un morceau écrit avec une majuscule ailleurs
 * qu'en début de phrase (« voir Le Goff », « LE GOFF », pas « Le grand hall »), ou un séparateur qui n'est pas une
 * simple espace (« Le-Goff », « L'Hostis », « Ker/valiec », retour à la ligne). Pour des lettres seules : pas de virgule
 * entre elles (« bâtiments A, B, C » n'est pas une épellation), et le même indice, ou quatre lettres au moins. Sans
 * indice, le passage est rendu pour la mesure seulement (`secondaire`).
 */
function enMorceaux<T>({ mots, traits }: Suite, debut: number, abri: readonly number[], trouver: (recolle: string) => T | undefined): { connu: T; dernier: number; admis: boolean } | null {
  let recolle = mots[debut]
  let epele = recolle.length === 1
  let plein = poidsDe(recolle) !== 'neutre'
  // La majuscule du premier morceau ne compte qu'au milieu d'une phrase : après un mot et une simple espace.
  let majuscule = (traits[debut] & (MAJUSCULE | APRES_ESPACE)) === (MAJUSCULE | APRES_ESPACE)
  let lie = false
  let virgule = false
  // Lecture sans indice : gardée pour la mesure, si aucune lecture plus longue ne bloque.
  let sansIndice: { connu: T; dernier: number; admis: boolean } | null = null
  for (let k = 1; debut + k < mots.length && k < (epele ? LETTRES_EPELEES_MAX : MORCEAUX_ECRITS_MAX); k++) {
    const morceau = mots[debut + k]
    if (abri[debut + k]) return null
    recolle += morceau
    epele &&= morceau.length === 1
    plein ||= poidsDe(morceau) !== 'neutre'
    const trait = traits[debut + k]
    majuscule ||= (trait & MAJUSCULE) !== 0
    lie ||= (trait & APRES_ESPACE) === 0
    virgule ||= (trait & APRES_VIRGULE) !== 0
    const connu = trouver(recolle)
    if (connu === undefined || !(plein || epele)) continue
    const indice = majuscule || lie
    const admis = epele ? !virgule && (indice || k + 1 >= LETTRES_EPELEES_SURES) : indice
    if (admis) return { connu, dernier: debut + k, admis }
    sansIndice ??= { connu, dernier: debut + k, admis }
  }
  return sansIndice
}

/**
 * Nom à particule écrit à partir du mot `i`, avec un indice (« Le Goff », « LE GOFF », « Le-Goff » ; pas « le goff »).
 * Pas « de Sousa », particule en minuscules, quand une autre fiche s'appelle « Sousa » : « de » peut être la préposition,
 * et « Sousa » désigne les deux (C2).
 */
function composeA(suite: Suite, i: number, abri: readonly number[], { composes, mots }: Index) {
  const lu = composes.size > 0 ? enMorceaux(suite, i, abri, (recolle) => (composes.get(recolle)?.seul ? composes.get(recolle) : undefined)) : null
  if (!lu?.admis) return null
  const porteurs = [...(mots.get(suite.mots[lu.dernier])?.noms ?? [])]
  return (suite.traits[i] & MAJUSCULE) !== 0 || porteurs.every((numero) => lu.connu.noms.has(numero)) ? lu : null
}

/** Passage cité à l'écran : assez pour un nom épelé, jamais un paragraphe. */
const PASSAGE_MAX = 80

/** Mots montrés de part et d'autre d'un passage signalé (`extrait`). */
const MOTS_AUTOUR = 4
/** Caractères lus de part et d'autre pour les trouver : un mot démesuré n'allonge pas l'extrait sans fin. */
const FENETRE_AUTOUR = 120
const MOTS_AVANT = new RegExp(String.raw`(?:\S+\s+){0,${MOTS_AUTOUR}}\S*$`, 'u')
const MOTS_APRES = new RegExp(String.raw`^\S*(?:\s+\S+){0,${MOTS_AUTOUR}}`, 'u')

/** Ce que des espaces séparent, sans lettre ni chiffre (« : », « — », « ? »). */
const SIGNE_ISOLE = /^[^\p{L}\p{N}]+$/u

/**
 * Extrait d'un passage (`texte`, de `debut` à `fin`) : lui, le reste des mots auxquels il est collé, et au plus quatre
 * mots de part et d'autre (ce que des espaces séparent), tels qu'ils sont écrits, espaces repliées. Reprise du contrôle
 * adverse du 23/12/2026 (m-4) : il ne commence ni ne finit par un signe isolé que la coupe a laissé (« : peut-on… ») ;
 * le signe qui finit le texte reste (« le petit portail ? »).
 */
export function extraitAutour(texte: string, debut: number, fin: number): string {
  const avant = MOTS_AVANT.exec(texte.slice(Math.max(0, debut - FENETRE_AUTOUR), debut))?.[0] ?? ''
  const apres = MOTS_APRES.exec(texte.slice(fin, fin + FENETRE_AUTOUR))?.[0] ?? ''
  const morceaux = `${avant}${texte.slice(debut, fin)}${apres}`.split(/\s+/).filter(Boolean)
  while (morceaux.length > 1 && SIGNE_ISOLE.test(morceaux[0])) morceaux.shift()
  const finDuTexte = texte.slice(fin + apres.length).trim() === ''
  while (!finDuTexte && morceaux.length > 1 && SIGNE_ISOLE.test(morceaux.at(-1) ?? '')) morceaux.pop()
  return morceaux.join(' ')
}

/** Mots ajoutés au plus, de chaque côté, à une suite de mots d'un nom. */
const ETENDUE_MAX = 6
/** Retour à la ligne (une espace insécable est lue comme tel) ou signe qui finit une phrase. */
const FIN_DE_LIGNE_OU_DE_PHRASE = /[\n\r\u2028\u2029!?;:…]/

/**
 * Suite de mots d'un nom (`premier` à `dernier`) étendue aux mots voisins de ce même nom, de part et d'autre de tout
 * séparateur (contrôle adverse du 23/12/2026) : « Anne Sophie⏎Le Galloudec », « Anne/Sophie/Le/Galloudec » se récrivent
 * en entier, aucun mot du nom ne reste à côté du pseudonyme. Un mot à l'abri arrête l'extension ; un mot qui n'est pas
 * plein (« le », une initiale) n'est gardé que devant un mot plein du même nom (« Le Galloudec », pas « le matin »).
 * Reprise du contrôle adverse (m-1) : l'extension ne passe ni un retour à la ligne, ni une fin de phrase (« . » après
 * un mot de plus d'une lettre, « ! », « ? », « ; », « : », « … »), ni un mot que la suite porte déjà (« DUFFOUR,
 * Jean⏎Jean Moulin », « Anne Sophie. Sophie a confirmé ») : elle aurait récrit un autre texte que le nom.
 * `ecartes` : l'extension a écarté un nom des deux premiers mots (reprise n° 4 du contrôle adverse) ; `douteux` : en
 * passant autre chose qu'une espace ou un trait d'union.
 */
function etendue(suite: Suite, abri: readonly number[], premier: number, dernier: number, index: Index): { bornes: [number, number]; retenus: number[]; ecartes: boolean; douteux: boolean } {
  const { mots, source, debuts, fins } = suite
  const nomsDe = (j: number) => index.mots.get(mots[j])?.noms
  let retenus: number[] = [...(nomsDe(premier) ?? [])]
  for (let j = premier + 1; j <= dernier; j++) retenus = retenus.filter((nom) => nomsDe(j)?.has(nom))
  const candidats = retenus.length
  // Reprise n° 4 du contrôle adverse : l'extension qui écarte un nom ne passe, pour choisir, qu'une espace ou un trait
  // d'union (« Martin, Anne-Sophie », « Petit, Rose Marie ») ; au-delà (« Duffour, Jean, Paul »), rien ne choisit.
  let douteux = false
  const lie = (de: number, a: number) => {
    for (let k = Math.min(de, a); k < Math.max(de, a); k++) if (!/^[\s\-\u2010\u2011]*$/u.test(source.slice(fins[k], debuts[k + 1]))) return false
    return true
  }
  const plein = (nom: number, mot: string) => index.motsDuNom[nom].some((connu) => connu.mot === mot && connu.plein)
  /** Fin de ligne ou de phrase entre le mot `a` et le mot `a + 1`. */
  const coupure = (a: number) => {
    const entre = source.slice(fins[a], debuts[a + 1])
    return FIN_DE_LIGNE_OU_DE_PHRASE.test(entre) || (entre.includes('.') && mots[a].length > 1)
  }
  const bornes: [number, number] = [premier, dernier]
  const pris = new Set(mots.slice(premier, dernier + 1))
  for (const [cote, pas] of [[1, 1], [0, -1]] as const) {
    let essais = retenus
    for (let j = bornes[cote] + pas, n = 1; j >= 0 && j < mots.length && n <= ETENDUE_MAX && !abri[j]; j += pas, n++) {
      if (coupure(pas === 1 ? j - 1 : j) || pris.has(mots[j])) break
      pris.add(mots[j])
      essais = essais.filter((nom) => nomsDe(j)?.has(nom))
      if (essais.length === 0) break
      if (essais.some((nom) => plein(nom, mots[j]))) {
        if (essais.length < retenus.length && !lie(bornes[cote], j)) douteux = true
        bornes[cote] = j
        retenus = essais
      }
    }
  }
  // La particule du nom en est (R3) : « LE GOFF, Yann », pas « GOFF, Yann ».
  for (let debut = Math.max(0, bornes[0] - MORCEAUX_ECRITS_MAX + 1); debut < bornes[0]; debut++) {
    const compose = composeA(suite, debut, abri, index)
    if (compose?.dernier === bornes[0] && retenus.some((nom) => compose.connu.noms.has(nom))) bornes[0] = debut
  }
  return { bornes, retenus, ecartes: retenus.length < candidats, douteux }
}

/**
 * Graphie écrite de chaque signalement → numéros des noms qu'il désigne : pour une suite, les noms qui portent tous ses
 * mots ; pour un mot seul ou collé (reprise n° 3 du contrôle adverse, R2), les noms qui portent ce mot, ou ceux que le
 * mot collé fait.
 */
type NomsLus = Map<string, Set<number>>

/** Lit une suite. `nomsLus`, s'il est fourni, est rempli (cf. `NomsLus`). */
function lire(suite: Suite, index: Index, trouves: Map<string, MotEnCause>, nomsLus?: NomsLus): void {
  const { mots, traits } = suite
  const abri = abrites(mots, index)
  const seul = (recolle: string) => {
    const connu = index.mots.get(recolle)
    return connu?.seul ? connu : undefined
  }
  /** Signalement des mots `premier` à `dernier` de la suite. Doublon : même règle, même mot, même graphie écrite. */
  const signaler = (
    mot: string,
    regle: MotEnCause['regle'],
    premiers: number,
    derniers: number,
    { secondaire = false, lu, noms, numeros = [], neutres = false }: { secondaire?: boolean; lu?: string; noms?: readonly string[]; numeros?: Iterable<number>; neutres?: boolean } = {},
  ) => {
    const { bornes, retenus, ecartes, douteux } = regle === 'suite' ? etendue(suite, abri, premiers, derniers, index) : { bornes: [premiers, derniers], retenus: [], ecartes: false, douteux: false }
    // Reprise n° 4 du contrôle adverse : la suite étendue désigne les noms qui portent tous ses mots, pas ceux de `mot`.
    let designes = noms
    if (douteux) designes = []
    else if (ecartes) designes = [...new Set(retenus.map((numero) => index.nomsEnregistres[numero]))]
    const [premier, dernier] = bornes
    // « Awen Le Dû », étendue à un autre mot du même nom, n'admet que « C'est un nom », comme toute suite.
    const deuxReponses = neutres && premier === premiers && dernier === derniers
    const debut = suite.debuts[premier]
    let fin = suite.fins[dernier]
    // « KERBRAT YANN (usufruitier) », enregistré ainsi : la parenthèse qui le ferme en est.
    if (suite.source[fin] === ')' && suite.source.slice(debut, fin).includes('(') && retenus.some((numero) => index.nomsEnregistres[numero].endsWith(')'))) fin += 1
    const ecrit = suite.source.slice(debut, fin)
    if (nomsLus && regle !== 'prénom') nomsLus.set(ecrit, new Set([...(nomsLus.get(ecrit) ?? []), ...(regle === 'suite' ? retenus : numeros)]))
    const cle = `${regle}\u0000${mot}\u0000${ecrit}`
    const connu = trouves.get(cle)
    if (connu && (secondaire || !connu.secondaire)) return
    trouves.set(cle, { mot, regle, ...(secondaire ? { secondaire } : {}), ...(deuxReponses ? { deuxReponses } : {}), ...(lu === undefined ? {} : { lu }), ...(designes ? { noms: designes } : {}), ecrit, extrait: extraitAutour(suite.source, debut, fin) })
  }
  const passage = (premier: number, dernier: number) => suite.source.slice(suite.debuts[premier], suite.fins[dernier]).replaceAll(/\s+/g, ' ').slice(0, PASSAGE_MAX)
  // Dernier mot couvert par un nom à particule (« Goff » de « Le Goff ») : il n'a pas sa propre ligne à cet endroit (R3).
  let couvert = -1
  for (const [i, mot] of mots.entries()) {
    // Nom entier d'une fiche : lu même dans une forme dérivée d'un nom protégé (« jean, moulin »), pas dans le nom protégé
    // cité tel qu'il est enregistré (« Résidence Jean Moulin »).
    const entier = index.entiers.get(mot)?.find((nom) => nom.mots.every((m, j) => mots[i + j] === m) && !nom.mots.every((_m, j) => abri[i + j] === 2))
    if (entier) signaler(entier.affiche, 'suite', i, i + entier.mots.length - 1)
    const connu = index.mots.get(mot)
    const voisins = i > 0 && !(abri[i] && abri[i - 1]) ? index.suites.get(`${mots[i - 1]} ${mot}`) : undefined
    if (voisins) signaler(voisins, 'suite', i - 1, i)
    if (abri[i]) continue
    // Nom de famille fait de mots neutres : sa suite ne bloque que si le second mot porte une majuscule (« Le Dû »).
    const neutres = i > 0 && index.suitesNeutres.size > 0 && (traits[i] & MAJUSCULE) !== 0 ? index.suitesNeutres.get(`${mots[i - 1]} ${mot}`) : undefined
    if (neutres) signaler(neutres, 'suite', i - 1, i, { neutres: true })
    const compose = composeA(suite, i, abri, index)
    if (compose && compose.dernier > couvert) {
      couvert = compose.dernier
      const { affiche, noms } = compose.connu
      const numeros = new Set([...noms, ...(seul(mots.slice(i, couvert + 1).join(''))?.noms ?? [])])
      signaler(affiche, 'mot', i, couvert, { noms: [...new Set([...numeros].map((numero) => index.nomsEnregistres[numero]))], numeros })
    }
    if (i <= couvert) continue
    const morcele = enMorceaux(suite, i, abri, seul)
    if (morcele) signaler(morcele.connu.affiche, 'collé', i, morcele.dernier, { secondaire: !morcele.admis, lu: passage(i, morcele.dernier), numeros: morcele.connu.noms })
    if (connu?.seul) signaler(connu.affiche, 'mot', i, i, { numeros: connu.noms })
    // Après une civilité ou une forme juridique, le mot désigne quelqu'un : il bloque, d'où qu'il vienne.
    else if (connu?.propre) signaler(connu.affiche, 'mot', i, i, { secondaire: !(i > 0 && TITRES_LUS.has(mots[i - 1])), numeros: connu.noms })
    else if (connu?.prenom) signaler(connu.affiche, 'prénom', i, i)
    else if (!connu && mot.length >= 4) {
      const singulier = mot.endsWith('s') ? index.mots.get(mot.slice(0, -1)) : undefined
      if (singulier?.seul) signaler(singulier.affiche, 'mot', i, i, { numeros: singulier.noms })
      else {
        const tete = colle(mot, index)
        if (tete) signaler(tete.affiche, 'collé', i, i, { lu: passage(i, i), noms: tete.noms, numeros: tete.numeros })
      }
    }
  }
}

/**
 * Chaînes et clés d'objet d'une valeur JSON ; une clé écrite par le code n'est pas lue. Au-delà de la profondeur
 * maximale, le contrôle échoue : ce qu'il ne lit pas ne doit pas partir (l'appelant refuse l'envoi).
 */
function* textes(valeur: unknown, clesDuCode: ReadonlySet<string>, profondeur = 0): Generator<string> {
  if (typeof valeur === 'string') yield valeur
  else if (typeof valeur === 'object' && valeur !== null) {
    if (profondeur >= PROFONDEUR_MAX) throw new RangeError('valeur trop profonde pour le contrôle final')
    for (const [cle, element] of Object.entries(valeur)) {
      if (!Array.isArray(valeur) && !clesDuCode.has(cle)) yield cle
      yield* textes(element, clesDuCode, profondeur + 1)
    }
  }
}

export interface OptionsControle {
  /**
   * Noms de champ écrits par le code (« lu », « mode », « note », « dateDuJour ») : ce ne sont pas des textes, ils ne
   * sont pas lus, même quand un nom de famille de la base s'écrit comme eux (« Lu », « Mode »). Comparaison exacte,
   * casse comprise ; toute autre clé reste lue comme un texte.
   */
  clesDuCode?: ReadonlySet<string>
  /**
   * Rendu par le remplacement (`Pseudonymisation.citees`) : le texte, avec ce qui était écrit à la place de chaque
   * « Personne N » posé sur une personne citée avec sa civilité, si cet écrit, seul, ne bloque pas. Le contrôle lit
   * aussi ce texte : « Mme Tr&eacute;guidel » devient « Personne 1&eacute;guidel », où plus rien ne se lit ; relu avec
   * « Mme Tr », le nom bloque (reprise n° 4 du 23/12/2026). Rien n'est remplacé de plus : dans le doute, l'envoi est refusé.
   */
  citees?: (texte: string, admis: (ecrit: string) => boolean) => string
  /**
   * Graphies exactes (`MotEnCause.ecrit`) que la personne a tranchées « mot ordinaire » (décision du 23/12/2026) : un
   * signalement dont la graphie y figure n'est pas rendu. Une suite de deux mots d'un même nom (règle « suite ») reste
   * rendue : un nom complet lisible n'est pas un doute. Sauf « Le Dû » cité seul (`deuxReponses`), et si une partie
   * seulement de ses mots y figure et que les autres ont leur propre signalement (« Garnier, lot » quand « lot » est
   * ordinaire) : « Garnier » se tranche seul, la suite n'admettrait que « C'est un nom » et récrirait « lot » (reprise
   * des contrôles du 25/12/2026).
   */
  admis?: ReadonlySet<string>
}

const AUCUNE_CLE: ReadonlySet<string> = new Set()

/**
 * Ce qui, dans `valeur` (corps prêt à partir), ressemble encore à un nom du répertoire : dans l'ordre de lecture, sans
 * doublon (même règle, même mot, même graphie écrite : « petit » et « PETIT » sont deux signalements). Vide : rien à
 * signaler. L'appelant ne laisse pas partir l'envoi tant qu'un signalement bloque (`bloque`).
 * Lève une erreur (sans aucun nom) si `valeur` est plus profonde que ce que le contrôle lit : l'appelant refuse l'envoi.
 */
export function motsEnCause(repertoire: RepertoireNoms, valeur: unknown, options: OptionsControle = {}): MotEnCause[] {
  const admises = options.admis ?? AUCUNE_CLE
  const lus = [...parcourir(repertoire, valeur, options).values()]
  if (admises.size === 0) return lus
  const seuls = lus.filter((lu) => lu.regle !== 'suite' && bloque(lu)).map(({ ecrit }) => ecrit)
  const motsEcrits = (passage: string): string[] => passage.match(/[\p{L}\p{M}]+/gu) ?? []
  const enPartieOrdinaire = (suite: string): boolean => {
    const siens = seuls.filter((ecrit) => ecrit !== suite && suite.includes(ecrit))
    const ordinaires = siens.filter((ecrit) => admises.has(ecrit)).length
    return ordinaires > 0 && ordinaires < siens.length && motsEcrits(suite).every((mot) => siens.some((ecrit) => motsEcrits(ecrit).includes(mot)))
  }
  return lus.filter(({ regle, ecrit, deuxReponses }) => (regle === 'suite' ? !enPartieOrdinaire(ecrit) && !(deuxReponses && admises.has(ecrit)) : !admises.has(ecrit)))
}

/** Lecture de `motsEnCause` : signalements par clé ; `nomsLus` rempli comme par `lire`. */
function parcourir(repertoire: RepertoireNoms, valeur: unknown, { clesDuCode = AUCUNE_CLE, citees }: OptionsControle, nomsLus?: NomsLus): Map<string, MotEnCause> {
  const index = indexDe(repertoire)
  const trouves = new Map<string, MotEnCause>()
  const replies: MotsReplies = new Map()
  // Écrit d'une personne citée → vrai s'il ne bloque pas seul (« Mme Velasque », « Mme Tr ») : lui seul est relu en clair.
  const juges = new Map<string, boolean>()
  const admis = (ecrit: string): boolean => {
    let juge = juges.get(ecrit)
    if (juge === undefined) {
      const seul = new Map<string, MotEnCause>()
      for (const suite of lectures(ecrit, replies)) lire(suite, index, seul)
      juge = ![...seul.values()].some(bloque)
      juges.set(ecrit, juge)
    }
    return juge
  }
  for (const texte of textes(valeur, clesDuCode)) {
    for (const suite of lectures(texte, replies)) lire(suite, index, trouves, nomsLus)
    const relu = citees?.(texte, admis) ?? texte
    if (relu === texte) continue
    for (const suite of lectures(relu, replies)) lire(suite, index, trouves, nomsLus)
  }
  return trouves
}

/** Mots d'un nom à ne plus lire après le remplacement d'une graphie tranchée « C'est un nom » (`motsDesSuites`). */
export interface MotsDUnNom {
  /** Mots pleins repliés, mentions et fonctions comprises (« grenier », « bureau ») : lus partout. */
  pleins: ReadonlySet<string>
  /** Noms de famille neutres sûrs (`Index.neutres`), à ne plus lire en minuscules, collés à un pseudonyme (`neutreColle`). */
  neutres: ReadonlySet<string>
}

/**
 * Reprise du contrôle adverse du 23/12/2026 (M-A) : mots des noms qui portent une suite signalée dans `valeur` sous
 * l'une des graphies `ecrits` (« Duffour, Jean » → « jean », « duffour » ; « Anne Sophie » d'un payeur → « anne »,
 * « sophie », « galloudec »). L'envoi les cherche ensuite dans le texte remplacé (`motsLisibles`). Reprise n° 2 du
 * contrôle adverse (M1) : les mentions et fonctions d'une fiche en sont (« Grenier », « Bureau », « Juge » sont aussi des
 * noms de famille ; « Lot », « Syndic » alors cités ailleurs font refuser l'envoi, sauf écrits tout en minuscules et
 * tranchés « Mot ordinaire », relecture du 25/12/2026) ; le nom de famille neutre aussi
 * (« Lê » de « Minh Lê », « Le Du »). Reprise n° 3 du contrôle adverse : de même pour les noms d'un mot seul ou collé
 * signalé sous l'une des graphies `ecrits` (« Minh », « MINHLÊ », « SOPHIELE ») : « Copropriétaire 1, épouse Lê » (R2),
 * « ANNE Personne 1 GALLOUDEC » (R3) partaient. R4 : une mention écrite à la place d'une mention dans une fiche de
 * personne n'en est pas (`mentionsHorsDuNom`). Reprise n° 4 du contrôle adverse : une mention qui tient la place du nom
 * de famille en est toujours (« Lot » de « MME LOT ANNE SOPHIE », « Mineur » de « Paul Mineur ») ; les mots de métier
 * d'un nom qui n'est pas celui d'une société aussi (« Notaire » de « MME NOTAIRE ANNE SOPHIE »).
 */
export function motsDesSuites(repertoire: RepertoireNoms, valeur: unknown, ecrits: ReadonlySet<string>, options: OptionsControle = {}): MotsDUnNom {
  const index = indexDe(repertoire)
  const nomsLus: NomsLus = new Map()
  parcourir(repertoire, valeur, options, nomsLus)
  const pleins = new Set<string>()
  const neutres = new Set<string>()
  for (const [ecrit, noms] of nomsLus) {
    if (!ecrits.has(ecrit)) continue
    for (const numero of noms) {
      for (const { mot, plein } of index.motsDuNom[numero]) if (plein && !index.mentionsHorsNom[numero].has(mot)) pleins.add(mot)
      for (const mot of index.metiersDuNom[numero]) pleins.add(mot)
      for (const [mot, sur] of index.neutres[numero]) if (sur) neutres.add(mot)
    }
  }
  return { pleins, neutres }
}

/** Mots d'un nom sans sa civilité de tête, dans l'ordre alphabétique : une même fiche s'écrit « Minh Lê » ou « M LE MINH ». */
const motsRanges = (nom: string): string => sansTeteDeFiche(nom).flatMap(motsDe).sort((a, b) => (a < b ? -1 : Number(a > b))).join(' ')

/**
 * Décision du 25/12/2026 (R1) : noms de famille neutres (`neutresDeFamille`) des fiches désignées dans l'envoi, à montrer
 * s'ils se lisent encore dans le corps posté (`neutresLisibles`). Vrai : avec une majuscule ou un accent, où qu'ils soient ;
 * faux : avec une majuscule au milieu d'une phrase seulement. Une fiche est désignée :
 * - par une graphie tranchée « C'est un nom » (`noms`), dans la fenêtre ou plus tôt dans la discussion, citée ou non dans
 *   ce corps : tous ses mots neutres, vrai (« Le » de « Le Minh », « Sas » de « Paul Sas ») ;
 * - par un pseudonyme posé (`poses` : le nom que chacun remplace) : les mots sûrs, vrai ; les douteux, faux, sans les titres
 *   (avec « LE GOFF YANN » dans le contexte, « Le lot 12 est vendu » ne pose pas de question ; « Relancer Le », si).
 *   « Mme Lê », qui ne désigne aucune fiche à lui seul, compte pour « Lê ».
 */
export function neutresDesFiches(repertoire: RepertoireNoms, { noms, poses }: { noms: readonly string[]; poses: readonly string[] }): Map<string, boolean> {
  const index = indexDe(repertoire)
  const neutres = new Map<string, boolean>()
  const nomsLus: NomsLus = new Map()
  parcourir(repertoire, noms, {}, nomsLus)
  const tranchees = new Set([...nomsLus.values()].flatMap((numeros) => [...numeros]))
  const parMots = new Set(poses.map(motsRanges))
  const cites = new Set(poses.map((pose) => motsDe(pose).filter((mot) => !TITRES_LUS.has(mot))).filter((mots) => mots.every((mot) => poidsDe(mot) === 'neutre')).flat())
  for (const [numero, siens] of index.neutres.entries()) {
    if (siens.size === 0) continue
    const posee = parMots.has(motsRanges(index.nomsEnregistres[numero]))
    for (const [mot, sur] of siens) {
      if (tranchees.has(numero) || (posee && sur) || cites.has(mot)) neutres.set(mot, true)
      else if (posee && !TITRES_OU_NOMS.has(mot) && !neutres.has(mot)) neutres.set(mot, false)
    }
  }
  return neutres
}

/** Noms des fiches qui portent ce mot neutre comme nom de famille possible (C2), tels qu'ils sont enregistrés ; aucun pour un autre mot. */
export function fichesDuNeutre(repertoire: RepertoireNoms, ecrit: string): string[] {
  const index = indexDe(repertoire)
  const formes = [motsDe(ecrit).join(''), ecrit.toLowerCase()]
  return [...new Set(index.nomsEnregistres.filter((_nom, numero) => formes.some((forme) => index.neutres[numero].has(forme))))]
}

/** Vrai si une même fiche porte tous ces mots ; les nombres n'en sont pas (« lot 7 » : « lot »). */
export function dansUnMemeNom(repertoire: RepertoireNoms, mots: readonly string[]): boolean {
  const connus = indexDe(repertoire).mots
  const [premieres, ...autres] = mots.flatMap(motsDe).map((mot) => connus.get(mot)?.noms ?? new Set<number>())
  return premieres !== undefined && [...premieres].some((fiche) => autres.every((fiches) => fiches.has(fiche)))
}

/** Vrai si ces mots sont tout le nom d'une fiche, dans n'importe quel ordre, civilité à part. */
export function estUnNomEntier(repertoire: RepertoireNoms, mots: readonly string[]): boolean {
  const ranges = motsRanges(mots.join(' '))
  return indexDe(repertoire).nomsEnregistres.some((nom) => motsRanges(nom) === ranges)
}

/** Mot d'un nom de la base écrit en morceaux dans `ecrit` (« Ro-se », « R-o-s-e », « R O S E » → « rose »). */
export function motEnMorceaux(repertoire: RepertoireNoms, ecrit: string): string | undefined {
  const { mots } = indexDe(repertoire)
  const recolle = motsDe(ecrit).join('')
  return mots.has(recolle) || (recolle.endsWith('s') && mots.has(recolle.slice(0, -1))) ? recolle : undefined
}

/** Rôle d'un pseudonyme posé par le remplacement (« Copropriétaire 1 »), tel que le contrôle le lit, suivi de son numéro. */
const ROLES_DE_PSEUDONYME: ReadonlySet<string> = new Set(['coproprietaire', 'prestataire', 'personne'])
const NUMERO_DE_PSEUDONYME = /^ \d+/

/**
 * Mots neutres (`neutres`) écrits dans une suite, chacun avec les mots voisins qui font le même nom (« Le Dû », « LEDU »),
 * hors d'un nom protégé : rang du premier et du dernier mot, et graphie.
 */
function* neutresEcrits({ mots, source, debuts, fins }: Suite, abri: readonly number[], neutres: { has: (mot: string) => boolean }): Generator<{ debut: number; fin: number; forme: string; ecrit: string }> {
  for (let debut = 0; debut < mots.length; debut++) {
    let trouve: { debut: number; fin: number; forme: string; ecrit: string } | undefined
    let forme = ''
    for (let fin = debut; fin < mots.length && fin < debut + MORCEAUX_ECRITS_MAX && !abri[fin]; fin++) {
      if (fin > debut && !/^[\s\-\u2010\u2011]*$/u.test(source.slice(fins[fin - 1], debuts[fin]))) break
      forme += mots[fin]
      const ecrit = source.slice(debuts[debut], fins[fin])
      if (neutres.has(forme) || neutres.has(ecrit.toLowerCase())) trouve = { debut, fin, forme, ecrit }
    }
    if (!trouve) continue
    yield trouve
    debut = trouve.fin
  }
}

/**
 * Vrai si le nom de famille neutre écrit sans majuscule ni accent aux mots `debut` à `fin` de la suite est collé à un
 * pseudonyme (`roles`) par autre chose qu'une simple espace (« Copropriétaire 1&nbsp;le », « le／Copropriétaire 1 »).
 * L'article en minuscules (« Copropriétaire 1 le 12 juin », « Personne 1, vu le relevé ») n'est pas lu comme un nom.
 */
function neutreColle({ source, debuts, fins }: Suite, debut: number, fin: number, roles: readonly number[]): boolean {
  /** Nom d'une entité écrite en clair (« nbsp » de « &nbsp; ») : un séparateur, pas un mot. */
  const entite = (j: number) => source[debuts[j] - 1] === '&' && source[fins[j]] === ';'
  return roles.some((role) => {
    if (role >= debut && role <= fin) return false
    const [gauche, droite] = role < debut ? [role, debut] : [fin, role]
    for (let j = gauche + 1; j < droite; j++) if (!entite(j)) return false
    // Entre le pseudonyme et le mot suivant, son numéro.
    const separateur = source.slice(fins[gauche], debuts[droite])
    return !/^[ \t]+$/.test(role < debut ? separateur.replace(NUMERO_DE_PSEUDONYME, '') : separateur)
  })
}

/** « Jean ne doit rien », « Michel, le gardien » : un prénom courant et les petits mots qui le suivent, pas « Jeanne » en morceaux. */
function prenomPuisMotsOutils({ mots, source, debuts, fins }: Suite, debut: number, fin: number): boolean {
  if (poidsDe(mots[debut]) !== 'prénom') return false
  for (let i = debut + 1; i <= fin; i++) if (poidsDe(mots[i]) !== 'neutre' || !/^[^\r\n]*[ \t]$/.test(source.slice(fins[i - 1], debuts[i]))) return false
  return true
}

/**
 * Mots d'un nom (`motsDesSuites`) qui se lisent encore dans `valeur`, sous chacune des lectures du contrôle final
 * (invisibles retirés, NFKC — ponctuation pleine chasse comprise —, espace insécable, entités, balises, octets d'une
 * adresse web, mots collés coupés à leur majuscule), hors d'un nom protégé ; rendus tels qu'ils sont écrits. Un mot
 * plein, au singulier ou au pluriel, où qu'il soit, écrit en un mot ou en morceaux que le contrôle final recolle
 * (`enMorceaux`, mêmes indices : « G a l l o u d e c », « Gal-loudec », « Gal loudec » ; reprise n° 3 du contrôle
 * adverse, R3) ; le nom de famille neutre collé en minuscules à un pseudonyme (`neutreColle`). Pas ceux d'un passage `admis`.
 */
export function motsLisibles(repertoire: RepertoireNoms, valeur: unknown, { pleins, neutres }: MotsDUnNom, { clesDuCode = AUCUNE_CLE, admis = AUCUNE_CLE }: OptionsControle = {}): string[] {
  if (pleins.size === 0 && neutres.size === 0) return []
  const index = indexDe(repertoire)
  const plein = (mot: string) => pleins.has(mot) || (mot.endsWith('s') && pleins.has(mot.slice(0, -1)))
  const lus = new Set<string>()
  for (const texte of textes(valeur, clesDuCode)) {
    for (const suite of lectures(texte)) {
      const { mots: lesMots, source, debuts, fins } = suite
      const abri = abrites(lesMots, index)
      const lire = (premier: number, dernier: number) => {
        if (!dansUnPassage(source, debuts[premier], fins[dernier], admis)) lus.add(source.slice(debuts[premier], fins[dernier]))
      }
      for (const [i, mot] of lesMots.entries()) {
        if (abri[i]) continue
        if (plein(mot)) lire(i, i)
        const morcele = enMorceaux(suite, i, abri, (recolle) => (plein(recolle) ? recolle : undefined))
        if (morcele?.admis && !prenomPuisMotsOutils(suite, i, morcele.dernier)) lire(i, morcele.dernier)
      }
      const roles = lesMots.flatMap((mot, i) => (ROLES_DE_PSEUDONYME.has(mot) && NUMERO_DE_PSEUDONYME.test(source.slice(fins[i], fins[i] + 6)) ? [i] : []))
      if (roles.length === 0) continue
      for (const { debut, fin, ecrit } of neutresEcrits(suite, abri, neutres)) if (enCorps(ecrit) && neutreColle(suite, debut, fin, roles)) lire(debut, fin)
    }
  }
  return [...lus]
}

/**
 * R1 : mots neutres (`neutresDesFiches`) qui se lisent encore dans `valeur`, sous chacune des lectures du contrôle final,
 * hors d'un nom protégé et d'un passage tranché « Mot ordinaire » (`admis`) ; tels qu'ils sont écrits.
 */
export function neutresLisibles(repertoire: RepertoireNoms, valeur: unknown, neutres: ReadonlyMap<string, boolean>, { clesDuCode = AUCUNE_CLE, admis = AUCUNE_CLE }: OptionsControle = {}): string[] {
  if (neutres.size === 0) return []
  const index = indexDe(repertoire)
  const lus = new Set<string>()
  for (const texte of textes(valeur, clesDuCode)) {
    for (const suite of lectures(texte)) {
      for (const { debut, fin, forme, ecrit } of neutresEcrits(suite, abrites(suite.mots, index), neutres)) {
        const auMilieu = !enCapitales(ecrit) && (suite.traits[debut] & (MAJUSCULE | APRES_ESPACE)) === (MAJUSCULE | APRES_ESPACE)
        const marque = neutres.get(forme) === false && neutres.get(ecrit.toLowerCase()) !== true ? auMilieu : !enCorps(ecrit) || (accentue(ecrit) && !MAJUSCULE_EXIGEE.has(forme))
        if (marque && !dansUnPassage(suite.source, suite.debuts[debut], suite.fins[fin], admis)) lus.add(ecrit)
      }
    }
  }
  return [...lus]
}

/** Vrai si `debut`-`fin` tient dans l'un de ces passages, écrit là tel quel et collé à aucune lettre. */
function dansUnPassage(source: string, debut: number, fin: number, passages: ReadonlySet<string>): boolean {
  const lettre = /[\p{L}\p{M}]/u
  for (const passage of passages) {
    for (let i = source.indexOf(passage, Math.max(0, fin - passage.length)); i >= 0 && i <= debut; i = source.indexOf(passage, i + 1)) {
      if (!lettre.test(source[i - 1] ?? '') && !lettre.test(source[i + passage.length] ?? '')) return true
    }
  }
  return false
}
