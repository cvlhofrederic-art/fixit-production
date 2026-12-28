import { cleDate } from '@/lib/agenda/dates'
import { calendrierDeLaFiche } from '@/lib/btp/calendrier-obra'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { repartitionDepenses, type DepenseObra, type PosteDepense } from '@/lib/btp/rentabilite-obra'
import { apresImpotDuBenefice, partDesChargesFixes, type ApresImpot, type ProfilFiscal } from '@/lib/rentabilite/apres-impot'
import { auCentime, beneficeDuChantier, budgetPrevu, dureesDuChantier, type BeneficeDuChantier, type Durees } from '@/lib/rentabilite/benefice-chantier'
import { caParChantier, type DocumentDeChantier } from '@/lib/rentabilite/ca-chantier'
import { DEFAULT_COUT_HORAIRE, type CoutsHoraires } from '@/lib/rentabilite/chantiers'
import { periodesFraisStructure, tauxFraisStructure, type PeriodeFraisStructure } from '@/lib/rentabilite/periode-frais-structure'
import type { RefTaux } from '@/lib/rentabilite/types'
import type { Chantier } from '../commun/chantier'
import { estManque, type Manque } from '../commun/manque'

// ── Ce que le serveur rend ───────────────────────────────────────────────────

/** Liste que ce compte reçoit ; `coupee` : le serveur n'en a rendu que les lignes les plus récentes. */
export interface Liste<L> {
  lignes: readonly L[]
  coupee: boolean
}

export interface PointageLu { employe?: unknown; membreId?: unknown; chantierId?: unknown; chantier?: unknown; heuresTravaillees?: unknown }
export interface EmployeLu { id: string; prenom?: string; nom?: string; typeCompte?: string }
export interface DepenseLue extends DepenseObra { chantier?: unknown }
export interface SituationLue { chantier_id?: unknown; chantier?: unknown; statut?: unknown; travaux?: unknown }
/** Ligne de la vue `v_rentabilite_chantier` : toutes les heures d'un chantier, employé par employé. */
export interface VueLue { chantier_id: string; detail_ouvriers?: unknown }

/** Tout ce dont les comptes ont besoin. Une donnée absente dit pourquoi elle manque. */
export interface Sources {
  /** Chantiers de la société, annulés compris ; `chantiersCoupes` : il en existe d'autres. */
  chantiers: readonly Chantier[]
  chantiersCoupes: boolean
  documents: readonly DocumentDeChantier[] | Manque
  situations: readonly SituationLue[] | Manque
  depenses: Liste<DepenseLue> | Manque
  pointages: Liste<PointageLu> | Manque
  /** Heures de la vue, lues seulement si la liste des pointages est coupée. */
  vue: readonly VueLue[] | Manque
  employes: readonly EmployeLu[] | Manque
  /** Charges fixes de la société ramenées au mois. */
  chargesDuMois: number | Manque
  /** Objectif de marge réglé ; null s'il ne l'est pas, ou s'il n'est pas lu. */
  objectif: number | null
  fiscalite: { profil: ProfilFiscal; refTaux: RefTaux[] } | Manque
  coutsHoraires: CoutsHoraires
  pays: PaysObra
  aujourdhui: Date
}

// ── Ce que l'écran montre ────────────────────────────────────────────────────

export type CleDePoste = 'mainOeuvre' | PosteDepense | 'fixes'

export interface LigneRentabilite {
  chantier: Chantier
  /** Prix de la fiche. */
  prix: number
  ca: number | Manque
  montants: Readonly<Record<CleDePoste, number | Manque>>
  /** Postes dont une partie manque : « au moins … ». */
  partiels: ReadonlySet<CleDePoste>
  heures: number | Manque
  personnes: number
  /** Coûts directs, sans les charges fixes ; « au moins » si un poste est partiel. */
  realise: number | Manque
  /** Charges fixes en % du chiffre d'affaires. */
  tauxFixes: number | Manque
  margePrevue: number | null
  /** Coûts prévus à l'avancement actuel, et ce que le réalisé a de plus ; null sans prix, sans marge prévue ou sans avancement. */
  budget: number | null
  ecart: number | null
  durees: Durees
  resultat: BeneficeDuChantier | Manque
  apresImpot: ApresImpot | Manque
}

const DEPENSES = ['materiaux', 'carburant', 'peages', 'autres'] as const

