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
 *    profonde que ce que le contrôle lit fait refuser l'envoi ;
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
import { bloque, motsEnCause, type MotEnCause, type OptionsControle } from '@/lib/administrateur-judiciaire/ia/controle-envoi'
import { lireNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import {
  completerRepertoire,
  contientNomComplet,
  creerRepertoireNoms,
  pseudonymiserAvecRepertoire,
  type NomsConnus,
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

export interface OptionsEnvoiIA {
  signal?: AbortSignal
  /** Noms affichés par l'écran hors de la base (expéditeur d'un courriel de démonstration). */
  nomsEcran?: readonly string[]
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
 * Les mots qui ont fait refuser l'envoi ne sont lisibles que par `motsEnCause`, champ privé : ni `JSON.stringify` ni
 * une trace ne les voient. Ils sont destinés à l'écran, qui les montre à la personne qui vient de les écrire.
 */
export class ErreurPreparationLocale extends Error {
  readonly #mots: readonly string[]
  readonly #origine: OrigineRefus
  readonly #passages: ReadonlyMap<string, string>

  constructor(
    readonly etape: 'noms' | 'remplacement' | 'controle',
    mots: readonly string[] = [],
    origine: OrigineRefus = 'saisie',
    passages: ReadonlyMap<string, string> = new Map(),
  ) {
    super(`Préparation locale de l'envoi à l'IA impossible (${etape}) : rien n'a été envoyé`)
    this.name = 'ErreurPreparationLocale'
    this.#mots = mots
    this.#origine = origine
    this.#passages = passages
  }

  /**
   * Mot en cause → passage tel qu'il est écrit, quand le nom n'a été lu qu'en recollant des morceaux (« Le Goff » ou
   * « la-porte », lus comme « Legoff », « Laporte ») : le mot cité seul ne figurerait nulle part dans ce qui a été écrit.
   */
  get passagesLus(): ReadonlyMap<string, string> {
    return this.#passages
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

/** Nombre de mots cités dans le message d'un envoi refusé. */
const MOTS_CITES_MAX = 3

/** Vrai si l'envoi a été refusé par le contrôle final (un mot qui est aussi un nom de la base) : rien n'est parti. */
export const envoiRefuse = (erreur: unknown): erreur is ErreurPreparationLocale => erreur instanceof ErreurPreparationLocale && erreur.motsEnCause.length > 0

/** Conseil selon l'endroit où le mot a été lu. TEXTES À VALIDER par le référent métier. */
const CONSEILS: Readonly<Record<OrigineRefus, (pluriel: boolean) => string>> = {
  saisie: () => ' Reformulez, ou écrivez le nom complet ou la civilité devant le nom.',
  conversation: (pluriel) => ` ${pluriel ? 'Ils figurent' : 'Il figure'} plus haut dans la conversation : commencez une nouvelle conversation.`,
  base: (pluriel) => ` ${pluriel ? 'Ils figurent' : 'Il figure'} dans un texte de la base joint à la question (tâche, notification, échéance) : modifiez ce texte.`,
}

/**
 * Précision à ajouter au message existant d'un envoi qui n'est pas parti, quand le contrôle final l'a refusé ; chaîne
 * vide pour tout autre échec. Le mot cité peut être un simple homonyme (« petit », « blanc ») : le texte le dit. Un nom
 * lu en recollant des morceaux est cité par le passage écrit, suivi du nom lu : « Le Goff » (lu comme « Legoff »).
 * TEXTE À VALIDER par le référent métier (décision du 19/12/2026, reprises du 22/12/2026 et du 23/12/2026).
 */
export function precisionEnvoiRefuse(erreur: unknown): string {
  if (!envoiRefuse(erreur)) return ''
  const mots = erreur.motsEnCause.slice(0, MOTS_CITES_MAX)
  const pluriel = mots.length > 1
  const citer = (mot: string) => {
    const passage = erreur.passagesLus.get(mot)
    return passage === undefined ? `« ${mot} »` : `« ${passage} » (lu comme « ${mot} »)`
  }
  const cites = mots.map(citer).join(', ')
  return ` Rien n’a été envoyé : ${cites} ${pluriel ? 'sont aussi des noms' : 'est aussi un nom'} de la base.${CONSEILS[erreur.origine](pluriel)}`
}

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

interface Preparation {
  /** Corps écrit une fois : le texte contrôlé est celui qui est posté. */
  corps: string
  retablir: (texte: string) => string
}

/** Copropriétés de la liste envoyée telle quelle, sans leur adresse (elle n'est pas lue : limite écrite) ; tout autre champ est lu. */
const sansAdresse = (liste: unknown): unknown =>
  Array.isArray(liste) ? liste.map((copropriete: unknown) => (estObjet(copropriete) ? Object.fromEntries(Object.entries(copropriete).filter(([champ]) => champ !== 'adresse')) : copropriete)) : liste

/**
 * Contrôle final du corps tel qu'il est écrit : forme des champs sans texte libre, puis mots restés lisibles, champ par
 * champ. Rend les mots qui bloquent au premier endroit où il y en a (saisie, puis conversation, puis base).
 */
function controler(repertoire: RepertoireNoms, ecrit: string, citees: OptionsControle['citees']): { resteUnNom: boolean; refuses: string[]; origine: OrigineRefus; passages: Map<string, string> } {
  const lu: unknown = JSON.parse(ecrit)
  if (!estObjet(lu)) throw new TypeError('corps illisible')
  for (const [champ, forme] of Object.entries(FORMES_EXIGEES)) {
    const valeur = lu[champ]
    if (valeur !== undefined && !(typeof valeur === 'string' && forme.test(valeur))) throw new TypeError('champ sans texte libre mal formé')
  }
  const parOrigine: Record<OrigineRefus, MotEnCause[]> = { saisie: [], conversation: [], base: [] }
  let resteUnNom = false
  for (const [champ, valeur] of Object.entries(lu)) {
    if (CHAMPS_NON_LUS.has(champ)) continue
    const partie = { [champ]: champ === 'coproprietes' ? sansAdresse(valeur) : valeur }
    resteUnNom ||= contientNomComplet(repertoire, partie)
    parOrigine[ORIGINE_DU_CHAMP[champ] ?? 'saisie'].push(...motsEnCause(repertoire, partie, { clesDuCode: CLES_DU_CODE, citees }).filter(bloque))
  }
  const origine = ORDRE_DES_ORIGINES.find((candidate) => parOrigine[candidate].length > 0) ?? 'saisie'
  const refuses = [...new Set(parOrigine[origine].map(({ mot }) => mot))]
  // Passage cité à la place du mot : seulement si ce mot n'a été lu, à cet endroit, qu'en recollant des morceaux.
  const passages = new Map<string, string>()
  for (const mot of refuses) {
    const lus = parOrigine[origine].filter((signale) => signale.mot === mot)
    const [premier] = lus
    if (premier?.lu !== undefined && lus.every((signale) => signale.lu !== undefined)) passages.set(mot, premier.lu)
  }
  return { resteUnNom, refuses, origine, passages }
}

function preparer(corps: Record<string, unknown>, repertoireBase: RepertoireNoms, nomsEcran: readonly string[]): Preparation {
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
    const options = { contexte: estObjet(sanitized.contexte) ? sanitized.contexte : undefined, nomsEcran }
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
    controle = controler(repertoire, ecrit, citees)
  } catch {
    // Contrôle impossible : même règle, rien ne part.
    throw new ErreurPreparationLocale('controle')
  }
  if (controle.resteUnNom || controle.refuses.length > 0) throw new ErreurPreparationLocale('controle', controle.refuses, controle.origine, controle.passages)
  return {
    corps: ecrit,
    retablir: (texte) => {
      const avecNoms = retablirNoms(texte)
      return resolveSanitizedToken(avecNoms, jetons) ?? avecNoms
    },
  }
}

/**
 * Poste `corps` à la route, pseudonymes posés. Rejette sans rien envoyer si la préparation locale échoue
 * (ErreurPreparationLocale) ou si `signal` est déjà annulé ; rejette comme `fetch` si le réseau est injoignable.
 */
export async function posterIA(route: RouteIA, corps: Record<string, unknown>, options: OptionsEnvoiIA = {}): Promise<ReponseIA> {
  const repertoire = await repertoireDeLaBase()
  const { corps: envoi, retablir } = preparer(corps, repertoire, options.nomsEcran ?? [])
  if (options.signal?.aborted) throw options.signal.reason ?? new DOMException('Envoi annulé', 'AbortError')
  const reponse = await fetch(ROUTES[route], {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: options.signal,
    body: envoi,
  })
  const donnees = (await reponse.json().catch(() => null)) as unknown
  return { statut: reponse.status, donnees: estObjet(donnees) ? donnees : null, retablir }
}
