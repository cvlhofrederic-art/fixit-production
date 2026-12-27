import { fetchAuthentifie } from '@/lib/fetch-authentifie'

/**
 * Candidater, les messages et les évaluations passent par des routes qui exigent le jeton de la session
 * (getAuthUser ne lit que l'en-tête Authorization) : la société BTP l'envoie. Côté artisan, l'appel d'origine est
 * conservé (règle artisan / BTP) ; le même défaut y reste, signalé.
 */
export function appelDuCompte(isSociete: boolean, url: string, options?: RequestInit): Promise<Response> {
  return isSociete ? fetchAuthentifie(url, options) : fetch(url, options)
}

/** Options d'un envoi en JSON. */
export const envoiJson = (corps: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(corps),
})
