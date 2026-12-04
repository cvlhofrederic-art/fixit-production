import {
  dateIsoVersFr,
  decomposerDateIso,
  ecartJours,
  estDateIsoValide,
  messagePlausibilite,
  verifierAujourdhui,
} from '@/lib/administrateur-judiciaire/domain/dates'
import type { BrouillonMandat, Parcelle } from '@/lib/administrateur-judiciaire/domain/import-documents-mandat'
import { normaliserTexteLibre } from '@/lib/administrateur-judiciaire/domain/texte'

/**
 * Immeuble — volet juridique (cartographie Gestéam, tranche 28, onglet « Juridique » de la fiche immeuble) :
 * références cadastrales, règlement de copropriété et diagnostics. Fonctions pures, dates ISO (AAAA-MM-JJ).
 *
 * Gestéam — Réf. cadastrale (plan, préfixe, section, parcelle) ; règlement : date, étude notariale, modifications,
 * non publiées, « À jour loi SRU » ; diagnostics par huit familles, grille Date · Type de document · Validité.
 *
 * Validité : c'est la date portée par le rapport, SAISIE par le gestionnaire. VitFix ne calcule aucune durée légale
 * de validité (elles dépendent du diagnostic, de son résultat et de l'usage : vente, location, travaux).
 * Le seuil « à renouveler » est un réglage de gestion.
 */

/** Les huit familles de diagnostics de la fiche immeuble Gestéam. */
export const FAMILLES_DIAGNOSTIC = {
  amiante_pc: { libelle: 'Amiante parties communes' },
  amiante_pp: { libelle: 'Amiante parties privatives' },
  termites: { libelle: 'Termites' },
  risques_sanitaires: { libelle: 'Autres risques sanitaires' },
  plomb: { libelle: 'Plomb' },
  plomb_eau: { libelle: "Plomb dans l'eau" },
  technique: { libelle: 'Technique, professionnel' },
  juridique: { libelle: 'Juridique' },
} as const satisfies Record<string, { libelle: string }>
export type FamilleDiagnostic = keyof typeof FAMILLES_DIAGNOSTIC

export interface Diagnostic {
  famille: FamilleDiagnostic
  typeDocument: string
  /** Date du rapport. */
  date: string
  /** Date de fin de validité portée par le rapport ; null si le rapport n'en a pas. */
  validite: string | null
}

export function creerDiagnostic(saisie: Diagnostic): Diagnostic {
  if (!Object.hasOwn(FAMILLES_DIAGNOSTIC, saisie.famille)) throw new Error(`Famille de diagnostic inconnue : « ${saisie.famille} ».`)
  const typeDocument = saisie.typeDocument.trim()
  if (!typeDocument) throw new Error('Type de document du diagnostic manquant.')
  if (!estDateIsoValide(saisie.date)) throw new Error(`Date du diagnostic invalide (${saisie.date}) : AAAA-MM-JJ attendu.`)
  if (saisie.validite !== null) {
    if (!estDateIsoValide(saisie.validite)) throw new Error(`Date de validité invalide (${saisie.validite}) : AAAA-MM-JJ attendu.`)
    if (saisie.validite < saisie.date) throw new Error('Date de validité antérieure à la date du rapport.')
  }
  return { famille: saisie.famille, typeDocument, date: saisie.date, validite: saisie.validite }
}

export type StatutDiagnostic = 'expire' | 'a_renouveler' | 'valide' | 'sans_validite'

export interface EcheanceDiagnostic extends Diagnostic {
  statut: StatutDiagnostic
  /** Jours jusqu'à la validité (négatif si dépassée) ; null sans validité. */
  joursRestants: number | null
}

/**
 * Échéances des diagnostics au jour donné. Pour un même type de document d'une même famille, seul le rapport le plus
 * récent compte. Tri : par validité croissante, les rapports sans validité en dernier.
 */
export function echeancesDiagnostics(
  diagnostics: Diagnostic[],
  aujourdhui: string,
  { seuilJours = 90 }: { seuilJours?: number } = {},
): EcheanceDiagnostic[] {
  if (!estDateIsoValide(aujourdhui)) throw new Error(`Date de référence invalide (${aujourdhui}) : AAAA-MM-JJ attendu.`)
  const derniers = new Map<string, Diagnostic>()
  for (const diagnostic of diagnostics) {
    const cle = `${diagnostic.famille}|${normaliserTexteLibre(diagnostic.typeDocument)}`
    const existant = derniers.get(cle)
    if (!existant || diagnostic.date > existant.date) derniers.set(cle, diagnostic)
  }
  return [...derniers.values()]
    .map((diagnostic): EcheanceDiagnostic => {
      if (diagnostic.validite === null) return { ...diagnostic, statut: 'sans_validite', joursRestants: null }
      const joursRestants = ecartJours(aujourdhui, diagnostic.validite)
      const statut = joursRestants < 0 ? 'expire' : joursRestants <= seuilJours ? 'a_renouveler' : 'valide'
      return { ...diagnostic, statut, joursRestants }
    })
    .sort((a, b) => (a.validite ?? '9999-12-31').localeCompare(b.validite ?? '9999-12-31'))
}

