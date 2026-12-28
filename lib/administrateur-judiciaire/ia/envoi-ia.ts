/**
 * Envoi d'une demande aux routes d'IA du module (agents et outils), depuis le navigateur. C'est le SEUL endroit du
 * module qui appelle ces deux routes (garde de sources : tests/administrateur-judiciaire/garde-envoi-ia.test.ts).
 *
 * Décision du 18/12/2026 : les pseudonymes sont posés ici, dans le navigateur, avec tous les noms de la base locale ;
 * le serveur ne doit plus voir les noms. Décision du 19/12/2026 : « bloquer si doute ». Dans l'ordre, avant tout `fetch` :
 * 1. lecture des noms connus (db/noms-connus.ts, gardés en mémoire), plus les noms de l'écran et les champs de nom du
 *    contexte ;
 * 2. nom du fichier d'une pièce (facture, devis) : jamais celui que l'utilisateur a choisi ; il part sous un nom
 *    neutre, « Pièce 1 » suivi de son extension si elle est d'un format accepté. Un nom de fichier qui n'est pas un
 *    texte (liste, objet) fait refuser l'envoi ;
 * 3. masquage des adresses e-mail (une adresse porte souvent le nom), lettres accentuées comprises dans la partie
 *    locale comme dans le domaine, à chaque endroit du corps (un objet référencé deux fois est lu deux fois) ;
 *    téléphones, IBAN et adresses postales restent masqués par le serveur ;
 * 4. pseudonymes sur toutes les chaînes des champs traités : seules les formes sûres d'un nom sont remplacées
 *    (ia/pseudonymes.ts) ;
 * 5. corps écrit une seule fois (`JSON.stringify`) : c'est ce texte, relu, qui est contrôlé puis posté ;
 * 6. contrôle final qui bloque (ia/controle-envoi.ts) : si ce qui partirait porte encore un mot d'un nom connu qui
 *    bloque seul, deux mots voisins d'un même nom ou un nom dans une clé d'objet, RIEN ne part. Sont lus : tous les
 *    champs traités, et le nom des copropriétés envoyé tel quel (`copropriete`, `coproprietes[].nom` : un nom protégé
 *    cité en entier ne bloque pas), avec tout autre champ d'une copropriété sauf son adresse. Les noms de champ écrits
 *    par le code (`CLES_DU_CODE`) ne sont pas lus comme des textes. `agent` et `tache` sont ceux des deux routes,
 *    `dateDuJour` une date, `fichier` une adresse de données sans paramètre, `nomFichier` le nom neutre. NE SONT PAS
 *    LUS : le contenu de la pièce (`fichier`) et l'adresse des copropriétés (`coproprietes[].adresse`). Une valeur plus
 *    profonde que ce que le contrôle lit fait refuser l'envoi. Décision du 23/12/2026 : quand il ne reste que des mots
 *    douteux (ni nom complet lisible, ni échec technique) et que l'écran fournit une fenêtre (`confirmer`), la
 *    personne tranche chaque graphie au lieu d'un refus : « C'est un nom » la remplace (étape 4 de ia/pseudonymes.ts),
 *    « Mot ordinaire » la laisse partir telle quelle ; les étapes 3 à 6 sont refaites avec ces choix et le contrôle relit
 *    le corps qui partira. Rien ne part avant la réponse, ni après « Revenir au message » ou une annulation. Décision du
 *    25/12/2026 : le nom de famille neutre d'une fiche désignée (« Lê », « Le Dû »), resté lisible, est demandé dans la
 *    même fenêtre. Une graphie tranchée encore lisible (clé d'objet, texte encodé), deux mots d'un même nom tranchés
 *    « ordinaire » (sauf « Le Dû » cité seul), un mot plein d'un nom tranché « C'est un nom » encore lisible, ou des réponses contraires au même
 *    endroit : refus ; jamais une fenêtre dont toute réponse ferait refuser l'envoi. Les choix ne vivent qu'en mémoire
 *    (`memoire`, le temps d'une discussion) : jamais dans le corps, ni ailleurs ;
 * 7. marqueur de protocole `pseudonymes: 1`, puis envoi.
 * Un échec à l'une de ces étapes : RIEN ne part (ErreurPreparationLocale, sans aucun nom dans son message ; les mots
 * qui ont fait refuser l'envoi sont rendus à part, pour l'écran seulement).
 *
 * `retablir`, rendu avec la réponse, remet les vrais noms puis les adresses e-mail. La table de correspondance ne vit
 * que dans cette fermeture, le temps de l'appel : rien n'est écrit dans le stockage du navigateur, la base locale, le
 * journal ou une trace, et ce fichier n'écrit rien dans la console.
 *
 * Ce qui part encore en clair, par choix (limites écrites dans docs/administrateur-judiciaire/README.md) : la pièce
 * entière d'une facture (`fichier`), les noms et adresses des copropriétés (l'adresse n'est pas relue par le contrôle
 * final, même si elle est saisie « chez Mme X »), un prénom courant cité seul quand la fiche qui le porte montre son nom
 * de famille (fiche « Prénom Nom » ; sinon il bloque), un nom collé en minuscules à un mot étranger, un nom absent de la
 * base et cité sans civilité.
 */
