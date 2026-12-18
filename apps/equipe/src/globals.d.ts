// Constantes remplacées à la compilation par le `define` de vite.config.ts. Déclarées ici plutôt que lues dans
// `import.meta.env` : cela évite d'avoir à tirer les types « vite/client », et le tsc de la racine n'entre pas dans
// ce sous-projet (tsconfig.json de la racine exclut « apps »).
declare const __SUPABASE_URL__: string
declare const __SUPABASE_ANON_KEY__: string
declare const __BASE_API__: string

// Feuilles de style importées pour leur effet (main.tsx) : Vite les traite, TypeScript a besoin de le savoir.
declare module '*.css'