export interface ReglementCopropriete {
  date: string | null
  notaire: string | null
  /** Dates des actes modificatifs. */
  modificatifs: string[]
  /** Case « À jour loi SRU » de Gestéam ; null = non renseigné. */
  aJourSru: boolean | null
}

export interface ReferencesJuridiques {
  commune: string | null
  codeCommune: string | null
  parcelles: Parcelle[]
  reglement: ReglementCopropriete
  /** Fichiers importés d'où viennent les références. */
  sources: string[]
}

/** Références juridiques de l'immeuble tirées des documents importés (fiche cadastrale, règlement). */
export function referencesDepuisBrouillon(brouillon: BrouillonMandat): ReferencesJuridiques {
  return {
    commune: brouillon.commune,
    codeCommune: brouillon.codeCommune,
    parcelles: brouillon.parcelles,
    reglement: { date: brouillon.dateReglement, notaire: brouillon.notaire, modificatifs: [], aJourSru: null },
    sources: brouillon.sources.filter((s) => s.type === 'reglement' || s.type === 'cadastre').map((s) => s.fichier),
  }
}

// ─── Données de l'immeuble lues par l'obligation du fonds de travaux ─────────────────────────────────────────────────

/**
 * Destination de l'immeuble, destination de la copropriété au sens de L. 1965 art. 14-2-1, I, al. 1 : le fonds de travaux
 * n'est obligatoire que dans l'immeuble « à destination totale ou partielle d'habitation ». Trois valeurs, pour que la
 * même saisie serve aussi au critère « destination totale autre que d'habitation » (L. 1965 art. 8-2 :
 * pieces-obligatoires-ged.ts, non branché ici).
 * Le texte vise la DESTINATION, pas l'usage de fait des lots : un immeuble destiné à l'habitation dont les lots servent
 * tous de bureaux reste « à destination d'habitation ». 🔵 Déduit : l'art. 14-2-1 ne définit pas la destination ; elle se
 * lit au règlement de copropriété (L. 1965 art. 8, I : le règlement « détermine la destination » des parties ; la
 * destination de l'immeuble est « définie aux actes, par ses caractères ou sa situation »). Les libellés et l'aide du
 * champ le disent ; textes validés par le référent métier (décision du 02/12/2026, #920 · 4, choix A).
 */
export const DESTINATIONS_IMMEUBLE = {
  habitation_totale: { libelle: 'Habitation, en totalité', habitation: true },
  habitation_partielle: { libelle: 'Habitation, en partie (immeuble mixte)', habitation: true },
  sans_habitation: { libelle: 'Aucune habitation (bureaux, commerces, autre destination)', habitation: false },
} as const satisfies Record<string, { libelle: string; habitation: boolean }>
export type DestinationImmeuble = keyof typeof DESTINATIONS_IMMEUBLE

/**
 * Données de l'immeuble lues par l'obligation du fonds de travaux (fonds-travaux.ts : saisieObligationDepuisImmeuble) —
 * décision du 30/11/2026 (validation de l'écran de trésorerie, point 6 de la PR 758) : destination, date de réception
 * et lots de bureaux se SAISISSENT. Aucune case « fonds constitué », rien n'est déduit d'un compte bancaire.
 * Décision du 02/12/2026 (réponse du référent métier, #920 · 2, choix A) : trois champs de plus, facultatifs comme les
 * autres — lots de logements, lots de commerces, année de construction. Le calcul de l'obligation ne change pas.
 *
 * Le droit — 🟢 texte officiel relu sur Légifrance le 02/12/2026 :
 * - L. 1965 art. 14-2-1, I, al. 1 (créé par la loi n° 2021-1104, art. 171 ; version unique, en vigueur depuis le
 *   01/01/2023) : immeuble à destination totale ou partielle d'habitation ; fonds constitué au terme de dix ans à compter
 *   de la réception des travaux de construction de l'immeuble ;
 * - loi n° 2021-1104 du 22 août 2021, art. 171, VI : l'entrée en vigueur dépend du nombre de « lots à usage de
 *   logements, de bureaux ou de commerces » du syndicat (d'où les trois nombres de lots).
 * Gestéam : fiche immeuble, onglet Techn., « Construction (année) » seulement ; ni destination ni date de réception vues.
 */
