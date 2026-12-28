import { supabase } from '@/lib/supabase'

/** Page de connexion du module : celle de son garde (layout.tsx), toujours en français (module en France seulement). */
const PAGE_CONNEXION = '/fr/syndic/login/'

/**
 * Ferme la session de ce navigateur, puis ouvre la page de connexion à la place du module. Rend false si la session n'a
 * pas pu être fermée (réseau, serveur) : elle reste alors ouverte, la page ne change pas, et l'appelant doit le dire.
 *
 * - Portée « local », comme le tableau de bord Syndic : les autres onglets de ce navigateur sont déconnectés aussi (même
 *   session), pas les autres appareils du compte.
 * - Aucune base locale n'est effacée : une base par compte, que son titulaire retrouve à la connexion suivante.
 * - `replace` : l'écran quitté sort de l'historique. Pour les écrans précédents, « retour » redemande la page au serveur,
 *   qui renvoie à la connexion ; ChargeurApplication vide et recharge une page que le navigateur aurait gardée entière.
 * - Jeton expiré que le serveur refuse de renouveler : false aussi, mais le client a lui-même effacé la session et l'a
 *   annoncé (SIGNED_OUT) ; ChargeurApplication vide et recharge la page, qui renvoie à la connexion.
 */
export async function fermerSession(): Promise<boolean> {
  try {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) throw error
  } catch (erreur: unknown) {
    console.warn('VitFix · déconnexion impossible :', erreur instanceof Error ? erreur.name : 'erreur inconnue')
    return false
  }
  window.location.replace(PAGE_CONNEXION)
  return true
}
