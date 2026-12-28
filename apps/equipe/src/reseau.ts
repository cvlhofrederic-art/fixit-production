// Limite d'attente de tout ce qui dépend du réseau (vitfix.io, Supabase). Sans elle, un envoi attend sa réponse dix
// minutes sur iPhone (CapacitorHttp, HttpRequestHandler.swift : 600 000 ms par défaut) : sur un réseau bloqué, « A
// registar... », la connexion et le rafraîchissement du jeton à l'ouverture restaient en attente, sans issue.
//
// Un envoi abandonné n'est pas annulé (CapacitorHttp n'y écoute pas `signal`) : sa réponse tardive est ignorée. Le
// serveur a donc pu enregistrer une entrée abandonnée ici : Pointage.tsx relit l'écran pour le savoir, et la renvoyer ne
// la double pas.
import { ErreurReseau } from './erreurs'

export const LIMITE_MS = 15_000

/**
 * Rejette par une ErreurReseau si rien n'a abouti au bout de 15 secondes. À poser aussi sur les lectures de la session :
 * Supabase les traite l'une après l'autre, chacune avec deux demandes de rafraîchissement quand le jeton a expiré, et
 * abandonne lui-même (AbortError) celle qui attend son verrou depuis 10 secondes.
 */
export async function limiter<T>(attente: Promise<T>): Promise<T> {
  let minuteur: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<never>((_, echouer) => {
    minuteur = setTimeout(echouer, LIMITE_MS)
  })
  try {
    return await Promise.race([attente, limite])
  } catch {
    throw new ErreurReseau()
  } finally {
    clearTimeout(minuteur)
  }
}

/** Comme fetch, avec cette limite. */
export const demander: typeof fetch = (adresse, options) => limiter(fetch(adresse, options))
