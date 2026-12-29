import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { COMPANY_TYPES, getCompanyTypesByCountry, getDefaultCompanyType, resolveCompanyType, type Country } from '@/lib/config/companyTypes'
import { mapLegalFormToCode } from '@/lib/devis-utils'
import { formePortugaise, normaliserForme } from '@/lib/formes-juridiques-portugaises'
import { tauxIrc } from '@/lib/fiscalite-pt'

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

/**
 * Pays reçu par un écran, sinon celui de la langue affichée. La page ne passe un pays qu'à une société BTP (celui de sa
 * fiche) : sans lui, l'artisan et les autres métiers gardent leur règle d'avant, la langue.
 */
export function paysOuLangue(pays: Country | null | undefined, isPt: boolean): Country {
  return pays ?? (isPt ? 'PT' : 'FR')
}

/**
 * Pays d'une société BTP pour ses règles (taxes, jours fériés, adresses, documents, catégories…) : celui de sa fiche.
 * La langue de l'écran ne décide que des mots ; elle ne donne le pays que si la fiche est inconnue.
 */
export function paysDeLaSociete(fiche: unknown, isPt: boolean): Country {
  return paysOuLangue(paysFicheBtp(fiche), isPt)
}

/** Clés de companyTypes des formes portugaises reconnues par formePortugaise, quand elles diffèrent de son code. */
const CLES_PT: Readonly<Record<string, string>> = { unipessoal: 'lda_unipessoal', sa: 'sa_pt' }

/**
 * Formes françaises que mapLegalFormToCode ne distingue pas (il range la SASU avec la SAS) ou ne connaît pas (SNC,
 * SCS, SCA, SCOP), dans l'ordre : la SASU avant la SAS, la commandite par actions avant la commandite simple.
 */
const FORMES_FR: ReadonlyArray<{ motif: RegExp; cle: string }> = [
  { motif: /\bsasu\b|actions simplifiee unipersonnelle/, cle: 'sasu' },
  { motif: /\bsca\b|commandite par actions/, cle: 'sca' },
  { motif: /\bscs\b|commandite simple/, cle: 'scs' },
  { motif: /\bsnc\b|nom collectif/, cle: 'snc' },
  // SCOP seulement : ni la SCIC ni une « SARL coopérative » (qui reste une SARL pour mapLegalFormToCode)
  { motif: /\bscop\b|cooperative et participative|cooperative ouvriere de production/, cle: 'scop' },
]

/** Type de société (clé de companyTypes) d'une forme juridique de fiche, s'il appartient au pays ; sinon undefined. */
function typeDeLaForme(forme: unknown, pays: Country): string | undefined {
  if (typeof forme !== 'string' || !forme.trim()) return undefined
  const portugaise = formePortugaise(forme)
  if (pays === 'PT' && !portugaise) return undefined
  if (pays === 'FR' && portugaise) return undefined
  const texte = normaliserForme(forme)
  const cle = portugaise
    ? (CLES_PT[portugaise.code] ?? portugaise.code)
    : (FORMES_FR.find(f => f.motif.test(texte))?.cle ?? mapLegalFormToCode(forme))
  return getCompanyTypesByCountry(pays).some(t => t.key === cle) ? cle : undefined
}

/**
 * Type de société donné par la fiche de la société (sa forme juridique, déclarée à l'inscription et contrôlée au KYC),
 * s'il est reconnu et du pays ; sinon undefined. C'est lui qui fait foi, comme dans les logiciels de gestion : la forme
 * juridique est une donnée de la société, pas un réglage du module comptable (elle est aussi verrouillée dans le
 * formulaire de devis, « définie à l'inscription »).
 */
export function typeDeLaFicheBtp(fiche: unknown, pays: Country): string | undefined {
  if (fiche === null || typeof fiche !== 'object' || !('legal_form' in fiche)) return undefined
  return typeDeLaForme((fiche as { legal_form?: unknown }).legal_form, pays)
}

/**
 * Type de société affiché et calculé pour une société du pays :
 * 1. celui de la forme juridique de sa fiche, s'il est reconnu (il fait foi, l'écran le verrouille) ;
 * 2. sinon celui enregistré, s'il est bien du pays ;
 * 3. sinon le type par défaut du pays (SARL, Lda).
 * Pour l'étape 2 : une société portugaise ne garde qu'un type portugais (« sarl », valeur par défaut de la colonne, et
 * les autres valeurs de la migration 030 sont françaises) ; une société française garde tout sauf un type portugais
 * (« ei » et « micro », inconnus de companyTypes, restent tels quels : les calculs les traitaient déjà ainsi).
 *
 * Avant le 29/11/2026, le type enregistré passait avant la fiche : comme aucun type n'avait jamais pu être enregistré
 * (refus de l'API jusqu'à la PR #878), toutes les sociétés lisaient « sarl », la valeur par défaut de la colonne, et une
 * SAS se voyait « SARL ».
 */
