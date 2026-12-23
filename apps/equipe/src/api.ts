// Appels à l'API de vitfix.io depuis l'application. Deux choses les rendent possibles :
//
//  1. Les routes acceptent l'authentification par en-tête « Authorization: Bearer <jeton> » (lib/auth-helpers.ts,
//     getUserFromToken) : l'appli n'a pas besoin des cookies du site.
//  2. CapacitorHttp est activé (capacitor.config.ts) : sur un téléphone, fetch passe par le code natif, donc hors
//     du modèle CORS du navigateur. Sans lui, chaque appel depuis « capacitor://localhost » serait bloqué par le
//     téléphone avant d'atteindre le serveur — le dépôt n'expose aucun en-tête Access-Control-Allow-Origin ni
//     aucune route OPTIONS.
//
// L'adresse de base est ABSOLUE (__BASE_API__) : une adresse relative se résoudrait en
// « capacitor://localhost/api/... », qui n'existe pas.
//
// Les échecs sont typés (erreurs.ts) : une coupure réseau (ErreurReseau) ne doit jamais se lire comme une session
// expirée ou un refus, et l'écran traduit le code renvoyé par la route au lieu de l'afficher brut.
import { supabase } from './supabase'
import { ErreurApi, ErreurReseau, erreurDeReseau, STATUT_SESSION } from './erreurs'
import { demander, LIMITE_MS, limiter } from './reseau'

/** Jeton de la session en cours, rafraîchi au besoin par le client Supabase. */
async function jetonActuel(): Promise<string> {
  const { data, error } = await limiter(supabase.auth.getSession())
  // Jeton expiré et serveur injoignable : la session n'est pas perdue, elle sera rafraîchie au retour du réseau.
  if (error !== null && erreurDeReseau(error)) throw new ErreurReseau()
  const jeton = data.session?.access_token
  if (jeton === undefined) throw new ErreurApi(STATUT_SESSION, 'session_absente')
  return jeton
}

interface Options {
  methode?: 'GET' | 'POST'
  corps?: unknown
  requete?: Record<string, string>
}

/**
 * Appelle une route de vitfix.io au nom du salarié connecté. Lève une ErreurReseau si le serveur est injoignable,
 * une ErreurApi portant le statut HTTP et le code renvoyé par la route sinon.
 */
export async function appelApi<T>(chemin: string, options: Options = {}): Promise<T> {
  const { methode = 'GET', corps, requete } = options
  const parametres = requete === undefined ? '' : `?${new URLSearchParams(requete).toString()}`
  const debut = Date.now()
  const jeton = await jetonActuel()
  // Téléphone rangé pendant cette attente : ses minuteurs dorment avec lui, la limite n'a pas joué. Une entrée ou une
  // sortie envoyée au réveil serait datée du réveil par le serveur : elle ne part pas, et l'échec se dit.
  if (methode === 'POST' && Date.now() - debut > LIMITE_MS) throw new ErreurReseau()

  // Ne rejette (ErreurReseau) que si la requête n'a pas abouti : pas de réseau, coupure, délai. Jamais sur un statut HTTP.
  const reponse = await demander(`${__BASE_API__}${chemin}${parametres}`, {
    method: methode,
    headers: {
      Authorization: `Bearer ${jeton}`,
      ...(corps === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  })

  const texte = await reponse.text()
  let charge: unknown = null
  if (texte !== '') {
    try {
      charge = JSON.parse(texte)
    } catch {
      // Réponse qui n'est pas du JSON (page d'erreur d'un intermédiaire réseau) : le statut suffit à décider.
      charge = null
    }
  }

  if (!reponse.ok) {
    const code =
      charge !== null && typeof charge === 'object' && 'error' in charge && typeof charge.error === 'string'
        ? charge.error
        : ''
    throw new ErreurApi(reponse.status, code)
  }

  return charge as T
}

/** Fuseau du téléphone, pour que les heures affichées soient les siennes (le serveur garde des instants UTC). */
export function fuseauDuTelephone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Lisbon'
  } catch {
    return 'Europe/Lisbon'
  }
}
