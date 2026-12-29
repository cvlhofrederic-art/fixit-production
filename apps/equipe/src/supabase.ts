// Connexion du salarié : Supabase directement, sans passer par une page du site (demande de Frédéric du
// 24/11/2026). La session est gardée par la WebView (localStorage), qui survit à la fermeture de l'appli, et le
// jeton est rafraîchi tout seul.
//
// `detectSessionInUrl: false` : il n'y a pas de redirection d'authentification ici — aucun fournisseur tiers n'est
// proposé (règle 4.8 d'Apple : offrir « Continuer avec Google » obligerait à offrir aussi « Se connecter avec
// Apple »). Le salarié entre l'adresse e-mail et le mot de passe que son gérant lui a fait choisir à l'invitation.
import { createClient } from '@supabase/supabase-js'
import { demander } from './reseau'

if (__SUPABASE_URL__ === '' || __SUPABASE_ANON_KEY__ === '') {
  // Au build : les deux valeurs viennent de l'environnement (NEXT_PUBLIC_SUPABASE_URL et
  // NEXT_PUBLIC_SUPABASE_ANON_KEY), jamais du dépôt, qui est public.
  throw new Error("Vitfix Equipa : l'adresse ou la clé publique de Supabase manque au build.")
}

/** Clé de la session dans le stockage de la WebView : celle que Supabase prend par défaut, qui garde les sessions déjà ouvertes. */
export const CLE_SESSION = `sb-${new URL(__SUPABASE_URL__).hostname.split('.')[0]}-auth-token`

export const supabase = createClient(__SUPABASE_URL__, __SUPABASE_ANON_KEY__, {
  auth: {
    storageKey: CLE_SESSION,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
  // Connexion et rafraîchissement du jeton : même limite d'attente que les appels à vitfix.io. Un rafraîchissement
  // abandonné ne déconnecte pas : Supabase accepte encore le jeton dont la réponse s'est perdue.
  global: { fetch: demander },
})
