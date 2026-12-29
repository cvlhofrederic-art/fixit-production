/**
 * Rentabilité d'une obra, telle que l'écran Chantiers (Obras) l'affiche sous la liste — HORS IVA de bout en bout.
 *
 * Demande de Frédéric du 28/11/2026 : « LE calcul de rentabilité on doit pouvoir indiquer combien on a dépensé en
 * matériaux et le IVA doit pas être pris en compte dans le résultat car il fait pas partie des lucros », puis « Fait au
 * mieux méthode pro » sur les trois questions laissées ouvertes (pointages réels, autres dépenses, jours fériés).
 *
 * Résultat = valeur de l'obra − matériaux − autres dépenses de l'obra − main-d'œuvre, tout hors IVA :
 *   - VALEUR : « Valor s/ IVA » (colonne budget) ;
 *   - MATÉRIAUX : achats saisis pour l'obra (dépenses « materiaux », enregistrées hors IVA) ; sans aucun achat saisi,
 *     estimation de 15 % de la valeur, dite comme telle (`materiauxEstimes`) ;
 *   - AUTRES DÉPENSES : carburant (gasolina), péages (portagens), location de matériel, transport, autres
 *     (sous-traitance, déchets…) saisies pour l'obra, hors IVA ; carburant et péages sont aussi montrés à part
 *     (`repartitionDepensesObra`, 29/11/2026) ;
 *   - MAIN-D'ŒUVRE, jour par jour : un jour passé où quelqu'un a pointé sur l'obra compte le POINTAGE RÉEL (heures
 *     pointées × coût horaire chargé de chacun ; un pointage sans heures, une journée) ; sinon l'équipe prévue de ce jour
 *     (lib/btp/equipe-par-jour.ts) × le coût journalier de chacun. L'équipe habituelle ne travaille ni le week-end ni
 *     les jours fériés nationaux (lib/btp/jours-feries.ts), sauf jour retouché.
 * L'IVA payée au fournisseur se récupère et l'IVA facturée au client se reverse : ni l'une ni l'autre n'est un coût ou
 * un bénéfice.
 *
 * Module pur : aucune requête, aucune date lue en cachette (« aujourd'hui » est un paramètre).
 */

import {
  JOURS_MAX_PAR_CHANTIER, equipeDuJour, equipeHabituelleDuJour, estJourOuvre, jourRetouche, jourSuivant, joursEntre, jourValide,
  periodeTronquee,
  type EquipeParJour, type JourOuvre,
} from '@/lib/btp/equipe-par-jour'
import { obraEnRetard } from '@/lib/btp/calendrier-obra'

/** Part du budget comptée en matériaux tant qu'aucun achat n'est saisi (valeur de l'ancien calcul). */
export const TAUX_MATERIAUX_ESTIME_PCT = 15

/** Catégories de dépense comptées comme matériaux (les mêmes que l'écran Rentabilité). */
export const CATEGORIES_MATERIAUX = ['materiaux', 'materiel'] as const

/** Catégorie posée sur un achat de matériaux saisi depuis la fiche de l'obra. */
export const CATEGORIE_MATERIAUX = 'materiaux'

/** Catégorie d'une dépense de carburant (gasolina, gasóleo). */
export const CATEGORIE_CARBURANT = 'carburant'

/** Catégorie d'une dépense de péage (portagens) ; même clé que le péage des frais annexes d'un devis (lib/devis-types.ts). */
export const CATEGORIE_PEAGE = 'peage'

/**
 * Catégories proposées dans la fiche de l'obra : les matériaux, la gasolina et les portagens (suivis à part depuis la
 * demande de Frédéric du 29/11/2026 : « voir exactement où on a dépensé quoi par chantier »), puis les autres dépenses
 * directes. Toutes connues de l'écran Rentabilité (components/dashboard/RentabiliteChantierSection.tsx).
 */
export const CATEGORIES_DEPENSE_OBRA = ['materiaux', 'carburant', 'peage', 'location', 'transport', 'autre'] as const

/** Heures d'une journée de travail quand le coût horaire d'un employé n'est pas connu (35 h sur 5 jours). */
const HEURES_JOUR_PAR_DEFAUT = 7

const arrondi2 = (n: number) => Math.round(n * 100) / 100

/**
 * Montant hors IVA d'un montant payé IVA comprise : 123 € à 23 % → 100 €. Taux nul ou invalide : le montant tel quel.
 * Arrondi au centime.
 */