const nombreLu = (valeur: unknown): number => {
  const lu = typeof valeur === 'string' ? Number.parseFloat(valeur) : valeur
  return typeof lu === 'number' && Number.isFinite(lu) ? lu : 0
}
/** Des heures négatives (ancienne ligne abîmée) ne rendent pas d'argent : elles ne comptent pas, comme sur les autres écrans. */
const heuresLues = (valeur: unknown): number => Math.max(0, nombreLu(valeur))
const texteLu = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.toLowerCase().trim() : '')
const sommeDe = (montants: readonly number[]): number => montants.reduce((total, montant) => total + montant, 0)

/** Le premier manque de la liste. */
const premierManque = (valeurs: readonly unknown[]): Manque | undefined => valeurs.find(estManque)

/**
 * Une ligne rattachée à un chantier ne compte que pour lui. Les anciennes, sans rattachement, se reconnaissent au nom du
 * chantier ; `unique` : seulement si aucun autre ne le porte, pour ne pas compter deux fois un encaissement.
 */
function appartenance(retenus: readonly Chantier[]) {
  const parNom = new Map<string, number>()
  for (const { titre } of retenus) parNom.set(texteLu(titre), (parNom.get(texteLu(titre)) ?? 0) + 1)
  return ({ id, titre }: Chantier, rattachement: unknown, nom: unknown, unique = false): boolean => {
    if (rattachement) return rattachement === id
    const cherche = texteLu(titre)
    return cherche !== '' && texteLu(nom) === cherche && (!unique || parNom.get(cherche) === 1)
  }
}
type Appartient = ReturnType<typeof appartenance>

// ── Chiffre d'affaires ───────────────────────────────────────────────────────

const STATUTS_ACQUIS: ReadonlySet<unknown> = new Set(['validée', 'payée'])

/** Travaux d'une situation à leur avancement. */
function montantDesTravaux(travaux: unknown): number {
  if (!Array.isArray(travaux)) return 0
  return sommeDe(travaux.map((ligne: { quantite?: unknown; prixUnit?: unknown; avancement?: unknown } | null) =>
    nombreLu(ligne?.quantite) * nombreLu(ligne?.prixUnit) * nombreLu(ligne?.avancement) / 100))
}

/** Le plus grand entre le prix de la fiche, les situations validées ou payées et les factures du chantier. */
function caDe(chantier: Chantier, prix: number, { situations }: Sources, factures: ReadonlyMap<string, number> | Manque, appartient: Appartient): number | Manque {
  if (estManque(situations)) return situations
  if (estManque(factures)) return factures
  const acquises = situations.filter((s) => STATUTS_ACQUIS.has(s.statut) && appartient(chantier, s.chantier_id, s.chantier, true))
  return auCentime(Math.max(prix, sommeDe(acquises.map(({ travaux }) => montantDesTravaux(travaux))), factures.get(chantier.id) ?? 0))
}

// ── Main-d'œuvre ─────────────────────────────────────────────────────────────

interface Heures { employe: unknown; membreId?: unknown; heures: number }

/**
 * Heures d'un chantier ; une liste coupée se complète par la vue. `partielles` si elle ne le peut pas : la vue ne connaît que
 * les pointages rattachés, et un chantier qui en a reçu un par son seul nom en a peut-être d'autres, plus anciens.
 */
function heuresDe(chantier: Chantier, pointages: Liste<PointageLu>, vue: Sources['vue'], appartient: Appartient): { lignes: Heures[]; partielles: boolean } {
  const pointees = pointages.lignes.filter((p) => appartient(chantier, p.chantierId, p.chantier))
  const enHeures = (liste: readonly PointageLu[]) => liste.map(({ employe, membreId, heuresTravaillees }) => ({ employe, membreId, heures: heuresLues(heuresTravaillees) }))
  if (!pointages.coupee) return { lignes: enHeures(pointees), partielles: false }
  const detail = estManque(vue) ? undefined : vue.find(({ chantier_id }) => chantier_id === chantier.id)?.detail_ouvriers
  if (!Array.isArray(detail)) return { lignes: enHeures(pointees), partielles: true }
  // La vue donne le total de la personne sur chacune de ses lignes, une par coût rencontré : une seule compte.
  const parPersonne = new Map(detail.map((ligne: { employe?: unknown; heures?: unknown } | null) => [ligne?.employe, heuresLues(ligne?.heures)]))
  // Elle ne donne que son nom ; les pointages reçus disent encore quelle est sa fiche, si elle a changé de nom depuis.
  const ficheDe = new Map(pointages.lignes.flatMap(({ employe, membreId }) => (membreId ? [[employe, membreId] as const] : [])))
  const deLaVue = Array.from(parPersonne, ([employe, heures]) => ({ employe, heures, membreId: ficheDe.get(employe) }))
  const auSeulNom = enHeures(pointees.filter(({ chantierId }) => !chantierId))
  return { lignes: [...deLaVue, ...auSeulNom], partielles: auSeulNom.length > 0 }
}

