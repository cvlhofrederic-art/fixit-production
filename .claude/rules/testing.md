# Tests — Commandes et parcours critiques

## Commandes locales
```
npm run test              # Vitest unitaires (~40 fichiers)
npm run test:watch        # Vitest watch mode
npm run test:coverage     # Vitest + couverture
npm run test:e2e          # Playwright E2E (9 specs, Chromium local)
npm run test:e2e:ui       # Playwright UI mode
npm run test:e2e:judiciaire  # E2E du module administrateur judiciaire (build de production, voir plus bas)
```

## Tests unitaires (`tests/`)

### Racine (`tests/*.test.ts`) — 21 fichiers
- **Simulateur V2** (10) : `simulateur-v2-aggregate`, `-artisan-rate`, `-compute`, `-feature-flag`, `-groq-tools`, `-lookup`, `-route.integration`, `-token-substitution`, `-tools`, `-validate`
- **Estimation matériaux** (4) : `estimation-materiaux`, `-engine-errors`, `-extractor`, `-isolation`
- **IA / qualité** : `hallucination-eval`
- **Realtime / storage** : `realtime-reconnect`, `storage-sync`
- **Auth / API** : `auth-helpers-refresh`, `api-client`, `permissions`
- **Devis** : `devis-utils`

### `tests/api/` — 7 fichiers
`auth`, `companies-search`, `health`, `profile-specialties`, `specialties`, `stripe`, `verify-kbis`

### `tests/lib/` — 8 fichiers + dossier `rentabilite/`
`circuit-breaker`, `groq`, `kyc-verification`, `logger`, `rate-limit`, `sanitize`, `stripe`, `validation`

### `tests/prix-2026/` — 3 fichiers + dossiers `aides/`, `data/`
`coefficients`, `data-integrity`, `region-detector`, `types`

## Tests E2E (`e2e/`) — 9 specs
`a11y`, `api`, `artisan`, `artisan-flow`, `auth`, `home`, `security`, `seo`, `simulateur-v2`

## Tests E2E du module administrateur judiciaire (`e2e-judiciaire/`) — 5 specs
`acces`, `coquille`, `tresorerie`, `appels`, `sinistres` (premier lot : écrans sur données réelles, en démonstration et en données réelles).
- Config à part `playwright.judiciaire.config.ts`, job `e2e-judiciaire` de `tests.yml`, Chromium seul.
- Voie A (décision du 16/12/2026) : build de production construit sans aucun secret, avec `NEXT_PUBLIC_SUPABASE_URL` sur un faux serveur d'authentification local (`e2e-judiciaire/faux-serveur-auth.mjs`, 127.0.0.1:54399) qui ne reconnaît que trois jetons fictifs. Le middleware garde ainsi son vrai chemin, sans porte dérobée ni compte réel. Le job liste le compte fictif des parcours dans `AJ_CABINETS_AUTORISES` (accès réservé au cabinet) ; le troisième jeton donne un compte syndic hors liste, renvoyé par le layout du module (`acces.spec.ts`). La CSP du site est levée dans ces seuls parcours (`bypassCSP` de `playwright.judiciaire.config.ts`, décision du 22/12/2026) pour la vérification du compte par le navigateur ; la CSP de production est inchangée. Contrepartie : Chromium n'applique plus la CSP et n'en signale aucune violation, donc ces parcours ne détectent plus les violations de CSP d'un écran (script en ligne, worker blob, nouvel hôte d'API) ; `acces.spec.ts` vérifie seulement que la page envoie l'en-tête.
- Toute requête inattendue (au faux serveur, vers un tiers, vers une API, websockets compris, sauf ceux d’un worker) fait échouer le test. Données fictives saisies à l'écran, date figée.
- En local : build de production avec les variables du job, puis `npm run test:e2e:judiciaire` avec les mêmes variables (`AJ_CABINETS_AUTORISES` est lue à l'exécution) ; jamais le serveur de développement. Un `.next` construit sans le faux serveur (build ordinaire) est refusé avant le lancement du serveur (`e2e-judiciaire/verifier-build.mjs`). Garde-fous : `tests/securite/e2e-judiciaire-garde-fous.test.ts`.

## Parcours critiques — ne jamais casser
1. Création devis par artisan via Fixy AI (voix ou texte)
2. Inscription artisan → vérification → dashboard
3. Inscription client → recherche artisan → mise en relation
4. Commande vocale → analyse → action confirmée
5. Paiement Stripe et échéancier
6. Simulateur Devis V2 (Phase 1 — prix 2026 Tier 1)
7. Module administrateur judiciaire en données réelles : Banque et recouvrement, Appels de fonds, Sinistres (`e2e-judiciaire/tresorerie.spec.ts`, `appels.spec.ts`, `sinistres.spec.ts`)

## CI
- Playwright tourne sur 3 navigateurs sur les PR (chromium/firefox/webkit), sur chromium seul après chaque fusion sur `main` et la nuit (`tests.yml`, avec Vitest)
- Axe-core WCAG (wcag2a + wcag2aa + wcag21aa) bloque sur critiques/sérieuses
- Config Playwright : `playwright.config.ts` (Chromium local, 1 worker en CI)
- **E2E qui exigent l'hydratation React (clavier, clic, focus) → build prod uniquement.** La config lance `npm run dev` en local mais `npm run start` (build prod) en CI. Le dev-server Next (compile à la demande + react-refresh) n'hydrate pas React de façon fiable sous Playwright : ces specs échouent donc en local sur `npm run dev` mais passent en CI. Réf. : specs `syndic-v54-primitives-*` (le pattern clavier Tabs ne se valide qu'en build prod). En local : couvrir la logique en Vitest (`fireEvent`) ou tester contre un build prod (`npm run build` + `npm run start`). Ne pas « réparer » ces specs en les forçant sur le dev-server — la CI est configurée ainsi exprès, ne pas régresser.

## Avant de toucher au Simulateur V2
Lire en priorité les tests `simulateur-v2-*` — couverture dense (la règle TDD est portée par le `CLAUDE.md` racine).