export function montantHorsIva(montant: number, tauxIvaPct: number): number {
  if (!Number.isFinite(montant)) return 0
  const taux = Number.isFinite(tauxIvaPct) && tauxIvaPct > 0 ? tauxIvaPct : 0
  return arrondi2(montant / (1 + taux / 100))
}

/** Taux d'IVA d'un montant payé, et part de cette IVA qui se récupère (1 = toute, 0 = rien). */
export interface RegleIva { taux: number; deductible: number }

/**
 * Coût réel hors IVA récupérable d'un montant payé : 123 € à 23 % → 100 € ; à 23 % déductible à 50 % → 111,50 € ;
 * IVA non déductible (taux 0 ou part 0) → 123 €. Arrondi au centime. Sert à la fiche de l'obra
 * (components/dashboard/btp/DepensesObraEditeur.tsx) et aux contas rattachées à une obra (lib/btp/contas-obra.ts).
 */
export function coutHorsIvaRecuperable(paye: number, regle: RegleIva): number {
  const horsIva = montantHorsIva(paye, regle.taux)
  return Math.round((paye - (paye - horsIva) * regle.deductible) * 100) / 100
}

/** Une dépense telle que la route la renvoie (colonnes de depenses_btp), ou telle que le hook la met en forme. */
export interface DepenseObra {
  id?: string
  chantier_id?: string | null
  chantierId?: string | null
  category?: string | null
  amount?: number | string | null
  label?: string | null
  date?: string | null
  notes?: string | null
}

/** Montant d'une dépense, en nombre (la base peut le rendre en texte). */
export function montantDepense(d: DepenseObra): number {
  const n = typeof d.amount === 'string' ? Number.parseFloat(d.amount) : d.amount
  return typeof n === 'number' && Number.isFinite(n) ? n : 0
}

/** Dépense venue d'une conta de l'équipe (lib/btp/contas-obra.ts) : en lecture seule, marquée `origine: 'conta'`. */
export const estDepenseDeConta = (d: DepenseObra): boolean => (d as { origine?: unknown }).origine === 'conta'

/** Dépense comptée comme matériaux. */
export const estMateriau = (d: DepenseObra) => (CATEGORIES_MATERIAUX as readonly string[]).includes(d.category ?? '')
const deLObra = (d: DepenseObra, chantierId: string) => (d.chantier_id || d.chantierId) === chantierId

/** Dépenses rattachées à l'obra (toutes catégories), les plus récentes d'abord. */
export function depensesDeLObra(depenses: readonly DepenseObra[], chantierId: string): DepenseObra[] {
  return depenses.filter(d => deLObra(d, chantierId)).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}

/** Achats de matériaux rattachés à l'obra, les plus récents d'abord. */
export function achatsMateriaux(depenses: readonly DepenseObra[], chantierId: string): DepenseObra[] {
  return depensesDeLObra(depenses, chantierId).filter(estMateriau)
}

/** Total hors IVA des achats de matériaux de l'obra ; null s'il n'y en a aucun (le calcul estimera alors). */
export function totalMateriauxHT(depenses: readonly DepenseObra[], chantierId: string): number | null {
  const achats = achatsMateriaux(depenses, chantierId)
  return achats.length === 0 ? null : arrondi2(achats.reduce((s, d) => s + montantDepense(d), 0))
}

/**
 * Matériaux de l'obra pour le moteur de rentabilité : achats saisis dans la fiche (`materiauxHT`, null s'il n'y en a
 * aucun) et achats de l'équipe par ses contas (`materiauxContasHT`), comptés à part. Se passe tel quel à
 * rentabiliteObra.
 */
export function materiauxDeLObra(
  depenses: readonly DepenseObra[], chantierId: string,
): Pick<EntreeRentabiliteObra, 'materiauxHT' | 'materiauxContasHT'> {
  return {
    materiauxHT: totalMateriauxHT(depenses.filter(d => !estDepenseDeConta(d)), chantierId),
    materiauxContasHT: totalMateriauxHT(depenses.filter(estDepenseDeConta), chantierId) ?? 0,
  }
}

/** Total hors IVA des autres dépenses de l'obra (carburant, péages, location, transport, autres). */
export function totalAutresDepensesHT(depenses: readonly DepenseObra[], chantierId: string): number {
  return arrondi2(depensesDeLObra(depenses, chantierId).filter(d => !estMateriau(d)).reduce((s, d) => s + montantDepense(d), 0))
}

