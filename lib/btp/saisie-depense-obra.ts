/**
 * Saisie d'une dépense dans la fiche d'un chantier : catégories, façons de compter l'IVA, rappels, montant tapé, coût retenu.
 * Règles pures, communes à l'écran actuel (components/dashboard/btp/DepensesObraEditeur.tsx, qui dit d'où viennent les règles
 * d'IVA) et au design final (hooks/dashboard/useSaisieDepenseObra.ts).
 */

import { estDepenseDeConta } from '@/lib/btp/contas-obra'
import type { PaysObra } from '@/lib/btp/jours-feries'
import {
  CATEGORIES_DEPENSE_OBRA, POSTES_DEPENSE, coutHorsIvaRecuperable, estMateriau, montantDepense, repartitionDepenses,
  type DepenseObra, type PosteDepense, type RepartitionDepenses,
} from '@/lib/btp/rentabilite-obra'

/** Façon dont le montant saisi comprend l'IVA : taux, et part de cette IVA qui se récupère (1 = toute, 0 = rien). */
export interface ModeIva { cle: string; taux: number; deductible: number; pt: string; fr: string }

/** Portugal continental (IVA) et France (TVA), du cas courant aux cas particuliers ; libellés dans les deux langues
 * (tables par PAYS, pas par langue : leur nom ne finit pas par _PT, que tests/i18n/pt-pro-textes.test.ts lit comme du portugais). */
const MODES_IVA_PORTUGAL: readonly ModeIva[] = [
  { cle: '23', taux: 23, deductible: 1, pt: 'com IVA 23%', fr: 'TTC, TVA 23 %' },
  { cle: '13', taux: 13, deductible: 1, pt: 'com IVA 13%', fr: 'TTC, TVA 13 %' },
  { cle: '6', taux: 6, deductible: 1, pt: 'com IVA 6%', fr: 'TTC, TVA 6 %' },
  { cle: '23-50', taux: 23, deductible: 0.5, pt: 'com IVA 23%, dedutível a 50% (gasóleo de ligeiros)', fr: 'TTC, TVA 23 % déductible à 50 % (gazole d’un véhicule léger)' },
  { cle: 'nd', taux: 0, deductible: 0, pt: 'com IVA não dedutível (conta o total)', fr: 'TTC, TVA non déductible (compte le total)' },
  { cle: '0', taux: 0, deductible: 0, pt: 'sem IVA', fr: 'hors TVA' },
]
const MODES_IVA_FRANCE: readonly ModeIva[] = [
  { cle: '20', taux: 20, deductible: 1, pt: 'com IVA 20%', fr: 'TTC, TVA 20 %' },
  { cle: '10', taux: 10, deductible: 1, pt: 'com IVA 10%', fr: 'TTC, TVA 10 %' },
  { cle: '5.5', taux: 5.5, deductible: 1, pt: 'com IVA 5,5%', fr: 'TTC, TVA 5,5 %' },
  { cle: '20-80', taux: 20, deductible: 0.8, pt: 'com IVA 20%, recuperável a 80% (combustível de viatura de turismo)', fr: 'TTC, TVA 20 % récupérable à 80 % (carburant d’un véhicule de tourisme)' },
  { cle: 'nd', taux: 0, deductible: 0, pt: 'com IVA não recuperável (conta o total)', fr: 'TTC, TVA non récupérable (compte le total)' },
  { cle: '0', taux: 0, deductible: 0, pt: 'sem IVA', fr: 'HT' },
]

/** Façons de compter l'IVA proposées à une société de ce pays, la plus courante d'abord. */
export const modesIva = (pays: PaysObra): readonly ModeIva[] => (pays === 'PT' ? MODES_IVA_PORTUGAL : MODES_IVA_FRANCE)

export type CategorieObra = typeof CATEGORIES_DEPENSE_OBRA[number]

/** Libellé d'une catégorie (aussi le libellé d'une dépense saisie sans description) et exemple de description. */
const LIBELLES: Record<CategorieObra, { pt: string; fr: string; exemplePt: string; exempleFr: string }> = {
  materiaux: { pt: 'Materiais', fr: 'Matériaux', exemplePt: 'Ex.: cimento, azulejos…', exempleFr: 'Ex. : ciment, carrelage…' },
  carburant: { pt: 'Gasolina / gasóleo', fr: 'Carburant', exemplePt: 'Ex.: abastecimento da carrinha…', exempleFr: 'Ex. : plein de la camionnette…' },
  peage: { pt: 'Portagens', fr: 'Péages', exemplePt: 'Ex.: portagem A1, Via Verde…', exempleFr: 'Ex. : péage A7, télépéage…' },
  location: { pt: 'Aluguer de equipamento', fr: 'Location de matériel', exemplePt: 'Ex.: mini-escavadora, andaime…', exempleFr: 'Ex. : mini-pelle, échafaudage…' },
  transport: { pt: 'Transporte', fr: 'Transport', exemplePt: 'Ex.: entrega de material…', exempleFr: 'Ex. : livraison de matériaux…' },
  autre: { pt: 'Outros', fr: 'Autres', exemplePt: 'Ex.: subempreitada, resíduos…', exempleFr: 'Ex. : sous-traitance, déchets…' },
}

