// Conditions d'intervention qu'un pro (artisan ou société BTP) choisit d'afficher au particulier qui le cherche :
// délai pour venir faire la visite, visite gratuite ou payante (prix TTC, déduit ou non des travaux), date à partir
// de laquelle il peut démarrer un chantier, rapport technique pour l'assurance.
//
// Rangées dans profiles_artisan.conditions_intervention (jsonb, migration 20261128q), écrites par Mon profil à travers
// POST /api/artisan-settings (schéma conditionsInterventionSchema de lib/validation.ts, qui reprend ces bornes), lues
// par la recherche (/fr/recherche, /pt/pesquisar) et la fiche publique. Le propriétaire de la fiche peut aussi écrire la
// colonne depuis son navigateur (politique d'écriture de sa fiche) : toute lecture passe donc par
// normaliserConditionsIntervention. Aucune donnée inventée : rien ne s'affiche que le pro n'a pas lui-même renseigné,
// et une valeur illisible est ignorée plutôt que devinée.
//
// Termes : FR « Visite sous 48 h », « TTC », « à partir du 1er décembre » ; PT-PT « Visita no prazo de 48 h »,
// « IVA incluído » (prix com IVA, DL 138/90), « obra », « orçamento aceite ».

export const UNITES_DELAI_VISITE = ['heures', 'jours', 'semaines'] as const
export type UniteDelaiVisite = typeof UNITES_DELAI_VISITE[number]

/** Délai de visite : de 1 à 99 heures, jours ou semaines. */
export const DELAI_VISITE_MAX = 99
/** Prix d'une visite payante, en euros TTC (IVA incluído). */
export const PRIX_VISITE_MAX = 1000

export interface ConditionsIntervention {
  /** Délai pour venir faire la visite ; null : non indiqué. */
  delai_visite: { valeur: number; unite: UniteDelaiVisite } | null
  /** Visite gratuite ou payante ; null : non indiqué. */
  visite: 'gratuite' | 'payante' | null
  /** Prix de la visite payante, en euros TTC ; null pour une visite gratuite ou non indiquée. */
  visite_prix_ttc: number | null
  /** Visite payante : son prix est déduit du montant des travaux si le devis est accepté. */
  visite_deduite: boolean
  /** Début possible d'un chantier : « immediat », une date AAAA-MM-JJ, ou null (non indiqué). */
  debut_travaux: 'immediat' | string | null
  /** Le pro rédige un rapport technique que le client peut transmettre à son assurance. */
  rapport_assurance: boolean
}

export const CONDITIONS_INTERVENTION_VIDES: ConditionsIntervention = {
  delai_visite: null,
  visite: null,
  visite_prix_ttc: null,
  visite_deduite: false,
  debut_travaux: null,
  rapport_assurance: false,
}

const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/** Vrai pour une date AAAA-MM-JJ qui existe au calendrier (refuse 2026-02-30). */
export function estDateIsoValide(valeur: string): boolean {
  const morceaux = DATE_ISO.exec(valeur)
  if (!morceaux) return false
  const [annee, mois, jour] = [Number(morceaux[1]), Number(morceaux[2]), Number(morceaux[3])]
  const date = new Date(Date.UTC(annee, mois - 1, jour))
  return date.getUTCFullYear() === annee && date.getUTCMonth() === mois - 1 && date.getUTCDate() === jour
}

/** Prix en euros avec au plus deux décimales. */
export function estPrixVisiteValide(valeur: unknown): valeur is number {
  if (typeof valeur !== 'number' || !Number.isFinite(valeur) || valeur <= 0 || valeur > PRIX_VISITE_MAX) return false
  return Math.abs(valeur * 100 - Math.round(valeur * 100)) < 1e-6
}

function estObjet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)
}

function lireDelai(brut: unknown): ConditionsIntervention['delai_visite'] {
  if (!estObjet(brut)) return null
  const { valeur, unite } = brut
  if (typeof valeur !== 'number' || !Number.isInteger(valeur) || valeur < 1 || valeur > DELAI_VISITE_MAX) return null
  if (!UNITES_DELAI_VISITE.includes(unite as UniteDelaiVisite)) return null
  return { valeur, unite: unite as UniteDelaiVisite }
}

function lireDebut(brut: unknown): ConditionsIntervention['debut_travaux'] {
  if (brut === 'immediat') return 'immediat'
  return typeof brut === 'string' && estDateIsoValide(brut) ? brut : null
}

/**
 * Conditions lues en base (jsonb que le propriétaire pourrait aussi écrire depuis son navigateur) : chaque champ
 * illisible est ignoré, un prix n'est gardé que pour une visite payante. null si la valeur n'est pas un objet.
 */
export function normaliserConditionsIntervention(brut: unknown): ConditionsIntervention | null {
  if (!estObjet(brut)) return null
  const visite = brut.visite === 'gratuite' || brut.visite === 'payante' ? brut.visite : null
  const payante = visite === 'payante'
  return {
    delai_visite: lireDelai(brut.delai_visite),
    visite,
    visite_prix_ttc: payante && estPrixVisiteValide(brut.visite_prix_ttc) ? brut.visite_prix_ttc : null,
    visite_deduite: payante && brut.visite_deduite === true,
    debut_travaux: lireDebut(brut.debut_travaux),
    rapport_assurance: brut.rapport_assurance === true,
  }
}

/** Vrai si les conditions n'ont rien à afficher. */
export function conditionsSansContenu(conditions: ConditionsIntervention | null | undefined): boolean {
  if (!conditions) return true
  return !conditions.delai_visite && !conditions.visite && !conditions.debut_travaux && !conditions.rapport_assurance
}

