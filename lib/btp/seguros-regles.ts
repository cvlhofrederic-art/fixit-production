import { z } from 'zod'

// ═══════════════════════════════════════════════════════════════════════════════
// Seguros BTP (04/12/2026) : règles pures du module, partagées par la route /api/btp/seguros et l'écran.
// Demande de Frédéric du 04/12/2026 : les assurances des véhicules et de la société, avec leur date de renouvellement,
// dans un même module à deux boutons, « Viaturas » et « Empresa ».
// Table seguros_btp (migration 20261204s) ; la liste des types vit ici (la base ne contrôle que leur forme).
// ═══════════════════════════════════════════════════════════════════════════════

/** Les deux boutons de l'écran : l'assurance d'une viatura, ou celle de l'entreprise. */
export const CATEGORIES_SEGURO = ['vehicule', 'societe'] as const
export type CategorieSeguro = typeof CATEGORIES_SEGURO[number]

/** Types d'assurance proposés pour chaque catégorie (libellés dans lib/btp/seguros-textes.ts). */
export const TYPES_SEGURO = {
  vehicule: ['tiers', 'tous_risques', 'flotte', 'autre'],
  societe: [
    'accidents_travail', 'responsabilite_civile', 'tous_risques_chantier', 'decennale', 'multirisque', 'materiel',
    'sante', 'autre',
  ],
} as const satisfies Record<CategorieSeguro, readonly string[]>

/**
 * Paiement de la prime : nombre de mois couverts par chaque paiement (la prime saisie est celle d'un paiement). Il ne dit
 * pas la durée du contrat, qui se renouvelle à l'année même payé au mois (DUREE_CONTRAT_MOIS) : sinon une police payée
 * au mois serait « à renouveler » en permanence, son échéance tombant toujours sous le seuil de 30 jours.
 */
export const PERIODICITES = { annuelle: 12, semestrielle: 6, trimestrielle: 3, mensuelle: 1 } as const
export type Periodicite = keyof typeof PERIODICITES
const CODES_PERIODICITE = Object.keys(PERIODICITES) as [Periodicite, ...Periodicite[]]

/** Durée d'un contrat d'assurance entre deux renouvellements, en mois. */
export const DUREE_CONTRAT_MOIS = 12

/** Mêmes bornes que les contraintes de la migration 20261204s. */
export const LIMITES_SEGURO = {
  objet: 120, assureur: 120, numeroPolice: 60, intermediaire: 120, notes: 500, primeMax: 9_999_999.99, parSociete: 500,
} as const

/** Une assurance est « à renouveler » à partir de ce nombre de jours avant son échéance (avis de l'assureur : 30 jours). */
export const SEUIL_A_RENOUVELER = 30

const JOUR_MS = 86_400_000
const FORME_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Date du calendrier réelle, au format AAAA-MM-JJ (le 31/02 est refusé). */
export function dateValide(date: unknown): date is string {
  if (typeof date !== 'string') return false
  const m = FORME_DATE.exec(date)
  if (!m) return false
  const [annee, mois, jour] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(annee, mois - 1, jour))
  return d.getUTCFullYear() === annee && d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour
}

const versUtc = (date: string) => Date.parse(`${date}T00:00:00Z`)
const versTexte = (instant: number) => new Date(instant).toISOString().slice(0, 10)

/** Nombre de jours de `de` à `a` (négatif si `a` est passé). */
export function joursEntre(de: string, a: string): number {
  return Math.round((versUtc(a) - versUtc(de)) / JOUR_MS)
}

/** Date décalée de `jours` jours (négatif : avant). */
export function ajouterJours(date: string, jours: number): string {
  return versTexte(versUtc(date) + jours * JOUR_MS)
}

/**
 * Date décalée de `mois` mois, ramenée au dernier jour du mois quand il est plus court : 31/01 + 1 mois = 28/02 (29 les
 * années bissextiles), 29/02/2028 + 12 mois = 28/02/2029.
 */
export function ajouterMois(date: string, mois: number): string {
  const m = FORME_DATE.exec(date)
  if (!m) return date
  const [annee, moisDepart, jour] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])]
  const cible = new Date(Date.UTC(annee, moisDepart + mois, 1))
  const dernierJour = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate()
  cible.setUTCDate(Math.min(jour, dernierJour))
  return versTexte(cible.getTime())
}

/**
 * Échéance proposée par « Renovar » : la date anniversaire suivante du contrat (un an plus tard, quel que soit le
 * paiement) ; pour une assurance expirée depuis plus d'un an, le premier anniversaire après aujourd'hui.
 */
