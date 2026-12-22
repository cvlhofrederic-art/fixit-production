/**
 * Contrôle final de l'envoi à l'IA (décision du 19/12/2026, « bloquer si doute »). Le remplacement (ia/pseudonymes.ts)
 * ne pose un pseudonyme que sur les formes sûres d'un nom ; ce contrôle relit ensuite TOUT ce qui partirait (chaque
 * chaîne et chaque clé d'objet du corps traité) et signale ce qui ressemble encore à un nom connu. Il ne réécrit rien :
 * la couche d'envoi (ia/envoi-ia.ts) refuse l'envoi avant tout appel réseau.
 *
 * Lecture volontairement indépendante du remplacement (aucune expression partagée) : le texte est décodé (octets d'une
 * adresse web, entités HTML, échappements écrits en clair), ses balises retirées, puis réduit à une suite de mots
 * repliés (minuscules, sans accents, ligatures dépliées, caractères invisibles retirés, coupe à la majuscule d'un mot
 * collé). Tout ce qui n'est pas une lettre sépare deux mots. Sur cette suite :
 * - « mot » : un mot distinctif d'un nom connu — tout mot propre du nom d'une personne (nom de famille, prénom rare),
 *   et le mot propre d'une raison sociale quand elle n'en a qu'un (« Brumaire » d'« Atelier Brumaire SARL ») ;
 * - « suite » : deux mots voisins d'un même nom, dans n'importe quel ordre, même si aucun ne bloque seul ; le nom
 *   entier d'une fiche, mot à mot, même dans un nom protégé ;
 * - « collé » : un mot fait de plusieurs mots d'un même nom collés (« ondinekervaliec », « leminh ») ;
 * - « prénom » : un prénom courant d'un nom connu, seul. Signalé pour la mesure, il NE bloque PAS (point à valider).
 * Ne bloquent pas seuls : les mots neutres (particules, articles, formes juridiques, civilités, mots-outils, mots de
 * métier d'une raison sociale : « plomberie », « atelier ») et les prénoms courants. Ne bloque pas seul non plus, mais
 * est signalé pour la mesure (`secondaire`) : un mot d'une raison sociale qui a plusieurs mots propres (« Hall » de
 * « Net Hall Propreté », « Vue » de « SCI Belle Vue »), ou d'un nom lu dans une source « nom complet seulement » sans
 * forme juridique ni mention de tête (payeur d'un relevé « TOTAL » ou « TREVOUX YANNIG », contact « Accueil ») : rien
 * ne dit lequel de ses mots est un mot ordinaire. Il en faut deux voisins, ou une civilité ou une forme juridique juste
 * avant. Un nom protégé cité en entier (copropriété avec ou sans « Résidence », son mot composé, ville, tribunal)
 * n'est pas lu : il part de toute façon dans les champs envoyés tels quels.
 *
 * Ce que ce contrôle ne voit pas (limites écrites dans docs/administrateur-judiciaire/README.md) : un nom collé en
 * minuscules à un mot étranger au nom (« facturekervaliec »), un nom épelé lettre à lettre, un nom écrit avec des
 * lettres d'un autre alphabet, un nom absent de la base, et la pièce jointe elle-même.
 */
import { FORMES_JURIDIQUES, MOTS_NEUTRES, type RepertoireNoms } from '@/lib/administrateur-judiciaire/ia/pseudonymes'

export interface MotEnCause {
  /** Mot tel qu'il est enregistré dans la base (« Kervaliec »), ou les deux mots d'une suite (« Anne Le »). */
  mot: string
  regle: 'mot' | 'suite' | 'collé' | 'prénom'
  /**
   * Règle « mot » seulement : vrai si ce mot n'est porté que par des raisons sociales à plusieurs mots propres ou par
   * des sources « nom complet seulement ». Signalé pour la mesure, il NE bloque PAS seul (point à valider).
   */
  secondaire?: true
}

/** Vrai si ce signalement refuse l'envoi : tout, sauf un prénom courant ou un mot « secondaire », cités seuls. */
export const bloque = ({ regle, secondaire }: MotEnCause): boolean => regle !== 'prénom' && !secondaire

/**
 * Prénoms courants (forme repliée) : seuls, ils ne désignent personne (« Jean a appelé », « une pierre », « un jean »).
 * Plusieurs sont aussi des noms de famille répandus (« Martin », « Bernard ») : seuls, ils ne bloquent pas non plus.
 */
