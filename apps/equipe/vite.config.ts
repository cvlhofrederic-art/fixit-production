// Build de l'application des salariés (« Vitfix Equipa »). Ses écrans sont DANS le binaire : rien n'est chargé
// depuis vitfix.io, qui ne sert plus que d'API. C'est ce qui la distingue de l'appli Vitfix Pro de la racine
// (capacitor.config.ts, server.url) et ce qui la rend soumissible à l'App Store (règle 4.2 d'Apple : une fenêtre
// sur un site est refusée ; les règles 2.5.2 et 4.2.3(ii) visent aussi le chargement du code à distance).
//
// Ce sous-projet n'entre PAS dans le Worker Cloudflare : le Worker est bâti sur le graphe d'imports de Next
// (wrangler.toml, main = worker/index.ts), qu'aucun fichier d'ici n'atteint. L'invariant est gardé par
// tests/mobile/app-equipe-isolee.test.ts. Et le bundle ne va JAMAIS dans public/ : Next y recopie tout dans les
// assets publics du site, où n'importe qui le téléchargerait.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

const racineDepot = fileURLToPath(new URL('../..', import.meta.url))

// L'URL et la clé anonyme de Supabase ne sont PAS écrites dans le dépôt (il est public) : elles arrivent par
// l'environnement, comme pour le site (.github/workflows/deploy-cloudflare.yml). La clé anonyme est publique par
// conception — elle vit déjà dans le JavaScript du site — mais elle n'a pas à être versionnée.
// Lues à chaque appel de la configuration (et non au chargement du module) : tests/mobile/app-equipe-isolee.test.ts
// l'appelle avec et sans ces variables.
export default defineConfig(({ command }) => {
  const urlSupabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
  const cleSupabase = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''
  const baseApi = process.env.NEXT_PUBLIC_APP_URL ?? 'https://vitfix.io'
  // Un build sans ces deux valeurs donnerait une appli qui s'ouvre sur un écran blanc (supabase.ts lève une erreur
  // au lancement) : un tel binaire ne doit jamais partir en revue. Le build échoue donc ici, tout de suite.
  if (command === 'build' && (urlSupabase === '' || cleSupabase === '')) {
    throw new Error(
      'Vitfix Equipa : NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY sont obligatoires pour le build.',
    )
  }
  return {
    plugins: [react()],
    // Chemins relatifs : une WebView `capacitor://` ne résout pas les chemins absolus.
    base: './',
    resolve: {
      alias: {
        // Partage des modules du dépôt (règles de pointage, textes) sans les recopier.
        '@': racineDepot,
      },
    },
    define: {
      __SUPABASE_URL__: JSON.stringify(urlSupabase),
      __SUPABASE_ANON_KEY__: JSON.stringify(cleSupabase),
      __BASE_API__: JSON.stringify(baseApi),
    },
    build: {
      // iOS 15 minimum (IPHONEOS_DEPLOYMENT_TARGET du projet iOS).
      target: 'es2020',
      outDir: 'dist',
      emptyOutDir: true,
    },
  }
})
