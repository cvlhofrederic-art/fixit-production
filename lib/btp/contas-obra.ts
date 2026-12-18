// ═══════════════════════════════════════════════════════════════════════════════
// Contas rattachées à une obra, comptées dans ses dépenses (06/12/2026).
//
// Décision prise sur « Fais au mieux méthode pro le plus cohérent et adapté » de Frédéric (06/12/2026), à la question
// « les contas comptent-elles dans les Despesas et la Rentabilidade, sans double compte ? » :
//   - Une conta rattachée à une obra EST une dépense de cette obra : elle entre dans ses dépenses (Obras, Rentabilidade,
//     Contabilidade IA, Contabilidade › Despesas por obra) dès qu'elle est enregistrée, remboursée ou non (le coût est
//     engagé le jour de l'achat, pas le jour du remboursement).
//   - Source unique : la conta n'est JAMAIS recopiée dans depenses_btp. La lecture des dépenses (GET /api/btp,
//     table=depenses ou all) lui ajoute les contas rattachées à une obra, marquées `origine: 'conta'` et en lecture
//     seule ; les corriger, les retirer ou les détacher se fait dans Contas. Une conta modifiée ou retirée change donc
//     aussitôt la rentabilité de l'obra, et rien ne peut être compté deux fois par le logiciel lui-même. La fiche de
//     l'obra montre ces contas dans sa liste de dépenses : le bureau voit qu'une dépense y est déjà avant de la saisir.
//   - Hors IVA récupérable, comme toute dépense d'obra (rentabilité hors IVA, demande du 28/11/2026). La conta garde la
//     valeur payée, IVA comprise, sans détail d'IVA : la part récupérable est prise selon la catégorie et le PAYS DE LA
//     SOCIÉTÉ (sa fiche), avec les mêmes règles par défaut que la fiche de l'obra ; ailleurs la valeur payée compte en
//     entier. Société sans IVA récupérable (franchise en base, isenção de l'art. 53.º) ou pays inconnu : valeur payée.
//       Portugal (CIVA art. 21.º) : materiais et ferramentas à 23 %, récupérable ; combustível à 23 %, récupérable à
//       50 % (gasóleo des viaturas ligeiras, n.º 1 b), cas courant des carrinhas et défaut de la fiche de l'obra ; la
//       gasolina n'est pas déductible, le pesado l'est à 100 % : une telle conta se saisit dans la fiche de l'obra) ;
//       portagens et transportes (n.º 1 c)), refeições et alojamento (n.º 1 d)) : non déductible ; estacionamento,
//       manutenção de viaturas, outros : selon le véhicule ou la nature, donc valeur payée (prudence).
//       France (CGI art. 298-4, annexe II art. 206) : matériaux et outillage à 20 %, récupérable ; carburant à 20 %,
//       récupérable à 80 % (véhicule de tourisme ; 100 % pour un utilitaire, d'où la prudence) ; hébergement et
//       transport de personnes : non récupérable ; le reste selon le véhicule ou la facture, donc valeur payée.
//     Une conta dont l'IVA réelle diffère (gasolina, pesado…) se corrige en saisissant la dépense dans la fiche de l'obra
//     et en détachant la conta de l'obra.
//   - Talão sans le NIF de la société (décision du 06/12/2026, « méthode pro ») : la conta le dit (case « Fatura com o
//     NIF da empresa », colonne nif_empresa, migration 20261206c) ; sans NIF, aucune IVA n'est récupérée (CIVA art. 19.º
//     n.º 2 : seule l'IVA d'une fatura au nom et au NIF de l'acquéreur se déduit ; en France, facture au nom de la société).
//   - Décidé le même jour, sans changement : « Combustível » reste compté comme du gasóleo (50 % au Portugal) : les
//     carrinhas de la société roulent au gasóleo, et une conta de gasolina se corrige comme ci-dessus ; Açores et Madère
//     (IVA de 16 % et 22 %) restent comptées à 23 %, comme les devis et les faturas de l'application (taux du continent
//     par défaut partout) : à revoir le jour où une société des îles s'inscrit.
//   - Poste de la dépense : Portagens, Gasolina et Materiais comme la fiche de l'obra ; transports en « transport » ;
//     tout le reste (ferramentas, refeições, alojamento, estacionamento, manutenção, outros) dans les autres dépenses.
//     Matériaux des contas et estimation de 15 % du budget : tant qu'aucun achat n'est saisi dans la fiche, le plus
//     grand des deux compte (lib/btp/rentabilite-obra.ts, `materiauxContasHT`).
//   - Droits : la liste des dépenses se lit avec le module Contabilidade (compta_btp) en Complet ; le détail d'une conta
//     (employé, fournisseur, description) ne se montre qu'avec le module Contas en Complet. Sans lui, la conta d'obra
//     compte avec son montant et sa catégorie seulement (`detail: false`).
// Module pur : aucune requête. Lecture en base : lib/btp/contas-obra-serveur.ts (depensesDesContas), pour GET /api/btp
// et pour le contexte des agents IA du BTP (lib/btp/agents/lecture-contexte.ts).
// ═══════════════════════════════════════════════════════════════════════════════