import { bloque, dansUnMemeNom, estUnNomEntier, extraitAutour, fichesDuNeutre, motEnMorceaux, motsDe, motsDesSuites, motsEnCause, motsLisibles, neutresDesFiches, neutresLisibles, textesLus as lecturesDe, type MotEnCause, type OptionsControle } from '@/lib/administrateur-judiciaire/ia/controle-envoi'
import { lireNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import { sansAccentsMinuscules } from '@/lib/administrateur-judiciaire/domain/texte'
import {
  completerRepertoire,
  contientNomComplet,
  creerRepertoireNoms,
  pseudonymiserAvecRepertoire,
  type NomsConnus,
  type OptionsPseudonymes,
  type RepertoireNoms,
} from '@/lib/administrateur-judiciaire/ia/pseudonymes'
import { resolveSanitizedToken } from '@/lib/ai/sanitize-context'

export type RouteIA = 'agent' | 'outils'

const ROUTES: Record<RouteIA, string> = {
  agent: '/api/administrateur-judiciaire/agent',
  outils: '/api/administrateur-judiciaire/outils',
}

/**
 * Champs envoyés tels quels (aucun pseudonyme n'y est posé) : énumérations et dates, nom de la copropriété du PV et
 * liste des copropriétés d'une facture (elles servent à reconnaître l'immeuble ; ce ne sont pas des personnes), pièce
 * entière d'une facture (le base64 serait altéré). Tout autre champ est traité : un champ nouveau l'est donc d'office.
 */
const CHAMPS_ENVOYES_TELS_QUELS: ReadonlySet<string> = new Set(['agent', 'tache', 'dateDuJour', 'copropriete', 'coproprietes', 'fichier'])

/**
 * Champs envoyés tels quels qui ne portent jamais de texte libre : leur forme est vérifiée, un texte y fait refuser
 * l'envoi. Agent et tâche : ceux des deux routes, rien d'autre (un identifiant libre pourrait être un nom). Pièce :
 * une adresse de données d'un format accepté, sans paramètre (un paramètre « name= » porterait le nom du fichier).
 * Nom du fichier : vide, ou le nom neutre posé par `nomNeutre` — une liste ou un objet n'est pas rendu neutre, il ne
 * part pas.
 */
const FORMES_EXIGEES: Readonly<Record<string, RegExp>> = {
  agent: /^(?:fixy|max|lea|tempo|alfredo)$/,
  tache: /^(?:analyse-devis|redaction-pv|saisie-facture)$/,
  dateDuJour: /^\d{4}-\d{2}-\d{2}(?:T[0-9:.]{5,12}(?:Z|[+-]\d{2}:\d{2})?)?$/,
  fichier: /^data:(?:application\/pdf|image\/(?:png|jpeg|webp));base64,[A-Za-z0-9+/]*={0,2}$/,
  nomFichier: /^(?:Pièce 1(?:\.(?:pdf|png|jpe?g|webp))?)?$/,
}

/**
 * Noms de champ écrits par le code dans le corps d'un envoi (routes des agents et des outils, contexte d'un agent et
 * du procès-verbal : ia/contexte-agent.ts, ia/outils.ts). Le contrôle final ne les lit pas comme des textes : un
 * copropriétaire nommé « Lu », « Mode », « Jour » ou « Note » ne fait pas refuser toute question. Toute autre clé est
 * lue. Un champ nouveau du contexte s'ajoute ici (garde : tests/administrateur-judiciaire/ia-envoi-navigateur.test.tsx).
 */
export const CLES_DU_CODE: ReadonlySet<string> = new Set(
  `agent tache dateDuJour copropriete coproprietes fichier nomFichier message historique contexte pseudonymes texte resolutions role content nom adresse
  mode coproprieteSelectionnee code lots budgetAnnuel depensesExercice impayes fondsTravaux mandat fondement motif tribunal rg ordonnance dureeMois finDeMission
  statut indicateurs prorogationDemandeeLe notificationOrdonnance coproprietairesDebiteurs lot solde nombreCoproprietaires dossiersImpayes debiteur montant
  echeances objet base date taches libelle echeance notificationsRecentes titre description lu prestataires metier ville decennale note contrats prestataire
  type reconductionAu ecransDemonstration`.split(/\s+/),
)

/** Champs que le contrôle final ne lit pas : le marqueur, et ceux dont la forme est vérifiée (la pièce en est). */
const CHAMPS_NON_LUS: ReadonlySet<string> = new Set(['pseudonymes', ...Object.keys(FORMES_EXIGEES)])

/** Où se trouve le mot qui a fait refuser l'envoi : ce que l'utilisateur vient d'écrire, la conversation, ou un texte de la base. */
export type OrigineRefus = 'saisie' | 'conversation' | 'base'

const ORIGINE_DU_CHAMP: Readonly<Record<string, OrigineRefus>> = { historique: 'conversation', contexte: 'base' }
const ORDRE_DES_ORIGINES: readonly OrigineRefus[] = ['saisie', 'conversation', 'base']

/** Choix de la personne pour une graphie douteuse (décision du 23/12/2026). */
export type ChoixNom = 'nom' | 'ordinaire'

/** Graphie exacte (`MotEnCause.ecrit`) → choix. */
export type ChoixNoms = ReadonlyMap<string, ChoixNom>

/** Graphie douteuse à faire trancher, pour l'écran seulement. */
export interface Doute {
  /** Graphie exacte, clé du choix. */
  ecrit: string
  /**
   * Reprise du contrôle adverse du 23/12/2026 (m-3) : le passage tel qu'il est écrit dans le texte qui partirait, quand il
   * diffère de la graphie lue (nom collé d'une page web, « Anne-Sophie<br>Le Galloudec ») : montré en gras, `lu` en second.
   */
  affiche?: string
  /** Au plus trois passages où elle figure, tels qu'ils partiraient (pseudonymes déjà posés). */
  extraits: readonly string[]
  /** Endroits en plus des extraits montrés. */
  autres: number
  /** Premier endroit où elle figure, dans l'ordre : saisie, conversation, base. */
  origine: OrigineRefus
  /** Règle « collé » : le nom lu (« Laporte » pour « la porte ») ; passage écrit autrement (`affiche`) : sa lecture. */
  lu?: string
  /** Règle « suite » (deux mots d'un même nom) : seul « C'est un nom » est accepté (C3), sauf « Le Dû » cité seul. */
  nomSeulement: boolean
}

/** Fenêtre qui fait trancher les doutes : rend les choix, ou null quand la personne revient au message. */
export type Confirmer = (doutes: readonly Doute[], signal?: AbortSignal) => Promise<ChoixNoms | null>

/** La personne est revenue au message sans trancher : rien n'est parti. Message fixe, sans aucun nom. */
export class EnvoiAnnule extends Error {
  constructor() {
    super("Envoi à l'IA annulé : rien n'a été envoyé")
    this.name = 'EnvoiAnnule'
  }
}

export interface OptionsEnvoiIA {
  signal?: AbortSignal
  /** Noms affichés par l'écran hors de la base (expéditeur d'un courriel de démonstration). */
  nomsEcran?: readonly string[]
  /** Fenêtre de confirmation des mots douteux. Absente : un mot douteux fait refuser l'envoi, comme avant (S7). */
  confirmer?: Confirmer
  /**
   * Choix déjà faits dans la discussion (avec `confirmer` seulement) : lus pour ne pas redemander une graphie, puis
   * complétés, quand l'envoi part, du choix de chaque ligne montrée dont le passage est écrit tel qu'il est lu (reprise
   * n° 2 du contrôle adverse du 23/12/2026, m-1 : ni les graphies que la ligne couvre, ni une forme décodée). En mémoire
   * seulement.
   */
  memoire?: Map<string, ChoixNom>
}

export interface ReponseIA {
  statut: number
  /** Corps JSON de la réponse ; null s'il est illisible. Ses textes portent encore les pseudonymes. */
  donnees: Record<string, unknown> | null
  /** Texte de la réponse → vrais noms et adresses e-mail rétablis. À appliquer, puis à laisser disparaître. */
  retablir: (texte: string) => string
}

/**
 * Étape locale en échec : rien n'a été envoyé. Le message est fixe et ne porte aucun nom (il peut atteindre un journal).
 * Les mots qui ont fait refuser l'envoi ne sont lisibles que par `motsEnCause` et `messageEcran`, champs privés : ni
 * `JSON.stringify` ni une trace ne les voient. L'écran montre le second à la personne qui vient de les écrire.
 */
export class ErreurPreparationLocale extends Error {
  readonly #mots: readonly string[]
  readonly #origine: OrigineRefus
  readonly #messageEcran: string

  constructor(
    readonly etape: 'noms' | 'remplacement' | 'controle',
    mots: readonly string[] = [],
    origine: OrigineRefus = 'saisie',
    messageEcran = '',
  ) {
    super(`Préparation locale de l'envoi à l'IA impossible (${etape}) : rien n'a été envoyé`)
    this.name = 'ErreurPreparationLocale'
    this.#mots = mots
    this.#origine = origine
    this.#messageEcran = messageEcran
  }

  /** Message d'un envoi refusé, à montrer à l'écran (`messageDuRefus`) ; vide pour un autre échec, ou sans nom à citer. */
  get messageEcran(): string {
    return this.#messageEcran
  }

  /** Où les mots en cause ont été lus (le premier endroit, dans l'ordre : saisie, conversation, base). */
  get origine(): OrigineRefus {
    return this.#origine
  }

  /** Mots restés lisibles après le remplacement (« Kervaliec », « Anne Le ») ; vide pour un autre échec. */
  get motsEnCause(): readonly string[] {
    return this.#mots
  }
}

/** Nombre de noms cités dans le message d'un envoi refusé. */
const MOTS_CITES_MAX = 3

/** Conseil selon l'endroit où le mot a été lu (textes validés par le référent métier le 28/12/2026). */
const CONSEILS: Readonly<Record<OrigineRefus, (pluriel: boolean) => string>> = {
  saisie: () => ' Reformulez, ou écrivez le nom complet ou la civilité devant le nom.',
  conversation: (pluriel) => ` ${pluriel ? 'Ils figurent' : 'Il figure'} plus haut dans la conversation : commencez une nouvelle conversation.`,
  base: (pluriel) => ` ${pluriel ? 'Ils figurent' : 'Il figure'} dans un texte de la base joint à la question (tâche, notification, échéance) : modifiez ce texte.`,
}

/** Message d'un envoi que le contrôle final a refusé (`messageDuRefus`) ; chaîne vide pour tout autre échec, ou sans nom à citer. */
export const messageEnvoiRefuse = (erreur: unknown): string => (erreur instanceof ErreurPreparationLocale ? erreur.messageEcran : '')

/** Répertoire de l'état courant de la base : reconstruit seulement quand la lecture rend une nouvelle liste. */
let garde: { noms: NomsConnus; repertoire: RepertoireNoms } | null = null

async function repertoireDeLaBase(): Promise<RepertoireNoms> {
  let noms: NomsConnus
  try {
    noms = await lireNomsConnus()
  } catch {
    // L'erreur d'origine peut citer une ligne de la base : elle n'est ni relayée ni écrite.
    throw new ErreurPreparationLocale('noms')
  }
  if (garde?.noms !== noms) garde = { noms, repertoire: creerRepertoireNoms(noms) }
  return garde.repertoire
}

const estObjet = (valeur: unknown): valeur is Record<string, unknown> =>
  typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)

/**
 * Adresse e-mail. Le masque commun (lib/ai/sanitize-context.ts) ne lit que des lettres sans accent : de
 * « kervaliec.éloïse@exemple.fr », il ne prenait que « se@exemple.fr », et rien de « m.kerbellé@exemple.fr ». Ici,
 * toute lettre (accentuée ou non, avec sa marque combinante) et tout chiffre, dans la partie locale comme dans le
 * domaine. Mêmes bornes que le masque commun (64 caractères avant « @ », étiquettes du domaine séparées par des points
 * écrits) : pas de retour en arrière quadratique.
 */
const ADRESSE = /[\p{L}\p{M}\p{N}._%+-]{1,64}@[\p{L}\p{M}\p{N}-]{1,63}(?:\.[\p{L}\p{M}\p{N}-]{1,63}){0,8}\.\p{L}{2,24}/gu

/** Jeton neuf, au format du masque commun, absent de la table. */
function jetonNeuf(jetons: ReadonlyMap<string, string>): string {
  for (;;) {
    const octets = crypto.getRandomValues(new Uint8Array(4))
    const jeton = `<email:${Array.from(octets, (octet) => octet.toString(16).padStart(2, '0')).join('')}>`
    if (!jetons.has(jeton)) return jeton
  }
}

/** Chaque chaîne d'une valeur JSON transformée (clés et autres valeurs inchangées). */
function transformerChaines(valeur: unknown, f: (texte: string) => string): unknown {
  if (typeof valeur === 'string') return f(valeur)
  if (Array.isArray(valeur)) return valeur.map((element) => transformerChaines(element, f))
  if (!estObjet(valeur)) return valeur
  return Object.fromEntries(Object.entries(valeur).map(([cle, element]) => [cle, transformerChaines(element, f)]))
}