/** Exemple de description, montré dans le champ vide. */
export const exempleDescription = (categorie: CategorieObra, isPt: boolean): string => (isPt ? LIBELLES[categorie].exemplePt : LIBELLES[categorie].exempleFr)

/** Façon de compter l'IVA mise quand on choisit une catégorie (société portugaise) ; ailleurs, le choix fait reste. */
const MODE_PAR_CATEGORIE_PORTUGAL: Partial<Record<CategorieObra, string>> = { carburant: '23-50', peage: 'nd' }

type Rappels = Partial<Record<CategorieObra, { pt: string; fr: string }>>

/** Rappel de la règle d'IVA sous le formulaire (pays de la société), pour les catégories où elle n'est pas le cas général. */
const RAPPELS_IVA: Record<'PT' | 'FR', Rappels> = {
  PT: {
    carburant: {
      pt: 'Gasóleo: IVA dedutível a 50% em ligeiros; a 100% em pesados (> 3 500 kg) e máquinas não matriculadas, escolha «com IVA 23%». Gasolina: IVA não dedutível, escolha «com IVA não dedutível» (CIVA art. 21.º n.º 1 b)).',
      fr: 'Gazole : TVA déductible à 50 % pour un véhicule léger ; à 100 % pour un poids lourd (> 3 500 kg) ou un engin non immatriculé, choisir « TVA 23 % ». Essence : TVA non déductible, choisir « TVA non déductible » (CIVA art. 21.º n.º 1 b), Portugal).',
    },
    peage: {
      pt: 'Portagens: IVA em regra não dedutível (CIVA art. 21.º n.º 1 c)). Viaturas de mercadorias: confirme com o seu contabilista.',
      fr: 'Péages : TVA en règle générale non déductible (CIVA art. 21.º n.º 1 c), Portugal). Véhicule de marchandises : voir avec le comptable.',
    },
  },
  FR: {
    carburant: {
      pt: 'Viatura comercial: IVA recuperável na totalidade. Viatura de turismo: 80% (CGI art. 298-4).',
      fr: 'Véhicule utilitaire : TVA récupérable en totalité. Véhicule de tourisme : 80 % (CGI art. 298-4).',
    },
    peage: {
      pt: 'Viatura comercial: IVA recuperável (fatura em nome da empresa). Viatura de turismo: não recuperável.',
      fr: 'Véhicule utilitaire : TVA récupérable (facture au nom de la société). Véhicule de tourisme : non récupérable.',
    },
  },
}

/** Rappel à montrer sous le formulaire, ou undefined quand la catégorie suit le cas général. */
export const rappelIva = (pays: PaysObra, categorie: CategorieObra) => RAPPELS_IVA[pays][categorie]

/**
 * Façon de compter l'IVA que pose un changement de catégorie, ou undefined si celle déjà choisie reste. Société portugaise :
 * choisir la gasolina ou les portagens met la plus courante pour elles, et revenir ensuite à une autre catégorie remet le cas
 * général (modifiables l'une et l'autre).
 */
export function modeApresCategorie(pays: PaysObra, avant: CategorieObra, apres: CategorieObra): string | undefined {
  const parDefaut = (c: CategorieObra) => (pays === 'PT' ? MODE_PAR_CATEGORIE_PORTUGAL[c] : undefined)
  return parDefaut(apres) ?? (parDefaut(avant) ? modesIva(pays)[0].cle : undefined)
}

export function libelleCategorie(categorie: string | null | undefined, isPt: boolean): string {
  if (categorie === 'materiel') return isPt ? LIBELLES.materiaux.pt : LIBELLES.materiaux.fr
  const libelle = LIBELLES[categorie as CategorieObra]
  if (!libelle) return categorie ?? ''
  return isPt ? libelle.pt : libelle.fr
}