const PRENOMS_COURANTS: ReadonlySet<string> = new Set(
  `jean pierre marie michel andre philippe rene louis alain jacques bernard marcel daniel roger robert paul claude christian henri georges nicolas
  francois patrick gerard christophe joseph julien maurice laurent frederic eric david stephane pascal sebastien alexandre thierry olivier thomas antoine
  raymond guy dominique charles didier marc vincent yves guillaume bruno serge maxime lucien emile albert francis jerome kevin romain anthony lucas hugo leo
  gabriel raphael arthur nathan enzo adam jules ethan noah theo mathieu matthieu benjamin clement quentin florian jeremy cedric fabrice franck gilles herve
  martin simon victor xavier yann loic denis remi remy gaston fernand leon jeanne francoise monique catherine nathalie isabelle jacqueline anne sylvie martine
  madeleine nicole suzanne helene christine marguerite denise louise christiane yvonne valerie sophie sandrine stephanie celine veronique chantal renee simone
  germaine julie patricia paulette annie camille lea emma chloe manon sarah laura pauline marion claire lucie charlotte alice juliette ines lina jade rose anna
  eva elodie aurelie emilie caroline virginie laurence brigitte odette michele michelle josette colette genevieve therese agnes cecile karine corinne laetitia
  melanie amelie audrey mathilde margaux clara zoe lola elise lucienne andree marcelle georgette henriette josephine`.split(/\s+/),
)

/**
 * Mots de métier et mots génériques d'une raison sociale (forme repliée) : du texte ordinaire, même à deux (« sécurité
 * incendie », « plomberie chauffage »). Neutres : ils ne comptent que voisins du seul mot propre d'un nom.
 */
const MOTS_DE_METIER: ReadonlySet<string> = new Set(
  `atelier ateliers entreprise entreprises ets etablissement etablissements groupe cabinet agence service services plomberie plombier chauffage chauffagiste
  toiture toitures couverture couvreur electricite electricien maconnerie macon menuiserie menuisier peinture peintre serrurerie serrurier vitrerie vitrier
  nettoyage proprete ascenseur ascenseurs jardin jardins espaces verts paysage paysagiste batiment batiments travaux renovation construction constructions
  isolation etancheite ravalement facade facades carrelage platrerie charpente charpentier zinguerie sanitaire sanitaires climatisation depannage maintenance
  entretien securite incendie assurance assurances immobilier immobiliere syndic gestion expertise expertises conseil conseils diagnostic diagnostics geometre
  architecte architecture avocat avocats notaire notaires huissier etude banque credit mutuelle caisse energie energies eau eaux gaz telecom france ouest est
  nord sud bretagne atlantique habitat confort pro plus express general generale technique techniques solutions concept design multiservices compagnie
  international europe national regional`.split(/\s+/),
)

/** Mots-outils du français : un nom de famille qui en est un (« Ou », « On ») ne bloque que par la règle des deux mots. */
const MOTS_OUTILS: ReadonlySet<string> = new Set(
  `un une au aux en a on il elle ils elles ne pas que qui quoi sa son ses ce cet cette ces se si ou par pour sur sous dans avec sans est sont ont
  mais donc or ni car je tu nous vous me te lui leur leurs mon ma mes ton ta tes notre votre nos vos tout tous toute toutes plus moins tres bien`.split(/\s+/),
)

/** Mot générique en tête du nom d'une copropriété : elle se cite aussi sans lui (« aux Tilleuls »). */
const TETES_DE_COPROPRIETE: ReadonlySet<string> = new Set(['residence', 'immeuble', 'copropriete', 'sdc', 'syndicat', 'domaine', 'villa'])

const PROFONDEUR_MAX = 50
/** Jeton d'une donnée déjà masquée (« <email:3edf9a01> ») : ses chiffres hexadécimaux ne sont pas des mots. */
const JETON_MASQUE = /<(?:email|phone|iban|address):[a-f0-9]{8}>/g
const BALISE = /<\/?[a-zA-Z][^<>]{0,200}>/g
/** Mot : suite de lettres latines, ou suite de lettres d'une autre écriture (elle sépare deux mots latins). */
const MOT = /\p{Script=Latin}+|[^\P{L}\p{Script=Latin}]+/gu

const pointDeCode = (code: number): string => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ')