/**
 * Adresses e-mail masquées en entier, dans chaque chaîne du corps : un jeton « <email:…> » par adresse distincte (deux
 * adresses ne se confondent pas au rétablissement), au format du masque commun. Chaque chaîne est lue là où elle se
 * trouve : un objet référencé plusieurs fois est masqué à chaque endroit.
 */
function masquerAdresses(aTraiter: Record<string, unknown>): { masque: Record<string, unknown>; jetons: Map<string, string> } {
  const jetons = new Map<string, string>()
  const parAdresse = new Map<string, string>()
  const masquer = (adresse: string) => {
    const connu = parAdresse.get(adresse)
    if (connu) return connu
    const neuf = jetonNeuf(jetons)
    jetons.set(neuf, adresse)
    parAdresse.set(adresse, neuf)
    return neuf
  }
  const masque = transformerChaines(aTraiter, (texte) => (texte.includes('@') ? texte.replaceAll(ADRESSE, masquer) : texte))
  return { masque: masque as Record<string, unknown>, jetons }
}

/** Extension d'un format de pièce accepté par la route des outils : gardée, en minuscules. Toute autre fin de nom est retirée. */
const EXTENSION = /\.(?:pdf|png|jpe?g|webp)$/i

/**
 * Nom neutre d'une pièce (décision du 19/12/2026) : le nom choisi par l'utilisateur porte souvent celui d'une personne
 * (« Facture_Duffour.pdf »), collé à d'autres mots ; il ne part jamais. Un nom vide reste vide.
 */
const nomNeutre = (nomFichier: string): string => (nomFichier.trim() === '' ? '' : `Pièce 1${(EXTENSION.exec(nomFichier.trim())?.[0] ?? '').toLowerCase()}`)

/** Corps prêt à partir, ou graphies douteuses à faire trancher (avec le refus à lever si personne ne les tranche). */
type Preparation =
  | {
      /** Corps écrit une fois : le texte contrôlé est celui qui est posté. */
      corps: string
      retablir: (texte: string) => string
    }
  | {
      doutes: readonly Doute[]
      /** Graphie d'une ligne → graphies que cette ligne couvre (m-3) : le choix de la ligne vaut pour elles. */
      rattachees: ReadonlyMap<string, readonly string[]>
      refus: ErreurPreparationLocale
    }

/** Mot qui bloque, avec l'endroit où il a été lu. */
type Signale = MotEnCause & { origine: OrigineRefus }

/** Suite qui n'admet que « C'est un nom » : pas « Le Dû » cité seul. */
const nomImpose = ({ regle, deuxReponses }: MotEnCause) => regle === 'suite' && !deuxReponses

/** Copropriétés de la liste envoyée telle quelle, sans leur adresse (elle n'est pas lue : limite écrite) ; tout autre champ est lu. */
const sansAdresse = (liste: unknown): unknown =>
  Array.isArray(liste) ? liste.map((copropriete: unknown) => (estObjet(copropriete) ? Object.fromEntries(Object.entries(copropriete).filter(([champ]) => champ !== 'adresse')) : copropriete)) : liste

/** Ce que le contrôle final lit d'un champ du corps. */
const partieLue = (champ: string, valeur: unknown): Record<string, unknown> => ({ [champ]: champ === 'coproprietes' ? sansAdresse(valeur) : valeur })

/**
 * Contrôle final du corps tel qu'il est écrit : forme des champs sans texte libre, puis mots restés lisibles, champ par
 * champ, hors des graphies tranchées « mot ordinaire » (`admis`). Rend les mots qui bloquent, avec l'endroit où ils ont été lus.
 */
function controler(repertoire: RepertoireNoms, ecrit: string, citees: OptionsControle['citees'], admis: ReadonlySet<string>): { resteUnNom: boolean; signales: Signale[] } {
  const lu: unknown = JSON.parse(ecrit)
  if (!estObjet(lu)) throw new TypeError('corps illisible')
  for (const [champ, forme] of Object.entries(FORMES_EXIGEES)) {
    const valeur = lu[champ]
    if (valeur !== undefined && !(typeof valeur === 'string' && forme.test(valeur))) throw new TypeError('champ sans texte libre mal formé')
  }
  const signales: Signale[] = []
  let resteUnNom = false
  for (const [champ, valeur] of Object.entries(lu)) {
    if (CHAMPS_NON_LUS.has(champ)) continue
    const partie = partieLue(champ, valeur)
    const origine = ORIGINE_DU_CHAMP[champ] ?? 'saisie'
    resteUnNom ||= contientNomComplet(repertoire, partie, CLES_DU_CODE)
    signales.push(...motsEnCause(repertoire, partie, { clesDuCode: CLES_DU_CODE, citees, admis }).filter(bloque).map((signale) => ({ ...signale, origine })))
  }
  return { resteUnNom, signales }
}

/** Extraits montrés pour une graphie douteuse. */
const EXTRAITS_MAX = 3

const LETTRE = /[\p{L}\p{M}]/u

/** Texte comme le contrôle final le lit (ia/controle-envoi.ts) : invisibles retirés, espaces insécables en retours à la ligne, NFKC. */
const commeLu = (texte: string): string =>
  texte
    .replaceAll(/\p{Cf}/gu, '')
    .replaceAll(/[\u00A0\u2007\u202F]/g, '\n')
    .normalize('NFKC')

/** Chaînes et clés lues (hors noms de champ du code) d'une valeur JSON déjà contrôlée (donc de profondeur bornée). */
function* textesLus(valeur: unknown): Generator<string> {
  if (typeof valeur === 'string') yield valeur
  else if (Array.isArray(valeur)) for (const element of valeur) yield* textesLus(element)
  else if (estObjet(valeur)) {
    for (const [cle, element] of Object.entries(valeur)) {
      if (!CLES_DU_CODE.has(cle)) yield cle
      yield* textesLus(element)
    }
  }
}

/** Endroit d'un passage dans les textes du corps : rang du texte, début, fin. */
type Endroit = readonly [texte: number, debut: number, fin: number]

/** Ce qu'une lecture du contrôle retire ou remplace entre deux caractères : balise, entité, octet encodé, échappement. */
const ENTRE_DEUX = String.raw`(?:<[^<>]{0,40}>|&#?[0-9A-Za-z]{1,8};|%[0-9A-Fa-f]{2}|\\u[0-9A-Fa-f]{4}|\\[nrt])`

/** Formes écrites d'une graphie lue : une espace peut être des espaces et des séparateurs ci-dessus, un séparateur peut s'insérer entre deux caractères. */
function formeEcrite(graphie: string): RegExp {
  const caracteres = [...graphie.replaceAll(/\s+/g, ' ')]
  let source = ''
  for (const [i, caractere] of caracteres.entries()) {
    if (caractere === ' ') source += String.raw`(?:\s|${ENTRE_DEUX})+`
    else source += `${i > 0 && caracteres[i - 1] !== ' ' ? `${ENTRE_DEUX}*` : ''}${caractere.replaceAll(/[.*+?^${}()|[\]\\/-]/g, String.raw`\$&`)}`
  }
  return new RegExp(source, 'g')
}

/**
 * Endroits où `graphie` figure telle quelle dans les textes, collée à aucune lettre ; à défaut, écrite autrement (m-3 :
 * « Anne-Sophie<br>Le Galloudec » pour « Anne-Sophie Le Galloudec »).
 */
function endroits(textes: readonly string[], graphie: string): Endroit[] {
  const libre = (texte: string, debut: number, fin: number) => !LETTRE.test(texte[debut - 1] ?? '') && !LETTRE.test(texte[fin] ?? '')
  const trouves: Endroit[] = []
  for (const [rang, texte] of textes.entries()) {
    for (let debut = texte.indexOf(graphie); debut !== -1; debut = texte.indexOf(graphie, debut + graphie.length)) {
      if (libre(texte, debut, debut + graphie.length)) trouves.push([rang, debut, debut + graphie.length])
    }
  }
  if (trouves.length > 0) return trouves
  for (const [rang, texte] of textes.entries()) {
    for (const { index, 0: forme } of texte.matchAll(formeEcrite(graphie))) if (libre(texte, index, index + forme.length)) trouves.push([rang, index, index + forme.length])
  }
  return trouves
}

const chevauche = ([texte, debut, fin]: Endroit, [autreTexte, autreDebut, autreFin]: Endroit) => texte === autreTexte && debut < autreFin && autreDebut < fin
const contient = ([texte, debut, fin]: Endroit, [autreTexte, autreDebut, autreFin]: Endroit) => texte === autreTexte && debut <= autreDebut && autreFin <= fin
const etendueDe = (ici: readonly Endroit[]) => Math.max(0, ...ici.map(([, debut, fin]) => fin - debut))

/** Textes lus du corps écrit, comme le contrôle final les lit, dans l'ordre : saisie, conversation, base. */
function textesDuCorps(ecrit: string, origines: readonly OrigineRefus[] = ORDRE_DES_ORIGINES): string[] {
  const lu = JSON.parse(ecrit) as Record<string, unknown>
  const champs = Object.entries(lu).filter(([champ]) => !CHAMPS_NON_LUS.has(champ))
  return origines.flatMap((origine) =>
    champs.filter(([champ]) => (ORIGINE_DU_CHAMP[champ] ?? 'saisie') === origine).flatMap(([champ, valeur]) => [...textesLus(partieLue(champ, valeur))].map(commeLu)),
  )
}

