// ── Vitfix Signal — diffusion : jetons de désinscription effacés des événements Sentry (PR 3, lot 6) ────────────────
//
// Cahier PR 3 § 8.2 (« Journalisation ») : l'adresse un clic de l'en-tête List-Unsubscribe
// (/api/vitfixsignal/desinscription/un-clic/<jeton>) est appelée en clair par les messageries. Son jeton ne permet que
// de s'opposer (lib/vitfixsignal/diffusion-lien.ts), mais il reste propre à une personne : il ne part pas chez Sentry.
// Toute chaîne de l'événement (adresse de la requête, nom de la transaction, fils d'Ariane, spans, contextes, message,
// exceptions) est relue et le segment qui suit « …/un-clic/ » devient « [jeton] ». Le jeton de la PAGE n'atteint jamais
// le serveur (il est dans le fragment de l'adresse).
//
// Navigateur (relecture 2 de la PR 3) : la page /<identifiant>/desinscription/ lit son jeton (de page, ou un clic après la
// redirection D-P5b) dans le FRAGMENT de l'adresse, puis l'efface par history.replaceState. Le SDK du navigateur enregistre
// cet effacement comme fil d'Ariane « navigation » dont « from » est l'adresse d'AVANT, fragment compris ; une erreur
// levée avant l'effacement porte le fragment dans request.url. instrumentation-client.ts passe donc chaque fil d'Ariane,
// chaque erreur et chaque transaction par effacerJetonsNavigateurSentryQr : tout jeton de lien de diffusion (forme
// fixe <32 hexadécimaux>.<64 hexadécimaux>), où qu'il soit, devient « [jeton] » ; le chemin de la page reste lisible.
//
// Constat Signal'Eau (plan du 09/12/2026, tâche 5 ; état du 10/12/2026) : le jeton d'un lien du constat (64
// hexadécimaux) ouvre, sans compte, la lecture des réponses du résident et l'envoi de la partie invitée. Il n'est dans
// aucun chemin : la page de l'invité le lit dans le FRAGMENT de son adresse (/<identifiant>/constat/#<jeton>), que le
// SDK du navigateur joint à l'adresse de la page, et ses routes (…/constat/liens/lire, …/constat/liens/reponse) le
// reçoivent dans leur CORPS. Deux protections, côté serveur comme côté navigateur : les 64 hexadécimaux qui suivent
// « /constat/# » deviennent « [jeton] », ainsi que ceux qui suivent « /constat/liens/ » ou « /constat/ » (forme des
// adresses d'avant le 10/12/2026, quand le jeton était dans le chemin : effacement gardé en défense en profondeur) ; le
// reste de l'adresse reste lisible. Et, serveur et edge, un événement d'une route de l'API du constat perd request.data
// (jeton, réponses, noms, signature), quelle que soit la version du SDK ; les autres routes gardent le leur. Le jeton
// est effacé AVANT le caviardage des numéros de téléphone (beforeSend du serveur et du navigateur), qui couperait ses
// suites de chiffres en morceaux que la forme fixe ne reconnaîtrait plus.
//
// Toute route, serveur et edge : le SDK joint la requête à chaque événement, en clair. Les cookies et les en-têtes qui ne
// servent pas au diagnostic (session du visiteur, secret d'une tâche planifiée) sont retirés. Depuis le Worker, le SDK du
// serveur n'envoie rien (docs/conformite/sentry-alerts.md) ; celui de l'edge (middleware) a son propre transport.
//
// Pages communes du site : les mêmes fonctions effacent les secrets des autres adresses (invitation d'équipe ou de résident,
// suivi, offre d'un fournisseur… : lib/securite/secrets-adresse.ts).
//
// Module pur, sans dépendance serveur : importé par sentry.server.config.ts, sentry.edge.config.ts (beforeSend et
// beforeSendTransaction : effacerJetonsServeurSentryQr), instrumentation-client.ts (beforeBreadcrumb, beforeSend,
// beforeSendTransaction, beforeSendSpan : effacerJetonsNavigateurSentryQr), et par les tests.