export function typeSocieteDuPays(enregistre: string | null | undefined, formeFiche: unknown, pays: Country): string {
  const deLaFiche = typeDeLaForme(formeFiche, pays)
  if (deLaFiche) return deLaFiche
  const paysDuType = enregistre ? COMPANY_TYPES[enregistre]?.country : undefined
  const garde = pays === 'PT' ? paysDuType === 'PT' : Boolean(enregistre) && paysDuType !== 'PT'
  if (garde && enregistre) return enregistre
  return getDefaultCompanyType(pays).key
}

export interface RegimeTva { cle: string; fr: string; pt: string }

/**
 * Régimes de TVA / IVA proposés selon le pays de la société. Les clés sont celles admises par la colonne
 * settings_btp.regime_tva (migration 030) : le régime normal portugais reprend « reel_normal », le régime particulier
 * d'exonération de l'article 53.º du Código do IVA reprend « franchise » (pas de TVA facturée, comme la franchise
 * française). Les libellés d'une société française restent ceux d'avant ; lus en portugais, ils disent « (França) »,
 * comme les types de société français.
 *
 * Art. 53.º du CIVA (rédaction du Decreto-Lei n.º 35/2025, texte de l'AT lu le 29/11/2026) : sujets passifs ayant leur
 * siège ou domicile au Portugal, sans exportations ni activités connexes, dont le volume d'affaires de l'année civile
 * précédente n'a pas dépassé 15 000 €. Plus de condition de comptabilité organisée ni d'exclusion par forme juridique :
 * une Lda peut en relever sous ce seuil. Le libellé rappelle le seuil.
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
    { cle: 'franchise', fr: 'Exonération, art. 53 du Código do IVA (Portugal, chiffre d’affaires de l’année précédente jusqu’à 15 000 €)', pt: 'Regime especial de isenção (art. 53.º do CIVA, volume de negócios do ano anterior até 15 000 €)' },
  ],
}

/** Régime enregistré s'il existe dans le pays de la société, sinon le régime normal. */
export function regimeTvaDuPays(enregistre: string | null | undefined, pays: Country): string {
  return enregistre && REGIMES_TVA[pays].some(r => r.cle === enregistre) ? enregistre : 'reel_normal'
}

/**
 * Forme juridique du moteur de rentabilité (lib/rentabilite, colonne regime de ref_taux) pour un type de société de
 * companyTypes. Les deux vocabulaires se recouvrent en partie ; sans correspondance, le moteur ne trouvait aucun taux et
 * affichait 0 € de charges :
 * - « lda_unipessoal » s'appelle « unipessoal_lda » dans le moteur ;
 * - société en nom collectif et société en commandite portugaises : sociétés commerciales soumises à l'IRC et à la TSU
 *   patronale sur les salaires, comme la Lda ;
 * - SA française : « sa_fr » ; EURL : « eurl_ir » par défaut (IR de plein droit, CGI art. 8), « eurl_is » quand un taux
 *   d'IS est saisi dans le profil fiscal (option pour l'IS) ;
 * - SNC et SCS françaises (IR par défaut, associés indépendants : taux IS 0 dans companyTypes) : « eurl_ir », charges
 *   sur les salaires sans IS ; SCA (IS, gérance) : « sa_fr » ; SCOP (société à l'IS) : « sarl ».
 * Toutes ces correspondances ne reprennent que des lignes déjà présentes dans ref_taux : aucun taux n'est inventé.
 * - EIRL portugais : « eni » (le titulaire relève de l'IRS, catégorie B, et cotise comme indépendant sur 70 % du chiffre
 *   d'affaires depuis la correction du moteur du 29/11/2026).
 * Reste sans correspondance : la coopérative portugaise (régimes propres, exonérations de l'EBF).
 */
const FORMES_MOTEUR: Readonly<Record<string, string>> = {
  lda_unipessoal: 'unipessoal_lda', snc_pt: 'lda', comandita: 'lda',
  eirl_pt: 'eni', sa: 'sa_fr', snc: 'eurl_ir', scs: 'eurl_ir', sca: 'sa_fr', scop: 'sarl',
}

export function formeMoteurRentabilite(type: string, tauxIs?: number | null): string {
  if (type === 'eurl') return Number(tauxIs) > 0 ? 'eurl_is' : 'eurl_ir'
  return FORMES_MOTEUR[type] ?? type
}

/** Taux du profil fiscal, en pourcentages entiers, tels que l'écran les enregistre. */
interface TauxProfil { taux_is: number; taux_cotisations_patron: number; charges_patronales_pct: number }