/**
 * Où est parti l'argent d'une obra (ou de toute liste de dépenses), hors IVA : matériaux, carburant, péages, et le
 * reste (location, transport, autres). Les quatre postes font le total ; chacun est arrondi au centime.
 */
export interface RepartitionDepenses {
  materiaux: number
  carburant: number
  peages: number
  autres: number
  total: number
}

/** Poste d'une dépense dans la répartition. */
export type PosteDepense = Exclude<keyof RepartitionDepenses, 'total'>

/** Les quatre postes, dans l'ordre d'affichage. */
export const POSTES_DEPENSE: readonly PosteDepense[] = ['materiaux', 'carburant', 'peages', 'autres']

/** Libellés courts des postes, les mêmes dans Obras, Rentabilidade, Contabilidade IA et Contabilidade. */
export const LIBELLES_POSTES_DEPENSE: Record<PosteDepense, { pt: string; fr: string }> = {
  materiaux: { pt: 'Materiais', fr: 'Matériaux' },
  carburant: { pt: 'Gasolina', fr: 'Carburant' },
  peages: { pt: 'Portagens', fr: 'Péages' },
  autres: { pt: 'Outras despesas', fr: 'Autres dépenses' },
}

/** Poste d'une dépense : matériaux (materiaux, materiel), carburant, péages, sinon « autres ». */
export function posteDepense(d: DepenseObra): PosteDepense {
  if (estMateriau(d)) return 'materiaux'
  if (d.category === CATEGORIE_CARBURANT) return 'carburant'
  if (d.category === CATEGORIE_PEAGE) return 'peages'
  return 'autres'
}

/** Répartition d'une liste de dépenses entre les quatre postes. */
export function repartitionDepenses(depenses: readonly DepenseObra[]): RepartitionDepenses {
  const somme: RepartitionDepenses = { materiaux: 0, carburant: 0, peages: 0, autres: 0, total: 0 }
  for (const d of depenses) {
    const montant = montantDepense(d)
    somme[posteDepense(d)] += montant
    somme.total += montant
  }
  return {
    materiaux: arrondi2(somme.materiaux), carburant: arrondi2(somme.carburant), peages: arrondi2(somme.peages),
    autres: arrondi2(somme.autres), total: arrondi2(somme.total),
  }
}

/** Somme de plusieurs répartitions (ligne « Total » d'un tableau par obra). */
export function additionnerRepartitions(liste: readonly RepartitionDepenses[]): RepartitionDepenses {
  const somme: RepartitionDepenses = { materiaux: 0, carburant: 0, peages: 0, autres: 0, total: 0 }
  for (const r of liste) for (const cle of [...POSTES_DEPENSE, 'total'] as const) somme[cle] += r[cle]
  return {
    materiaux: arrondi2(somme.materiaux), carburant: arrondi2(somme.carburant), peages: arrondi2(somme.peages),
    autres: arrondi2(somme.autres), total: arrondi2(somme.total),
  }
}

/** Répartition des dépenses rattachées à l'obra (chantier_id). */
export function repartitionDepensesObra(depenses: readonly DepenseObra[], chantierId: string): RepartitionDepenses {
  return repartitionDepenses(depenses.filter(d => deLObra(d, chantierId)))
}

/** Un pointage, réduit à ce qui compte pour le coût. */
export interface PointageObra {
  /** Obra du pointage. */
  chantierId: string
  /** Fiche de l'employé (membres_btp) ; vide pour un ancien pointage saisi au nom seul. */
  membreId: string
  /** Nom porté par le pointage (sert de repère quand la fiche manque). */
  employe?: string
  date: string
  /** Heures travaillées ; null : pointage sans heures (départ non enregistré). 0 : clos sans heures (doublon, oubli). */
  heures: number | null
}

/** Pointages de la société, depuis les lignes de pointages_btp (brutes ou mises en forme par le hook). */
export function lirePointages(lignes: readonly Record<string, unknown>[]): PointageObra[] {
  return lignes
    .filter(l => typeof l.date === 'string')
    .map(l => {
      const brut = l.heures_travaillees
      const heures = typeof brut === 'number' ? brut : Number.parseFloat(String(brut))
      return {
        chantierId: String(l.chantier_id ?? l.chantierId ?? ''),
        membreId: String(l.membre_id ?? l.membreId ?? ''),
        employe: typeof l.employe === 'string' ? l.employe : undefined,
        date: l.date as string,
        heures: Number.isFinite(heures) ? heures : null,
      }
    })
}

