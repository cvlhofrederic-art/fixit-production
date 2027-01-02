const simple = (texte: string): string => texte.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase()

/** Le texte contient ce qui est cherché, sans tenir compte des accents ni des majuscules. */
export const correspond = (texte: string, cherche: string): boolean => simple(texte).includes(simple(cherche.trim()))
