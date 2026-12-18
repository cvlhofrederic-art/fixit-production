// Nœuds JSON-LD des pages PT (phase 1 du plan SEO PT, point 1.6).
//
// Un seul nœud entreprise pour tout le site (`#business`, components/common/CoquilleRacine.tsx) : les pages
// métier x ville décrivent un `Service` fourni par cette entité et servi dans une ville
// (`areaServed`), jamais un `LocalBusiness` avec une adresse de ville. Pas de `FAQPage`
// (résultat enrichi retiré par Google le 07/05/2026) ni de `HowTo` (retiré en 2023), pas
// d'`Offer` ou de `PriceSpecification` sans prix réel visible, pas d'avis auto-attribués.

import { CITIES, type CityData } from '@/lib/data/seo-pages-data'
import { ENTITE_PT } from './entite-pt'
import { nomeDistrito } from './pt-meta'

export const ID_WEBSITE = 'https://vitfix.io/#website'

export function noCidade(city: Pick<CityData, 'name' | 'distrito'>) {
  return {
    '@type': 'City',
    name: city.name,
    containedInPlace: { '@type': 'AdministrativeArea', name: `Distrito ${nomeDistrito(city.distrito)}` },
  }
}

/** Les concelhos de la grille (CITIES), pour `areaServed` du nœud entreprise et des hubs métier. */
export function areaServidaPt() {
  return CITIES.map(noCidade)
}

interface ServicoOptions {
  url: string
  nome: string
  serviceType: string
  descricao: string
  /**
   * Adresse absolue de la photo réelle (chantier ou travaux de l'équipe) affichée sur la page (lib/seo/fotos-obras.ts), quand
   * il y en a une : image principale de la page pour Google (guide « Image SEO », mars 2026). Jamais l'image générique ni un
   * logo.
   */
  imagem?: string
}

const imagemDe = (options: ServicoOptions) => (options.imagem ? { image: options.imagem } : {})

/** Service d'un métier dans une ville : provider = entité unique, areaServed = la ville. */
export function noServicoLocal(options: ServicoOptions & { city: CityData }) {
  return {
    '@type': 'Service',
    '@id': `${options.url}#service`,
    name: options.nome,
    serviceType: options.serviceType,
    description: options.descricao,
    url: options.url,
    inLanguage: 'pt-PT',
    ...imagemDe(options),
    provider: { '@id': ENTITE_PT.id },
    areaServed: noCidade(options.city),
  }
}

/** Service d'un métier sur toute la zone (hubs métier). */
export function noServicoRegional(options: ServicoOptions) {
  return {
    '@type': 'Service',
    '@id': `${options.url}#service`,
    name: options.nome,
    serviceType: options.serviceType,
    description: options.descricao,
    url: options.url,
    inLanguage: 'pt-PT',
    ...imagemDe(options),
    provider: { '@id': ENTITE_PT.id },
    areaServed: areaServidaPt(),
  }
}

/**
 * Service d'une page de district : areaServed = ses distritos (une AdministrativeArea par distrito, nommée comme
 * `containedInPlace` des villes : « Distrito do Porto », « Distrito de Braga », « Distrito de Aveiro »), puis les concelhos
 * servis hors de ces distritos (une City chacun, avec son distrito, comme sur la grille).
 */
export function noServicoDistrito(options: ServicoOptions & { distritos: readonly string[]; concelhos?: readonly Pick<CityData, 'name' | 'distrito'>[] }) {
  return {
    '@type': 'Service',
    '@id': `${options.url}#service`,
    name: options.nome,
    serviceType: options.serviceType,
    description: options.descricao,
    url: options.url,
    inLanguage: 'pt-PT',
    ...imagemDe(options),
    provider: { '@id': ENTITE_PT.id },
    areaServed: [
      ...options.distritos.map((d) => ({ '@type': 'AdministrativeArea', name: `Distrito ${nomeDistrito(d)}` })),
      // Concelhos servis hors de ces distritos (Ponte de Lima du 06 au 15/12/2026, aucun depuis) : la ville et son distrito,
      // comme sur la grille.
      ...(options.concelhos ?? []).map(noCidade),
    ],
  }
}

export function noWebPage(options: { url: string; nome: string; descricao?: string }) {
  return {
    '@type': 'WebPage',
    '@id': `${options.url}#webpage`,
    url: options.url,
    name: options.nome,
    ...(options.descricao ? { description: options.descricao } : {}),
    inLanguage: 'pt-PT',
    isPartOf: { '@id': ID_WEBSITE },
    publisher: { '@id': ENTITE_PT.id },
  }
}

export function noFilAriane(items: { name: string; url: string }[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, item: item.url })),
  }
}

export function grafo(...nos: Record<string, unknown>[]) {
  return { '@context': 'https://schema.org', '@graph': nos }
}