/** Pointages d'une obra (lirePointages, filtrés sur l'obra). */
export function pointagesDeLObra(lignes: readonly Record<string, unknown>[], chantierId: string): PointageObra[] {
  return lirePointages(lignes).filter(p => p.chantierId === chantierId)
}

/** Clé d'un employé pointé : sa fiche, ou à défaut son nom (sans la casse). */
export const clePointee = (p: Pick<PointageObra, 'membreId' | 'employe'>) =>
  (p.membreId ? p.membreId.toLowerCase() : `nom:${(p.employe ?? '').trim().toLowerCase()}`)

/** Nom à afficher pour une clé « nom:… » : le nom tel que le pointage l'écrit. */
export function nomsDesPointes(pointages: readonly PointageObra[]): Map<string, string> {
  return new Map(pointages.filter(p => !p.membreId).map(p => [clePointee(p), (p.employe ?? '').trim()]))
}

/** Pour chaque jour, pour chaque employé : heures pointées cumulées, ou null si aucune heure positive n'est connue. */
export type PointesParJour = ReadonlyMap<string, ReadonlyMap<string, number | null>>

/**
 * Pointages par jour puis par employé, pour les jours PASSÉS (avant `aujourdhui`) et, si la liste est coupée par le
 * plafond de lecture, seulement après `depuis` : le jour le plus ancien d'une liste coupée peut être incomplet, et les
 * jours plus anciens n'y sont pas du tout ; ils retombent sur l'équipe prévue.
 */
export function pointagesParJour(pointages: readonly PointageObra[], aujourdhui: string, depuis?: string | null): PointesParJour {
  const parJour = new Map<string, Map<string, number | null>>()
  for (const p of pointages) {
    if (!jourValide(p.date) || !(p.date < aujourdhui) || (depuis && p.date <= depuis)) continue
    const jour = parJour.get(p.date) ?? new Map<string, number | null>()
    const cle = clePointee(p)
    const deja = jour.has(cle) ? (jour.get(cle) as number | null) : null
    const heures = p.heures !== null && p.heures > 0 ? p.heures : null
    jour.set(cle, heures === null ? deja : (deja ?? 0) + heures)
    parJour.set(p.date, jour)
  }
  return parJour
}

/** Jour le plus ancien d'une liste de pointages coupée par le plafond (ses jours ne sont fiables qu'APRÈS lui). */
export function debutPointagesFiables(pointages: readonly PointageObra[], coupee: boolean): string | null {
  if (!coupee || pointages.length === 0) return null
  return pointages.reduce((min, p) => (p.date < min ? p.date : min), pointages[0].date)
}

/** Composition d'un jour pointé : les pointés (à leurs heures) et les prévus qui n'ont pointé nulle part ce jour-là. */
export interface CompositionJour {
  pointes: Array<{ id: string; heures: number | null }>
  prevus: string[]
}

/**
 * Qui compte un jour où quelqu'un a pointé sur l'obra (relecture adverse du 28/11/2026 : un seul pointé ne doit pas
 * effacer ses collègues sans l'appli) :
 *   - chaque employé pointé ici, à ses heures ; sans heures positives ici, une journée, sauf s'il a des heures ailleurs
 *     ce jour-là (pointage fermé sans heures en doublon) ;
 *   - chaque employé PRÉVU ce jour-là (équipe du jour) qui n'a pointé NULLE PART ce jour-là, une journée.
 * `ici` : pointages de l'obra ce jour-là ; `societe` : ceux de toute la société ce jour-là (à défaut, `ici`).
 */
export function compositionDuJour(
  prevus: readonly string[],
  ici: ReadonlyMap<string, number | null>,
  societe?: ReadonlyMap<string, number | null>,
): CompositionJour {
  const partout = societe ?? ici
  const pointes: CompositionJour['pointes'] = []
  for (const [id, heures] of ici) {
    if (heures === null && (partout.get(id) ?? null) !== null) continue
    pointes.push({ id, heures })
  }
  return { pointes, prevus: prevus.filter(id => !partout.has(id) && !ici.has(id)) }
}