// Chemins relatifs : ce module est chargé par sentry.server.config.ts et sentry.edge.config.ts, hors de l'alias « @/ ».
import { effacerSecretsAdresse } from '../securite/secrets-adresse'
import { ANCIEN_PREFIXE_API_QR } from './ancien-nom'

/**
 * Segment qui suit le préfixe un clic, jusqu'au prochain séparateur d'adresse ou de texte. Deux préfixes : l'adresse
 * actuelle et celle des messages envoyés avant le renommage du produit (réécrite vers la même route : l'événement porte
 * l'adresse d'origine ; transition : lib/vitfixsignal/ancien-nom.ts, bloc B).
 */
const MOTIF_JETON_UN_CLIC = new RegExp(
  String.raw`((?:/api/vitfixsignal|${ANCIEN_PREFIXE_API_QR})/desinscription/un-clic/)[^/?#\s"'<>]+`, 'g')

/**
 * Jeton d'un lien de diffusion, de page ou un clic (`<identifiant, 32 hex>.<HMAC-SHA-256, 64 hex>`), où qu'il soit : en
 * fragment, en chemin ou dans un texte. Insensible à la casse ; sur-effacer est sans risque.
 */
const MOTIF_JETON_DIFFUSION = /[a-f0-9]{32}\.[a-f0-9]{64}/gi

/**
 * Jeton d'un lien du constat (64 hexadécimaux) dans le fragment de la page de l'invité
 * (« /<identifiant>/constat/#<jeton> ») ou, avant le 10/12/2026, dans le chemin d'une route de l'invité
 * (« /constat/liens/<jeton> ») ou de sa page (« /<identifiant>/constat/<jeton>/ ») ; préfixe gardé. Quantificateurs
 * fixes : aucun retour arrière. Insensible à la casse ; sur-effacer est sans risque.
 */