/** Coût d'une heure selon la fonction de l'employé ; sans fiche à son nom, celui d'un ouvrier. */
function tarifs(employes: readonly EmployeLu[], couts: CoutsHoraires) {
  const parId = new Map(employes.map(({ id, typeCompte }) => [id, typeCompte]))
  const parNom = new Map(employes.map(({ prenom, nom, typeCompte }) => [texteLu(`${prenom ?? ''} ${nom ?? ''}`), typeCompte]))
  return ({ employe, membreId }: Heures): number => {
    const fonction = (typeof membreId === 'string' ? parId.get(membreId) : undefined) ?? parNom.get(texteLu(employe)) ?? 'ouvrier'
    return couts[fonction] || DEFAULT_COUT_HORAIRE
  }
}

// ── Dépenses ─────────────────────────────────────────────────────────────────

/** Une ancienne dépense sans rattachement peut citer son chantier dans sa note. */
function depensesDe(chantier: Chantier, depenses: Liste<DepenseLue>, appartient: Appartient) {
  const titre = texteLu(chantier.titre)
  const dansLaNote = ({ notes }: DepenseLue) => titre !== '' && texteLu(notes).includes(titre)
  return repartitionDepenses(depenses.lignes.filter((d) => {
    const rattachement = d.chantier_id || d.chantierId
    return appartient(chantier, rattachement, d.chantier) || (!rattachement && dansLaNote(d))
  }))
}

// ── Un chantier ──────────────────────────────────────────────────────────────

type Directs<M> = Record<'mainOeuvre' | PosteDepense, M>

type Couts = Pick<LigneRentabilite, 'prix' | 'ca' | 'heures' | 'personnes' | 'partiels' | 'realise'> & { directs: Directs<number | Manque> }

interface Contexte {
  sources: Sources
  appartient: Appartient
  factures: ReadonlyMap<string, number> | Manque
}

function mainOeuvreDe(chantier: Chantier, { sources: { pointages, vue, employes, coutsHoraires }, appartient }: Contexte) {
  if (estManque(pointages)) return { cout: pointages, heures: pointages, personnes: 0, partielles: false }
  if (estManque(employes)) return { cout: employes, heures: employes, personnes: 0, partielles: false }
  const { lignes, partielles } = heuresDe(chantier, pointages, vue, appartient)
  const tarifDe = tarifs(employes, coutsHoraires)
  return {
    cout: auCentime(sommeDe(lignes.map((ligne) => ligne.heures * tarifDe(ligne)))), heures: sommeDe(lignes.map(({ heures }) => heures)),
    personnes: new Set(lignes.map(({ employe }) => texteLu(employe))).size, partielles,
  }
}

function coutsDe(chantier: Chantier, contexte: Contexte): Couts {
  const { sources, factures, appartient } = contexte
  const { depenses } = sources
  const prix = Math.max(0, nombreLu(chantier.fiche.budget))
  const mainOeuvre = mainOeuvreDe(chantier, contexte)
  const reparties = estManque(depenses) ? depenses : depensesDe(chantier, depenses, appartient)
  const depense = (poste: PosteDepense) => (estManque(reparties) ? reparties : reparties[poste])
  const directs = { mainOeuvre: mainOeuvre.cout, materiaux: depense('materiaux'), carburant: depense('carburant'), peages: depense('peages'), autres: depense('autres') }
  const partiels = new Set<CleDePoste>([
    ...(mainOeuvre.partielles ? ['mainOeuvre' as const] : []), ...(!estManque(depenses) && depenses.coupee ? DEPENSES : []),
  ])
  const montants = Object.values(directs)
  return {
    prix, ca: caDe(chantier, prix, sources, factures, appartient), directs, partiels,
    heures: mainOeuvre.heures, personnes: mainOeuvre.personnes,
    realise: premierManque(montants) ?? sommeDe(montants as number[]),
  }
}

