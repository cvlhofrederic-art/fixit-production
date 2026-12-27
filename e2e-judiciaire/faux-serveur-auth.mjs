/**
 * Faux serveur d'authentification des parcours E2E du module administrateur judiciaire (voie A, décision du 16/12/2026).
 *
 * Le job e2e-judiciaire de tests.yml construit un build de production avec NEXT_PUBLIC_SUPABASE_URL =
 * http://127.0.0.1:54399 : le middleware (supabase.auth.getUser) vérifie la session auprès de ce serveur, jamais auprès
 * d'une vraie base. Aucun secret, aucune porte dérobée, aucun changement du code de production.
 *
 * - N'écoute que sur 127.0.0.1.
 * - GET /sante : 200 (Playwright attend le serveur par cette adresse : un 404 n'est jamais tenu pour prêt).
 * - GET /auth/v1/user avec « Bearer jeton-fictif-e2e-syndic », « …-artisan » ou « …-syndic-hors-liste » : compte fictif
 *   de ce jeton (rôle et identifiant). Le dernier est un syndic d'un autre identifiant, absent de AJ_CABINETS_AUTORISES
 *   du job : le middleware le laisse passer, le layout du module le refuse (acces.spec.ts).
 *   Appelée par le serveur Next (middleware, layout du module : accès réservé au cabinet, #1026), sans en-tête Origin, et
 *   par le navigateur (ChargeurApplication, getUser, #1030) depuis l'origine des parcours : CORS pour cette seule origine,
 *   jamais « * », avec son pré-vol OPTIONS (Playwright le rend lui-même quand la page a des routes, mais il est servi si
 *   jamais il arrive). La CSP du site n'est levée que dans les tests (bypassCSP, décision du 22/12/2026).
 * - Toute autre requête (jeton absent ou inconnu, autre origine, autre route : /rest/v1, Realtime…) : 401, 403 ou 404,
 *   et elle est notée.
 * - GET /__journal : relevé des requêtes notées, vidé à la lecture ; les fixtures le lisent après chaque test et le
 *   veulent vide (une requête que ce serveur n'attendait pas fait échouer la spec). Seul le test du jeton inconnu
 *   (acces.spec.ts) le lit lui-même et y exige exactement son refus.
 * Seuls la méthode et le chemin nettoyé sont notés (ni requête, ni en-tête), et rien n'est écrit dans un journal.
 */
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

export const HOTE_FAUX_SERVEUR = '127.0.0.1'
export const PORT_FAUX_SERVEUR = 54399
/** Origine des parcours (playwright.judiciaire.config.ts) : la seule admise par CORS. */
const ORIGINE_PARCOURS = 'http://127.0.0.1:3100'
/** En-têtes que le client Supabase du navigateur joint à getUser (pré-vol CORS). */
const EN_TETES_CLIENT_SUPABASE = 'authorization, apikey, x-client-info, x-supabase-api-version'

/** Compte FICTIF des parcours, seul cabinet de AJ_CABINETS_AUTORISES du job (ID_COMPTE_FICTIF de session-fictive.ts). */
const ID_COMPTE_PARCOURS = '00000000-0000-4000-8000-0000000000e2'

/** Jetons d'accès fictifs, opaques (sans forme JWT), et compte fictif de chacun. */
const COMPTES_PAR_JETON = new Map([
  ['jeton-fictif-e2e-syndic', { id: ID_COMPTE_PARCOURS, role: 'syndic', email: 'gestionnaire@exemple.test' }],
  ['jeton-fictif-e2e-artisan', { id: ID_COMPTE_PARCOURS, role: 'artisan', email: 'gestionnaire@exemple.test' }],
  // Syndic d'un autre cabinet, hors liste (ID_COMPTE_HORS_LISTE de session-fictive.ts).
  ['jeton-fictif-e2e-syndic-hors-liste', { id: '00000000-0000-4000-8000-0000000000e3', role: 'syndic', email: 'autre-cabinet@exemple.test' }],
])

const utilisateurFictif = ({ id, role, email }) => ({
  id,
  aud: 'authenticated',
  role: 'authenticated',
  email,
  app_metadata: { provider: 'email', role },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00.000Z',
})