export interface EntreeRentabiliteObra {
  /** Valeur de l'obra hors IVA (« Valor s/ IVA », colonne budget). */
  valeurHT: number
  dateDebut: string
  dateFin: string
  statut: string
  /** Équipe habituelle (membres_ids). */
  membresIds: readonly string[]
  equipeParJour: EquipeParJour
  /** Coût journalier de chaque employé, actifs ou non (un ancien employé a coûté les jours où il était là). */
  coutJourParMembre: ReadonlyMap<string, number>
  /** Coût horaire chargé de chaque employé (pour les heures pointées) ; à défaut, coût journalier ÷ 7. */
  coutHeureParMembre?: ReadonlyMap<string, number>
  /**
   * Indemnités d'une journée de chaque employé (panier, trajet) : le coût horaire du moteur de paie ne les contient pas
   * (lib/payroll/engine.ts), elles s'ajoutent une fois par jour pointé à ses heures.
   */
  indemniteJourParMembre?: ReadonlyMap<string, number>
  /** Coût d'une journée d'ouvrier quand celui d'un employé est inconnu, et pour l'estimation sans équipe. */
  coutJourParDefaut: number
  /** Ancienne fiche sans aucun employé désigné : nombre d'ouvriers saisi (colonne equipe), 1 à défaut. */
  nbEmployesSansEquipe: number
  /** Total des achats de matériaux saisis dans la fiche de l'obra, hors IVA ; null : aucun achat saisi. */
  materiauxHT: number | null
  /**
   * Matériaux achetés par l'équipe (contas rattachées à l'obra, hors IVA récupérable : lib/btp/contas-obra.ts,
   * 06/12/2026), comptés à part de `materiauxHT`. Tant qu'aucun achat n'est saisi dans la fiche, l'estimation de 15 %
   * couvre aussi ces petits achats et le plus grand des deux compte : un sac de ciment acheté par un employé ne fait pas
   * tomber les matériaux d'une obra de 15 000 € à 30 € (relecture adverse du 06/12/2026). Dès qu'un achat est saisi
   * dans la fiche, les deux s'additionnent. 0 par défaut.
   */
  materiauxContasHT?: number
  /** Total des autres dépenses de l'obra hors IVA (0 par défaut). */
  autresDepensesHT?: number
  /** Pointages de l'obra par jour (pointagesParJour) : ils font foi pour les jours passés où il y en a. */
  pointesIci?: PointesParJour
  /** Pointages de toute la société par jour : un prévu qui a pointé ailleurs ce jour-là n'est pas compté ici. */
  pointesSociete?: PointesParJour
  /** Jours travaillés par l'équipe habituelle (week-end et fériés exclus) ; du lundi au vendredi par défaut. */
  ouvre?: JourOuvre
  /**
   * Employés actifs (fiches Équipes). Donné, l'équipe habituelle ne compte plus un employé désactivé ou supprimé à
   * partir d'aujourd'hui : il est parti, il ne coûtera plus rien. Les jours passés le gardent (il était là), comme
   * tout jour où il est inscrit nommément. Absent (fiches pas encore chargées, ou rôle sans accès aux Équipes) : aucun
   * filtre (relecture adverse du 28/11/2026 ; l'ancien calcul ne comptait que les actifs, pour tous les jours).
   */
  actifs?: ReadonlySet<string>
  /** « AAAA-MM-JJ » du jour (dans le fuseau du navigateur ; fourni par l'appelant). */
  aujourdhui: string
}

export interface JourObra {
  jour: string
  /** Employés comptés ce jour-là (identifiants ; « nom:… » pour un pointage sans fiche). */
  membres: string[]
  cout: number
  retouche: boolean
  /** Jour après la date de fin prévue (retard). */
  enRetard: boolean
  /** « pointage » : jour passé compté sur les pointages réels (et les prévus sans pointage) ; « prevu » : équipe prévue. */
  source: 'pointage' | 'prevu'
  /** Jour pointé : qui a pointé et ses heures, et les prévus comptés faute de pointage. */
  composition?: CompositionJour
}