/** Marge prévue de la fiche ; sinon l'objectif de la société. */
function margePrevueDe({ fiche }: Chantier, objectif: number | null): number | null {
  const { marge_prevue_pct: saisie } = fiche
  return saisie === null || saisie === undefined || saisie === '' ? objectif : nombreLu(saisie)
}

/** Rien à chiffrer : ni prix, ni travaux facturés, ni coût. Un montant qui manque garde le chantier à l'écran. */
const aDesMontants = ({ ca, realise }: Couts): boolean => estManque(ca) || estManque(realise) || ca > 0 || realise > 0

const debutDe = ({ debut }: Chantier): string => (debut ? cleDate(debut) : '9999')

/** Un chantier que le serveur n'a pas rendu, plus ancien que tous les autres. */
const AVANT_LA_LISTE = { id: '', statut: 'Terminé', dateDebut: '2000-01-01', dateFin: '2000-01-01', ca: 0 }

/** Comptes de chaque chantier non annulé qui a un prix ou un coût, dans l'ordre de leur début. */
export function lignesDeRentabilite(sources: Sources): LigneRentabilite[] {
  const { chantiers, chantiersCoupes, documents } = sources
  const aujourdhui = cleDate(sources.aujourdhui)
  const retenus = chantiers.filter(({ statut }) => statut !== 'Annulé')
  // Liste coupée : un client a peut-être un autre chantier, ses factures ne se rattachent plus par son seul nom.
  const cibles = chantiersCoupes ? retenus.map(({ id }) => ({ id })) : retenus
  const contexte: Contexte = {
    sources, appartient: appartenance(retenus), factures: estManque(documents) ? documents : caParChantier(documents, cibles).parChantier,
  }
  const comptes = retenus.map((chantier) => ({ chantier, ...coutsDe(chantier, contexte) }))
  // Tous ouvrent la période des charges fixes, même sans montant : la raccourcir en oublierait, et embellirait les marges.
  const periodes = periodesFraisStructure([
    ...comptes.map(({ chantier: { id, statut, fiche }, ca }) => ({
      id, statut, dateDebut: fiche.dateDebut, dateFin: fiche.dateFin, createdAt: fiche.created_at ?? undefined, ca: estManque(ca) ? 0 : ca,
    })),
    ...(chantiersCoupes ? [AVANT_LA_LISTE] : []),
  ], aujourdhui)

  return comptes.filter(aDesMontants).map(({ chantier, ...couts }) => ligneDe(chantier, couts, periodes.get(chantier.id), sources))
    .sort((a, b) => debutDe(a.chantier).localeCompare(debutDe(b.chantier)) || (a.chantier.numero ?? '').localeCompare(b.chantier.numero ?? ''))
}

/** Part et taux des charges fixes, à la « méthode pro » du 29/11/2026 : chaque chantier porte le taux de sa propre période. */
function chargesFixesDe(ca: number | Manque, duMois: number | Manque, joursReels: number, periode: PeriodeFraisStructure | undefined) {
  if (estManque(duMois)) return { fixes: duMois, tauxFixes: duMois }
  if (estManque(ca)) return { fixes: ca, tauxFixes: ca }
  return { fixes: partDesChargesFixes(ca, joursReels, periode, duMois), tauxFixes: periode ? tauxFraisStructure(duMois, periode) * 100 : 0 }
}

function ligneDe(chantier: Chantier, couts: Couts, periode: PeriodeFraisStructure | undefined, sources: Sources): LigneRentabilite {
  const { prix, ca, directs, realise, partiels, heures, personnes } = couts
  const { objectif, chargesDuMois, pays } = sources
  const durees = dureesDuChantier(chantier.fiche, cleDate(sources.aujourdhui), calendrierDeLaFiche(chantier.fiche, pays))
  const { fixes, tauxFixes } = chargesFixesDe(ca, chargesDuMois, durees.reels, periode)
  const margePrevue = margePrevueDe(chantier, objectif)
  const chiffrable = margePrevue !== null && chantier.avancement !== null && prix > 0
  const budget = chiffrable ? budgetPrevu(prix, margePrevue, chantier.avancement ?? 0) : null
  const partiel = partiels.size > 0
  const ligne = {
    chantier, prix, ca, realise, partiels, heures, personnes, tauxFixes, margePrevue, budget, durees,
    montants: { ...directs, fixes }, ecart: ecartDe(realise, budget, partiel),
  }
  // Un coût qui manque rendrait le bénéfice trop beau : il ne se dit pas.
  const sansResultat = (manque: Manque): LigneRentabilite => ({ ...ligne, resultat: manque, apresImpot: manque })
  if (estManque(ca)) return sansResultat(ca)
  if (estManque(realise)) return sansResultat(realise)
  if (estManque(fixes)) return sansResultat(fixes)
  if (partiel) return sansResultat('incomplète')
  const resultat = beneficeDuChantier({ ca, couts: realise, partFixe: fixes, durees })
  return { ...ligne, resultat, apresImpot: apresImpotDe(sources, ca, resultat) }
}

