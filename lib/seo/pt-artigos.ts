// Articles des concelhos en pt-PT (« no Porto », « na Maia », « em Penafiel »). Module sans données : lib/seo/pt-meta.ts
// le réexporte, et un composant client (le simulateur d'orçamento) peut l'importer sans embarquer CITIES.

/**
 * Concelhos du distrito do Porto qui prennent l'article en pt-PT (« no Porto », « na Maia », « na Trofa », « na Póvoa
 * de Varzim »). Utilisé par les pages concelho des services de district et, depuis l'audit SEO de décembre 2026 (accord
 * du propriétaire le 18/12/2026), par la grille métier x ville, les pages ville, les hubs et les pages de prix. Marco de
 * Canaveses garde « em », comme les titres et seo-portugal/CLAUDE.md ; quatre textes de lib/data/seo-pages-data.ts
 * (introductions de trois pages et page ville) disent « no » ou « do Marco de Canaveses ».
 */
const ARTIGO_CONCELHO: Record<string, 'o' | 'a'> = { Porto: 'o', Maia: 'a', Trofa: 'a', 'Póvoa de Varzim': 'a' }

/** « no » / « na » / « em » devant le nom d'un concelho. */
export function preposicaoEm(nome: string): string {
  const artigo = ARTIGO_CONCELHO[nome]
  return artigo === 'o' ? 'no' : artigo === 'a' ? 'na' : 'em'
}

/** « no Porto », « na Maia », « em Baião ». */
export const emConcelho = (nome: string) => `${preposicaoEm(nome)} ${nome}`

/** « do Porto », « da Maia », « de Baião ». */
export function deConcelho(nome: string): string {
  const artigo = ARTIGO_CONCELHO[nome]
  return `${artigo === 'o' ? 'do' : artigo === 'a' ? 'da' : 'de'} ${nome}`
}

/** « o Porto », « a Maia », « Baião » : le nom du concelho avec son article (« Sobre o Porto »). */
export function concelhoComArtigo(nome: string): string {
  const artigo = ARTIGO_CONCELHO[nome]
  return artigo ? `${artigo} ${nome}` : nome
}

/** « O Porto », « A Maia », « Baião » : le nom du concelho en tête de phrase. */
export function concelhoInicioFrase(nome: string): string {
  const texto = concelhoComArtigo(nome)
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** Les textes de lib/data/seo-pages-data.ts écrivent « em {city} » : « no Porto », « na Maia », « em Penafiel ». */
export function substituirCidade(texto: string, nome: string): string {
  return texto.replace(/\bem \{city\}/g, emConcelho(nome)).replace(/\{city\}/g, nome)
}
