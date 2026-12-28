// Constantes du build de l'appli « Vitfix Equipa » (apps/equipe/src/globals.d.ts), que le tsc de la racine ne lit pas :
// il en a besoin pour les tests qui importent ses écrans ou ses appels au serveur. Déclarées une fois pour tous.
declare const __SUPABASE_URL__: string
declare const __SUPABASE_ANON_KEY__: string
declare const __BASE_API__: string