/** Un réalisé partiel ne prouve qu'un dépassement : en dessous du budget, la part qui manque peut encore le faire passer au-dessus. */
function ecartDe(realise: number | Manque, budget: number | null, partiel: boolean): number | null {
  if (budget === null || estManque(realise)) return null
  const ecart = sommeDe([realise, -budget])
  return partiel && ecart <= 0 ? null : ecart
}

/** Cotisations et impôt estimés, selon le pays et la forme de la société. */
function apresImpotDe({ fiscalite, aujourdhui }: Sources, ca: number, { benefice }: BeneficeDuChantier): ApresImpot | Manque {
  if (estManque(fiscalite)) return fiscalite
  return apresImpotDuBenefice({ ca, benefice }, { ...fiscalite, jour: cleDate(aujourdhui) }) ?? 'non lue'
}

/** Factures qu'aucun chantier ne compte : leur client en a plusieurs, et elles ne disent pas lequel. */
export function facturesARattacher({ chantiers, chantiersCoupes, documents }: Pick<Sources, 'chantiers' | 'chantiersCoupes' | 'documents'>): number {
  if (estManque(documents) || chantiersCoupes) return 0
  return caParChantier(documents, chantiers.filter(({ statut }) => statut !== 'Annulé')).facturesAmbigues
}

// ── Totaux ───────────────────────────────────────────────────────────────────

/** Chiffre d'un chantier, et le chantier. */
export interface Rang { ligne: LigneRentabilite; valeur: number }

export interface Totaux {
  ca: { total: number; rangs: Rang[] } | Manque
  /** `part` : en % du chiffre d'affaires ; null s'il n'y en a pas. */
  benefice: { total: number; part: number | null; rangs: Rang[] } | Manque
  /** Chantiers du mieux noté au moins bien noté ; ceux à 7 ou plus, et ceux sous 4. */
  notes: { rangs: Rang[]; rentables: number; aRisque: number } | Manque
  /** Moyenne des marges ; null si aucun chantier n'a de chiffre d'affaires. */
  marge: number | null | Manque
}

const decroissant = (a: Rang, b: Rang): number => b.valeur - a.valeur

/** Totaux de l'écran. Un seul montant qui manque, ou des chantiers non rendus, et le total ne se dit pas. */
export function totauxDe(lignes: readonly LigneRentabilite[], chantiersCoupes: boolean): Totaux {
  const coupe = chantiersCoupes ? 'incomplète' : undefined
  const manqueDuCa = premierManque(lignes.map(({ ca }) => ca)) ?? coupe
  const manque = premierManque(lignes.map(({ resultat }) => resultat)) ?? coupe
  const rangs = (valeurDe: (ligne: LigneRentabilite) => number): Rang[] => lignes.map((ligne) => ({ ligne, valeur: valeurDe(ligne) })).sort(decroissant)
  const ca = manqueDuCa ?? { rangs: rangs((ligne) => ligne.ca as number), total: sommeDe(lignes.map((ligne) => ligne.ca as number)) }
  if (manque) return { ca, benefice: manque, notes: manque, marge: manque }
  const resultats = lignes.map(({ resultat }) => resultat as BeneficeDuChantier)
  const total = sommeDe(resultats.map(({ benefice }) => benefice))
  const marges = resultats.flatMap(({ marge }) => (marge === null ? [] : [marge]))
  const facture = estManque(ca) ? 0 : ca.total
  return {
    ca,
    benefice: { total, part: facture > 0 ? (total / facture) * 100 : null, rangs: rangs(({ resultat }) => (resultat as BeneficeDuChantier).benefice) },
    notes: {
      rangs: rangs(({ resultat }) => (resultat as BeneficeDuChantier).score),
      rentables: resultats.filter(({ badge }) => badge === 'rentable').length, aRisque: resultats.filter(({ badge }) => badge === 'a_risque').length,
    },
    marge: marges.length > 0 ? sommeDe(marges) / marges.length : null,
  }
}
