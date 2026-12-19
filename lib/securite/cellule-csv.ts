// ── Injection de formule dans les exports CSV (test d'intrusion du 18/12/2026, constats F5 et F18) ─────────────────
//
// Un tableur (Excel, LibreOffice) lit comme une formule toute cellule qui commence par =, +, -, @, une tabulation ou un
// retour chariot : un client inscrit sous le nom « =HYPERLINK(…) » glisserait un lien piégé dans l'Excel de l'artisan
// qui exporte ses clients. Même règle que neutraliserCelluleCsvQr (Vitfix Signal) : une apostrophe devant, AVANT la
// mise entre guillemets, que chaque export garde (son séparateur lui est propre).
//
// La règle vaut aussi à l'intérieur de la valeur, après chaque séparateur possible (« , », « ; », tabulation) ou retour
// à la ligne, guillemets éventuels compris : un tableur réglé sur un autre séparateur que celui du fichier (Excel en
// français ou en portugais coupe au « ; » un fichier séparé par des virgules) n'y reconnaît pas les guillemets, qui ne
// protègent qu'en début de champ, et ouvre là une nouvelle cellule ; il lit « "" » en tête de cette cellule comme un
// texte vide entre guillemets, auquel il colle la suite.
//
// Seule différence, voulue : un nombre, ou un texte qui n'est qu'un nombre (« -12.50 », « -12,5 », « +3 »), reste tel
// quel. Il ne peut pas porter de formule, et l'apostrophe en ferait du texte : un solde débiteur ou un montant négatif
// que le tableur ne saurait plus additionner. Le type number passe toujours (« -5e-17 » d'un arrondi reste un nombre).

const DEBUT_FORMULE = /^[=+\-@\t\r]/
const FORMULE_APRES_SEPARATEUR = /([,;\t\r\n]"*)(?=[=+\-@\t\r])/g
const NOMBRE_SEUL = /^[+-]?\d+(?:[.,]\d+)?$/

/** Texte d'une cellule CSV qui ne peut pas devenir une formule : « =1+1 » → « '=1+1 », « a;=1 » → « a;'=1 », -12.5 → « -12.5 ». */
export function neutraliserCelluleCsv(valeur: unknown): string {
  if (valeur === null || valeur === undefined) return ''
  const texte = String(valeur)
  if (typeof valeur === 'number' || NOMBRE_SEUL.test(texte)) return texte
  const interieur = texte.replace(FORMULE_APRES_SEPARATEUR, "$1'")
  return DEBUT_FORMULE.test(interieur) ? `'${interieur}` : interieur
}
