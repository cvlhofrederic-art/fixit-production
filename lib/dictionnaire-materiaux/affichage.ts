// Petites règles d'affichage du dictionnaire, communes à ses deux écrans (design actuel et design final).

/** Situations montrées d'emblée sur la fiche d'un matériau : un matériau courant (lunettes, gants) sert dans des dizaines. */
export const SITUATIONS_VISIBLES = 12

/** AAAA-MM-JJ → JJ/MM/AAAA, sans dépendre du fuseau ni de la langue du navigateur. */
export function dateLisible(iso: string): string {
  const [annee, mois, jour] = iso.split('-')
  return jour && mois && annee ? `${jour}/${mois}/${annee}` : iso
}

export function extrait(texte: string, max = 110): string {
  return texte.length > max ? `${texte.slice(0, max - 1).trimEnd()}…` : texte
}