export interface DonneesFondsTravauxImmeuble {
  /** null : non renseignée. */
  destination: DestinationImmeuble | null
  /** Réception des travaux de construction de l'immeuble (AAAA-MM-JJ) ; null : inconnue. */
  dateReception: string | null
  /** Année de construction, lue par l'obligation seulement à défaut de réception ; null : inconnue. */
  anneeConstruction: number | null
  /** Lots à usage de logements du syndicat ; null : inconnu (0 : aucun). */
  lotsLogements: number | null
  /** Lots à usage de bureaux du syndicat ; null : inconnu (0 : aucun). */
  lotsBureaux: number | null
  /** Lots à usage de commerces du syndicat ; null : inconnu (0 : aucun). */
  lotsCommerces: number | null
}

export const DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES: DonneesFondsTravauxImmeuble = Object.freeze({
  destination: null,
  dateReception: null,
  anneeConstruction: null,
  lotsLogements: null,
  lotsBureaux: null,
  lotsCommerces: null,
})

/** Les trois nombres de lots (loi n° 2021-1104, art. 171, VI), dans l'ordre du texte, et leur nom dans les messages. */
const LOTS_COMPTES = [
  ['lotsLogements', 'logements'],
  ['lotsBureaux', 'bureaux'],
  ['lotsCommerces', 'commerces'],
] as const satisfies readonly (readonly [keyof DonneesFondsTravauxImmeuble, string])[]

/**
 * En deçà, l'année d'une réception est une faute de frappe (« 30/06/75 » saisi dans un champ de date donne l'an 75).
 * Plus bas que ANNEE_PLANCHER (1900) : un immeuble en copropriété peut dater d'avant 1900.
 * Choix gardé (décision du 02/12/2026, #920 · 5, choix A), repris pour l'année de construction (« 75 » saisi pour 1975).
 */
export const ANNEE_PLANCHER_RECEPTION = 1000

const RECEPTION = 'Date de réception des travaux de construction'
const estDestinationConnue = (valeur: unknown): valeur is DestinationImmeuble =>
  typeof valeur === 'string' && Object.hasOwn(DESTINATIONS_IMMEUBLE, valeur)
/** Entier sûr : au-delà, le total des lots perd son exactitude, puis devient infini, ce que l'obligation refuse. */
const estNombreDeLots = (valeur: unknown): valeur is number => typeof valeur === 'number' && Number.isSafeInteger(valeur) && valeur >= 0
type LotsComptes = Pick<DonneesFondsTravauxImmeuble, (typeof LOTS_COMPTES)[number][0]>
const totalLots = (lots: LotsComptes): number => LOTS_COMPTES.reduce((total, [cle]) => total + (lots[cle] ?? 0), 0)
/** Année de construction que l'obligation du fonds sait lire : entière, plausible, au plus l'année d'aujourd'hui. */
const estAnneeConstruction = (valeur: unknown, aujourdhui: string): valeur is number =>
  typeof valeur === 'number' && Number.isInteger(valeur) && valeur >= ANNEE_PLANCHER_RECEPTION && valeur <= decomposerDateIso(aujourdhui).a
/** Valeur refusée, telle que le refus la cite : une saisie qui n'est pas un nombre (NaN, infini) est dite en clair. */
const nombreRefuse = (valeur: unknown): string =>
  typeof valeur === 'number' && !Number.isFinite(valeur) ? "la saisie n'est pas un nombre" : String(valeur)

function verifierAnneeConstruction(annee: number, aujourdhui: string): void {
  if (estAnneeConstruction(annee, aujourdhui)) return
  if (!Number.isInteger(annee)) throw new Error(`Année de construction invalide (${nombreRefuse(annee)}) : année entière attendue.`)
  if (annee < ANNEE_PLANCHER_RECEPTION) throw new Error(`Année de construction (${annee}) : année improbable (faute de frappe ?).`)
  throw new Error(`Année de construction (${annee}) postérieure à l'année en cours (${decomposerDateIso(aujourdhui).a}).`)
}

/**
 * Saisie contrôlée : destination connue, réception valide et jamais postérieure à aujourd'hui, année de construction
 * entière et jamais postérieure à l'année en cours, lots de logements, de bureaux et de commerces entiers positifs ou
 * nuls, et leur total avec eux (entiers sûrs) ; chaque champ peut rester non renseigné (null). Seuls ces six champs sont
 * gardés. Aucun contrôle croisé (réception et année, destination et lots) : une réception plus ancienne que l'année de
 * construction est acceptée, et seule la réception sert (décision du 03/12/2026, point #920 · c2 A, refus et textes gardés).
 */