export interface ResultatRentabiliteObra {
  valeurHT: number
  /** Jours de calendrier de la date de début à la date de fin, inclus. */
  joursCalendrier: number
  /**
   * Jours de travail prévus de la date de début à la date de fin, inclus, selon le calendrier de l'obra (`ouvre` : du
   * lundi au vendredi hors fériés par défaut, samedis ou dimanches s'ils sont travaillés) : la durée en « dias úteis ».
   */
  joursOuvresPrevus: number
  /** Jours prévus où au moins un employé travaille. */
  joursTravailles: number
  /** Parmi eux, jours comptés sur les pointages réels. */
  joursPointes: number
  /**
   * Coût d'une journée de l'équipe habituelle à partir d'aujourd'hui (ou de l'estimation sans équipe) : en moyenne sur
   * les jours de travail de l'obra quand chacun ne vient pas tous les jours.
   */
  coutJourEquipe: number
  coutMOPrevu: number
  materiauxHT: number
  materiauxEstimes: boolean
  autresDepensesHT: number
  /** Aucun employé désigné ni retouche : main-d'œuvre estimée les jours non pointés (ancien calcul, jours ouvrés). */
  equipeEstimee: boolean
  /** Au moins un employé compté sans coût connu (fiche absente ou illisible) : coût d'un ouvrier par défaut. */
  coutsParDefaut: boolean
  coutTotalPrevu: number
  beneficePrevu: number
  margePrevuePct: number
  /**
   * Retard compté dans la rentabilité (ligne de la sirène) : au moins un jour de travail perdu après la date de fin
   * (obraEnRetard), ou un jour chômé où quelqu'un a quand même travaillé (il coûte). Le signe ⚠️ d'Obras, lui, suit
   * obraEnRetard seule, comme le Gantt, l'accueil et l'Agenda (30/11/2026).
   */
  enRetard: boolean
  /**
   * Jours de travail écoulés après la date de fin, aujourd'hui compris (chantier en cours seulement), selon le
   * calendrier de l'obra : un samedi chômé n'est pas un jour de retard (29/11/2026 ; jours de calendrier avant).
   */
  joursRetard: number
  coutRetard: number
  beneficeActuel: number
  status: 'profit' | 'warning' | 'loss'
  /** Date de fin passée (obra en cours) : de quoi proposer « Prolongar », même avant le premier jour de travail perdu. */
  finDepassee: boolean
  /** Jours de l'obra, du début à la fin prévue puis jusqu'à aujourd'hui en cas de retard. */
  jours: JourObra[]
  /** La période dépasse JOURS_MAX_PAR_CHANTIER : seuls les premiers jours sont comptés. */
  tronque: boolean
}

function statut(beneficeActuel: number, margePrevuePct: number): ResultatRentabiliteObra['status'] {
  if (beneficeActuel <= 0) return 'loss'
  return margePrevuePct >= 25 ? 'profit' : 'warning'
}

/** Coûts d'un employé : journée, heure chargée, indemnités ; et s'il est connu. */
function coutsDe(e: EntreeRentabiliteObra) {
  const jour = (id: string) => e.coutJourParMembre.get(id) ?? e.coutJourParDefaut
  const indemnite = (id: string) => e.indemniteJourParMembre?.get(id) ?? 0
  const heure = (id: string) => e.coutHeureParMembre?.get(id) ?? (jour(id) - indemnite(id)) / HEURES_JOUR_PAR_DEFAUT
  return { jour, heure, indemnite, connu: (id: string) => e.coutJourParMembre.has(id) }
}

/** Coût d'un jour pointé : chaque pointé à ses heures (plus ses indemnités du jour), chaque prévu sans pointage une journée. */
function coutJourPointe(c: CompositionJour, couts: ReturnType<typeof coutsDe>): number {
  const pointes = c.pointes.reduce((s, p) => s + (p.heures === null ? couts.jour(p.id) : p.heures * couts.heure(p.id) + couts.indemnite(p.id)), 0)
  return pointes + c.prevus.reduce((s, id) => s + couts.jour(id), 0)
}

/**
 * Matériaux retenus : sans achat saisi dans la fiche, le plus grand de l'estimation de 15 % de la valeur et des contas
 * de matériaux (« estimés » quand l'estimation l'emporte) ; sinon les achats de la fiche plus les contas.
 */
function materiauxRetenus(e: EntreeRentabiliteObra, valeurHT: number): Pick<ResultatRentabiliteObra, 'materiauxHT' | 'materiauxEstimes'> {
  const materiauxContas = Number.isFinite(e.materiauxContasHT) && (e.materiauxContasHT as number) > 0 ? (e.materiauxContasHT as number) : 0
  if (e.materiauxHT !== null) return { materiauxHT: e.materiauxHT + materiauxContas, materiauxEstimes: false }
  const estimationMateriaux = valeurHT * TAUX_MATERIAUX_ESTIME_PCT / 100
  return { materiauxHT: Math.max(estimationMateriaux, materiauxContas), materiauxEstimes: estimationMateriaux >= materiauxContas }
}

