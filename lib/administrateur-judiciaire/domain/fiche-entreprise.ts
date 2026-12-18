import { ajouterJours, ajouterMois, estDateIsoValide } from '@/lib/administrateur-judiciaire/domain/dates'
import { VALIDITE_VIGILANCE_MOIS } from '@/lib/administrateur-judiciaire/domain/vigilance-entreprises'
import type { ServiceCabinet } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Fiche d'une entreprise (prestataire), sur le modèle de la fiche Entreprise de Gestéam :
 * - tranche 37 § Entreprises : N°, Type, Nom, Préfixe (forme juridique), Adresse, Référence, contacts (contact, service,
 *   agence · civilité · fonction), télécoms, compétences et interventions pour les mandats (domaines, exclure, notes) ;
 *   onglet Informations : règlement (mode, délai, « 1 virement par », priorité), banque, RCS, TVA intracommunautaire,
 *   attestations RC décennale et RCP, Webteam ;
 * - tranche 39 : onglet Demandes et réglages de relance par service (devis, interventions : délai de relance, nombre
 *   maximum de demandes en cours, seuil d'alerte) ; relances dues et seuils lus par relance-demandes.ts (point 46).
 *   Décision du 30/11/2026 (questions produit, F75) : les valeurs par défaut des relances (RELANCES_PAR_DEFAUT, non
 *   relevées dans Gestéam) sont gardées comme valeurs par défaut, à afficher sur la fiche avec la mention « valeurs par
 *   défaut du cabinet, à ajuster » (MENTION_RELANCES_PAR_DEFAUT ; affichage non codé : écran) ; le cabinet peut les
 *   changer une fois pour toutes dans un réglage commun, qui vaut pour toutes les nouvelles fiches
 *   (ReglagesCabinetFicheEntreprise.relancesParDefaut, passé à nouvelleFicheEntreprise ; absent : ces valeurs). La
 *   mention vaut tant que la fiche n'a ni réglage ajusté ni réglage propre à un service (relancesSontParDefaut). Limite
 *   connue : la comparaison se fait avec le réglage actuel du cabinet ; la fiche ne garde pas l'origine de ses valeurs,
 *   et une fiche créée avant un changement de ce réglage n'est plus vue « par défaut ».
 * - Décision du 30/11/2026 (questions produit, F80) : la fiche porte le champ « lien avec le cabinet ou ses
 *   collaborateurs » (FicheEntreprise.lienCabinet, LIBELLE_LIEN_CABINET) : « aucun » ou « lien déclaré », avec la nature
 *   du lien, la date de la déclaration et son auteur (declarerLienCabinet) ; chaque demande le reprend automatiquement
 *   (envoi-ordre-service.ts, lienCabinetEntreprise). Le lien tient à l'entreprise, pas à la demande ; le texte demande au
 *   syndic de préciser « la nature des liens » qui rendent l'autorisation nécessaire (D. 1967 art. 39, dernier alinéa ;
 *   version en vigueur depuis le 04/07/2020, relu sur Légifrance le 02/12/2026). Champ facultatif et non indexé ; absent ou
 *   null : lien inconnu (rien n'est supposé). Déduit (🔵) : l'auteur est l'identifiant du collaborateur ; une fiche
 *   reprise d'ailleurs qui dit « aucun » sans date ni auteur ne vaut pas réponse, un lien déclaré incomplet reste un
 *   lien (entrepriseLieeSelonFiche). L'affichage et la saisie du champ sur la fiche sont un écran : non codés.
 * Les échéances RC décennale et RCP restent portées par Prestataire (rcDecennaleEcheance, rcpEcheance, tranche 15).
 * 🔵 Seuil d'alerte « échoit bientôt » : choix d'affichage, sans texte.
 */

export interface ContactEntreprise {
  /** Contact, service ou agence. */
  nom: string
  civilite: string | null
  fonction: string
}

export interface TelecomEntreprise {
  type: 'Courriel' | 'Téléphone' | 'Mobile' | 'Site web'
  nature: string
  prefere: boolean
  valeur: string
}

export interface ReglementEntreprise {
  mode: 'Virement' | 'Chèque' | 'Prélèvement'
  /** Délai de paiement, en jours à compter de la date de facture. */
  delaiJours: number
  /** Gestéam « 1 virement par » : une facture ou un mandat. */
  unVirementPar: 'Facture' | 'Mandat'
  /** Gestéam « Priorité » : 1 la plus forte. */
  priorite: number
  iban: string | null
  bic: string | null
}

/** Réglages de relance d'une colonne (Devis ou Interventions) d'un service (tranche 39). */
export interface RelanceEntreprise {
  delaiRelanceJours: number
  maxDemandesEnCours: number
  alerteAuDela: number
}

/** Réglages de relance d'un service : colonnes Devis et Interventions (tranche 39). */
export interface RelancesService {
  devis: RelanceEntreprise
  interventions: RelanceEntreprise
}

/** Demande, devis ou courrier adressé à l'entreprise. */
export interface DemandeEntreprise {
  date: string
  nature: 'Demande' | 'Devis' | 'Courrier'
  copropriete: string
  objet: string
}

export interface FicheEntreprise {
  numero: string
  /** TYPE_ENTREPRISE (Fournisseur, Architecte…). */
  type: string
  statut: 'Active' | 'Inactive'
  formeJuridique: string
  reference: string
  adresse: string
  codePostal: string
  pays: string
  tvaIntracommunautaire: string
  rcs: string
  contacts: ContactEntreprise[]
  telecoms: TelecomEntreprise[]
  /** Attestation de vigilance (URSSAF) remise le ; null : non fournie. */
  vigilanceLe: string | null
  /** Extrait Kbis remis le ; null : non fourni. */
  kbisLe: string | null
  domaines: string[]
  intervientPour: string[]
  exclueDe: string[]
  reglement: ReglementEntreprise
  /** Réglages de relance ; à défaut d'un réglage propre dans relancesParService, ceux du service Copropriété (🔵). */
  relances: RelancesService
  /**
   * Réglages de relance par service du cabinet (SERVICE_CABINET), tranche 39 : « par Service ». Facultatif, non indexé
   * (porté par Prestataire.fiche) ; le réglage d'un service prévaut sur `relances` (relance-demandes.ts, point 46).
   */
  relancesParService?: Partial<Record<ServiceCabinet, RelancesService>>
  /**
   * « Lien avec le cabinet ou ses collaborateurs » (Décision du 30/11/2026, questions produit, F80 ; D. 1967 art. 39) :
   * « aucun » ou « lien déclaré ». Facultatif, non indexé (porté par Prestataire.fiche) ; absent ou null : inconnu. Chaque
   * demande le reprend (envoi-ordre-service.ts, lienCabinetEntreprise).
   */
  lienCabinet?: LienCabinet | null
  demandes: DemandeEntreprise[]
  notes: string
  extranet: { publie: boolean; acces: boolean }
}

/** Libellé du champ de la fiche (F80 ; affichage : écran, non codé). */
export const LIBELLE_LIEN_CABINET = 'lien avec le cabinet ou ses collaborateurs'

/** Les deux valeurs du champ et leur libellé (F80). */
export const LIBELLES_ETAT_LIEN_CABINET = { aucun: 'aucun', lien_declare: 'lien déclaré' } as const
export type EtatLienCabinet = keyof typeof LIBELLES_ETAT_LIEN_CABINET

/**
 * Lien de l'entreprise avec le cabinet ou ses collaborateurs (Décision du 30/11/2026, questions produit, F80) : « aucun »,
 * ou « lien déclaré » avec la nature du lien ; dans les deux cas, la date de la déclaration et son auteur (identifiant du
 * collaborateur). Convention liée au sens de D. 1967 art. 39 : avec le syndic (ici l'administrateur provisoire), ses
 * préposés (les collaborateurs du cabinet : J67, R71) ou ses proches, ou avec une entreprise où l'un d'eux a une part, une
 * fonction de direction ou de contrôle, ou un emploi.
 */
export type LienCabinet =
  | { etat: 'aucun'; declareLe: string; declarePar: string }
  | { etat: 'lien_declare'; nature: string; declareLe: string; declarePar: string }

/**
 * Déclare le lien de l'entreprise avec le cabinet (copie de la fiche ; F80) : « lien déclaré » exige la nature du lien ;
 * la date de la déclaration (AAAA-MM-JJ) et son auteur sont obligatoires dans les deux cas. Une nouvelle déclaration
 * remplace la précédente.
 */
export function declarerLienCabinet<F extends Pick<FicheEntreprise, 'lienCabinet'>>(fiche: F, saisie: LienCabinet): F {
  if (!Object.hasOwn(LIBELLES_ETAT_LIEN_CABINET, saisie.etat))
    throw new Error(`Lien avec le cabinet : « ${saisie.etat} » inconnu (« aucun » ou « lien déclaré » attendu).`)
  if (!estDateIsoValide(saisie.declareLe)) throw new Error(`Lien avec le cabinet : date de la déclaration invalide (${saisie.declareLe}) : AAAA-MM-JJ attendu.`)
  const declarePar = saisie.declarePar.trim()
  if (declarePar === '') throw new Error('Lien avec le cabinet : auteur de la déclaration attendu (identifiant du collaborateur).')
  if (saisie.etat === 'aucun') return { ...fiche, lienCabinet: { etat: 'aucun', declareLe: saisie.declareLe, declarePar } }
  const nature = saisie.nature.trim()
  if (nature === '')
    throw new Error('Lien avec le cabinet : nature du lien attendue (le syndic précise la nature des liens, D. 1967 art. 39).')
  return { ...fiche, lienCabinet: { etat: 'lien_declare', nature, declareLe: saisie.declareLe, declarePar } }
}

/**
 * Ce que la fiche dit du lien (F80) : true, lien déclaré ; false, « aucun », déclaré avec sa date et son auteur ; null,
 * inconnu (champ absent, ou « aucun » sans date valide ni auteur : une réponse non tracée ne vaut pas réponse). Lecture
 * prudente : un lien déclaré, même incomplet, reste un lien.
 */
export function entrepriseLieeSelonFiche(fiche: Pick<FicheEntreprise, 'lienCabinet'> | null | undefined): boolean | null {
  const lien = fiche?.lienCabinet ?? null
  if (lien === null) return null
  if (lien.etat === 'lien_declare') return true
  return estDateIsoValide(lien.declareLe) && lien.declarePar.trim() !== '' ? false : null
}

export interface EtatAttestation {
  etat: 'Non fournie' | 'Échue' | 'Échoit bientôt' | 'À jour' | 'À renouveler'
  /** Dernier jour de validité (assurance) ou date avant laquelle renouveler (vigilance) ; null : non fournie. */
  jusquAu: string | null
}

export const SEUIL_ALERTE_ASSURANCE_JOURS = 30

const verifierDate = (date: string) => {
  if (!estDateIsoValide(date)) throw new Error(`Date invalide (${date}) : AAAA-MM-JJ attendu.`)
}

/** Attestation d'assurance valable jusqu'au `au` inclus, lue à la date `date`. */
export function etatAssurance(au: string | null, date: string): EtatAttestation {
  verifierDate(date)
  if (au === null) return { etat: 'Non fournie', jusquAu: null }
  verifierDate(au)
  if (au < date) return { etat: 'Échue', jusquAu: au }
  if (au <= ajouterJours(date, SEUIL_ALERTE_ASSURANCE_JOURS)) return { etat: 'Échoit bientôt', jusquAu: au }
  return { etat: 'À jour', jusquAu: au }
}

/** Attestation de vigilance remise le `le` : à renouveler à partir de `le` + 6 mois (même règle que vigilance-entreprises). */
export function etatVigilance(le: string | null, date: string): EtatAttestation {
  verifierDate(date)
  if (le === null) return { etat: 'Non fournie', jusquAu: null }
  verifierDate(le)
  const limite = ajouterMois(le, VALIDITE_VIGILANCE_MOIS)
  return { etat: date < limite ? 'À jour' : 'À renouveler', jusquAu: limite }
}

/**
 * Réglages de relance d'une fiche neuve (Décision du 30/11/2026, questions produit, F75 : valeurs gardées comme valeurs
 * par défaut) — devis : relance après 8 jours, 5 demandes en cours au plus, alerte au-delà de 4 ; interventions : 3 jours,
 * 10, 8. Aucun texte ne fixe ces valeurs : règles de gestion du cabinet.
 */
export const RELANCES_PAR_DEFAUT: RelancesService = Object.freeze({
  devis: Object.freeze({ delaiRelanceJours: 8, maxDemandesEnCours: 5, alerteAuDela: 4 }),
  interventions: Object.freeze({ delaiRelanceJours: 3, maxDemandesEnCours: 10, alerteAuDela: 8 }),
})

/** Mention à afficher sur la fiche à côté des réglages de relance encore par défaut (F75 ; affichage : écran, non codé). */
export const MENTION_RELANCES_PAR_DEFAUT = 'valeurs par défaut du cabinet, à ajuster'

/**
 * Réglage commun du cabinet pour les fiches entreprise (Décision du 30/11/2026, questions produit, F75) : ses réglages de
 * relance valent pour toutes les nouvelles fiches ; absent ou null : RELANCES_PAR_DEFAUT. Enregistrement du réglage : à
 * brancher (aucune table ici).
 */
export interface ReglagesCabinetFicheEntreprise {
  relancesParDefaut?: RelancesService | null
}

const COLONNES_RELANCE = ['devis', 'interventions'] as const

function verifierRelanceDuCabinet(colonne: (typeof COLONNES_RELANCE)[number], r: RelanceEntreprise): void {
  const entier = (n: number, minimum: number): boolean => Number.isInteger(n) && n >= minimum
  if (!entier(r.delaiRelanceJours, 1) || !entier(r.maxDemandesEnCours, 1) || !entier(r.alerteAuDela, 0))
    throw new Error(
      `Réglage du cabinet, relances des ${colonne} : nombres entiers attendus (délai de relance et maximum de demandes en cours au moins égaux à 1, seuil d'alerte positif ou nul).`,
    )
}

/** Réglages de relance d'une fiche neuve : ceux du cabinet s'il en a réglé, sinon RELANCES_PAR_DEFAUT ; toujours une copie. */
function relancesDUneFicheNeuve(reglages: ReglagesCabinetFicheEntreprise): RelancesService {
  const source = reglages.relancesParDefaut ?? RELANCES_PAR_DEFAUT
  for (const colonne of COLONNES_RELANCE) verifierRelanceDuCabinet(colonne, source[colonne])
  return { devis: { ...source.devis }, interventions: { ...source.interventions } }
}

/**
 * Les réglages de relance de la fiche sont encore ceux d'une fiche neuve (réglage du cabinet, sinon RELANCES_PAR_DEFAUT) :
 * la fiche les montre alors avec MENTION_RELANCES_PAR_DEFAUT (F75 ; affichage non codé). Un réglage propre à un service
 * (relancesParService), qui prévaut sur `relances` (relance-demandes.ts), est un ajustement : la fiche n'est plus « par
 * défaut », même à valeurs égales. Limite connue : voir l'en-tête (comparaison avec le réglage actuel du cabinet).
 */
export function relancesSontParDefaut(
  fiche: Pick<FicheEntreprise, 'relances' | 'relancesParService'>,
  reglages: ReglagesCabinetFicheEntreprise = {},
): boolean {
  if (Object.values(fiche.relancesParService ?? {}).some(Boolean)) return false
  const neuves = relancesDUneFicheNeuve(reglages)
  return COLONNES_RELANCE.every((colonne) => {
    const [a, b] = [fiche.relances[colonne], neuves[colonne]]
    return a.delaiRelanceJours === b.delaiRelanceJours && a.maxDemandesEnCours === b.maxDemandesEnCours && a.alerteAuDela === b.alerteAuDela
  })
}

/**
 * Fiche complétée des valeurs par défaut (réglages de relance et de règlement courants, aucune pièce). Réglages de
 * relance : ceux du réglage commun du cabinet, à défaut RELANCES_PAR_DEFAUT (Décision du 30/11/2026, questions produit,
 * F75) ; un réglage propre à la fiche (`propre.relances`) prévaut.
 */
export function nouvelleFicheEntreprise(propre: Partial<FicheEntreprise> = {}, reglagesCabinet: ReglagesCabinetFicheEntreprise = {}): FicheEntreprise {
  return {
    numero: '',
    type: 'Fournisseur',
    statut: 'Active',
    formeJuridique: '',
    reference: '',
    adresse: '',
    codePostal: '',
    pays: 'France',
    tvaIntracommunautaire: '',
    rcs: '',
    contacts: [],
    telecoms: [],
    vigilanceLe: null,
    kbisLe: null,
    domaines: [],
    intervientPour: [],
    exclueDe: [],
    reglement: { mode: 'Virement', delaiJours: 30, unVirementPar: 'Facture', priorite: 2, iban: null, bic: null },
    relances: relancesDUneFicheNeuve(reglagesCabinet),
    demandes: [],
    notes: '',
    extranet: { publie: true, acces: false },
    ...propre,
  }
}

/** Télécom préféré du genre donné (courriel, ou téléphone fixe ou mobile) ; '' si aucun. */
export function telecomPrefere(telecoms: readonly TelecomEntreprise[], genre: 'Courriel' | 'Téléphone'): string {
  const duGenre = (telecom: TelecomEntreprise) => (genre === 'Courriel' ? telecom.type === 'Courriel' : telecom.type === 'Téléphone' || telecom.type === 'Mobile')
  return telecoms.find((telecom) => telecom.prefere && duGenre(telecom))?.valeur ?? ''
}

function typeTelecom(genre: 'Courriel' | 'Téléphone', valeur: string): TelecomEntreprise['type'] {
  if (genre === 'Courriel') return 'Courriel'
  return /^0[67]/.test(valeur) ? 'Mobile' : 'Téléphone'
}

/**
 * Remplace le télécom préféré du genre donné par `valeur` (retiré si vide) ; les autres télécoms sont gardés.
 * Un téléphone 06 / 07 est un mobile.
 */
export function avecTelecomPrefere(
  telecoms: readonly TelecomEntreprise[],
  genre: 'Courriel' | 'Téléphone',
  valeur: string,
): TelecomEntreprise[] {
  const ancienne = telecomPrefere(telecoms, genre)
  const autres = telecoms.filter((telecom) => !(telecom.prefere && telecom.valeur === ancienne && ancienne !== ''))
  const propre = valeur.trim()
  if (propre === '') return autres
  return [{ type: typeTelecom(genre, propre), nature: 'Général', prefere: true, valeur: propre }, ...autres]
}

/** IBAN affiché : quatre premiers et quatre derniers caractères, le reste masqué. */
export function masquerIban(iban: string | null): string {
  if (!iban) return ''
  const compact = iban.replace(/\s+/g, '').toUpperCase()
  if (compact.length <= 8) return '••••'
  return `${compact.slice(0, 4)} •••• •••• •••• ${compact.slice(-4)}`
}
