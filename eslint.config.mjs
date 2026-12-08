import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "scripts/**",
    "*.js",
    "*.cjs",
    // Dev tooling (CJS bootstrap, not part of the application bundle)
    ".claude/**",
    // Worktrees du harness : copies complètes du repo avec leur propre .next —
    // sans ces ignores, `npm run lint` local ne termine jamais (audit P1, TSC-01).
    ".worktrees/**",
    "**/.next/**",
    // Vendored/minified third-party bundles — not source code
    "public/**",
    // Applications mobiles autonomes (apps/equipe) : projets Vite + React, hors du graphe Next. Les règles
    // d'eslint-config-next ne s'y appliquent pas, et `npm run lint` tourne avec un plafond d'avertissements
    // exact (--max-warnings), que du code étranger au site ferait sauter. Chaque sous-projet porte son propre
    // tsconfig.json et se vérifie par `npx tsc --noEmit -p apps/<nom>`.
    "apps/**",
    // Sorties générées (build OpenNext, couverture, Playwright, copies Capacitor) : le plafond
    // --max-warnings est un compte exact, une mesure locale ne doit pas dépendre d'un build passé.
    ".open-next/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "android/app/src/main/assets/public/**",
    "ios/App/App/public/**",
  ]),
  // Relax rules for existing codebase
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "react/no-unescaped-entities": "off",
      "prefer-const": "warn",
      // React Compiler rules — too strict for existing code
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/purity": "off",
      "react-hooks/immutability": "off",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/unsupported-syntax": "warn",
      "react-hooks/globals": "warn",
      "react-hooks/component-hook-factories": "warn",
      "react-hooks/error-boundaries": "warn",
      "react-hooks/config": "warn",
      "react-hooks/gating": "warn",
      "react-hooks/incompatible-library": "warn",
      "react-hooks/use-memo": "warn",
    },
  },
]);

export default eslintConfig;
