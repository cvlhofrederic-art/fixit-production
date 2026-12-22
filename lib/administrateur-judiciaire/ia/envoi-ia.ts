/**
 * Envoi d'une demande aux routes d'IA du module (agents et outils), depuis le navigateur. C'est le SEUL endroit du
 * module qui appelle ces deux routes (garde de sources : tests/administrateur-judiciaire/garde-envoi-ia.test.ts).
 *
 * Décision du 18/12/2026 : les pseudonymes sont posés ici, dans le navigateur, avec tous les noms de la base locale ;
 * le serveur ne doit plus voir les noms. Décision du 19/12/2026 : « bloquer si doute ». Dans l'ordre, avant tout `fetch` :
 * 1. lecture des noms connus (db/noms-connus.ts, gardés en mémoire), plus les noms de l'écran et les champs de nom du
 *    contexte ;
 * 2. nom du fichier d'une pièce (facture, devis) : jamais celui que l'utilisateur a choisi ; il part sous un nom
 *    neutre, « Pièce 1 » suivi de son extension si elle est d'un format accepté ;
 * 3. masquage des adresses e-mail (une adresse porte souvent le nom), lettres accentuées comprises dans la partie
 *    locale comme dans le domaine, à chaque endroit du corps (un objet référencé deux fois est lu deux fois) ;
 *    téléphones, IBAN et adresses postales restent masqués par le serveur ;
 * 4. pseudonymes sur toutes les chaînes des champs traités : seules les formes sûres d'un nom sont remplacées
 *    (ia/pseudonymes.ts) ;
 * 5. contrôle final qui bloque (ia/controle-envoi.ts) : si ce qui partirait porte encore un mot distinctif d'un nom
 *    connu, deux mots voisins d'un même nom ou un nom dans une clé d'objet, RIEN ne part ;
 * 6. marqueur de protocole `pseudonymes: 1`, puis envoi.
 * Un échec à l'une de ces étapes : RIEN ne part (ErreurPreparationLocale, sans aucun nom dans son message ; les mots
 * qui ont fait refuser l'envoi sont rendus à part, pour l'écran seulement).
 *
 * `retablir`, rendu avec la réponse, remet les vrais noms puis les adresses e-mail. La table de correspondance ne vit
 * que dans cette fermeture, le temps de l'appel : rien n'est écrit dans le stockage du navigateur, la base locale, le
 * journal ou une trace, et ce fichier n'écrit rien dans la console.
 *
 * Ce qui part encore en clair, par choix (limites écrites dans docs/administrateur-judiciaire/README.md) : la pièce
 * entière d'une facture (`fichier`), les noms et adresses des copropriétés, un prénom courant cité seul, un nom collé
 * en minuscules à un mot étranger, un nom absent de la base et cité sans civilité.
 */
import { bloque, motsEnCause } from '@/lib/administrateur-judiciaire/ia/controle-envoi'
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
 * Champs envoyés tels quels : énumérations et dates, nom de la copropriété du PV et liste des copropriétés d'une
 * facture (elles servent à reconnaître l'immeuble ; ce ne sont pas des personnes), pièce entière d'une facture (le
 * base64 serait altéré). Tout autre champ est traité : un champ nouveau l'est donc d'office.
 */
const CHAMPS_ENVOYES_TELS_QUELS: ReadonlySet<string> = new Set(['agent', 'tache', 'dateDuJour', 'copropriete', 'coproprietes', 'fichier'])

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

  constructor(
    readonly etape: 'noms' | 'remplacement' | 'controle',
    mots: readonly string[] = [],
  ) {
    super(`Préparation locale de l'envoi à l'IA impossible (${etape}) : rien n'a été envoyé`)
    this.name = 'ErreurPreparationLocale'
    this.#mots = mots
  }

  /** Mots restés lisibles après le remplacement (« Kervaliec », « Anne Le ») ; vide pour un autre échec. */
  get motsEnCause(): readonly string[] {
    return this.#mots
  }
}

/** Nombre de mots cités dans le message d'un envoi refusé. */
const MOTS_CITES_MAX = 3

/**
 * Précision à ajouter au message existant d'un envoi qui n'est pas parti, quand le contrôle final l'a refusé ; chaîne
 * vide pour tout autre échec. TEXTE À VALIDER par le référent métier (décision du 19/12/2026).
 */
export function precisionEnvoiRefuse(erreur: unknown): string {
  if (!(erreur instanceof ErreurPreparationLocale) || erreur.motsEnCause.length === 0) return ''
  const cites = erreur.motsEnCause.slice(0, MOTS_CITES_MAX).map((mot) => `« ${mot} »`).join(', ')
  return ` Rien n’a été envoyé, à cause d’un nom de la base resté lisible : ${cites}. Écrivez le nom complet, ou la civilité devant le nom.`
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
  corps: Record<string, unknown>
  retablir: (texte: string) => string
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
    jetons = tokenMap
  } catch {
    // Le message du moteur d'expressions peut épeler un nom : il n'est ni relayé ni écrit.
    throw new ErreurPreparationLocale('remplacement')
  }
  let resteUnNom: boolean
  let refuses: string[]
  try {
    resteUnNom = contientNomComplet(repertoire, traite)
    refuses = motsEnCause(repertoire, traite).filter(bloque).map(({ mot }) => mot)
  } catch {
    // Contrôle impossible : même règle, rien ne part.
    throw new ErreurPreparationLocale('controle')
  }
  if (resteUnNom || refuses.length > 0) throw new ErreurPreparationLocale('controle', refuses)
  return {
    corps: { ...telsQuels, ...traite, pseudonymes: 1 },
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
    body: JSON.stringify(envoi),
  })
  const donnees = (await reponse.json().catch(() => null)) as unknown
  return { statut: reponse.status, donnees: estObjet(donnees) ? donnees : null, retablir }
}