/** Saisie d'un montant : « 1 234,56 », « 1.234,56 », « 1234.56 » → 1234.56 ; NaN si illisible. */
export function lireMontantSaisi(saisie: string): number {
  let propre = saisie.replace(/[\s€]/g, '') // \s couvre aussi les espaces insécables (U+00A0, U+202F)
  // Virgule décimale (France, Portugal) : les points sont alors des séparateurs de milliers.
  if (propre.includes(',')) propre = propre.replaceAll('.', '').replace(',', '.')
  return /^\d+(\.\d{0,2})?$/.test(propre) ? Number(propre) : Number.NaN
}

/** Dépense à enregistrer. `amount` : coût hors IVA récupérable ; `notes` : montant payé, quand il comprend l'IVA. */
export interface DepenseSaisie { label: string; amount: number; category: string; date: string; notes: string | null }

/** « 1 234,50 € » : toujours deux décimales, dans la langue de l'écran. */
export function eurosAuCentime(n: number, isPt: boolean): string {
  return `${n.toLocaleString(isPt ? 'pt-PT' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
}

/** Champs du formulaire, tels que tapés. */
export interface FormulaireDepense { categorie: CategorieObra; libelle: string; montant: string; mode: ModeIva; date: string }

/** Montant tapé et coût retenu ; `valide` : montant positif et date remplie. */
export interface CoutSaisi { paye: number; valide: boolean; horsIva: number }

export function coutSaisi({ montant, mode, date }: Pick<FormulaireDepense, 'montant' | 'mode' | 'date'>): CoutSaisi {
  const paye = lireMontantSaisi(montant)
  const valide = Number.isFinite(paye) && paye > 0 && !!date
  return { paye, valide, horsIva: valide ? coutHorsIvaRecuperable(paye, mode) : 0 }
}

/** Dépense à enregistrer pour ce formulaire (à n'appeler que s'il est valide) : sans description, le nom de la catégorie. */
export function depenseSaisie(formulaire: FormulaireDepense, isPt: boolean): DepenseSaisie {
  const { categorie, libelle, mode, date } = formulaire
  const { paye, horsIva } = coutSaisi(formulaire)
  const paiement = isPt ? `Valor pago (${mode.pt})` : `Montant payé (${mode.fr}) `
  return {
    label: libelle.trim() || libelleCategorie(categorie, isPt),
    amount: horsIva, category: categorie, date,
    notes: mode.cle === '0' ? null : `${paiement}: ${eurosAuCentime(paye, isPt)}`,
  }
}

/** Ce que `depenseSaisie` a écrit dans la note : le montant payé et sa façon de compter l'IVA. */
export interface Paiement { paye: number; mode: Pick<ModeIva, 'pt' | 'fr'> }

/** Relit la note d'une dépense ; undefined sans note, ou si elle dit autre chose (dépense saisie ailleurs). */
export function lirePaiement(notes: unknown): Paiement | undefined {
  const lu = typeof notes === 'string' ? /^(?:Valor pago|Montant payé) \((.+)\) ?: ([^:]+)$/.exec(notes) : null
  if (!lu) return undefined
  const paye = lireMontantSaisi(lu[2])
  // Écrite dans la langue de celui qui a saisi la dépense : la façon de compter se redit dans celle de l'écran.
  const mode = [...MODES_IVA_PORTUGAL, ...MODES_IVA_FRANCE].find(({ pt, fr }) => pt === lu[1] || fr === lu[1])
  return Number.isFinite(paye) && mode ? { paye, mode } : undefined
}

/** Question posée avant de supprimer une dépense. */
export function questionSuppressionDepense(depense: DepenseObra, isPt: boolean): string {
  const montant = eurosAuCentime(montantDepense(depense), isPt)
  return isPt
    ? `Eliminar a despesa "${depense.label || ''}" (${montant} s/ IVA)?`
    : `Supprimer la dépense « ${depense.label || ''} » (${montant} HT) ?`
}

export interface ResumeDepenses {
  repartition: RepartitionDepenses
  /** Postes qui ont un montant : le détail se montre dès qu'il y en a plus d'un. */
  postesSaisis: PosteDepense[]
  /**
   * Aucun achat de matériaux saisi dans la fiche : la rentabilité garde son estimation de 15 %. Les contas de matériaux ne la
   * remplacent que si elles la dépassent (lib/btp/rentabilite-obra.ts, `materiauxContasHT`).
   */
  aucunMateriau: boolean
  materiauxDesContas: boolean
}

export function resumeDepenses(depenses: readonly DepenseObra[]): ResumeDepenses {
  const repartition = repartitionDepenses(depenses)
  return {
    repartition,
    postesSaisis: POSTES_DEPENSE.filter(p => repartition[p] !== 0),
    aucunMateriau: !depenses.some(d => estMateriau(d) && !estDepenseDeConta(d)),
    materiauxDesContas: depenses.some(d => estMateriau(d) && estDepenseDeConta(d)),
  }
}