/** Rentabilité de l'obra, hors IVA ; null sans valeur ou sans dates valides (comme l'ancien calcul). */
export function rentabiliteObra(e: EntreeRentabiliteObra): ResultatRentabiliteObra | null {
  const valeurHT = Number.isFinite(e.valeurHT) ? e.valeurHT : 0
  if (valeurHT <= 0 || !jourValide(e.dateDebut) || !jourValide(e.dateFin) || e.dateFin < e.dateDebut) return null

  const ouvre = e.ouvre ?? estJourOuvre
  const membresIds = e.membresIds.map(id => id.toLowerCase())
  // Estimation (ancienne fiche sans aucun employé désigné) : elle vaut pour les jours NON pointés ; un pointage ne
  // l'efface pas (relecture adverse du 28/11/2026 : un seul pointage ramenait la main-d'œuvre presque à zéro).
  const equipeEstimee = membresIds.length === 0 && Object.values(e.equipeParJour).every(m => m.length === 0)
  const estimation = Array.from({ length: Math.max(1, Math.floor(e.nbEmployesSansEquipe) || 1) }, (_, i) => `estimation-${i}`)
  const membresHabituels = equipeEstimee ? estimation : membresIds
  // Équipe habituelle d'aujourd'hui et des jours à venir : sans les employés partis (désactivés ou supprimés).
  const habituelsAVenir = equipeEstimee || !e.actifs ? membresHabituels : membresHabituels.filter(id => e.actifs?.has(id))
  const equipeParJour = equipeEstimee ? {} : e.equipeParJour
  const couts = coutsDe(e)
  let coutsParDefaut = false
  const signalerInconnus = (ids: readonly string[]) => {
    if (ids.some(id => !id.startsWith('estimation-') && !couts.connu(id))) coutsParDefaut = true
  }

  const enCours = e.statut === 'En cours'
  const finDepassee = enCours && jourValide(e.aujourdhui) && e.aujourdhui > e.dateFin
  const fin = finDepassee ? e.aujourdhui : e.dateFin

  // Seuls les jours de la période de l'obra : un pointage hors période ne compte pas.
  const jours: JourObra[] = joursEntre(e.dateDebut, fin).map(jour => {
    const enRetard = jour > e.dateFin
    const habituels = jourValide(e.aujourdhui) && jour >= e.aujourdhui ? habituelsAVenir : membresHabituels
    const prevus = equipeDuJour(jour, habituels, equipeParJour, ouvre)
    const retouche = !equipeEstimee && jourRetouche(jour, habituels, equipeParJour, ouvre)
    const ici = e.pointesIci?.get(jour)
    if (ici && ici.size > 0) {
      const composition = compositionDuJour(equipeEstimee ? [] : prevus, ici, e.pointesSociete?.get(jour))
      const membres = [...composition.pointes.map(p => p.id), ...composition.prevus]
      signalerInconnus(membres)
      return { jour, membres, cout: arrondi2(coutJourPointe(composition, couts)), retouche, enRetard, source: 'pointage', composition }
    }
    if (!equipeEstimee) signalerInconnus(prevus)
    return {
      jour,
      membres: equipeEstimee ? [] : prevus,
      cout: arrondi2(prevus.reduce((s, id) => s + couts.jour(id), 0)),
      retouche,
      enRetard,
      source: 'prevu',
    }
  })

  const prevusJours = jours.filter(j => !j.enRetard)
  const retard = jours.filter(j => j.enRetard)
  const coutMOPrevu = prevusJours.reduce((s, j) => s + j.cout, 0)
  const coutRetard = retard.reduce((s, j) => s + j.cout, 0)
  const { materiauxHT, materiauxEstimes } = materiauxRetenus(e, valeurHT)
  const autresDepensesHT = Number.isFinite(e.autresDepensesHT) ? (e.autresDepensesHT as number) : 0
  const coutTotalPrevu = coutMOPrevu + materiauxHT + autresDepensesHT
  const beneficePrevu = valeurHT - coutTotalPrevu
  const margePrevuePct = (beneficePrevu / valeurHT) * 100
  const beneficeActuel = beneficePrevu - coutRetard

  // Jours de retard : jours de travail de la date de fin (exclue) à aujourd'hui (inclus), plus un jour chômé où quelqu'un
  // a travaillé (samedi retouché, pointé : il coûte, relecture adverse du 29/11/2026) ; comptés sur la période parcourue
  // (au plus JOURS_MAX_PAR_CHANTIER jours depuis le début).
  const joursRetard = finDepassee ? retard.filter(j => ouvre(j.jour) || j.membres.length > 0).length : 0
  const joursPrevus = joursEntre(e.dateDebut, e.dateFin)
  // Coût d'une journée de l'équipe habituelle à venir : en moyenne sur les jours de travail de l'obra, chacun ses jours
  // (Paul le lundi seulement ne coûte pas tous les jours) ; sans jour de travail, toute l'équipe.
  const joursDuCalendrier = jours.filter(j => ouvre(j.jour))
  const coutJourEquipe = joursDuCalendrier.length === 0
    ? habituelsAVenir.reduce((s, id) => s + couts.jour(id), 0)
    : joursDuCalendrier.reduce((s, j) => s + equipeHabituelleDuJour(j.jour, habituelsAVenir, ouvre).reduce((t, id) => t + couts.jour(id), 0), 0)
      / joursDuCalendrier.length

  return {
    valeurHT: Math.round(valeurHT),
    joursCalendrier: joursPrevus.length,
    joursOuvresPrevus: joursPrevus.filter(jour => ouvre(jour)).length,
    joursTravailles: prevusJours.filter(j => (j.source === 'pointage' || !equipeEstimee ? j.membres.length > 0 : j.cout > 0)).length,
    joursPointes: prevusJours.filter(j => j.source === 'pointage').length,
    coutJourEquipe: Math.round(coutJourEquipe),
    coutMOPrevu: Math.round(coutMOPrevu),
    materiauxHT: Math.round(materiauxHT),
    materiauxEstimes,
    autresDepensesHT: Math.round(autresDepensesHT),
    equipeEstimee,
    coutsParDefaut,
    coutTotalPrevu: Math.round(coutTotalPrevu),
    beneficePrevu: Math.round(beneficePrevu),
    margePrevuePct: Math.round(margePrevuePct * 10) / 10,
    // joursRetard ne voit que les jours parcourus (au plus JOURS_MAX_PAR_CHANTIER depuis le début) : la règle commune
    // couvre une obra plus longue (relecture adverse du 30/11/2026).
    enRetard: finDepassee && (joursRetard > 0 || obraEnRetard(e.dateFin, e.aujourdhui, ouvre)),
    joursRetard,
    coutRetard: Math.round(coutRetard),
    beneficeActuel: Math.round(beneficeActuel),
    status: statut(beneficeActuel, margePrevuePct),
    finDepassee,
    jours,
    tronque: periodeTronquee(e.dateDebut, fin),
  }
}

