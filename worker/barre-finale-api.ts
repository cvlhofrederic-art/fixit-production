/**
 * Routes /api appelées sans barre finale : le Worker ajoute la barre lui-même, sans redirection.
 *
 * Le site est en `trailingSlash: true` (next.config.ts). Depuis @opennextjs/aws 4.1.15, OpenNext répond 308, avant le
 * middleware, à tout chemin /api sans barre finale, comme `next start`. Les appelants de l'API écrivent pourtant ces
 * adresses sans barre et ne suivent pas tous une redirection : tâches planifiées du Worker (worker/taches-planifiees.ts),
 * curl sans -L de .github/workflows/crons.yml, webhooks, appli Equipa déjà installée (apps/equipe). OpenNext reçoit donc
 * ici la forme canonique : la route répond directement.
 *
 * Même règle qu'OpenNext (isFilePath, @opennextjs/aws/utils/normalize-path.js) : aucune barre quand le dernier segment
 * ressemble à un nom de fichier (un point suivi de lettres ou de chiffres, comme le jeton du lien de désinscription en
 * un clic). Un dernier segment qui contient « % » est laissé à OpenNext, qui le décode avant de décider : au pire une
 * redirection, jamais une boucle.
 * Tests : tests/worker/barre-finale-api.test.ts.
 */
import type { Gestionnaire } from './cache-pages-publiques'

/** Nom de fichier pour OpenNext et Next.js : « rapport.pdf », « v1.2 » ; pas « .env ». */
const NOM_DE_FICHIER = /^[^/]+\.\w+$/

/** Chemin d'une route /api avec la barre finale à ajouter ; `null` s'il n'y a rien à ajouter. */
export function cheminApiAvecBarre(chemin: string): string | null {
  if (!chemin.startsWith('/api/') || chemin.endsWith('/')) return null
  const dernierSegment = chemin.slice(chemin.lastIndexOf('/') + 1)
  if (dernierSegment.includes('%') || NOM_DE_FICHIER.test(dernierSegment)) return null
  return `${chemin}/`
}

/** Gestionnaire qui transmet les routes /api avec leur barre finale (même méthode, en-têtes et corps). */
export function avecBarreFinaleApi<Env>(gestionnaire: Gestionnaire<Env>): Gestionnaire<Env> {
  return {
    fetch(request, env, ctx) {
      const url = new URL(request.url)
      const chemin = cheminApiAvecBarre(url.pathname)
      if (chemin === null) return gestionnaire.fetch(request, env, ctx)
      url.pathname = chemin
      return gestionnaire.fetch(new Request(url, request), env, ctx)
    },
  }
}
