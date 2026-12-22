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
 * casse ; entités HTML, avec ou sans point-virgule ; échappements écrits en clair ; texte UTF-8 mal décodé, « TrÃ©… » ;
 * accent posé à côté de sa lettre par un PDF) ; balises et commentaires HTML remplacés par une espace, retirés sans
 * espace (« Ker<b>valiec</b> »), ou gardés (« <Kervaliec> ») ; avec et sans les points
 * collés entre deux lettres ; avec et sans la césure d'une fin de ligne. Chaque lecture est réduite à une suite de mots
 * repliés (minuscules, sans accents, ligatures dépliées, caractères invisibles retirés), une fois coupée à la majuscule
 * d'un mot collé (« FactureKervaliec ») et une fois sans coupe (« KErvaliec », « McDonald »). Tout ce qui n'est pas une
 * lettre sépare deux mots. Sur chaque suite :
 * - « mot » : un mot d'un nom connu qui bloque seul (cf. ci-dessous) ; aussi au pluriel (« les Kervaliecs ») ;
 * - « suite » : deux mots voisins d'un même nom, dans n'importe quel ordre, même si aucun ne bloque seul : deux mots
 *   pleins ; un mot plein et, pour une personne, le mot neutre qui peut être son nom de famille (« Pierre Le » de
 *   « Jean-Pierre Le ») ; un mot plein et, pour une société, un de ses mots de métier (« Hall Propreté ») ; le nom
 *   entier d'une fiche, mot à mot, sauf dans un nom protégé cité tel qu'il est enregistré ;
 * - « collé » : un mot fait de plusieurs mots d'un même nom collés (« ondinekervaliec », « leminh »), ou de l'initiale
 *   d'un mot du nom collée à un autre de ses mots (« okervaliec ») ; à l'inverse, un mot qui bloque seul écrit en deux
 *   à quatre morceaux voisins (« Le Goff » pour « Legoff », « L'Hostis », « Lozac'h », « De La Fontaine », « Ker-valiec »,
 *   « Kerva⏎liec ») ou épelé (« K-e-r-v… ») — sauf si tous les morceaux sont des mots-outils (« si mon ») ;
 * - « prénom » : un prénom courant d'un nom connu, seul. Signalé pour la mesure, il NE bloque PAS (point à valider).
 *
 * Mots qui bloquent seuls, par nom (`construire`) :
 * - fiche d'une PERSONNE (copropriétaire, contact avec civilité, nom de l'écran ou du contexte ; aussi un prestataire
 *   enregistré sans forme juridique ni mot de métier, « Yann Trevoux ») : tout mot propre, y compris un mot de métier
 *   (« Charpentier », « Jardin », « France ») ; un prénom courant seulement s'il est désigné comme nom de famille — écrit
 *   en capitales à côté d'un mot qui ne l'est pas (« MARTIN Paul »), ou, à défaut, dernier mot du nom (« Roy Martin »,
 *   « Nathalie Martin », « Michel Simon » : « Nathalie » et « Michel » restent des prénoms) ;
 * - fiche d'une SOCIÉTÉ (forme juridique, ou prestataire dont le nom porte un mot de métier) : son mot propre quand elle
 *   n'en a qu'un, prénoms courants et mots de métier non comptés (« Brumaire » d'« Atelier Brumaire SARL », « Lozach » de
 *   « Jean Lozach Couvreur ») ; si elle n'a aucun mot propre, son dernier prénom (« Martin » de « Paul Martin SARL ») ;
 * - source « nom complet seulement » (payeur d'un relevé, libellé de compte, contact sans civilité) : son seul mot non
 *   neutre s'il suit une forme juridique ou une mention de tête (« Succession Tréguidel ») ; sinon aucun. Une telle
 *   source ne change jamais le statut d'un mot d'une fiche (« M LEROY PIERRE » ne fait pas bloquer « pierre »).
 * Ne bloquent jamais seuls : les mots neutres (particules, articles, formes juridiques, civilités, mots-outils), les
 * prénoms courants non désignés, les mots de métier d'une société. Est signalé pour la mesure sans bloquer
 * (`secondaire`) : un mot propre d'une société qui en a plusieurs (« Hall » de « Net Hall Propreté ») ou d'une source
 * « nom complet seulement » ; il en faut deux voisins, ou une civilité ou une forme juridique juste avant.
 * Un nom protégé cité en entier (copropriété avec ou sans « Résidence », son mot composé, ville, tribunal) n'est pas lu.
 *
 * Ce que ce contrôle ne voit pas (limites écrites dans docs/administrateur-judiciaire/README.md) : un nom collé en
 * minuscules à un mot étranger au nom (« facturekervaliec »), un nom écrit avec une lettre en trop, en moins ou d'un
 * autre alphabet, une initiale devant un nom de famille neutre (« J.-P. Le »), un nom absent de la base, et la pièce
 * jointe elle-même. Les noms de champ écrits par le code (`clesDuCode`) ne sont pas lus comme des textes.
 */
import { MOTS_DE_METIER, MOTS_OUTILS, PRENOMS_COURANTS } from '@/lib/administrateur-judiciaire/ia/mots-courants'
import { FORMES_JURIDIQUES, MOTS_NEUTRES, type RepertoireNoms } from '@/lib/administrateur-judiciaire/ia/pseudonymes'

export interface MotEnCause {
  /** Mot tel qu'il est enregistré dans la base (« Kervaliec »), ou les deux mots d'une suite (« Anne Le »). */
  mot: string
  regle: 'mot' | 'suite' | 'collé' | 'prénom'
  /**
   * Règle « mot » seulement : vrai si ce mot n'est porté que par des sociétés à plusieurs mots propres ou par des
   * sources « nom complet seulement ». Signalé pour la mesure, il NE bloque PAS seul (point à valider).
   */
  secondaire?: true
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
/** Balise, ou commentaire HTML (« Ker<!-- -->valiec »). */
const BALISE = /<!--[^>]{0,500}>|<\/?[a-zA-Z][^<>]{0,200}>/g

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
    .replaceAll(/\\u\{?([0-9a-fA-F]{4,6})\}?/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    .replaceAll(/\\x([0-9a-fA-F]{2})/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    .replaceAll(/%u([0-9a-fA-F]{4})/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    .replaceAll(/\\[nrt]/g, ' ')
    .replaceAll(/=\r?\n/g, '')
    .replaceAll(/(?:=[0-9A-Fa-f]{2})+/g, (suite) => octets(suite, '='))
    .replaceAll(/(?:%[0-9a-fA-F]{2})+/g, (suite) => octets(suite, '%'))
    .replaceAll(MAL_DECODE, redecoder)
    .replaceAll(/&amp;/gi, '&')
    .replaceAll(/&#(\d{1,7});?/g, (_brut, decimal: string) => pointDeCode(Number(decimal)))
    .replaceAll(/&#[xX]([0-9a-fA-F]{1,6});?/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    .replaceAll(/&(?:shy|zwnj|zwj|lrm|rlm);/gi, '')
    .replaceAll(/&([a-zA-Z])(?:acute|grave|circ|uml|cedil|tilde|ring|slash|caron);?/g, '$1')
    .replaceAll(ACCENT_A_COTE, '')
    .replaceAll(/&(oe|ae|sz)lig;/gi, (_brut, lettres: string) => (lettres.toLowerCase() === 'sz' ? 'ss' : lettres))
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

/** Mot replié : minuscules, sans accents, ligatures dépliées. */
const replier = (mot: string): string =>
  mot
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll('æ', 'ae')
    .replaceAll('ß', 'ss')
    .replaceAll('ı', 'i')

/** Mot écrit : suite de lettres latines (avec leurs marques), ou suite de lettres d'une autre écriture. */
const MOT_ECRIT = /(?:\p{Script=Latin}\p{M}*)+|(?:[^\P{L}\p{Script=Latin}]\p{M}*)+/gu
/** Frontière d'un mot collé : minuscule puis majuscule (« FactureKervaliec »), sigle puis mot (« PDFKervaliec »). */
const MAJUSCULE_INTERIEURE = /(\p{Ll}\p{M}*)(?=\p{Lu})|(\p{Lu}\p{M}*)(?=\p{Lu}\p{M}*\p{Ll})/gu
/** Au-delà, les morceaux d'un mot collé ne sont plus recollés entre eux (coût quadratique). */
const MORCEAUX_MAX = 8

interface Decoupe {
  /** Mots repliés, coupés à la majuscule d'un mot collé (« FactureKervaliec » → « facture », « kervaliec »). */
  coupes: string[]
  /** Mots repliés, sans coupe (« KErvaliec » → « kervaliec », « McDonald » → « mcdonald »). */
  entiers: string[]
  /** Morceaux voisins d'un mot collé, recollés (« FactureMcDonald » → « mcdonald ») : lus un à un. */
  recolles: string[]
}

/** Mot écrit → sa forme repliée et ses morceaux : un même mot revient sans cesse d'une lecture à l'autre, il n'est replié qu'une fois par contrôle. */
type MotsReplies = Map<string, { entier: string; morceaux: string[] }>

function replierMot(ecrit: string, replies: MotsReplies): { entier: string; morceaux: string[] } {
  const connu = replies.get(ecrit)
  if (connu) return connu
  const entier = replier(ecrit)
  const neuf = { entier, morceaux: entier ? ecrit.replaceAll(MAJUSCULE_INTERIEURE, '$1$2 ').split(' ').map(replier).filter(Boolean) : [] }
  replies.set(ecrit, neuf)
  return neuf
}

function decouper(texte: string, replies: MotsReplies = new Map()): Decoupe {
  const decoupe: Decoupe = { coupes: [], entiers: [], recolles: [] }
  for (const ecrit of texte.replaceAll(/\p{Cf}/gu, '').normalize('NFKC').match(MOT_ECRIT) ?? []) {
    const { entier, morceaux } = replierMot(ecrit, replies)
    if (!entier) continue
    decoupe.entiers.push(entier)
    decoupe.coupes.push(...morceaux)
    if (morceaux.length < 3 || morceaux.length > MORCEAUX_MAX) continue
    for (let debut = 0; debut < morceaux.length - 1; debut++) {
      for (let fin = debut + 2; fin <= morceaux.length; fin++) {
        if (fin - debut < morceaux.length) decoupe.recolles.push(morceaux.slice(debut, fin).join(''))
      }
    }
  }
  return decoupe
}

/** Mots repliés d'un texte, sans coupe à la majuscule. */
const motsDe = (texte: string): string[] => decouper(texte).entiers

/** Point entre deux lettres (« S.C.I », « jean.duffour »), hors extension d'un fichier : retiré dans une lecture de plus, où un sigle pointé se lit collé. */
const POINT_ENTRE_LETTRES = /(?<=\p{L})\.(?=\p{L})(?!(?:pdf|png|jpe?g|webp)(?!\p{L}))/giu
/** Mot coupé en fin de ligne (« Ker-⏎valiec », « KER-⏎VALIEC ») : recollé dans une lecture de plus. */
const CESURE = /(\p{L})[-\u2010\u2011]\r?\n\s*(?=\p{L})/gu

/**
 * Textes à lire pour un texte donné, sans doublon : brut et décodé à fond ; pour chacun, balises remplacées par une
 * espace, retirées sans espace, et gardées ; pour chacun de ceux-là, avec et sans points collés, avec et sans césure.
 */
function textesLus(texte: string): Set<string> {
  const brut = texte.replaceAll(JETON_MASQUE, ' ')
  const lus = new Set<string>()
  for (const base of new Set([brut, decoderAFond(brut)])) {
    const formes = base.includes('<') ? [base.replaceAll(BALISE, ' '), base.replaceAll(BALISE, ''), base] : [base]
    for (const forme of formes) lus.add(forme).add(forme.replaceAll(POINT_ENTRE_LETTRES, ''))
  }
  for (const lu of [...lus]) lus.add(lu.replaceAll(CESURE, '$1'))
  return lus
}

/**
 * Suites de mots d'un texte : chaque lecture, coupée à la majuscule puis sans coupe (si elle diffère) ; chaque morceau
 * recollé d'un mot collé forme une suite d'un seul mot.
 */
function lectures(texte: string, replies: MotsReplies = new Map()): string[][] {
  const suites: string[][] = []
  // Plusieurs lectures donnent souvent la même suite de mots : elle n'est lue qu'une fois.
  const vues = new Set<string>()
  const ajouter = (mots: string[]) => {
    const cle = mots.join(' ')
    if (vues.has(cle)) return
    vues.add(cle)
    suites.push(mots)
  }
  for (const lu of textesLus(texte)) {
    const { coupes, entiers, recolles } = decouper(lu, replies)
    ajouter(coupes)
    // La coupe n'ajoute que des frontières : même nombre de mots, mêmes mots.
    if (entiers.length !== coupes.length) ajouter(entiers)
    for (const recolle of recolles) ajouter([recolle])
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
  /** Mots distincts de chaque nom, initiales comprises, pour lire un mot collé ; `plein` : ni neutre ni lettre seule. */
  motsDuNom: Array<Array<{ mot: string; plein: boolean }>>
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

/**
 * Prénoms courants d'une fiche de personne à tenir pour son nom de famille : celui qui est écrit en capitales à côté
 * d'un mot qui ne l'est pas (« MARTIN Paul ») ; à défaut, celui qui est le dernier mot du nom (« Roy Martin »,
 * « Nathalie Martin », « Michel Simon » : un nom s'enregistre « Prénom Nom »). L'autre prénom reste un prénom : il ne
 * bloque que par la règle des deux mots (reprise n° 2 du 22/12/2026 : « Cordialement, Nathalie » était refusé).
 */
function prenomsNomsDeFamille(mots: readonly MotEcrit[], prenoms: readonly MotEcrit[], propres: readonly MotEcrit[]): Set<string> {
  const pleins = [...prenoms, ...propres]
  const capitales = pleins.filter(({ affiche }) => enCapitales(affiche))
  if (capitales.length > 0 && capitales.length < pleins.length) return new Set(prenoms.filter(({ affiche }) => enCapitales(affiche)).map(({ mot }) => mot))
  const dernier = mots.at(-1)?.mot
  return new Set(prenoms.filter(({ mot }) => mot === dernier).map(({ mot }) => mot))
}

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

function construire(repertoire: RepertoireNoms): Index {
  const { source, imposes } = repertoire
  // Fiches (copropriétaires, prestataires, identités) et noms de l'écran d'abord ; puis les sources « nom complet
  // seulement » (payeur d'un relevé, libellé de compte, contact sans civilité), dont un mot ne bloque jamais seul.
  const fiches = [...source.coproprietaires, ...source.prestataires, ...source.personnes, ...imposes.map(({ nom }) => nom)]
  const noms = [...fiches, ...source.complets.map(({ nom }) => nom)]
  const prestataires = new Set([...source.prestataires, ...imposes.filter(({ role }) => role === 'Prestataire').map(({ nom }) => nom)])
  const index: Index = { mots: new Map(), suites: new Map(), motsDuNom: [], entiers: new Map(), proteges: new Map() }
  for (const [rang, nom] of noms.entries()) {
    const ecrits = motsDuNom(nom)
    const mots = ecrits.filter(({ mot }, i) => ecrits.findIndex((autre) => autre.mot === mot) === i)
    const fiche = rang < fiches.length
    const societe = mots.some(({ mot }) => FORMES_JURIDIQUES.has(mot)) || (prestataires.has(nom) && mots.some(({ mot }) => MOTS_DE_METIER.has(mot) || MARQUES_DE_SOCIETE.has(mot)))
    const personne = fiche && !societe
    // Pour une personne, un mot de métier est un nom de famille comme un autre (« Charpentier », « Jardin », « France »).
    const poids = (mot: string): Poids => (personne && poidsDe(mot) === 'métier' ? 'propre' : poidsDe(mot))
    const propres = mots.filter(({ mot }) => poids(mot) === 'propre')
    const prenoms = mots.filter(({ mot }) => poids(mot) === 'prénom')
    const pleins = [...propres, ...prenoms]
    const numero = index.motsDuNom.push(mots.map(({ mot }) => ({ mot, plein: pleins.some((plein) => plein.mot === mot) }))) - 1
    const [entier] = lectures(nom)
    if (entier.length >= 2 && pleins.length > 0) index.entiers.set(entier[0], [...(index.entiers.get(entier[0]) ?? []), { mots: entier, affiche: nom.trim() }])
    // Mots qui bloquent seuls pour ce nom (cf. en-tête).
    let seuls: Set<string>
    if (personne) seuls = new Set([...propres.map(({ mot }) => mot), ...prenomsNomsDeFamille(ecrits, prenoms, propres)])
    else if (fiche) {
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
    // Suites : deux mots pleins du nom ; si le nom n'en a qu'un, ce mot et chacun de ses autres mots (« Anne Le »).
    // S'il en a plusieurs : pour une personne, chacun avec le mot neutre qui peut être son nom de famille (« Pierre Le »
    // de « Jean-Pierre Le ») ; pour une société ou un libellé, chacun avec ses mots de métier (« Hall Propreté »).
    let voisins: MotEcrit[]
    if (pleins.length === 1) voisins = mots.filter(({ mot }) => mot.length >= 2)
    else if (personne) voisins = [...pleins, ...nomsDeFamilleNeutres(ecrits, poids)]
    else voisins = [...pleins, ...mots.filter(({ mot }) => poids(mot) === 'métier')]
    for (const a of pleins) {
      for (const b of voisins) {
        if (a.mot === b.mot) continue
        index.suites.set(`${a.mot} ${b.mot}`, `${a.affiche} ${b.affiche}`)
        index.suites.set(`${b.mot} ${a.mot}`, `${b.affiche} ${a.affiche}`)
      }
    }
  }
  for (const protege of source.proteges) {
    const [suite] = lectures(protege)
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

/** Index par répertoire : construit à la première lecture, oublié avec le répertoire. Jamais sérialisé. */
const INDEX = new WeakMap<RepertoireNoms, Index>()

function indexDe(repertoire: RepertoireNoms): Index {
  const connu = INDEX.get(repertoire)
  if (connu) return connu
  const neuf = construire(repertoire)
  INDEX.set(repertoire, neuf)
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

/** Mot inconnu fait de mots d'un même nom collés, ou de l'initiale d'un mot du nom collée à un autre ; rend la graphie à citer. */
function colle(mot: string, index: Index): string | null {
  const essayes = new Set<number>()
  for (let coupe = 1; coupe <= mot.length - 1; coupe++) {
    const tete = index.mots.get(mot.slice(0, coupe))
    if (!tete) continue
    for (const numero of tete.noms) {
      if (essayes.has(numero)) continue
      essayes.add(numero)
      if (faitDeMots(mot, index.motsDuNom[numero])) return tete.affiche
    }
  }
  const suite = mot.slice(1)
  const reste = suite.length >= LONGUEUR_MIN_APRES_INITIALE ? index.mots.get(suite) : undefined
  if (reste && (reste.seul || reste.propre)) {
    const initiale = [...reste.noms].some((numero) => index.motsDuNom[numero].some((autre) => autre.mot !== suite && autre.mot.startsWith(mot[0])))
    if (initiale) return reste.affiche
  }
  return null
}

/** Morceaux voisins recollés au plus pour y lire un nom écrit en morceaux (« De La Fontaine ») ; lettres seules : un nom épelé. */
const MORCEAUX_ECRITS_MAX = 4
const LETTRES_EPELEES_MAX = 30

/**
 * Nom de famille enregistré en un mot et écrit en morceaux à partir de `debut` (« Le Goff », « L'Hostis », « Lozac'h »,
 * « Mc Donald », « Ker-⏎valiec », « K-e-r-v… ») : les morceaux recollés égalent un mot qui bloque seul. Des morceaux qui
 * sont tous des mots-outils (« si mon ») ne sont pas un nom ; un morceau à l'abri d'un nom protégé arrête la lecture.
 */
function enMorceaux(mots: readonly string[], debut: number, abri: readonly number[], index: Index): string | null {
  let recolle = mots[debut]
  let epele = recolle.length === 1
  let plein = poidsDe(recolle) !== 'neutre'
  for (let k = 1; debut + k < mots.length && k < (epele ? LETTRES_EPELEES_MAX : MORCEAUX_ECRITS_MAX); k++) {
    const morceau = mots[debut + k]
    if (abri[debut + k]) return null
    recolle += morceau
    epele &&= morceau.length === 1
    plein ||= poidsDe(morceau) !== 'neutre'
    const connu = index.mots.get(recolle)
    if (connu?.seul && (plein || epele)) return connu.affiche
  }
  return null
}

function lire(mots: readonly string[], index: Index, trouves: Map<string, MotEnCause>): void {
  const abri = abrites(mots, index)
  const signaler = (mot: string, regle: MotEnCause['regle'], secondaire = false) => {
    if (!trouves.has(`${regle} ${mot}`)) trouves.set(`${regle} ${mot}`, secondaire ? { mot, regle, secondaire } : { mot, regle })
  }
  for (const [i, mot] of mots.entries()) {
    // Nom entier d'une fiche : lu même dans une forme dérivée d'un nom protégé (« jean, moulin »), pas dans le nom protégé
    // cité tel qu'il est enregistré (« Résidence Jean Moulin »).
    const entier = index.entiers.get(mot)?.find((nom) => nom.mots.every((m, j) => mots[i + j] === m) && !nom.mots.every((_m, j) => abri[i + j] === 2))
    if (entier) signaler(entier.affiche, 'suite')
    const connu = index.mots.get(mot)
    const suite = i > 0 && !(abri[i] && abri[i - 1]) ? index.suites.get(`${mots[i - 1]} ${mot}`) : undefined
    if (suite) signaler(suite, 'suite')
    if (abri[i]) continue
    const morcele = enMorceaux(mots, i, abri, index)
    if (morcele) signaler(morcele, 'collé')
    if (connu?.seul) signaler(connu.affiche, 'mot')
    // Après une civilité ou une forme juridique, le mot désigne quelqu'un : il bloque, d'où qu'il vienne.
    else if (connu?.propre) signaler(connu.affiche, 'mot', !(i > 0 && TITRES_LUS.has(mots[i - 1])))
    else if (connu?.prenom) signaler(connu.affiche, 'prénom')
    else if (!connu && mot.length >= 4) {
      const singulier = mot.endsWith('s') ? index.mots.get(mot.slice(0, -1)) : undefined
      if (singulier?.seul) signaler(singulier.affiche, 'mot')
      else {
        const tete = colle(mot, index)
        if (tete) signaler(tete, 'collé')
      }
    }
  }
}

/** Chaînes et clés d'objet d'une valeur JSON, jusqu'à la profondeur maximale ; une clé écrite par le code n'est pas lue. */
function* textes(valeur: unknown, clesDuCode: ReadonlySet<string>, profondeur = 0): Generator<string> {
  if (typeof valeur === 'string') yield valeur
  else if (typeof valeur === 'object' && valeur !== null && profondeur < PROFONDEUR_MAX) {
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
}

const AUCUNE_CLE: ReadonlySet<string> = new Set()

/**
 * Ce qui, dans `valeur` (corps prêt à partir), ressemble encore à un nom du répertoire : dans l'ordre de lecture, sans
 * doublon. Vide : rien à signaler. L'appelant refuse l'envoi dès qu'un signalement bloque (`bloque`).
 */
export function motsEnCause(repertoire: RepertoireNoms, valeur: unknown, { clesDuCode = AUCUNE_CLE }: OptionsControle = {}): MotEnCause[] {
  const index = indexDe(repertoire)
  const trouves = new Map<string, MotEnCause>()
  const replies: MotsReplies = new Map()
  for (const texte of textes(valeur, clesDuCode)) {
    for (const mots of lectures(texte, replies)) lire(mots, index, trouves)
  }
  return [...trouves.values()]
}
