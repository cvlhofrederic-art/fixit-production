/**
 * Comptabilité d'une société BTP (design final) : ventes d'après ses factures, dépenses saisies ici et sur ses chantiers.
 * Logique pure : ni React, ni lecture, ni texte affiché. Chaque facture compte une seule fois, avec la règle de
 * lib/btp/painel.ts ; chaque montant est arrondi au centime, pour qu'un total soit celui de ses lignes.
 */

import { dansLaPeriode, type PeriodeCompta } from '@/lib/btp/depenses-par-obra'
import type { Facture } from '@/lib/btp/factures'
import { genreFacture, type GenreFacture } from '@/lib/btp/genre-facture'
import { clientDe, jourDe, somme, statutLisible, type Facturation } from '@/lib/btp/painel'
import { montantDepense, type DepenseObra } from '@/lib/btp/rentabilite-obra'
import { taxeDeLaFacture, type TaxeDeFacture } from '@/lib/btp/taxe-facture'
import type { Country } from '@/lib/config/companyTypes'
import { coordonneesDeLaNote } from '@/lib/coordonnees-client'
import {
  acomptesSurFacture, acomptesSurFactureEtLeursAvoirs, estAnnule, estDocumentEmis, estFacturePayee, facturesDuChiffreAffaires, numeroDe, parentDe,
} from '@/lib/documents/liste-effective'
import { auCentime } from '@/lib/money'
import { montantHorsTaxe } from '@/lib/prix-client'
import { docRevenueHT } from '@/lib/stats-doc-total'
import type { Artisan, Booking, Service } from '@/lib/types'

/** Montants d'un mouvement, taxe comprise et hors taxe. */
export interface Montants {
  ht: number
  tva: number
  ttc: number
}

export function totalDes(lignes: readonly Montants[]): Montants {
  const total = (champ: keyof Montants) => somme(lignes.map((ligne) => ligne[champ]))
  return { ht: total('ht'), tva: total('tva'), ttc: total('ttc') }
}

/** Lignes de la période, la plus récente d'abord. Sans jour lisible, une ligne n'est d'aucune période. */
export const deLaPeriode = <L extends { jour: string | null }>(lignes: readonly L[], periode: PeriodeCompta): L[] =>
  lignes.filter(({ jour }) => dansLaPeriode(jour, periode)).sort((a, b) => (b.jour ?? '').localeCompare(a.jour ?? ''))

/** Une valeur pour chaque mois d'une année. */
export const parMois = <L extends { jour: string | null }>(lignes: readonly L[], annee: number, montantDe: (ligne: L) => number): number[] =>
  Array.from({ length: 12 }, (_, mois) => somme(lignes.filter(({ jour }) => dansLaPeriode(jour, { annee, mois })).map(montantDe)))

/** Totaux par nom, le plus gros d'abord. */
export function repartir<L>(lignes: readonly L[], nomDe: (ligne: L) => string, montantDe: (ligne: L) => number): { nom: string; montant: number }[] {
  const montants = new Map<string, number[]>()
  for (const ligne of lignes) {
    const nom = nomDe(ligne)
    const liste = montants.get(nom)
    if (liste) liste.push(montantDe(ligne))
    else montants.set(nom, [montantDe(ligne)])
  }
  return [...montants].map(([nom, liste]) => ({ nom, montant: somme(liste) })).sort((a, b) => b.montant - a.montant)
}

// ── Ventes ───────────────────────────────────────────────────────────────────

export interface Vente extends Pick<TaxeDeFacture, 'taux' | 'autoliquidee'> {
  doc: Facture
  jour: string | null
  genre: GenreFacture
  client: string
  ht: number
  /** null, comme `ttc` : la facture n'a que son total hors taxe, sa TVA est inconnue. */
  tva: number | null
  ttc: number | null
  /** `soldee` : un avoir a annulé ce qui restait dû, rien n'a été payé. `deduite` : un avoir, qui n'attend aucun paiement. */
  etat: 'encaissee' | 'aEncaisser' | 'soldee' | 'deduite'
  /** Facture qui porte déjà ce montant : la ligne ne compte pas dans les totaux. */
  compriseDans?: string
}

/** Facture dont chaque acompte, ou l'avoir de cet acompte, n'est qu'un paiement partiel. */
function facturesPorteuses(emis: readonly Facture[]): Map<Facture, string> {
  const porteuses = new Map<Facture, string>()
  const parAcompte = new Map<string, string>()
  for (const [facture, acomptes] of acomptesSurFacture(emis)) {
    for (const acompte of acomptes) {
      porteuses.set(acompte, facture)
      if (numeroDe(acompte) !== '') parAcompte.set(numeroDe(acompte), facture)
    }
  }
  for (const doc of acomptesSurFactureEtLeursAvoirs(emis)) {
    const facture = porteuses.get(doc) ?? parAcompte.get(parentDe(doc))
    if (facture) porteuses.set(doc, facture)
  }
  return porteuses
}

