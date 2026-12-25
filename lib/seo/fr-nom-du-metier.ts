// lib/seo/fr-nom-du-metier.ts
//
// Nom du métier dans les phrases des pages FR métier x ville. Le nom d'un service (lib/data/fr-seo-pages-data.ts) est parfois celui
// d'une activité ou un libellé composé : « un climatisation », « votre petits travaux » et « nos couvreur / toitures » sont fautifs.
// Même souci pour la ville, que ces données écrivent « {city} » : « les communes autour de Aubagne ».

/**
 * Les services dont le nom est une activité ou un libellé composé. Toujours un nom masculin, dont le premier mot prend un « s » au pluriel.
 * 35 caractères au plus : la meta description des hubs /fr/pres-de-chez-moi/ reste sous 160.
 */
const METIERS: Readonly<Record<string, string>> = {
  'nettoyage-encombrants': 'service de nettoyage et de débarras',
  'espaces-verts': 'professionnel des espaces verts',
  'nettoyage-copropriete': 'service de nettoyage de copropriété',
  'nettoyage-terrains': 'service de nettoyage de terrains',
  'vide-maison': 'service de débarras de maison',
  'debouchage-canalisation': 'professionnel du débouchage',
  'couvreur': 'couvreur',
  'climatisation': 'professionnel de la climatisation',
  'macon': 'maçon',
  'store-banne': 'spécialiste des stores et pergolas',
  'renovation': 'professionnel de la rénovation',
  'petits-travaux': 'professionnel des petits travaux',
}

/** « plombier » ou « professionnel de la climatisation » : après « un », « d'un », « votre » ou « notre ». */
export function nomDuMetier(service: { slug: string; name: string }): string {
  return METIERS[service.slug] ?? service.name.toLowerCase()
}

/** « plombiers » ou « professionnels de la climatisation » : après « nos » ou « des ». */
export function nomDuMetierAuPluriel(service: { slug: string; name: string }): string {
  return nomDuMetier(service).replace(/^\S+/, '$&s')
}

/** « de plombier », « d'électricien », « d'Hyères » : « de » s'élide devant une voyelle ou un h, muet dans tous ces noms. */
export function avecDe(nom: string): string {
  return /^[aeiouh]/i.test(nom.normalize('NFD')) ? `d'${nom}` : `de ${nom}`
}

/** Un texte des données avec sa ville : « à {city} » donne « à Aubagne », « autour de {city} » donne « autour d'Aubagne ». */
export function avecVille(texte: string, ville: string): string {
  return texte.replaceAll(/\bde \{city\}/g, avecDe(ville)).replaceAll('{city}', ville)
}
