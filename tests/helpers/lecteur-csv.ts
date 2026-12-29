// tests/helpers/lecteur-csv.ts — relit un CSV comme un tableur réglé sur un séparateur donné, qui peut ne pas être celui
// du fichier (Excel en français ou en portugais coupe au « ; », en anglais à la « , »). Modèle RFC 4180 : un guillemet
// n'ouvre un champ protégé qu'en tout début de champ, ailleurs c'est un caractère ordinaire ; hors champ protégé, un
// retour chariot ou un saut de ligne termine la ligne. Sert aux tests d'injection de formule (F5, F18).
// Limites connues, sans formule exploitable : un nombre seul en tête de ligne (« -1 », laissé intact exprès) reçoit la
// suite de la ligne quand on relit avec l'autre séparateur, et un champ protégé peut commencer par la fin de ligne CRLF
// d'une cellule qui finit par ce séparateur : le critère peut les relever.

const FORMULE = /^[=+\-@\t\r]/
const NOMBRE = /^[+-]?\d+(?:[.,]\d+)?$/

/** Champ protégé lu à partir de `i` (juste après le guillemet ouvrant) : son texte et l'indice qui suit. */
function lireProtege(texte: string, i: number): [string, number] {
  let cellule = ''
  while (i < texte.length) {
    if (texte[i] !== '"') {
      cellule += texte[i++]
      continue
    }
    if (texte[i + 1] !== '"') return [cellule, i + 1]
    cellule += '"'
    i += 2
  }
  return [cellule, i]
}

const finDeChamp = (c: string, separateur: string) => c === separateur || c === '\r' || c === '\n'

/** Toutes les cellules lues, ligne après ligne, avec ce séparateur. */
export function cellulesLues(texte: string, separateur: string): string[] {
  const cellules: string[] = []
  let i = 0
  do {
    let cellule = ''
    if (texte[i] === '"') [cellule, i] = lireProtege(texte, i + 1)
    while (i < texte.length && !finDeChamp(texte[i], separateur)) cellule += texte[i++]
    cellules.push(cellule)
    i += texte[i] === '\r' && texte[i + 1] === '\n' ? 2 : 1
  } while (i <= texte.length)
  return cellules
}

/** Cellules qu'un tableur lirait comme une formule (un nombre seul n'en est pas une). */
export const cellulesFormules = (texte: string, separateur: string): string[] =>
  cellulesLues(texte, separateur).filter((c) => FORMULE.test(c) && !NOMBRE.test(c))