import { LIBELLES_CATEGORIE_CONTA, estCategorieConta, type CategorieConta, type LigneConta } from './contas'
import { coutHorsIvaRecuperable, estDepenseDeConta, repartitionDepensesObra, type DepenseObra, type RegleIva } from './rentabilite-obra'

export { estDepenseDeConta }

/** Pays dont les règles d'IVA s'appliquent (celui de la fiche de la société) ; null : inconnu. */
export type PaysIvaConta = 'PT' | 'FR' | null

/** Valeur payée comptée en entier : IVA non déductible, ou règle incertaine. */
const VALEUR_PAYEE: RegleIva = { taux: 0, deductible: 0 }

/** Part récupérable de l'IVA d'une conta, par pays et par catégorie ; une catégorie absente compte la valeur payée. */
export const REGLES_IVA_CONTA: Readonly<Record<'PT' | 'FR', Partial<Record<CategorieConta, RegleIva>>>> = {
  PT: {
    materiaux: { taux: 23, deductible: 1 },
    outillage: { taux: 23, deductible: 1 },
    carburant: { taux: 23, deductible: 0.5 },
  },
  FR: {
    materiaux: { taux: 20, deductible: 1 },
    outillage: { taux: 20, deductible: 1 },
    carburant: { taux: 20, deductible: 0.8 },
  },
}

/** Règle d'IVA d'une conta ; `recupereIva` faux (franchise, isenção de l'art. 53.º) : valeur payée partout. */
export function regleIvaConta(categorie: CategorieConta, pays: PaysIvaConta, recupereIva = true): RegleIva {
  if (pays === null || !recupereIva) return VALEUR_PAYEE
  return REGLES_IVA_CONTA[pays][categorie] ?? VALEUR_PAYEE
}

/** Catégorie de dépense d'obra (depenses_btp, lib/btp/rentabilite-obra.ts) d'une catégorie de conta. */
export function categorieDepenseDeLaConta(categorie: CategorieConta): 'materiaux' | 'carburant' | 'peage' | 'transport' | 'autre' {
  switch (categorie) {
    case 'materiaux':
    case 'carburant':
    case 'peage':
    case 'transport':
      return categorie
    default:
      return 'autre'
  }
}

/** Préfixe de l'identifiant d'une conta dans la liste des dépenses (jamais un identifiant de depenses_btp). */
export const PREFIXE_DEPENSE_CONTA = 'conta:'

/** Une conta telle que la lecture des dépenses la rend : une dépense d'obra hors IVA récupérable, en lecture seule. */
export interface DepenseDeConta extends DepenseObra {
  id: string
  chantier_id: string
  category: string
  amount: number
  label: string
  date: string
  notes: null
  /** Marque d'une dépense venue des contas : ni modifiable ni supprimable depuis la fiche de l'obra. */
  origine: 'conta'
  conta_id: string
  /** Catégorie de la conta (plus fine que celle de la dépense : refeições, alojamento…). */
  conta_categorie: CategorieConta
  /** Employé qui a fait la dépense ; vide sans le détail (module Contas pas en Complet). */
  employe: string
  /** Valeur payée, IVA comprise, telle qu'imprimée sur le justificatif. */
  valeur_paga: number
}

/** Ligne de contas_btp lue pour les dépenses (colonnes de LigneConta utiles ici). */
export type LigneContaObra = Pick<LigneConta, 'id' | 'categorie' | 'valeur' | 'date_depense' | 'fournisseur' | 'description' | 'nom_employe' | 'chantier_id' | 'nif_empresa'>

/**
 * Colonnes de contas_btp lues pour les dépenses d'obra : toutes. nif_empresa n'existe qu'après la migration 20261206c ;
 * nommée dans une liste, elle ferait échouer la lecture des dépenses tant que la migration n'est pas appliquée.
 */
export const COLONNES_CONTA_OBRA = '*'

/** Société dont les contas sont lues : pays de sa fiche, IVA récupérable ou non, détail montré ou non. */
export interface LectureContasObra {
  pays: PaysIvaConta
  /** Faux pour une société sans IVA récupérable (régime « franchise ») ; vrai par défaut. */
  recupereIva?: boolean
  /** Faux sans le module Contas en Complet : ni employé, ni fournisseur, ni description ; vrai par défaut. */
  detail?: boolean
}

/**
 * Dépense d'obra d'une conta rattachée à une obra ; null si elle n'est rattachée à aucune obra ou si sa valeur est
 * illisible. Libellé : le fournisseur, sinon la description, sinon la catégorie dans la langue de la société ; sans le
 * détail, la catégorie seulement.
 */
