import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { COMPANY_TYPES, getCompanyTypesByCountry, getDefaultCompanyType, type Country } from '@/lib/config/companyTypes'
import { mapLegalFormToCode } from '@/lib/devis-utils'
import { formePortugaise } from '@/lib/formes-juridiques-portugaises'

/**
 * Pays d'une société BTP pour ses réglages (profil fiscal, coûts d'équipe, rentabilité) : celui de sa FICHE, comme la
 * langue de ses documents (lib/btp/langue-documents.ts) — fiche en portugais → Portugal, toute autre fiche → France.
 *
 * Avant le 28/11/2026, le pays venait du cookie de langue de l'écran, et le champ « País » ne pouvait pas être
 * enregistré (settings_btp n'a pas de colonne country : l'API refusait la modification). VITFIX CONSTRUÇÕES, société
 * portugaise ouverte sur /pt/pro/dashboard, lisait dans Contabilidade IA « França », « SARL (França) » et « Regime real
 * normal (França) ». Constat de Frédéric du 28/11/2026.
 *
 * Fiche inconnue (pas encore chargée, identité de repli sans langue) : null, l'appelant garde son repli d'avant.
 */
export function paysFicheBtp(fiche: unknown): Country | null {
  if (fiche === null || typeof fiche !== 'object' || !('language' in fiche)) return null
  return langueDocumentsBtp(fiche, '') === 'pt' ? 'PT' : 'FR'
}

/** Clés de companyTypes des formes portugaises reconnues par formePortugaise, quand elles diffèrent de son code. */
const CLES_PT: Readonly<Record<string, string>> = { unipessoal: 'lda_unipessoal', sa: 'sa_pt' }

/** Type de société (clé de companyTypes) d'une forme juridique de fiche, s'il appartient au pays ; sinon undefined. */
function typeDeLaForme(forme: unknown, pays: Country): string | undefined {
  if (typeof forme !== 'string' || !forme.trim()) return undefined
  const portugaise = formePortugaise(forme)
  if (pays === 'PT' && !portugaise) return undefined
  if (pays === 'FR' && portugaise) return undefined
  const cle = portugaise ? (CLES_PT[portugaise.code] ?? portugaise.code) : mapLegalFormToCode(forme)
  return getCompanyTypesByCountry(pays).some(t => t.key === cle) ? cle : undefined
}

/**
 * Type de société affiché et calculé pour une société du pays : celui enregistré s'il est bien du pays ; sinon celui de
 * la forme juridique de la fiche, ou à défaut le type par défaut du pays (SARL, Lda).
 * - Société portugaise : seul un type portugais est gardé. « sarl » (valeur par défaut de la colonne) et toutes les
 *   autres valeurs que la migration 030 admettait (sas, eurl, sasu, ei, micro, sa, scop) sont françaises.
 * - Société française : tout est gardé sauf un type portugais. « ei » et « micro », inconnus de companyTypes, restent
 *   tels quels : les calculs les traitaient déjà ainsi.
 */
export function typeSocieteDuPays(enregistre: string | null | undefined, formeFiche: unknown, pays: Country): string {
  const paysDuType = enregistre ? COMPANY_TYPES[enregistre]?.country : undefined
  const garde = pays === 'PT' ? paysDuType === 'PT' : Boolean(enregistre) && paysDuType !== 'PT'
  if (garde && enregistre) return enregistre
  return typeDeLaForme(formeFiche, pays) ?? getDefaultCompanyType(pays).key
}

export interface RegimeTva { cle: string; fr: string; pt: string }

/**
 * Régimes de TVA / IVA proposés selon le pays de la société. Les clés sont celles admises par la colonne
 * settings_btp.regime_tva (migration 030) : le régime normal portugais reprend « reel_normal », le régime particulier
 * d'exonération de l'article 53.º du Código do IVA reprend « franchise » (pas de TVA facturée, comme la franchise
 * française). Les libellés d'une société française restent ceux d'avant ; lus en portugais, ils disent « (França) »,
 * comme les types de société français.
 */
export const REGIMES_TVA: Readonly<Record<Country, ReadonlyArray<RegimeTva>>> = {
  FR: [
    { cle: 'reel_normal', fr: 'Réel normal', pt: 'Regime real normal (França)' },
    { cle: 'reel_simplifie', fr: 'Réel simplifié', pt: 'Regime real simplificado (França)' },
    { cle: 'franchise', fr: 'Franchise de TVA', pt: 'Franquia de IVA (França)' },
    { cle: 'mini_reel', fr: 'Mini-réel', pt: 'Mini-real (França)' },
  ],
  PT: [
    { cle: 'reel_normal', fr: 'Régime normal de TVA (Portugal)', pt: 'Regime normal' },
    { cle: 'franchise', fr: 'Régime d’exonération, art. 53 du Código do IVA (Portugal)', pt: 'Regime especial de isenção (art. 53.º do CIVA)' },
  ],
}

/** Régime enregistré s'il existe dans le pays de la société, sinon le régime normal. */
export function regimeTvaDuPays(enregistre: string | null | undefined, pays: Country): string {
  return enregistre && REGIMES_TVA[pays].some(r => r.cle === enregistre) ? enregistre : 'reel_normal'
}

/**
 * Forme juridique du moteur de rentabilité (lib/rentabilite, regime des taux de ref_taux) pour un type de société de
 * companyTypes. Les deux vocabulaires se recouvrent, sauf la société unipersonnelle par quotas : « lda_unipessoal »
 * dans companyTypes, « unipessoal_lda » dans le moteur, qui sans cela ne lui trouvait aucun taux (0 € de charges).
 */
export function formeMoteurRentabilite(type: string): string {
  return type === 'lda_unipessoal' ? 'unipessoal_lda' : type
}

interface ReglagesPays { country: Country; company_type: string; statut_juridique: string; regime_tva: string }

/**
 * Réglages lus avec le pays de la société : pays, type de société et régime de TVA alignés sur lui. Ne touche ni aux
 * taux ni aux montants (saisis par l'utilisateur) ; rend le même objet quand tout est déjà cohérent.
 */
export function reglagesDuPays<T extends ReglagesPays>(reglages: T, pays: Country, formeFiche: unknown): T {
  const type = typeSocieteDuPays(reglages.statut_juridique || reglages.company_type, formeFiche, pays)
  const regime = regimeTvaDuPays(reglages.regime_tva, pays)
  if (reglages.country === pays && reglages.statut_juridique === type && reglages.company_type === type && reglages.regime_tva === regime) {
    return reglages
  }
  return { ...reglages, country: pays, company_type: type, statut_juridique: type, regime_tva: regime }
}
