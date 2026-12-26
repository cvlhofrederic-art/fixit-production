'use client'

/**
 * IA par cabinet, en deux niveaux (décision du 18/12/2026), côté écran : RIEN ne part quand le niveau est fermé.
 * Le layout serveur écrit sur #aj-root les deux niveaux du cabinet (data-ia-texte, data-ia-pieces) ; useAgentIA et
 * appelOutilIA les lisent ici avant de construire le contexte et avant tout envoi.
 *
 * Ces attributs ne sont pas une frontière de sécurité (un utilisateur peut les changer dans son navigateur) : les
 * routes refusent alors en 403 ia_non_activee. Ils servent à ce qu'un utilisateur de bonne foi n'envoie rien. Ils
 * valent pour la durée de la page : après la pose d'un identifiant, il faut recharger. Après un retrait, le premier
 * 403 ia_non_activee de la route ferme le niveau dans la page (fermerNiveauIA) : les essais suivants ne postent plus.
 */
import type { NiveauIA } from '@/lib/administrateur-judiciaire/autorisation-ia'

/** Vrai seulement si #aj-root porte data-ia-<niveau>="oui". Attribut absent, autre valeur, pas de document : fermé. */
export function niveauIAOuvert(niveau: NiveauIA): boolean {
  if (typeof document === 'undefined') return false
  return document.getElementById('aj-root')?.getAttribute(`data-ia-${niveau}`) === 'oui'
}

/**
 * Ferme le niveau dans la page, jusqu'au rechargement. Appelée quand la route répond 403 ia_non_activee alors que la
 * page croyait le niveau ouvert (identifiant retiré depuis) : sans cela, chaque nouvel essai renverrait le contexte de
 * la base ou la pièce au serveur, pour le même refus.
 */
export function fermerNiveauIA(niveau: NiveauIA): void {
  if (typeof document === 'undefined') return
  document.getElementById('aj-root')?.setAttribute(`data-ia-${niveau}`, 'non')
}

/**
 * Textes affichés quand le niveau est fermé. PROPOSITIONS à valider par le référent métier sur captures (décision du
 * 18/12/2026) : ni « momentanément » ni invitation à réessayer, puisque réessayer ne change rien.
 */
export const MESSAGE_IA_NON_ACTIVEE: Record<NiveauIA, string> = {
  texte: 'Les assistants IA ne sont pas activés pour votre cabinet.',
  pieces: 'La lecture de pièces par l’IA n’est pas activée pour votre cabinet.',
}

/** Rejet commun « IA non activée pour ce niveau », côté agents (avant tout envoi, ou sur le 403 de la route). */
export class ErreurIANonActivee extends Error {
  constructor(readonly niveau: NiveauIA) {
    super(`IA non activée pour le cabinet (niveau ${niveau})`)
    this.name = 'ErreurIANonActivee'
  }
}
