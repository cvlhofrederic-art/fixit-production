/**
 * Contrôle bloquant des parcours E2E du module administrateur judiciaire, lancé par playwright.judiciaire.config.ts
 * juste avant `npm run start` : le build de production (.next) doit avoir été construit avec
 * NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399 (faux serveur d'authentification). Sinon (par exemple un build
 * ordinaire laissé en local), le middleware enverrait le jeton fictif à un vrai serveur d'authentification : le serveur
 * de l'application n'est pas lancé et les tests s'arrêtent.
 *
 * Next inscrit la valeur des variables NEXT_PUBLIC_* dans le code du build : l'adresse est cherchée dans .next/server
 * (middleware et pages) et .next/static (code du navigateur), jamais dans .next/cache, qui peut garder le code d'un
 * build précédent.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const ADRESSE_FAUX_SERVEUR = 'http://127.0.0.1:54399'

/** Vrai si un fichier JavaScript du dossier (sous-dossiers compris) contient l'adresse du faux serveur. */
function contientAdresse(dossier) {
  if (!existsSync(dossier)) return false
  return readdirSync(dossier, { withFileTypes: true }).some((entree) => {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) return contientAdresse(chemin)
    return /\.(c|m)?js$/.test(entree.name) && readFileSync(chemin, 'utf8').includes(ADRESSE_FAUX_SERVEUR)
  })
}

/** Le build `dossierNext` vise-t-il le faux serveur d'authentification ? */
export const buildPointeVersFauxServeur = (dossierNext) =>
  ['server', 'static'].some((sousDossier) => contientAdresse(join(dossierNext, sousDossier)))

// Lancé directement (webServer de playwright.judiciaire.config.ts, depuis la racine du dépôt).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!buildPointeVersFauxServeur(join(process.cwd(), '.next'))) {
    console.error(
      `Build .next absent ou construit sans NEXT_PUBLIC_SUPABASE_URL=${ADRESSE_FAUX_SERVEUR} : serveur non lancé (le ` +
        'middleware joindrait un vrai serveur d’authentification). Construire avec les variables du job e2e-judiciaire de ' +
        '.github/workflows/tests.yml (npm run build), puis relancer.',
    )
    process.exitCode = 1
  }
}