export function creerDonneesFondsTravauxImmeuble(saisie: DonneesFondsTravauxImmeuble, aujourdhui: string): DonneesFondsTravauxImmeuble {
  verifierAujourdhui(aujourdhui)
  const { destination, dateReception, anneeConstruction, lotsLogements, lotsBureaux, lotsCommerces } = saisie
  if (destination !== null && !estDestinationConnue(destination)) throw new Error(`Destination de l'immeuble inconnue : « ${String(destination)} ».`)
  if (dateReception !== null) {
    if (!estDateIsoValide(dateReception)) throw new Error(`${RECEPTION} invalide (${String(dateReception)}) : AAAA-MM-JJ attendu.`)
    if (decomposerDateIso(dateReception).a < ANNEE_PLANCHER_RECEPTION) throw new Error(messagePlausibilite('Réception des travaux de construction datée', dateReception, 'annee_improbable'))
    if (dateReception > aujourdhui)
      throw new Error(`${RECEPTION} (${dateIsoVersFr(dateReception)}) postérieure à aujourd'hui (${dateIsoVersFr(aujourdhui)}).`)
  }
  if (anneeConstruction !== null) verifierAnneeConstruction(anneeConstruction, aujourdhui)
  for (const [cle, nom] of LOTS_COMPTES) {
    const lots = saisie[cle]
    if (lots !== null && !estNombreDeLots(lots))
      throw new Error(`Nombre de lots de ${nom} invalide (${nombreRefuse(lots)}) : entier positif ou nul attendu.`)
  }
  // Même texte que le contrôle du total par l'obligation (fonds-travaux.ts : verifierSaisieObligation).
  const total = totalLots(saisie)
  if (!estNombreDeLots(total)) throw new Error(`Nombre de lots invalide (${total}) : entier positif ou nul attendu.`)
  return { destination, dateReception, anneeConstruction, lotsLogements, lotsBureaux, lotsCommerces }
}

/**
 * Lecture d'une valeur enregistrée : un champ absent ou illisible (destination inconnue, date invalide, nombre qui n'en
 * est pas un ou qui est énorme, année de construction que l'obligation refuserait au jour `aujourdhui`) est lu comme non
 * renseigné ; de même les trois nombres de lots quand seul leur total est énorme. L'obligation reste alors « à établir »
 * ou « à confirmer », et l'écran redemande la donnée. Une valeur enregistrée avant les trois champs de la décision du
 * 02/12/2026 se relit donc sans conversion.
 */
export function lireDonneesFondsTravauxImmeuble(valeur: unknown, aujourdhui: string): DonneesFondsTravauxImmeuble {
  if (typeof valeur !== 'object' || valeur === null) return { ...DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES }
  const { destination, dateReception, anneeConstruction, lotsLogements, lotsBureaux, lotsCommerces } = valeur as Record<string, unknown>
  const lots: LotsComptes = {
    lotsLogements: estNombreDeLots(lotsLogements) ? lotsLogements : null,
    lotsBureaux: estNombreDeLots(lotsBureaux) ? lotsBureaux : null,
    lotsCommerces: estNombreDeLots(lotsCommerces) ? lotsCommerces : null,
  }
  return {
    destination: estDestinationConnue(destination) ? destination : null,
    dateReception: estDateIsoValide(dateReception) ? dateReception : null,
    anneeConstruction: estAnneeConstruction(anneeConstruction, aujourdhui) ? anneeConstruction : null,
    ...(estNombreDeLots(totalLots(lots)) ? lots : { lotsLogements: null, lotsBureaux: null, lotsCommerces: null }),
  }
}

const resumeLots = (lots: number | null, nom: string): string => {
  if (lots === null) return `lots de ${nom} non renseignés`
  if (lots === 0) return `aucun lot de ${nom}`
  return `${lots} lot${lots > 1 ? 's' : ''} de ${nom}`
}

/** Ce qui est saisi, en une ligne (destination · réception · construction · trois nombres de lots), pour l'écran. */
export function resumeDonneesFondsTravauxImmeuble(donnees: DonneesFondsTravauxImmeuble): string {
  return [
    donnees.destination === null ? 'Destination non renseignée' : DESTINATIONS_IMMEUBLE[donnees.destination].libelle,
    donnees.dateReception === null ? 'réception non renseignée' : `réception le ${dateIsoVersFr(donnees.dateReception)}`,
    donnees.anneeConstruction === null ? 'année de construction non renseignée' : `construction en ${donnees.anneeConstruction}`,
    ...LOTS_COMPTES.map(([cle, nom]) => resumeLots(donnees[cle], nom)),
  ].join(' · ')
}
