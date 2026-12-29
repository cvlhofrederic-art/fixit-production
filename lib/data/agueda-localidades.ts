// Base géographique du concelho d'Águeda (demande du propriétaire du 06/12/2026) : freguesias actuelles et historiques,
// lugares, quartiers et zones d'activités, avec codes postaux, coordonnées, sources et état de vérification. Fichier généré
// par scripts/seo/agueda-localidades.mjs à partir des instantanés de docs/seo/agueda-localidades/fontes/ (méthode et
// comptes : docs/seo/agueda-localidades/README.md).
//
// Aucune page par localité : la base sert à vérifier ce que les pages d'Águeda nomment (lieux cités dans les textes,
// freguesia d'un chantier réel de data/seo/local-proof.json). Lue par les tests et les scripts seulement : ne pas
// l'importer dans une page (160 Ko de JSON dans le Worker, proche de sa taille maximale).

import base from '@/data/seo/agueda-localidades.json'

export type TipoLocalidade =
  | 'municipality'
  | 'parish'
  | 'former_parish'
  | 'city'
  | 'town'
  | 'village'
  | 'hamlet'
  | 'locality'
  | 'suburb'
  | 'quarter'
  | 'neighbourhood'
  | 'place'
  | 'industrial_area'

export interface LocalidadeAgueda {
  municipality: 'Águeda'
  district: 'Aveiro'
  slug: string
  name: string
  aliases: string[]
  type: TipoLocalidade
  /** `osm` : type donné par OpenStreetMap (place=*) ; `default` : lieu cité sans type connu. */
  type_source?: 'osm' | 'default'
  /** Freguesia en vigueur (Lei n.º 25-A/2025), null pour le concelho. */
  current_parish: string | null
  /** Freguesia d'avant 2013 (vingt), null pour le concelho et les quatre uniões. */
  historical_parish: string | null
  former_parishes?: string[]
  other_historical_parishes?: string[]
  other_current_parishes?: string[]
  postal_codes: string[] | null
  latitude: number | null
  longitude: number | null
  coordinates_note?: string
  source: string[]
  references?: string[]
  /**
   * Au moins deux familles de sources indépendantes la placent dans la même freguesia, aucune ailleurs (Câmara et
   * Wikipédia comptent pour une seule ; la liste du propriétaire ne compte pas).
   */
  verified: boolean
  to_verify?: string
  note?: string
  /** Toujours null : aucune page par localité. */
  seo_page_url: string | null
}

interface BaseAgueda {
  municipality: string
  municipality_code: string
  district: string
  country: string
  country_code: string
  sources: Record<string, string>
  license_note: string
  seo_pages: string[]
  localities: LocalidadeAgueda[]
  excluded: { extinct_places: string[]; unnamed_or_outside_industrial_areas: string[] }
}

export const BASE_AGUEDA = base as BaseAgueda
export const LOCALIDADES_AGUEDA: readonly LocalidadeAgueda[] = BASE_AGUEDA.localities

const TIPOS_ADMINISTRATIVOS = new Set<TipoLocalidade>(['municipality', 'parish', 'former_parish'])

/** Lieux habités, quartiers et zones d'activités (sans le concelho ni les freguesias). */
export const LUGARES_AGUEDA = LOCALIDADES_AGUEDA.filter((l) => !TIPOS_ADMINISTRATIVOS.has(l.type))

/** Les 15 freguesias en vigueur, dans l'ordre de la base. */
export const FREGUESIAS_ATUAIS_AGUEDA = LOCALIDADES_AGUEDA.filter((l) => l.type === 'parish').map((l) => l.name)

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`´]/g, '')
    .replace(/[-\s]+/g, ' ')
    .trim()

/**
 * Localités dont le nom ou un alias correspond (accents, casse, tirets et apostrophes ignorés). Plusieurs résultats =
 * homonymes de freguesias différentes : la freguesia les départage.
 */
export function procurarLocalidadesAgueda(nome: string): LocalidadeAgueda[] {
  const alvo = normalizar(nome)
  if (!alvo) return []
  return LOCALIDADES_AGUEDA.filter((l) => normalizar(l.name) === alvo || l.aliases.some((a) => normalizar(a) === alvo))
}

/** Freguesias en vigueur où se trouve la localité (la principale, puis celles d'un lieu à cheval). */
export function freguesiasAtuaisDe(l: LocalidadeAgueda): string[] {
  return [l.current_parish, ...(l.other_current_parishes ?? [])].filter((f): f is string => Boolean(f))
}
