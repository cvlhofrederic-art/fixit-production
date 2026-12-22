import { defineConfig, devices } from '@playwright/test'

/**
 * Parcours E2E du module administrateur judiciaire, premier lot (Trésorerie, Appels de fonds, Sinistres) : voie A,
 * décision du 16/12/2026. Job e2e-judiciaire de .github/workflows/tests.yml ; commande `npm run test:e2e:judiciaire`.
 *
 * - Build de production À PART, construit sans aucun secret avec NEXT_PUBLIC_SUPABASE_URL = http://127.0.0.1:54399 : le
 *   middleware vérifie la session (cookie fictif posé par les fixtures) auprès du faux serveur d'authentification
 *   (e2e-judiciaire/faux-serveur-auth.mjs), jamais auprès d'une vraie base. Aucune porte dérobée, aucun changement du
 *   code de production. Garde-fous : tests/securite/e2e-judiciaire-garde-fous.test.ts.
 * - Jamais le serveur de développement (.claude/rules/testing.md : il n'hydrate pas React de façon fiable sous
 *   Playwright). En local : `npm run build` avec les variables du job, puis cette config avec les mêmes variables
 *   (AJ_CABINETS_AUTORISES, accès réservé au cabinet, est lue par `next start` à l'exécution) ; un .next construit sans
 *   le faux serveur est refusé avant le lancement du serveur (e2e-judiciaire/verifier-build.mjs).
 * - Les deux serveurs sont toujours lancés par Playwright, jamais réutilisés : un serveur déjà présent sur ces ports,
 *   construit avec d'autres variables, ne doit jamais servir ces tests.
 * - Chromium seul. Données fictives saisies à l'écran : traces au premier nouvel essai et captures en cas d'échec, dans
 *   le rapport publié en artefact (playwright-report-judiciaire/, ignoré par git).
 */
const PORT_APPLICATION = 3100

export default defineConfig({
  testDir: './e2e-judiciaire',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Les nouveaux essais ne servent qu'aux traces (on-first-retry) : un test qui échoue puis passe (« flaky », par exemple
  // une requête imprévue au premier chargement seulement) fait quand même échouer le job.
  failOnFlakyTests: !!process.env.CI,
  // Un seul worker : chaque test a son contexte (base locale neuve), mais le relevé du faux serveur est commun.
  workers: 1,
  // Parcours longs (copropriété, liste des copropriétaires, échéance, exercice, appel) sur un runner partagé.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report-judiciaire', open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT_APPLICATION}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'off',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    // CSP du site levée dans ces parcours SEULEMENT (décision du 22/12/2026 du responsable du projet) : son connect-src
    // n'admet pas le faux serveur, que le navigateur joint pour vérifier le compte (ChargeurApplication, getUser). La CSP
    // de production (lib/securite/csp.ts) est inchangée ; acces.spec.ts vérifie seulement que la page envoie son en-tête.
    // Contrepartie : Chromium n'applique plus la CSP et n'en signale aucune violation, donc ces parcours
    // ne détectent plus les violations de CSP d'un écran (script en ligne, worker blob, nouvel hôte d'API).
    bypassCSP: true,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node e2e-judiciaire/faux-serveur-auth.mjs',
      url: 'http://127.0.0.1:54399/sante',
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: 'pipe',
      stderr: 'pipe',
    },
    {
      // Contrôle bloquant d'abord : un .next construit sans le faux serveur (build ordinaire laissé en local) n'est
      // jamais servi, son middleware joindrait un vrai serveur d'authentification.
      command: `node e2e-judiciaire/verifier-build.mjs && npm run start -- --port ${PORT_APPLICATION} --hostname 127.0.0.1`,
      url: `http://127.0.0.1:${PORT_APPLICATION}/robots.txt`,
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
})
