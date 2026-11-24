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
import { supabase } from './supabase'

export class ErreurApi extends Error {
  constructor(
    readonly statut: number,
    message: string,
  ) {
    super(message)
    this.name = 'ErreurApi'
  }
}

/** Jeton de la session en cours, rafraîchi au besoin par le client Supabase. */
async function jetonActuel(): Promise<string> {
  const { data, error } = await supabase.auth.getSession()
  if (error !== null) throw new ErreurApi(401, error.message)
  const jeton = data.session?.access_token
  if (jeton === undefined) throw new ErreurApi(401, 'Session absente')
  return jeton
}

interface Options {
  methode?: 'GET' | 'POST'
  corps?: unknown
  requete?: Record<string, string>
}

/**
 * Appelle une route de vitfix.io au nom du salarié connecté. Lève une ErreurApi portant le statut HTTP et le
 * message du serveur, pour que l'écran puisse distinguer « pas relié à une fiche employé » (403) d'une panne.
 */
export async function appelApi<T>(chemin: string, options: Options = {}): Promise<T> {
  const { methode = 'GET', corps, requete } = options
  const parametres = requete === undefined ? '' : `?${new URLSearchParams(requete).toString()}`
  const jeton = await jetonActuel()

  const reponse = await fetch(`${__BASE_API__}${chemin}${parametres}`, {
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
    const message =
      charge !== null && typeof charge === 'object' && 'error' in charge && typeof charge.error === 'string'
        ? charge.error
        : `Erreur ${reponse.status}`
    throw new ErreurApi(reponse.status, message)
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
