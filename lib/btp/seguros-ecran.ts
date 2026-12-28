import {
  dateValide, etatSeguro, LIMITES_SEGURO, resumeSeguros, seguroSchema, TYPES_SEGURO,
  type CategorieSeguro, type ContexteSeguros, type Periodicite, type RenouvellementSaisi, type SeguroEcran, type SeguroSaisi, type ViaturaSeguro,
} from './seguros-regles'

// ═══════════════════════════════════════════════════════════════════════════════
// Écran Seguros (société BTP) : ce qu'il range, compte et envoie, sans rien afficher. Partagé par l'écran actuel
// (components/dashboard/btp/SegurosSection.tsx) et celui du design final. Les règles d'une assurance (état, tri, coût) restent
// dans seguros-regles.ts.
// ═══════════════════════════════════════════════════════════════════════════════

// ── Rangement ────────────────────────────────────────────────────────────────

const parNom = (a: ViaturaSeguro, b: ViaturaSeguro) => a.nom.localeCompare(b.nom, 'pt')

/** Viaturas encore au répertoire, par nom. */
export const viaturasAuRepertoire = (viaturas: readonly ViaturaSeguro[]): ViaturaSeguro[] => viaturas.filter(v => !v.retiree).sort(parNom)

/** Viaturas proposées dans la saisie d'une assurance : celles du répertoire, et celle qu'elle cite encore si elle en a été retirée. */
export const viaturasProposees = (viaturas: readonly ViaturaSeguro[], citee: string | null | undefined): ViaturaSeguro[] =>
  viaturas.filter(v => !v.retiree || v.id === citee).sort(parNom)

export interface SegurosRanges {
  /** Chaque viatura du répertoire et ses assurances ; une liste vide : viatura sans assurance. */
  parViatura: Array<{ viatura: ViaturaSeguro; seguros: SeguroEcran[] }>
  /** Assurances d'un véhicule hors répertoire (écrit en clair), ou d'une viatura retirée depuis. */
  autresViaturas: SeguroEcran[]
  societe: SeguroEcran[]
}

export function rangerSeguros({ viaturas, seguros }: Pick<ContexteSeguros, 'viaturas' | 'seguros'>): SegurosRanges {
  const vehicules = seguros.filter(s => s.categorie === 'vehicule')
  const parViatura = viaturasAuRepertoire(viaturas).map(viatura => ({ viatura, seguros: vehicules.filter(s => s.viaturaId === viatura.id) }))
  const rangees = new Set(parViatura.map(({ viatura }) => viatura.id))
  return {
    parViatura,
    autresViaturas: vehicules.filter(s => !s.viaturaId || !rangees.has(s.viaturaId)),
    societe: seguros.filter(s => s.categorie === 'societe'),
  }
}

/** Alertes de chaque catégorie : assurances expirées et à renouveler, plus les viaturas sans assurance. */
export function alertesParCategorie(contexte: ContexteSeguros, ranges: SegurosRanges): Record<CategorieSeguro, number> {
  const alertes = (seguros: readonly SeguroEcran[]) => seguros.filter(s => etatSeguro(contexte.aujourdhui, s.echeance) !== 'a_jour').length
  return {
    vehicule: alertes(contexte.seguros.filter(s => s.categorie === 'vehicule')) + viaturasSansSeguro(ranges).length,
    societe: alertes(ranges.societe),
  }
}

/** Une viatura dont la seule assurance est expirée n'est pas « sans assurance » : son alerte est celle de l'assurance. */
export const viaturasSansSeguro = ({ parViatura }: SegurosRanges): ViaturaSeguro[] =>
  parViatura.filter(({ seguros }) => seguros.length === 0).map(({ viatura }) => viatura)

/** Tout ce que l'écran montre d'une lecture : le rangement, les compteurs et les alertes de chaque onglet. */
export function vueDesSeguros(contexte: ContexteSeguros) {
  const ranges = rangerSeguros(contexte)
  return {
    ...ranges,
    sansSeguro: viaturasSansSeguro(ranges),
    resume: resumeSeguros(contexte.seguros, contexte.aujourdhui),
    alertes: alertesParCategorie(contexte, ranges),
  }
}
export type VueDesSeguros = ReturnType<typeof vueDesSeguros>

// ── Saisie ───────────────────────────────────────────────────────────────────

/** Choix « une viatura qui n'est pas au répertoire » : l'objet assuré s'écrit en clair. */
export const AUTRE_VIATURA = '__autre'