function venteDe(doc: Facture, pays: Country, etat: Vente['etat'], compriseDans?: string): Vente {
  const { montant, taux, autoliquidee } = taxeDeLaFacture(doc, pays)
  const ht = auCentime(docRevenueHT(doc))
  const tva = montant === null ? null : auCentime(montant)
  const genre = genreFacture(doc)
  return {
    doc, jour: jourDe(doc.docDate), genre, client: texte(clientDe(doc)), ht, tva, ttc: tva === null ? null : auCentime(ht + tva), taux, autoliquidee,
    etat: genre === 'avoir' ? 'deduite' : etat, compriseDans,
  }
}

/**
 * Journal des ventes : factures émises, avoirs compris, ni annulées ni remboursées. Un acompte pris sur une facture y figure,
 * marqué : la facture porte déjà son montant. `ouvertes` et `paiements` : ceux des mêmes documents (lib/btp/painel.ts).
 */
export function ventesDe(documents: readonly Facture[], { ouvertes, paiements }: Pick<Facturation, 'ouvertes' | 'paiements'>, pays: Country): Vente[] {
  const originaux = new Map(documents.filter(estDocumentEmis).map((doc) => [statutLisible(doc) as Facture, doc]))
  const emis = [...originaux.keys()]
  const comptees = facturesDuChiffreAffaires(emis)
  const numeros = new Set(comptees.map(numeroDe))
  const attendues = new Set(ouvertes.map(({ facture }) => facture))
  const reglees = new Set(paiements.flatMap(({ document }) => [numeroDe(document), parentDe(document)]).filter(Boolean))
  const creditees = new Set(emis.filter((doc) => genreFacture(doc) === 'avoir' && !estAnnule(doc)).map(parentDe).filter(Boolean))
  const etatDe = (doc: Facture): Vente['etat'] => {
    if (attendues.has(doc)) return 'aEncaisser'
    if (estFacturePayee(doc.status) || reglees.has(numeroDe(doc))) return 'encaissee'
    return creditees.has(numeroDe(doc)) ? 'soldee' : 'aEncaisser'
  }
  const partielles = [...facturesPorteuses(emis)].filter(([doc, facture]) => !estAnnule(doc) && numeros.has(facture))
  return [
    ...comptees.map((doc) => venteDe(doc, pays, etatDe(doc))),
    ...partielles.map(([doc, facture]) => venteDe(doc, pays, estFacturePayee(doc.status) ? 'encaissee' : 'aEncaisser', facture)),
  ].map((vente) => ({ ...vente, doc: originaux.get(vente.doc) ?? vente.doc }))
}

export const compte = ({ compriseDans }: Pick<Vente, 'compriseDans'>): boolean => compriseDans === undefined

/** Totaux des ventes qui comptent. Une TVA inconnue ne s'additionne pas : ni TVA ni TTC, et combien de factures (`sansTva`) en sont la cause. */
export function totalDesVentes(ventes: readonly Vente[]) {
  const comptees = ventes.filter(compte)
  const sansTva = comptees.filter(({ tva }) => tva === null).length
  const { ht, tva, ttc } = totalDes(comptees.map((vente) => ({ ht: vente.ht, tva: vente.tva ?? 0, ttc: vente.ttc ?? 0 })))
  return sansTva === 0 ? { ht, tva, ttc, sansTva } : { ht, tva: null, ttc: null, sansTva }
}

/** TVA collectée de chaque taux, le plus haut d'abord. */
export function tvaParTaux(ventes: readonly Vente[]): { taux: number; montant: number }[] {
  const parts = ventes.flatMap(({ taux }) => taux)
  return [...new Set(parts.map(({ taux }) => taux))].sort((a, b) => b - a)
    .map((taux) => ({ taux, montant: somme(parts.filter((part) => part.taux === taux).map(({ montant }) => montant)) }))
}

// ── Prestations terminées de l'Agenda ────────────────────────────────────────

export interface Intervention extends Montants {
  id: string
  jour: string | null
  /** Vides : l'écran dit « Intervention », « Client ». */
  prestation: string
  client: string
}

const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')

/** Une demande enregistre le prix que lit le client : la part hors taxe suit lib/prix-client.ts. */
export function interventionsTerminees(bookings: ReadonlyArray<Booking | null>, services: readonly Service[], fiche: Artisan): Intervention[] {
  return bookings.filter((rdv) => rdv !== null).filter(({ status }) => status === 'completed').map((rdv) => {
    const montant = Number(rdv.price_ttc)
    const ttc = Number.isFinite(montant) ? auCentime(montant) : 0
    const ht = auCentime(montantHorsTaxe({ ...rdv, price_ttc: ttc }, fiche))
    return {
      id: rdv.id, jour: jourDe(rdv.booking_date), ht, tva: auCentime(ttc - ht), ttc,
      prestation: texte(rdv.services?.name) || texte(services.find(({ id }) => id === rdv.service_id)?.name),
      client: texte(coordonneesDeLaNote(typeof rdv.notes === 'string' ? rdv.notes : '').nom),
    }
  })
}