const MOTIF_JETON_CONSTAT = /(\/constat\/(?:liens\/|#)?)[a-f0-9]{64}/gi

/** Profondeur au-delà de laquelle l'événement n'est plus parcouru (un événement Sentry est peu profond). */
const PROFONDEUR_MAX = 64

/**
 * Portées que le SDK joint à toute transaction (sdkProcessingMetadata) et retire avant l'envoi. Elles mènent à son client,
 * en partie en lecture seule : les parcourir levait une exception, et aucune transaction n'arrivait chez Sentry.
 */
const PORTEES_DU_SDK = new Set(['capturedSpanScope', 'capturedSpanIsolationScope'])

/** Le texte, jeton un clic remplacé par « [jeton] » (toutes ses occurrences). */
export function effacerJetonsUnClicQr(texte: string): string {
  return texte.replace(MOTIF_JETON_UN_CLIC, '$1[jeton]')
}

/** Le texte, tout jeton de lien de diffusion (de page ou un clic, fragment compris) remplacé par « [jeton] ». */
export function effacerJetonsDesinscriptionQr(texte: string): string {
  return effacerJetonsUnClicQr(texte).replace(MOTIF_JETON_DIFFUSION, '[jeton]')
}

/** Le texte, jeton de tout lien du constat (route ou page de l'invité) remplacé par « [jeton] ». */
export function effacerJetonsConstatQr(texte: string): string {
  return texte.replace(MOTIF_JETON_CONSTAT, '$1[jeton]')
}

/**
 * Clé d'API passée en paramètre d'adresse (`api_key=…`, seule forme acceptée par InvoiceXpress, lib/invoicexpress/api.ts) :
 * une requête sortante du serveur peut finir dans un fil d'Ariane ou un span Sentry avec son adresse complète.
 */
const MOTIF_CLE_API = /(\bapi_key=)[^&#\s"'<>]+/gi

/** Serveur : jeton un clic, jeton du constat, clés d'API et secrets des autres adresses du site. */
const effacerJetonsServeurQr = (texte: string): string =>
  effacerSecretsAdresse(effacerJetonsConstatQr(effacerJetonsUnClicQr(texte))).replace(MOTIF_CLE_API, '$1[cle]')

/** Navigateur : tout jeton de lien de diffusion (fragment compris), jeton du constat et secrets des autres adresses. */
const effacerJetonsNavigateurQr = (texte: string): string =>
  effacerSecretsAdresse(effacerJetonsConstatQr(effacerJetonsDesinscriptionQr(texte)))

function parcourir(valeur: unknown, effacer: (texte: string) => string, vus: WeakSet<object>, profondeur: number): unknown {
  if (typeof valeur === 'string') return effacer(valeur)
  if (typeof valeur !== 'object' || valeur === null || profondeur > PROFONDEUR_MAX || vus.has(valeur)) return valeur
  vus.add(valeur)
  if (Array.isArray(valeur)) {
    for (let i = 0; i < valeur.length; i++) valeur[i] = parcourir(valeur[i], effacer, vus, profondeur + 1)
    return valeur
  }
  const objet = valeur as Record<string, unknown>
  for (const cle of Object.keys(objet)) {
    if (!PORTEES_DU_SDK.has(cle)) objet[cle] = parcourir(objet[cle], effacer, vus, profondeur + 1)
  }
  return objet
}

/**
 * Routes de l'API du constat, adresse actuelle et ancienne : leur corps porte les réponses du résident ou de l'invité,
 * des noms et une signature.
 */
const ROUTES_API_CONSTAT = ['/vitfixsignal/constat/', `${ANCIEN_PREFIXE_API_QR}/constat/`] as const

/** En-têtes gardés, pour le diagnostic : une liste de ce qui reste, pour qu'un nouvel en-tête secret ne parte pas. */
const ENTETES_GARDES = new Set(['accept-language', 'content-type', 'referer', 'user-agent'])

/**
 * Requête d'un événement du serveur : cookies retirés, en-têtes réduits à ceux du diagnostic, et leur copie retirée des
 * attributs de la trace (@sentry/nextjs, addHeadersAsAttributes). Le corps est retiré aussi pour une route de l'API du
 * constat (adresse de la requête, ou nom de la transaction à défaut) : ni sendDefaultPii ni la taille de corps capturée ne
 * sont fixés, et selon la version du SDK un événement du serveur peut emporter request.data.
 */
function allegerRequete(evenement: unknown): void {
  if (typeof evenement !== 'object' || evenement === null) return
  const { contexts, request, transaction } = evenement as {
    contexts?: { trace?: { data?: Record<string, unknown> } }; request?: unknown; transaction?: unknown
  }
  const trace = contexts?.trace
  if (trace?.data) {
    trace.data = Object.fromEntries(Object.entries(trace.data).filter(([cle]) => !cle.startsWith('http.request.header.')))
  }
  if (typeof request !== 'object' || request === null) return
  const requete = request as Record<string, unknown>
  delete requete.cookies
  if (requete.headers) {
    requete.headers = Object.fromEntries(Object.entries(requete.headers).filter(([nom]) => ENTETES_GARDES.has(nom.toLowerCase())))
  }
  const adresses = [requete.url, transaction].filter((adresse): adresse is string => typeof adresse === 'string')
  if (adresses.some((adresse) => ROUTES_API_CONSTAT.some((route) => adresse.includes(route)))) delete requete.data
}

/**
 * Serveur et edge : événement Sentry (erreur ou transaction) modifié EN PLACE puis rendu ; chaque chaîne, à toute
 * profondeur (structure cyclique comprise), a son jeton un clic et son jeton du constat effacés ; la requête perd ses
 * cookies et ses en-têtes inutiles au diagnostic, et son corps pour une route de l'API du constat.
 */
export function effacerJetonsServeurSentryQr<E>(evenement: E): E {
  allegerRequete(evenement)
  return parcourir(evenement, effacerJetonsServeurQr, new WeakSet<object>(), 0) as E
}

/**
 * Navigateur : événement, transaction ou fil d'Ariane Sentry modifié EN PLACE puis rendu ; tout jeton de lien de diffusion
 * (fragment de l'adresse compris) et tout jeton du constat effacés de chaque chaîne, à toute profondeur.
 */
export function effacerJetonsNavigateurSentryQr<E>(evenement: E): E {
  return parcourir(evenement, effacerJetonsNavigateurQr, new WeakSet<object>(), 0) as E
}
