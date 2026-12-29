// Adresses du site ouvertes depuis l'appli, dans la langue de l'appli. Elles s'ouvrent dans le navigateur du
// système (Browser.open), jamais dans la WebView : l'appli n'affiche aucun site (règle 4.2).
//
// Vérifiées le 26/11/2026 : 200 en pt comme en fr, avec la barre finale (le site est en trailingSlash). L'ancienne
// adresse « /auth/forgot-password » répond 404. La politique de confidentialité doit rester atteignable une fois
// connecté (règle 5.1.1(i) : « within the app in an easily accessible manner ») : l'écran de pointage la propose aussi.
import type { Langue } from './textes'

/** Page de demande de réinitialisation du mot de passe, la même que celle de la connexion du site. */
export function lienMotDePasseOublie(langue: Langue): string {
  return `${__BASE_API__}/${langue}/auth/reset-password/`
}

/** Politique de confidentialité. */
export function lienConfidentialite(langue: Langue): string {
  return `${__BASE_API__}${langue === 'pt' ? '/pt/privacidade/' : '/fr/confidentialite/'}`
}
