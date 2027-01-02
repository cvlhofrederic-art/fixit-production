/**
 * Calculs du Tableau de bord final d'une société BTP (design final, 23/12/2026) : facturation et encaissements, factures
 * à encaisser, valeur des chantiers, semaine en cours. La facturation sert aussi à Recettes et à Statistiques. Logique
 * pure : ni React, ni lecture, ni texte affiché.
 *
 * Montants hors taxes, tirés des vraies factures (décision de Frédéric du 23/12/2026), avec les règles déjà en place :
 * lib/documents/encaissements.ts (facture, acomptes et avoirs comptés une seule fois) et lib/rentabilite/ca-chantier.ts
 * (rattachement d'un document à son chantier). Les dates sont des jours AAAA-MM-JJ, lus en heure locale.
 */

import { cleDate, dateDeCle, dateValide } from '@/lib/agenda/dates'
import { nombreOuNul } from '@/lib/btp/accueil'
import { genreFacture } from '@/lib/btp/genre-facture'
import { chiffresDesFactures, type ChiffresDesFactures } from '@/lib/documents/encaissements'
import {
  acomptesSurFacture, estAnnule, estDocumentEmis, estDuType, estFacturePayee, numeroDe, parentDe, sousTypeDe,
} from '@/lib/documents/liste-effective'
import { datePaiementDe, estPayee, STATUTS_REMBOURSES } from '@/lib/documents/paiement-facture'
import { round2 } from '@/lib/money'
import { computeEcheanceDate } from '@/lib/pdf/payment-due'
import { caParChantier, rattachementAuxChantiers, type DocumentDeChantier } from '@/lib/rentabilite/ca-chantier'
import { docRevenueHT } from '@/lib/stats-doc-total'

/** Facture ou acompte tel que la page le charge : champs lus ici, en plus de ceux des règles partagées. */
export interface FacturePainel extends DocumentDeChantier {
  id?: string
  client_name?: string
  client?: string
  docTitle?: string
  /** Devis dont vient la facture. */
  sourceDevisNumber?: string
  sourceDevisId?: string
  /** Jour du document (AAAA-MM-JJ). */
  docDate?: string
  /** Délai (« 30 jours fin de mois ») ou jour de paiement, comme sur le PDF. */
  paymentDelay?: string
  paymentDue?: string
}

/** Chantier, tel que useBTPData le rend. */
export interface ObraDuPainel {
  id: string
  titre?: string | null
  client?: string
  statut?: string | null
  budget?: unknown
  dateDebut?: string | null
  dateFin?: string | null
}

/** Un montant et son jour ; null quand le document n'en porte pas : il compte dans les totaux, dans aucun mois. */
export interface Mouvement {
  jour: string | null
  montantHT: number
}

/** Argent reçu, ou rendu (montant négatif), et le document qui le porte : facture, acompte ou avoir. */
export interface Paiement extends Mouvement {
  document: FacturePainel
  /** Jour de la facture réglée ; un acompte émis sur une facture règle celle-ci. */
  factureLe: string | null
}

export interface FactureOuverte {
  facture: FacturePainel
  client: string
  /** Reste à encaisser, acomptes payés et avoirs déduits. */
  reste: number
  /** Première échéance de ce qui n'est pas payé : la facture, ou un de ses acomptes ; null sans date lisible. */
  echeance: Date | null
}

export interface Facturation {
  /** Facturé, avoirs déduits. */
  facture: number
  encaisse: number
  reste: number
  /** Part encaissée de ce qui est facturé, en %, à une décimale ; null quand rien n'est facturé. */
  taux: number | null
  /** Factures à encaisser, la plus grosse d'abord. */
  ouvertes: FactureOuverte[]
  factures: Mouvement[]
  paiements: Paiement[]
}

/** Total de montants, au centime près. */
export const somme = (montants: readonly number[]): number => montants.reduce((s, m) => s + Math.round(m * 100), 0) / 100

/** Jour lisible d'un champ ; un horodatage est ramené à son jour. */
export function jourDe(valeur: unknown): string | null {
  const jour = typeof valeur === 'string' ? valeur.slice(0, 10) : ''
  return dateValide(jour) ? jour : null
}

