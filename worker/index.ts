/**
 * Point d'entrée du Worker Cloudflare (wrangler.toml → main) : chemins refusés, cache HTML des pages publiques et
 * en-têtes de mesure autour du Worker généré par `npx @opennextjs/cloudflare build` (.open-next/worker.js), barre finale
 * des routes /api, et tâches planifiées (Cron Triggers de wrangler.toml, handler `scheduled`).
 * Logique et tests : worker/chemins-refuses.ts, tests/worker/chemins-refuses.test.ts,
 * worker/cache-pages-publiques.ts, tests/worker/cache-pages-publiques.test.ts,
 * worker/barre-finale-api.ts, tests/worker/barre-finale-api.test.ts,
 * worker/taches-planifiees.ts, tests/worker/taches-planifiees.test.ts.
 */
/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-ignore — généré par le build OpenNext, absent du dépôt
import openNext from '../.open-next/worker.js'
// @ts-ignore — classes Durable Object exportées par le Worker généré (inutilisées sans binding, gardées telles quelles)
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from '../.open-next/worker.js'
/* eslint-enable @typescript-eslint/ban-ts-comment */
import { avecBarreFinaleApi } from './barre-finale-api'
import { creerGestionnaireAvecCache, type CacheMinimal, type EnvCache, type Gestionnaire } from './cache-pages-publiques'
import { avecCheminsRefuses } from './chemins-refuses'
import { creerTachesPlanifiees, type EnvTaches } from './taches-planifiees'

declare const caches: { default: CacheMinimal }

// Barre finale des routes /api ajoutée juste avant OpenNext, pour les requêtes reçues comme pour les tâches planifiées.
const openNextAvecBarreApi = avecBarreFinaleApi(openNext as Gestionnaire<EnvCache & EnvTaches>)
const gestionnaire = creerGestionnaireAvecCache(openNextAvecBarreApi, () => caches.default)

const worker = {
  // Chemins refusés (404) avant le cache et OpenNext : worker/chemins-refuses.ts.
  fetch: avecCheminsRefuses(gestionnaire).fetch,
  // Les tâches passent par le même gestionnaire que les requêtes (cache contourné pour /api, comme pour un appel reçu).
  scheduled: creerTachesPlanifiees(gestionnaire),
}

export default worker