export interface BrouillonSeguro {
  viatura: string
  objet: string
  typeAssurance: string
  assureur: string
  numeroPolice: string
  dateDebut: string
  echeance: string
  prime: string
  periodicite: Periodicite
  intermediaire: string
  notes: string
}

export function brouillonDe(categorie: CategorieSeguro, seguro: SeguroEcran | null, viaturaId: string | null = null): BrouillonSeguro {
  if (!seguro) {
    return {
      viatura: viaturaId ?? '', objet: '', typeAssurance: TYPES_SEGURO[categorie][0], assureur: '', numeroPolice: '',
      dateDebut: '', echeance: '', prime: '', periodicite: 'annuelle', intermediaire: '', notes: '',
    }
  }
  return {
    viatura: categorie === 'vehicule' ? seguro.viaturaId ?? AUTRE_VIATURA : '',
    objet: seguro.objet ?? '',
    typeAssurance: seguro.typeAssurance,
    assureur: seguro.assureur,
    numeroPolice: seguro.numeroPolice ?? '',
    dateDebut: seguro.dateDebut ?? '',
    echeance: seguro.echeance,
    prime: montantSaisi(seguro.prime),
    periodicite: seguro.periodicite,
    intermediaire: seguro.intermediaire ?? '',
    notes: seguro.notes ?? '',
  }
}

/** Montant tel qu'il se présente dans un champ (virgule décimale, deux décimales) ; vide sans montant. */
export const montantSaisi = (montant: number | null): string => (montant === null ? '' : montant.toFixed(2).replace('.', ','))

/** Montant saisi (virgule ou point décimal, espaces tolérés) ; null si vide ; NaN si illisible. */
export function lireMontant(texte: string): number | null {
  const propre = texte.replaceAll(/[\s€]/g, '').replaceAll(',', '.')
  if (!propre) return null
  return /^\d+(?:\.\d{1,2})?$/.test(propre) ? Number(propre) : Number.NaN
}

/** Prime saisie, ou `undefined` si elle est illisible ou trop grande. */
function lirePrime(texte: string): number | null | undefined {
  const prime = lireMontant(texte)
  return prime !== null && (Number.isNaN(prime) || prime > LIMITES_SEGURO.primeMax) ? undefined : prime
}

export type RefusBrouillon = 'viatura' | 'assureur' | 'echeance' | 'dates' | 'prime' | 'saisie'

/** Saisie à envoyer, ou ce qui manque. Mêmes règles que le serveur (seguroSchema). */
export function versSaisie(categorie: CategorieSeguro, b: BrouillonSeguro): { saisie: SeguroSaisi } | { refus: RefusBrouillon } {
  const vehicule = categorie === 'vehicule'
  const viaturaId = vehicule && b.viatura && b.viatura !== AUTRE_VIATURA ? b.viatura : null
  if (vehicule && !viaturaId && !b.objet.trim()) return { refus: 'viatura' }
  if (!b.assureur.trim()) return { refus: 'assureur' }
  if (!dateValide(b.echeance)) return { refus: 'echeance' }
  if (b.dateDebut && (!dateValide(b.dateDebut) || b.dateDebut > b.echeance)) return { refus: 'dates' }
  const prime = lirePrime(b.prime)
  if (prime === undefined) return { refus: 'prime' }
  const lu = seguroSchema.safeParse({
    categorie,
    viaturaId,
    // Une viatura du répertoire est nommée par lui : l'objet ne sert qu'à une autre viatura, ou à l'entreprise.
    objet: viaturaId ? null : b.objet,
    typeAssurance: b.typeAssurance,
    assureur: b.assureur,
    numeroPolice: b.numeroPolice,
    dateDebut: b.dateDebut || null,
    echeance: b.echeance,
    prime,
    periodicite: b.periodicite,
    intermediaire: b.intermediaire,
    notes: b.notes,
  })
  return lu.success ? { saisie: lu.data } : { refus: 'saisie' }
}

/** Renouvellement à envoyer : la nouvelle échéance, après l'actuelle, et la prime de la nouvelle période ; ou ce qui manque. */
export function versRenouvellement(seguro: SeguroEcran, echeance: string, primeSaisie: string): { renouvellement: RenouvellementSaisi } | { refus: 'echeance' | 'prime' } {
  if (!dateValide(echeance) || echeance <= seguro.echeance) return { refus: 'echeance' }
  const prime = lirePrime(primeSaisie)
  return prime === undefined ? { refus: 'prime' } : { renouvellement: { echeance, prime } }
}