/** Signalements relus pour choisir les noms que le message cite (trois au plus) : borne le calcul d'un envoi rempli de noms. */
const SIGNALES_RELUS_MAX = 30
/** Longueur d'un passage cité ; au-delà, son début. */
const PASSAGE_CITE_MAX = 80

/** Nom cité dans un refus. `recolle` : lu en recollant des morceaux (« Le Goff » lu comme « Legoff »). */
interface Citation {
  texte: string
  mots: readonly string[]
  pluriel: boolean
  recolle: boolean
}

/** Mots d'une citation, sans casse ni accents, chiffres compris (`motsDe` ne les lit pas : « lot 7 »). */
const motsCites = (texte: string): string[] => sansAccentsMinuscules(texte).match(/[\p{L}\p{N}]+/gu) ?? []

/**
 * Citation d'un endroit du texte : le nom du signalement qui le couvre en entier, s'il en dit tous les mots ; sinon
 * (« Garnier (Jean-Pierre) », lu « Garnier Jean » et « Jean Pierre »), le passage écrit, parenthèses complétées, coupé
 * s'il est long.
 */
function citer({ repertoire, retablir }: Passage, textes: readonly string[], endroit: Endroit, membres: ReadonlyArray<{ signale: Signale; ici: Endroit }>): Citation {
  const entiers = membres.filter(({ ici }) => contient(ici, endroit)).map(({ signale }) => signale)
  const entier = entiers.find(({ mot, ecrit, lu }) => lu === undefined && motsCites(ecrit).length <= motsCites(mot).length) ?? entiers.find(({ lu }) => lu !== undefined)
  if (entier) {
    const { mot, lu } = entier
    return { texte: lu === undefined ? `« ${mot} »` : `« ${lu} » (lu comme « ${mot} »)`, mots: motsCites(mot), pluriel: false, recolle: lu !== undefined }
  }
  const [rang, debut, fin] = endroit
  // Aucun texte à cet endroit : passage encodé, cité comme le contrôle l'a lu.
  const ecrit = textes[rang]?.slice(debut, fin) ?? membres[0].signale.ecrit
  const parentheses = ecrit.replaceAll(/[^()]/g, '')
  const ouvrante = parentheses.startsWith(')') ? '(' : ''
  const fermante = parentheses.endsWith('(') ? ')' : ''
  // L'astérisque mettrait fin à l'italique du message dans la discussion.
  const passage = retablir(`${ouvrante}${ecrit}${fermante}`).replaceAll(/[\s*]+/g, ' ')
  const montre = passage.length > PASSAGE_CITE_MAX ? `${passage.slice(0, PASSAGE_CITE_MAX).trimEnd()}…` : passage
  return {
    texte: `« ${montre} »`,
    mots: motsCites(montre),
    pluriel: !dansUnMemeNom(repertoire, [...new Set(membres.map(({ signale }) => signale.mot))]),
    recolle: false,
  }
}

/**
 * Noms à citer dans un refus, dans l'ordre du texte, chacun une seule fois (réponse du référent métier du 28/12/2026,
 * #795 · 9 A) : une citation par endroit, les signalements qui se chevauchent n'en font qu'une. Puis une citation dont
 * tous les mots sont dans une autre est retirée (« Goff » après « Le Goff (Yann) »), sauf si elle est le nom entier d'une
 * fiche (« Martin (Paul) » à côté de « Martin (Jean-Paul) ») ou si l'autre est un nom recollé, cité par son passage.
 */
function citationsDe(lu: Passage, textes: readonly string[], signales: readonly Signale[]): Citation[] {
  const places = signales.slice(0, SIGNALES_RELUS_MAX).flatMap((signale, rang) => {
    const partout = endroits(textes, signale.ecrit)
    // Écrit nulle part tel quel (texte encodé) : cité seul, après les autres.
    return (partout.length > 0 ? partout : [[textes.length + rang, 0, 0] as const]).map((ici) => ({ signale, ici }))
  })
  places.sort(({ ici: a }, { ici: b }) => a[0] - b[0] || a[1] - b[1] || b[2] - a[2])
  const groupes: Array<{ endroit: Endroit; membres: typeof places }> = []
  for (const place of places) {
    const dernier = groupes.at(-1)
    if (dernier && chevauche(dernier.endroit, place.ici)) {
      dernier.endroit = [dernier.endroit[0], dernier.endroit[1], Math.max(dernier.endroit[2], place.ici[2])]
      dernier.membres.push(place)
    } else groupes.push({ endroit: place.ici, membres: [place] })
  }
  // Un nom écrit cent fois ne fait qu'une citation : le filtre compare ensuite chaque paire.
  const parTexte = new Map(groupes.map(({ endroit, membres }) => citer(lu, textes, endroit, membres)).map((citation) => [citation.texte, citation]))
  const citations = [...parTexte.values()]
  return citations.filter(
    (citation, rang) =>
      !citations.some((autre, place) => {
        if (place === rang || !citation.mots.every((mot) => autre.mots.includes(mot))) return false
        const memesMots = autre.mots.every((mot) => citation.mots.includes(mot))
        if (memesMots) return citation.recolle === autre.recolle ? place < rang : citation.recolle
        return !autre.recolle && !estUnNomEntier(lu.repertoire, citation.mots)
      }),
  )
}

/**
 * Message d'un envoi refusé. Il ne parle pas de panne : rien n'est parti à cause d'un nom (réponse du référent métier du
 * 28/12/2026, #795 · 9 A). Le mot cité peut être un simple homonyme (« petit », « blanc ») : le texte le dit. Sans nom à
 * citer (nom complet dans une clé du contexte), chaîne vide : l'écran montre le message d'un échec.
 */
function messageDuRefus(citations: readonly Citation[], origine: OrigineRefus): string {
  if (citations.length === 0) return ''
  const cites = citations.slice(0, MOTS_CITES_MAX)
  const pluriel = cites.length > 1 || cites.some((citation) => citation.pluriel)
  return `Rien n’a été envoyé : ${cites.map(({ texte }) => texte).join(', ')} ${pluriel ? 'sont aussi des noms' : 'est aussi un nom'} de la base.${CONSEILS[origine](pluriel)}`
}

/** Refus du contrôle final : les mots qui bloquent dans `passage`, au premier endroit où il y en a (saisie, puis conversation, puis base). */
function refusDe(passage: Passage, signales: readonly Signale[]): ErreurPreparationLocale {
  const origine = ORDRE_DES_ORIGINES.find((candidate) => signales.some((signale) => signale.origine === candidate)) ?? 'saisie'
  const ici = signales.filter((signale) => signale.origine === origine)
  const citations = citationsDe(passage, textesDuCorps(passage.corps, [origine]), ici)
  return new ErreurPreparationLocale('controle', [...new Set(ici.map(({ mot }) => mot))], origine, messageDuRefus(citations, origine))
}

/**
 * Doutes regroupés par graphie, dans l'ordre : saisie, conversation, base. Extraits lus dans le corps qui partirait ; une
 * graphie qui n'y figure pas, même écrite autrement (texte encodé), est montrée par l'extrait du contrôle. Reprise du
 * contrôle adverse du 23/12/2026 (m-3) : une graphie dont chaque endroit chevauche un endroit d'une suite plus longue
 * n'a pas sa ligne, celle de la suite la couvre (`rattachees`) : un nom collé d'une page web, « Anne-Sophie<br>Le
 * Galloudec », faisait cinq lignes (« Anne-Sophie Le Galloudec », « Anne-SophieLe Galloudec », « SophieLe »,
 * « Anne-Sophie », « Galloudec ») ; il en fait une, écrite telle qu'elle partirait. Une graphie citée aussi ailleurs garde la sienne.
 * Décision du 25/12/2026 : seule une suite couvre une autre graphie, parce qu'elle n'accepte que « C'est un nom ». Une ligne
 * qui accepte « Mot ordinaire » n'en couvre aucune : « La Marche » (lu « Lamarche ») couvrait « Marche », et le « Marche »
 * de « dossierMarche » partait sans avoir été montré (S2, C1). Les deux ont leur ligne.
 */
