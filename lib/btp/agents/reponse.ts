/**
 * Lecture de la réponse d'un agent IA BTP : texte affiché et action proposée par Fixy (balise ##ACTION##).
 * Hors du fichier de la route : une route Next.js n'exporte que ses méthodes HTTP et sa configuration.
 */
import { resolveSanitizedToken } from '@/lib/ai/sanitize-context'
import { normaliserActionFixyBtp, type ActionFixyBtp } from './actions-fixy'

const BALISE_ACTION = /##ACTION##([\s\S]*?)##/
const BALISES = /##(?:ACTION|TOOL)##[\s\S]*?##/g

/**
 * Sépare le texte de la réponse et l'action proposée. Les balises sont toujours retirées du texte ; l'action n'est
 * gardée que si elle est `autorisee` (Fixy, compte qui peut créer un chantier) et exploitable.
 * `tokenMap` : table du masquage des données personnelles, pour remettre en clair une valeur recopiée par l'agent.
 */
export function extraireAction(
  reponse: string,
  autorisee: boolean,
  tokenMap: Map<string, string>,
): { texte: string; action: ActionFixyBtp | null } {
  let action: ActionFixyBtp | null = null
  const trouvee = reponse.match(BALISE_ACTION)
  if (trouvee && autorisee) {
    try {
      const brut = JSON.parse(trouvee[1]) as unknown
      if (brut && typeof brut === 'object' && !Array.isArray(brut)) {
        const enClair = Object.fromEntries(
          Object.entries(brut as Record<string, unknown>).map(([cle, valeur]) => [
            cle,
            typeof valeur === 'string' ? resolveSanitizedToken(valeur, tokenMap) ?? valeur : valeur,
          ]),
        )
        action = normaliserActionFixyBtp(enClair)
      }
    } catch {
      // Balise mal formée : ignorée, le texte reste affiché sans carte de confirmation.
      action = null
    }
  }
  return { texte: reponse.replace(BALISES, '').trim(), action }
}
