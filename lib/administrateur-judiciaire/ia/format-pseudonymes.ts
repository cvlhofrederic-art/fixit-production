/**
 * Contrôle de format fait par le serveur sur ce que le navigateur envoie aux routes d'IA du module (décision du
 * 18/12/2026) : les pseudonymes sont posés dans le navigateur (ia/envoi-ia.ts) ; le serveur ne les pose plus, ne
 * connaît aucun nom et ne rétablit rien. Il vérifie seulement que le travail a été fait :
 * - `pseudonymes: 1` dans le corps (une page restée ouverte depuis une version précédente enverrait des noms en clair) ;
 * - chaque champ de nom du contexte est nul, sans lettre (« — ») ou au format d'un pseudonyme.
 * Sinon la route répond 400 sans appeler le modèle. Ce contrôle est un filet de forme : il ne dit rien des textes
 * libres. Fichier pur, sans dépendance : il ne connaît ni la base ni le module des pseudonymes.
 */

/** Valeur attendue du champ `pseudonymes` du corps. */
export const MARQUEUR_PSEUDONYMES = 1

/**
 * Champs du contexte qui portent un nom (forme de `construireContexteAgent`). Même liste que `CHAMPS_NOMS` de
 * ia/pseudonymes.ts, que le navigateur remplace : un test compare les deux.
 */
export const CHAMPS_NOMS_CONTEXTE: ReadonlyArray<{ liste: readonly string[]; champ: string }> = [
  { liste: ['coproprietairesDebiteurs'], champ: 'nom' },
  { liste: ['dossiersImpayes'], champ: 'debiteur' },
  { liste: ['prestataires'], champ: 'nom' },
  { liste: ['contrats'], champ: 'prestataire' },
  { liste: ['ecransDemonstration', 'ordresDeService'], champ: 'presta' },
]

const UN_PSEUDONYME = String.raw`(?:Copropriétaire|Prestataire|Personne) \d{1,4}`
/** « Copropriétaire 3 », ou plusieurs reliés par « ou » (nom porté par plusieurs personnes). */
const PSEUDONYME = new RegExp(`^${UN_PSEUDONYME}(?: ou ${UN_PSEUDONYME})*$`, 'u')

const estObjet = (valeur: unknown): valeur is Record<string, unknown> =>
  typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)

/** Le corps porte le marqueur posé par le navigateur après les pseudonymes. */
export const porteLeMarqueur = (corps: unknown): boolean => estObjet(corps) && corps.pseudonymes === MARQUEUR_PSEUDONYMES

const auFormat = (valeur: unknown): boolean =>
  typeof valeur !== 'string' || !/\p{L}/u.test(valeur) || PSEUDONYME.test(valeur.normalize('NFC'))

/** Vrai si aucun champ de nom du contexte ne porte un nom en clair. Ne rend jamais la valeur fautive. */
export function nomsDuContexteAuFormat(contexte: Record<string, unknown>): boolean {
  return CHAMPS_NOMS_CONTEXTE.every(({ liste, champ }) => {
    const noeud = liste.reduce<unknown>((courant, etape) => (estObjet(courant) ? courant[etape] : undefined), contexte)
    return !Array.isArray(noeud) || noeud.every((element) => !estObjet(element) || auFormat(element[champ]))
  })
}