/** Octets d'une adresse web, entités HTML et échappements écrits en clair, lus comme le caractère qu'ils représentent. */
function decoder(texte: string): string {
  return texte
    .replaceAll(/\\u\{?([0-9a-fA-F]{4,6})\}?/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    .replaceAll(/\\[nrt]/g, ' ')
    .replaceAll(/(?:%[0-9a-fA-F]{2})+/g, (octets) => {
      try {
        return decodeURIComponent(octets)
      } catch {
        // Suite d'octets qui n'est pas de l'UTF-8 : un séparateur.
        return ' '
      }
    })
    .replaceAll(/&#(\d{1,7});/g, (_brut, decimal: string) => pointDeCode(Number(decimal)))
    .replaceAll(/&#[xX]([0-9a-fA-F]{1,6});/g, (_brut, hexa: string) => pointDeCode(Number.parseInt(hexa, 16)))
    .replaceAll(/&([a-zA-Z])(?:acute|grave|circ|uml|cedil|tilde|ring|slash|caron);/g, '$1')
    .replaceAll(/&(oe|ae|sz)lig;/gi, (_brut, lettres: string) => (lettres.toLowerCase() === 'sz' ? 'ss' : lettres))
    .replaceAll(/&[a-zA-Z][a-zA-Z0-9]{1,30};/g, ' ')
}

/** Mots repliés d'un texte déjà décodé. */
function motsDe(texte: string): string[] {
  const replie = texte
    .replaceAll(/\p{Cf}/gu, '')
    .normalize('NFKC')
    // Mot coupé en fin de ligne (« Ker-⏎valiec »), puis mot collé coupé à sa majuscule (« FactureKervaliec »).
    .replaceAll(/(\p{L})[-\u2010\u2011]\r?\n\s*(?=\p{Ll})/gu, '$1')
    .replaceAll(/(\p{Ll})(?=\p{Lu})|(\p{Lu})(?=\p{Lu}\p{Ll})/gu, '$1$2 ')
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll('æ', 'ae')
    .replaceAll('ß', 'ss')
  return replie.match(MOT) ?? []
}

/** Point entre deux lettres (« S.C.I », « jean.duffour »), hors extension d'un fichier : retiré dans une lecture de plus, où un sigle pointé se lit collé. */
const POINT_ENTRE_LETTRES = /(?<=\p{L})\.(?=\p{L})(?!(?:pdf|png|jpe?g|webp)(?!\p{L}))/giu

/**
 * Lectures d'un texte : décodé deux fois (« %2520 »), balises retirées ; s'il porte une balise, aussi balises gardées
 * (« <Kervaliec> ») ; s'il porte un point entre deux lettres, aussi sans ces points (« S.C.IPRADIGOU » → « scipradigou »).
 */
function lectures(texte: string): string[][] {
  const decode = decoder(decoder(texte.replaceAll(JETON_MASQUE, ' ')))
  const sansBalises = decode.replaceAll(BALISE, ' ')
  const sansPoints = sansBalises.replaceAll(POINT_ENTRE_LETTRES, '')
  return [motsDe(sansBalises), ...(sansBalises === decode ? [] : [motsDe(decode)]), ...(sansPoints === sansBalises ? [] : [motsDe(sansPoints)])]
}

type Poids = 'neutre' | 'faible' | 'distinctif'

function poidsDe(mot: string): Poids {
  if (mot.length < 2 || MOTS_NEUTRES.has(mot) || MOTS_OUTILS.has(mot) || MOTS_DE_METIER.has(mot)) return 'neutre'
  return PRENOMS_COURANTS.has(mot) ? 'faible' : 'distinctif'
}

interface MotConnu {
  /** Graphie enregistrée (« Kervaliec »). */
  affiche: string
  poids: Poids
  /** Noms qui portent ce mot. */
  noms: Set<number>
  /** Bloque seul : porté par une personne, ou seul mot propre d'une raison sociale. */
  seul: boolean
}

interface Index {
  mots: Map<string, MotConnu>
  /** « mot voisin » → graphie des deux mots : suites de deux mots d'un même nom qui bloquent. */
  suites: Map<string, string>
  /** Mots de chaque nom, initiales comprises, pour lire un mot collé. */
  motsDuNom: string[][]
  /** Premier mot d'un nom → ce nom en entier, mot à mot (deux mots au moins) : lu même dans un nom protégé. */
  entiers: Map<string, Array<{ mots: string[]; affiche: string }>>
  /** Premier mot d'un nom protégé → suites de mots protégées qui commencent par lui, les plus longues d'abord. */
  proteges: Map<string, string[][]>
}

/** Mots d'un nom et leur graphie ; les lettres seules qui se suivent forment aussi un sigle (« A.B.C. » → « abc »). */
function motsDuNom(nom: string): Array<{ mot: string; affiche: string }> {
  const ecrits = nom.normalize('NFKC').match(/\p{L}+/gu) ?? []
  const mots: Array<{ mot: string; affiche: string }> = []
  let sigle = ''
  const fermerSigle = () => {
    if (sigle.length >= 2) mots.push({ mot: sigle.toLowerCase(), affiche: sigle })
    sigle = ''
  }
  for (const ecrit of ecrits) {
    const [mot] = motsDe(ecrit.toLowerCase())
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

function ajouterProtege(proteges: Map<string, string[][]>, suite: string[]): void {
  if (suite.length === 0) return
  const liste = proteges.get(suite[0]) ?? []
  if (!liste.some((connue) => connue.join(' ') === suite.join(' '))) liste.push(suite)
  proteges.set(suite[0], liste.sort((a, b) => b.length - a.length))
}

function construire(repertoire: RepertoireNoms): Index {
  const { source, imposes } = repertoire
  // Fiches (copropriétaires, prestataires, identités) et noms de l'écran d'abord ; puis les sources « nom complet
  // seulement » (payeur d'un relevé, libellé de compte, contact sans civilité), dont un mot ne bloque jamais seul.
  const fiches = [...source.coproprietaires, ...source.prestataires, ...source.personnes, ...imposes.map(({ nom }) => nom)]
  const noms = [...fiches, ...source.complets.map(({ nom }) => nom)]
  const prestataires = new Set(source.prestataires)
  const index: Index = { mots: new Map(), suites: new Map(), motsDuNom: [], entiers: new Map(), proteges: new Map() }
  for (const [rang, nom] of noms.entries()) {
    const mots = motsDuNom(nom)
    const numero = index.motsDuNom.push(mots.map(({ mot }) => mot)) - 1
    const [entier] = lectures(nom)
    const pleins = mots.filter(({ mot }, i) => poidsDe(mot) !== 'neutre' && mots.findIndex((autre) => autre.mot === mot) === i)
    if (entier.length >= 2 && pleins.length > 0) index.entiers.set(entier[0], [...(index.entiers.get(entier[0]) ?? []), { mots: entier, affiche: nom.trim() }])
    const personne = !prestataires.has(nom) && !mots.some(({ mot }) => FORMES_JURIDIQUES.has(mot))
    // Source « nom complet seulement » : son seul mot propre bloque s'il suit une forme juridique ou une mention de tête
    // (« Succession Tréguidel », « SCI Les Tilleuls ») ; un libellé nu (« TOTAL », « Accueil ») ne bloque pas seul.
    const titre = mots.some(({ mot }) => TITRES_LUS.has(mot))
    for (const { mot, affiche } of mots) {
      const connu = index.mots.get(mot) ?? { affiche, poids: poidsDe(mot), noms: new Set<number>(), seul: false }
      // Un prénom courant écrit en dernier mot du nom en est le nom de famille (« Roy Martin », « Martin ») : il bloque seul.
      // « Anne Le » finit par une particule : « Anne » y reste un prénom.
      if (connu.poids === 'faible' && mots.at(-1)?.mot === mot) connu.poids = 'distinctif'
      connu.noms.add(numero)
      connu.seul ||= pleins.length === 1 ? rang < fiches.length || titre : rang < fiches.length && personne
      index.mots.set(mot, connu)
    }
    // Suites : deux mots non neutres du nom ; si le nom n'en a qu'un, ce mot et chacun de ses mots neutres (« Anne Le »).
    const voisins = pleins.length === 1 ? mots.filter(({ mot }) => mot.length >= 2) : pleins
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
    ajouterProtege(index.proteges, suite)
    // Sans sa tête (« Résidence ») ni son article : « le budget des Jardins d'Ondine », « aux Tilleuls ».
    let reste = suite
    while (reste.length > 1 && (TETES_DE_COPROPRIETE.has(reste[0]) || ARTICLES.has(reste[0]))) {
      reste = reste.slice(1)
      ajouterProtege(index.proteges, reste)
    }
    for (const compose of protege.match(/\p{L}+(?:[-\u2010\u2011]\p{L}+)+/gu) ?? []) ajouterProtege(index.proteges, motsDe(compose))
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

/** Positions des mots qui appartiennent à un nom protégé cité en entier. */
function abrites(mots: readonly string[], { proteges }: Index): boolean[] {
  const abri = mots.map(() => false)
  for (let i = 0; i < mots.length; i++) {
    const suite = proteges.get(mots[i])?.find((candidate) => candidate.every((mot, j) => mots[i + j] === mot))
    if (!suite) continue
    abri.fill(true, i, i + suite.length)
    i += suite.length - 1
  }
  return abri
}

/** Vrai si `reste` est fait, bout à bout, de mots de ce nom (initiales comprises), dont un au moins n'est pas neutre. */
function faitDeMots(reste: string, motsNom: readonly string[], plein: boolean): boolean {
  if (reste === '') return plein
  return motsNom.some((mot) => reste.startsWith(mot) && faitDeMots(reste.slice(mot.length), motsNom, plein || poidsDe(mot) !== 'neutre'))
}

/** Mot fait de plusieurs mots d'un même nom collés, dont un au moins n'est pas neutre ; rend la graphie du premier. */
function colle(mot: string, index: Index): string | null {
  for (let coupe = 1; coupe <= mot.length - 2; coupe++) {
    const tete = index.mots.get(mot.slice(0, coupe))
    if (!tete) continue
    for (const numero of tete.noms) {
      if (faitDeMots(mot.slice(coupe), index.motsDuNom[numero], tete.poids !== 'neutre')) return tete.affiche
    }
  }
  return null
}

function lire(mots: readonly string[], index: Index, trouves: Map<string, MotEnCause>): void {
  const abri = abrites(mots, index)
  const signaler = (mot: string, regle: MotEnCause['regle'], secondaire = false) => {
    if (!trouves.has(`${regle} ${mot}`)) trouves.set(`${regle} ${mot}`, secondaire ? { mot, regle, secondaire } : { mot, regle })
  }
  for (const [i, mot] of mots.entries()) {
    const entier = index.entiers.get(mot)?.find((nom) => nom.mots.every((m, j) => mots[i + j] === m))
    if (entier) signaler(entier.affiche, 'suite')
    const connu = index.mots.get(mot)
    const suite = i > 0 && !(abri[i] && abri[i - 1]) ? index.suites.get(`${mots[i - 1]} ${mot}`) : undefined
    if (suite) signaler(suite, 'suite')
    if (abri[i]) continue
    // Après une civilité ou une forme juridique, le mot désigne quelqu'un : il bloque, d'où qu'il vienne.
    if (connu?.poids === 'distinctif') signaler(connu.affiche, 'mot', !connu.seul && !(i > 0 && TITRES_LUS.has(mots[i - 1])))
    else if (connu?.poids === 'faible') signaler(connu.affiche, 'prénom')
    else if (!connu && mot.length >= 4) {
      const tete = colle(mot, index)
      if (tete) signaler(tete, 'collé')
    }
  }
}

/** Chaînes et clés d'objet d'une valeur JSON, jusqu'à la profondeur maximale. */
function* textes(valeur: unknown, profondeur = 0): Generator<string> {
  if (typeof valeur === 'string') yield valeur
  else if (typeof valeur === 'object' && valeur !== null && profondeur < PROFONDEUR_MAX) {
    for (const [cle, element] of Object.entries(valeur)) {
      if (!Array.isArray(valeur)) yield cle
      yield* textes(element, profondeur + 1)
    }
  }
}

/**
 * Ce qui, dans `valeur` (corps traité, prêt à partir), ressemble encore à un nom du répertoire : dans l'ordre de
 * lecture, sans doublon. Vide : rien à signaler. L'appelant refuse l'envoi dès qu'un signalement bloque (`bloque`).
 */
export function motsEnCause(repertoire: RepertoireNoms, valeur: unknown): MotEnCause[] {
  const index = indexDe(repertoire)
  const trouves = new Map<string, MotEnCause>()
  for (const texte of textes(valeur)) {
    for (const mots of lectures(texte)) lire(mots, index, trouves)
  }
  return [...trouves.values()]
}