/** Nom du client d'un document, vide s'il n'en porte pas. */
export const clientDe = (doc: FacturePainel): string => doc.clientName || doc.client_name || doc.client || ''

/** Écrit devant le titre par la création d'un acompte ou d'une facture de solde : « Acompte n° 1 sur 2 (30 %) — ». */
const DEVANT_LE_TITRE = /^(?:Acompte|Adiantamento|Facture de solde|Fatura de saldo)[^—]*—\s*/
/** Les travaux que nomme le titre d'un document, vide s'il n'en a pas. */
export const travauxDe = ({ docTitle }: FacturePainel): string => (docTitle ?? '').replace(DEVANT_LE_TITRE, '').trim()

/** Échéance d'un document : la règle du PDF (délai de paiement, 30 jours par défaut), en jours locaux. */
function echeanceDe(doc: FacturePainel): Date | null {
  const delai = doc.paymentDelay || doc.paymentDue || '30 jours'
  if (dateValide(delai)) return dateDeCle(delai)
  const jour = jourDe(doc.docDate)
  return jour === null ? null : computeEcheanceDate(dateDeCle(jour), delai)
}

/** Statuts anciens ramenés à ceux des règles partagées. Une facture remboursée ne compte plus, comme une annulée. */
export function statutLisible(doc: FacturePainel): FacturePainel {
  if (STATUTS_REMBOURSES.has(doc.status ?? '')) return { ...doc, status: 'annule' }
  // « paye » : écrit par d'anciennes versions, que la synchronisation lit déjà « paid ».
  return (estPayee(doc) || doc.status === 'paye') && !estFacturePayee(doc.status) ? { ...doc, status: 'paid' } : doc
}

const estAvoir = (doc: FacturePainel): boolean => sousTypeDe(doc) === 'avoir'
const totalDe = (docs: readonly FacturePainel[]): number => somme(docs.map(doc => docRevenueHT(doc)))
const jourDuPaiement = (doc: FacturePainel): string | null => datePaiementDe(doc) ?? jourDe(doc.docDate)

/** Acompte qui attend encore un paiement : ni annulé, ni payé, ni soldé par un avoir. */
function estAttendu(acompte: FacturePainel, emis: readonly FacturePainel[]): boolean {
  if (estAnnule(acompte) || estFacturePayee(acompte.status)) return false
  const numero = numeroDe(acompte)
  return totalDe([acompte, ...emis.filter(doc => numero !== '' && estAvoir(doc) && parentDe(doc) === numero)]) > 0
}

/** Factures à encaisser, avoirs et acomptes payés déduits, la plus grosse d'abord. */
function facturesOuvertes(emis: readonly FacturePainel[], { enAttente, encaissements }: ChiffresDesFactures<FacturePainel>): FactureOuverte[] {
  // Avoirs comptés à part, par document corrigé ; ceux d'une facture réglée en partie par acomptes sont déjà dans son reste.
  const credits = new Map<string, number>()
  for (const { document, montantHT } of [...enAttente, ...encaissements]) {
    if (estAvoir(document)) credits.set(parentDe(document), (credits.get(parentDe(document)) ?? 0) + montantHT)
  }
  const acomptes = acomptesSurFacture(emis)
  const ouvertes: FactureOuverte[] = []
  for (const { document, montantHT } of enAttente) {
    if (estAvoir(document)) continue
    const numero = numeroDe(document)
    let reste = montantHT
    if (numero !== '') {
      reste = round2(montantHT + (credits.get(numero) ?? 0))
      credits.delete(numero)
    }
    if (reste <= 0) continue
    const attendus = [document, ...(acomptes.get(numero) ?? []).filter(acompte => estAttendu(acompte, emis))]
    const echeances = attendus.map(echeanceDe).filter(d => d !== null)
    ouvertes.push({
      facture: document,
      client: clientDe(document),
      reste,
      echeance: echeances.length === 0 ? null : new Date(Math.min(...echeances.map(d => d.getTime()))),
    })
  }
  return ouvertes.sort((a, b) => b.reste - a.reste)
}