export function echeanceSuivante(echeance: string, aujourdhui: string): string {
  let annees = 1
  let suivante = ajouterMois(echeance, DUREE_CONTRAT_MOIS)
  while (suivante <= aujourdhui && annees < 100) {
    annees += 1
    suivante = ajouterMois(echeance, DUREE_CONTRAT_MOIS * annees)
  }
  return suivante
}

export type EtatSeguro = 'expire' | 'a_renouveler' | 'a_jour'

/** Expirée si l'échéance est passée ; à renouveler du jour J-30 au jour même ; à jour sinon. */
export function etatSeguro(aujourdhui: string, echeance: string): EtatSeguro {
  const jours = joursEntre(aujourdhui, echeance)
  if (jours < 0) return 'expire'
  return jours <= SEUIL_A_RENOUVELER ? 'a_renouveler' : 'a_jour'
}

/** Coût sur un an d'une prime payée à chaque période (au centime). */
export function coutAnnuel(prime: number | null, periodicite: Periodicite): number {
  if (prime === null) return 0
  return Math.round(prime * (12 / PERIODICITES[periodicite]) * 100) / 100
}

// ── Saisie ───────────────────────────────────────────────────────────────────

const texteFacultatif = (max: number) => z.string().trim().max(max).nullish().transform(v => v || null)
const dateSchema = z.string().refine(dateValide)
const primeSchema = z.number().min(0).max(LIMITES_SEGURO.primeMax).nullable()
  .transform(v => (v === null ? null : Math.round(v * 100) / 100))

/**
 * Une assurance saisie. Viatura : une viatura du répertoire, ou à défaut ce qui est assuré écrit en clair (objet) ;
 * entreprise : jamais de viatura. Le type doit être un de ceux de sa catégorie ; le début, s'il est donné, avant
 * l'échéance.
 */
export const seguroSchema = z.object({
  categorie: z.enum(CATEGORIES_SEGURO),
  viaturaId: z.string().uuid().nullable(),
  objet: texteFacultatif(LIMITES_SEGURO.objet),
  typeAssurance: z.string(),
  assureur: z.string().trim().min(1).max(LIMITES_SEGURO.assureur),
  numeroPolice: texteFacultatif(LIMITES_SEGURO.numeroPolice),
  dateDebut: dateSchema.nullable(),
  echeance: dateSchema,
  prime: primeSchema,
  periodicite: z.enum(CODES_PERIODICITE),
  intermediaire: texteFacultatif(LIMITES_SEGURO.intermediaire),
  notes: texteFacultatif(LIMITES_SEGURO.notes),
}).superRefine((s, ctx) => {
  if (!(TYPES_SEGURO[s.categorie] as readonly string[]).includes(s.typeAssurance)) {
    ctx.addIssue({ code: 'custom', path: ['typeAssurance'], message: 'type_invalide' })
  }
  if (s.categorie === 'societe' && s.viaturaId !== null) {
    ctx.addIssue({ code: 'custom', path: ['viaturaId'], message: 'viatura_pour_la_societe' })
  }
  if (s.categorie === 'vehicule' && s.viaturaId === null && s.objet === null) {
    ctx.addIssue({ code: 'custom', path: ['objet'], message: 'viatura_requise' })
  }
  if (s.dateDebut !== null && s.dateDebut > s.echeance) {
    ctx.addIssue({ code: 'custom', path: ['dateDebut'], message: 'debut_apres_echeance' })
  }
})
export type SeguroSaisi = z.infer<typeof seguroSchema>

/** « Renovar » : la nouvelle échéance (après l'actuelle) et, si elle change, la nouvelle prime. */
export const renouvellementSchema = z.object({
  echeance: dateSchema,
  prime: primeSchema.optional(),
})
export type RenouvellementSaisi = z.infer<typeof renouvellementSchema>

// ── Lecture ──────────────────────────────────────────────────────────────────

export interface SeguroEcran {
  id: string
  categorie: CategorieSeguro
  viaturaId: string | null
  objet: string | null
  typeAssurance: string
  assureur: string
  numeroPolice: string | null
  dateDebut: string | null
  echeance: string
  prime: number | null
  periodicite: Periodicite
  intermediaire: string | null
  notes: string | null
  /** Jour (AAAA-MM-JJ) du dernier « Renovar », ou null. */
  renouveleLe: string | null
}

/** Viatura du répertoire Ferramentas e viaturas, telle que l'écran des seguros la montre. */
export interface ViaturaSeguro {
  id: string
  nom: string
  /** Matrícula ou référence interne. */
  reference: string | null
  /** Retirée du répertoire : montrée seulement si une assurance la cite encore. */
  retiree: boolean
}