function doutesDe(ecrit: string, signales: readonly Signale[]): { doutes: Doute[]; rattachees: Map<string, string[]> } {
  const textes = textesDuCorps(ecrit)
  /** Extrait du contrôle ; réduit au mot (`lisiblesDans`), la phrase autour de ce mot collé (« dossierPascal.pdf »). */
  const extraitDe = ({ ecrit: graphie, extrait }: Signale): string => {
    if (extrait !== graphie) return extrait
    for (const texte of textes) {
      for (let debut = texte.indexOf(graphie); debut !== -1; debut = texte.indexOf(graphie, debut + 1)) {
        // Pas l'endroit d'un autre mot qui commence pareil (« Paulette » pour « Paul »).
        if (auBord(texte, debut) && auBord(texte, debut + graphie.length)) return extraitAutour(texte, debut, debut + graphie.length)
      }
    }
    return extrait
  }
  const parGraphie = new Map<string, Signale[]>()
  for (const origine of ORDRE_DES_ORIGINES) {
    for (const signale of signales) if (signale.origine === origine) parGraphie.set(signale.ecrit, [...(parGraphie.get(signale.ecrit) ?? []), signale])
  }
  const lignes = [...parGraphie].map(([graphie, lus], rang) => ({ graphie, lus, rang, ici: endroits(textes, graphie), suite: lus.some(nomImpose) }))
  const gardees: typeof lignes = []
  const rattachees = new Map<string, string[]>()
  for (const ligne of [...lignes].sort((a, b) => etendueDe(b.ici) - etendueDe(a.ici) || Number(b.suite) - Number(a.suite))) {
    const hote = ligne.ici.length > 0 ? gardees.find(({ suite, ici }) => suite && ligne.ici.every((endroit) => ici.some((autre) => chevauche(endroit, autre)))) : undefined
    if (!hote) gardees.push(ligne)
    else rattachees.set(hote.graphie, [...(rattachees.get(hote.graphie) ?? []), ligne.graphie])
  }
  const doutes = gardees
    .sort((a, b) => a.rang - b.rang)
    .map(({ graphie, lus, ici: partout, suite }): Doute => {
      // « Le » de « Le Goff a payé. Le lot 12… » se montre à ses autres endroits : « Le Goff » a sa propre ligne.
      const ailleurs = partout.filter((endroit) => !gardees.some((autre) => autre.graphie !== graphie && autre.ici.some((large) => contient(large, endroit))))
      const ici = ailleurs.length > 0 ? ailleurs : partout
      const vus = ici.length > 0 ? ici.map(([rang, debut, fin]) => extraitAutour(textes[rang], debut, fin)) : lus.map(extraitDe)
      const extraits = [...new Set(vus)].slice(0, EXTRAITS_MAX)
      const [rang, debut, fin] = ici[0] ?? [0, 0, 0]
      const affiche = ici.length > 0 && textes[rang].slice(debut, fin) !== graphie ? textes[rang].slice(debut, fin) : undefined
      const lu = lus.find(({ regle }) => regle === 'collé')?.mot ?? (affiche === undefined ? undefined : graphie)
      return {
        ecrit: graphie,
        ...(affiche === undefined ? {} : { affiche }),
        extraits,
        autres: vus.length - extraits.length,
        origine: lus[0].origine,
        ...(lu === undefined ? {} : { lu }),
        nomSeulement: suite,
      }
    })
  return { doutes, rattachees }
}

/** Endroit d'une graphie dans une lecture du contrôle. */
interface Lieu {
  graphie: string
  debut: number
  fin: number
}

/** Vrai si un mot commence ou finit à cette place, ou un morceau d'un mot collé (« dossier|Marche »). */
function auBord(texte: string, place: number): boolean {
  if (!LETTRE.test(texte[place - 1] ?? '') || !LETTRE.test(texte[place] ?? '')) return true
  return /\p{Lu}/u.test(texte[place]) && /\p{Ll}/u.test(texte[place - 1] + (texte[place + 1] ?? ''))
}

/** Endroits de ces graphies dans une lecture, les lettres seules comptant (« La Marche », « La-Marche », « LaMarche »). */
function lieuxDe(lecture: string, graphies: readonly string[]): Lieu[] {
  const places = [...lecture.matchAll(/[\p{L}\p{M}]/gu)].flatMap(({ index, 0: lettre }) => (lettre.length === 2 ? [index, index + 1] : [index]))
  const lettres = places.map((place) => lecture[place]).join('')
  const lieux: Lieu[] = []
  for (const graphie of graphies) {
    const cherchee = graphie.replaceAll(/[^\p{L}\p{M}]/gu, '')
    if (cherchee === '') continue
    for (let i = lettres.indexOf(cherchee); i >= 0; i = lettres.indexOf(cherchee, i + 1)) {
      const [debut, fin] = [places[i], places[i + cherchee.length - 1] + 1]
      if (auBord(lecture, debut) && auBord(lecture, fin)) lieux.push({ graphie, debut, fin })
    }
  }
  return lieux
}

/** Endroits d'une lecture, groupés quand ils se chevauchent de proche en proche. */
function groupes(lieux: readonly Lieu[]): Lieu[][] {
  const faits: Lieu[][] = []
  let fin = 0
  for (const lieu of [...lieux].sort((a, b) => a.debut - b.debut)) {
    if (lieu.debut < fin) faits.at(-1)?.push(lieu)
    else faits.push([lieu])
    fin = Math.max(fin, lieu.fin)
  }
  return faits
}

const couvre = (a: Lieu, b: Lieu) => a.debut <= b.debut && b.fin <= a.fin

/**
 * Décision du 25/12/2026 : graphies dont les réponses se contredisent au même endroit du corps, comparé dans chaque
 * lecture du contrôle (texte encodé, balises, césure) ; l'envoi est refusé. Un passage tranché « C'est un nom »
 * (`noms`) et :
 * - un passage tranché « Mot ordinaire » (`admis`) qui le chevauche, même en partie : « La Marche » ordinaire et « Marche
 *   pied » nom partaient « La Copropriétaire 1 », un passage ordinaire récrit (S4) ;
 * - un passage pas encore tranché qui le chevauche sans y tenir en entier ;
 * - un autre nom qu'il coupe, sans qu'une suite les couvre tous les deux : « Le Goff » et « Goff ic » laissaient « ic » à
 *   côté du pseudonyme.
 * Une suite n'admet que « C'est un nom » : elle l'emporte sur la ligne en double d'un nom collé, dont la graphie n'est
 * écrite nulle part telle quelle (« Kervaliec » de « OndineKervaliec ») ; ses mots restés lisibles, et ceux de deux
 * suites qui se coupent, sont signalés par `motsRestes`.
 */
function reponsesContraires({ corps, signales }: Passage, admis: ReadonlySet<string>, noms: ReadonlySet<string>): Set<string> {
  const contraires = new Set<string>()
  if (noms.size === 0) return contraires
  const textes = textesDuCorps(corps)
  const lectures = [...new Set(textes.flatMap((texte) => [...lecturesDe(texte)].map(commeLu)))]
  const suites = new Set(signales.filter(({ regle }) => regle === 'suite').map(({ ecrit }) => ecrit))
  // Un choix de la discussion ne compte que si sa graphie est écrite dans cet envoi.
  const graphies = [...new Set([...admis, ...signales.map(({ ecrit }) => ecrit)])].filter((graphie) => lectures.some((lecture) => lecture.includes(graphie)))
  const enDouble = new Set(graphies.filter((graphie) => admis.has(graphie) && endroits(textes, graphie).length === 0))
  for (const groupe of lectures.flatMap((lecture) => groupes(lieuxDe(lecture, graphies)))) {
    const nommes = groupe.filter(({ graphie }) => noms.has(graphie))
    const dansUneSuite = (...lieux: Lieu[]) => nommes.some((nom) => suites.has(nom.graphie) && lieux.every((lieu) => couvre(nom, lieu)))
    const compatibles = (nom: Lieu, autre: Lieu) => {
      if (admis.has(autre.graphie)) return enDouble.has(autre.graphie) && dansUneSuite(autre)
      const deuxSuites = suites.has(autre.graphie) && (suites.has(nom.graphie) || !noms.has(autre.graphie))
      return couvre(nom, autre) || deuxSuites || (noms.has(autre.graphie) && (couvre(autre, nom) || dansUneSuite(nom, autre)))
    }
    for (const nom of nommes) {
      for (const autre of groupe) if (autre.debut < nom.fin && nom.debut < autre.fin && !compatibles(nom, autre)) contraires.add(nom.graphie).add(autre.graphie)
    }
  }
  return contraires
}

/** Signes qui vont par deux, ouvrant puis fermant. */
const PAIRES = ['()', '[]', '{}', '<>', '«»', '“”']

/** Vrai si le passage porte un signe d'une paire sans l'autre (« Martin (Anne Sophie » de « Martin (Anne Sophie) »). */
const signeSeul = (ecrit: string): boolean =>
  PAIRES.some(([ouvrant, fermant]) => ecrit.split(ouvrant).length !== ecrit.split(fermant).length) || ecrit.split('"').length % 2 === 0

/** Refus d'une préparation, avec les graphies encore signalées dans le corps qui partirait. */
interface Refus {
  refus: ErreurPreparationLocale
  signalees: ReadonlySet<string>
}