/**
 * Taux qui n'ont jamais été saisis par l'utilisateur : ceux que la base pose par défaut (migrations 029 et 030, valeurs
 * françaises). Personne ne saisit exactement ces trois valeurs à la fois pour une forme dont ce ne sont pas les taux.
 * (Une ligne à 21/24/24, ancien défaut portugais de l'écran, peut avoir été saisie : elle n'est pas touchée.)
 */
const TAUX_PAR_DEFAUT: ReadonlyArray<TauxProfil> = [
  { taux_is: 25, taux_cotisations_patron: 45, charges_patronales_pct: 45 },
]

/**
 * Taux légaux de référence d'un type de société (lib/config/companyTypes.ts), arrondis comme l'écran les enregistre.
 * IRC portugais : le taux général de l'année (tauxIrc, lib/fiscalite-pt.ts : 19 % en 2026, 18 % en 2027…), pour toute
 * forme soumise à l'IRC dans companyTypes (taux non nul).
 */
export function tauxDuType(type: string, pays: Country, annee: number = new Date().getFullYear()): TauxProfil {
  const config = resolveCompanyType(type, pays)
  const tauxImpot = pays === 'PT' && config.default_taux_is > 0 ? tauxIrc(annee).general : config.default_taux_is
  return {
    taux_is: Math.round(tauxImpot * 100),
    taux_cotisations_patron: Math.round(config.boss_charge_rate * 100),
    charges_patronales_pct: Math.round(config.employer_charge_rate * 100),
  }
}

function tauxJamaisSaisis(r: Partial<TauxProfil>): boolean {
  return TAUX_PAR_DEFAUT.some(d =>
    Number(r.taux_is) === d.taux_is && Number(r.taux_cotisations_patron) === d.taux_cotisations_patron
    && Number(r.charges_patronales_pct) === d.charges_patronales_pct)
}

interface ReglagesPays extends Partial<TauxProfil> { country: Country; company_type: string; statut_juridique: string; regime_tva: string }

/** Colonnes de settings_btp que reglagesDuPays peut calculer (pays et type de société n'ont pas de colonne). */
const COLONNES_CALCULEES = ['statut_juridique', 'regime_tva', 'taux_is', 'taux_cotisations_patron', 'charges_patronales_pct'] as const

/**
 * Valeurs calculées par reglagesDuPays qui diffèrent de la ligne lue en base : à enregistrer avec la première
 * modification de l'utilisateur. Sans cela, saisir un seul taux faisait sortir la ligne des « taux jamais saisis » et
 * revenir les deux autres aux défauts français de la base, sans moyen de corriger les charges patronales quand le type
 * de société est verrouillé (relecture adverse du 29/11/2026). Les lecteurs de la ligne brute (formulaire de devis,
 * motifs, bourse aux marchés) voient alors eux aussi les bonnes valeurs.
 */
export function valeursCalculeesAEnregistrer(ligne: object, calcules: object): Record<string, unknown> {
  const l = ligne as Record<string, unknown>
  const c = calcules as Record<string, unknown>
  return Object.fromEntries(COLONNES_CALCULEES.filter(k => c[k] !== undefined && c[k] !== l[k]).map(k => [k, c[k]]))
}

/**
 * Réglages lus avec le pays de la société : pays, type de société et régime de TVA alignés sur lui. Les taux (IS/IRC,
 * cotisations du dirigeant, charges patronales) prennent ceux de la forme de la société quand ils n'ont jamais été
 * saisis (valeurs par défaut, TAUX_PAR_DEFAUT) ; des taux saisis par l'utilisateur ne sont jamais touchés, ni les
 * montants. Rend le même objet quand tout est déjà cohérent.
 */
export function reglagesDuPays<T extends ReglagesPays>(reglages: T, pays: Country, formeFiche: unknown): T {
  const type = typeSocieteDuPays(reglages.statut_juridique || reglages.company_type, formeFiche, pays)
  const regime = regimeTvaDuPays(reglages.regime_tva, pays)
  const taux = tauxJamaisSaisis(reglages) ? tauxDuType(type, pays) : null
  const tauxIdentiques = !taux || (taux.taux_is === reglages.taux_is && taux.taux_cotisations_patron === reglages.taux_cotisations_patron
    && taux.charges_patronales_pct === reglages.charges_patronales_pct)
  if (reglages.country === pays && reglages.statut_juridique === type && reglages.company_type === type
    && reglages.regime_tva === regime && tauxIdentiques) {
    return reglages
  }
  return { ...reglages, country: pays, company_type: type, statut_juridique: type, regime_tva: regime, ...(taux ?? {}) }
}