/** Argent reçu que des avoirs obligent à rendre : un encaissement en moins au jour de chaque avoir, jamais avant le paiement (`recuLe`). */
function argentARendre(avoirs: readonly FacturePainel[], montant: number, recuLe = ''): Paiement[] {
  const retraits: Paiement[] = []
  let restant = round2(montant)
  for (const avoir of avoirs) {
    const part = Math.min(restant, -round2(docRevenueHT(avoir)))
    if (part <= 0) continue
    const jour = jourDuPaiement(avoir) ?? ''
    retraits.push({ jour: (jour > recuLe ? jour : recuLe) || null, montantHT: -part, document: avoir, factureLe: jourDe(avoir.docDate) })
    restant = round2(restant - part)
  }
  return retraits
}

/** Encaissements, moins l'argent que les avoirs d'une même facture obligent à rendre : son reste ne pouvait pas tout absorber. */
function paiementsNets(emis: readonly FacturePainel[], chiffres: ChiffresDesFactures<FacturePainel>, ouvertes: readonly FactureOuverte[]): Paiement[] {
  // Une facture à 0 € marquée payée n'apporte rien : ce n'est pas un encaissement.
  const recus = chiffres.encaissements.filter(e => !estAvoir(e.document) && e.montantHT !== 0)
  // Un acompte émis sur une facture compte avec elle, comme un avoir.
  const surFacture = new Set([...acomptesSurFacture(emis).values()].flat())
  const dossierDe = (doc: FacturePainel): string => (estAvoir(doc) || surFacture.has(doc) ? parentDe(doc) : numeroDe(doc))
  const factureDe = (doc: FacturePainel): FacturePainel => (surFacture.has(doc) && chiffres.factures.find(f => numeroDe(f) === parentDe(doc))) || doc
  const paiements = recus.map(({ document, montantHT }): Paiement =>
    ({ jour: jourDuPaiement(document), montantHT, document, factureLe: jourDe(factureDe(document).docDate) }))
  const corrigees = new Set(chiffres.factures.filter(estAvoir).map(parentDe))
  for (const numero of new Set(chiffres.factures.filter(doc => !estAvoir(doc)).map(numeroDe))) {
    if (numero === '' || !corrigees.has(numero)) continue
    const duDossier = chiffres.factures.filter(doc => dossierDe(doc) === numero)
    const encaissements = recus.filter(e => dossierDe(e.document) === numero)
    const reste = somme(ouvertes.filter(o => numeroDe(o.facture) === numero).map(o => o.reste))
    const trop = somme([...encaissements.map(e => e.montantHT), reste, -totalDe(duDossier)])
    const [dernierJour] = encaissements.map(e => jourDuPaiement(e.document) ?? '').sort((a, b) => b.localeCompare(a))
    paiements.push(...argentARendre(duDossier.filter(estAvoir), trop, dernierJour))
  }
  return paiements
}

/**
 * Facturé, encaissé et reste à encaisser. Une facture émise, ni annulée ni remboursée, est payée ou à encaisser :
 * « encaissé » + « reste » = « facturé », toujours, et `paiements` a pour total « encaissé ». Un avoir réduit le reste de
 * sa facture ; au-delà de ce reste, l'argent a déjà été reçu : il est à rendre, donc retiré de ce qui est encaissé.
 */