/** Réponse de GET /api/btp/seguros. */
export interface ContexteSeguros {
  /** Faux tant que la migration 20261204s manque : l'écran le dit et n'écrit rien. */
  disponible: boolean
  /** Accès complet au module : ajouter, modifier, renouveler, supprimer. Sinon, lecture seule. */
  gestion: boolean
  /** Date du jour dans le fuseau du téléphone (AAAA-MM-JJ). */
  aujourdhui: string
  viaturas: ViaturaSeguro[]
  seguros: SeguroEcran[]
}

const texteOuNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

/** Prime lue en base : PostgREST rend un numeric en nombre, parfois en texte. */
function primeLue(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null
}

/** Ligne de seguros_btp telle que lue en base, pour l'écran ; null si elle ne ressemble pas à une assurance. */
export function seguroPourEcran(ligne: Record<string, unknown>): SeguroEcran | null {
  const { id, categorie, echeance, assureur } = ligne
  if (typeof id !== 'string' || typeof assureur !== 'string') return null
  if (!(CATEGORIES_SEGURO as readonly unknown[]).includes(categorie) || !dateValide(echeance)) return null
  const cat = categorie as CategorieSeguro
  const periodicite = typeof ligne.periodicite === 'string' && ligne.periodicite in PERIODICITES ? ligne.periodicite as Periodicite : 'annuelle'
  return {
    id,
    categorie: cat,
    viaturaId: cat === 'vehicule' ? texteOuNull(ligne.viatura_id) : null,
    objet: texteOuNull(ligne.objet),
    typeAssurance: typeof ligne.type_assurance === 'string' ? ligne.type_assurance : 'autre',
    assureur,
    numeroPolice: texteOuNull(ligne.numero_police),
    dateDebut: dateValide(ligne.date_debut) ? ligne.date_debut : null,
    echeance,
    prime: primeLue(ligne.prime),
    periodicite,
    intermediaire: texteOuNull(ligne.intermediaire),
    notes: texteOuNull(ligne.notes),
    renouveleLe: typeof ligne.renouvele_le === 'string' && ligne.renouvele_le.length >= 10 ? ligne.renouvele_le.slice(0, 10) : null,
  }
}

/** Colonnes de seguros_btp à écrire pour une assurance saisie (la viatura est vidée pour l'entreprise). */
export function colonnesDuSeguro(s: SeguroSaisi): Record<string, unknown> {
  return {
    categorie: s.categorie,
    viatura_id: s.categorie === 'vehicule' ? s.viaturaId : null,
    objet: s.objet,
    type_assurance: s.typeAssurance,
    assureur: s.assureur,
    numero_police: s.numeroPolice,
    date_debut: s.dateDebut,
    echeance: s.echeance,
    prime: s.prime,
    periodicite: s.periodicite,
    intermediaire: s.intermediaire,
    notes: s.notes,
  }
}

// ── Écran ────────────────────────────────────────────────────────────────────

/**
 * Par échéance, la plus proche d'abord ; à échéance égale, par assureur, puis par identifiant : le même ordre à chaque
 * lecture (le texte de l'e-mail de rappel ne change pas d'un appel à l'autre).
 */
export function parEcheance<T extends Pick<SeguroEcran, 'id' | 'echeance' | 'assureur'>>(seguros: readonly T[]): T[] {
  return [...seguros].sort((a, b) =>
    a.echeance.localeCompare(b.echeance) || a.assureur.localeCompare(b.assureur, 'pt') || a.id.localeCompare(b.id))
}

export interface ResumeSeguros {
  total: number
  expires: number
  aRenouveler: number
  /**
   * Somme des primes ramenées à un an, des seules assurances en vigueur (assurances sans prime comptées pour zéro). Une
   * assurance expirée n'y entre plus (décision du 05/12/2026) : renouvelée, elle y revient.
   */
  coutAnnuel: number
}

/** Compteurs d'une liste d'assurances au jour donné. */
export function resumeSeguros(seguros: readonly SeguroEcran[], aujourdhui: string): ResumeSeguros {
  let expires = 0
  let aRenouveler = 0
  let cout = 0
  for (const s of seguros) {
    const etat = etatSeguro(aujourdhui, s.echeance)
    if (etat === 'expire') {
      expires++
      continue
    }
    if (etat === 'a_renouveler') aRenouveler++
    cout += coutAnnuel(s.prime, s.periodicite)
  }
  return { total: seguros.length, expires, aRenouveler, coutAnnuel: Math.round(cout * 100) / 100 }
}