/**
 * Corps prêt à partir, doutes à faire trancher, ou refus. Les graphies tranchées « mot ordinaire » ne sont plus
 * signalées et ne changent jamais (S4, C1) ; celles tranchées « C'est un nom » et lues dans ce corps sont remplacées à
 * leur place (second passage), puis le corps qui partirait est contrôlé de nouveau. Refus :
 * - un nom complet lisible, ou une ligne déjà tranchée encore signalée (« C'est un nom » impossible à récrire à sa place,
 *   C5 ; deux mots d'un même nom tranchés « mot ordinaire », C3, sauf « Le Dû » cité seul) ;
 * - un mot plein d'un nom tranché « C'est un nom », dans la fenêtre ou plus tôt, encore lisible dans une chaîne postée
 *   (`motsRestes` : « Copropriétaire 1， Jean », « Personne 1, épouse Le Galloudec »), quand une suite est signalée ou que
 *   ce mot est déjà tranché ; sinon il a sa ligne ;
 * - des réponses contraires au même endroit (`reponsesContraires`) ;
 * - un passage signalé qui coupe une parenthèse, un crochet, des chevrons ou des guillemets (« Martin (Anne Sophie » de
 *   « Martin (Anne Sophie) ») : récrit, il laissait un signe seul dans le texte envoyé et dans la réponse.
 * Décision du 25/12/2026 (R1, R2) : les mots neutres d'une fiche désignée qui resteraient lisibles si la personne
 * répondait « C'est un nom » partout (« Lê » de « LÊ Minh », `neutresRestes`) ont leur ligne dans la même fenêtre.
 */
function essayer(corps: Record<string, unknown>, repertoireBase: RepertoireNoms, nomsEcran: readonly string[], choisis: ChoixNoms): Preparation | Refus {
  const admis = new Set([...choisis].filter(([, choisi]) => choisi === 'ordinaire').map(([ecrit]) => ecrit))
  const essai = passer(corps, repertoireBase, nomsEcran, [], admis)
  const choix = avecSuitesTranchees(essai, choisis)
  if (essai.signales.some(({ ecrit }) => signeSeul(ecrit))) return { refus: refusDe(essai, essai.signales), signalees: new Set(essai.signales.map(({ ecrit }) => ecrit)) }
  const tranchees = new Set(essai.signales.filter(({ ecrit }) => choix.get(ecrit) === 'nom').map(({ ecrit }) => ecrit))
  // R4 : un mot de R1 (« Le ») ne contredit pas le passage plus long qui le contient (« Le Goff »).
  const contraires = reponsesContraires(essai, new Set([...admis].filter((ecrit) => fichesDuNeutre(essai.repertoire, ecrit).length === 0)), tranchees)
  if (contraires.size > 0) return { refus: refusDe(essai, essai.signales), signalees: contraires }
  const selon = (reponses: ChoixNoms): Passage => {
    const formes = formesChoisies(essai, reponses)
    return formes.length > 0 ? passer(corps, repertoireBase, nomsEcran, formes, admis) : essai
  }
  const final = selon(choix)
  // Relecture de la page de validation (25/12/2026) : « Pascal », prénom courant qui ne bloque pas, resté lisible à côté de
  // « Durand » tranché « C'est un nom », a sa ligne au lieu de faire refuser l'envoi. Pas un mot du nom d'une suite
  // tranchée (« DUFFOUR, Jean », puis « Jean Moulin ») : les deux pseudonymes se fondraient. Le refus reste, sauf « Jean »
  // déjà gardé « C'est un nom ».
  const suites = essai.signales.filter(nomImpose).map(({ ecrit }) => ecrit)
  const desSuites = (passage: Passage, reponses: ChoixNoms) =>
    new Set(motsRestes(essai, passage, new Set(suites.filter((ecrit) => reponses.get(ecrit) === 'nom')), admis, new Map()).map(({ ecrit }) => ecrit))
  const retenus = desSuites(final, choix)
  const restes = motsRestes(essai, final, tranchees, admis, choix).filter(({ ecrit }) => retenus.has(ecrit) || choix.has(ecrit))
  // « Le » récrit à son tour peut désigner une autre fiche : jusqu'à ce qu'il ne reste aucun mot de plus.
  const partout = new Map(choix)
  const ajoutes: Signale[] = []
  let nouveaux: readonly Signale[] = final.signales
  do {
    for (const { ecrit } of nouveaux) partout.set(ecrit, 'nom')
    const passage = nouveaux.length > 0 ? selon(partout) : final
    const nommees = new Set(essai.signales.filter(({ ecrit }) => partout.get(ecrit) === 'nom').map(({ ecrit }) => ecrit))
    // Un mot déjà tranché n'a pas de nouvelle ligne : « Petit » ordinaire ne fait pas refuser « petits », pas encore
    // demandé. Ni celui qui en a une (« Durand » de « dossierDurand.pdf »).
    const connus = new Set([...choix.keys(), ...final.signales.map(({ ecrit }) => ecrit), ...desSuites(passage, partout)])
    const autres = motsRestes(essai, passage, nommees, admis, partout).filter(({ ecrit }) => !connus.has(ecrit))
    nouveaux = [...autres, ...neutresRestes(passage, partout, admis)].filter(({ ecrit }) => !ajoutes.some((ajoute) => ajoute.ecrit === ecrit))
    ajoutes.push(...nouveaux)
  } while (nouveaux.length > 0)
  const signales = [...restes, ...final.signales, ...ajoutes]
  if (!final.resteUnNom && signales.length === 0) {
    const nommes = neutresNommes(essai, final, choix, admis)
    if (nommes.length > 0) return { refus: refusDe(final, nommes), signalees: new Set(nommes.map(({ ecrit }) => ecrit)) }
    return { corps: final.corps, retablir: final.retablir }
  }
  // Le refus cite les mots qui bloquent ; ceux qui n'auraient eu qu'une ligne, seulement s'il n'y en a pas d'autre.
  const enCause = restes.length + final.signales.length > 0 ? [...restes, ...final.signales] : ajoutes
  // « Martin » déjà tranché ne refuse pas « Paul Martin (locataire) », qui le couvre et a sa ligne.
  const lignes = doutesDe(final.corps, signales)
  if (final.resteUnNom || restes.length > 0 || lignes.doutes.some(({ ecrit }) => choix.has(ecrit))) return { refus: refusDe(final, enCause), signalees: new Set(signales.map(({ ecrit }) => ecrit)) }
  return { ...lignes, refus: refusDe(final, [...neutresNommes(essai, final, choix, admis), ...enCause]) }
}

/**
 * Dernier contrôle du 25/12/2026 : « Garnier, lot » tranché « C'est un nom », puis « lot » tranché « Mot ordinaire ». La
 * suite n'est plus signalée (`enPartieOrdinaire`), et « Garnier », relu dans l'historique sans réponse à lui, faisait
 * refuser chaque message suivant. Il garde la réponse de la suite s'il n'est écrit qu'à l'intérieur d'elle ; cité aussi
 * ailleurs, il a sa ligne.
 */
function avecSuitesTranchees({ corps, signales }: Passage, choix: ChoixNoms): ChoixNoms {
  const lues = new Set(signales.map(({ ecrit }) => ecrit))
  const suites = [...choix].filter(([ecrit, choisi]) => choisi === 'nom' && !lues.has(ecrit)).map(([ecrit]) => ecrit)
  const orphelins = [...lues].filter((ecrit) => !choix.has(ecrit) && suites.some((suite) => suite.includes(ecrit)))
  if (orphelins.length === 0) return choix
  const textes = textesDuCorps(corps)
  const larges = suites.flatMap((suite) => endroits(textes, suite))
  const couverts = orphelins.filter((ecrit) => {
    const ici = endroits(textes, ecrit)
    return ici.length > 0 && ici.every((endroit) => larges.some((large) => contient(large, endroit)))
  })
  return new Map([...choix, ...couverts.map((ecrit): [string, ChoixNom] => [ecrit, 'nom'])])
}

/** Graphie d'un seul mot, sans signe ni espace. */
const UN_SEUL_MOT = /^[\p{L}\p{M}]+$/u

/** Morceaux que des espaces séparent, hors lettres seules (« P A S C A L ») : jamais récrits, « Ann a » n'est pas « Anna » (refus, C5). */
const coupeParUneEspace = (ecrit: string) => /[\s,]/u.test(ecrit) && /\p{L}{2}/u.test(ecrit)

/**
 * Mots seuls tranchés « C'est un nom » que le contrôle ne signale pas d'eux-mêmes (« Pascal » à côté de « Durand »), hors
 * mots de R1, avec leurs formes repliées ; écrits en morceaux (« Ro-se »), la forme recollée. Seulement ceux qui se lisent
 * dans ce corps hors d'un nom protégé : « Moulin », gardé dans la discussion, ne récrit pas « la copropriété Jean Moulin ».
 */
function motsSeuls(essai: Passage, choix: ChoixNoms): Map<string, string[]> {
  const { repertoire, signales } = essai
  const signalees = new Set(signales.map(({ ecrit }) => ecrit))
  const formes = [...choix]
    .filter(([ecrit, choisi]) => choisi === 'nom' && !signalees.has(ecrit) && fichesDuNeutre(repertoire, ecrit).length === 0)
    .flatMap(([ecrit]): Array<[string, string[]]> => {
      if (UN_SEUL_MOT.test(ecrit)) return [[ecrit, motsDe(ecrit)]]
      const recolle = motEnMorceaux(repertoire, ecrit)
      return recolle === undefined ? [] : [[ecrit, [recolle]]]
    })
  if (formes.length === 0) return new Map()
  const mots = { pleins: new Set(formes.flatMap(([, siennes]) => siennes)), neutres: new Set<string>() }
  const lus = new Set(lisiblesDans(essai, (partie) => motsLisibles(repertoire, partie, mots, { clesDuCode: CLES_DU_CODE })).flatMap(({ ecrit }) => [...motsDe(ecrit), motsDe(ecrit).join('')]))
  return new Map(formes.filter(([, siennes]) => siennes.some((mot) => lus.has(mot))))
}