export function facturationDuPainel(documents: ReadonlyArray<FacturePainel | null | undefined>): Facturation {
  const emis = documents.filter((d): d is FacturePainel => estDocumentEmis(d)).map(statutLisible)
  const chiffres = chiffresDesFactures(emis, statut => !estFacturePayee(statut))
  const factures = chiffres.factures.map(f => ({ jour: jourDe(f.docDate), montantHT: docRevenueHT(f) }))
  const facture = totalDe(chiffres.factures)
  const ouvertes = facturesOuvertes(emis, chiffres)
  const paiements = paiementsNets(emis, chiffres, ouvertes)

  // Avoir sans facture retrouvée dans la liste : il réduit le reste de l'ensemble, faute de savoir laquelle.
  const numeros = new Set(chiffres.factures.filter(doc => !estAvoir(doc)).map(numeroDe))
  const sansFacture = chiffres.factures.filter(doc => estAvoir(doc) && (parentDe(doc) === '' || !numeros.has(parentDe(doc))))
  const attendu = somme([...ouvertes.map(o => o.reste), totalDe(sansFacture)])
  if (attendu < 0) paiements.push(...argentARendre(sansFacture, -attendu))
  const reste = Math.max(0, attendu)
  const encaisse = Math.max(0, round2(facture - reste))
  const taux = facture > 0 ? Math.round((encaisse / facture) * 1000) / 10 : null
  // 100 % quand tout est encaissé, pas avant.
  return { facture, encaisse, reste, ouvertes, factures, paiements, taux: taux === null || reste === 0 ? taux : Math.min(99.9, taux) }
}

// ── Mois ────────────────────────────────────────────────────────────────────

/** Les douze derniers mois (premier jour de chacun), celui en cours compris. */
export const douzeDerniersMois = (maintenant: Date): Date[] =>
  Array.from({ length: 12 }, (_, i) => new Date(maintenant.getFullYear(), maintenant.getMonth() - 11 + i, 1))

/** Premier jour du mois suivant : ce qui le précède est arrivé avant la fin du mois. */
export const moisSuivant = (mois: Date): Date => new Date(mois.getFullYear(), mois.getMonth() + 1, 1)

/** Total des mouvements de chaque mois. */
export function totauxParMois(mouvements: readonly Mouvement[], mois: readonly Date[]): number[] {
  return mois.map(m => {
    const prefixe = cleDate(m).slice(0, 7)
    return somme(mouvements.filter(x => x.jour?.startsWith(prefixe)).map(x => x.montantHT))
  })
}

export interface SeriesDesFactures {
  mois: Date[]
  facture: number[]
  encaisse: number[]
}

/** Facturé et encaissé par mois, depuis le premier mois facturé ou encaissé des douze derniers, et sur six mois au moins. */
export function seriesDesFactures(facturation: Pick<Facturation, 'factures' | 'paiements'>, maintenant: Date): SeriesDesFactures {
  const mois = douzeDerniersMois(maintenant)
  const facture = totauxParMois(facturation.factures, mois)
  const encaisse = totauxParMois(facturation.paiements, mois)
  const premier = Math.min(6, Math.max(0, facture.findIndex((v, i) => v !== 0 || encaisse[i] !== 0)))
  return { mois: mois.slice(premier), facture: facture.slice(premier), encaisse: encaisse.slice(premier) }
}

export interface SeriesDuPainel extends SeriesDesFactures {
  /** Chantiers actifs de chaque mois ; le dernier est le compte d'aujourd'hui. */
  actifs: number[]
  /** Valeur des chantiers commencés à la fin de chaque mois ; le dernier est le total d'aujourd'hui. */
  valeur: number[]
}

/** Séries mensuelles des graphiques du tableau de bord. `valeurs` : ce que vaut chaque chantier (valeurDesObras). */
export function seriesDuPainel(
  facturation: Pick<Facturation, 'factures' | 'paiements'>,
  obras: readonly ObraDuPainel[],
  valeurs: ReadonlyMap<string, number>,
  maintenant: Date,
): SeriesDuPainel {
  const series = seriesDesFactures(facturation, maintenant)
  const { mois } = series
  const comptees = obras.filter(o => o.statut !== 'Annulé')
  const commencee = (o: ObraDuPainel, m: Date) => Boolean(o.dateDebut) && String(o.dateDebut) < cleDate(moisSuivant(m))
  // Un chantier en cours l'est depuis son début, même au-delà de sa date de fin ; un chantier en attente n'a pas commencé.
  const active = (o: ObraDuPainel, m: Date) => commencee(o, m)
    && (o.statut === 'En cours' || (o.statut !== 'En attente' && String(o.dateFin || '') >= cleDate(m)))
  const enCeMoment = (i: number) => i === mois.length - 1
  return {
    ...series,
    actifs: mois.map((m, i) => comptees.filter(o => (enCeMoment(i) ? o.statut === 'En cours' : active(o, m))).length),
    valeur: mois.map((m, i) => somme(comptees.filter(o => enCeMoment(i) || commencee(o, m)).map(o => valeurs.get(o.id) ?? 0))),
  }
}

