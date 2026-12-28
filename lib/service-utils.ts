import type { Service } from '@/lib/types'

/**
 * Étiquette de la fourchette dans la description d'une prestation : [unit:forfait|min:50|max:100]. L'unité ne contient
 * ni crochet ni barre : les exclure garde une recherche proportionnelle à la longueur de la description, que Fixy reçoit
 * aussi du navigateur (même règle que BALISE_FOURCHETTE_EN_FIN, lib/btp/catalogue-prestations.ts).
 */
const ETIQUETTE_FOURCHETTE = /\[unit:([^[\]|]+)\|min:([\d.]+)\|max:([\d.]+)\]/

/** Étiquettes que le catalogue écrit dans une description, celles que getCleanDescription retire à l'affichage. */
const ETIQUETTES_CATALOGUE = /\[(?:unit:[^[\]]+|m²|heure|unité|forfait|ml|scope:(?:mo|mat|frais)|cost:[\d.]+\|margin:[\d.]+)\]/g

/** Unité que dit la description d'une prestation ; null quand aucune étiquette ne la dit. */
export function uniteEtiquetee(description: string | null | undefined): string | null {
  const desc = description || ''
  const etiquette = ETIQUETTE_FOURCHETTE.exec(desc)
  if (etiquette) return etiquette[1]
  // Ancien format, une étiquette par unité.
  if (desc.includes('[m²]')) return 'm2'
  if (desc.includes('[heure]')) return 'heure'
  if (desc.includes('[unité]')) return 'unite'
  return desc.includes('[forfait]') ? 'forfait' : null
}

/**
 * Parse the range tag embedded in service.description: [unit:forfait|min:50|max:100]. Seuls la description et les deux
 * prix sont lus : une prestation réduite à ces champs suffit (lib/devis-prerempli.ts).
 */
export function parseServiceRange(
  service: { description?: string | null; price_ht?: number | null; price_ttc?: number | null },
): { min: number; max: number; unit: string } {
  const desc = service.description || ''
  const match = ETIQUETTE_FOURCHETTE.exec(desc)
  if (match) {
    return { unit: match[1], min: parseFloat(match[2]), max: parseFloat(match[3]) }
  }
  // Fallback: legacy format
  return { unit: uniteEtiquetee(desc) ?? 'forfait', min: service.price_ht || 0, max: service.price_ttc || 0 }
}

/**
 * Description d'une prestation avec cette fourchette, comme l'écrit l'écran des prestations
 * (hooks/dashboard/useServices.ts) : l'étiquette [unit:…|min:…|max:…] remplacée, ou ajoutée au texte ; le texte et les
 * autres étiquettes ([scope:…], [cost:…|margin:…]) restent.
 */
export function descriptionAvecFourchette(
  description: string | null | undefined,
  fourchette: { unit: string; min: number; max: number },
): string {
  const etiquette = `[unit:${fourchette.unit}|min:${fourchette.min}|max:${fourchette.max}]`
  const texte = description || ''
  if (ETIQUETTE_FOURCHETTE.test(texte)) return texte.replace(ETIQUETTE_FOURCHETTE, () => etiquette)
  return texte ? `${texte} ${etiquette}` : etiquette
}

/**
 * Nouveau texte d'une description du catalogue, ses étiquettes gardées (unité et fourchette, scope, coût) : le reste de
 * l'ancienne description, crochets compris, est remplacé.
 */
export function descriptionAvecTexte(description: string | null | undefined, texte: string): string {
  const etiquettes = (description || '').match(ETIQUETTES_CATALOGUE) || []
  return [texte.trim(), ...etiquettes].filter(Boolean).join(' ')
}

/** Human-readable price range label: "50 – 100€/m²" */
export function getPriceRangeLabel(service: Service, onQuoteLabel: string): string {
  const { min, max, unit } = parseServiceRange(service)
  if (min === 0 && max === 0) return onQuoteLabel
  const suffix: Record<string, string> = {
    m2: '€/m²', ml: '€/ml', m3: '€/m³', heure: '€/h',
    forfait: '€', unite: '€/u', arbre: '€/u', kg: '€/kg',
    tonne: '€/t', lot: '€/lot',
  }
  const s = suffix[unit] || '€'
  if (min === max) return `${min}${s}`
  return `${min} – ${max}${s}`
}

/** Get pricing unit suffix: "/m²", "/h", "forfait" */
export function getPricingUnit(service: Service): string {
  const { unit } = parseServiceRange(service)
  const labels: Record<string, string> = {
    m2: '/m²', ml: '/ml', m3: '/m³', heure: '/h',
    forfait: 'forfait', unite: '/u', arbre: '/u', kg: '/kg',
    tonne: '/t', lot: '/lot',
  }
  return labels[unit] || 'forfait'
}

/** Strip range tags from description for display */
export function getCleanDescription(service: Service): string {
  return (service.description || '')
    .replace(/\s*\[unit:[^\]]+\]\s*/g, '')
    .replace(/\s*\[(m²|heure|unité|forfait|ml)\]\s*/g, '')
    .replace(/\s*\[scope:(mo|mat|frais)\]\s*/g, '')
    .replace(/\s*\[cost:[\d.]+\|margin:[\d.]+\]\s*/g, '')
    .trim()
}

/** Parse the cost+margin tag for matériaux: [cost:50|margin:30]. null si absent. */
export function parseServiceCost(service: Service): { cost: number; margin: number } | null {
  const m = (service.description || '').match(/\[cost:([\d.]+)\|margin:([\d.]+)\]/)
  if (!m) return null
  return { cost: parseFloat(m[1]), margin: parseFloat(m[2]) }
}

/** Artisan scope: 'mo' (main d'œuvre, public), 'mat' (matériau, interne) ou 'frais' (frais divers, interne) */
export type ServiceScope = 'mo' | 'mat' | 'frais'

/** Extrait le scope depuis la description (tag [scope:mo|mat|frais]). Défaut = 'mo'. */
export function parseServiceScope(service: Service): ServiceScope {
  const m = (service.description || '').match(/\[scope:(mo|mat|frais)\]/)
  return (m?.[1] as ServiceScope) || 'mo'
}
