/**
 * Place des valeurs dans un texte traduit : « {nom} » devient la valeur de ce nom. En un seul passage, pour qu'un texte
 * saisi par l'utilisateur (« {date} », « $& ») reste tel quel.
 */
export function remplir(texte: string, valeurs: Readonly<Record<string, string | number>>): string {
  return texte.replace(/\{(\w+)\}/g, (repere, nom: string) => String(valeurs[nom] ?? repere))
}