// ── Chantiers ───────────────────────────────────────────────────────────────

/** Ce que vaut chaque chantier : ce qui y est facturé dès qu'il l'est, sinon la valeur de sa fiche. */
export function valeurDesObras(obras: readonly ObraDuPainel[], documents: ReadonlyArray<FacturePainel | null | undefined>): Map<string, number> {
  const { parChantier } = caParChantier(documents.filter(d => d !== null && d !== undefined).map(statutLisible), obras)
  return new Map(obras.map(o => {
    // Arrondi : des factures toutes annulées par des avoirs laissent un reste infime au lieu de zéro.
    const facture = round2(parChantier.get(o.id) ?? 0)
    return [o.id, facture > 0 ? facture : nombreOuNul(o.budget) ?? 0]
  }))
}

/**
 * Acomptes facturés aux clients, payés ou non : factures d'acompte sur un devis ou sur une facture, avoirs déduits. Un
 * acompte rattaché à un chantier annulé ne compte pas.
 */
export function acomptesFactures(documents: ReadonlyArray<FacturePainel | null | undefined>, obras: readonly ObraDuPainel[]): number {
  const factures = documents
    .filter((d): d is FacturePainel => estDocumentEmis(d) && estDuType(d, 'facture'))
    .map(statutLisible)
    .filter(d => !estAnnule(d))
  const annulees = new Set(obras.filter(o => o.statut === 'Annulé').map(o => o.id))
  const rattacher = rattachementAuxChantiers(obras)
  const acomptes = factures.filter(d => {
    const { chantierId } = rattacher(d)
    return genreFacture(d) === 'acompte' && !(chantierId !== null && annulees.has(chantierId))
  })
  const numeros = new Set(acomptes.map(numeroDe).filter(numero => numero !== ''))
  const avoirs = factures.filter(d => genreFacture(d) === 'avoir' && numeros.has(parentDe(d)))
  return Math.max(0, somme([...acomptes, ...avoirs].map(d => docRevenueHT(d))))
}

// ── Semaine ─────────────────────────────────────────────────────────────────

export interface EvenementSemaine {
  jour: string
  genre: 'debut' | 'fin' | 'rendez-vous'
  titre: string
}

const ORDRE_DES_GENRES = { debut: 0, fin: 1, 'rendez-vous': 2 } as const

/** Semaine en cours, du lundi au dimanche : débuts et fins de chantiers (sauf annulés), puis rendez-vous, par jour. */
export function semaineEnCours(
  obras: readonly ObraDuPainel[],
  rendezVous: ReadonlyArray<{ jour: string; titre: string }>,
  maintenant: Date,
): EvenementSemaine[] {
  const jourDuMois = maintenant.getDate() - ((maintenant.getDay() + 6) % 7)
  const lundi = cleDate(new Date(maintenant.getFullYear(), maintenant.getMonth(), jourDuMois))
  const dimanche = cleDate(new Date(maintenant.getFullYear(), maintenant.getMonth(), jourDuMois + 6))
  const evenements: EvenementSemaine[] = []
  for (const o of obras) {
    if (o.statut === 'Annulé') continue
    if (o.dateDebut) evenements.push({ jour: o.dateDebut, genre: 'debut', titre: o.titre || '' })
    if (o.dateFin) evenements.push({ jour: o.dateFin, genre: 'fin', titre: o.titre || '' })
  }
  for (const { jour, titre } of rendezVous) evenements.push({ jour, genre: 'rendez-vous', titre })
  return evenements
    .filter(e => e.jour >= lundi && e.jour <= dimanche)
    .sort((a, b) => a.jour.localeCompare(b.jour) || ORDRE_DES_GENRES[a.genre] - ORDRE_DES_GENRES[b.genre])
}
