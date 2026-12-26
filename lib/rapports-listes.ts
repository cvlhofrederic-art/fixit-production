/**
 * Travaux et matériaux d'un rapport d'intervention, un par ligne. Fixy les donne en un seul texte (« Réparation fuite ») :
 * rangé tel quel et lu comme une liste, il faisait tomber tout l'écran Rapports, à chaque ouverture (26/12/2026).
 */
const enListe = (lignes: unknown): string[] => {
  if (Array.isArray(lignes)) return lignes.map((ligne) => String(ligne ?? ''))
  return typeof lignes === 'string' ? lignes.split('\n') : []
}

/** Le même rapport, ses travaux et ses matériaux en listes. */
export function avecListes<R extends { travaux?: unknown; materiaux?: unknown }>(rapport: R): R & { travaux: string[]; materiaux: string[] } {
  return { ...rapport, travaux: enListe(rapport.travaux), materiaux: enListe(rapport.materiaux) }
}
