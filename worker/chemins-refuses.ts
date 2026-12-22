/**
 * Requêtes qu'aucune page de Vitfix ne sert, refusées (404) par le Worker avant son cache et avant OpenNext :
 * - `/_next/data/…` : requêtes de données du Pages Router. Le dépôt n'a pas de dossier `pages/` (App Router seulement),
 *   dont le routeur n'en émet jamais ;
 * - paramètre `__nextDataReq` (nom décodé, toute valeur) : OpenNext le pose lui-même sur les requêtes de données, après
 *   le Worker ; aucun client ne l'envoie ;
 * - `/cdn-cgi/image/…` venu de la bordure Cloudflare (en-tête `cf-ray`) : en production, la bordure traite elle-même ces
 *   adresses avant le Worker, et le gestionnaire d'OpenNext qui y répond ne sert qu'en local (sans `cf-ray`, inchangé).
 * Le chemin comparé est celui de l'URL analysée (segments `.` et `..` résolus), échappements `%XX` décodés une fois,
 * en minuscules : une autre écriture du même chemin est refusée aussi.
 * Tests : tests/worker/chemins-refuses.test.ts.
 */
import type { Gestionnaire } from './cache-pages-publiques'

const PREFIXE_DONNEES_PAGES = '/_next/data'
const PARAMETRE_DONNEES_PAGES = '__nextDataReq'
const PREFIXE_IMAGES_BORDURE = '/cdn-cgi/image/'

/** Chemin de l'URL, échappements `%XX` décodés une fois (un `%` qui n'ouvre pas d'échappement reste tel quel), en minuscules. */
function cheminCompare(url: URL): string {
  return url.pathname
    .replace(/%([0-9a-f]{2})/gi, (_echappement, hexa: string) => String.fromCharCode(Number.parseInt(hexa, 16)))
    .toLowerCase()
}

/** Vrai si le Worker répond 404 sans passer la requête à son cache ni à OpenNext. */
export function cheminRefuse(request: Request): boolean {
  const url = new URL(request.url)
  if (url.searchParams.has(PARAMETRE_DONNEES_PAGES)) return true
  const chemin = cheminCompare(url)
  if (chemin.startsWith(PREFIXE_DONNEES_PAGES)) return true
  return chemin.startsWith(PREFIXE_IMAGES_BORDURE) && request.headers.has('cf-ray')
}

/** Enveloppe un gestionnaire : 404 sur les chemins refusés, toute autre requête lui est passée telle quelle. */
export function avecCheminsRefuses<Env>(gestionnaire: Gestionnaire<Env>): Gestionnaire<Env> {
  return {
    async fetch(request, env, ctx) {
      if (cheminRefuse(request)) {
        return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } })
      }
      return gestionnaire.fetch(request, env, ctx)
    },
  }
}