/** Date du jour AAAA-MM-JJ dans le fuseau du poste qui affiche (visiteur en France ou au Portugal). */
export function dateDuJourLocale(maintenant: Date = new Date()): string {
  const deux = (n: number) => String(n).padStart(2, '0')
  return `${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}`
}

type Langue = 'fr' | 'pt'

const MOIS: Record<Langue, readonly string[]> = {
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  pt: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
}

/** « 1er décembre 2026 », « 15 décembre 2026 » ; « 1 de dezembro de 2026 ». */
export function formaterDateLongue(dateIso: string, langue: Langue): string {
  const morceaux = DATE_ISO.exec(dateIso)
  if (!morceaux) return dateIso
  const annee = morceaux[1]
  const mois = MOIS[langue][Number(morceaux[2]) - 1]
  const jour = Number(morceaux[3])
  if (langue === 'pt') return `${jour} de ${mois} de ${annee}`
  return `${jour === 1 ? '1er' : jour} ${mois} ${annee}`
}

/** Unités au singulier et au pluriel ; « h » ne s'accorde pas. */
const MOTS_UNITE: Record<Langue, Record<UniteDelaiVisite, readonly [string, string]>> = {
  fr: { heures: ['h', 'h'], jours: ['jour', 'jours'], semaines: ['semaine', 'semaines'] },
  pt: { heures: ['h', 'h'], jours: ['dia', 'dias'], semaines: ['semana', 'semanas'] },
}

/** « 48 h », « 3 jours », « 1 semaine » ; « 48 h », « 3 dias », « 1 semana » (espace insécable : jamais coupé). */
export function formaterDelaiVisite(delai: NonNullable<ConditionsIntervention['delai_visite']>, langue: Langue): string {
  const [singulier, pluriel] = MOTS_UNITE[langue][delai.unite]
  return `${delai.valeur}\u00a0${delai.valeur === 1 ? singulier : pluriel}`
}

/** « 49 € », « 49,50 € » (espace insécable avant le symbole). */
export function formaterPrixVisite(prix: number): string {
  const entier = Number.isInteger(prix)
  const texte = entier ? String(prix) : prix.toFixed(2).replace('.', ',')
  return `${texte}\u00a0€`
}

const MOTS_VISITE: Record<Langue, {
  visite: string; gratuite: string; payante: string; sous: string; prix: (montant: string) => string; deduction: string
}> = {
  fr: {
    visite: 'Visite',
    gratuite: 'Visite gratuite',
    payante: 'Visite payante',
    sous: ' sous ',
    prix: (montant) => `\u00a0: ${montant} TTC`,
    deduction: ', déduits du montant des travaux si le devis est accepté',
  },
  pt: {
    visite: 'Visita',
    gratuite: 'Visita gratuita',
    payante: 'Visita paga',
    sous: ' no prazo de ',
    prix: (montant) => `: ${montant} (IVA incluído)`,
    deduction: ', descontados no valor da obra se o orçamento for aceite',
  },
}

/** Ligne « visite » : délai et prix ensemble ; null si ni l'un ni l'autre n'est indiqué. */
export function texteVisite(conditions: ConditionsIntervention, langue: Langue): string | null {
  const { delai_visite: delai, visite, visite_prix_ttc: prix, visite_deduite: deduite } = conditions
  if (!delai && !visite) return null
  const mots = MOTS_VISITE[langue]
  const sousDelai = delai ? `${mots.sous}${formaterDelaiVisite(delai, langue)}` : ''
  if (visite === 'gratuite') return `${mots.gratuite}${sousDelai}`
  if (visite !== 'payante') return `${mots.visite}${sousDelai}`
  if (prix === null) return `${mots.payante}${sousDelai}`
  return `${mots.payante}${sousDelai}${mots.prix(formaterPrixVisite(prix))}${deduite ? mots.deduction : ''}`
}

/** Ligne « début des travaux » ; une date passée ou du jour se lit « dès maintenant ». */
export function texteDebutTravaux(conditions: ConditionsIntervention, langue: Langue, aujourdhui: string): string | null {
  const debut = conditions.debut_travaux
  if (!debut) return null
  const pt = langue === 'pt'
  if (debut === 'immediat' || debut <= aujourdhui) {
    return pt ? 'Disponível de imediato para iniciar a obra' : 'Disponible dès maintenant pour démarrer vos travaux'
  }
  const date = formaterDateLongue(debut, langue)
  return pt ? `Disponível a partir de ${date} para iniciar a obra` : `Disponible à partir du ${date} pour démarrer vos travaux`
}

export function texteRapportAssurance(conditions: ConditionsIntervention, langue: Langue): string | null {
  if (!conditions.rapport_assurance) return null
  return langue === 'pt' ? 'Relatório técnico para a sua seguradora' : 'Rapport technique pour votre assurance'
}

export type CleCondition = 'visite' | 'debut' | 'rapport'

/** Lignes à afficher, dans l'ordre visite, début des travaux, rapport ; vide si le pro n'a rien indiqué. */
export function lignesConditionsIntervention(
  conditions: ConditionsIntervention | null | undefined,
  langue: Langue,
  aujourdhui: string,
): Array<{ cle: CleCondition; texte: string }> {
  if (!conditions) return []
  const lignes: Array<{ cle: CleCondition; texte: string | null }> = [
    { cle: 'visite', texte: texteVisite(conditions, langue) },
    { cle: 'debut', texte: texteDebutTravaux(conditions, langue, aujourdhui) },
    { cle: 'rapport', texte: texteRapportAssurance(conditions, langue) },
  ]
  return lignes.filter((l): l is { cle: CleCondition; texte: string } => l.texte !== null)
}
