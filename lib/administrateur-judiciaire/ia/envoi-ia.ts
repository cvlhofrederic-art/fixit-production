/**
 * Envoi d'une demande aux routes d'IA du module (agents et outils), depuis le navigateur. C'est le SEUL endroit du
 * module qui appelle ces deux routes (garde de sources : tests/administrateur-judiciaire/garde-envoi-ia.test.ts).
 *
 * Décision du 18/12/2026 : les pseudonymes sont posés ici, dans le navigateur, avec tous les noms de la base locale ;
 * le serveur ne doit plus voir les noms. Dans l'ordre, avant tout `fetch` :
 * 1. lecture des noms connus (db/noms-connus.ts, gardés en mémoire), plus les noms de l'écran et les champs de nom du
 *    contexte ;
 * 2. masquage des adresses e-mail (une adresse porte souvent le nom) ; téléphones, IBAN et adresses postales restent
 *    masqués par le serveur ;
 * 3. nom du fichier d'une facture, adresses déjà masquées : « - », « _ » et « . » lus comme des espaces (un nom de
 *    fichier colle les mots : « 2026-12-Duffour.pdf ») ; pseudonymes sur toutes les chaînes des champs traités ; un nom
 *    de fichier où rien n'a été reconnu une fois décollé part tel qu'il a été choisi, lu lui aussi ;
 * 4. contrôle final : aucun nom complet connu ne reste dans ces champs, ses mots séparés par des espaces, des traits
 *    d'union, des tirets bas ou des points, même collé à un chiffre (un nom collé à une lettre, un nom d'un seul mot
 *    relié par un trait d'union ne sont pas vus) ;
 * 5. marqueur de protocole `pseudonymes: 1`, puis envoi.
 * Un échec à l'une de ces étapes : RIEN ne part (ErreurPreparationLocale, sans aucun nom dans son message).
 *
 * `retablir`, rendu avec la réponse, remet les vrais noms puis les adresses e-mail. La table de correspondance ne vit
 * que dans cette fermeture, le temps de l'appel : rien n'est écrit dans le stockage du navigateur, la base locale, le
 * journal ou une trace, et ce fichier n'écrit rien dans la console.
 *
 * Ce qui part encore en clair, par choix (limites écrites dans docs/administrateur-judiciaire/README.md) : la pièce
 * entière d'une facture (`fichier`), les noms et adresses des copropriétés, un nom écrit seul en minuscules, un nom
 * collé à une lettre, un nom d'un seul mot relié par un trait d'union, un nom absent de la base et cité sans
 * civilité.
 */
import { lireNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import {
  completerRepertoire,
  contientNomComplet,
  creerRepertoireNoms,
  pseudonymiserAvecRepertoire,
  type NomsConnus,
  type RepertoireNoms,
} from '@/lib/administrateur-judiciaire/ia/pseudonymes'
import { resolveSanitizedToken, sanitizeContextForLLM } from '@/lib/ai/sanitize-context'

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

/** Étape locale en échec : rien n'a été envoyé. Le message est fixe et ne porte aucun nom. */
export class ErreurPreparationLocale extends Error {
  constructor(readonly etape: 'noms' | 'remplacement' | 'controle') {
    super(`Préparation locale de l'envoi à l'IA impossible (${etape}) : rien n'a été envoyé`)
    this.name = 'ErreurPreparationLocale'
  }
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

/** Extension d'un nom de fichier (« .pdf »), gardée telle quelle. */
const EXTENSION = /\.[\p{L}\p{N}]{1,5}$/u
/** « - », « _ » ou « . » collés à un mot ; entourés d'espaces (« A - B »), ils restent. */
const LIAISON_DE_FICHIER = /(?<=[\p{L}\p{N}])[-_.\u2010\u2011]+|[-_.\u2010\u2011]+(?=[\p{L}\p{N}])/gu

/**
 * Nom d'un fichier tel qu'il sera lu : ses mots décollés, pour qu'un nom d'un seul mot y soit reconnu comme dans une
 * phrase (« 2026-12-Duffour.pdf »). L'extension ne change pas. Se lit sur le nom dont les adresses e-mail sont déjà
 * masquées : un jeton « <email:…> » n'a ni « - », ni « _ », ni « . », il reste entier.
 */
function nomDeFichierLisible(nom: string): string {
  const extension = EXTENSION.exec(nom)?.[0] ?? ''
  const radical = nom.slice(0, nom.length - extension.length)
  return radical.replaceAll(LIAISON_DE_FICHIER, ' ').trim() + extension
}

/** Champ provisoire : le nom du fichier tel qu'il a été choisi, lu lui aussi ; il ne part jamais. */
const NOM_FICHIER_CHOISI = 'nomFichierChoisi'

interface Preparation {
  corps: Record<string, unknown>
  retablir: (texte: string) => string
}

function preparer(corps: Record<string, unknown>, repertoireBase: RepertoireNoms, nomsEcran: readonly string[]): Preparation {
  const telsQuels = Object.fromEntries(Object.entries(corps).filter(([champ]) => CHAMPS_ENVOYES_TELS_QUELS.has(champ)))
  const aTraiter = Object.fromEntries(Object.entries(corps).filter(([champ]) => !CHAMPS_ENVOYES_TELS_QUELS.has(champ)))
  let traite: Record<string, unknown>
  let retablirNoms: (texte: string) => string
  let jetons: Map<string, string>
  let repertoire: RepertoireNoms
  try {
    // Adresses e-mail d'abord, sur le nom du fichier tel qu'il a été choisi : décollée, une adresse ne se lit plus.
    const { sanitized, tokenMap } = sanitizeContextForLLM(aTraiter, { types: ['email'] })
    const options = { contexte: estObjet(sanitized.contexte) ? sanitized.contexte : undefined, nomsEcran }
    repertoire = completerRepertoire(repertoireBase, options)
    const nomFichier = typeof sanitized.nomFichier === 'string' ? sanitized.nomFichier : null
    const nomLisible = nomFichier === null ? null : nomDeFichierLisible(nomFichier)
    const aLire = nomFichier === null ? sanitized : { ...sanitized, nomFichier: nomLisible, [NOM_FICHIER_CHOISI]: nomFichier }
    const resultat = pseudonymiserAvecRepertoire(aLire, repertoire, options)
    const { [NOM_FICHIER_CHOISI]: nomChoisiLu, ...lu } = resultat.donnees as Record<string, unknown>
    // Rien n'a été reconnu dans le nom décollé : le nom choisi part, lu lui aussi (sans nom reconnu, il est intact).
    traite = nomFichier !== null && lu.nomFichier === nomLisible ? { ...lu, nomFichier: nomChoisiLu } : lu
    retablirNoms = resultat.retablir
    jetons = tokenMap
  } catch {
    // Le message du moteur d'expressions peut épeler un nom : il n'est ni relayé ni écrit.
    throw new ErreurPreparationLocale('remplacement')
  }
  let resteUnNom: boolean
  try {
    resteUnNom = contientNomComplet(repertoire, traite)
  } catch {
    // Contrôle impossible : même règle, rien ne part.
    throw new ErreurPreparationLocale('controle')
  }
  if (resteUnNom) throw new ErreurPreparationLocale('controle')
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