/**
 * Graphies à récrire (second passage) : les passages signalés et les mots de R1 tranchés « C'est un nom ». Les autres,
 * tranchés « Mot ordinaire » ou pas encore tranchés, sont rendus sans aucun nom : ils restent tels quels, même autour
 * d'un mot de R1 récrit ailleurs (S4). Un mot seul tranché « C'est un nom » que le contrôle ne signale pas de lui-même
 * (« Pascal » à côté de « Durand ») est récrit comme le mot après une civilité. Aucune si rien n'est à récrire. Une
 * suite tranchée « C'est un nom » qui n'est plus signalée (« Garnier, lot », « lot » ordinaire) n'est pas gardée telle
 * quelle : « Garnier » s'y récrit.
 */
function formesChoisies(essai: Passage, choix: ChoixNoms): NonNullable<OptionsPseudonymes['formesChoisies']> {
  // Reprise n° 4 du contrôle adverse : une graphie portée par plusieurs signalements est récrite selon celui qui désigne
  // ses noms (`noms`), « aucun nom » d'abord (le premier, « Martin Anne » de « Martin, Anne-Sophie », posait le
  // pseudonyme d'« Anne Martin »).
  const rang = ({ noms }: { ecrit: string; noms?: readonly string[] }) => (noms === undefined ? 2 : Number(noms.length > 0))
  const { repertoire, signales } = essai
  const lues = new Set(signales.map(({ ecrit }) => ecrit))
  const seuls = motsSeuls(essai, choix)
  const formes = [
    ...signales.map(({ ecrit, mot, noms }) => (choix.get(ecrit) === 'nom' ? { ecrit, mot, ...(noms ? { noms } : {}) } : { ecrit, mot, noms: [] })),
    ...[...choix]
      .filter(([ecrit]) => !lues.has(ecrit))
      .flatMap(([ecrit, choisi]) => {
        const noms = choisi === 'nom' ? fichesDuNeutre(repertoire, ecrit) : []
        if (choisi === 'ordinaire' || noms.length > 0) return [{ ecrit, mot: ecrit, noms }]
        const siennes = seuls.get(ecrit)
        return siennes && !coupeParUneEspace(ecrit) ? [{ ecrit, mot: UN_SEUL_MOT.test(ecrit) ? ecrit : siennes[0] }] : []
      }),
  ].sort((a, b) => rang(a) - rang(b))
  return formes.some((forme) => rang(forme) > 0) ? formes : []
}

/** Préparation d'un même corps selon les choix : `essayer`, gardé par jeu de choix le temps d'un envoi. */
type Essai = (choix: ChoixNoms) => Preparation | Refus

function essaisDe(corps: Record<string, unknown>, repertoire: RepertoireNoms, nomsEcran: readonly string[]): Essai {
  const faits = new Map<string, Preparation | Refus>()
  return (choix) => {
    const cle = JSON.stringify([...choix].sort(([a], [b]) => (a < b ? -1 : Number(a > b))))
    const connu = faits.get(cle)
    if (connu) return connu
    const issue = essayer(corps, repertoire, nomsEcran, choix)
    faits.set(cle, issue)
    return issue
  }
}

/** L'essai, le refus levé. */
function preparer(essai: Essai, choix: ChoixNoms): Preparation {
  const issue = essai(choix)
  if ('signalees' in issue) throw issue.refus
  return issue
}

/**
 * Reprise du contrôle adverse du 23/12/2026 : vrai si une réponse au moins à la fenêtre laisse partir l'envoi. Une
 * suite (deux mots d'un même nom) n'admet que « C'est un nom » : quand ce choix fait refuser l'envoi quoi qu'on
 * réponde ailleurs (« Copropriétaire 1， Jean »), la fenêtre ne s'ouvre pas, le refus est décidé avant. Essais : tout
 * « C'est un nom » ; puis « Mot ordinaire » pour les mots seuls restés lisibles (clé d'objet, texte encodé) ; puis
 * « Mot ordinaire » pour tous les mots seuls. Reprise n° 4 du contrôle adverse : de même sans suite quand un choix
 * « C'est un nom » est déjà fait (mémoire de la discussion) : les mots de ce nom sont cherchés partout (`motsRestes`),
 * et « Petit » gardé d'un tour précédent, relu dans l'historique, faisait refuser les deux réponses sur « pe&shy;tit ».
 * De même quand « Mot ordinaire » est déjà choisi : « Petit » gardé ainsi, « Petit, Rose » n'a pas d'issue.
 */
function issuePossible(essai: Essai, choix: ChoixNoms, { doutes, rattachees }: Extract<Preparation, { doutes: unknown }>): boolean {
  const graphies = (ecrit: string) => [ecrit, ...(rattachees.get(ecrit) ?? [])]
  const avec = (ordinaires: ReadonlySet<string>) =>
    new Map<string, ChoixNom>([...choix, ...doutes.flatMap(({ ecrit }) => graphies(ecrit).map((graphie): [string, ChoixNom] => [graphie, ordinaires.has(ecrit) ? 'ordinaire' : 'nom']))])
  const seuls = new Set(doutes.filter(({ nomSeulement }) => !nomSeulement).map(({ ecrit }) => ecrit))
  if (seuls.size === doutes.length && choix.size === 0) return true
  const premier = essai(avec(new Set()))
  if (!('signalees' in premier)) return 'corps' in premier
  const restees = new Set(doutes.filter(({ ecrit, nomSeulement }) => !nomSeulement && graphies(ecrit).some((graphie) => premier.signalees.has(graphie))).map(({ ecrit }) => ecrit))
  if (restees.size > 0 && 'corps' in essai(avec(restees))) return true
  return seuls.size > restees.size && 'corps' in essai(avec(seuls))
}

/** Passage complet : corps écrit, rétablissement, contrôle final, et ce qui a servi à le contrôler. */
interface Passage {
  corps: string
  retablir: (texte: string) => string
  resteUnNom: boolean
  signales: Signale[]
  repertoire: RepertoireNoms
  citees: OptionsControle['citees']
}

/**
 * Reprise du contrôle adverse du 23/12/2026 (M-A) : mots d'un nom dont une graphie est tranchée « C'est un nom »
 * (`tranchees`), restés lisibles après le remplacement. Reprise n° 3 du contrôle adverse : la graphie d'un mot seul ou
 * collé compte comme celle d'une suite (R2, R3) ; ces mots sont cherchés dans toutes les chaînes du corps posté, pas
 * seulement dans celle où la graphie était écrite (R3 : « Présente : Personne 1 », puis « Le Galloudec vote contre »).
 * Rendus comme des mots qui bloquent. Relecture de la page de validation (25/12/2026) : sauf une graphie tout en
 * minuscules que la personne a tranchée « Mot ordinaire » (`ordinaires`), « blanc » de « Blanc a rappelé : peut-on
 * repeindre le mur en blanc ? » ; avec une majuscule (« KERVALIEC, Ondine, puis Ondine »), l'envoi reste refusé. Un mot de
 * `motsSeuls` (`choix`) est cherché aussi, lui seul et pas le reste du nom : « Paul » à côté de
 * « blanc » ordinaire partait en clair dans « dossierPaul.pdf » (C5).
 */
function motsRestes(avant: Passage, apres: Passage, tranchees: ReadonlySet<string>, ordinaires: ReadonlySet<string>, choix: ChoixNoms): Signale[] {
  const seuls = [...motsSeuls(avant, choix).values()].flat()
  if (tranchees.size === 0 && seuls.length === 0) return []
  const { pleins, neutres } = motsDesSuites(avant.repertoire, champsLus(avant.corps).map(([, partie]) => partie), tranchees, { clesDuCode: CLES_DU_CODE, citees: avant.citees })
  const mots = { pleins: new Set([...pleins, ...seuls]), neutres }
  // Un mot dans un passage que le contrôle final signale n'est pas rendu deux fois : ce passage a sa ligne, ou fait refuser l'envoi.
  const admis = new Set([...apres.signales.map(({ ecrit }) => ecrit), ...[...ordinaires].filter((ecrit) => ecrit === ecrit.toLowerCase())])
  return lisiblesDans(apres, (partie) => motsLisibles(apres.repertoire, partie, mots, { clesDuCode: CLES_DU_CODE, admis }))
}

/** Champs lus du corps posté, réduits à la partie que le contrôle final lit. */
const champsLus = (corps: string) =>
  Object.entries(JSON.parse(corps) as Record<string, unknown>)
    .filter(([champ]) => !CHAMPS_NON_LUS.has(champ))
    .map(([champ, valeur]) => [champ, partieLue(champ, valeur)] as const)