export function depenseDeLaConta(ligne: LigneContaObra, lecture: LectureContasObra): DepenseDeConta | null {
  const { pays, recupereIva = true, detail = true } = lecture
  if (!ligne.chantier_id) return null
  const valeur = Number(ligne.valeur)
  if (!Number.isFinite(valeur) || valeur <= 0) return null
  const categorie: CategorieConta = estCategorieConta(ligne.categorie) ? ligne.categorie : 'autre'
  const libelleCategorie = LIBELLES_CATEGORIE_CONTA[categorie][pays === 'PT' ? 'pt' : 'fr']
  const valeurPaga = Math.round(valeur * 100) / 100
  return {
    id: `${PREFIXE_DEPENSE_CONTA}${ligne.id}`,
    chantier_id: ligne.chantier_id,
    category: categorieDepenseDeLaConta(categorie),
    // Talão sans le NIF de la société : aucune IVA à récupérer, la valeur payée compte en entier.
    amount: coutHorsIvaRecuperable(valeurPaga, regleIvaConta(categorie, pays, recupereIva && ligne.nif_empresa !== false)),
    label: (detail && (ligne.fournisseur?.trim() || ligne.description?.trim())) || libelleCategorie,
    date: String(ligne.date_depense).slice(0, 10),
    notes: null,
    origine: 'conta',
    conta_id: ligne.id,
    conta_categorie: categorie,
    employe: detail ? ligne.nom_employe : '',
    valeur_paga: valeurPaga,
  }
}

/**
 * Dépenses de depenses_btp et dépenses venues des contas, en une liste triée comme la route la rend (date la plus
 * récente d'abord). Fusion stable : l'ordre de chacune des deux listes, déjà triées par date, est gardé. Une liste
 * coupée à son plafond n'a que ses lignes les plus récentes : rien de plus ancien que sa dernière ligne n'entre dans la
 * fusion, qui reste « les plus récentes » comme le dit l'avertissement de liste coupée.
 */
export function fusionnerDepenses<T extends { date?: unknown }>(
  depensesLues: readonly T[],
  contasLues: readonly T[],
  coupees: { depenses?: boolean; contas?: boolean } = {},
): T[] {
  const date = (l: T) => (typeof l.date === 'string' ? l.date : '')
  const derniere = (liste: readonly T[], coupee?: boolean) => {
    const fin = coupee ? liste.at(-1) : undefined
    return fin === undefined ? '' : date(fin)
  }
  const limite = [derniere(depensesLues, coupees.depenses), derniere(contasLues, coupees.contas)].reduce((a, b) => (a > b ? a : b), '')
  const depenses = limite ? depensesLues.filter(l => date(l) >= limite) : depensesLues
  const contas = limite ? contasLues.filter(l => date(l) >= limite) : contasLues
  const resultat: T[] = []
  let i = 0
  let j = 0
  while (i < depenses.length && j < contas.length) {
    if (date(contas[j]) > date(depenses[i])) resultat.push(contas[j++])
    else resultat.push(depenses[i++])
  }
  return resultat.concat(depenses.slice(i), contas.slice(j))
}

/** Coûts d'une ligne de la vue de rentabilité (v_rentabilite_chantier) que les contas d'obra changent. */
export interface CoutsVueRentabilite {
  chantier_id: string
  total_materiaux: number
  total_autres: number
  total_depenses: number
  cout_total: number
  benefice_net: number
  /** Bénéfice net / (ouvriers × jours pointés) : recalculé quand les deux sont positifs, comme la vue. */
  benefice_par_homme_jour?: number
  nb_ouvriers?: number
  nb_jours_pointes?: number
}

const nombre = (n: unknown): number => {
  const v = typeof n === 'string' ? Number.parseFloat(n) : n
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

/**
 * Ligne de la vue de rentabilité avec les contas de l'obra : la vue SQL ne lit que depenses_btp (migration 060), les
 * contas d'obra rendues par la lecture des dépenses (`origine: 'conta'`) s'ajoutent ici aux matériaux, aux autres
 * dépenses, au total des dépenses et au coût total, et se retirent du bénéfice net et du bénéfice par homme-jour. Les
 * dépenses de depenses_btp de la liste ne comptent pas : la vue les a déjà.
 */
export function avecLesContasDeLObra<T extends CoutsVueRentabilite>(ligne: T, depenses: readonly DepenseObra[]): T {
  const r = repartitionDepensesObra(depenses.filter(estDepenseDeConta), ligne.chantier_id)
  if (r.total === 0) return ligne
  const arrondi = (n: number) => Math.round(n * 100) / 100
  const ouvriers = nombre(ligne.nb_ouvriers)
  const jours = nombre(ligne.nb_jours_pointes)
  const hommesJours = ouvriers > 0 && jours > 0 ? ouvriers * jours : 0
  return {
    ...ligne,
    total_materiaux: arrondi(nombre(ligne.total_materiaux) + r.materiaux),
    total_autres: arrondi(nombre(ligne.total_autres) + r.total - r.materiaux),
    total_depenses: arrondi(nombre(ligne.total_depenses) + r.total),
    cout_total: arrondi(nombre(ligne.cout_total) + r.total),
    benefice_net: arrondi(nombre(ligne.benefice_net) - r.total),
    ...(hommesJours > 0 ? { benefice_par_homme_jour: arrondi(nombre(ligne.benefice_par_homme_jour) - r.total / hommesJours) } : {}),
  }
}
