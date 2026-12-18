// Connexion du salarié : Supabase directement, sans passer par une page du site (demande de Frédéric du
// 24/11/2026). La session est gardée par la WebView (localStorage), qui survit à la fermeture de l'appli, et le
// jeton est rafraîchi tout seul.
//
// `detectSessionInUrl: false` : il n'y a pas de redirection d'authentification ici — aucun fournisseur tiers n'est
// proposé (règle 4.8 d'Apple : offrir « Continuer avec Google » obligerait à offrir aussi « Se connecter avec
// Apple »). Le salarié entre l'adresse e-mail et le mot de passe que son gérant lui a fait choisir à l'invitation.
import { createClient } from '@supabase/supabase-js'

if (__SUPABASE_URL__ === '' || __SUPABASE_ANON_KEY__ === '') {
  // Au build : les deux valeurs viennent de l'environnement (NEXT_PUBLIC_SUPABASE_URL et
  // NEXT_PUBLIC_SUPABASE_ANON_KEY), jamais du dépôt, qui est public.
  throw new Error("Vitfix Equipa : l'adresse ou la clé publique de Supabase manque au build.")
}

export const supabase = createClient(__SUPABASE_URL__, __SUPABASE_ANON_KEY__, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
})