/**
 * Date de fin repoussée de `jours` jours de travail de l'obra (fenêtre « Prolonger » : « Non, estimer les jours
 * supplémentaires ») : avec le calendrier `ouvre`, un week-end chômé ne compte pas (« +2 dias úteis » un vendredi
 * mènent au mardi) ; sans lui, des jours de calendrier. Fin déjà dépassée : les jours s'ajoutent à AUJOURD'HUI. Avant le
 * 28/11/2026 ils s'ajoutaient à l'ancienne date de fin : sur une obra en retard de 7 jours, « +2 jours » laissait une
 * fin encore dans le passé.
 */
export function dateFinProlongee(dateFin: string, jours: number, aujourdhui: string, ouvre?: JourOuvre): string {
  let fin = jourValide(aujourdhui) && aujourdhui > dateFin ? aujourdhui : dateFin
  const aAjouter = Math.max(0, Math.floor(jours))
  // Un calendrier sans aucun jour de travail ne bloque pas la boucle : au plus JOURS_MAX_PAR_CHANTIER jours parcourus.
  for (let ajoutes = 0, parcourus = 0; ajoutes < aAjouter && parcourus < JOURS_MAX_PAR_CHANTIER; parcourus++) {
    fin = jourSuivant(fin)
    if (!ouvre || ouvre(fin)) ajoutes++
  }
  return fin
}