/** Chemin de la requête, sans sa requête (?…), réduit aux caractères [A-Za-z0-9/_.-] et à 120 caractères. */
function cheminNettoye(url) {
  let chemin
  try {
    chemin = new URL(url ?? '/', `http://${HOTE_FAUX_SERVEUR}`).pathname
  } catch {
    // Adresse illisible (« // », hôte vide) : notée comme telle, la requête reçoit 404 comme toute route inconnue.
    chemin = '/adresse-illisible'
  }
  return chemin.replace(/[^A-Za-z0-9/_.-]/g, '?').slice(0, 120)
}

const methodeNettoyee = (methode) => (/^[A-Z]{1,10}$/.test(methode ?? '') ? methode : 'AUTRE')

function repondre(reponse, statut, corps, enTetes = {}) {
  reponse.writeHead(statut, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...enTetes })
  reponse.end(JSON.stringify(corps))
}

/** Utilisateur de GET /auth/v1/user (en-têtes CORS donnés pour un appel du navigateur). */
function repondreUtilisateur(requete, reponse, imprevues, cors) {
  const jeton = (requete.headers.authorization ?? '').replace(/^Bearer /, '')
  const compte = COMPTES_PAR_JETON.get(jeton)
  if (compte) return repondre(reponse, 200, utilisateurFictif(compte), cors)
  imprevues.push('GET /auth/v1/user (jeton absent ou inconnu)')
  return repondre(reponse, 401, { code: 401, msg: 'Jeton absent ou inconnu du faux serveur' }, cors)
}

/**
 * GET /auth/v1/user et son pré-vol OPTIONS. Rend false quand la requête n'est pas servie ici (pré-vol sans origine ou
 * sans « Access-Control-Request-Method: GET ») : elle reçoit alors 404 et elle est notée, comme toute route inconnue.
 */
function servirUtilisateur(requete, reponse, methode, imprevues) {
  // Sans en-tête Origin : appel du serveur Next. Avec : appel du navigateur, admis de l'origine des parcours seule.
  const origine = requete.headers.origin
  if (origine !== undefined && origine !== ORIGINE_PARCOURS) {
    imprevues.push(`${methode} /auth/v1/user (origine inattendue)`)
    repondre(reponse, 403, { code: 403, msg: 'Origine inconnue du faux serveur' })
    return true
  }
  const cors = origine ? { 'Access-Control-Allow-Origin': ORIGINE_PARCOURS, Vary: 'Origin' } : {}
  if (methode === 'GET') {
    repondreUtilisateur(requete, reponse, imprevues, cors)
    return true
  }
  if (!origine || requete.headers['access-control-request-method'] !== 'GET') return false
  reponse.writeHead(204, {
    ...cors,
    'Access-Control-Allow-Methods': 'GET',
    'Access-Control-Allow-Headers': EN_TETES_CLIENT_SUPABASE,
    'Access-Control-Max-Age': '600',
  })
  reponse.end()
  return true
}

export function creerFauxServeurAuth() {
  let imprevues = []
  return createServer((requete, reponse) => {
    const methode = methodeNettoyee(requete.method)
    const chemin = cheminNettoye(requete.url)
    if (methode === 'GET' && chemin === '/sante') return repondre(reponse, 200, { pret: true })
    if (methode === 'GET' && chemin === '/__journal') {
      const releve = imprevues
      imprevues = []
      return repondre(reponse, 200, { imprevues: releve })
    }
    const routeUtilisateur = (methode === 'GET' || methode === 'OPTIONS') && chemin === '/auth/v1/user'
    if (routeUtilisateur && servirUtilisateur(requete, reponse, methode, imprevues)) return
    imprevues.push(`${methode} ${chemin}`)
    return repondre(reponse, 404, { code: 404, msg: 'Route inconnue du faux serveur' })
  })
}

// Lancé directement (webServer de playwright.judiciaire.config.ts) : écoute sur 127.0.0.1:54399.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  creerFauxServeurAuth().listen(PORT_FAUX_SERVEUR, HOTE_FAUX_SERVEUR, () => {
    console.log(`Faux serveur d'authentification E2E prêt sur ${HOTE_FAUX_SERVEUR}:${PORT_FAUX_SERVEUR}`)
  })
}
