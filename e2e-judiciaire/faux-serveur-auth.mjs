/**
 * Faux serveur d'authentification des parcours E2E du module administrateur judiciaire (voie A, décision du 16/12/2026).
 *
 * Le job e2e-judiciaire de tests.yml construit un build de production avec NEXT_PUBLIC_SUPABASE_URL =
 * http://127.0.0.1:54399 : le middleware (supabase.auth.getUser) vérifie la session auprès de ce serveur, jamais auprès
 * d'une vraie base. Aucun secret, aucune porte dérobée, aucun changement du code de production.
 *
 * - N'écoute que sur 127.0.0.1.
 * - GET /sante : 200 (Playwright attend le serveur par cette adresse : un 404 n'est jamais tenu pour prêt).
 * - GET /auth/v1/user avec « Bearer jeton-fictif-e2e-syndic » ou « …-artisan » : utilisateur fictif de ce rôle.
 * - Toute autre requête (jeton absent ou inconnu, autre route) : 401 ou 404, et elle est notée.
 * - GET /__journal : relevé des requêtes notées, vidé à la lecture ; les fixtures le lisent après chaque test et le
 *   veulent vide (une requête que ce serveur n'attendait pas fait échouer la spec). Seul le test du jeton inconnu
 *   (acces.spec.ts) le lit lui-même et y exige exactement son refus.
 * Seuls la méthode et le chemin nettoyé sont notés (ni requête, ni en-tête), et rien n'est écrit dans un journal.
 */
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

export const HOTE_FAUX_SERVEUR = '127.0.0.1'
export const PORT_FAUX_SERVEUR = 54399

/** Jetons d'accès fictifs, opaques (sans forme JWT), et rôle du compte fictif de chacun. */
const ROLES_PAR_JETON = new Map([
  ['jeton-fictif-e2e-syndic', 'syndic'],
  ['jeton-fictif-e2e-artisan', 'artisan'],
])

const utilisateurFictif = (role) => ({
  id: '00000000-0000-4000-8000-0000000000e2',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'gestionnaire@exemple.test',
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

function repondre(reponse, statut, corps) {
  reponse.writeHead(statut, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  reponse.end(JSON.stringify(corps))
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
    if (methode === 'GET' && chemin === '/auth/v1/user') {
      const jeton = (requete.headers.authorization ?? '').replace(/^Bearer /, '')
      const role = ROLES_PAR_JETON.get(jeton)
      if (role) return repondre(reponse, 200, utilisateurFictif(role))
      imprevues.push('GET /auth/v1/user (jeton absent ou inconnu)')
      return repondre(reponse, 401, { code: 401, msg: 'Jeton absent ou inconnu du faux serveur' })
    }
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
