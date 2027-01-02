/**
 * Compte extranet : solde signé en chaîne (« +340 € », « -1 240 € »), milliers séparés par l’espace insécable U+00A0
 * (décision du 02/12/2026, #909 · 5), et la même espace avant « € » (réponses du référent métier du 09/12/2026, #990 · c3).
 */
export type CompteExtranetDemo = [nom: string, email: string, lot: string, solde: string, acces: 'actif' | 'inactif']

export const DEMO_COMPTES_EXTRANET: CompteExtranetDemo[] = [
  ['M. Bernard', 'j.bernard@example.com', 'Le Méridien · lot 12', '+340\u00A0€', 'actif'],
  ['Mme Olivier', 'm.olivier@example.com', 'Le Méridien · lot 23', '0\u00A0€', 'actif'],
  ['SCI Belvédère', 'contact@sci-belvedere.example', 'Le Clos des Vignes · lot 5', '-1\u00A0240\u00A0€', 'inactif'],
  ['M. Lefèvre', 'p.lefevre@example.com', 'Villa Montaigne · lot 4', '+85\u00A0€', 'actif'],
  ['Mme Garnier', 'c.garnier@example.com', 'Les Tilleuls · lot 9', '-420\u00A0€', 'actif'],
]