/** Mots que `lire` trouve dans chaque champ du corps posté, rendus comme des mots qui bloquent. */
const lisiblesDans = ({ corps }: Passage, lire: (partie: Record<string, unknown>) => string[]): Signale[] =>
  champsLus(corps).flatMap(([champ, partie]) => lire(partie).map((lu): Signale => ({ mot: lu, regle: 'mot', ecrit: lu, extrait: lu, origine: ORIGINE_DU_CHAMP[champ] ?? 'saisie' })))

/** Pseudonymes du corps posté ; un numéro que l'utilisateur a écrit lui-même ne se rétablit pas, il ne désigne personne. */
const PSEUDONYMES_POSES = /(?:Copropriétaire|Prestataire|Personne) \d+/g

/**
 * Décision du 25/12/2026 (R1) : noms de famille neutres (« Lê », « Le Dû », « Fils ») des fiches désignées dans l'envoi,
 * par un choix « C'est un nom » de la fenêtre ou de la discussion ou par un pseudonyme posé, encore lisibles avec une
 * majuscule ou un accent dans le corps posté, hors d'un passage tranché « Mot ordinaire » : chacun a sa ligne.
 */
function neutresRestes(apres: Passage, choix: ChoixNoms, admis: ReadonlySet<string>): Signale[] {
  const noms = [...choix].filter(([, choisi]) => choisi === 'nom').map(([ecrit]) => ecrit)
  const poses = [...new Set(apres.corps.match(PSEUDONYMES_POSES) ?? [])].map(apres.retablir)
  const neutres = neutresDesFiches(apres.repertoire, { noms, poses })
  return lisiblesDans(apres, (partie) => neutresLisibles(apres.repertoire, partie, neutres, { clesDuCode: CLES_DU_CODE, admis }))
}

/**
 * Mots de R1 tranchés « C'est un nom », que le contrôle ne signale pas d'eux-mêmes, encore lisibles dans le corps posté
 * (« Fils » de « dossierFils.pdf » ou de « F&shy;ils », « Paul » tranché « Mot ordinaire ») : l'envoi est refusé (C5).
 * Lus quand il ne reste rien à demander (« Le Dû » gardé « C'est un nom » ne fait pas refuser « Awen Le Dû », qui a sa
 * ligne), et pour les citer dans un refus.
 */
function neutresNommes({ signales }: Passage, apres: Passage, choix: ChoixNoms, admis: ReadonlySet<string>): Signale[] {
  const nommes = [...choix].filter(([ecrit, choisi]) => choisi === 'nom' && !signales.some((signale) => signale.ecrit === ecrit) && fichesDuNeutre(apres.repertoire, ecrit).length > 0).map(([ecrit]) => ecrit)
  const neutres = new Map(nommes.flatMap((ecrit) => [motsDe(ecrit).join(''), ecrit.toLowerCase()].map((forme): [string, boolean] => [forme, true])))
  return lisiblesDans(apres, (partie) => neutresLisibles(apres.repertoire, partie, neutres, { clesDuCode: CLES_DU_CODE, admis })).filter(({ ecrit }) => choix.get(ecrit) === 'nom')
}

/** Étapes 2 à 6 : corps écrit, rétablissement et contrôle final, avec les graphies tranchées. */
function passer(
  corps: Record<string, unknown>,
  repertoireBase: RepertoireNoms,
  nomsEcran: readonly string[],
  formesChoisies: NonNullable<OptionsPseudonymes['formesChoisies']>,
  admis: ReadonlySet<string>,
): Passage {
  const telsQuels = Object.fromEntries(Object.entries(corps).filter(([champ]) => CHAMPS_ENVOYES_TELS_QUELS.has(champ)))
  const aTraiter = Object.fromEntries(
    Object.entries(corps)
      .filter(([champ]) => !CHAMPS_ENVOYES_TELS_QUELS.has(champ))
      .map(([champ, valeur]) => [champ, champ === 'nomFichier' && typeof valeur === 'string' ? nomNeutre(valeur) : valeur]),
  )
  let traite: Record<string, unknown>
  let retablirNoms: (texte: string) => string
  let citees: OptionsControle['citees']
  let jetons: Map<string, string>
  let repertoire: RepertoireNoms
  try {
    // Adresses e-mail d'abord : une adresse porte souvent le nom.
    const { masque: sanitized, jetons: tokenMap } = masquerAdresses(aTraiter)
    const options = { contexte: estObjet(sanitized.contexte) ? sanitized.contexte : undefined, nomsEcran, formesChoisies }
    repertoire = completerRepertoire(repertoireBase, options)
    const resultat = pseudonymiserAvecRepertoire(sanitized, repertoire, options)
    traite = resultat.donnees
    retablirNoms = resultat.retablir
    citees = resultat.citees
    jetons = tokenMap
  } catch {
    // Le message du moteur d'expressions peut épeler un nom : il n'est ni relayé ni écrit.
    throw new ErreurPreparationLocale('remplacement')
  }
  let ecrit: string
  let controle: ReturnType<typeof controler>
  try {
    // Écrit une seule fois : le contrôle lit ce qui sera posté, pas l'objet (une valeur peut s'écrire autrement qu'elle ne se lit).
    ecrit = JSON.stringify({ ...telsQuels, ...traite, pseudonymes: 1 })
    controle = controler(repertoire, ecrit, citees, admis)
  } catch {
    // Contrôle impossible : même règle, rien ne part.
    throw new ErreurPreparationLocale('controle')
  }
  return {
    corps: ecrit,
    retablir: (texte) => {
      const avecNoms = retablirNoms(texte)
      return resolveSanitizedToken(avecNoms, jetons) ?? avecNoms
    },
    ...controle,
    repertoire,
    citees,
  }
}

const annulation = (signal: AbortSignal): unknown => signal.reason ?? new DOMException('Envoi annulé', 'AbortError')

/** Réponse de la fenêtre ; rejet dès que `signal` est annulé, même si la fenêtre répond ensuite. */
function attendre<T>(reponse: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return reponse
  return new Promise<T>((resoudre, rejeter) => {
    const annuler = () => rejeter(annulation(signal))
    signal.addEventListener('abort', annuler, { once: true })
    void reponse.then(resoudre, rejeter).finally(() => signal.removeEventListener('abort', annuler))
  })
}

/**
 * Poste `corps` à la route, pseudonymes posés. Mots douteux et fenêtre fournie (`confirmer`) : la personne tranche, rien
 * ne part avant sa réponse ; null rejette par EnvoiAnnule. Rejette sans rien envoyer si la préparation locale échoue
 * (ErreurPreparationLocale) ou si `signal` est annulé ; rejette comme `fetch` si le réseau est injoignable.
 */
export async function posterIA(route: RouteIA, corps: Record<string, unknown>, options: OptionsEnvoiIA = {}): Promise<ReponseIA> {
  const { signal, confirmer, memoire } = options
  const nomsEcran = options.nomsEcran ?? []
  const repertoire = await repertoireDeLaBase()
  // Sans fenêtre, le refus d'avant (S7) : les choix gardés ne servent pas.
  const choix = new Map<string, ChoixNom>(confirmer ? (memoire ?? []) : [])
  // Reprise n° 2 du contrôle adverse (m-1) : la mémoire ne garde que la graphie d'une ligne montrée, écrite telle quelle
  // (sans `affiche`) ; les graphies qu'elle couvre et une forme décodée (« Pe&shy;tit » montré « Petit ») valaient
  // ensuite pour un autre nom (« Marche » sous « La Marche ») ou pour le mot écrit en clair.
  const montrees = new Map<string, ChoixNom>()
  const essai = essaisDe(corps, repertoire, nomsEcran)
  let preparation = preparer(essai, choix)
  if ('doutes' in preparation) {
    if (!confirmer) throw preparation.refus
    // Jamais une fenêtre dont toute réponse fait refuser l'envoi : le refus est décidé avant (reprise du contrôle adverse).
    if (!issuePossible(essai, choix, preparation)) throw preparation.refus
    if (signal?.aborted) throw annulation(signal)
    const fenetre = await attendre(confirmer(preparation.doutes, signal), signal)
    if (fenetre === null) throw new EnvoiAnnule()
    for (const { ecrit, affiche, nomSeulement } of preparation.doutes) {
      const choisi = fenetre.get(ecrit)
      if (choisi !== 'nom' && choisi !== 'ordinaire') continue
      // C3 : deux mots d'un même nom ne partent jamais en clair.
      if (nomSeulement && choisi !== 'nom') throw preparation.refus
      if (affiche === undefined) montrees.set(ecrit, choisi)
      // Le choix d'une ligne vaut, dans cet envoi, pour les graphies qu'elle couvre (m-3).
      for (const graphie of [ecrit, ...(preparation.rattachees.get(ecrit) ?? [])]) choix.set(graphie, choisi)
    }
    preparation = preparer(essai, choix)
    // Un doute resté sans choix : rien ne part.
    if ('doutes' in preparation) throw preparation.refus
  }
  const { corps: envoi, retablir } = preparation
  if (signal?.aborted) throw annulation(signal)
  for (const [ecrit, choisi] of montrees) memoire?.set(ecrit, choisi)
  const reponse = await fetch(ROUTES[route], {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: envoi,
  })
  const donnees = (await reponse.json().catch(() => null)) as unknown
  return { statut: reponse.status, donnees: estObjet(donnees) ? donnees : null, retablir }
}
