/**
 * Aide de test : pose dans le document la racine du module (#aj-root) avec les deux attributs que le layout serveur
 * y écrit (data-ia-texte, data-ia-pieces), lus par components/administrateur-judiciaire/ia/niveau-ia-ouvert.ts.
 * `null` retire la racine (attributs absents : IA fermée).
 */
import type { NiveauIA } from '@/lib/administrateur-judiciaire/autorisation-ia'

export function poserNiveauxIA(niveaux: Record<NiveauIA, boolean> | null): void {
  document.getElementById('aj-root')?.remove()
  if (!niveaux) return
  const racine = document.createElement('div')
  racine.id = 'aj-root'
  racine.setAttribute('data-ia-texte', niveaux.texte ? 'oui' : 'non')
  racine.setAttribute('data-ia-pieces', niveaux.pieces ? 'oui' : 'non')
  document.body.append(racine)
}

/** Cabinet qui a les deux niveaux : état des tests d'écran écrits avant l'autorisation par cabinet. */
export const ouvrirLesDeuxNiveauxIA = () => poserNiveauxIA({ texte: true, pieces: true })