// ── Dépenses ─────────────────────────────────────────────────────────────────

/** Dépense enregistrée par ce navigateur, telle qu'elle y est écrite. */
export type DepenseEnregistree = Readonly<Record<string, unknown>>

export interface DepenseComptable {
  cle: string
  jour: string | null
  description: string
  notes: string
  /** Une des douze catégories de l'écran. */
  categorie: string
  ht: number
  /** null : dépense d'un chantier, enregistrée hors taxe récupérable, sans sa TVA. */
  tva: number | null
  ttc: number | null
  /** Saisie dans cet écran : la seule qu'il sait supprimer. */
  saisie?: DepenseEnregistree
  /** Chantier dont vient la dépense : elle se corrige dans sa fiche. */
  chantier?: string
}

const CATEGORIES_CONNUES: ReadonlySet<string> = new Set([
  'materiel', 'mainoeuvre', 'transport', 'outillage', 'assurance', 'formation', 'logiciel', 'telephone', 'comptable', 'publicite', 'bureau', 'autre',
])
/** Catégories d'une dépense de chantier ou d'une note de frais, dans celles de cet écran. */
const CATEGORIES_DES_CHANTIERS: ReadonlyMap<string, string> = new Map([
  ['materiaux', 'materiel'], ['carburant', 'transport'], ['peage', 'transport'], ['location', 'outillage'], ['sous_traitance', 'mainoeuvre'],
])

function categorieDe(valeur: unknown): string {
  const cle = texte(valeur)
  return CATEGORIES_DES_CHANTIERS.get(cle) ?? (CATEGORIES_CONNUES.has(cle) ? cle : 'autre')
}

const montantSaisi = (valeur: unknown): number => {
  const montant = Number.parseFloat(String(valeur ?? 0))
  return Number.isFinite(montant) ? auCentime(montant) : 0
}

const estUneLigne = (ligne: unknown): ligne is DepenseEnregistree => typeof ligne === 'object' && ligne !== null

/** Dépenses saisies dans cet écran, TVA comprise au taux normal du pays (`taux`, 0,2 en France). */
export function depensesSaisies(lignes: readonly unknown[], taux: number): DepenseComptable[] {
  return lignes.filter(estUneLigne).map((ligne, rang) => {
    const ttc = montantSaisi(ligne.amount)
    const ht = auCentime(ttc / (1 + taux))
    return {
      cle: `s${rang}-${String(ligne.id)}`, jour: jourDe(ligne.date), description: texte(ligne.label), notes: texte(ligne.notes),
      categorie: categorieDe(ligne.category), ht, tva: auCentime(ttc - ht), ttc, saisie: ligne,
    }
  })
}

/**
 * Dépenses rattachées à un chantier, notes de frais comprises. Une ligne sans chantier est la copie d'une dépense saisie
 * dans cet écran, ou celle d'un chantier supprimé : elle compterait deux fois.
 */
export function depensesDesChantiers(depenses: readonly DepenseObra[]): DepenseComptable[] {
  return depenses.filter(estUneLigne).flatMap((ligne, rang) => {
    const depense = ligne as DepenseObra
    const chantier = depense.chantier_id || depense.chantierId
    if (!chantier) return []
    return [{
      cle: `c${rang}-${depense.id ?? ''}`, jour: jourDe(depense.date), description: texte(depense.label), notes: texte(depense.notes),
      categorie: categorieDe(depense.category), ht: auCentime(montantDepense(depense)), tva: null, ttc: null, chantier,
    }]
  })
}

const memeMontant = (a: number, b: number): boolean => Math.abs(a - b) < 0.0101

/** Dépenses saisies ici qu'un chantier a peut-être déjà : même jour, même montant avec ou sans TVA. */
export function doublonsPossibles(depenses: readonly DepenseComptable[]): DepenseComptable[] {
  const desChantiers = depenses.filter(({ chantier }) => chantier !== undefined)
  return depenses.filter((saisie) => saisie.ttc !== null && saisie.jour !== null && saisie.ttc !== 0
    && desChantiers.some(({ jour, ht }) => jour === saisie.jour && (memeMontant(ht, saisie.ht) || memeMontant(ht, saisie.ttc ?? 0))))
}

/** TVA déductible connue : celle des dépenses saisies ici. */
export const tvaDeductible = (depenses: readonly DepenseComptable[]): number => somme(depenses.map(({ tva }) => tva ?? 0))
export const depensesHT = (depenses: readonly DepenseComptable[]): number => somme(depenses.map(({ ht }) => ht))
